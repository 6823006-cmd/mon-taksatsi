const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

async function verifyBotanical(page, site) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(site + "/#/products");
  const firstCard = page.locator(".store-product-card").first();
  await firstCard.waitFor();
  const firstRowActions = await page.locator(".store-product-card").evaluateAll(cards => {
    const top = cards[0].getBoundingClientRect().top;
    return cards.filter(card => Math.abs(card.getBoundingClientRect().top - top) < 1)
      .map(card => card.querySelector(".shop-add-button").getBoundingClientRect().bottom);
  });
  assert.ok(firstRowActions.length > 1 && Math.max(...firstRowActions) - Math.min(...firstRowActions) < 1);
  await page.setViewportSize({ width: 360, height: 800 });
  for (const theme of ["light", "dark"]) {
    await setTheme(page, theme);
    const fits = await page.locator(".store-catalog-offers li, .shop-card-actions .shop-add-button").evaluateAll(entries =>
      entries.every(entry => entry.scrollWidth <= entry.clientWidth + 1));
    assert.equal(fits, true, `catalog labels overflow on mobile in ${theme} mode`);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await setTheme(page, "dark");
  await firstCard.hover();
  await page.locator(".store-product-card.has-spotlight").first().waitFor();
  await setTheme(page, "light");
  await page.waitForFunction(() => !document.querySelector(".has-spotlight"));
  await firstCard.hover();
  assert.equal(await firstCard.evaluate(node => node.style.getPropertyValue("--spot-x")), "");
  await page.getByRole("link", { name: "Голт бор", exact: true }).click();
  const story = page.locator(".growth-story");
  await story.waitFor();
  const flowering = page.locator(".care-reference-grid");
  assert.equal((await flowering.locator("figcaption").textContent()).trim(), "Цэцэглэлтийн үе");
  assert.equal(await flowering.locator("figure[data-selected]").count(), 0);
  await story.evaluate(node => node.scrollIntoView({ block: "center" }));
  const size = await story.boundingBox();
  const container = await page.locator(".care-container").boundingBox();
  assert.ok(size.height >= 230 && size.height <= 282, `desktop growth height: ${size.height}`);
  assert.ok(Math.abs(size.width - container.width) < 2);
  const steps = story.locator("[data-growth-step]");
  const track = story.locator(".growth-story-progress");
  assert.equal(await countInViewport(track), 4);
  await expectImage(story.locator('[data-growth-step="0"] img'));
  assert.equal(await story.locator('[data-growth-step="1"] img').count(), 0);
  assert.match(await steps.nth(1).locator(".growth-story-summary").textContent(), /анхны үндэс/);
  assert.doesNotMatch(await story.textContent(), /Зураг дутуу/);
  await story.getByRole("button", { name: "Дараагийн үе шат" }).click();
  await page.waitForFunction(() => {
    const row = document.querySelector(".growth-story-progress");
    return row.scrollLeft >= row.children[1].offsetLeft - row.children[0].offsetLeft - 2;
  });
  const dragBox = await track.boundingBox();
  await page.mouse.move(dragBox.x + dragBox.width * .91, dragBox.y + 32);
  await page.mouse.down();
  await page.mouse.move(dragBox.x + dragBox.width * .06, dragBox.y + 32, { steps: 13 });
  await page.mouse.up();
  await page.waitForFunction(() => document.querySelector(".growth-story").style.getPropertyValue("--growth-reveal") === "1");
  assert.equal(await story.locator('[aria-current="step"]').count(), 1);
  assert.equal(await steps.nth(7).getAttribute("aria-current"), "step");
  await story.getByRole("button", { name: "Өмнөх үе шат" }).click();
  await page.waitForFunction(() => Number(document.querySelector(".growth-story").style.getPropertyValue("--growth-reveal")) < 1);
  assert.equal(await story.evaluate(node => node.parentElement.classList.contains("pin-spacer")), false);
  const guide = page.locator(".care-visual-guide");
  await guide.locator("summary").click();
  await guide.getByRole("button", { name: "Дараах" }).click();
  assert.equal(await guide.locator("output").textContent(), "2 / 5");
  assert.equal(await guide.locator(".care-visual-step:visible svg").count(), 1);
  assert.equal(await guide.locator("img").count(), 0);
  assert.equal(await page.locator(".care-editorial-grid .care-icon").count(), 3);
  assert.equal(await page.locator(".care-overview, .care-botanical-notice, #store-related").count(), 0);
  await guide.getByRole("button", { name: "05 Анхаарах зүйл" }).click();
  await guide.locator("#care-step-5").waitFor();
  assert.equal(await guide.locator(".care-planting-content").evaluate(node =>
    node.firstElementChild.matches(".care-planting-introduction")), true);
  const order = await page.locator(".care-container").evaluate(node => {
    const selectors = [".care-heading", ".growth-story", ".care-editorial", ".care-visual-guide", ".care-bottom-back"];
    const elements = selectors.map(selector => node.querySelector(selector));
    return elements.every((element, i) => element && (!i || Boolean(elements[i - 1].compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING)));
  });
  assert.ok(order);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await track.evaluate(node => { node.scrollLeft = 0; });
  const output = process.env.ABOUT_SCREENSHOTS_DIR;
  if (output) {
    fs.mkdirSync(output, { recursive: true });
    for (const theme of ["light", "dark"]) {
      await setTheme(page, theme);
      await story.screenshot({ path: path.join(output, `mobile-growth-${theme}.png`) });
      await page.locator(".care-editorial").screenshot({ path: path.join(output, `mobile-care-${theme}.png`) });
    }
  }
  const catalog = await page.evaluate(async () => (await (await fetch("/api/products")).json()).products);
  for (const product of catalog.filter((item, i, items) => items.findIndex(other => other.name === item.name) === i)) {
    await page.goto(site + "/#/care?db=" + product.id);
    await story.waitFor();
    assert.equal(await steps.count(), 8, product.name);
    const valid = await story.evaluate(async node => {
      const row = node.querySelector(".growth-story-progress");
      const cards = [...row.children];
      for (const theme of ["light", "dark"]) {
        document.documentElement.dataset.theme = theme;
        for (const [i, card] of cards.entries()) {
          row.scrollLeft = card.offsetLeft - cards[0].offsetLeft;
          await new Promise(resolve => requestAnimationFrame(resolve));
          if (card.getAttribute("aria-expanded") !== "true") card.click();
          if (node.querySelectorAll('[aria-current="step"]').length !== 1 ||
              card.getAttribute("aria-expanded") !== "true" ||
              node.querySelector(`#growth-detail-${i}`).hidden) return false;
        }
        if (document.documentElement.scrollWidth > document.documentElement.clientWidth) return false;
      }
      return true;
    });
    assert.equal(valid, true, product.name);
    for (const still of await story.locator("img").all()) await expectImage(still);
  }
  await setTheme(page, "light");
  await page.goto(site + "/#/about");
  await page.getByRole("heading", { name: "Ойн Таксаци ХХК" }).waitFor();
  assert.equal(await page.locator(".forest-activity-track article").count(), 6);
  assert.equal(await page.locator(".forest-activities.is-live").count(), 0);
  const gallery = page.locator(".forest-gallery");
  await gallery.locator("[data-photo]").first().click();
  const dialog = gallery.locator("dialog");
  await dialog.waitFor();
  await expectImage(dialog.locator("img"));
  await dialog.getByRole("button", { name: "Зургийг томруулах" }).click();
  assert.ok(await dialog.locator(".is-zoomed").count());
  await dialog.getByRole("button", { name: "Дараагийн зураг" }).click();
  assert.equal(await dialog.locator(".forest-photo-count").textContent(), "2 / 6");
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(() => scrollTo(0, 0));
  await verifyAboutLayout(page);
  await page.goto(site + "/#/products");
  await page.waitForFunction(() => !window.ScrollTrigger || window.ScrollTrigger.getAll().length === 0);
}

async function verifyAboutLayout(page) {
  const output = process.env.ABOUT_SCREENSHOTS_DIR;
  if (output) fs.mkdirSync(output, { recursive: true });
  const section = page.locator(".forest-activities");
  const chapters = page.locator(".forest-activity-progress button");
  for (const [name, width, height] of [["desktop", 1280, 860], ["tablet", 768, 1024], ["mobile", 390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => scrollTo(0, 0));
    await page.locator(".forest-hero.is-live").waitFor();
    const lightPhoto = page.locator(".forest-hero-background:visible");
    await expectImage(lightPhoto);
    assert.match(await lightPhoto.getAttribute("src"), /terelj-mountain/);
    if (output) await page.screenshot({ path: path.join(output, `${name}-hero.png`), animations: "disabled" });
    if (name === "desktop") {
      await setTheme(page, "dark");
      const darkPhoto = page.locator(".forest-hero-background:visible");
      await expectImage(darkPhoto);
      assert.match(await darkPhoto.getAttribute("src"), /mongolia-forest/);
      if (output) await page.screenshot({ path: path.join(output, "desktop-hero-dark.png"), animations: "disabled" });
      await setTheme(page, "light");
    }
    await section.evaluate(node => node.scrollIntoView({ block: "start" }));
    await page.locator(".forest-activities.is-live").waitFor();
    for (const i of [0, 1, 2, 3, 4, 5, 1]) {
      await chapters.nth(i).click({ force: true });
      await page.waitForFunction(index => document.querySelectorAll(".forest-activity-progress button")[index].getAttribute("aria-current") === "step", i);
      const scene = page.locator(`#forest-activity-${i}[aria-hidden="false"]`);
      await expectImage(scene.locator("img"));
      const fits = await scene.evaluate(node => {
        const copy = node.querySelector(".forest-activity-copy").getBoundingClientRect();
        const image = node.querySelector("figure").getBoundingClientRect();
        const bounds = node.getBoundingClientRect();
        const intersects = copy.left < image.right - 1 && copy.right > image.left + 1 &&
          copy.top < image.bottom - 1 && copy.bottom > image.top + 1;
        return !intersects && copy.height > 0 && image.height > 0 && copy.bottom <= bounds.bottom + 2;
      });
      assert.ok(fits, `${name} activity ${i + 1}: copy and photo must fit separately within the scene`);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), false);
    if (output) await page.screenshot({ path: path.join(output, `${name}-story.png`), animations: "disabled" });
    const capacity = page.locator(".forest-capacity");
    await capacity.scrollIntoViewIfNeeded();
    assert.equal(await capacity.locator(".forest-stat-annual .forest-stat-value").evaluateAll(nodes =>
      nodes.every(node => node.getClientRects().length === 1 && node.getBoundingClientRect().right < window.innerWidth)), true);
    if (output) await capacity.screenshot({ path: path.join(output, `${name}-capacity.png`), animations: "disabled" });
  }
  await page.locator(".forest-capacity").scrollIntoViewIfNeeded();
  assert.deepEqual(await page.locator(".forest-stat-value").allTextContents(),
    ["2000", "3.8", "16", "250,000–350,000", "70,000–160,000"]);
  assert.equal(await page.locator(".forest-gallery-masonry img").count(), 6);
  assert.equal(await page.locator(".forest-carousel").count(), 0);
  if (output) {
    await page.locator(".forest-gallery").scrollIntoViewIfNeeded();
    for (const photo of await page.locator(".forest-gallery-masonry img").all()) await expectImage(photo);
    await page.screenshot({ path: path.join(output, "mobile-gallery.png"), animations: "disabled" });
  }
  await page.locator(".forest-projects").scrollIntoViewIfNeeded();
  assert.equal(await page.locator(".forest-timeline li").count(), 3);
  await page.locator(".forest-contact").scrollIntoViewIfNeeded();
  assert.equal(await page.getByRole("link", { name: "Утсаар холбогдох" }).getAttribute("href"), "tel:+97688008145");
}

async function countInViewport(track) {
  return track.evaluate(node => {
    const bounds = node.getBoundingClientRect();
    return [...node.children].filter(card => {
      const rect = card.getBoundingClientRect();
      return rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1;
    }).length;
  });
}

async function setTheme(page, theme) {
  await page.evaluate(value => { document.documentElement.dataset.theme = value; }, theme);
}

async function expectImage(locator) {
  await locator.evaluate(image => { image.loading = "eager"; return image.decode(); });
  assert.equal(await locator.evaluate(image => image.naturalWidth > 0), true);
}

module.exports = { verifyBotanical };
