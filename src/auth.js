const bcrypt = require("bcryptjs");
const { createHash } = require("node:crypto");
const { transaction } = require("./db");
const { ApiError } = require("./errors");

// bcrypt учитывает лишь 72 байта. Для длинных паролей хешируем весь ввод.
function hashPassword(password) {
  if (!bcrypt.truncates(password)) return bcrypt.hash(password, 10);
  return bcrypt.hash(digest(password), 10).then(hash => "sha256:" + hash);
}

function digest(value) {
  return createHash("sha256").update(value).digest("base64");
}

function matches(value, hash) {
  if (hash.startsWith("sha256:")) return bcrypt.compare(digest(value), hash.slice(7));
  return !bcrypt.truncates(value) && bcrypt.compare(value, hash);
}

function checkActive(account) {
  if (account.is_blocked) throw new ApiError("ACCOUNT_BLOCKED");
  if (!account.email_confirmed) throw new ApiError("EMAIL_NOT_CONFIRMED");
}

async function register(pool, body) {
  const hash = await hashPassword(body.password);
  return transaction(pool, async client => {
    const { rows: [account] } = await client.query(
      `INSERT INTO accounts (email, password_hash, full_name, role)
       VALUES ($1,$2,$3,'USER') RETURNING id AS "accountId", email`,
      [body.email, hash, body.fullName]);
    await client.query("INSERT INTO carts (account_id) VALUES ($1)", [account.accountId]);
    return account;
  });
}

async function confirmEmail(db, email) {
  const result = await db.query(
    "UPDATE accounts SET email_confirmed=true WHERE email=$1 AND NOT email_confirmed", [email]);
  if (!result.rowCount) {
    const found = await db.query("SELECT FROM accounts WHERE email=$1", [email]);
    throw new ApiError(found.rowCount ? "EMAIL_ALREADY_CONFIRMED" : "ACCOUNT_NOT_FOUND");
  }
  return { emailConfirmed: true };
}

async function login(pool, body) {
  return transaction(pool, async db => {
    const { rows: [account] } = await db.query("SELECT * FROM accounts WHERE email=$1 FOR UPDATE", [body.email]);
    if (!account || !await matches(body.password, account.password_hash)) throw new ApiError("INVALID_CREDENTIALS");
    checkActive(account);
    await db.query("UPDATE accounts SET is_logged_in=true WHERE id=$1", [account.id]);
    return { id: account.id, email: account.email, fullName: account.full_name, role: account.role };
  });
}

// Учебный контракт ЛР4: email и новый пароль без почтового кода.
async function resetPassword(pool, body) {
  return transaction(pool, async db => {
    const { rows: [account] } = await db.query("SELECT * FROM accounts WHERE email=$1 FOR UPDATE", [body.email]);
    if (!account) throw new ApiError("ACCOUNT_NOT_FOUND");
    checkActive(account);
    const hash = await hashPassword(body.newPassword);
    await db.query("UPDATE accounts SET password_hash=$1, is_logged_in=false WHERE id=$2", [hash, account.id]);
    return { passwordChanged: true };
  });
}

async function logout(db, user) {
  await db.query("UPDATE accounts SET is_logged_in=false WHERE id=$1", [user.id]);
  return { loggedOut: true };
}

module.exports = { hashPassword, register, confirmEmail, login, resetPassword, logout };
