const { Pool } = require("pg");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

async function openDatabase() {
  let connectionString = process.env.DATABASE_URL;
  let local;
  if (!connectionString) {
    local = await require("../db/local")();
    connectionString = local.url;
  }
  const pool = new Pool({ connectionString, options: "-c search_path=shop" });
  async function close() {
    await pool.end();
    if (local) await local.stop();
  }
  try {
    if (local) {
      await transaction(pool, async client => {
        for (const file of ["schema.sql", "seed.sql"]) {
          await client.query(readFileSync(join(__dirname, "../db", file), "utf8"));
        }
      });
    }
    return { pool, close };
  } catch (error) {
    await close();
    throw error;
  }
}

async function transaction(pool, action) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await action(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { openDatabase, transaction };
