const { ZodError } = require("zod");

const errors = {
  VALIDATION_ERROR: [400, "Проверьте поля и формат JSON"],
  INVALID_CREDENTIALS: [401, "Неверный email или пароль"],
  UNAUTHORIZED: [401, "Требуется активный вход и корректный X-User-Id"],
  ALREADY_AUTHENTICATED: [403, "Сначала выйдите из учётной записи"],
  EMAIL_NOT_CONFIRMED: [403, "Подтвердите email"],
  ACCOUNT_BLOCKED: [403, "Учётная запись заблокирована"],
  FORBIDDEN: [403, "Недостаточно прав для этого действия"],
  ACCOUNT_NOT_FOUND: [404, "Учётная запись не найдена"],
  PRODUCT_NOT_FOUND: [404, "Товар не найден"],
  SIZE_NOT_FOUND: [404, "Размер не найден"],
  ORDER_NOT_FOUND: [404, "Заказ не найден"],
  EMAIL_ALREADY_EXISTS: [409, "Этот email уже используется"],
  EMAIL_ALREADY_CONFIRMED: [409, "Email уже подтверждён"],
  STOCK_CONFLICT: [409, "Товар в архиве или остатка недостаточно"],
  CART_EMPTY: [409, "Корзина пуста"],
  INVALID_STATUS_TRANSITION: [409, "Недопустимый переход статуса"],
  PAYLOAD_TOO_LARGE: [413, "Размер запроса превышает 100 КБ"],
  TOO_MANY_REQUESTS: [429, "Превышен лимит запросов"],
  INTERNAL_ERROR: [500, "Внутренняя ошибка сервера"],
};

class ApiError extends Error {
  constructor(code, details = []) {
    super(errors[code][1]);
    this.code = code;
    this.details = details;
  }
}

function handleError(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (req.path === "/sort" && err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Некорректный JSON" });
  }
  if (req.path === "/sort" && err.type === "entity.too.large") {
    return res.status(413).json({ error: "Тело запроса слишком большое" });
  }
  if (err instanceof ZodError) {
    err = new ApiError("VALIDATION_ERROR", err.issues.map(issue => ({
      field: issue.path.join(".") || issue.keys?.join(", ") || "request",
      message: issue.message,
    })));
  }
  if (err.type === "entity.too.large") err = new ApiError("PAYLOAD_TOO_LARGE");
  if (err.status >= 400 && err.status < 500) err = new ApiError("VALIDATION_ERROR");
  if (err.constraint === "accounts_email_key") err = new ApiError("EMAIL_ALREADY_EXISTS");
  if (!(err instanceof ApiError)) {
    console.error(err);
    err = new ApiError("INTERNAL_ERROR");
  }
  const { code, message, details } = err;
  res.status(errors[code][0]).json({ error: { code, message, details } });
}

module.exports = { errors, ApiError, handleError };
