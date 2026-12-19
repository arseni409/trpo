const { transaction } = require("./db");
const { ApiError } = require("./errors");
const { lockCart, contents } = require("./cart");

const columns = 'id, account_id AS "accountId", created_at AS "createdAt", status, total_minor AS "totalMinor"';

async function checkout(pool, user) {
  return transaction(pool, async db => {
    const cartId = await lockCart(db, user.id);
    const { items, totalMinor } = await contents(db, cartId, true);
    if (!items.length) throw new ApiError("CART_EMPTY");
    const { rows: [order] } = await db.query(
      `INSERT INTO orders(account_id,total_minor) VALUES ($1,$2) RETURNING ${columns}`,
      [user.id, totalMinor]);
    for (const item of items) {
      await db.query(
        `INSERT INTO order_items(order_id,product_size_id,product_name,size,unit_price_minor,quantity)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [order.id, item.productSizeId, item.name, item.size, item.priceMinor, item.quantity]);
      await db.query("UPDATE product_sizes SET stock=stock-$1 WHERE id=$2", [item.quantity, item.productSizeId]);
    }
    await db.query("DELETE FROM cart_items WHERE cart_id=$1", [cartId]);
    return order;
  });
}

async function list(db, user) {
  const owner = user.role === "USER" ? user.id : null;
  const result = await db.query(
    `SELECT ${columns} FROM orders WHERE $1::uuid IS NULL OR account_id=$1 ORDER BY id DESC`, [owner]);
  return result.rows;
}

async function changeStatus(db, id, status) {
  const previous = { PROCESSING: "NEW", COMPLETED: "PROCESSING" };
  const result = await db.query(
    `UPDATE orders SET status=$2 WHERE id=$1 AND status=$3 RETURNING ${columns}`,
    [id, status, previous[status]]);
  if (result.rowCount) return result.rows[0];
  const found = await db.query("SELECT FROM orders WHERE id=$1", [id]);
  throw new ApiError(found.rowCount ? "INVALID_STATUS_TRANSITION" : "ORDER_NOT_FOUND");
}

module.exports = { checkout, list, changeStatus };
