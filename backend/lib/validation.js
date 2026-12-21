// Хүсэлтийн утгыг API даяар нэг аргаар хэвийн болгож шалгана.
const text = (value) => String(value ?? "").trim();
const validInteger = (value, min = 0) =>
  value !== "" &&
  value !== null &&
  value !== undefined &&
  Number.isSafeInteger(Number(value)) &&
  Number(value) >= min;

module.exports = { text, validInteger };
