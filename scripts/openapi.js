const fs = require("node:fs");
const path = require("node:path");
const { z } = require("zod");
const yaml = require("yaml");
const { operations, prefix, sortPath } = require("../src/routes");
const { schemas } = require("../src/schemas");
const { errors } = require("../src/errors");

const json = schema => z.toJSONSchema(schema, { target: "openapi-3.0" });
const ref = name => ({ $ref: "#/components/schemas/" + name });
const content = schema => ({ "application/json": { schema } });
const types = Object.fromEntries(Object.entries(schemas).map(([name, schema]) => [name, json(schema)]));
for (const name of ["AccountPatch", "ProductPatch"]) types[name].minProperties = 1;

types.Catalog.anyOf = [ref("Product"), { type: "array", items: ref("Product") }];
types.Orders.items = ref("Order");
types.Operators.items = ref("Account");

const examples = {
  Registration: { email: "new@shop.example", password: "User12345!", fullName: "Павел Новиков" },
  Email: { email: "new@shop.example" },
  Login: { email: "buyer@shop.example", password: "User12345!" },
  Reset: { email: "new@shop.example", newPassword: "User98765!" },
  NewProduct: { name: "Куртка", category: "Верхняя одежда", priceMinor: 12000, sizes: [{ size: "S", stock: 1 }] },
  ProductPatch: { priceMinor: 5290, sizes: [{ size: "M", stock: 8 }] },
  CartPatch: { productId: 1, size: "M", quantity: 2 },
  OrderPatch: { status: "PROCESSING" },
  Operator: { email: "staff@shop.example", password: "Operator123!", fullName: "Анна Орлова" },
  AccountPatch: { fullName: "Иван Петров", phone: "+375291234567" },
};
for (const [name, example] of Object.entries(examples)) {
  types[name].example = schemas[name].parse(example);
}

const spec = {
  openapi: "3.0.3",
  info: {
    title: "Интернет-магазин одежды", version: "1.0.0",
    description: "ЛР4. JSON, UTF-8. Для входа выполните POST /api/v1/auth/login и укажите data.id в Authorize. " +
      "Гостевые методы вызывайте без X-User-Id. Учебный режим без почтовых кодов. Лимит магазина — 60 запросов в минуту с IP.",
  },
  paths: {},
  components: {
    securitySchemes: { UserId: {
      type: "apiKey", in: "header", name: "X-User-Id", description: "UUID вошедшей учётной записи, полученный при входе",
    } },
    schemas: types, responses: {},
  },
};

function errorResponses(route) {
  const codes = new Set(["VALIDATION_ERROR", "UNAUTHORIZED", "ACCOUNT_BLOCKED", "PAYLOAD_TOO_LARGE",
    "TOO_MANY_REQUESTS", "INTERNAL_ERROR", ...(route.errors || [])]);
  if (route.roles.includes("GUEST")) codes.add("ALREADY_AUTHENTICATED");
  else if (!route.roles.includes("ALL") && route.roles.length < 3) codes.add("FORBIDDEN");
  const responses = {};
  for (const code of codes) {
    const [status, message] = errors[code];
    const response = responses[status] ??= {
      description: "", content: { "application/json": { schema: ref("Error"), examples: {} } },
    };
    response.description += (response.description ? ". " : "") + code + " — " + message;
    response.content["application/json"].examples[code] = { value: { error: { code, message, details: [] } } };
    if (status === 429) response.headers = {
      "Retry-After": { description: "Через сколько секунд повторить запрос", schema: { type: "integer" } },
    };
  }
  // Общие ошибки описываем один раз, а в операциях оставляем ссылки.
  for (const [status, response] of Object.entries(responses)) {
    const names = Object.keys(response.content["application/json"].examples);
    const key = names.map(name => name.toLowerCase().replace(/(^|_)([a-z])/g, (_, space, c) => c.toUpperCase())).join("Or");
    spec.components.responses[key] = response;
    responses[status] = { $ref: "#/components/responses/" + key };
  }
  return responses;
}

function parameter(name, location, schema) {
  const type = json(schema);
  if (!type.description) type.description = schema.description;
  return { name, in: location, required: location === "path", description: type.description, schema: type };
}

for (const route of operations) {
  const url = prefix + route.path.replace(":id", "{id}");
  const guest = route.roles.includes("GUEST");
  const optional = route.roles.includes("ALL");
  const security = guest ? [] : optional ? [{}, { UserId: [] }] : [{ UserId: [] }];
  if (!types[route.result]) throw Error("Нет схемы ответа для " + url);
  const parameters = [];
  if (route.id) parameters.push(parameter("id", "path", route.id));
  if (route.query) {
    for (const [name, schema] of Object.entries(route.query.shape)) {
      parameters.push(parameter(name, "query", schema.unwrap()));
    }
  }
  const op = {
    tags: [route.path.split("/")[1]], summary: route.summary,
    description: "Доступ — " + route.roles.join(", ") + ". " +
      (guest ? "Без X-User-Id." : optional ? "X-User-Id необязателен." : "Обязателен X-User-Id (UUID).") +
      (route.body ? " Content-Type: application/json." : " Без тела запроса."),
    security, ...(parameters.length ? { parameters } : {}),
    responses: {
      [route.status || 200]: { description: route.summary,
        content: content({ type: "object", required: ["data"], properties: {
          data: { description: "Результат операции", allOf: [ref(route.result)] },
        } }) },
      ...errorResponses(route),
    },
  };
  if (route.body && !types[route.body]) throw Error("Нет схемы запроса для " + url);
  if (route.body) op.requestBody = { required: true, content: content(ref(route.body)) };
  spec.paths[url] ??= {};
  spec.paths[url][route.method] = op;
}

function numbers(description) {
  return { type: "object", required: ["numbers"], properties: { numbers: {
    type: "array", description, maxItems: 10000, items: { type: "integer",
      minimum: Number.MIN_SAFE_INTEGER, maximum: Number.MAX_SAFE_INTEGER }, example: description.startsWith('Входной') ? [5,1,3] : [1,3,5],
  } } };
}
const sortError = { type: "object", properties: { error: { type: "string", description: "Причина отказа" } } };
spec.paths[sortPath] = { post: {
  tags: ["ЛР3"], summary: "Сортировать массив целых чисел по возрастанию",
  description: "Content-Type: application/json. Пустой массив допустим. Авторизация не требуется.",
  requestBody: { required: true, content: content(numbers("Входной массив целых чисел")) },
  responses: {
    200: { description: "Массив отсортирован", content: content(numbers("Массив по возрастанию")) },
    400: { description: "Неверный формат массива или JSON", content: content(sortError) },
    413: { description: "Больше 10 000 элементов или 100 КБ", content: content(sortError) },
  },
} };

const output = yaml.stringify(spec, { aliasDuplicateObjects: false, lineWidth: 110 });
fs.writeFileSync(path.join(__dirname, "../openapi.yaml"), output);
console.log("openapi.yaml — операций:", operations.length + 1);
