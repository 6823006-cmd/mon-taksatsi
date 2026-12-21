// Галерейн бүтэн дэлгэцийн цонх зураг солих, томруулах, чирэх үйлдлийг удирдана.
export function initGallery(gallery, photos, signal) {
  const dialog = gallery.querySelector("dialog");
  const frame = dialog.querySelector(".forest-lightbox-frame");
  const image = dialog.querySelector("img");
  const clamp = (n, a, b) => Math.max(a, Math.min(n, b));
  const wrap = index => (index + photos.length) % photos.length;
  let selected = 0;
  let swipe;
  let zoom = 1;
  let x = 0;
  let y = 0;
  let openButton;
  function setZoom(value) {
    zoom = clamp(value, 1, 3);
    if (zoom === 1) x = y = 0;
    x = clamp(x, -frame.clientWidth * (zoom - 1) / 2, frame.clientWidth * (zoom - 1) / 2);
    y = clamp(y, -frame.clientHeight * (zoom - 1) / 2, frame.clientHeight * (zoom - 1) / 2);
    image.style.transform = `translate3d(${x}px,${y}px,0) scale(${zoom})`;
    frame.classList.toggle("is-zoomed", zoom > 1);
    dialog.querySelector('[data-gallery-action="zoom-in"]').disabled = zoom >= 3;
    dialog.querySelector('[data-gallery-action="zoom-out"]').disabled = zoom <= 1;
  }

  function display(index) {
    selected = wrap(index);
    const [src, name, category] = photos[selected];
    image.src = src;
    image.alt = name;
    dialog.querySelector("#forest-photo-caption").textContent = name;
    dialog.querySelector(".forest-photo-category").textContent = category;
    dialog.querySelector(".forest-photo-count").textContent = `${selected + 1} / ${photos.length}`;
    setZoom(1);
  }
  function open(index, button) {
    openButton = button;
    display(index);
    dialog.showModal();
    dialog.querySelector('[data-gallery-action="close"]').focus();
  }
  function go(delta) { display(selected + delta); }

  gallery.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    const action = button.dataset.galleryAction;
    if (action === "previous") go(-1);
    else if (action === "next") go(1);
    else if (action === "close") dialog.close();
    else if (action === "zoom-in") setZoom(zoom + .5);
    else if (action === "zoom-out") setZoom(zoom - .5);
    else if (button.hasAttribute("data-photo")) open(Number(button.dataset.photo), button);
  }, { signal });

  dialog.addEventListener("close", () => {
    openButton?.focus();
    image.removeAttribute("src");
  }, { signal });
  gallery.addEventListener("keydown", event => {
    if (!dialog.open) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      go(event.key === "ArrowLeft" ? -1 : 1);
    }
    if (dialog.open && (event.key === "+" || event.key === "-")) {
      event.preventDefault();
      setZoom(zoom + (event.key === "+" ? .5 : -.5));
    }
  }, { signal });
  {
    const surface = frame;
    surface.addEventListener("dragstart", event => event.preventDefault(), { signal });
    surface.addEventListener("pointerdown", event => {
      if (event.button !== 0 || !event.isPrimary) return;
      swipe = { id: event.pointerId, surface, startX: event.clientX, startY: event.clientY, x, y };
    }, { signal });
    surface.addEventListener("pointermove", event => {
      if (swipe?.id !== event.pointerId) return;
      const dx = event.clientX - swipe.startX;
      const dy = event.clientY - swipe.startY;
      if (Math.abs(dx) > 12 || Math.abs(dy) > 12) surface.setPointerCapture(event.pointerId);
      if (zoom > 1) {
        x = swipe.x + dx;
        y = swipe.y + dy;
        setZoom(zoom);
      }
    }, { signal });
    surface.addEventListener("pointerup", event => {
      if (swipe?.id !== event.pointerId) return;
      const dx = event.clientX - swipe.startX;
      if (Math.abs(dx) > 38 && zoom === 1) {
        go(dx < 0 ? 1 : -1);
      }
      swipe = undefined;
    }, { signal });
    surface.addEventListener("pointercancel", () => { swipe = undefined; }, { signal });
  }
}
