const { z } = require("zod");
const { ApiError } = require("./errors");

function requireRole(pool, ...roles) {
  return async (req, res, next) => {
    const id = req.get("X-User-Id");
    if (id === undefined && (roles.includes("GUEST") || roles.includes("ALL"))) return next();
    if (!z.uuid().safeParse(id).success) throw new ApiError("UNAUTHORIZED");
    const { rows: [user] } = await pool.query(
      "SELECT id, role, is_blocked, is_logged_in FROM accounts WHERE id=$1", [id]);
    if (user?.is_blocked) throw new ApiError("ACCOUNT_BLOCKED");
    if (!user?.is_logged_in) throw new ApiError("UNAUTHORIZED");
    if (roles.includes("GUEST")) throw new ApiError("ALREADY_AUTHENTICATED");
    if (!roles.includes("ALL") && !roles.includes(user.role)) throw new ApiError("FORBIDDEN");
    req.user = user;
    next();
  };
}

function rateLimit(limit = 60, windowMs = 60000) {
  const clients = new Map();
  let cleanupAt = 0;
  return (req, res, next) => {
    const now = Date.now();
    const cutoff = now - windowMs;
    if (now >= cleanupAt) {
      for (const [ip, times] of clients) {
        if (times.at(-1) <= cutoff) clients.delete(ip);
      }
      cleanupAt = now + windowMs;
    }
    const hits = (clients.get(req.ip) || []).filter(t => t > cutoff);
    if (hits.length >= limit) {
      res.set("Retry-After", String(Math.ceil((hits[0] - cutoff) / 1000)));
      throw new ApiError("TOO_MANY_REQUESTS");
    }
    hits.push(now);
    clients.set(req.ip, hits);
    next();
  };
}

module.exports = { requireRole, rateLimit };
