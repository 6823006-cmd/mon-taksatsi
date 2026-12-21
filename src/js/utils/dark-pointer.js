// Хулгана дагасан эффект зөвхөн бараан горимд сонсогчоо бүртгэнэ.
export function bindDarkPointer(bind, reset, signal) {
  const root = document.documentElement;
  const device = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
  let listeners;

  function pause() {
    listeners?.abort();
    listeners = undefined;
    reset();
  }

  function sync() {
    if (root.dataset.theme !== "dark" || !device.matches) {
      pause();
      return;
    }
    if (listeners) return;
    listeners = new AbortController();
    bind(listeners.signal);
  }

  const theme = new MutationObserver(sync);
  theme.observe(root, { attributeFilter: ["data-theme"] });
  device.addEventListener("change", sync, { signal });
  signal?.addEventListener("abort", () => { theme.disconnect(); pause(); }, { once: true });
  sync();
}
