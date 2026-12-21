
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { chromium, firefox } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const bcrypt = require("bcryptjs");
const { verifyBotanical } = require("./botanical-browser.cjs");

async function run() {
  const root = path.resolve(__dirname, "../backups");
  fs.mkdirSync(root, { recursive: true });
  const folder = fs.mkdtempSync(path.join(root, "browser-"));
  const password = randomUUID();
  Object.assign(process.env, {
    DB_PATH: path.join(folder, "store.db"), NODE_ENV: "test",
    JWT_SECRET: randomUUID() + randomUUID(), ORDER_ACCESS_SECRET: randomUUID() + randomUUID(),
    ADMIN_USERNAME: "fixture-admin", ADMIN_PASSWORD_HASH: bcrypt.hashSync(password, 4),
    OIN_TAKSATSI_GMAIL_USER: "", OIN_TAKSATSI_GMAIL_APP_PASSWORD: "", OIN_TAKSATSI_ORDER_EMAIL: "", QPAY_MODE: "",
    PAYMENTS_ENABLED: "0", WIRE_API_KEY: "", WIRE_WEBHOOK_SECRET: ""
  });
  const app = require("../server");
  const db = require("../database");
  const product = db.prepare("INSERT INTO products(name,category,price,stock) VALUES (?,?,?,?)")
    .run("Гацуур", "Гоёлын мод", 25000, 15);
  const id = Number(product.lastInsertRowid);
  db.prepare("UPDATE products SET price = 55000 WHERE name = 'Шинэс' AND height = ?").run("0.6–1.3 м");
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const site = "http://127.0.0.1:" + server.address().port;
  const engines = [
    ["Chrome", () => chromium.launch({ channel: "chrome", args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] })],
    ["Edge", () => chromium.launch({ channel: "msedge" })],
    ["Firefox", () => firefox.launch()]
  ];
  try {
    for (const [name, launch] of engines) {
      const browser = await launch();
      try {
        const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
        const errors = [];
        page.on("pageerror", error => errors.push(error.message));
        await page.goto(site);
        await page.getByRole("heading", { name: "Ногоон орчноо эндээс эхлүүл." }).waitFor();
        const mainNav = page.getByRole("navigation", { name: "Үндсэн цэс" });
        await mainNav.getByRole("link", { name: "Захиалга шалгах", exact: true }).waitFor();
        assert.equal(await mainNav.locator('a[href="#/login"]').count(), 0);
        const footer = page.locator("#mt-site-footer");
        const adminLink = footer.getByRole("link", { name: "Админ нэвтрэх", exact: true });
        assert.equal(await adminLink.getAttribute("href"), "#/login");
        assert.equal(await footer.locator('a[href="#/privacy"]').count(), 0);
        await page.getByRole("link", { name: "Мод, суулгац үзэх" }).click();
        const cards = page.locator(".store-product-card");
        await cards.first().waitFor();
        assert.equal(await cards.count(), 16);
        assert.equal(await cards.first().locator("h2").textContent(), "Голт бор");
        assert.match(await cards.first().locator(".store-catalog-offers").textContent(), /9,000/);
        await cards.first().locator(".shop-card-image").hover();
        assert.equal(await cards.locator(".shop-floating-plant").count(), 0);
        await page.getByText("2026 оны борлуулалт", { exact: true }).waitFor();
        await page.getByRole("link", { name: "Шинэс", exact: true }).click();
        await page.getByRole("radio", { name: /0.15–0.25 м/ }).waitFor();
        assert.match(await page.locator(".care-height-comparison").textContent(), /Хүн · 1.70 м/);
        const specimen = page.locator(".care-height-specimen .care-height-figure");
        assert.equal(await specimen.evaluate(element => Number(element.style.getPropertyValue("--height-ratio"))), 0.125);
        assert.equal(await page.locator("#store-detail-add").count(), 0);
        await page.getByRole("radio", { name: /0.15–0.25 м/ }).check();
        assert.equal(await page.locator("#store-detail-add").isEnabled(), true);
        assert.match(await page.locator("[data-catalog-selection]").textContent(), /3,000/);
        await page.getByRole("radio", { name: /0.6–1.3 м/ }).check();
        assert.match(await page.locator(".care-height-comparison").textContent(), /Шинэс · 0.6–1.3 м/);
        const scaleNote = page.locator(".care-height-info");
        assert.equal(await page.locator(".care-height-comparison > p").count(), 0);
        await scaleNote.locator("summary").click();
        assert.equal(await scaleNote.locator("p").isVisible(), true);
        assert.equal(await specimen.evaluate(element => Number(element.style.getPropertyValue("--height-ratio"))), 0.65);
        const gallery = page.locator(".care-reference-grid");
        assert.equal(await gallery.locator("img").count(), 2);
        assert.equal(new Set(await gallery.locator("img").evaluateAll(images => images.map(image => image.src))).size, 2);
        assert.match(await gallery.locator("figure[data-selected]").textContent(), /0.6–1.3 м/);
        await page.locator("#store-detail-add").click();
        await page.goto(site + "/#/cart");
        await page.getByText("0.6–1.3 м · Ил үндэстэй", { exact: true }).waitFor();
        await page.locator('[data-action="decrease"]').click();
        await page.goto(site + "/#/products");
        await cards.first().waitFor();
        const blackcurrant = cards.filter({ has: page.getByRole("link", { name: "Үхрийн нүд", exact: true }) });
        assert.match(await blackcurrant.locator(".store-catalog-offers").textContent(), /1.0–1.2 м/);
        assert.match(await blackcurrant.locator(".store-catalog-offers").textContent(), /12,000/);
        assert.equal(await cards.getByText("Төрлийн жишээ зураг", { exact: true }).count(), 0);
        await blackcurrant.getByRole("link", { name: "Үхрийн нүд", exact: true }).click();
        const referencePhoto = page.locator(".care-reference-photo img").first();
        await referencePhoto.waitFor();
        assert.match(await referencePhoto.getAttribute("src"), /album\/blackcurrant\.jpg$/);
        assert.equal(await page.locator(".growth-story-progress button").count(), 8);
        assert.equal(await page.locator(".care-step").count(), 5);
        assert.equal(await page.locator("#store-detail-add").isEnabled(), true);
        await page.goto(site + "/#/products");
        await page.getByRole("link", { name: "Гацуур", exact: true }).click();
        await page.waitForURL("**/#/care?db=" + id);
        await page.locator("#store-detail-add").click();
        assert.equal(await page.locator("#mt-nav-cart-count").textContent(), "1");
        await page.goto(site + "/#/checkout");
        await page.getByLabel("Захиалгаа авах хэлбэр").selectOption("pickup");
        assert.equal(await page.locator("#customer-address").isVisible(), false);
        await page.getByLabel("Овог, нэр").fill("Туршилт " + name);
        await page.getByLabel("Утасны дугаар").fill("99112233");
        await page.getByLabel("Имэйл хаяг").fill("order@example.invalid");
        await page.getByRole("button", { name: "Захиалга илгээх" }).click();
        await page.waitForURL("**/#/payment?order=*");
        await page.locator("#mt-created-order-number").waitFor();
        const number = await page.locator("#mt-created-order-number").textContent();
        assert.equal(await page.locator(".mt-order-dialog[open], [data-payment-state=paid]").count(), 0);
        await page.reload();
        await page.getByRole("heading", { name: "Захиалга бүртгэгдлээ" }).waitFor();
        await page.getByRole("link", { name: "Захиалгын дэлгэрэнгүй харах" }).click();
        await page.getByRole("heading", { name: number }).waitFor();
        assert.equal(await page.locator("#mt-nav-cart-count").textContent(), "0");
        await page.reload();
        await page.getByRole("heading", { name: number }).waitFor();
        await page.setViewportSize({ width: 768, height: 1024 });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), false);
        await page.setViewportSize({ width: 390, height: 844 });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), false);
        await page.locator(".navbar-burger").focus();
        await page.keyboard.press("Enter");
        assert.equal(await page.locator(".navbar-burger").getAttribute("aria-expanded"), "true");
        await page.keyboard.press("Escape");
        assert.equal(await page.locator(".navbar-burger").getAttribute("aria-expanded"), "false");
        await adminLink.click();
        await page.locator("#admin-login-form").waitFor();
        await page.locator("#admin-username").fill("fixture-admin");
        await page.locator("#admin-password").fill(password);
        await page.locator('#admin-login-form button[type="submit"]').click();
        await page.locator(".admin-status-panel").waitFor();
        const art = await page.locator(".admin-stat-card, .admin-overview-panel, .admin-recent-orders")
          .evaluateAll(cards => cards.every(card => getComputedStyle(card).backgroundImage.includes(".webp")));
        assert.equal(art, true);
        await page.locator('[data-admin-section="orders"]').click();
        await page.locator("#admin-order-query").fill(number);
        assert.equal(await page.locator("[data-filter-order]:visible").count(), 1);
        await page.locator('[data-admin-section="reports"]').click();
        await page.getByText("QPay-аар баталгаажсан борлуулалт бүртгэгдээгүй байна.", { exact: true }).waitFor();
        await page.locator("#admin-logout").click();
        await page.locator("#admin-login-form").waitFor();
        if (name === "Chrome" && !process.argv.includes("--commerce-only")) await verifyBotanical(page, site);
        assert.deepEqual(errors, []);
        console.log(name + ": catalog, detail, cart, pickup checkout, saved orders, mobile keyboard, admin search/reports/logout passed");
      } finally {
        await browser.close();
      }
    }
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    db.close();
    if (path.dirname(folder) === root) fs.rmSync(folder, { recursive: true, force: true });
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

