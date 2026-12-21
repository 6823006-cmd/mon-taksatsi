import { escapeHTML } from "../utils/html.js";
import { ORDER_NUMBER, savedOrders } from "../services/order-history.js";
import { openWireCheckout, orderRequest, paymentLink, paymentMoney } from "../services/payments.js";

const AUTO_CHECK_DELAY_MS = 8_000;
const AUTO_CHECK_ERROR_DELAY_MS = 30_000;
const dateFormat = new Intl.DateTimeFormat("en-GB", {
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  hourCycle: "h23", timeZone: "Asia/Ulaanbaatar"
});
const states = {
  loading: ["fa-spinner fa-spin", "Төлбөрийн мэдээлэл шалгаж байна", "Серверээс захиалгын төлөвийг авч байна."],
  received: ["fa-check", "Захиалга бүртгэгдлээ", "Захиалгын дугаар болон утсаар төлөвөө шалгаж болно."],
  unpaid: ["fa-clipboard", "Төлбөр төлөхөд бэлэн", "QPay нэхэмжлэлээ нээгээд төлнө үү."],
  pending: ["fa-clock-rotate-left", "Төлбөр хүлээгдэж байна", "QR код уншуулах эсвэл банкны апп-аар төлнө үү. Төлөв автоматаар шинэчлэгдэнэ."],
  failed: ["fa-circle-exclamation", "Төлбөр амжилтгүй", "Энэ захиалгын төлбөрийг дахин оролдоно уу."],
  expired: ["fa-clock-rotate-left", "Төлбөрийн хугацаа дууссан", "Төлбөрөө үргэлжлүүлэхийн тулд шинэ нэхэмжлэл үүсгэнэ үү."],
  canceled: ["fa-xmark", "Төлбөр цуцлагдсан", "Та энэ захиалгын төлбөрийг дахин эхлүүлэх боломжтой."],
  orderCanceled: ["fa-xmark", "Захиалга цуцлагдсан", "Шинэ захиалга хийх бол бүтээгдэхүүний жагсаалт руу орно уу."],
  stock: ["fa-box-open", "Барааны үлдэгдэл хүрэлцэхгүй", "Үлдэгдэл дахин нэмэгдсэн үед төлбөрөө үргэлжлүүлж болно."],
  missing: ["fa-circle-info", "Захиалга олдсонгүй", "Захиалгын дугаар болон бүртгэлтэй утсаар хайна уу."],
  error: ["fa-triangle-exclamation", "Төлбөрийн мэдээлэл авахад алдаа гарлаа", "Холболтоо шалгаад дахин оролдоно уу."]
};

export function paymentStepper(current, { offline = false } = {}) {
  const steps = [
    ["Сагс", "fa-cart-shopping"], ["Захиалгын мэдээлэл", "fa-clipboard"],
    ...(offline ? [] : [["QPay төлбөр", "fa-circle-info"]]),
    ["Баталгаажуулалт", current === (offline ? 2 : 3) ? "fa-check" : "fa-clipboard"]
  ];
  return `<ol class="mt-payment-steps${offline ? " mt-payment-steps--offline" : ""}" aria-label="Захиалгын үе шат">${steps
    .map(([label, icon], index) => `<li${index === current ? ' aria-current="step"' : ""}${index < current ? ' class="is-complete"' : ""}>
    <span><i class="fa-solid ${index < current ? "fa-check" : icon}" aria-hidden="true"></i></span>${label}
  </li>`).join("")}</ol>`;
}

export function PaymentPage() {
  return `<section class="mt-checkout-page mt-payment-page">
    <div class="mt-checkout-container">
      <a class="mt-checkout-back" href="#/orders"><i class="fa-solid fa-arrow-left" aria-hidden="true"></i> Захиалгууд</a>
      <div id="mt-payment-content" class="mt-payment-content" aria-busy="true">${paymentStepper(2)}
        ${statusCard("loading")}
      </div>
    </div>
  </section>`;
}

function statusCard(state, message = "") {
  const [icon, title, description] = states[state] || states.error;
  return `<header class="mt-payment-status" data-payment-state="${state}" role="status">
    <span class="mt-payment-status-icon"><i class="fa-solid ${icon}" aria-hidden="true"></i></span>
    <div><h1>${title}</h1><p>${escapeHTML(message || description)}</p></div>
  </header>`;
}

function itemRows(order) {
  return order.items.map(item => `<tr><td>${escapeHTML(item.name)}</td><td>${Number(item.quantity)}</td>
    <td>${paymentMoney(item.price)}</td><td>${paymentMoney(item.price * item.quantity)}</td></tr>`).join("");
}

function itemsTable(order) {
  return `<table class="mt-receipt-items"><thead><tr><th scope="col">Бүтээгдэхүүн</th><th scope="col">Тоо</th>
    <th scope="col">Нэгж үнэ</th><th scope="col">Дүн</th></tr></thead><tbody>${itemRows(order)}</tbody></table>`;
}

function paidDate(value) {
  if (!value) return "—";
  const date = new Date(value.includes(" ") ? value.replace(" ", "T") + "Z" : value);
  if (Number.isNaN(date.getTime())) return "—";
  const parts = Object.fromEntries(dateFormat.formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}.${parts.month}.${parts.day} ${parts.hour}:${parts.minute}`;
}

function receiptDetails(order) {
  const payment = order.receipt;
  return `<dl class="mt-receipt-details">
    <div><dt>Захиалгын дугаар</dt><dd>${escapeHTML(order.orderNumber)}</dd></div>
    <div><dt>Гүйлгээний дугаар</dt><dd>${escapeHTML(payment.transactionId || "—")}</dd></div>
    <div><dt>Төлсөн огноо, цаг</dt><dd>${paidDate(payment.paidAt)}</dd></div>
    <div><dt>Төлбөрийн хэлбэр</dt><dd>${payment.provider === "wire" ? "QPay · Wire" : "QPay"}</dd></div>
    <div><dt>Захиалгаа авах нөхцөл</dt><dd>${order.fulfillment === "pickup" ? "Өөрөө очиж авах" : "Хүргэлтээр"}</dd></div>
    ${payment.wireChargeId && payment.wireChargeId !== payment.transactionId
      ? `<div><dt>Wire лавлагаа</dt><dd>${escapeHTML(payment.wireChargeId)}</dd></div>` : ""}
    </dl>${itemsTable(order)}
    <div class="mt-payment-total"><span>Нийт төлсөн</span><strong>${paymentMoney(payment.amount)}</strong></div>`;
}

function paidReceipt(order) {
  return `${paymentStepper(3)}
    <section class="mt-payment-receipt" data-payment-state="paid">
      <header class="mt-receipt-hero">
        <div class="mt-receipt-art" aria-hidden="true"><i class="fa-solid fa-check"></i>
          <span class="mt-receipt-tree"><i class="fa-solid fa-seedling"></i><i class="fa-solid fa-tree"></i></span></div>
        <div><h1>Төлбөр амжилттай төлөгдлөө!</h1><p>Таны захиалга баталгаажлаа. Биднийг сонгосон танд баярлалаа.</p></div>
      </header>
      <h2>Захиалгын баримт</h2>
      ${receiptDetails(order)}
      <div class="mt-payment-actions">
        <a class="mt-orders-action mt-payment-primary" href="#/orders?order=${encodeURIComponent(order.orderNumber)}">Захиалгын дэлгэрэнгүй харах</a>
        <a class="mt-orders-action" href="#/products">Үргэлжлүүлэн худалдаа хийх</a>
        <button class="mt-orders-action" data-payment="print" type="button">Хэвлэх</button>
        <button class="mt-orders-action" data-payment="download" type="button">Баримт татах</button>
      </div>
    </section>`;
}

function downloadReceipt(order) {
  const html = `<!doctype html><html lang="mn"><meta charset="utf-8"><title>Ойн Таксаци · Захиалгын баримт</title>
    <style>body{max-width:50rem;margin:2rem auto;padding:1rem;font:16px/1.5 system-ui;color:#163629}dt{font-weight:bold}dd{margin:0 0 1rem}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #ccd9cf;padding:.5rem;text-align:left}.mt-payment-total{margin-top:1rem;display:flex;justify-content:space-between}</style>
    <h1>Ойн Таксаци ХХК · Захиалгын баримт</h1>${receiptDetails(order)}</html>`;
  const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `order-${order.orderNumber}.html`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function receivedOrder(order) {
  return `${paymentStepper(2, { offline: true })}
    <section class="mt-payment-panel">
      ${statusCard("received")}
      <p>Захиалгын дугаар <strong id="mt-created-order-number">${escapeHTML(order.orderNumber)}</strong></p>
      <div class="mt-payment-total"><span>Захиалгын дүн</span><strong>${paymentMoney(order.total)}</strong></div>
      <div class="mt-payment-actions">
        <a class="mt-orders-action mt-payment-primary" href="#/orders?order=${encodeURIComponent(order.orderNumber)}">Захиалгын дэлгэрэнгүй харах</a>
        <a class="mt-orders-action" href="#/products">Үргэлжлүүлэн худалдаа хийх</a>
      </div>
    </section>`;
}

function waitingPage(order, details, state, message) {
  const canResume = details?.checkoutUrl;
  return `${paymentStepper(2)}
    <section class="mt-payment-panel">
      ${statusCard(state, message)}
      ${order ? `<div class="mt-payment-grid">
        <div class="mt-payment-info">
          <img class="mt-payment-logo" src="./images/qpay-logo.svg" alt="QPay" width="87" height="30">
          <p>Захиалга <strong>${escapeHTML(order.orderNumber)}</strong></p>
          <div class="mt-payment-total"><span>Нийт төлөх</span><strong>${paymentMoney(order.total)}</strong></div>
          ${details?.expiresAt ? `<p data-payment-deadline="${Number(details.expiresAt)}"></p>` : ""}
          <div class="mt-payment-actions">
            ${canResume ? '<button type="button" class="mt-orders-action mt-payment-primary" data-payment="open">Wire дээр QPay-ээр төлөх</button>' : ""}
            ${!canResume && !details?.waitingForPayment && order.canPay && !["orderCanceled", "missing"].includes(state)
              ? `<button type="button" class="mt-orders-action mt-payment-primary" data-payment="start">${["failed", "expired", "canceled"].includes(state) ? "Дахин төлөх" : "QPay нэхэмжлэл нээх"}</button>` : ""}
            ${state !== "orderCanceled" ? '<button type="button" class="mt-orders-action" data-payment="check">Төлбөр шалгах</button>' : ""}
            ${state === "orderCanceled" || state === "stock" ? '<a class="mt-orders-action" href="#/products">Бүтээгдэхүүн үзэх</a>' : ""}
          </div>
          ${details?.bankLinks?.length ? `<details class="mt-payment-banks"><summary>Банкны апп-аар төлөх</summary>
            <ul>${details.bankLinks.map(bank => `<li><a href="${escapeHTML(bank.url)}">${escapeHTML(bank.name)}</a></li>`).join("")}</ul>
          </details>` : ""}
        </div>
        ${details?.qrImageUrl ? `<figure class="mt-payment-qr"><img src="${escapeHTML(details.qrImageUrl)}" width="184" height="184" alt="QPay төлбөрийн QR код"><figcaption>Банкны апп-аар уншуулна уу</figcaption></figure>` : ""}
      </div>` : `<div class="mt-payment-actions">
        ${state === "error" ? '<button type="button" class="mt-orders-action" data-payment="check">Дахин шалгах</button>' : ""}
        <a href="#/orders" class="mt-orders-action">Захиалга хайх</a>
      </div>`}
    </section>`;
}

export function initPaymentPage(params) {
  const root = document.getElementById("mt-payment-content");
  const orderNumber = params.get("order");
  const accessToken = savedOrders().find(entry => entry.number === orderNumber)?.token;
  let order;
  let details;
  let running = false;
  let timer;
  let poll;
  let markup;
  const credentials = { orderNumber, accessToken };

  function render(state, message) {
    if (!root.isConnected) return;
    root.setAttribute("aria-busy", "false");
    let nextMarkup;
    if (order?.paymentStatus === "paid" && order.receipt) nextMarkup = paidReceipt(order);
    else if (state === "received") nextMarkup = receivedOrder(order);
    else nextMarkup = waitingPage(order, details, state, message);
    if (markup === nextMarkup) return;
    clearInterval(timer);
    markup = nextMarkup;
    root.innerHTML = markup;
    const deadline = root.querySelector("[data-payment-deadline]");
    if (!deadline) return;
    function tick() {
      if (!deadline.isConnected) { clearInterval(timer); return; }
      const remaining = Math.max(0, Math.ceil(Number(deadline.dataset.paymentDeadline) - Date.now() / 1000));
      deadline.textContent = remaining
        ? `Хүчинтэй хугацаа ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`
        : "Хугацаа дууссан. Төлөвөө шалгана уу.";
      if (!remaining) {
        const resume = root.querySelector('[data-payment="open"]');
        if (resume) resume.disabled = true;
        root.querySelector(".mt-payment-qr")?.setAttribute("hidden", "");
        root.querySelector(".mt-payment-banks")?.setAttribute("hidden", "");
        clearInterval(timer);
      }
    }
    timer = setInterval(tick, 1000);
    tick();
  }

  function scheduleCheck(delay) {
    clearTimeout(poll);
    if (!root.isConnected || !order?.canCheckPayment || order.paymentStatus !== "pending") return;
    poll = setTimeout(() => {
      if (!root.isConnected) return;
      if (document.hidden) scheduleCheck(AUTO_CHECK_DELAY_MS);
      else void load("poll");
    }, delay);
  }

  async function load(action) {
    if (running) return;
    clearTimeout(poll);
    running = true;
    let nextCheck = AUTO_CHECK_DELAY_MS;
    if (action !== "poll") root.setAttribute("aria-busy", "true");
    try {
      if (action !== "poll") {
        order = (await orderRequest("lookup", credentials)).order;
        details = null;
      }
      if (order.status === "Цуцлагдсан" && !order.receipt) return render("orderCanceled");
      if (order.receipt) return render("paid");
      if (order.paymentMethod !== "wire") return render("received");
      if (action === "checkout" && order.canPay) {
        details = await orderRequest("payment/checkout", credentials);
      } else if (order.canCheckPayment) {
        details = await orderRequest("payment/check", credentials);
      }
      if (details && details.paymentStatus !== order.paymentStatus) {
        order = (await orderRequest("lookup", credentials)).order;
      }
      render(order.status === "Цуцлагдсан" ? "orderCanceled" : order.paymentStatus);
    } catch (error) {
      if (action === "poll" && error.status !== 404) {
        nextCheck = AUTO_CHECK_ERROR_DELAY_MS;
        return;
      }
      const state = error.status === 404 ? "missing" : /үлдэгдэл.*хүрэлцэхгүй/i.test(error.message) ? "stock" : "error";
      if (state === "missing") order = null;
      render(state, state === "missing" ? "" : error.message);
    } finally {
      running = false;
      scheduleCheck(nextCheck);
    }
  }

  root.addEventListener("click", event => {
    const action = event.target.closest("[data-payment]")?.dataset.payment;
    if (action === "print") window.print();
    if (action === "download" && order?.receipt) downloadReceipt(order);
    if (action === "open" && !running && details?.checkoutUrl) openWireCheckout(details.checkoutUrl);
    if (action === "start" || action === "check") void load(action === "start" ? "checkout" : "check");
  });
  if (!ORDER_NUMBER.test(orderNumber || "") || !accessToken) return render("missing");
  const startPayment = params.get("start") === "1";
  if (startPayment) history.replaceState(history.state, "", paymentLink(orderNumber));
  void load(startPayment ? "checkout" : "check");
}
