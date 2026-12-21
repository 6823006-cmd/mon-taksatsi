import { filterCatalog } from "../services/catalog-filters.js";
import { escapeHTML } from "../utils/html.js";
import { API_BASE } from "../services/api.js";
import { productImageSource, productPhotos } from "../services/product-photos.js";
import { addToCart, getCart } from "../services/cart.js";
import { formatPriceRange } from "../services/catalog-price.js";
import { prepareCartFlight } from "../animations.js";

// ==========================================
// МОН ТАКСАЦИ — БҮТЭЭГДЭХҮҮНИЙ ХУУДАС
// ==========================================

const API_URL = API_BASE;

let products = [];

const productCategories = [
  "Бүгд",
  "Навчит мод",
  "Шилмүүст мод",
  "Гоёлын бут",
  "Жимсгэний бут"
];
const hiddenCategories = new Set(["Бусад"]);
const sortOptions = {
  default: "Эрэмбэлэх",
  name: "Нэрээр",
  "price-asc": "Үнэ: багаас их",
  "price-desc": "Үнэ: ихээс бага"
};

// ==========================================
// ТУСЛАХ ФУНКЦҮҮД
// ==========================================

const firstRowNames = ["голт бор", "агч", "үхрийн нүд"];
const featuredNames = ["монос", "улаалзгана", "чацаргана"];

function photoPriority(product) {
  const name = product.name.trim().toLocaleLowerCase("mn-MN");
  const firstRowRank = firstRowNames.indexOf(name);
  if (firstRowRank !== -1) {
    return featuredNames.length + 1 + firstRowNames.length - firstRowRank;
  }
  if (!product.photo) return -1;
  if (!product.photo.reference) return featuredNames.length + 1;
  const rank = featuredNames.indexOf(name);
  return rank === -1 ? 0 : featuredNames.length - rank;
}

function normalizeProduct(item) {
  const photo = productPhotos(item)[0];
  return {
    id: Number(item.id),
    name: String(item.name || ""),
    category: String(item.category || "Бусад"),
    price: Number(item.price),
    stock: Number(item.stock),
    catalog_reference_only: Boolean(item.catalog_reference_only),
    catalog_price: item.catalog_price,
    catalog_offer: item.catalog_offer,
    height: item.height,
    packaging: item.packaging,
    description: String(item.description || ""),
    image: photo?.url || "",
    photo
  };
}

async function fetchProducts(signal) {
  const response = await fetch(`${API_URL}/api/products`, { signal, cache: "no-store" });

  if (!response.ok) {
    throw new Error("Сервертэй холбогдож чадсангүй.");
  }

  const data = await response.json();

  if (!data.success || !Array.isArray(data.products)) {
    throw new Error("Бүтээгдэхүүний мэдээлэл буруу байна.");
  }

  const groups = new Map();
  for (const product of data.products.map(normalizeProduct)) {
    if (!product.catalog_offer) {
      groups.set(product.id, product);
      continue;
    }
    const key = product.catalog_offer.group;
    if (!groups.has(key)) groups.set(key, { ...product, variants: [] });
    groups.get(key).variants.push(product);
  }
  for (const product of groups.values()) product.variants?.sort((first, second) => first.id - second.id);
  return [...groups.values()];
}

function productCareLink(product) {
  return `#/care?db=${encodeURIComponent(product.id)}`;
}

// ==========================================
// ХУУДАСНЫ ҮНДСЭН ЗАГВАР
// ==========================================

function renderCategoryOptions(categories, selected) {
  return categories.map(category => `
    <label class="shop-category">
      <input type="radio" name="product-category" value="${escapeHTML(category)}"
        ${category === selected ? "checked" : ""}>
      <span>${escapeHTML(category)}</span>
    </label>
  `).join("");
}

export function ProductsPage() {
  return `
    <section class="shop-page">
      <div class="shop-container">

        <div class="shop-header">
          <div>
            <h1>Мод, суулгац</h1>
            <p class="shop-description">2026 оны борлуулалт</p>
          </div>

          <details id="product-sort-control" class="shop-sort">
            <summary aria-label="Эрэмбэлэх">
              <i class="fa-solid fa-arrow-down-wide-short" aria-hidden="true"></i>
              <span>${sortOptions.default}</span>
            </summary>
            <fieldset aria-label="Бүтээгдэхүүн эрэмбэлэх">
              ${Object.entries(sortOptions).map(([value, label]) => `
                <label>
                  <input type="radio" name="product-sort" value="${value}" ${value === "default" ? "checked" : ""}>
                  <span>${label} <i class="fa-solid fa-check" aria-hidden="true"></i></span>
                </label>`).join("")}
            </fieldset>
          </details>
        </div>

        <div class="shop-layout">
          <aside class="shop-sidebar" aria-labelledby="shop-filters-title">
            <h2 id="shop-filters-title">Шүүлтүүр</h2>
            <label for="product-search">Бүтээгдэхүүн хайх</label>
            <input id="product-search" type="search" placeholder="Модны нэрээр хайх...">

            <h3>Ангилал</h3>
            <div class="shop-categories" id="shop-category-list">
              ${renderCategoryOptions(productCategories, "Бүгд")}
            </div>

            <h3>Үнийн хязгаар</h3>
            <div class="shop-price-fields">
              <input id="price-min" type="number" min="0" placeholder="Доод үнэ" aria-label="Доод үнэ">
              <input id="price-max" type="number" min="0" placeholder="Дээд үнэ" aria-label="Дээд үнэ">
            </div>

            <button id="clear-filters" type="button">Шүүлтүүр цэвэрлэх</button>
          </aside>

          <div class="shop-main">
            <p class="is-sr-only" id="product-count" role="status">Бүтээгдэхүүн уншиж байна...</p>
            <div class="shop-grid" id="product-grid"></div>
          </div>
        </div>
      </div>
    </section>
  `;
}

// ==========================================
// БҮТЭЭГДЭХҮҮНИЙ КАРТ
// ==========================================

function renderProducts(items, animate) {
  const grid = document.getElementById("product-grid");
  const count = document.getElementById("product-count");
  if (!grid || !count) return;

  count.textContent = `${items.length} бүтээгдэхүүн`;
  if (!items.length) {
    grid.innerHTML = '<p class="shop-empty">Таны хайлтад тохирох бүтээгдэхүүн олдсонгүй.</p>';
    return;
  }

  const cartQuantities = new Map(getCart().map(item => [Number(item.id), item.quantity]));
  // Matching names can be different inventory lots. Keep their identities visible.
  const repeated = new Map();
  for (const product of products) {
    repeated.set(product.name, (repeated.get(product.name) || 0) + 1);
  }
  grid.classList.toggle("store-products-arrive", Boolean(animate));
  grid.innerHTML = items.map((product, index) => {
    const name = escapeHTML(product.name);
    const photo = product.photo;
    const studio = photo?.studio;
    const careLink = productCareLink(product);
    const available = product.price > 0 && product.stock > 0;
    const atLimit = (cartQuantities.get(product.id) || 0) >= product.stock;
    const multiple = product.variants?.length > 1;
    const buttonText = product.catalog_reference_only ? "Нөөц бүртгэгдээгүй" :
      !product.stock ? "Үлдэгдэл дууссан" :
      !product.price ? "Үнэ бүртгэгдээгүй" : atLimit ? "Нөөцийн дээд хэмжээнд хүрсэн" : "Сагсанд нэмэх";
    return `
      <article class="shop-card store-product-card">
        <a class="shop-card-image${studio || photo?.cutout ? " shop-card-studio" : ""}${photo?.cutout ? " store-catalog-cutout" : ""}" href="${careLink}" aria-label="${name} — дэлгэрэнгүй">
          ${photo ? `<img src="${escapeHTML(productImageSource(photo))}" alt="${name}"
             ${studio ? `data-studio-light="${escapeHTML(studio.light)}" data-studio-dark="${escapeHTML(studio.dark)}"` : ""}
             ${index === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">` : '<span class="store-image-missing"><i class="fa-solid fa-seedling" aria-hidden="true"></i> Зураг оруулаагүй</span>'}
        </a>
        <div class="shop-card-info" data-category="${escapeHTML(product.category)}">
          <p class="shop-card-category">${escapeHTML(product.category)}</p>
          <h2><a class="shop-product-link" href="${careLink}">${name}</a></h2>
          ${repeated.get(product.name) > 1 ? `<p class="store-lot">Барааны код #${product.id}</p>` : ""}
          ${product.catalog_offer ? `<ul class="store-catalog-offers" aria-label="Өндөр, үндэс, үнэ">
            ${product.variants.map(variant => `<li>
              <span>${escapeHTML(variant.packaging)} · ${escapeHTML(variant.height)}</span>
              <strong>${variant.price > 0 ? formatPriceRange({ min: variant.price }) : "Үнэ бүртгэгдээгүй"}${variant.catalog_offer.bundle > 1 ? ` / ${variant.catalog_offer.bundle} ш` : ""}</strong>
            </li>`).join("")}
          </ul>` : ""}
          ${multiple ? "" : `<div class="store-card-price">
            ${product.catalog_offer ? "" : `<strong>${product.price > 0 ? formatPriceRange({ min: product.price }) : "Үнэ мэдээлээгүй"}</strong>`}
            ${product.catalog_reference_only ? "" : `<span class="store-stock" data-empty="${product.stock === 0}">${product.stock > 0 ? `${product.stock} ${product.catalog_offer?.bundle > 1 ? "багц" : "ш"} бэлэн` : "Дууссан"}</span>`}
          </div>`}
          <div class="shop-card-actions">
            <a class="shop-care-link" href="${careLink}">Дэлгэрэнгүй, арчилгаа <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></a>
            ${multiple ? `<a class="shop-add-button" href="${careLink}"><i class="fa-solid fa-cart-plus" aria-hidden="true"></i> <span>Өндөр, үндэс сонгох</span></a>` : `<button class="shop-add-button" type="button" data-product-id="${product.id}" ${!available || atLimit ? "disabled" : ""}>
              <i class="fa-solid fa-cart-plus" aria-hidden="true"></i> <span>${buttonText}</span>
            </button>`}
          </div>
        </div>
      </article>`;
  }).join("");
}

// ==========================================
// ХАЙЛТ, ШҮҮЛТҮҮР, ЭРЭМБЭЛЭЛТ
// ==========================================

export async function initProductsPage(params = new URLSearchParams()) {
  const search = document.getElementById("product-search");
  const sort = document.getElementById("product-sort-control");
  const minPrice = document.getElementById("price-min");
  const maxPrice = document.getElementById("price-max");
  const clearButton = document.getElementById("clear-filters");
  const grid = document.getElementById("product-grid");
  const count = document.getElementById("product-count");
  const categoryList = document.getElementById(
    "shop-category-list"
  );

  if (
    !search ||
    !sort ||
    !minPrice ||
    !maxPrice ||
    !clearButton ||
    !grid ||
    !categoryList
  ) {
    return;
  }

  let desiredCategory = params.get("category") || "Бүгд";
  const lifetime = new AbortController();
  const { signal } = lifetime;
  window.addEventListener("hashchange", () => lifetime.abort(), { once: true, signal });
  const sortSummary = sort.querySelector("summary");
  const sortLabel = sortSummary.querySelector("span");

  function closeSort() {
    sort.open = false;
    sortSummary.focus();
  }

  function updateCategories() {
    const allCategories = [
      ...new Set([
        ...productCategories,
        ...products.map(item => item.category)
      ])
    ].filter(category => !hiddenCategories.has(category));

    const selected = allCategories.includes(desiredCategory) ? desiredCategory : "Бүгд";
    categoryList.innerHTML = renderCategoryOptions(allCategories, selected);
  }

  search.value = params.get("q") || "";
  const priceLimit = params.get("max")?.trim();
  const maxValue = Number(priceLimit);
  if (priceLimit && Number.isSafeInteger(maxValue) && maxValue >= 0) {
    maxPrice.value = String(maxValue);
  }

  function applyFilters(animate = false) {
    if (!grid.isConnected) return;
    const filtered = filterCatalog(products, {
      query: search.value,
      category: categoryList.querySelector('input:checked')?.value || "Бүгд",
      minimum: minPrice.value,
      maximum: maxPrice.value,
      sort: sort.querySelector("input:checked").value
    });
    renderProducts(filtered, animate === true);
  }

  search.addEventListener("input", applyFilters);
  sort.addEventListener("change", event => {
    const label = sortOptions[event.target.value];
    sortLabel.textContent = label;
    sortSummary.setAttribute("aria-label", `Эрэмбэлэх: ${label}`);
    applyFilters();
  });
  sortSummary.addEventListener("click", event => {
    event.preventDefault();
    sort.open = !sort.open;
    if (sort.open) sort.querySelector("input:checked").focus();
  });
  sort.addEventListener("click", event => {
    if (event.detail && event.target.matches("input")) closeSort();
  });
  sort.addEventListener("keydown", event => {
    if (!sort.open || (event.key !== "Escape" && !(event.key === "Enter" && event.target.matches("input")))) return;
    event.preventDefault();
    closeSort();
  });
  sort.addEventListener("focusout", event => {
    if (sort.open && event.relatedTarget && !sort.contains(event.relatedTarget)) sort.open = false;
  });
  sort.closest(".shop-page").addEventListener("click", event => {
    if (!sort.contains(event.target)) sort.open = false;
  });
  minPrice.addEventListener("input", applyFilters);
  maxPrice.addEventListener("input", applyFilters);

  categoryList.addEventListener("change", event => {
    desiredCategory = event.target.value;
    applyFilters();
  });

  clearButton.addEventListener("click", () => {
    search.value = "";
    sort.querySelector('input[value="default"]').checked = true;
    sortLabel.textContent = sortOptions.default;
    sortSummary.setAttribute("aria-label", sortOptions.default);
    minPrice.value = "";
    maxPrice.value = "";

    desiredCategory = "Бүгд";
    categoryList.querySelector('input[value="Бүгд"]').checked = true;

    applyFilters();
  });

  // ========================================
  // САГСАНД НЭМЭХ
  // ========================================

  grid.addEventListener("click", event => {
    const button = event.target.closest(
      "[data-product-id]"
    );

    if (!button || button.disabled) return;

    const id = Number(button.dataset.productId);

    const product = products.find(item =>
        item.id === id
    );

    if (!product) return;

    const cartItem = getCart().find(item =>
      Number(item.id) === product.id
    );

    const existingQuantity = Number(
      cartItem?.quantity || 0
    );

    if (
      product.price <= 0 ||
      product.stock <= existingQuantity
    ) {
      alert("Бүтээгдэхүүний нөөц хүрэлцэхгүй байна.");
      return;
    }

    const fly = prepareCartFlight(button.closest(".store-product-card")?.querySelector(".shop-card-image img"));
    if (addToCart({
      ...product,
      stock: product.stock
    })) fly?.();

    applyFilters();
  });

  window.addEventListener(
    "cart-updated",
    applyFilters,
    { signal }
  );

  // ========================================
  // SQLITE-ООС МЭДЭЭЛЭЛ УНШИХ
  // ========================================

  products = [];

  updateCategories();
  applyFilters();

  if (count) {
    count.textContent = "Бүтээгдэхүүн уншиж байна...";
  }

  try {
    const databaseProducts = await fetchProducts(signal);

    if (!grid.isConnected) return;

    products = databaseProducts.sort((a, b) => photoPriority(b) - photoPriority(a));

    updateCategories();
    applyFilters(true);

    let checkingStock = false;
    async function refreshStock() {
      if (!grid.isConnected || document.hidden || checkingStock) return;
      checkingStock = true;
      try {
        const latest = await fetchProducts(signal);
        if (!grid.isConnected) return;
        const stockById = new Map(latest.map(product => [product.id, product.stock]));
        let changed = false;
        for (const product of products) {
          const stock = stockById.get(product.id) ?? 0;
          if (stock === product.stock) continue;
          product.stock = stock;
          changed = true;
        }
        if (changed) applyFilters();
      } catch (error) {
        if (!signal.aborted) console.warn("Нөөцийн тоог шинэчилж чадсангүй.", error);
      } finally {
        checkingStock = false;
      }
    }
    const stockTimer = window.setInterval(refreshStock, 5000);
    signal.addEventListener("abort", () => window.clearInterval(stockTimer), { once: true });
    document.addEventListener("visibilitychange", refreshStock, { signal });
  } catch (error) {
    if (signal.aborted) return;
    console.error(
      "Бүтээгдэхүүн унших алдаа:",
      error
    );

    if (!grid.isConnected) return;

    products = [];
    grid.innerHTML = '<p class="shop-empty">Каталог ачаалж чадсангүй. <button type="button" data-retry-products>Дахин оролдох</button></p>';
    grid.querySelector("[data-retry-products]").onclick = () => location.reload();

    if (count) {
      count.textContent =
        "Сервертэй холбогдсонгүй";
    }
  }
}
