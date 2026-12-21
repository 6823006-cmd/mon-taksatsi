import { API_BASE } from "./api.js";
import { productPhotos } from "./product-photos.js";
import { catalogVariantLabel } from "./catalog-price.js";
import { showToast } from "../toast.js";

// ==========================================
// МОН ТАКСАЦИ ХХК — САГСНЫ ҮЙЛЧИЛГЭЭ
// src/js/services/cart.js
// ==========================================

const CART_KEY = "mon_taksatsi_cart";

// ==========================================
// ТУСЛАХ ФУНКЦҮҮД
// ==========================================

function validId(value) {
  const id = Number(value);

  return (
    value !== null &&
    value !== undefined &&
    value !== "" &&
    Number.isSafeInteger(id) &&
    id > 0
  );
}

function validQuantity(value) {
  const quantity = Number(value);

  return (
    Number.isSafeInteger(quantity) &&
    quantity > 0
  );
}

function validPrice(value) {
  const price = Number(value);

  return (
    value !== null &&
    value !== undefined &&
    value !== "" &&
    Number.isSafeInteger(price) &&
    price > 0
  );
}

function notify(message, success = false, photo) {
  try {
    showToast(message, success, photo);
  } catch {
    console.log(message);
  }
}

function normalizeItem(item) {
  if (!item || typeof item !== "object") {
    return null;
  }

  // Демо бүтээгдэхүүн болон хуучин буруу ID-г
  // SQLite бүтээгдэхүүн гэж үзэхгүй.
  if (!validId(item.id)) {
    return null;
  }

  if (!validPrice(item.price)) {
    return null;
  }

  if (!validQuantity(item.quantity)) {
    return null;
  }

  const stock = Number(item.stock);

  // Хуучин сагсанд stock талбар байхгүй бол
  // үлдэгдлийг таамаглахгүй.
  if (
    !Number.isSafeInteger(stock) ||
    stock <= 0
  ) {
    return null;
  }

  return {
    id: Number(item.id),
    name: String(item.name || "Мод, суулгац"),
    category: String(
      item.category || "Мод, суулгац"
    ),
    image: String(item.image || ""),
    ...(item.variant ? { variant: String(item.variant), bundle: Number(item.bundle) || 1 } : {}),
    price: Number(item.price),
    stock,
    quantity: Math.min(
      Number(item.quantity),
      stock
    )
  };
}

function readStoredCart() {
  try {
    const raw = JSON.parse(
      localStorage.getItem(CART_KEY) || "[]"
    );

    return Array.isArray(raw) ? raw : [];
  } catch (error) {
    console.error(
      "Сагсны мэдээлэл уншихад алдаа гарлаа:",
      error
    );

    return [];
  }
}

function saveCart(cart) {
  try {
    localStorage.setItem(
      CART_KEY,
      JSON.stringify(cart)
    );

    window.dispatchEvent(
      new Event("cart-updated")
    );

    return true;
  } catch (error) {
    console.error(
      "Сагс хадгалахад алдаа гарлаа:",
      error
    );

    return false;
  }
}

// ==========================================
// САГСНЫ МЭДЭЭЛЭЛ УНШИХ
// ==========================================

export function getCart() {
  const stored = readStoredCart();
  const normalized = [];
  const seen = new Set();

  for (const item of stored) {
    const product = normalizeItem(item);

    if (!product) continue;

    if (seen.has(product.id)) {
      continue;
    }

    seen.add(product.id);
    normalized.push(product);
  }

  // Хуучин эсвэл хүчингүй бүтээгдэхүүнийг
  // цэвэрлэнэ. Энд event үүсгэхгүй.
  if (
    JSON.stringify(stored) !==
    JSON.stringify(normalized)
  ) {
    try {
      localStorage.setItem(
        CART_KEY,
        JSON.stringify(normalized)
      );
    } catch (error) {
      console.error(error);
    }
  }

  return normalized;
}

// ==========================================
// САГСАНД БҮТЭЭГДЭХҮҮН НЭМЭХ
// ==========================================

export function addToCart(product) {
  if (!product || !validId(product.id)) {
    notify("Бүтээгдэхүүний мэдээлэл буруу байна.");
    return false;
  }

  if (!validPrice(product.price)) {
    notify("Бүтээгдэхүүний үнэ бүртгэгдээгүй.");
    return false;
  }

  const stock = Number(product.stock);

  if (
    !Number.isSafeInteger(stock) ||
    stock <= 0
  ) {
    notify("Энэ бүтээгдэхүүний үлдэгдэл дууссан.");
    return false;
  }

  const cart = getCart();
  const id = Number(product.id);
  const variant = catalogVariantLabel(product);
  const variantData = variant ? { variant, bundle: product.catalog_offer.bundle } : {};

  const existing = cart.find(
    item => item.id === id
  );

  if (existing) {
    // Бүтээгдэхүүний хамгийн сүүлийн
    // мэдэгдэж буй мэдээллийг шинэчилнэ.
    existing.name = String(product.name || existing.name);
    existing.category = String(
      product.category || existing.category
    );
    existing.image = String(
      product.image || existing.image
    );
    existing.price = Number(product.price);
    existing.stock = stock;
    Object.assign(existing, variantData);

    if (existing.quantity >= stock) {
      notify(
        "Нөөцийн дээд хэмжээнд хүрсэн байна."
      );
      return false;
    }

    existing.quantity += 1;
  } else {
    cart.push({
      id,
      name: String(product.name || "Мод, суулгац"),
      category: String(
        product.category || "Мод, суулгац"
      ),
      image: String(product.image || ""),
      ...variantData,
      price: Number(product.price),
      stock,
      quantity: 1
    });
  }

  const saved = saveCart(cart);

  if (saved) {
    notify(product.name || "Мод, суулгац", true, productPhotos(product)[0]);
  }

  return saved;
}

// ==========================================
// БҮТЭЭГДЭХҮҮНИЙ ТОО ӨӨРЧЛӨХ
// ==========================================

// change = +1 эсвэл -1
// Өмнөх pages/cart.js кодтой нийцүүлсэн.

export function updateCartQuantity(productId, change) {
  if (!validId(productId)) return false;

  const difference = Number(change);

  if (
    !Number.isSafeInteger(difference) ||
    difference === 0
  ) {
    return false;
  }

  const cart = getCart();

  const item = cart.find(
    product => product.id === Number(productId)
  );

  if (!item) return false;

  const nextQuantity = item.quantity + difference;

  if (nextQuantity <= 0) {
    return removeFromCart(productId);
  }

  if (nextQuantity > item.stock) {
    notify(
      `Үлдэгдэл ${item.stock} ${item.bundle > 1 ? "багц" : "ширхэг"} байна.`
    );
    return false;
  }

  item.quantity = nextQuantity;

  return saveCart(cart);
}

// ==========================================
// САГСНААС БҮТЭЭГДЭХҮҮН УСТГАХ
// ==========================================

export function removeFromCart(productId) {
  if (!validId(productId)) return false;

  const cart = getCart();

  const updatedCart = cart.filter(
    item => item.id !== Number(productId)
  );

  if (updatedCart.length === cart.length) {
    return false;
  }

  return saveCart(updatedCart);
}

// ==========================================
// САГСЫГ ХООСЛОХ
// ==========================================

export function clearCart() {
  return saveCart([]);
}

export function removePurchasedItems(items) {
  const ordered = new Map(items.map(item => [item.productId, item.quantity]));
  const remaining = getCart().flatMap(item => {
    const quantity = item.quantity - (ordered.get(item.id) || 0);
    return quantity > 0 ? [{ ...item, quantity }] : [];
  });
  return saveCart(remaining);
}

// ==========================================
// САГСАН ДАХЬ НИЙТ ШИРХЭГ
// ==========================================

export function getCartCount() {
  return getCart().reduce(
    (total, item) => total + item.quantity,
    0
  );
}

// ==========================================
// САГСНЫ НИЙТ ҮНИЙН ДҮН
// ==========================================

export function getCartTotal() {
  return getCart().reduce(
    (total, item) =>
      total + item.price * item.quantity,
    0
  );
}

// ==========================================
// SQLITE-ИЙН МЭДЭЭЛЛЭЭР САГС ШИНЭЧЛЭХ
// ==========================================

// Энэ функцийг checkout хэсэгт ашиглаж болно.
// Серверээс бүтээгдэхүүний бодит үнэ,
// үлдэгдлийг уншиж сагсыг шинэчилнэ.

export async function refreshCartFromServer() {
  const cart = getCart();

  if (cart.length === 0) {
    return [];
  }

  const response = await fetch(
    API_BASE + "/api/products"
  );

  if (!response.ok) {
    throw new Error(
      "Бүтээгдэхүүний мэдээлэл авах боломжгүй."
    );
  }

  const data = await response.json();

  if (
    !data.success ||
    !Array.isArray(data.products)
  ) {
    throw new Error(
      "Серверээс буруу мэдээлэл ирлээ."
    );
  }

  const productMap = new Map();
  for (const product of data.products) {
    productMap.set(Number(product.id), product);
    for (const id of product.merged_product_ids || []) productMap.set(Number(id), product);
  }

  const updatedCart = new Map();
  for (const item of cart) {
    const product = productMap.get(item.id);

    // Устсан, үнэгүй эсвэл нөөцгүй болсон
    // бүтээгдэхүүнийг сагснаас хасна.
    if (
      !product ||
      !validPrice(product.price) ||
      !validQuantity(product.stock)
    ) {
      continue;
    }

    const id = Number(product.id);
    const variant = catalogVariantLabel(product);
    const quantity = (updatedCart.get(id)?.quantity || 0) + item.quantity;
    updatedCart.set(id, {
      id,
      name: String(product.name),
      category: String(
        product.category || "Мод, суулгац"
      ),
      image: productPhotos(product)[0]?.url || "",
      ...(variant ? { variant, bundle: product.catalog_offer.bundle } : {}),
      price: Number(product.price),
      stock: Number(product.stock),
      quantity: Math.min(
        quantity,
        Number(product.stock)
      )
    });
  }

  const items = [...updatedCart.values()];
  saveCart(items);
  return items;
}
