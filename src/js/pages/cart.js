import { escapeHTML } from "../utils/html.js";

import {
  getCart,
  getCartCount,
  getCartTotal,
  updateCartQuantity,
  removeFromCart,
  refreshCartFromServer
} from "../services/cart.js";
import { productImageSource, productPhotos } from "../services/product-photos.js";
import { paymentStepper } from "./payment.js";

// ==========================================
// МОН ТАКСАЦИ ХХК
// САГСНЫ ХУУДАС
// src/js/pages/cart.js
// ==========================================

function money(price) {
  return (
    (Number(price) || 0).toLocaleString("mn-MN") +
    " ₮"
  );
}

function safeImage(value) {
  if (!value) return "";

  try {
    const url = new URL(
      value,
      window.location.href
    );

    if (
      url.protocol === "https:" ||
      url.protocol === "http:"
    ) {
      return escapeHTML(url.href);
    }
  } catch {
    return "";
  }

  return "";
}

// ==========================================
// ХООСОН САГС
// ==========================================

function emptyCartHTML() {
  return `
    <section class="mt-cart-empty" aria-labelledby="mt-cart-empty-title">
      <div class="mt-cart-empty-art mt-basket-scene" aria-hidden="true">
        <div class="mt-basket-angle"><div class="mt-basket-model">
          ${Array.from({ length: 20 }, (_, index) => `<span class="mt-basket-slats" style="--basket-angle: ${index * 18}deg"></span>`).join("")}
          <span class="mt-basket-bottom"></span><span class="mt-basket-rim"></span>
          <span class="mt-basket-handle"></span><span class="mt-basket-handle is-back"></span>
        </div></div>
      </div>
      <div class="mt-cart-empty-copy">
        <h2 id="mt-cart-empty-title">Таны сагс хоосон байна</h2>
        <p>Бүтээгдэхүүнээс сонголтоо хийж, сагсандаа нэмээрэй.</p>
        <a href="#/products" class="mt-cart-primary">
          Бүтээгдэхүүн үзэх
          <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
        </a>
      </div>
    </section>
  `;
}

// ==========================================
// САГСНЫ БҮТЭЭГДЭХҮҮН
// ==========================================

function cartItemHTML(item) {
  const id = Number(item.id);
  const name = escapeHTML(item.name);
  const category = escapeHTML(
    item.category || "Мод, суулгац"
  );

  const photo = productPhotos(item)[0];
  const studio = photo?.studio;
  const image = photo ? escapeHTML(productImageSource(photo)) : safeImage(item.image);
  const quantity = Number(item.quantity) || 1;
  const stock = Number(item.stock) || 0;

  const maxReached = quantity >= stock;

  return `
    <article class="mt-cart-item">

      <div class="mt-cart-image${studio || photo?.cutout ? " mt-cart-image-studio" : ""}${photo?.cutout ? " store-catalog-cutout" : ""}">
        ${image ? `
          <img
            src="${image}"
            alt="${name}"
            ${studio ? `data-studio-light="${escapeHTML(studio.light)}" data-studio-dark="${escapeHTML(studio.dark)}"` : ""}
            loading="lazy"
          >
        ` : `
          <i class="fa-solid fa-tree"></i>
        `}
      </div>

      <div class="mt-cart-item-info">

        <span class="mt-cart-category">
          ${category}
        </span>

        <h3>${name}</h3>
        ${item.variant ? `<p class="mt-cart-stock">${escapeHTML(item.variant)}</p>` : ""}

        <p class="mt-cart-price">
          ${money(item.price)}
        </p>

        <p class="mt-cart-stock">
          Үлдэгдэл: ${stock} ${item.bundle > 1 ? "багц" : "ширхэг"}
        </p>

        <div class="mt-cart-item-bottom">

          <div class="mt-cart-quantity">

            <button
              type="button"
              data-action="decrease"
              data-id="${id}"
              aria-label="${name} тоо ширхэг хасах"
            >
              −
            </button>

            <span>${quantity}</span>

            <button
              type="button"
              data-action="increase"
              data-id="${id}"
              aria-label="${name} тоо ширхэг нэмэх"
              ${maxReached ? "disabled" : ""}
            >
              +
            </button>

          </div>

          <strong>
            ${money(item.price * quantity)}
          </strong>

        </div>
      </div>

      <button
        class="mt-cart-remove"
        type="button"
        data-action="remove"
        data-id="${id}"
        aria-label="${name} сагснаас устгах"
      >
        <i class="fa-solid fa-trash-can"></i>
      </button>

    </article>
  `;
}

// ==========================================
// ЗАХИАЛГЫН ХУРААНГУЙ
// ==========================================

function cartSummaryHTML(count, total) {
  return `
    <aside class="mt-cart-summary">

      <h2>Захиалгын хураангуй</h2>

      <div class="mt-cart-summary-row">
        <span>Бүтээгдэхүүний тоо</span>
        <strong>${count} ширхэг</strong>
      </div>

      <div class="mt-cart-summary-row">
        <span>Бүтээгдэхүүний дүн</span>
        <strong>${money(total)}</strong>
      </div>

      <div class="mt-cart-summary-row">
        <span>Хүргэлт</span>
        <strong>Тохиролцоно</strong>
      </div>

      <div class="mt-cart-summary-total">
        <span>Нийт дүн</span>
        <strong>${money(total)}</strong>
      </div>

      <button
        class="mt-cart-checkout"
        id="checkout-button"
        type="button"
      >
        Захиалга үргэлжлүүлэх
        <i class="fa-solid fa-arrow-right"></i>
      </button>

      <p class="mt-cart-secure">
        <i class="fa-solid fa-leaf"></i>
        Ногоон ирээдүйн төлөө
      </p>

    </aside>
  `;
}

// ==========================================
// САГСНЫ ҮНДСЭН ХУУДАС
// ==========================================

export function CartPage() {
  const cart = getCart();
  const count = getCartCount();
  const total = getCartTotal();

  return `
    <section class="mt-cart-page">
      <div class="mt-cart-container">

        <div class="mt-cart-heading">
          <h1>Миний сагс</h1>
        </div>
        ${paymentStepper(0)}

        <div
          id="cart-message"
          role="status"
          aria-live="polite"
        ></div>

        ${cart.length === 0
          ? emptyCartHTML()
          : `
            <div class="mt-cart-layout">

              <div class="mt-cart-products">

                <div class="mt-cart-section-title">
                  <h2>Сонгосон бүтээгдэхүүн</h2>
                  <span>${count} ширхэг</span>
                </div>

                ${cart.map(cartItemHTML).join("")}

                <a
                  href="#/products"
                  class="mt-cart-continue"
                >
                  <i class="fa-solid fa-arrow-left"></i>
                  Үргэлжлүүлэн бүтээгдэхүүн үзэх
                </a>

              </div>

              ${cartSummaryHTML(count, total)}

            </div>
          `}
      </div>
    </section>
  `;
}

// ==========================================
// ХУУДСЫГ ДАХИН ЗУРАХ
// ==========================================

function redrawCart() {
  const currentPage = document.querySelector(
    ".mt-cart-page"
  );

  if (!currentPage) return;

  const wrapper = document.createElement("div");
  wrapper.innerHTML = CartPage();

  const newPage = wrapper.firstElementChild;

  if (!newPage) return;

  currentPage.replaceWith(newPage);
}

// ==========================================
// ҮЙЛДЛИЙН ТОВЧЛУУРУУД
// ==========================================

function handleCartClick(event) {
  const button = event.target.closest(
    "button[data-action]"
  );

  if (!button) return;

  const id = Number(button.dataset.id);
  const action = button.dataset.action;

  if (
    !Number.isSafeInteger(id) ||
    id <= 0
  ) {
    return;
  }

  if (action === "increase") {
    updateCartQuantity(id, 1);
  }

  if (action === "decrease") {
    updateCartQuantity(id, -1);
  }

  if (action === "remove") {
    removeFromCart(id);
  }

  redrawCart();
}

// ==========================================
// ЗАХИАЛГА РУУ ШИЛЖИХ
// ==========================================

async function handleCheckout(button) {
  if (getCart().length === 0) {
    alert("Таны сагс хоосон байна.");
    return;
  }

  button.disabled = true;

  const originalText = button.innerHTML;

  button.textContent = "Нөөц шалгаж байна...";

  try {
    // SQLite-ийн бодит үнэ, үлдэгдлийг
    // дахин уншиж сагсыг шинэчилнэ.
    const before = getCart();

    const updated = await refreshCartFromServer();

    if (updated.length === 0) {
      redrawCart();

      alert(
        "Сагсан дахь бүтээгдэхүүнүүдийн нөөц " +
        "дууссан эсвэл бүртгэлээс хасагдсан байна."
      );

      return;
    }

    const changed =
      JSON.stringify(before) !==
      JSON.stringify(updated);

    if (changed) {
      redrawCart();

      alert(
        "Бүтээгдэхүүний үнэ эсвэл үлдэгдэл " +
        "өөрчлөгдсөн байна. " +
        "Шинэчлэгдсэн сагсаа шалгаад " +
        "дахин үргэлжлүүлнэ үү."
      );

      return;
    }

    window.location.hash = "#/checkout";

  } catch (error) {
    console.error(
      "Сагсны нөөц шалгах алдаа:",
      error
    );

    alert(
      "Сервертэй холбогдож чадсангүй. " +
      "Интернэт болон серверээ шалгана уу."
    );

  } finally {
    if (button.isConnected) {
      button.disabled = false;
      button.innerHTML = originalText;
    }
  }
}

// ==========================================
// САГСНЫ ХУУДСЫГ АЖИЛЛУУЛАХ
// ==========================================

export function initCartPage() {
  const page = document.querySelector(
    ".mt-cart-page"
  );

  if (!page) return;

  // Нэг хуудас дээр event-ийг
  // давхар бүртгэхээс сэргийлнэ.
  if (page.dataset.initialized === "true") {
    return;
  }

  page.dataset.initialized = "true";

  // Event delegation ашигласан тул
  // сагс дахин зурагдсан ч ажиллана.
  const app = document.getElementById("app");

  if (!app) return;

  if (app.dataset.cartEventsBound !== "true") {
    app.dataset.cartEventsBound = "true";

    app.addEventListener("click", event => {
      if (!event.target.closest(".mt-cart-page")) {
        return;
      }

      const actionButton = event.target.closest(
        "button[data-action]"
      );

      if (actionButton) {
        handleCartClick(event);
        return;
      }

      const checkoutButton = event.target.closest(
        "#checkout-button"
      );

      if (checkoutButton) {
        handleCheckout(checkoutButton);
      }
    });
  }

  // Хуудас нээгдэхэд SQLite-ийн мэдээллээр
  // сагсны үнэ болон нөөцийг шинэчилнэ.
  const previous = JSON.stringify(getCart());

  refreshCartFromServer()
    .then(updated => {
      if (!page.isConnected) return;

      if (
        JSON.stringify(updated) !== previous
      ) {
        redrawCart();

        const message = document.getElementById(
          "cart-message"
        );

        if (message) {
          message.textContent =
            "Сагсны мэдээлэл шинэчлэгдлээ. " +
            "Үнэ болон үлдэгдлээ шалгана уу.";

          message.className =
            "notification is-info is-light mb-4";
        }
      }
    })
    .catch(error => {
      console.warn(
        "Сагсны мэдээллийг шинэчилж чадсангүй:",
        error.message
      );

      const message = document.getElementById(
        "cart-message"
      );

      if (message) {
        message.textContent =
          "Сервертэй холбогдож чадсангүй. " +
          "Захиалга үргэлжлүүлэхээс өмнө " +
          "серверээ шалгана уу.";

        message.className =
          "notification is-warning is-light mb-4";
      }
    });
}
