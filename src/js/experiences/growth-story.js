import { growthStages } from "../services/growth-species.js";
import { growthPhotos } from "../services/growth-photos.js";
import { enableMouseDrag } from "../utils/horizontal-scroll.js";
import { escapeHTML } from "../utils/html.js";

const stageNumber = index => String(index + 1).padStart(2, "0");
const branch = `<svg viewBox="0 0 800 32" preserveAspectRatio="none" aria-hidden="true">
  <path class="growth-branch-guide" d="M2 24C130 24 153 13 230 16S362 22 436 14 564 5 625 10 724 17 798 4"/>
  <path pathLength="1" d="M2 24C130 24 153 13 230 16S362 22 436 14 564 5 625 10 724 17 798 4"/>
  <path class="growth-branch-leaves" d="M115 20q-14-15-30-9 8 11 30 9m66-4q16-15 33-12-10 10-33 12m114 3q-12 13-31 7 13-10 31-7m100-1q15-13 30-10-7 11-30 10m110-9q-13 13-29 11 11-9 29-11m118 2q13-11 28-8-7 9-28 8m98 2q-13 13-31 10 13-9 31-10"/>
</svg>`;

export function renderGrowthStory(product) {
  const name = product.name;
  const stages = growthStages(name, product.category || "");
  const photos = growthPhotos(product);

  return `<section class="growth-story" aria-labelledby="growth-story-title">
    <header class="growth-story-header">
      <h2 id="growth-story-title">Ургалтын үе шат</h2>
      <div class="growth-story-arrows" role="group" aria-label="Ургалтын мөрийг гүйлгэх">
        <button type="button" data-growth-direction="-1" aria-label="Өмнөх үе шат" disabled>←</button>
        <button type="button" data-growth-direction="1" aria-label="Дараагийн үе шат">→</button>
      </div>
    </header>
    <div class="growth-story-progress" role="group" aria-label="${escapeHTML(name)} · Ургалтын найман үе шат">
      ${stages.map((stage, index) => {
        const { url, layer, fit } = photos[index];
        return `<button class="growth-story-frame" type="button" data-growth-step="${index}" aria-controls="growth-detail-${index}"
          aria-expanded="false"${index ? "" : ' aria-current="step"'}>
          ${url ? `<span class="growth-story-thumbnail" style="--photo-fit:${fit}">
            <img alt="" loading="lazy" decoding="async" src="${escapeHTML(url)}">
            ${layer ? '<canvas hidden aria-hidden="true"></canvas>' : ""}
          </span>` : ""}
          <span class="growth-story-title">
            <span class="growth-story-index">${stageNumber(index)}</span>
            <span>${stage.title}</span>
          </span>
          ${url ? "" : `<span class="growth-story-summary">
            ${stage.time ? `<strong>${stage.time}</strong>` : ""}
            <span>${stage.summary}</span>
          </span>`}
        </button>`;
      }).join("")}
    </div>
    <div class="growth-story-branch">${branch}</div>
    ${stages.map((stage, index) => `<div class="growth-story-detail" id="growth-detail-${index}" hidden>
      <p><strong>${stage.label}</strong> · ${stage.time || "Хугацаа бүртгэгдээгүй"}</p>
      <p>${stage.description}</p>
      ${photos[index].note ? `<p class="growth-photo-note">${escapeHTML(photos[index].note)}</p>` : ""}
    </div>`).join("")}
  </section>`;
}

export function initGrowthStory(root) {
  if (!root || root.dataset.initialized) return;
  root.dataset.initialized = "true";
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const track = root.querySelector(".growth-story-progress");
  const cards = [...track.children];
  const details = [...root.querySelectorAll(".growth-story-detail")];
  const [previous, next] = root.querySelectorAll("[data-growth-direction]");
  const canvas = root.querySelector("canvas");
  let current = 0;
  let detailOpen = false;
  let drawLayers;
  let loadingLayers = false;
  let before = 0;

  function select(index, expanded) {
    if (index === current && expanded === detailOpen) return;
    cards[current].removeAttribute("aria-current");
    cards[current].setAttribute("aria-expanded", "false");
    details[current].hidden = true;
    current = index;
    detailOpen = expanded;
    cards[current].setAttribute("aria-current", "step");
    cards[current].setAttribute("aria-expanded", String(detailOpen));
    details[current].hidden = !detailOpen;
  }

  function paint() {
    const limit = track.scrollWidth - track.clientWidth;
    const left = Math.max(0, Math.min(limit, track.scrollLeft));
    const ratio = limit > 1 ? left / limit : 0;
    root.style.setProperty("--growth-reveal", ratio);
    previous.disabled = left < 2;
    next.disabled = limit - left < 2;
    // Товч, чирэлт, swipe нь бүгд нэг scroll байрлалаас идэвхтэй шатыг тооцно.
    if (Math.abs(left - before) >= .5) select(Math.round(ratio * (cards.length - 1)), false);
    before = left;
    if (drawLayers) {
      canvas.hidden = motion.matches;
      drawLayers(Math.min(1, ratio * 2.8));
    }
  }

  function go(direction) {
    const stride = cards[1].offsetLeft - cards[0].offsetLeft;
    if (!stride) return;
    const target = Math.round(track.scrollLeft / stride) + direction;
    track.scrollTo({ left: target * stride, behavior: motion.matches ? "instant" : "smooth" });
  }

  root.addEventListener("click", event => {
    const arrow = event.target.closest("[data-growth-direction]");
    if (arrow) { go(Number(arrow.dataset.growthDirection)); return; }
    const card = event.target.closest("[data-growth-step]");
    if (card) {
      const index = Number(card.dataset.growthStep);
      select(index, !(current === index && detailOpen));
    }
  }, { signal });
  track.addEventListener("scroll", paint, { signal, passive: true });
  enableMouseDrag(track, signal);
  const size = new ResizeObserver(paint);
  size.observe(track);

  async function loadLayers() {
    if (!canvas || drawLayers || loadingLayers || motion.matches) return;
    loadingLayers = true;
    try {
      const { mountGrowthLayers } = await import("./growth-layers.js");
      if (signal.aborted || motion.matches) return;
      drawLayers = mountGrowthLayers(canvas, canvas.previousElementSibling.src, signal);
      paint();
    } finally {
      loadingLayers = false;
    }
  }
  const observer = canvas ? new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    void loadLayers().catch(() => {});
  }, { rootMargin: "180px 0px" }) : null;
  observer?.observe(root);
  motion.addEventListener("change", () => { paint(); void loadLayers().catch(() => {}); }, { signal });
  window.addEventListener("hashchange", () => {
    observer?.disconnect();
    size.disconnect();
    lifetime.abort();
  }, { once: true, signal });
  paint();
}
