const { transaction } = require("./db");
const { ApiError } = require("./errors");

async function lockCart(db, accountId) {
  const result = await db.query("SELECT id FROM carts WHERE account_id=$1 FOR UPDATE", [accountId]);
  return result.rows[0].id;
}

// При оформлении берём блокировки в одинаковом порядке для всех покупателей.
async function contents(db, cartId, lock = false) {
  const { rows } = await db.query(
    `SELECT p.id AS "productId", s.id AS "productSizeId", p.name, s.size, i.quantity,
       p.price_minor AS "priceMinor", p.is_archived, s.stock
     FROM cart_items i JOIN product_sizes s ON s.id=i.product_size_id
     JOIN products p ON p.id=s.product_id
     WHERE i.cart_id=$1 ORDER BY p.id,s.id
     ${lock ? "FOR UPDATE OF i,p,s" : ""}`, [cartId]);
  if (lock && rows.some(i => i.is_archived || i.stock < i.quantity)) throw new ApiError("STOCK_CONFLICT");
  const items = rows.map(({ is_archived, stock, ...item }) => item);
  const totalMinor = items.reduce((sum, item) => sum + item.priceMinor * item.quantity, 0);
  if (totalMinor > 2147483647) {
    throw new ApiError("VALIDATION_ERROR", [{ field: "totalMinor", message: "Сумма превышает предел integer" }]);
  }
  return { id: cartId, items, totalMinor };
}

async function get(db, user) {
  const result = await db.query("SELECT id FROM carts WHERE account_id=$1", [user.id]);
  return contents(db, result.rows[0].id);
}

async function update(pool, user, body) {
  const { productId, size, quantity } = body;
  return transaction(pool, async db => {
    const cartId = await lockCart(db, user.id);
    const { rows: [item] } = await db.query(
      `SELECT s.id, s.stock, p.is_archived FROM products p
       LEFT JOIN product_sizes s ON s.product_id=p.id AND s.size=$2
       WHERE p.id=$1 FOR SHARE OF p`, [productId, size]);
    if (!item) throw new ApiError("PRODUCT_NOT_FOUND");
    if (!item.id) throw new ApiError("SIZE_NOT_FOUND");
    if (quantity === 0) {
      await db.query("DELETE FROM cart_items WHERE cart_id=$1 AND product_size_id=$2", [cartId, item.id]);
    } else {
      if (item.is_archived || item.stock < quantity) throw new ApiError("STOCK_CONFLICT");
      await db.query(
        `INSERT INTO cart_items(cart_id,product_size_id,quantity) VALUES ($1,$2,$3)
         ON CONFLICT(cart_id,product_size_id) DO UPDATE SET quantity=excluded.quantity`,
        [cartId, item.id, quantity]);
    }
    return contents(db, cartId);
  });
}

module.exports = { lockCart, contents, get, update };
