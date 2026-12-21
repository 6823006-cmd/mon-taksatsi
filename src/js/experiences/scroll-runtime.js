// GSAP болон ScrollTrigger-ийг 3D хэсэг хэрэгтэй үед нэг удаа ачаална.
const vendors = new URL("../../vendor/growth/", import.meta.url);
let scrollLibrary;

function loadScript(file) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = new URL(file, vendors).href;
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
}

export function loadScrollLibrary() {
  scrollLibrary ??= (async () => {
    if (!window.gsap) await loadScript("gsap.min.js");
    if (!window.ScrollTrigger) await loadScript("ScrollTrigger.min.js");
    const { gsap, ScrollTrigger } = window;
    gsap.registerPlugin(ScrollTrigger);
    return gsap;
  })().catch(error => {
    scrollLibrary = undefined;
    throw error;
  });
  return scrollLibrary;
}
