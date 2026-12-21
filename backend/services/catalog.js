const { text, validInteger } = require("../lib/validation");

// Каталогийн хүсэлт, SQLite мөр, API өгөгдлийн хооронд хөрвүүлнэ.
const productFields = [
  "name",
  "category",
  "price",
  "stock",
  "description",
  "image",
  "images_json",
  "height",
  "age",
  "size",
  "packaging",
  "origin",
  "planting_season",
  "sunlight",
  "watering",
  "soil",
  "planting_step1",
  "planting_step2",
  "planting_step3",
  "planting_step4",
  "care_warning"
];
const productCategories = ["Навчит мод", "Шилмүүст мод", "Гоёлын мод", "Гоёлын бут", "Жимсгэний бут", "Бусад"];

function productCategory(body) {
  if (text(body.name).toLocaleLowerCase("mn-MN") === "чацаргана") return "Жимсгэний бут";
  const value = text(body.category).toLocaleLowerCase("mn-MN");
  if (!value || value === "мод" || value === "moд") return "Бусад";
  return productCategories.find(category => category.toLocaleLowerCase("mn-MN") === value);
}

function validImage(value) {
  if (/^(?:\.\/|\/)?images\/[a-z0-9/_%.-]+\.(?:avif|webp|png|jpe?g)$/i.test(value) && !value.includes("..")) return true;
  if (/^\/product-images\/[a-f0-9]{64}\.(?:webp|png|jpg)$/.test(value)) return true;
  try { return new URL(value).protocol === "https:"; }
  catch { return false; }
}

function productImages(body) {
  if (!Array.isArray(body.images ?? [])) return null;
  const images = [body.image, ...(body.images || [])].filter(Boolean);
  if (images.some(value => typeof value !== "string" || value.length > 2048 || !validImage(value.trim()))) return null;
  const unique = [...new Set(images.map(value => value.trim()))];
  return unique.length <= 3 ? unique : null;
}

function formatProduct(row) {
  const { images_json, merged_into, merged_ids, catalog_offer, catalog_archived, ...product } = row;
  const offer = catalog_offer ? JSON.parse(catalog_offer) : null;
  const images = JSON.parse(images_json || "[]");
  return {
    ...product,
    merged_product_ids: JSON.parse(merged_ids || "[]"),
    catalog_reference_only: Boolean(product.catalog_reference_only) && !product.stock,
    catalog_offer: offer,
    catalog_price: offer,
    images: [...new Set([product.image, ...images].filter(Boolean))]
  };
}

function validateProduct(body) {
  if (!text(body.name)) {
    return "Бүтээгдэхүүний нэр оруулна уу.";
  }

  if (!validInteger(body.price)) {
    return "Үнэ буруу байна.";
  }

  if (!validInteger(body.stock)) {
    return "Үлдэгдэл буруу байна.";
  }

  if (!productCategory(body)) return "Ангиллыг жагсаалтаас сонгоно уу.";
  if (!productImages(body)) return "Гурваас ихгүй HTTPS зураг эсвэл дотоод зургийн зам оруулна уу.";
  if (text(body.stock_reason).length > 240) return "Нөөцийн тайлбар хэт урт байна.";
  if (productFields.some(field => typeof body[field] === "string" && body[field].length > 6000)) {
    return "Бүтээгдэхүүний мэдээлэл хэт урт байна.";
  }
  return null;
}

function productValues(body) {
  return productFields.map(field => {
    if (field === "price" || field === "stock") {
      return Number(body[field]);
    }
    if (field === "images_json") return JSON.stringify(productImages(body));
    if (field === "image") return productImages(body)[0] || "";
    if (field === "category") return productCategory(body);
    return text(body[field]);
  });
}

module.exports = { productFields, formatProduct, validateProduct, productValues };
