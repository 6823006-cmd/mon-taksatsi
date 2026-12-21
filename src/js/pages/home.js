import { initTreeGrowth } from "../experiences/tree-growth.js";
import { bindDarkPointer } from "../utils/dark-pointer.js";

export function HomePage() {
  return `
    <div class="mt-home">
      <section class="mt-home-hero" aria-labelledby="mt-home-title">
        <div class="mt-home-atmosphere" aria-hidden="true">
          ${Array.from({ length: 7 }, (_, i) => `<i style="--position:${6 + i * 14}%;--altitude:${18 + (i * 17) % 62}%;--delay:-${i * 1.8}s"></i>`).join("")}
        </div>
        <div class="mt-home-shell mt-home-hero-inner">
          <div class="mt-home-copy">
            <h1 id="mt-home-title">Ногоон орчноо <em>эндээс эхлүүл.</em></h1>
            <p>Талбайдаа тохирох мод, бут, суулгацаа сонгож, тарих болон арчлах зөвлөмжтэй нь танилцаарай.</p>
            <div class="mt-home-actions">
              <a class="mt-home-button" href="#/products">
                Мод, суулгац үзэх <span aria-hidden="true"><i class="fa-solid fa-arrow-right"></i></span>
              </a>
            </div>
          </div>
          <div class="mt-home-scene">
            <video class="mt-home-cinemagraph" aria-hidden="true" muted loop playsinline preload="none"></video>
            <button class="mt-home-motion-toggle" type="button" aria-label="Зургийн хөдөлгөөн асаах"
              aria-pressed="false" hidden>
              <i class="fa-solid fa-play" aria-hidden="true"></i>
            </button>
          </div>
        </div>
      </section>
      <nav class="mt-home-categories mt-home-shell" aria-label="Бүтээгдэхүүний ангилал">
        <a class="mt-home-category-tree" href="#/products?category=${encodeURIComponent("Шилмүүст мод")}">
          <span class="mt-home-category-icon" aria-hidden="true"><i class="fa-solid fa-tree"></i></span>
          <span>Шилмүүст мод</span>
          <span class="mt-home-category-arrow" aria-hidden="true"><i class="fa-solid fa-arrow-right"></i></span>
        </a>
        <a class="mt-home-category-blossom" href="#/products?category=${encodeURIComponent("Гоёлын бут")}">
          <span class="mt-home-category-icon" aria-hidden="true"><i class="fa-solid fa-seedling"></i></span>
          <span>Гоёлын бут</span>
          <span class="mt-home-category-arrow" aria-hidden="true"><i class="fa-solid fa-arrow-right"></i></span>
        </a>
        <a class="mt-home-category-berry" href="#/products?category=${encodeURIComponent("Жимсгэний бут")}">
          <span class="mt-home-category-icon" aria-hidden="true"><i class="fa-solid fa-leaf"></i></span>
          <span>Жимсгэний бут</span>
          <span class="mt-home-category-arrow" aria-hidden="true"><i class="fa-solid fa-arrow-right"></i></span>
        </a>
      </nav>
      <section class="mt-home-intro mt-home-shell" aria-labelledby="mt-home-intro-title">
        <span class="oin-brand-symbol" style="--oin-mark-size: 80px"><img class="oin-brand-emblem" src="./images/oin-taksatsi-emblem.webp" alt="" width="80" height="80" loading="lazy"></span>
        <div>
          <h2 id="mt-home-intro-title">Ойн Таксаци ХХК</h2>
          <p>2000 оноос мод үржүүлэг, ойжуулалт, ойн судалгаа болон хотын ногоон байгууламжийн чиглэлээр ажиллаж байна.</p>
        </div>
        <a href="#/about">Бидний тухай <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></a>
      </section>
      <section class="mt-tree-growth mt-home-shell" aria-labelledby="mt-tree-growth-title">
        <div class="mt-tree-growth-stage">
          <div class="mt-tree-growth-copy">
            <h2 id="mt-tree-growth-title">Үрээс мод хүртэл</h2>
            <p>Доош гүйлгэж мод хэрхэн ургахыг хараарай.</p>
            <ol class="mt-tree-growth-steps"><li>Үр</li><li>Соёо</li><li>Суулгац</li><li>Мод</li></ol>
          </div>
          <canvas class="mt-tree-growth-canvas" width="720" height="520" role="img"
            aria-label="Үр соёолж, суулгац болон мөчирлөж, мод болж ургах дүрслэл"></canvas>
        </div>
      </section>
    </div>
  `;
}

export function initHomePage() {
  const month = new Date().getMonth();
  document.querySelector(".mt-home").dataset.season =
    month < 2 || month >= 10 ? "winter" : month < 5 ? "spring" : month < 8 ? "summer" : "autumn";
  initHomePointer();
  initTreeGrowth(document.querySelector(".mt-tree-growth"));
  const video = document.querySelector(".mt-home-cinemagraph");
  const toggle = document.querySelector(".mt-home-motion-toggle");
  if (!video || !toggle || !video.canPlayType("video/webm")) return;

  const lifetime = new AbortController();
  const { signal } = lifetime;
  const themeRoot = document.documentElement;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let enabled = !reduced.matches && !navigator.connection?.saveData;
  let inView = true;
  toggle.hidden = false;
  video.muted = true;

  function syncMotion() {
    if (signal.aborted) return;
    toggle.setAttribute("aria-pressed", String(enabled));
    toggle.setAttribute("aria-label", enabled ? "Зургийн хөдөлгөөн түр зогсоох" : "Зургийн хөдөлгөөн асаах");
    toggle.querySelector("i").className = enabled ? "fa-solid fa-pause" : "fa-solid fa-play";
    if (!enabled || !inView || document.hidden) {
      video.pause();
      video.classList.remove("is-playing");
      return;
    }
    const theme = themeRoot.dataset.theme === "dark" ? "dark" : "light";
    const source = `./images/home-motion-${theme}.webm`;
    if (video.getAttribute("src") !== source) {
      video.classList.remove("is-playing");
      video.src = source;
    }
    video.play().catch(() => {});
  }

  video.addEventListener("playing", () => video.classList.add("is-playing"), { signal });
  toggle.addEventListener("click", () => { enabled = !enabled; syncMotion(); }, { signal });
  document.addEventListener("visibilitychange", syncMotion, { signal });
  reduced.addEventListener("change", () => { enabled = !reduced.matches; syncMotion(); }, { signal });
  const themeObserver = new MutationObserver(syncMotion);
  themeObserver.observe(themeRoot, { attributeFilter: ["data-theme"] });
  const viewportObserver = "IntersectionObserver" in window ? new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    syncMotion();
  }) : null;
  viewportObserver?.observe(video.parentElement);
  window.addEventListener("hashchange", () => {
    lifetime.abort();
    themeObserver.disconnect();
    viewportObserver?.disconnect();
    video.pause();
  }, { once: true, signal });
  syncMotion();
}

function initHomePointer() {
  const hero = document.querySelector(".mt-home-hero");
  if (!hero) return;
  const lifetime = new AbortController();
  const button = hero.querySelector(".mt-home-button");
  const cursor = document.createElement("span");
  cursor.className = "mt-home-pointer";
  cursor.setAttribute("aria-hidden", "true");
  hero.append(cursor);
  function onMove(event) {
    if (event.pointerType !== "mouse") return;
    const horizontal = (event.clientX / Math.max(1, innerWidth) - .5);
    const vertical = (event.clientY / Math.max(1, innerHeight) - .5);
    hero.style.setProperty("--hero-x", `${horizontal * 8}px`);
    hero.style.setProperty("--hero-y", `${vertical * 8}px`);
    hero.style.setProperty("--leaf-x", `${horizontal * 26}px`);
    hero.style.setProperty("--leaf-y", `${vertical * 19}px`);
    const overControl = event.target.closest("a, button");
    cursor.style.transform = `translate(${event.clientX}px, ${event.clientY}px) translate(-50%, -50%)`;
    hero.classList.toggle("has-custom-pointer", !overControl);

    const rect = button.parentElement.getBoundingClientRect();
    const x = event.clientX - (rect.left + button.offsetWidth / 2);
    const y = event.clientY - (rect.top + rect.height / 2);
    if (Math.abs(x) > button.offsetWidth / 2 + 20 || Math.abs(y) > rect.height / 2 + 18) {
      button.style.removeProperty("--magnet-x");
      button.style.removeProperty("--magnet-y");
      return;
    }
    button.style.setProperty("--magnet-x", `${Math.max(-7, Math.min(7, x * 0.10))}px`);
    button.style.setProperty("--magnet-y", `${Math.max(-5, Math.min(5, y * 0.10))}px`);
  }
  function reset() {
    hero.classList.remove("has-custom-pointer");
    button.style.removeProperty("--magnet-x");
    button.style.removeProperty("--magnet-y");
    cursor.style.removeProperty("transform");
    for (const property of ["--hero-x", "--hero-y", "--leaf-x", "--leaf-y"]) hero.style.removeProperty(property);
  }
  bindDarkPointer(signal => {
    hero.addEventListener("pointermove", onMove, { signal, passive: true });
    hero.addEventListener("pointerleave", reset, { signal });
  }, reset, lifetime.signal);
  window.addEventListener("hashchange", () => lifetime.abort(), { once: true, signal: lifetime.signal });
}
