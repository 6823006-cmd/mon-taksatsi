import { loadScrollLibrary } from "./scroll-runtime.js";
import { initGallery } from "../components/photo-gallery.js";
import { revealOnScroll } from "../animations.js";
import { bindDarkPointer } from "../utils/dark-pointer.js";

const clamp = value => Math.min(1, Math.max(0, value));

export function initAboutExperience(root, photos) {
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const hero = root.querySelector(".forest-hero");
  const activities = root.querySelector(".forest-activities");
  const stage = activities.querySelector(".forest-activities-stage");
  const track = stage.querySelector(".forest-activity-track");
  const scenes = [...track.children];
  const buttons = [...stage.querySelectorAll(".forest-activity-progress button")];
  const capacity = root.querySelector(".forest-capacity");
  const timeline = root.querySelector(".forest-timeline");
  const resources = [];
  let observer;
  let slideTween;
  let current = 0;

  function goTo(section) {
    section?.scrollIntoView({ behavior: motion.matches ? "instant" : "smooth" });
  }
  root.querySelector(".forest-explore").addEventListener("click", () => goTo(activities), { signal });
  stage.querySelector(".forest-activity-skip").addEventListener("click", () => {
    if (slideTween) {
      window.scrollTo({ top: slideTween.scrollTrigger.end + stage.offsetHeight + 12, behavior: "instant" });
    } else goTo(capacity);
  }, { signal });
  buttons.forEach((button, i) => button.addEventListener("click", () => {
    const pin = slideTween?.scrollTrigger;
    if (!pin) return goTo(scenes[i]);
    window.scrollTo({ top: Math.round(pin.start + (pin.end - pin.start) * i / (scenes.length - 1)), behavior: "instant" });
    pin.update();
    pin.getTween()?.progress?.(1);
  }, { signal }));

  const gallery = root.querySelector(".forest-gallery");
  initGallery(gallery, photos, signal);
  revealOnScroll(root.querySelectorAll(".forest-gallery-masonry figure, .forest-timeline li"));
  initPointer(hero, signal);

  function reset() {
    observer?.disconnect();
    resources.splice(0).forEach(cleanup => cleanup());
    slideTween = undefined;
    activities.classList.remove("is-live");
    hero.classList.remove("is-live");
    track.style.removeProperty("transform");
    scenes.forEach(scene => scene.removeAttribute("aria-hidden"));
    buttons[current].removeAttribute("aria-current");
    current = 0;
    buttons[0].setAttribute("aria-current", "step");
  }

  async function mount() {
    const scope = new AbortController();
    resources.push(() => scope.abort());
    const { signal: mountSignal } = scope;
    if (!("IntersectionObserver" in window)) return;
    let gsap;
    try { gsap = await loadScrollLibrary(); }
    catch { return; }
    if (mountSignal.aborted || motion.matches || !root.isConnected) return;
    const tween = (...args) => {
      const animation = gsap.to(...args);
      resources.push(() => { animation.scrollTrigger?.kill(); animation.kill(); });
      return animation;
    };
    hero.classList.add("is-live");
    const camera = { progress: 0 };
    tween(camera, {
      progress: 1, ease: "none",
      onUpdate() { hero.style.setProperty("--forest-progress", camera.progress); },
      scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: true }
    });
    const line = { progress: 0 };
    tween(line, {
      progress: 1, ease: "none",
      onUpdate() { timeline.style.setProperty("--timeline-fill", line.progress); },
      scrollTrigger: { trigger: timeline, start: "top 78%", end: "bottom 62%", scrub: true }
    });
    observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      if (mountSignal.aborted || !root.isConnected) return;
      activities.classList.add("is-live");
      const playhead = { progress: 0 };
      const windowElement = activities.querySelector(".forest-activity-window");
      let viewportWidth = windowElement.clientWidth;
      const resize = new ResizeObserver(() => { viewportWidth = windowElement.clientWidth; draw(); });
      resize.observe(windowElement);
      resources.push(() => resize.disconnect());

      // Нэг слайдын өргөнөөр шилжинэ. Хөрш слайдын бичвэр зөвхөн төвдөө ойртоход гарна.
      function draw() {
        const chapter = playhead.progress * (scenes.length - 1);
        const index = Math.round(chapter);
        track.style.transform = `translate3d(${-chapter * viewportWidth}px,0,0)`;
        scenes.forEach((scene, i) => {
          const distance = i - chapter;
          scene.style.setProperty("--scene-photo-x", `${distance * 8}%`);
          scene.style.setProperty("--scene-scale", 1 + Math.min(Math.abs(distance), 1) * .09);
          scene.style.setProperty("--scene-reveal", `${Math.min(Math.abs(distance), 1) * 8}%`);
          scene.style.setProperty("--scene-copy-progress", clamp(1.25 - Math.abs(distance) * 2.2));
          scene.setAttribute("aria-hidden", String(i !== index));
        });
        stage.style.setProperty("--forest-progress", playhead.progress);
        if (index === current) return;
        buttons[current].removeAttribute("aria-current");
        current = index;
        buttons[index].setAttribute("aria-current", "step");
      }
      slideTween = tween(playhead, {
        progress: 1, ease: "none", onUpdate: draw,
        scrollTrigger: {
          trigger: activities, pin: stage, start: "center center",
          end: () => "+=" + Math.round(stage.clientHeight * (innerWidth <= 720 ? 2.25 : 2.65)),
          scrub: .25, anticipatePin: 1, invalidateOnRefresh: true
        }
      });
      draw();
      window.ScrollTrigger.refresh();
    }, { rootMargin: "450px 0px" });
    observer.observe(activities);

  }

  motion.addEventListener("change", () => { reset(); if (!motion.matches) void mount(); }, { signal });
  window.addEventListener("hashchange", () => {
    reset();
    lifetime.abort();
  }, { once: true, signal });
  if (!motion.matches) void mount();
}

function initPointer(hero, signal) {
  const button = hero.querySelector(".forest-explore");
  function onMove(event) {
    if (event.pointerType !== "mouse") return;
    const rect = hero.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - .5;
    const y = (event.clientY - rect.top) / rect.height - .5;
    hero.style.setProperty("--forest-x", `${x * 16}px`);
    hero.style.setProperty("--forest-y", `${y * 12}px`);
    hero.style.setProperty("--forest-light-x", `${(x + .5) * 100}%`);
    if (button.contains(event.target)) {
      const buttonRect = button.getBoundingClientRect();
      button.style.setProperty("--magnet-x", `${(event.clientX - buttonRect.left - buttonRect.width / 2) * .038}px`);
      button.style.setProperty("--magnet-y", `${(event.clientY - buttonRect.top - buttonRect.height / 2) * .12}px`);
    }
  }
  function resetButton() {
    button.style.removeProperty("--magnet-x");
    button.style.removeProperty("--magnet-y");
  }
  function reset() {
    resetButton();
    for (const property of ["--forest-x", "--forest-y", "--forest-light-x"]) hero.style.removeProperty(property);
  }
  bindDarkPointer(pointerSignal => {
    hero.addEventListener("pointermove", onMove, { signal: pointerSignal, passive: true });
    hero.addEventListener("pointerleave", reset, { signal: pointerSignal });
    button.addEventListener("pointerleave", resetButton, { signal: pointerSignal });
  }, reset, signal);
}
