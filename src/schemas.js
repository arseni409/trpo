const { z } = require("zod");
z.config(z.locales.ru());

const { ApiError } = require("./errors");

const object = z.strictObject;
const text = (max = 200) => z.string().trim().min(1).max(max).regex(/^[^\0]+$/);
const id = z.int().positive().max(2147483647).describe("Числовой идентификатор записи");
const pathId = z.string().regex(/^\d+$/).transform(Number).pipe(id);
const amount = z.int().min(0).max(2147483647);
const uuid = z.uuid().describe("UUID учётной записи");
const email = z.email().max(320).toLowerCase().describe("Адрес электронной почты, приводится к нижнему регистру");
const fullName = text().describe("Имя и фамилия");
const phone = text(32).nullable().describe("Контактный телефон или null для удаления");
const password = z.string().min(8).max(128).describe("Пароль для входа");
const newPassword = password.refine(p => /\p{L}/u.test(p) && /\d/.test(p), "Нужны буква и цифра")
  .describe("Пароль из 8–128 символов, включая букву и цифру");
const role = z.enum(["USER","OPERATOR","ADMIN"]).describe("Роль, назначенная сервером");
const emailConfirmed = z.boolean().describe("Подтверждён ли адрес");
const isBlocked = z.boolean().describe("Заблокирован ли доступ");
const name = text().describe("Название товара");
const category = text().describe("Название категории");
const size = text(20).describe("Обозначение размера");
const stock = amount.describe("Доступное количество, шт.");
const priceMinor = amount.describe("Цена единицы в копейках BYN");
const totalMinor = amount.describe("Сумма всех позиций в копейках BYN");
const isArchived = z.boolean().describe("Скрыт из каталога и недоступен для покупки");
const productId = id.describe("Идентификатор товара");
const status = z.enum(["NEW","PROCESSING","COMPLETED"]).describe("Новый, в обработке или выполнен");
const sizes = z.array(object({ size, stock })).min(1)
  .refine(rows => new Set(rows.map(r => r.size)).size === rows.length, "Размеры не должны повторяться")
  .describe("Уникальные размеры и остатки. При изменении остальные размеры сохраняются");
const product = object({ id, name, category, priceMinor, isArchived,
  sizes: z.array(object({ id, size, stock })).describe("Размеры и остатки товара") });
const profile = { id: uuid, email, fullName, role };
const account = object({ ...profile, phone, emailConfirmed, isBlocked });
const order = object({ id, accountId: uuid, createdAt: z.iso.datetime().describe("Время оформления в UTC"),
  status, totalMinor });
const registration = { email, password: newPassword, fullName };
const productInput = { name, category, priceMinor, sizes };
const patch = fields => object(fields).partial().refine(value => Object.keys(value).length > 0,
  "Укажите хотя бы одно поле").describe("Передайте хотя бы одно из полей");

const schemas = {
  Registration: object(registration),
  Registered: object({ accountId: uuid, email }),
  Email: object({ email }),
  Confirmed: object({ emailConfirmed }),
  Login: object({ email, password }),
  Identity: object(profile),
  Reset: object({ email, newPassword }),
  Changed: object({ passwordChanged: z.boolean().describe("Успешная смена пароля") }),
  Logout: object({ loggedOut: z.boolean().describe("Вход завершён") }),
  Profile: object({ ...profile, phone, emailConfirmed }),
  Product: product,
  Catalog: z.union([product,z.array(product)]).describe("Карточка при id, иначе массив товаров"),
  NewProduct: object(productInput),
  ProductPatch: patch({ ...productInput, isArchived }),
  CartPatch: object({ productId, size, quantity: amount.describe("Новое количество, 0 удаляет позицию") }),
  Cart: object({ id, items: z.array(object({ productId, productSizeId: id.describe("ID размера товара"),
    name, size, quantity: id.describe("Количество единиц в корзине"), priceMinor })).describe("Позиции корзины"), totalMinor }),
  Order: order,
  Orders: z.array(order).describe("Заказы по убыванию номера"),
  OrderPatch: object({ status }),
  Operators: z.array(account).describe("Учётные записи операторов"),
  Operator: object({ ...registration, phone: phone.optional() }),
  AccountPatch: patch({ fullName, phone, email, password: newPassword, isBlocked }),
  Account: account,
  Error: object({ error: object({
    code: z.string().describe("Машинный код ошибки"),
    message: z.string().describe("Причина отказа"),
    details: z.array(object({ field: z.string().describe("Путь к полю"),
      message: z.string().describe("Описание нарушения") })).describe("Ошибки полей или пустой массив"),
  }).describe("Сведения об ошибке") }),
};

const query = object({
  id: pathId.optional(), search: text().describe("Часть названия без учёта регистра").optional(),
  category: category.optional(),
});

function checkAccountFields(user, body) {
  const forbidden = ["role", "emailConfirmed", "isLoggedIn"];
  if (user.role === "OPERATOR") forbidden.push("email", "password", "isBlocked");
  if (body && forbidden.some(key => Object.hasOwn(body, key))) throw new ApiError("FORBIDDEN");
}

module.exports = { schemas, query, pathId, uuid, checkAccountFields };
