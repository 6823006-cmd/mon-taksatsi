import { productImageSource } from "./services/product-photos.js";

let toastTimer;

export function showToast(message, success = false, photo) {
    let toast = document.getElementById("mt-toast");

    if (!toast) {
        toast = document.createElement("div");
        toast.id = "mt-toast";
        toast.className = "mt-toast";
        toast.setAttribute("role", "status");
        toast.setAttribute("aria-live", "polite");

        document.body.appendChild(toast);
    }

    clearTimeout(toastTimer);

    toast.classList.remove("is-visible");

    const media = document.createElement("div");
    media.className = "mt-toast-media";
    media.setAttribute("aria-hidden", "true");

    const imageSource = productImageSource(photo);
    if (success && imageSource) {
        const image = document.createElement("img");
        image.alt = "";
        image.decoding = "async";
        if (photo.studio) {
            image.dataset.studioLight = photo.studio.light;
            image.dataset.studioDark = photo.studio.dark;
        }
        image.addEventListener("error", () => image.remove(), { once: true });
        image.src = imageSource;
        media.append(image);
    }

    const icon = document.createElement("span");
    icon.className = "mt-toast-icon";
    icon.innerHTML = success ? '<i class="fa-solid fa-check" aria-hidden="true"></i>' :
      '<i class="fa-solid fa-circle-info" aria-hidden="true"></i>';
    media.append(icon);

    const content = document.createElement("div");
    content.className = "mt-toast-content";

    const title = document.createElement("strong");
    title.textContent = success ? "Сагсанд нэмэгдлээ" : "Сагсны мэдээлэл";

    const description = document.createElement("p");
    description.textContent = message;

    content.append(title, description);

    const close = document.createElement("button");
    close.type = "button";
    close.className = "mt-toast-close";
    close.setAttribute("aria-label", "Мэдэгдэл хаах");
    close.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';

    close.addEventListener("click", () => {
        toast.classList.remove("is-visible");
    });

    const link = document.createElement("a");
    link.href = "#/cart";
    link.className = "mt-toast-link";
    link.innerHTML = `
        Миний сагс
        <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
    `;

    link.addEventListener("click", () => {
        toast.classList.remove("is-visible");
    });

    toast.replaceChildren(media, content, close, link);

    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            toast.classList.add("is-visible");
        });
    });

    toastTimer = setTimeout(() => {
        toast.classList.remove("is-visible");
    }, 3000);
}
