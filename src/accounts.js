const { ApiError } = require("./errors");
const { hashPassword } = require("./auth");

const profile = 'id, email, full_name AS "fullName", role, phone, email_confirmed AS "emailConfirmed"';
const account = profile + ', is_blocked AS "isBlocked"';

async function me(db, user) {
  return (await db.query(`SELECT ${profile} FROM accounts WHERE id=$1`, [user.id])).rows[0];
}

async function operators(db) {
  return (await db.query(`SELECT ${account} FROM accounts WHERE role='OPERATOR' ORDER BY email`)).rows;
}

async function addOperator(db, body) {
  const hash = await hashPassword(body.password);
  const { rows } = await db.query(
    `INSERT INTO accounts (email,password_hash,full_name,phone,role,email_confirmed)
     VALUES ($1,$2,$3,$4,'OPERATOR',true) RETURNING ${account}`,
    [body.email, hash, body.fullName, body.phone]);
  return rows[0];
}

async function edit(db, user, id, body) {
  const admin = user.role === "ADMIN";
  const { rows: [target] } = await db.query("SELECT role FROM accounts WHERE id=$1", [id]);
  if (!target) throw new ApiError("ACCOUNT_NOT_FOUND");
  if (target.role !== (admin ? "OPERATOR" : "USER")) throw new ApiError("FORBIDDEN");
  const hash = body.password ? await hashPassword(body.password) : null;
  const { rows } = await db.query(
    `UPDATE accounts SET full_name=coalesce($2, full_name),
       phone=CASE WHEN $3 THEN $4 ELSE phone END,
       email=coalesce($5,email), password_hash=coalesce($6,password_hash),
       is_blocked=coalesce($7,is_blocked),
       is_logged_in=CASE WHEN $7 OR $6 IS NOT NULL THEN false ELSE is_logged_in END
     WHERE id=$1 RETURNING ${account}`,
    [id, body.fullName, "phone" in body, body.phone, body.email, hash, body.isBlocked]);
  return rows[0];
}

module.exports = { me, operators, addOperator, edit };
