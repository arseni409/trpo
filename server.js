const express = require("express");
const swagger = require("swagger-ui-express");
const { openDatabase } = require("./src/db");
const { routes, prefix, sortPath } = require("./src/routes");
const { handleError } = require("./src/errors");
const sort = require("./src/sort");

async function start() {
  const db = await openDatabase();
  const app = express();

  app.get("/", (req, res) => res.redirect("/api-docs/"));
  app.get("/openapi.yaml", (req, res) => res.sendFile("openapi.yaml", { root: __dirname }));
  app.use("/api-docs", swagger.serve, swagger.setup(null, {
    swaggerOptions: { url: "/openapi.yaml", validatorUrl: null },
  }));

  app.post(sortPath, express.json(), sort);
  app.use(prefix, routes(db.pool));
  app.use(handleError);

  const port = Number(process.env.PORT || 3000);
  const server = app.listen(port, process.env.HOST || "127.0.0.1", error => {
    if (error) {
      console.error(error.message);
      process.exitCode = 1;
      return db.close();
    }
    console.log(`Swagger UI: http://127.0.0.1:${port}/api-docs/`);
  });
  const stop = () => server.close(db.close);
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

start();
