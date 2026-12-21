import { escapeHTML } from "../utils/html.js";
import { openWireCheckout, orderRequest, PAYMENT_LABELS, paymentLink, paymentMoney } from "../services/payments.js";
import { ORDER_NUMBER, rememberOrder, savedOrders } from "../services/order-history.js";
import { revealOnScroll } from "../animations.js";
import { productImageSource, productPhotos } from "../services/product-photos.js";
const ORDER_STEPS = ["Шинэ", "Баталгаажсан", "Хүргэлтэд гарсан", "Дууссан"];
function orderStepArt(index, pickup) {
  if (index === 1) return '<svg class="mt-track-check" viewBox="0 0 20 20"><path d="m4 10 4 4 8-9"/></svg>';
  if (index === 2 && !pickup) return '<span class="mt-track-truck"><i class="fa-solid fa-truck"></i><i class="fa-solid fa-tree"></i></span>';
  if (index === 3) return '<span class="mt-track-grow"><i class="fa-solid fa-tree"></i><b></b><b></b><b></b></span>';
  return `<i class="fa-solid ${index === 2 ? "fa-box-open" : "fa-clipboard"}"></i>`;
}
const ORDER_STATUSES = new Map([
  ["Шинэ", ["new", "Таны захиалга баталгаажихыг хүлээж байна."]],
  ["Баталгаажсан", ["confirmed", "Таны захиалгыг баталгаажууллаа."]],
  ["Хүргэлтэд гарсан", ["shipping", "Таны захиалга хүргэлтэд гарлаа."]],
  ["Дууссан", ["complete", "Таны захиалга хүргэгдлээ."]],
  ["Цуцлагдсан", ["cancelled", "Таны захиалга цуцлагдсан."]]
]);

let latestLoad;

function orderDate(value) {
  const date = String(value ?? "");
  const sqliteDate = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
  return new Date(sqliteDate.test(date) ? date.replace(" ", "T") + "Z" : date);
}

function statusLabel(status, pickup) {
  if (status === "Дууссан") return pickup ? "Хүлээн авсан" : "Хүргэгдсэн";
  if (pickup && status === "Хүргэлтэд гарсан") return "Авахад бэлэн";
  return status;
}

function renderProgress(status, pickup) {
  const currentStep = ORDER_STEPS.indexOf(status);
  if (currentStep === -1) return "";
  return `
    <ol class="mt-orders-progress" role="list" aria-label="Захиалгын явц">
      ${ORDER_STEPS.map((step, index) => `
        <li ${index === currentStep ? 'aria-current="step"' : ""}
            class="${index <= currentStep ? "is-reached" : ""}">
          <span class="mt-orders-step-dot" aria-hidden="true">${orderStepArt(index, pickup)}</span>
          <span>${statusLabel(step, pickup)}</span>
        </li>
      `).join("")}
    </ol>
  `;
}

function renderOrder(order) {
  const items = Array.isArray(order.items) ? order.items : [];
  const quantity = items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  const awaitingWire = order.paymentMethod === "wire" && order.paymentStatus !== "paid" && order.status !== "Цуцлагдсан";
  const status = awaitingWire ? "Шинэ" : order.status || "Шинэ";
  const pickup = order.fulfillment === "pickup";
  const [tone, description] = ORDER_STATUSES.get(status) || ["unknown", "Захиалгын одоогийн төлөв."];
  const progressMessage = awaitingWire ? "Төлбөр баталгаажсаны дараа захиалга үргэлжилнэ." :
    pickup && tone === "complete" ? "Та захиалгаа хүлээн авсан байна." :
    pickup && tone === "shipping" ? "Таны захиалга очиж авахад бэлэн." : description;
  const date = orderDate(order.createdAt);
  const money = paymentMoney(order.total);

  return `
    <article class="mt-orders-card" data-order="${escapeHTML(order.orderNumber)}">
      <header class="mt-orders-card-top">
        <div>
          <h3>${escapeHTML(order.orderNumber)}</h3>
          ${Number.isNaN(date.getTime())
            ? "<p>Огноо тодорхойгүй</p>"
            : `<time datetime="${date.toISOString()}">${date.toLocaleString("mn-MN")}</time>`}
        </div>
        <span class="mt-orders-status" data-tone="${tone}">${escapeHTML(awaitingWire
          ? PAYMENT_LABELS[order.paymentStatus] || PAYMENT_LABELS.unpaid
          : statusLabel(status, pickup))}</span>
      </header>

      <div class="mt-orders-progress-box">
        ${renderProgress(status, pickup)}
        <p>${progressMessage}</p>
      </div>

      ${items.length ? `
        <details class="mt-order-details" open>
          <summary>Захиалгын дэлгэрэнгүй</summary>
          <ul class="mt-orders-products" role="list" aria-label="Захиалсан бүтээгдэхүүн">
            ${items.map(item => {
              const photo = productPhotos(item)[0];
              const source = productImageSource(photo);
              return `<li><span class="mt-order-product-name">${source ? `<img src="${escapeHTML(source)}" alt="" loading="lazy" decoding="async" ${photo.studio ? `data-studio-light="${escapeHTML(photo.studio.light)}" data-studio-dark="${escapeHTML(photo.studio.dark)}"` : ""}>` : ""}${escapeHTML(item.name)}</span><strong>${Number(item.quantity || 0)} ш</strong></li>`;
            }).join("")}
          </ul>
        </details>
      ` : ""}

      <div class="mt-orders-card-bottom">
        <span>Нийт ${quantity} ширхэг</span>
        <strong>${money}</strong>
      </div>
      <p class="mt-order-meta">
        ${order.fulfillment === "pickup" ? "Очиж авах" : "Хүргэлт"} · ${PAYMENT_LABELS[order.paymentStatus] || PAYMENT_LABELS.unpaid}
      </p>
      ${order.canCancel || order.canPay || order.canCheckPayment || order.receipt ? `
        <div class="mt-order-controls">
          ${order.canCancel ? '<button type="button" class="mt-orders-action" data-order-action="cancel">Захиалга цуцлах</button>' : ""}
          ${order.receipt ? `<a class="mt-orders-action" href="${paymentLink(order.orderNumber)}">Төлбөрийн баримт</a>` : ""}
          ${!order.receipt && order.paymentMethod === "wire" && (order.canPay || order.canCheckPayment)
            ? `<a class="mt-orders-action" href="${paymentLink(order.orderNumber)}">QPay төлбөр</a>` : ""}
          ${order.paymentMethod !== "wire" && order.canPay ? '<button type="button" class="mt-orders-action" data-order-action="payment/invoice">QPay төлөх</button>' : ""}
          ${order.paymentMethod !== "wire" && (order.canCheckPayment || order.canPay) ? '<button type="button" class="mt-orders-action" data-order-action="payment/check">Төлбөр шалгах</button>' : ""}
          <p role="status" class="mt-order-action-status"></p>
          <div class="mt-order-qr"></div>
        </div>
      ` : ""}
    </article>
  `;
}

function renderState(icon, title, message = "", action = "", empty = false) {
  return `
    <div class="mt-orders-state${empty ? " mt-orders-empty" : ""}">
      <span class="mt-orders-state-icon"><i class="fa-solid ${icon}" aria-hidden="true"></i></span>
      <div class="mt-orders-state-copy">
        <h3>${title}</h3>
        ${message ? `<p>${escapeHTML(message)}</p>` : ""}
      </div>
      ${action}
    </div>
  `;
}

export function OrdersPage() {
  return `
    <section class="mt-orders-page" aria-labelledby="mt-orders-title">
      <div class="mt-orders-shell">
        <header class="mt-orders-hero">
          <h1 id="mt-orders-title">Миний захиалгууд</h1>
        </header>

        <div class="mt-orders-workspace">
          <section class="mt-orders-lookup" aria-labelledby="mt-orders-lookup-title">
            <div class="mt-orders-lookup-heading">
              <span class="mt-orders-lookup-icon" aria-hidden="true"><i class="fa-solid fa-location-dot"></i><span class="mt-track-radar"></span></span>
              <div>
                <h2 id="mt-orders-lookup-title">Захиалга хайх</h2>
                <p id="mt-orders-lookup-help">Захиалгын дугаар болон бүртгүүлсэн утсаа оруулна уу.</p>
              </div>
            </div>

            <form class="mt-orders-form" id="mt-orders-lookup-form">
              <div class="mt-orders-input-wrap">
                <label for="mt-orders-number">Захиалгын дугаар</label>
                <input id="mt-orders-number" type="text" placeholder="MT-1234ABCD" maxlength="43"
                  autocomplete="off" autocapitalize="characters" spellcheck="false"
                  aria-describedby="mt-orders-lookup-help" required>
              </div>
              <div class="mt-orders-input-wrap">
                <label for="mt-orders-phone">Утасны дугаар</label>
                <input id="mt-orders-phone" type="tel" inputmode="numeric" autocomplete="tel-national"
                  pattern="[0-9]{8}" maxlength="8" placeholder="99112233" required>
              </div>
              <button class="mt-orders-action mt-orders-search" type="submit">
                Төлөв шалгах <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
              </button>
              <p id="mt-orders-lookup-message" class="mt-orders-feedback" role="status"></p>
            </form>
          </section>

          <section class="mt-orders-history" aria-labelledby="mt-orders-history-title">
            <header class="mt-orders-history-heading">
              <h2 id="mt-orders-history-title">Захиалгын түүх</h2>
              <span id="mt-orders-count" class="mt-orders-count" hidden></span>
            </header>
            <div id="mt-orders-content"></div>
          </section>
        </div>
      </div>
    </section>
  `;
}

async function loadSavedOrders(lookedUpOrder, activeToken = "") {
  const container = document.getElementById("mt-orders-content");
  const count = document.getElementById("mt-orders-count");
  const load = {};
  latestLoad = load;
  const entries = savedOrders().filter(entry => entry.number !== lookedUpOrder?.orderNumber);
  const verified = entries.filter(entry => entry.token);
  count.hidden = true;

  if (!entries.length && !lookedUpOrder) {
    container.innerHTML = renderState("fa-box-open", "Хадгалсан захиалга алга",
      "Энэ браузерт хадгалсан захиалгууд энд харагдана.",
      `<a class="mt-orders-action" href="#/products">Бүтээгдэхүүн үзэх
        <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></a>`, true);
    return;
  }

  container.innerHTML = `<div role="status">${renderState("fa-spinner fa-spin", "Захиалгуудыг уншиж байна…")}</div>`;
  const results = await Promise.allSettled(verified.map(({ number, token }) =>
    orderRequest("lookup", { orderNumber: number, accessToken: token })));
  if (!container.isConnected || latestLoad !== load) return;

  const orders = lookedUpOrder ? [lookedUpOrder] : [];
  const errors = [];
  const tokens = new Map(verified.map(({ number, token }) => [number, token]));
  if (lookedUpOrder) tokens.set(lookedUpOrder.orderNumber, activeToken);
  results.forEach(result => {
    if (result.status === "fulfilled") orders.push(result.value.order);
    else errors.push(result.reason);
  });

  orders.sort((a, b) => (+orderDate(b.createdAt) || 0) - (+orderDate(a.createdAt) || 0));
  count.textContent = `${orders.length} захиалга`;
  count.hidden = orders.length === 0;
  const loaded = new Set(orders.map(order => order.orderNumber));
  const needsVerification = entries.filter(entry => !loaded.has(entry.number));
  container.innerHTML = `
    ${errors.length ? `<div class="mt-orders-warning">
      <p role="status">${errors.length} захиалгын мэдээллийг уншиж чадсангүй.</p>
      <button type="button" class="mt-orders-action" data-orders-retry>Дахин оролдох</button>
    </div>` : ""}
    <div class="mt-orders-list">${orders.map(renderOrder).join("")}</div>
    ${needsVerification.length ? `<section class="mt-orders-state mt-orders-verify">
      <div class="mt-orders-state-copy">
        <h3>Утсаар дахин баталгаажуулах захиалга</h3>
        <p>Дугаараа сонгоод захиалгад бүртгүүлсэн утсаа оруулна уу.</p>
      </div>
      <div class="mt-order-controls">
        ${needsVerification.map(({ number }) => `<button class="mt-orders-action" type="button" data-verify-order="${escapeHTML(number)}">${escapeHTML(number)}</button>`).join("")}
      </div>
    </section>` : ""}
  `;

  revealOnScroll(container.querySelectorAll(".mt-orders-card"));
  container.querySelector("[data-orders-retry]")?.addEventListener("click", () => loadSavedOrders(lookedUpOrder, activeToken));
  container.querySelectorAll("[data-verify-order]").forEach(button => {
    button.addEventListener("click", () => {
      document.getElementById("mt-orders-number").value = button.dataset.verifyOrder;
      document.getElementById("mt-orders-phone").focus();
    });
  });
  container.querySelectorAll("[data-order-action]").forEach(button => {
    button.addEventListener("click", async () => {
      const action = button.dataset.orderAction;
      const card = button.closest("[data-order]");
      const orderNumber = card.dataset.order;
      if (action === "cancel" && !confirm("Шинэ захиалгаа цуцлах уу?")) return;
      const status = card.querySelector(".mt-order-action-status");
      button.disabled = true;
      status.textContent = "Шалгаж байна…";
      try {
        const accessToken = tokens.get(orderNumber);
        const data = await orderRequest(action, { orderNumber, accessToken });
        if (!card.isConnected) return;
        if (data.order) {
          await loadSavedOrders(data.order, accessToken);
        } else if (action === "payment/checkout" && data.checkoutUrl) {
          openWireCheckout(data.checkoutUrl);
        } else if (["paid", "canceled", "expired", "failed"].includes(data.paymentStatus)) {
          const result = await orderRequest("lookup", { orderNumber, accessToken });
          if (card.isConnected) await loadSavedOrders(result.order, accessToken);
        } else if (/^[A-Za-z0-9+/]+={0,2}$/.test(data.qrImage || "")) {
          const qr = document.createElement("img");
          qr.alt = "QPay төлбөрийн QR код";
          qr.src = "data:image/png;base64," + data.qrImage;
          card.querySelector(".mt-order-qr").replaceChildren(qr);
          status.textContent = "Банкны апп-аар QR кодыг уншуулсны дараа төлбөрөө шалгана уу.";
        } else {
          status.textContent = PAYMENT_LABELS[data.paymentStatus] || PAYMENT_LABELS.unpaid;
        }
      } catch (error) {
        status.textContent = error.message;
      } finally {
        button.disabled = false;
      }
    });
  });
}

function initOrderLookup() {
  const form = document.getElementById("mt-orders-lookup-form");
  const input = document.getElementById("mt-orders-number");
  const phone = document.getElementById("mt-orders-phone");
  const message = document.getElementById("mt-orders-lookup-message");
  const button = form.querySelector("button");
  const lookup = form.closest(".mt-orders-lookup");

  function setMessage(text, tone = "") {
    message.textContent = text;
    message.dataset.tone = tone;
  }

  input.addEventListener("input", () => {
    if (button.disabled) return;
    input.removeAttribute("aria-invalid");
    setMessage("");
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (button.disabled) return;

    const number = input.value.trim().toUpperCase();
    if (!ORDER_NUMBER.test(number)) {
      input.setAttribute("aria-invalid", "true");
      setMessage("Дугаараа MT-1234ABCD загвараар оруулна уу.", "error");
      input.focus();
      return;
    }

    input.value = number;
    input.removeAttribute("aria-invalid");
    input.readOnly = true;
    button.disabled = true;
    lookup.setAttribute("aria-busy", "true");
    setMessage("Захиалгын мэдээлэл шалгаж байна…");

    try {
      const { order, accessToken } = await orderRequest("lookup", { orderNumber: number, phone: phone.value });
      if (!form.isConnected) return;
      rememberOrder(order.orderNumber, accessToken);
      phone.value = "";
      setMessage(`Захиалга олдлоо. Төлөв нь ${statusLabel(order.status || "Шинэ", order.fulfillment === "pickup")}.`, "success");
      void loadSavedOrders(order, accessToken);
    } catch (error) {
      if (form.isConnected) setMessage(error.message, "error");
    } finally {
      input.readOnly = false;
      button.disabled = false;
      lookup.removeAttribute("aria-busy");
    }
  });
}

export async function initOrdersPage(params = new URLSearchParams()) {
  initOrderLookup();
  const orderNumber = params.get("wire");
  if (ORDER_NUMBER.test(orderNumber || "")) {
    document.getElementById("mt-orders-number").value = orderNumber;
    const accessToken = savedOrders().find(entry => entry.number === orderNumber)?.token;
    if (accessToken) {
      location.replace(paymentLink(orderNumber));
      return;
    }
  }
  await loadSavedOrders();
  const selected = params.get("order");
  if (ORDER_NUMBER.test(selected || "")) {
    const card = document.querySelector(`[data-order="${selected}"]`);
    card?.scrollIntoView({ block: "center" });
    if (!card) {
      const field = document.getElementById("mt-orders-number");
      if (field) field.value = selected;
    }
  }
}

