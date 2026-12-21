(() => {
  const key = "mon_taksatsi_home_theme";
  const root = document.documentElement;
  try {
    if (localStorage.getItem(key) === "dark") root.dataset.theme = "dark";
  } catch {
    // The default light theme works without browser storage.
  }

  document.addEventListener("DOMContentLoaded", () => {
    const themeObserver = new MutationObserver(() => {
      const dark = root.dataset.theme === "dark";
      for (const image of document.querySelectorAll("img[data-studio-dark]")) {
        const source = dark ? image.dataset.studioDark : image.dataset.studioLight;
        if (image.getAttribute("src") !== source) image.src = source;
      }
    });
    themeObserver.observe(root, { attributeFilter: ["data-theme"] });

    const picker = document.querySelector(".mt-home-theme");
    const options = picker?.querySelectorAll('input[type="radio"]') || [];
    const select = theme => {
      root.dataset.theme = theme;
      for (const option of options) option.checked = option.value === theme;
    };
    select(root.dataset.theme);
    picker?.addEventListener("change", event => {
      const theme = event.target.value;
      select(theme);
      try {
        localStorage.setItem(key, theme);
      } catch {
        // The chosen theme still applies for this visit.
      }
    });
    window.addEventListener("storage", event => {
      if (event.key === key || event.key === null) select(event.newValue === "dark" ? "dark" : "light");
    });
  }, { once: true });
})();
