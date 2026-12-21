import { bindDarkPointer } from "./utils/dark-pointer.js";

let revealObserver;
const spotlightCards = [
  ".mt-cart-summary", ".mt-cart-products", ".mt-cart-empty", ".mt-checkout-summary", ".mt-orders-card",
  ".store-about-intro", ".store-info-grid article", ".store-about-album figure", ".store-about-nursery", ".store-about-reach", ".store-about-registration",
  ".care-reference-photo", ".store-detail-info", ".care-height-comparison", ".care-panel", ".mt-login-panel",
  ".store-product-card", ".forest-gallery-masonry figure"
].join(",");

const revealSections = [
  ".mt-home-intro",
  ".mt-home-categories",
  ".shop-sidebar",
  ".store-about-inner > section:not(.forest-activities)",
  ".store-about-location",
  ".care-panel",
  ".care-warning-advice",
  ".mt-orders-history",
  ".mt-cart-summary"
].join(",");

export function revealOnScroll(elements) {
  if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  revealObserver ??= new IntersectionObserver((entries, observer) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("is-visible");
      observer.unobserve(entry.target);
    }
  });

  elements.forEach(element => {
    if (element.classList.contains("is-visible")) return;
    element.classList.add("reveal-up");
    revealObserver.observe(element);
  });
}

export function initPageAnimations() {
  revealObserver?.disconnect();
  revealObserver = undefined;
  revealOnScroll(document.querySelectorAll(revealSections));
  const app = document.getElementById("app");
  if (!app || app.dataset.spotlightBound) return;
  app.dataset.spotlightBound = "true";
  let activeCard;
  let frame;
  let pointer;

  function clearSpotlight() {
    cancelAnimationFrame(frame);
    frame = undefined;
    pointer = undefined;
    if (activeCard) {
      activeCard.classList.remove("has-spotlight", "mt-pointer-spotlight");
      for (const property of ["--spot-x", "--spot-y", "--tilt-x", "--tilt-y"]) activeCard.style.removeProperty(property);
    }
    activeCard = undefined;
  }

  function onMove(event) {
    if (event.pointerType !== "mouse" || document.documentElement.dataset.theme !== "dark") return;
    const card = event.target instanceof Element ? event.target.closest(spotlightCards) : null;
    if (card !== activeCard) clearSpotlight();
    if (!card) return;
    activeCard = card;
    pointer = [event.clientX, event.clientY];
    if (frame !== undefined) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      if (!card.isConnected) return;
      const bounds = card.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const x = Math.max(0, Math.min(1, (pointer[0] - bounds.left) / bounds.width));
      const y = Math.max(0, Math.min(1, (pointer[1] - bounds.top) / bounds.height));
      card.style.setProperty("--spot-x", `${x * 100}%`);
      card.style.setProperty("--spot-y", `${y * 100}%`);
      card.style.setProperty("--tilt-x", `${(0.5 - y) * 3}deg`);
      card.style.setProperty("--tilt-y", `${(x - 0.5) * 4}deg`);
      card.classList.add("mt-pointer-spotlight", "has-spotlight");
    });
  }
  function onOut(event) {
    if (activeCard && (!(event.relatedTarget instanceof Node) || !activeCard.contains(event.relatedTarget))) clearSpotlight();
  }
  bindDarkPointer(signal => {
    app.addEventListener("pointermove", onMove, { signal, passive: true });
    app.addEventListener("pointerout", onOut, { signal });
  }, clearSpotlight);
  window.addEventListener("hashchange", clearSpotlight);
}

export function prepareCartFlight(image, origin = image) {
  if (!image?.complete || !image.naturalWidth || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const rect = origin.getBoundingClientRect();
  const source = image.currentSrc;
  const size = Math.min(84, rect.width, rect.height);
  if (!source || !size) return;

  return () => {
    const cart = document.querySelector('.mt-main-navbar a[href="#/cart"] .icon');
    const destination = cart?.getClientRects().length ? cart : document.querySelector(".mt-main-navbar .navbar-burger");
    if (!destination?.getClientRects().length) return;
    const end = destination.getBoundingClientRect();
    const left = Math.max(8, Math.min(innerWidth - size - 8, rect.x + (rect.width - size) / 2));
    const top = Math.max(8, Math.min(innerHeight - size - 8, rect.y + (rect.height - size) / 2));
    const dx = end.x + end.width / 2 - left - size / 2;
    const dy = Math.max(12, end.y + end.height / 2) - top - size / 2;
    const flyer = new Image();
    flyer.src = source;
    flyer.alt = "";
    flyer.className = "mt-cart-fly-image";
    Object.assign(flyer.style, { left: `${left}px`, top: `${top}px`, width: `${size}px`, height: `${size}px` });
    document.body.append(flyer);
    const flight = flyer.animate([
      { transform: "translate(0, 0) scale(1)", opacity: 1 },
      { transform: `translate(${dx * 0.48}px, ${dy * 0.52 - 38}px) scale(0.68)`, opacity: 0.92, offset: 0.53 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.14)`, opacity: 0 }
    ], { duration: 610, easing: "cubic-bezier(.25,.62,.35,1)", fill: "both" });
    flight.finished.then(() => {
      destination.animate([{ scale: 1 }, { scale: 1.16 }, { scale: 1 }], { duration: 300, easing: "ease-out" });
    }).catch(() => {}).finally(() => flyer.remove());
  };
}
