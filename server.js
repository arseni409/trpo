const express = require("express");
const swaggerUi = require("swagger-ui-express");

const app = express();
const PORT = 3000;
const MAX_ARRAY_LENGTH = 10000;

app.use(express.json({ limit: "100kb" }));

const openapi = {
  openapi: "3.0.0",
  info: {
    title: "Сортировка массива",
    version: "1.0.0",
    description: "Endpoint сортирует массив целых чисел встроенным методом Array.sort с числовым компаратором.",
  },
  servers: [{ url: `http://localhost:${PORT}` }],
  paths: {
    "/sort": {
      post: {
        summary: "Сортировать массив целых чисел",
        description: "Пустой массив допустим. Максимальная длина массива — 10000 элементов.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                additionalProperties: false,
                properties: {
                  numbers: {
                    type: "array",
                    items: { type: "integer" },
                    maxItems: MAX_ARRAY_LENGTH,
                  },
                },
                required: ["numbers"],
              },
              examples: {
                обычныйМассив: { value: { numbers: [5, 1, 3] } },
                пустойМассив: { value: { numbers: [] } },
              },
            },
          },
        },
        responses: {
          200: {
            description: "Массив отсортирован по возрастанию",
            content: {
              "application/json": {
                example: { numbers: [1, 3, 5] },
              },
            },
          },
          400: {
            description: "Неверный формат запроса или массив содержит нецелые значения",
            content: {
              "application/json": { example: { error: "Поле numbers должно быть массивом целых чисел" } },
            },
          },
          413: {
            description: "Массив превышает допустимую длину",
            content: {
              "application/json": { example: { error: "Максимальная длина массива — 10000 элементов" } },
            },
          },
        },
      },
    },
  },
};

app.get("/", (_req, res) => {
  res.send('Сервис сортировки работает. Откройте <a href="/api-docs">Swagger UI</a>.');
});

app.post("/sort", (req, res) => {
  const body = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body) || !Array.isArray(body.numbers)) {
    return res.status(400).json({ error: "Передайте JSON-объект с полем numbers — массивом целых чисел" });
  }

  const { numbers } = body;
  if (!numbers.every(Number.isSafeInteger)) {
    return res.status(400).json({ error: "Поле numbers должно содержать только целые безопасные числа" });
  }
  if (numbers.length > MAX_ARRAY_LENGTH) {
    return res.status(413).json({ error: `Максимальная длина массива — ${MAX_ARRAY_LENGTH} элементов` });
  }

  return res.json({ numbers: [...numbers].sort((a, b) => a - b) });
});

app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(openapi));

// Превращаем ошибки разбора JSON и слишком большого тела запроса в понятные ответы API.
app.use((err, _req, res, _next) => {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Некорректный JSON" });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ error: "Тело запроса слишком большое" });
  }
  console.error(err);
  return res.status(500).json({ error: "Внутренняя ошибка сервера" });
});

app.listen(PORT, () => {
  console.log(`Сервер запущен: http://localhost:${PORT}`);
  console.log(`Swagger UI: http://localhost:${PORT}/api-docs`);
});