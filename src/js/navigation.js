const burger = document.querySelector(".navbar-burger");
const menu = document.getElementById("mainNavbar");

function setMenu(open) {
  burger.classList.toggle("is-active", open);
  menu.classList.toggle("is-active", open);
  burger.setAttribute("aria-expanded", String(open));
}

function toggle() {
  setMenu(burger.getAttribute("aria-expanded") !== "true");
}

burger.addEventListener("click", toggle);
burger.addEventListener("keydown", event => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    toggle();
  }
});

menu.addEventListener("click", event => {
  if (event.target.closest("a")) setMenu(false);
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape" && burger.getAttribute("aria-expanded") === "true") {
    setMenu(false);
    burger.focus();
  }
});

