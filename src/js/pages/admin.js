import { escapeHTML } from "../utils/html.js";
import { request, signOutAdmin } from "../services/admin-auth.js";
import { renderAudit, renderReports } from "./admin-reports.js";
import { safeImageURL } from "../services/api.js";
import { catalogPriceRange, catalogVariantLabel, formatPriceRange } from "../services/catalog-price.js";
import { PAYMENT_LABELS } from "../services/payments.js";

const STATUS_CHART_COLORS = new Map([
  ["Шинэ", "#15a99e"],
  ["Баталгаажсан", "#6480e6"],
  ["Хүргэлтэд гарсан", "#e2a349"],
  ["Дууссан", "#75a34b"],
  ["Цуцлагдсан", "#df738b"]
]);
const STATUSES = [...STATUS_CHART_COLORS.keys()];
const paymentTones = new Map([
  ["paid", "Баталгаажсан"], ["pending", "Хүргэлтэд гарсан"],
  ["canceled", "Цуцлагдсан"], ["failed", "Цуцлагдсан"], ["expired", "Цуцлагдсан"]
]);
const paymentDate = new Intl.DateTimeFormat("mn-MN", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ulaanbaatar"
});

function paymentBadge(status) {
  return `<span class="admin-status-badge" data-status="${paymentTones.get(status) || ""}">${PAYMENT_LABELS[status] || PAYMENT_LABELS.unpaid}</span>`;
}

function formatPaymentDate(value) {
  const normalized = value?.includes(" ") ? value.replace(" ", "T") + "Z" : value;
  const date = normalized ? new Date(normalized) : null;
  return date && Number.isFinite(date.getTime()) ? paymentDate.format(date) : "—";
}
const formatShare = new Intl.NumberFormat("mn-MN", { style: "percent", maximumFractionDigits: 1 });

let currentOrders = [];
let currentProducts = [];
let editingProductId = null;
let activeSection = "dashboard";

const $ = (id) => document.getElementById(id);

function money(value) {
  return `${Number(value || 0).toLocaleString("mn-MN")} ₮`;
}

function productPrice(product) {
  const range = catalogPriceRange(product);
  return range ? formatPriceRange(range) : "Үнэ оруулаагүй";
}

function notice(message, error = false) {
  const el = $("admin-notice");
  if (!el) return;

  el.textContent = message;
  el.className = error
    ? "notification is-danger is-light"
    : "notification is-success is-light";

  el.hidden = false;
}

function sectionTitle() {
  return {
    dashboard: "Хяналтын самбар",
    orders: "Захиалгууд",
    products: "Бүтээгдэхүүн",
    stock: "Нөөцийн бүртгэл",
    reports: "Борлуулалтын тайлан",
    audit: "Үйлдлийн түүх"
  }[activeSection] || "Удирдлага";
}

// ======================================
// АДМИНЫ ҮНДСЭН ЗАГВАР
// ======================================

export function AdminPage() {
  return `
    <div class="admin-layout">
      <aside class="admin-sidebar">
        <div class="admin-brand">
          <span class="oin-brand-symbol" style="--oin-mark-size: 40px"><img class="oin-brand-emblem" src="./images/oin-taksatsi-emblem.webp" alt="" width="40" height="40"></span>
          <div>
            <strong>ОЙН ТАКСАЦИ</strong>
            <small>Удирдлагын систем</small>
          </div>
        </div>

        <nav class="admin-menu" aria-label="Удирдлагын цэс">
          ${[
            ["dashboard", "fa-chart-pie", "Хяналтын самбар"],
            ["orders", "fa-clipboard-list", "Захиалгууд"],
            ["products", "fa-seedling", "Бүтээгдэхүүн"],
            ["stock", "fa-boxes-stacked", "Нөөцийн бүртгэл"],
            ["reports", "fa-chart-column", "Борлуулалтын тайлан"],
            ["audit", "fa-clock-rotate-left", "Үйлдлийн түүх"]
          ].map(([key, icon, label]) => `
            <button type="button"
               class="admin-menu-link"
               aria-pressed="false"
               data-admin-section="${key}">
              <i class="fa-solid ${icon}" aria-hidden="true"></i> ${label}
            </button>
          `).join("")}
        </nav>

        <div class="admin-sidebar-art" aria-hidden="true"></div>

        <div class="admin-sidebar-actions">
          <a class="admin-menu-link" href="#/">
            <i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i> Сайт руу буцах
          </a>
          <button id="admin-logout" class="admin-logout" type="button">
            <i class="fa-solid fa-arrow-right-from-bracket" aria-hidden="true"></i> Гарах
          </button>
        </div>
      </aside>

      <div class="admin-main">
        <header class="admin-topbar">
          <h1 id="admin-page-title">Хяналтын самбар</h1>

          <span class="admin-user">
            <i class="fa-solid fa-user-shield" aria-hidden="true"></i> Администратор
          </span>
        </header>

        <div class="admin-content">
          <div id="admin-notice" role="status" hidden></div>
          <div id="admin-content"></div>
        </div>
      </div>
    </div>
  `;
}

export function initAdminDashboard() {
  const logout = $("admin-logout");
  logout.addEventListener("click", async () => {
    logout.disabled = true;
    try {
      await signOutAdmin();
      if (logout.isConnected) location.replace("#/login");
    } catch (error) {
      if (logout.isConnected) notice(error.message, true);
    } finally {
      logout.disabled = false;
    }
  });

  document.querySelectorAll("[data-admin-section]")
    .forEach(link => {
      link.addEventListener("click", event => {
        event.preventDefault();
        openSection(link.dataset.adminSection);
      });
    });

  openSection("dashboard");
}

function openSection(section) {
  activeSection = section;

  document.querySelectorAll("[data-admin-section]")
    .forEach(link => {
      const active = link.dataset.adminSection === section;
      link.classList.toggle("active", active);
      link.setAttribute("aria-pressed", String(active));
    });

  if ($("admin-page-title")) {
    $("admin-page-title").textContent = sectionTitle();
  }

  if ($("admin-notice")) {
    $("admin-notice").hidden = true;
  }

  // Each section owns its content while requests are in flight.
  const content = $("admin-content");
  content.replaceWith(content.cloneNode(false));

  if (section === "dashboard") loadDashboard();
  if (section === "orders") loadOrders();
  if (section === "products") loadProducts();
  if (section === "stock") loadStock();
  if (section === "reports") renderReports($("admin-content"));
  if (section === "audit") renderAudit($("admin-content"));
}

// ======================================
// ХЯНАЛТЫН САМБАР
// ======================================

function statusBadge(status) {
  const label = status || "Тодорхойгүй";
  return `<span class="admin-status-badge" data-status="${escapeHTML(label)}">${escapeHTML(label)}</span>`;
}

function dashboardList(title, icon, rows, emptyMessage, artwork) {
  return `
    <section class="admin-panel admin-overview-panel" data-artwork="${artwork}">
      <h2><i class="fa-solid ${icon}" aria-hidden="true"></i> ${title}</h2>
      ${rows.length ? `<ul class="admin-summary-list" role="list">${rows.join("")}</ul>` : `<p>${emptyMessage}</p>`}
    </section>
  `;
}

function dashboardStatusChart(statusCounts, total) {
  const rows = Array.from(STATUS_CHART_COLORS, ([status, color]) => ({
    status,
    count: statusCounts.get(status) || 0,
    color
  }));
  const other = total - rows.reduce((sum, row) => sum + row.count, 0);
  if (other > 0) rows.push({ status: "Бусад төлөв", count: other, color: "#b8c6c3" });

  let cumulative = 0;
  const stops = rows.filter(row => row.count > 0).map(({ count, color }) => {
    const start = cumulative / total * 100;
    cumulative += count;
    const end = cumulative / total * 100;
    return `color-mix(in srgb, ${color} 60%, white) ${start}%, ${color} ${start + (end - start) * 0.38}%, color-mix(in srgb, ${color} 64%, #142b61) ${end}%`;
  });
  const chartStyle = stops.length ? ` style="--chart-fill: conic-gradient(${stops.join(", ")})"` : "";

  return `
    <section class="admin-panel admin-overview-panel admin-status-panel" aria-labelledby="admin-status-chart-title">
      <h2 id="admin-status-chart-title"><i class="fa-solid fa-chart-pie" aria-hidden="true"></i> Захиалгын төлөв</h2>
      <div class="admin-status-chart">
        <div class="admin-status-ring"${chartStyle}>
          ${stops.length ? `<svg class="admin-status-wave" viewBox="0 0 200 200" aria-hidden="true" focusable="false">
            <path class="admin-status-wave-wake" d="M63 16 C76 4 87 7 97 14 S114 24 125 17 S145 12 155 25 S172 33 183 48"/>
            <path class="admin-status-wave-crest" d="M63 16 C76 4 87 7 97 14 S114 24 125 17 S145 12 155 25 S172 33 183 48"/>
            <path class="admin-status-wave-trail" d="M80 24 C91 22 102 29 113 30 S126 26 136 28 S151 40 162 44"/>
          </svg>` : ""}
          <div class="admin-status-total">
            <strong>${total}</strong>
            <span>Нийт захиалга</span>
          </div>
        </div>
        <ul class="admin-status-legend" role="list">
          ${rows.map(({ status, count, color }) => {
            const share = total ? count / total : 0;
            return `
            <li style="--status-color: ${color}; --status-share: ${share * 100}%">
              <span class="admin-status-key" aria-hidden="true"></span>
              <span>${status}</span>
              <span class="admin-status-values"><strong>${count}</strong><span>${formatShare.format(share)}</span></span>
              <span class="admin-status-track" aria-hidden="true"></span>
            </li>
            `;
          }).join("")}
        </ul>
      </div>
    </section>
  `;
}

async function loadDashboard() {
  const content = $("admin-content");

  content.innerHTML = `
    <div class="admin-panel">
      <p>Мэдээлэл уншиж байна...</p>
    </div>
  `;

  try {
    const [ordersData, productsData] = await Promise.all([
      request("/api/admin/orders"),
      request("/api/products", {}, false)
    ]);
    if (!content.isConnected) return;

    const orders = ordersData.orders || [];
    const products = productsData.products || [];
    const recentOrders = orders.slice(0, 5);
    const statusCounts = new Map();
    for (const { status } of orders) {
      statusCounts.set(status, (statusCounts.get(status) || 0) + 1);
    }
    const paidOrders = orders.filter(order => order.paymentStatus === "paid" && order.payment);
    const paidRevenue = paidOrders.reduce((total, order) => total + order.payment.amount, 0);
    const pendingCount = orders.filter(order => order.paymentStatus === "pending").length;

    const lowStock = products.filter(product => !product.catalog_reference_only && Number(product.stock) <= 5)
      .sort((first, second) => Number(first.stock) - Number(second.stock))
      .slice(0, 4);

    const stats = [
      ["Нийт захиалга", orders.length, "fa-clipboard-list", "forest"],
      ["Шинэ захиалга", statusCounts.get("Шинэ") || 0, "fa-inbox", "teal"],
      ["Баталгаажсан", statusCounts.get("Баталгаажсан") || 0, "fa-circle-check", "fern"],
      ["Бүтээгдэхүүн", new Set(products.map(product => product.catalog_offer?.group ?? product.id)).size, "fa-seedling", "earth"]
    ];

    content.innerHTML = `
      <div class="admin-stats">
        ${stats.map(([label, value, icon, tone]) => `
          <div class="admin-stat-card" data-tone="${tone}">
            <span><i class="fa-solid ${icon}" aria-hidden="true"></i> ${label}</span>
            <strong><span class="admin-count-accessible">${value}</span><span data-count-up aria-hidden="true">${value}</span></strong>
          </div>
        `).join("")}
      </div>

      <section class="admin-panel mt-admin-payment-stats" aria-label="Төлбөрийн тойм">
        <h2>Төлбөрийн тойм</h2>
        <dl>
          <div><dt>Баталгаажсан орлого</dt><dd>${money(paidRevenue)}</dd></div>
          <div><dt>Амжилттай гүйлгээ</dt><dd>${paidOrders.length}</dd>
            <meter aria-label="Төлөгдсөн захиалгын эзлэх хувь" max="${Math.max(1, orders.length)}" value="${paidOrders.length}"></meter></div>
          <div><dt>Хүлээгдэж буй төлбөр</dt><dd>${pendingCount}</dd>
            <meter aria-label="Хүлээгдэж буй төлбөрийн эзлэх хувь" max="${Math.max(1, orders.length)}" value="${pendingCount}"></meter></div>
        </dl>
      </section>

      <div class="admin-overview-grid">
        ${dashboardStatusChart(statusCounts, orders.length)}
        ${dashboardList("Бага үлдэгдэл", "fa-boxes-stacked", lowStock.map(product => `
          <li><span>${escapeHTML(product.name)}</span><strong class="admin-stock-count">${Number(product.stock)} ш</strong></li>
        `), "Тав буюу түүнээс цөөн үлдэгдэлтэй бүтээгдэхүүн алга.", "nursery")}
        ${dashboardList("Сүүлд нэмсэн бүтээгдэхүүн", "fa-seedling", products.slice(0, 4).map(product => `
          <li><span>${escapeHTML(product.name)}</span><strong>${productPrice(product)}</strong></li>
        `), "Бүтээгдэхүүн бүртгэгдээгүй байна.", "woodland")}
      </div>

      <div class="admin-panel admin-recent-orders">
        <div class="admin-panel-heading">
          <h2>Сүүлийн захиалгууд</h2>
          <button type="button" class="button is-success is-light is-small" data-show-all-orders>
            Бүх захиалга
          </button>
        </div>
        ${recentOrders.length ? `
          <div class="table-container">
            <table class="table is-fullwidth">
              <thead>
                <tr><th>Дугаар</th><th>Төлөв</th><th>Нийт үнэ</th></tr>
              </thead>
              <tbody>
                ${recentOrders.map(order => `
                  <tr>
                    <td>${escapeHTML(order.orderNumber)}</td>
                    <td>${statusBadge(order.status)}</td>
                    <td>${money(order.total)}</td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        ` : "<p>Одоогоор захиалга алга.</p>"}
      </div>
    `;
    animateDashboardCounts(content);
    content.querySelector("[data-show-all-orders]").addEventListener("click", () => {
      const ordersTab = document.querySelector('[data-admin-section="orders"]');
      ordersTab.focus();
      openSection("orders");
    });
  } catch (error) {
    content.innerHTML = `
      <div class="admin-panel">
        <p class="has-text-danger">
          ${escapeHTML(error.message)}
        </p>
      </div>
    `;
  }
}

function animateDashboardCounts(content) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const counters = [...content.querySelectorAll("[data-count-up]")].map(node => [node, Number(node.textContent)]);
  if (!counters.length) return;
  counters.forEach(([node]) => { node.textContent = "0"; });
  const started = performance.now();
  function tick(now) {
    if (!counters[0][0].isConnected) return;
    const progress = Math.min(1, (now - started) / 850);
    const eased = 1 - (1 - progress) ** 3;
    counters.forEach(([node, total]) => { node.textContent = String(Math.round(total * eased)); });
    if (progress < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

// ======================================
// ЗАХИАЛГЫН УДИРДЛАГА
// ======================================

async function loadOrders() {
  const content = $("admin-content");
  content.innerHTML = `<p>Захиалгуудыг уншиж байна...</p>`;

  try {
    const data = await request("/api/admin/orders");
    if (!content.isConnected) return;
    currentOrders = data.orders || [];

    content.innerHTML = `
      <div class="admin-panel admin-order-groups">
        <section class="admin-panel-group" data-order-art="filters" aria-labelledby="admin-order-filters-title">
          <h2 id="admin-order-filters-title">Хайлт, шүүлтүүр</h2>
          <div class="admin-filter-row">
            <label>Нэр эсвэл захиалгын дугаар <input class="input" id="admin-order-query" type="search"></label>
            <label>Захиалгын төлөв
              <select class="input" id="admin-order-status">
                <option value="">Бүгд</option>
                ${STATUSES.map(status => `<option>${status}</option>`).join("")}
              </select>
            </label>
          </div>
        </section>

        <section class="admin-panel-group admin-orders-list" aria-labelledby="admin-order-list-title">
          <div class="admin-panel-heading admin-order-list-heading">
            <div>
              <h2 id="admin-order-list-title">Захиалгын жагсаалт</h2>
              <p id="admin-order-count" role="status">Нийт ${currentOrders.length} захиалга</p>
            </div>
          </div>
          <div class="table-container" tabindex="0" role="region" aria-label="Захиалгын хүснэгт">
            <table class="table is-fullwidth is-striped">
              <thead>
                <tr>
                  <th>Дугаар</th>
                  <th>Захиалагч</th>
                  <th>Утас</th>
                  <th>Нийт үнэ</th>
                  <th>Төлөв</th>
                  <th>Төлбөр</th>
                  <th>Дэлгэрэнгүй</th>
                </tr>
              </thead>
              <tbody>
                ${currentOrders.map((o, index) => `
                  <tr data-filter-order="${index}">
                    <td>${escapeHTML(o.orderNumber)}</td>
                    <td>${escapeHTML(o.customerName)}</td>
                    <td>${escapeHTML(o.phone)}</td>
                    <td>${money(o.total)}${o.total === 0 ? ' <span class="admin-status-badge" data-status="Цуцлагдсан">Хуучин 0₮</span>' : ""}</td>
                    <td>
                      <select
                        class="select admin-status-select"
                        aria-label="Захиалгын төлөв ${escapeHTML(o.orderNumber)}"
                        data-index="${index}"
                        ${["Цуцлагдсан", "Дууссан"].includes(o.status) ? "disabled" : ""}
                      >
                        ${STATUSES.map(status => `
                          <option value="${status}"
                            ${status === o.status ? "selected" : ""}>
                            ${status}
                          </option>
                        `).join("")}
                      </select>
                    </td>
                    <td>${paymentBadge(o.paymentStatus)}${o.payment ? `
                      <div class="admin-payment-meta">
                        <strong>${money(o.payment.amount)}</strong>
                        ${o.payment.transactionId ? `<span>${escapeHTML(o.payment.transactionId)}</span>` : ""}
                        ${o.payment.paidAt ? `<time>${formatPaymentDate(o.payment.paidAt)}</time>` : ""}
                      </div>` : ""}</td>
                    <td>
                      <button
                        class="button is-small is-success is-light"
                        data-order-detail="${index}">
                        Харах
                      </button>
                    </td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>

          ${currentOrders.length === 0 ? "<p>Одоогоор захиалга алга.</p>" : ""}
        </section>
      </div>

      <div id="admin-order-details"></div>
    `;

    const search = content.querySelector("#admin-order-query");
    const filter = content.querySelector("#admin-order-status");
    function filterOrders() {
      const term = search.value.trim().toLocaleLowerCase("mn-MN");
      let matches = 0;
      content.querySelectorAll("[data-filter-order]").forEach(row => {
        const order = currentOrders[Number(row.dataset.filterOrder)];
        row.hidden = !(`${order.orderNumber} ${order.customerName || ""}`.toLocaleLowerCase("mn-MN").includes(term) &&
          (!filter.value || order.status === filter.value));
        if (!row.hidden) matches++;
      });
      content.querySelector("#admin-order-count").textContent = `${matches} захиалга`;
    }
    search.addEventListener("input", filterOrders);
    filter.addEventListener("change", filterOrders);

    content.querySelectorAll(".admin-status-select")
      .forEach(select => {
        select.addEventListener("change", async () => {
          const order = currentOrders[Number(select.dataset.index)];
          const previous = order.status;
          const next = select.value;
          if (next === previous) return;

          if (!await confirmStatusChange(order, next)) {
            select.value = previous;
            return;
          }
          if (!select.isConnected) return;

          select.disabled = true;

          try {
            await request(
              `/api/orders/${encodeURIComponent(order.orderNumber)}/status`,
              {
                method: "PATCH",
                body: JSON.stringify({ status: next })
              }
            );

            if (!select.isConnected) return;
            notice("Захиалгын төлөв шинэчлэгдлээ.");
            await loadOrders();
          } catch (error) {
            select.value = previous;
            if (select.isConnected) notice(error.message, true);
          } finally {
            select.disabled = false;
          }
        });
      });

    content.querySelectorAll("[data-order-detail]")
      .forEach(button => {
        button.addEventListener("click", () => {
          const order = currentOrders[
            Number(button.dataset.orderDetail)
          ];

          showOrder(order);
        });
      });
  } catch (error) {
    content.innerHTML = `
      <div class="admin-panel has-text-danger">
        ${escapeHTML(error.message)}
      </div>
    `;
  }
}

function confirmStatusChange(order, next) {
  const dialog = document.createElement("dialog");
  dialog.className = "mt-order-dialog mt-order-confirm";
  dialog.setAttribute("aria-labelledby", "mt-order-confirm-title");
  dialog.innerHTML = `
    <header class="mt-order-dialog-heading">
      <div class="mt-order-success-icon" aria-hidden="true"><i class="fa-solid fa-clipboard-list"></i></div>
      <h2 id="mt-order-confirm-title">Захиалгын төлөв өөрчлөх</h2>
    </header>
    <dl class="mt-order-number">
      <div><dt>Захиалгын дугаар</dt><dd>${escapeHTML(order.orderNumber)}</dd></div>
      <div><dt>Одоогийн төлөв</dt><dd>${statusBadge(order.status)}</dd></div>
      <div><dt>Шинэ төлөв</dt><dd>${statusBadge(next)}</dd></div>
    </dl>
    <form method="dialog" class="mt-order-dialog-actions">
      <button type="submit" value="cancel" autofocus>Болих</button>
      <button type="submit" value="confirm">Төлөв өөрчлөх</button>
    </form>
  `;
  document.body.appendChild(dialog);
  return new Promise(resolve => {
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "confirm");
    }, { once: true });
    dialog.showModal();
  });
}

function showOrder(order) {
  const root = $("admin-order-details");
  if (!root) return;

  root.innerHTML = `
    <section class="admin-panel admin-panel-group mt-5" data-order-art="detail" aria-labelledby="admin-order-detail-title">
      <h2 id="admin-order-detail-title">Захиалгын дэлгэрэнгүй</h2>

      <p><strong>Дугаар:</strong>
        ${escapeHTML(order.orderNumber)}</p>
      <p><strong>Нэр:</strong>
        ${escapeHTML(order.customerName)}</p>
      <p><strong>Утас:</strong>
        ${escapeHTML(order.phone)}</p>
      <p><strong>Имэйл:</strong>
        ${escapeHTML(order.email)}</p>
      <p><strong>Хаяг:</strong>
        ${escapeHTML(order.address)}</p>
      <p><strong>Тайлбар:</strong>
        ${escapeHTML(order.note)}</p>
      <p><strong>Төлөв:</strong>
        ${escapeHTML(order.status)}</p>
      <p><strong>Захиалгаа авах хэлбэр</strong> ${order.fulfillment === "pickup" ? "Очиж авах" : "Хүргэлт"}</p>
      <p><strong>Төлбөр</strong> ${paymentBadge(order.paymentStatus)}</p>
      ${order.payment ? `
        <p><strong>Төлбөрийн дүн</strong> ${money(order.payment.amount)}</p>
        <p><strong>QPay гүйлгээний лавлагаа</strong> ${escapeHTML(order.payment.transactionId || "—")}</p>
        ${order.payment.wireChargeId && order.payment.wireChargeId !== order.payment.transactionId ? `<p><strong>Wire гүйлгээний дугаар</strong> ${escapeHTML(order.payment.wireChargeId)}</p>` : ""}
        ${order.payment.intentId ? `<p><strong>Wire төлбөрийн ID</strong> ${escapeHTML(order.payment.intentId)}</p>` : ""}
        <p><strong>Төлсөн огноо</strong> ${formatPaymentDate(order.payment.paidAt)}</p>` : ""}

      <hr />

      <h3 class="title is-5">Захиалсан бүтээгдэхүүн</h3>

      <table class="table is-fullwidth">
        <thead>
          <tr>
            <th>Нэр</th>
            <th>Тоо</th>
            <th>Үнэ</th>
          </tr>
        </thead>
        <tbody>
          ${(order.items || []).map(item => `
            <tr>
              <td>${escapeHTML(item.name)}</td>
              <td>${Number(item.quantity)}</td>
              <td>${money(item.price)}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>

      <p class="has-text-weight-bold">
        Нийт: ${money(order.total)}
      </p>

      <button id="close-order-detail"
              class="button mt-4">
        Хаах
      </button>
    </section>
  `;

  $("close-order-detail").onclick = () => {
    root.innerHTML = "";
  };

  root.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

// ======================================
// БҮТЭЭГДЭХҮҮНИЙ ФОРМ
// ======================================

const productFieldGroups = [
  ["basics", "Үндсэн мэдээлэл", [
    ["name", "Бүтээгдэхүүний нэр", "text"],
    ["category", "Ангилал", "text"],
    ["price", "Үнэ (₮)", "number"],
    ["stock", "Үлдэгдэл (ширхэг)", "number"],
    ["stock_reason", "Нөөц өөрчилсөн шалтгаан", "text"],
    ["description", "Бүтээгдэхүүний тайлбар", "textarea"]
  ]],
  ["photos", "Бүтээгдэхүүний зураг", [
    ["image", "Үндсэн зургийн HTTPS эсвэл дотоод зам", "text"],
    ["extra_images", "Нэмэлт хоёр зураг, мөр тус бүрд нэг зам", "textarea"]
  ]],
  ["size", "Суулгацын үзүүлэлт", [
    ["height", "Өндөр", "text"],
    ["age", "Нас", "text"],
    ["size", "Хэмжээ", "text"],
    ["packaging", "Савлагаа", "text"],
    ["origin", "Гарал үүсэл, үржүүлэг", "text"],
    ["planting_season", "Тарих улирал", "text"]
  ]],
  ["care", "Тарих, арчлах заавар", [
    ["sunlight", "Нарны гэрлийн хэрэгцээ", "textarea"],
    ["watering", "Усалгаа", "textarea"],
    ["soil", "Хөрсний нөхцөл", "textarea"],
    ["planting_step1", "Тарих алхам 1", "textarea"],
    ["planting_step2", "Тарих алхам 2", "textarea"],
    ["planting_step3", "Тарих алхам 3", "textarea"],
    ["planting_step4", "Тарих алхам 4", "textarea"],
    ["care_warning", "Арчилгааны анхааруулга", "textarea"]
  ]]
];
const fields = productFieldGroups.flatMap(([, , groupFields]) => groupFields);

function productForm() {
  return `
    <div class="admin-panel" data-section-art="products">
      <h2 id="product-form-title">
        Бүтээгдэхүүн нэмэх
      </h2>

      <p class="mb-4">
        Мод, суулгацын мэдээлэл, үнэ, нөөц
        болон арчилгааг бүртгэнэ.
      </p>

      <form id="admin-product-form">
        <datalist id="admin-product-categories">
          ${["Навчит мод", "Шилмүүст мод", "Гоёлын мод", "Гоёлын бут", "Жимсгэний бут", "Бусад"]
            .map(label => `<option value="${label}"></option>`).join("")}
        </datalist>
        ${productFieldGroups.map(([group, title, groupFields]) => `
        <section class="admin-panel-group admin-product-group" data-form-art="${group}" aria-labelledby="product-group-${group}">
          <h3 id="product-group-${group}">${title}</h3>
          ${group === "photos" ? `
            <div class="field mb-4">
              <label class="label" for="admin-product-photos">Зураг байршуулах</label>
              <div class="admin-photo-picker">
                <span class="admin-photo-picker-button" aria-hidden="true"><i class="fa-solid fa-image"></i> Зураг сонгох</span>
                <span class="admin-photo-picker-selection" id="admin-photo-selection" role="status">Зураг сонгоогүй</span>
                <input id="admin-product-photos" type="file" accept="image/jpeg,image/png,image/webp" multiple aria-describedby="admin-photo-help">
              </div>
              <p class="help" id="admin-photo-help">Гурваас ихгүй зураг сонгоно. Сонгосон файлууд доорх зургийн холбоосуудыг орлоно.</p>
            </div>
          ` : ""}
          <div class="columns is-multiline">
          ${groupFields.map(([key, label, type]) => `
            <div class="column
              ${group === "photos" || key === "description" || key === "stock_reason" ? "is-12" : "is-6"}">
              <div class="field">
                <label class="label" for="product-${key}">
                  ${label}
                </label>

                ${type === "textarea"
                  ? `<textarea
                       class="textarea"
                       id="product-${key}"
                       rows="2"
                     ></textarea>`
                  : `<input
                       class="input"
                       id="product-${key}"
                       type="${type}"
                       ${key === "category" ? 'list="admin-product-categories"' : ""}
                       ${type === "number"
                         ? 'min="0" step="1"'
                         : ""}
                       ${["name", "price", "stock"].includes(key)
                         ? "required"
                         : ""}
                     />`
                }
              </div>
            </div>
          `).join("")}
        </div>
        </section>
        `).join("")}

        <div class="admin-product-actions">
        <p id="product-form-message"
           class="mb-3"
           role="status"></p>

        <button id="save-product"
                class="button is-success"
                type="submit">
          + Бүтээгдэхүүн хадгалах
        </button>

        <button id="cancel-product-edit"
                class="button is-light"
                type="button"
                hidden>
          Болих
        </button>
        </div>
      </form>
    </div>

    <div class="admin-panel mt-5">
      <h2>Бүртгэлтэй бүтээгдэхүүнүүд</h2>
      <div id="admin-product-list">
        Уншиж байна...
      </div>
    </div>
  `;
}

async function loadProducts() {
  editingProductId = null;
  $("admin-content").innerHTML = productForm();

  $("admin-product-form").addEventListener(
    "submit",
    saveProduct
  );

  $("cancel-product-edit").onclick = resetProductForm;
  $("admin-product-photos").addEventListener("change", updatePhotoSelection);

  await refreshProductList();
}

function updatePhotoSelection() {
  const files = $("admin-product-photos").files;
  const selection = $("admin-photo-selection");
  if (files.length === 0) {
    selection.textContent = "Зураг сонгоогүй";
  } else if (files.length === 1) {
    selection.textContent = files[0].name;
  } else {
    selection.textContent = `${files.length} зураг сонгосон`;
  }
}

async function refreshProductList() {
  const root = $("admin-product-list");
  if (!root) return;

  try {
    const data = await request(
      "/api/products",
      {},
      false
    );

    if (!root.isConnected) return;
    currentProducts = data.products || [];

    root.innerHTML = `
      <div style="overflow-x:auto">
        <table class="table is-fullwidth is-striped">
          <thead>
            <tr>
              <th>Зураг</th>
              <th>Нэр</th>
              <th>Ангилал</th>
              <th>Үнэ</th>
              <th>Үлдэгдэл</th>
              <th>Үйлдэл</th>
            </tr>
          </thead>
          <tbody>
            ${currentProducts.map(product => `
              <tr>
                <td>
                  ${safeImageURL(product.image)
                    ? `<img
                         src="${escapeHTML(safeImageURL(product.image))}"
                         alt=""
                         style="width:54px;height:54px;
                                object-fit:cover;border-radius:8px"
                       />`
                    : "🌱"}
                </td>
                <td>${escapeHTML(product.name)}${product.catalog_offer ? `<small class="mt-checkout-variant">${escapeHTML(catalogVariantLabel(product))}</small>` : ""}</td>
                <td>${escapeHTML(product.category)}</td>
                <td>${productPrice(product)}</td>
                <td>${product.catalog_reference_only ? "Баталгаажаагүй" : `${Number(product.stock)}${product.catalog_offer?.bundle > 1 ? " багц" : ""}`}</td>
                <td>
                  <button
                    class="button is-small is-info is-light"
                    data-edit="${product.id}">
                    Засах
                  </button>
                  <button
                    class="button is-small is-danger is-light"
                    data-delete="${product.id}">
                    Устгах
                  </button>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>

      ${currentProducts.length === 0
        ? "<p>Бүтээгдэхүүн бүртгэгдээгүй байна.</p>"
        : ""}
    `;

    root.querySelectorAll("[data-edit]")
      .forEach(button => {
        button.onclick = () => {
          editProduct(Number(button.dataset.edit));
        };
      });

    root.querySelectorAll("[data-delete]")
      .forEach(button => {
        button.onclick = () => {
          deleteProduct(Number(button.dataset.delete));
        };
      });
  } catch (error) {
    root.textContent = error.message;
  }
}

function getProductFormData() {
  const product = {};

  for (const [key] of fields) {
    product[key] = $(`product-${key}`).value.trim();
  }

  product.price = Number(product.price);
  product.stock = Number(product.stock);
  product.images = product.extra_images.split(/\r?\n/).map(value => value.trim()).filter(Boolean);
  delete product.extra_images;

  return product;
}

async function uploadProductPhotos(files) {
  if (files.length > 3) throw new Error("Гурваас ихгүй зураг сонгоно уу.");
  const urls = [];
  for (const file of files) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 12 * 1024 * 1024) {
      throw new Error("12 МБ-аас бага JPEG, PNG эсвэл WebP зураг сонгоно уу.");
    }
    const image = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    try {
      const scale = Math.min(1, 1280 / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/webp", 0.84));
      if (!blob) throw new Error("Зургийг боловсруулж чадсангүй.");
      const { image: url } = await request("/api/admin/product-images", {
        method: "POST",
        headers: { "Content-Type": blob.type },
        body: blob
      });
      urls.push(url);
    } finally {
      image.close();
    }
  }
  return urls;
}

async function saveProduct(event) {
  event.preventDefault();

  const button = $("save-product");
  const message = $("product-form-message");
  const product = getProductFormData();
  const files = [...$("admin-product-photos").files];

  button.disabled = true;
  message.textContent = "Хадгалж байна...";

  try {
    const editing = editingProductId !== null;

    const path = editing
      ? `/api/admin/products/${editingProductId}`
      : "/api/admin/products";

    if (files.length) {
      const [primary, ...images] = await uploadProductPhotos(files);
      product.image = primary;
      product.images = images;
    }
    await request(path, {
      method: editing ? "PUT" : "POST",
      body: JSON.stringify(product)
    });

    if (!button.isConnected) return;
    resetProductForm();

    message.textContent = editing
      ? "Бүтээгдэхүүн шинэчлэгдлээ."
      : "Бүтээгдэхүүн нэмэгдлээ.";

    message.className = "mb-3 has-text-success";

    await refreshProductList();
  } catch (error) {
    message.textContent = error.message;
    message.className = "mb-3 has-text-danger";
  } finally {
    button.disabled = false;
  }
}

function editProduct(id) {
  const product = currentProducts.find(p => p.id === id);
  if (!product) return;

  editingProductId = id;
  $("admin-product-photos").value = "";
  updatePhotoSelection();

  for (const [key] of fields) {
    $(`product-${key}`).value = product[key] ?? "";
  }
  $("product-extra_images").value = (product.images || []).filter(image => image !== product.image).join("\n");

  $("product-form-title").textContent =
    `Бүтээгдэхүүн засах: ${product.name}`;

  $("save-product").textContent =
    "Өөрчлөлтийг хадгалах";

  $("cancel-product-edit").hidden = false;
  $("product-form-message").textContent = "";

  $("admin-product-form").scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

function resetProductForm() {
  editingProductId = null;

  $("admin-product-form").reset();
  updatePhotoSelection();

  $("product-form-title").textContent =
    "Бүтээгдэхүүн нэмэх";

  $("save-product").textContent =
    "+ Бүтээгдэхүүн хадгалах";

  $("cancel-product-edit").hidden = true;
}

async function deleteProduct(id) {
  const list = $("admin-product-list");
  const product = currentProducts.find(p => p.id === id);
  if (!product) return;

  if (!confirm(
    `"${product.name}" бүтээгдэхүүнийг устгах уу?`
  )) return;

  try {
    await request(
      `/api/admin/products/${id}`,
      { method: "DELETE" }
    );

    if (!list.isConnected) return;
    notice("Бүтээгдэхүүн устгагдлаа.");

    if (editingProductId === id) {
      resetProductForm();
    }

    await refreshProductList();
  } catch (error) {
    if (list.isConnected) notice(error.message, true);
  }
}

// ======================================
// НӨӨЦИЙН БҮРТГЭЛ
// ======================================

async function loadStock() {
  const content = $("admin-content");

  content.innerHTML = `
    <div class="admin-panel" data-section-art="stock">
      <h2>Нөөцийн өөрчлөлтийн түүх</h2>
      <p>Мэдээлэл уншиж байна...</p>
    </div>
  `;

  try {
    const data = await request(
      "/api/admin/stock-movements"
    );

    const movements = data.movements || [];

    content.innerHTML = `
      <div class="admin-panel" data-section-art="stock">
        <h2>Нөөцийн өөрчлөлтийн түүх</h2>
        <p class="mb-4">
          Сүүлийн ${movements.length} бүртгэл
        </p>

        <div style="overflow-x:auto">
          <table class="table is-fullwidth is-striped">
            <thead>
              <tr>
                <th>Бүтээгдэхүүн</th>
                <th>Өөрчлөлт</th>
                <th>Шалтгаан</th>
                <th>Огноо</th>
              </tr>
            </thead>
            <tbody>
              ${movements.map(item => `
                <tr>
                  <td>${escapeHTML(item.product_name)}</td>
                  <td>
                    <strong class="${
                      item.change_amount >= 0
                        ? "has-text-success"
                        : "has-text-danger"
                    }">
                      ${item.change_amount > 0 ? "+" : ""}
                      ${item.change_amount}
                    </strong>
                  </td>
                  <td>${escapeHTML(item.reason)}</td>
                  <td>${escapeHTML(item.created_at)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>

        ${movements.length === 0
          ? "<p>Одоогоор нөөцийн түүх байхгүй.</p>"
          : ""}
      </div>
    `;
  } catch (error) {
    content.innerHTML = `
      <div class="admin-panel">
        <p class="has-text-danger">
          ${escapeHTML(error.message)}
        </p>
      </div>
    `;
  }
}
