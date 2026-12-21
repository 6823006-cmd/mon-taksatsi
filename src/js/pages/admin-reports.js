import { escapeHTML } from "../utils/html.js";
import { request } from "../services/admin-auth.js";
import { PAYMENT_LABELS } from "../services/payments.js";

const money = value => Number(value).toLocaleString("mn-MN") + " ₮";
function csvDownload(name, rows) {
  const text = rows.map(row => row.map(value => {
    const cell = String(value ?? "");
    const safe = typeof value === "string" && /^[\s]*[=+@-]|^[\t\r\n]/.test(cell) ? "'" + cell : cell;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function table(headers, rows) {
  return `<div class="table-container"><table class="table is-fullwidth is-striped">
    <thead><tr>${headers.map(header => `<th scope="col">${header}</th>`).join("")}</tr></thead>
    <tbody>${rows.map(row => `<tr>${row.map(value => `<td>${escapeHTML(value)}</td>`).join("")}</tr>`).join("")}</tbody>
  </table></div>`;
}

export function renderReports(root) {
  root.innerHTML = `
    <section class="admin-panel">
      <div class="admin-panel-heading">
        <h2>Баталгаажсан QPay борлуулалт</h2>
        <label>Хугацаа <select id="admin-report-period" class="admin-status-select">
          <option value="day">Өдөр</option><option value="month" selected>Сар</option><option value="year">Жил</option>
        </select></label>
      </div>
      <div id="admin-report-result" aria-live="polite"></div>
    </section>
  `;
  const period = root.querySelector("#admin-report-period");
  const result = root.querySelector("#admin-report-result");

  async function load() {
    const selection = period.value;
    result.textContent = "Тайланг ачаалж байна…";
    try {
      const { sales, topProducts, paidTotal, transactions } = await request("/api/admin/reports?period=" + selection);
      if (!root.isConnected || selection !== period.value) return;
      const max = Math.max(1, ...sales.map(row => row.total));
      const breakdown = sales.length ? `
        <ul class="admin-sales-chart" role="list" aria-label="Төлөгдсөн борлуулалтын дүн">
          ${sales.map(row => `<li><span>${escapeHTML(row.period)}</span>
            <meter aria-label="${escapeHTML(row.period)}" max="${max}" value="${Number(row.total)}"></meter>
            <strong>${money(row.total)}</strong></li>`).join("")}
        </ul>
        ${table(["Хугацаа", "Захиалга", "Дүн"], sales.map(row => [row.period, row.orders, money(row.total)]))}
        <button type="button" class="button is-success is-light" data-sales-csv>CSV татах</button>
        <h2 class="mt-5">Хамгийн их борлуулалттай бүтээгдэхүүн</h2>
        ${table(["Бүтээгдэхүүн", "Тоо", "Дүн"], topProducts.map(row => [row.name, row.quantity, money(row.total)]))}
        <button type="button" class="button is-success is-light" data-products-csv>Бүтээгдэхүүний CSV татах</button>
      ` : "<p>QPay-аар баталгаажсан борлуулалт бүртгэгдээгүй байна.</p>";
      const transactionHeaders = ["Захиалга", "Төлбөр", "Хүргэлтийн төлөв", "Дүн (₮)", "Төлсөн цаг", "Нэхэмжлэл", "Гүйлгээ"];
      const transactionRows = transactions.map(row => [row.orderNumber, PAYMENT_LABELS[row.paymentStatus],
        row.deliveryStatus, Number(row.amount), row.paidAt || "—", row.invoiceReference || "—", row.reference || "—"]);
      result.innerHTML = `<p class="admin-paid-total">Баталгаажсан нийт орлого <strong>${money(paidTotal)}</strong></p>
        ${breakdown}
        ${transactionRows.length ? `<h2 class="mt-5">Сүүлийн төлбөрүүд</h2>
          ${table(transactionHeaders, transactionRows.map(([order, payment, delivery, amount, ...references]) =>
            [order, payment, delivery, money(amount), ...references]))}
          <button type="button" class="button is-success is-light" data-transactions-csv>Төлбөрийн дэлгэрэнгүй CSV</button>` : ""}`;
      result.querySelector("[data-transactions-csv]")?.addEventListener("click", () =>
        csvDownload("mon-taksatsi-payments.csv", [transactionHeaders, ...transactionRows]));
      result.querySelector("[data-sales-csv]")?.addEventListener("click", () =>
        csvDownload(`mon-taksatsi-sales-${selection}.csv`, [
          ["Хугацаа", "Захиалга", "Дүн (₮)"], ...sales.map(row => [row.period, row.orders, row.total])
        ]));
      result.querySelector("[data-products-csv]")?.addEventListener("click", () =>
        csvDownload("mon-taksatsi-top-products.csv", [
          ["Бүтээгдэхүүн", "Тоо", "Дүн (₮)"], ...topProducts.map(row => [row.name, row.quantity, row.total])
        ]));
    } catch (error) {
      if (root.isConnected && selection === period.value) result.textContent = error.message;
    }
  }
  period.addEventListener("change", load);
  void load();
}

export async function renderAudit(root) {
  root.textContent = "Үйлдлийн түүх ачаалж байна…";
  try {
    const { entries } = await request("/api/admin/audit");
    if (!root.isConnected) return;
    root.innerHTML = `<section class="admin-panel"><h2>Сүүлийн үйлдлүүд</h2>${entries.length
      ? table(["Огноо (UTC)", "Админ", "Үйлдэл", "Бүртгэл"], entries.map(row => [row.created_at, row.actor, row.action, row.target]))
      : "<p>Үйлдэл бүртгэгдээгүй байна.</p>"}</section>`;
  } catch (error) {
    if (root.isConnected) root.textContent = error.message;
  }
}

