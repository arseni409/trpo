const { readFileSync, existsSync, mkdtempSync, symlinkSync, unlinkSync, rmdirSync } = require("node:fs");
const { homedir, tmpdir } = require("node:os");
const { join, dirname } = require("node:path");

module.exports = async function localDb() {
  const databaseDir = process.env.SHOP_DATA_DIR || join(homedir(), ".trpo-shop-pg19");
  const port = Number(process.env.SHOP_DB_PORT || 55432);
  const { default: Postgres } = await import("embedded-postgres");
  const password = "local-shop-demo";
  const initdbFlags = ["--encoding=UTF8", "--locale=C"];
  // На Windows initdb читает путь к системным SQL-файлам в локальной кодировке.
  // Временная ссылка позволяет запускать проект из каталога с кириллицей.
  let temp;
  if (!existsSync(join(databaseDir, "PG_VERSION")) && process.platform === "win32") {
    const { initdb } = await import("@embedded-postgres/windows-x64");
    temp = mkdtempSync(join(tmpdir(), "shop-init-"));
    const link = join(temp, "share");
    symlinkSync(join(dirname(initdb), "../share"), link, "junction");
    initdbFlags.push("-L", link);
  }
  const pg = new Postgres({
    databaseDir, port, user: "postgres", password,
    authMethod: "scram-sha-256",
    initdbFlags,
    postgresFlags: ["-h", "127.0.0.1"],
    onLog: () => {},
  });
  try {
    if (!existsSync(join(databaseDir, "PG_VERSION"))) await pg.initialise();
  } finally {
    if (temp) {
      unlinkSync(join(temp, "share"));
      rmdirSync(temp);
    }
  }
  await pg.start();
  const master = pg.getPgClient("postgres", "127.0.0.1");
  try {
    await master.connect();
    const found = await master.query("SELECT FROM pg_database WHERE datname='clothing_shop'");
    if (!found.rowCount) {
      await master.query(readFileSync(join(__dirname, "create_database.sql"), "utf8"));
    }
    return {
      url: `postgres://postgres:${password}@127.0.0.1:${port}/clothing_shop`,
      stop: () => pg.stop(),
    };
  } catch (error) {
    await pg.stop();
    throw error;
  } finally {
    await master.end();
  }
};
