const { transaction } = require("./db");
const { ApiError } = require("./errors");

async function catalog(db, user, query) {
  const { id, category, search } = query;
  const { rows } = await db.query(
    `SELECT p.id, p.name, c.name AS category, p.price_minor AS "priceMinor",
       p.is_archived AS "isArchived",
       json_agg(json_build_object('id',s.id,'size',s.size,'stock',s.stock) ORDER BY s.id) AS sizes
     FROM products p JOIN categories c ON c.id=p.category_id
     JOIN product_sizes s ON s.product_id=p.id
     WHERE ($1 OR NOT p.is_archived) AND ($2::int IS NULL OR p.id=$2)
       AND ($3::text IS NULL OR c.name=$3)
     GROUP BY p.id,c.name ORDER BY p.id`, [user?.role === "ADMIN", id, category]);
  // Поиск на кириллице не зависит от локали PostgreSQL.
  const products = search ? rows.filter(p => p.name.toLowerCase().includes(search.toLowerCase())) : rows;
  if (!id) return products;
  if (!products.length) throw new ApiError("PRODUCT_NOT_FOUND");
  return products[0];
}

async function save(pool, user, body, id) {
  return transaction(pool, async db => {
    let categoryId;
    if (body.category) {
      const result = await db.query(
        `INSERT INTO categories(name) VALUES ($1)
         ON CONFLICT(name) DO UPDATE SET name=excluded.name RETURNING id`, [body.category]);
      categoryId = result.rows[0].id;
    }
    const fields = [body.name, categoryId, body.priceMinor];
    if (id) {
      const updated = await db.query(
        `UPDATE products SET name=coalesce($1,name), category_id=coalesce($2,category_id),
           price_minor=coalesce($3,price_minor), is_archived=coalesce($4,is_archived)
         WHERE id=$5`, [...fields, body.isArchived, id]);
      if (!updated.rowCount) throw new ApiError("PRODUCT_NOT_FOUND");
    } else {
      const result = await db.query(
        "INSERT INTO products(name,category_id,price_minor) VALUES ($1,$2,$3) RETURNING id", fields);
      id = result.rows[0].id;
    }
    for (const { size, stock } of body.sizes || []) {
      await db.query(
        `INSERT INTO product_sizes(product_id,size,stock) VALUES ($1,$2,$3)
         ON CONFLICT(product_id,size) DO UPDATE SET stock=excluded.stock`, [id, size, stock]);
    }
    return catalog(db, user, { id });
  });
}

module.exports = { catalog, save };
