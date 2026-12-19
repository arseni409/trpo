const MAX_ARRAY_LENGTH = 10000;

function sort(req, res) {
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
}

module.exports = sort;
