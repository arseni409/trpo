const auth = require("./auth");
const products = require("./products");
const cart = require("./cart");
const orders = require("./orders");
const accounts = require("./accounts");
const express = require("express");
const { requireRole, rateLimit } = require("./middleware");
const { schemas, query, pathId, uuid, checkAccountFields } = require("./schemas");

const prefix = "/api/v1";
const sortPath = "/sort";

const guest = ["GUEST"];
const allUsers = ["USER", "OPERATOR", "ADMIN"];
const buyer = ["USER"];
const admin = ["ADMIN"];
const active = ["EMAIL_NOT_CONFIRMED","ACCOUNT_BLOCKED"];

// Express и генератор OpenAPI используют одни и те же описания операций.
const operations = [
  { method: "post", path: "/auth/register", roles: guest,
    action: (db, { body }) => auth.register(db, body),
    summary: "Зарегистрировать покупателя и создать корзину", body: "Registration", result: "Registered",
    status: 201, errors: ["EMAIL_ALREADY_EXISTS"] },
  { method: "post", path: "/auth/confirm-email", roles: guest,
    action: (db, { body }) => auth.confirmEmail(db, body.email),
    summary: "Подтвердить адрес по email в учебном режиме", body: "Email", result: "Confirmed",
    errors: ["ACCOUNT_NOT_FOUND","EMAIL_ALREADY_CONFIRMED"] },
  { method: "post", path: "/auth/login", roles: guest,
    action: (db, { body }) => auth.login(db, body),
    summary: "Войти и получить id для X-User-Id", body: "Login", result: "Identity",
    errors: ["INVALID_CREDENTIALS", ...active] },
  { method: "post", path: "/auth/password-reset", roles: guest,
    action: (db, { body }) => auth.resetPassword(db, body),
    summary: "Заменить пароль по email и завершить вход (учебный режим)", body: "Reset", result: "Changed",
    errors: ["ACCOUNT_NOT_FOUND", ...active] },
  { method: "post", path: "/auth/logout", roles: allUsers,
    action: (db, { user }) => auth.logout(db, user),
    summary: "Завершить текущий вход", result: "Logout" },
  { method: "get", path: "/account", roles: allUsers,
    action: (db, { user }) => accounts.me(db, user),
    summary: "Посмотреть свой профиль", result: "Profile" },
  { method: "get", path: "/products", roles: ["ALL"],
    action: (db, { user, query }) => products.catalog(db, user, query), query,
    summary: "Найти товары или открыть карточку по id. Архив видит только ADMIN", result: "Catalog",
    errors: ["PRODUCT_NOT_FOUND"] },
  { method: "post", path: "/products", roles: admin,
    action: (db, { user, body, id }) => products.save(db, user, body, id),
    summary: "Добавить товар и его размеры", body: "NewProduct", result: "Product", status: 201 },
  { method: "patch", path: "/products/:id", roles: admin,
    action: (db, { user, body, id }) => products.save(db, user, body, id), id: pathId,
    summary: "Изменить товар, остатки или признак архива", body: "ProductPatch", result: "Product",
    errors: ["PRODUCT_NOT_FOUND"] },
  { method: "get", path: "/cart", roles: buyer,
    action: (db, { user }) => cart.get(db, user),
    summary: "Получить свою корзину и сумму по текущим ценам", result: "Cart" },
  { method: "patch", path: "/cart", roles: buyer,
    action: (db, { user, body }) => cart.update(db, user, body),
    summary: "Установить количество товара или удалить позицию", body: "CartPatch", result: "Cart",
    errors: ["PRODUCT_NOT_FOUND","SIZE_NOT_FOUND","STOCK_CONFLICT"] },
  { method: "post", path: "/orders", roles: buyer,
    action: (db, { user }) => orders.checkout(db, user),
    summary: "Оформить заказ из корзины и списать остатки", result: "Order", status: 201,
    errors: ["CART_EMPTY","STOCK_CONFLICT"] },
  { method: "get", path: "/orders", roles: allUsers,
    action: (db, { user }) => orders.list(db, user),
    summary: "Просмотреть свои заказы (для сотрудников — все)", result: "Orders" },
  { method: "patch", path: "/orders/:id", roles: ["OPERATOR"],
    action: (db, { id, body }) => orders.changeStatus(db, id, body.status), id: pathId,
    summary: "Перевести заказ по цепочке NEW → PROCESSING → COMPLETED", body: "OrderPatch", result: "Order",
    errors: ["ORDER_NOT_FOUND","INVALID_STATUS_TRANSITION"] },
  { method: "get", path: "/operators", roles: admin,
    action: accounts.operators,
    summary: "Получить список операторов", result: "Operators" },
  { method: "post", path: "/operators", roles: admin,
    action: (db, { body }) => accounts.addOperator(db, body),
    summary: "Создать оператора с подтверждённым email", body: "Operator", result: "Account",
    status: 201, errors: ["EMAIL_ALREADY_EXISTS"] },
  { method: "patch", path: "/users/:id", roles: ["OPERATOR","ADMIN"],
    action: (db, { user, id, body }) => accounts.edit(db, user, id, body), id: uuid, check: checkAccountFields,
    summary: "OPERATOR меняет имя и телефон покупателя, ADMIN управляет операторами",
    body: "AccountPatch", result: "Account", errors: ["ACCOUNT_NOT_FOUND","EMAIL_ALREADY_EXISTS"] },
];

function routes(db) {
  const api = express.Router();
  api.use(rateLimit(), express.json());

  for (const op of operations) {
    api[op.method](op.path, requireRole(db, ...op.roles), async (req, res) => {
      const input = { user: req.user };
      if (op.id) input.id = op.id.parse(req.params.id);
      if (op.query) input.query = op.query.parse(req.query);
      if (op.check) op.check(req.user, req.body);
      if (op.body) input.body = schemas[op.body].parse(req.body);
      const data = await op.action(db, input);
      res.status(op.status || 200).json({ data });
    });
  }
  return api;
}

module.exports = { routes, operations, prefix, sortPath };
