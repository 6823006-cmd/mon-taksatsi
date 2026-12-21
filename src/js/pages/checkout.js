import { escapeHTML } from "../utils/html.js";
import { API_BASE } from "../services/api.js";
import { checkoutKey, completeCheckout, rememberOrder, savedOrders } from "../services/order-history.js";
import { openWireCheckout, orderRequest, PAYMENT_LABELS } from "../services/payments.js";
import {
  getCart,
  removePurchasedItems,
  refreshCartFromServer
} from "../services/cart.js";

// ==========================================
// МОН ТАКСАЦИ ХХК — ЗАХИАЛГЫН ХУУДАС
// src/js/pages/checkout.js
// ==========================================

const API_URL = API_BASE + "/api/orders";

const SUCCESS_KEY =
  "mon_taksatsi_pending_success";

// ==========================================
// ТУСЛАХ ФУНКЦҮҮД
// ==========================================

function money(value) {
  return Number(value || 0).toLocaleString("mn-MN") + " ₮";
}

function getPendingSuccess() {
  try {
    const value = JSON.parse(
      sessionStorage.getItem(SUCCESS_KEY) || "null"
    );

    return value?.orderNumber ? value : null;
  } catch {
    return null;
  }
}

function savePendingSuccess(order) {
  try {
    sessionStorage.setItem(
      SUCCESS_KEY,
      JSON.stringify({
        orderNumber: order.orderNumber,
        total: order.total,
        paymentMethod: order.paymentMethod
      })
    );
  } catch (error) {
    console.warn("Амжилтын мэдээлэл хадгалагдсангүй:", error);
  }
}

function clearPendingSuccess() {
  try {
    sessionStorage.removeItem(SUCCESS_KEY);
  } catch (error) {
    console.warn(error);
  }
}

// ==========================================
// ХООСОН САГС
// ==========================================

function emptyCheckoutHTML() {
  return `
    <section class="mt-checkout-page">
      <div class="mt-checkout-container">
        <a href="#/cart" class="mt-checkout-back">
          <i class="fa-solid fa-arrow-left"></i>
          Сагс руу буцах
        </a>

        <div class="mt-checkout-heading">
          <h1>Таны сагс хоосон байна</h1>
          <span>
            Захиалга хийхийн тулд
            мод, суулгацаа сонгоно уу.
          </span>
        </div>

        <a href="#/products" class="mt-checkout-submit">
          Бүтээгдэхүүн үзэх
          <i class="fa-solid fa-arrow-right"></i>
        </a>
      </div>
    </section>
  `;
}

// ==========================================
// ЗАХИАЛГЫН ХУРААНГУЙ
// ==========================================

function summaryHTML(cart, fulfillment = "delivery") {
  const count = cart.reduce(
    (total, item) => total + Number(item.quantity),
    0
  );

  const total = cart.reduce(
    (sum, item) =>
      sum + Number(item.price) * Number(item.quantity),
    0
  );

  return `
    <aside class="mt-checkout-summary">
      <h2>Захиалгын хураангуй</h2>

      ${cart.map(item => `
        <div class="mt-checkout-product">
          <span>
            ${escapeHTML(item.name)}
            × ${Number(item.quantity)}${item.bundle > 1 ? " багц" : ""}
            ${item.variant ? `<small class="mt-checkout-variant">${escapeHTML(item.variant)}</small>` : ""}
          </span>

          <strong>
            ${money(item.price * item.quantity)}
          </strong>
        </div>
      `).join("")}

      <div class="mt-checkout-product">
        <span>Нийт тоо ширхэг</span>
        <strong>${count}</strong>
      </div>

      <div class="mt-checkout-product">
        <span>Авах хэлбэр</span>
        <strong>${fulfillment === "pickup" ? "Очиж авах" : "Хүргэлтээр"}</strong>
      </div>

      <div class="mt-checkout-total">
        <span>Бүтээгдэхүүний нийт дүн</span>
        <strong>${money(total)}</strong>
      </div>

      <p class="mt-checkout-note">
        Бүтээгдэхүүний үнэ, үлдэгдлийг
        захиалга илгээхээс өмнө шалгана.
        ${fulfillment === "delivery" ? "Хүргэлтийн төлбөр тусгагдаагүй." : ""}
      </p>
    </aside>
  `;
}

// ==========================================
// ЗАХИАЛГЫН ХУУДАС
// ==========================================

export function CheckoutPage() {
  const cart = getCart();
  const pendingSuccess = getPendingSuccess();

  if (cart.length === 0 && !pendingSuccess) {
    return emptyCheckoutHTML();
  }

  return `
    <section class="mt-checkout-page">
      <div class="mt-checkout-container">

        <a href="#/cart" class="mt-checkout-back">
          <i class="fa-solid fa-arrow-left"></i>
          Сагс руу буцах
        </a>

        <div class="mt-checkout-heading">
          <h1>Захиалгын мэдээлэл</h1>
        </div>

        <div class="mt-checkout-layout">

          <form
            id="mt-checkout-form"
            class="mt-checkout-form"
          >

            <h2>
              <i class="fa-regular fa-user"></i>
              Хэрэглэгчийн мэдээлэл
            </h2>

            <div class="mt-checkout-fields">

              <div class="mt-checkout-field">
                <label for="customer-name">
                  Овог, нэр *
                </label>

                <input
                  id="customer-name"
                  name="name"
                  type="text"
                  placeholder="Овог, нэрээ оруулна уу"
                  autocomplete="name"
                  maxlength="120"
                  required
                >
              </div>

              <div class="mt-checkout-field">
                <label for="customer-phone">
                  Утасны дугаар *
                </label>

                <input
                  id="customer-phone"
                  name="phone"
                  type="tel"
                  placeholder="Жишээ: 99112233"
                  inputmode="numeric"
                  pattern="[0-9]{8}"
                  maxlength="8"
                  title="8 оронтой утасны дугаар оруулна уу"
                  required
                >
              </div>

              <div class="mt-checkout-field">
                <label for="customer-email">
                  Имэйл хаяг *
                </label>

                <input
                  id="customer-email"
                  name="email"
                  type="email"
                  placeholder="example@gmail.com"
                  autocomplete="email"
                  maxlength="254"
                  required
                >
              </div>

              <div class="mt-checkout-field">
                <label for="order-fulfillment">Захиалгаа авах хэлбэр</label>
                <select id="order-fulfillment" name="fulfillment">
                  <option value="delivery">Хүргүүлэх</option>
                  <option value="pickup">Өөрөө очиж авах</option>
                </select>
              </div>

              <div class="mt-checkout-field" id="order-payment-field" hidden>
                <label for="order-payment-method">Төлбөрийн хэлбэр</label>
                <select id="order-payment-method" name="paymentMethod" disabled>
                  <option value="offline">Дэлгүүртэй тохирох</option>
                  <option value="wire">QPay · QR болон банкны апп</option>
                </select>
              </div>

              <div class="mt-checkout-field" id="order-address-field">
                <label for="customer-address">
                  Хүргэлтийн хаяг *
                </label>

                <textarea
                  id="customer-address"
                  name="address"
                  rows="3"
                  placeholder="Дүүрэг, хороо, дэлгэрэнгүй хаяг"
                  maxlength="500"
                  required
                ></textarea>
              </div>

              <div class="mt-checkout-field">
                <label for="customer-note">
                  Нэмэлт тайлбар
                </label>

                <textarea
                  id="customer-note"
                  name="note"
                  rows="3"
                  placeholder="Нэмэлт мэдээлэл байвал бичнэ үү"
                  maxlength="500"
                ></textarea>
              </div>

            </div>

            <div
              id="mt-checkout-error"
              class="mt-checkout-error"
              role="alert"
              hidden
            ></div>

            <button
              class="mt-checkout-submit"
              id="mt-checkout-submit"
              type="submit"
            >
              Захиалга илгээх
              <i class="fa-solid fa-arrow-right"></i>
            </button>

            <p class="mt-checkout-hint">
              Захиалгын мэдээллээ «Миний захиалгууд» хэсгээс харна уу.
              <a href="#/privacy">Мэдээллийн хамгаалалт</a>
            </p>

          </form>

          <div id="mt-checkout-summary-container">
            ${summaryHTML(cart)}
          </div>

        </div>
      </div>
    </section>
  `;
}

// ==========================================
// АЛДААНЫ МЭДЭГДЭЛ
// ==========================================

function showCheckoutError(message) {
  const element = document.getElementById(
    "mt-checkout-error"
  );

  if (!element) return;

  element.textContent = message;
  element.hidden = false;

  element.style.cssText = `
    display: block;
    margin: 14px 0;
    padding: 14px;
    border-radius: 10px;
    background: #542d2d;
    color: #ffffff;
    text-align: center;
  `;
}

function clearCheckoutError() {
  const element = document.getElementById(
    "mt-checkout-error"
  );

  if (element) {
    element.textContent = "";
    element.hidden = true;
    element.removeAttribute("style");
  }
}

// ==========================================
// САГСНЫ МЭДЭЭЛЭЛ ӨӨРЧЛӨГДСӨН ЭСЭХ
// ==========================================

function cartSignature(cart) {
  return JSON.stringify(
    cart.map(item => ({
      id: Number(item.id),
      name: String(item.name),
      price: Number(item.price),
      stock: Number(item.stock),
      quantity: Number(item.quantity)
    }))
  );
}

function updateSummary() {
  const container = document.getElementById(
    "mt-checkout-summary-container"
  );

  if (container) {
    const fulfillment = document.getElementById("order-fulfillment")?.value;
    container.innerHTML = summaryHTML(getCart(), fulfillment);
  }
}

// ==========================================
// ЗАХИАЛГА ИЛГЭЭХ
// ==========================================

export function initCheckoutPage() {
  const form = document.getElementById(
    "mt-checkout-form"
  );

  const pendingSuccess = getPendingSuccess();

  if (pendingSuccess) {
    showOrderSuccess(pendingSuccess);
    return;
  }

  if (!form) return;

  if (form.dataset.initialized === "true") {
    return;
  }

  form.dataset.initialized = "true";
  void fetch(API_BASE + "/api/payment-options")
    .then(response => response.ok ? response.json() : null)
    .then(options => {
      if (!form.isConnected || !options?.wireQpay) return;
      form.querySelector("#order-payment-field").hidden = false;
      form.elements.paymentMethod.disabled = false;
    })
    .catch(() => {});
  const fulfillmentSelect = form.elements.fulfillment;
  const addressField = document.getElementById("order-address-field");
  function updateFulfillment() {
    const delivery = fulfillmentSelect.value === "delivery";
    addressField.hidden = !delivery;
    form.elements.address.required = delivery;
    form.elements.address.disabled = !delivery;
    updateSummary();
  }
  fulfillmentSelect.addEventListener("change", updateFulfillment);
  updateFulfillment();

  form.addEventListener("submit", async event => {
    event.preventDefault();

    if (!form.reportValidity()) return;

    clearCheckoutError();

    const button = document.getElementById(
      "mt-checkout-submit"
    );

    if (!button || button.disabled) return;

    const formData = new FormData(form);
    const fulfillment = formData.get("fulfillment");

    const customer = {
      name: String(formData.get("name") || "").trim(),
      phone: String(formData.get("phone") || "").trim(),
      email: String(formData.get("email") || "")
        .trim()
        .toLowerCase(),
      address: String(formData.get("address") || "").trim(),
      note: String(formData.get("note") || "").trim()
    };

    if (
      !customer.name ||
      !/^[0-9]{8}$/.test(customer.phone) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email) ||
      (fulfillment === "delivery" && !customer.address)
    ) {
      showCheckoutError(
        "Мэдээллээ бүрэн, зөв бөглөнө үү."
      );
      return;
    }

    const before = getCart();

    if (before.length === 0) {
      showCheckoutError(
        "Таны сагс хоосон байна."
      );
      return;
    }

    const originalButtonHTML = button.innerHTML;

    button.disabled = true;
    button.innerHTML = `
      <i class="fa-solid fa-spinner fa-spin"></i>
      Захиалга шалгаж байна...
    `;

    try {
      // ====================================
      // 1. SQLITE-ИЙН БОДИТ МЭДЭЭЛЭЛ ШАЛГАХ
      // ====================================

      const updatedCart = await refreshCartFromServer();

      if (updatedCart.length === 0) {
        updateSummary();

        throw new Error(
          "Сагсанд захиалах боломжтой бүтээгдэхүүн " +
          "үлдээгүй байна. Сагсаа дахин шалгана уу."
        );
      }

      if (
        cartSignature(before) !==
        cartSignature(updatedCart)
      ) {
        updateSummary();

        throw new Error(
          "Бүтээгдэхүүний үнэ эсвэл үлдэгдэл " +
          "өөрчлөгдсөн байна. " +
          "Шинэчлэгдсэн захиалгаа шалгаад " +
          "дахин баталгаажуулна уу."
        );
      }

      // ====================================
      // 2. СЕРВЕРТ ЗАХИАЛГА ИЛГЭЭХ
      // ====================================

      // Сервер үнэ болон нийт дүнг
      // өөрөө SQLite-оос тооцно.

      const items = updatedCart.map(item => ({
        productId: Number(item.id),
        quantity: Number(item.quantity)
      }));

      const invalidItem = items.some(item =>
        !Number.isSafeInteger(item.productId) ||
        item.productId <= 0 ||
        !Number.isSafeInteger(item.quantity) ||
        item.quantity <= 0
      );

      if (invalidItem) {
        throw new Error(
          "Сагсанд байгаа бүтээгдэхүүний мэдээлэл буруу байна."
        );
      }

      button.innerHTML = `
        <i class="fa-solid fa-spinner fa-spin"></i>
        Захиалга илгээж байна...
      `;

      let response;
      const expectedTotal = updatedCart.reduce((sum, item) => sum + item.price * item.quantity, 0);
      const payload = { customer, items, fulfillment, expectedTotal };
      if (form.elements.paymentMethod.value === "wire") payload.paymentMethod = "wire";
      const key = await checkoutKey(payload);

      try {
        response = await fetch(API_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": key
          },
          body: JSON.stringify(payload)
        });
      } catch (networkError) {
        // Хүсэлт серверт хүрсэн эсэх нь
        // тодорхойгүй тул автоматаар
        // дахин илгээхгүй.
        throw new Error(
          "Серверийн хариу ирсэнгүй. Ижил мэдээллээр дахин оролдоно уу."
        );
      }

      const result = await response.json();

      if (
        !response.ok ||
        !result.success ||
        !result.order?.orderNumber
      ) {
        throw new Error(
          result.message ||
          "Захиалга серверт хадгалагдсангүй."
        );
      }

      // ====================================
      // 3. ЗАХИАЛГЫН ДУГААР ХАДГАЛАХ
      // ====================================

      const order = result.order;

      savePendingSuccess(order);
      rememberOrder(order.orderNumber, order.accessToken);
      completeCheckout();
      removePurchasedItems(items);
      if (!form.isConnected) return;

      button.disabled = true;
      button.innerHTML = `
        <i class="fa-solid fa-check"></i>
        Захиалга бүртгэгдсэн
      `;

      // ====================================
      // 4. АМЖИЛТЫН ЦОНХ
      // ====================================

      showOrderSuccess(order);

    } catch (error) {
      console.error(
        "Захиалгын алдаа:",
        error
      );

      showCheckoutError(error.message);

      button.disabled = false;
      button.innerHTML = originalButtonHTML;
    }
  });
}

// ==========================================
// АМЖИЛТТАЙ ЗАХИАЛГЫН ЦОНХ
// ==========================================

function showOrderSuccess(order) {
  if (!order?.orderNumber) return;

  document.querySelector(".mt-order-dialog[open]")?.remove();
  const dialog = document.createElement("dialog");
  dialog.className = "mt-order-dialog";
  dialog.setAttribute("aria-labelledby", "mt-order-success-title");
  dialog.setAttribute("aria-describedby", "mt-order-success-note");

  dialog.innerHTML = `
    <header class="mt-order-dialog-heading">
      <div class="mt-order-success-icon" aria-hidden="true">
        <i class="fa-solid fa-check"></i>
      </div>
      <h2 id="mt-order-success-title">Захиалга амжилттай бүртгэгдлээ</h2>
    </header>

    <div class="mt-order-number">
      <span>Захиалгын дугаар</span>
      <strong id="mt-created-order-number"></strong>
    </div>

    <p class="mt-order-warning" id="mt-order-success-note">
      Захиалгын дугаар болон утсаар төлөвөө шалгаж болно.
    </p>

    ${order.paymentMethod === "wire" ? `
      <section class="mt-wire-payment" aria-label="QPay төлбөр">
        <p>Төлөх дүн <strong>${money(order.total)}</strong></p>
        <div class="mt-wire-actions">
          <button type="button" class="mt-orders-action" data-wire-action="checkout">QPay төлөх</button>
          <button type="button" class="mt-orders-action" data-wire-action="check">Төлбөр шалгах</button>
        </div>
        <p class="mt-wire-feedback" role="status">QR код уншуулах эсвэл банкны апп-аар төлнө.</p>
      </section>` : ""}

    <button type="button" id="mt-order-done" autofocus>
      Миний захиалгуудыг харах
      <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
    </button>
  `;

  document.body.appendChild(dialog);

  dialog.querySelector(
    "#mt-created-order-number"
  ).textContent = order.orderNumber;

  function finish() {
    clearPendingSuccess();
    dialog.close();
    dialog.remove();
    window.location.hash = "#/orders";
  }
  dialog.querySelector("#mt-order-done").addEventListener("click", finish);
  const paymentButtons = [...dialog.querySelectorAll("[data-wire-action]")];
  for (const button of paymentButtons) {
    button.addEventListener("click", async () => {
      const feedback = dialog.querySelector(".mt-wire-feedback");
      const action = button.dataset.wireAction;
      const accessToken = order.accessToken || savedOrders().find(entry => entry.number === order.orderNumber)?.token;
      if (!accessToken) {
        feedback.textContent = "Захиалгын дугаар, утсаараа захиалгаа нээгээд төлбөрөө шалгана уу.";
        return;
      }
      paymentButtons.forEach(control => { control.disabled = true; });
      feedback.textContent = "Төлбөрийн мэдээлэл авч байна…";
      let paid = false;
      try {
        const data = await orderRequest(`payment/${action}`, { orderNumber: order.orderNumber, accessToken });
        if (!dialog.isConnected) return;
        if (action === "checkout" && data.checkoutUrl) {
          openWireCheckout(data.checkoutUrl);
          clearPendingSuccess();
        } else {
          paid = data.paymentStatus === "paid";
          feedback.textContent = PAYMENT_LABELS[data.paymentStatus] || PAYMENT_LABELS.unpaid;
        }
      } catch (error) {
        feedback.textContent = error.message;
      } finally {
        if (!paid) paymentButtons.forEach(control => { control.disabled = false; });
      }
    });
  }
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    finish();
  });
  dialog.showModal();
}
