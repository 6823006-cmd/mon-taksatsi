
import { HomePage, initHomePage } from "./pages/home.js";
import { getCartCount } from "./services/cart.js";
import { PrivacyPage } from "./pages/privacy.js";

import {
  ProductsPage,
  initProductsPage
} from "./pages/products.js";

import {
  CartPage,
  initCartPage
} from "./pages/cart.js";

import {
  CarePage,
  initCarePage
} from "./pages/care.js";

import { AboutPage, initAboutPage } from "./pages/about.js";

import {
  CheckoutPage,
  initCheckoutPage
} from "./pages/checkout.js";

import {
  OrdersPage,
  initOrdersPage
} from "./pages/orders.js";

import {
  AdminPage,
  initAdminDashboard
} from "./pages/admin.js";
import { LoginPage, initLoginPage } from "./pages/login.js";
import { isAdminSignedIn, verifyAdminSession } from "./services/admin-auth.js";

import { initPageAnimations } from "./animations.js";
import { PaymentPage, initPaymentPage } from "./pages/payment.js";

function updateCartBadge() {
  const badge = document.getElementById("mt-nav-cart-count");
  if (!badge) return;
  const count = getCartCount();
  badge.textContent = String(count);
  badge.hidden = count === 0;
}
window.addEventListener("cart-updated", updateCartBadge);
window.addEventListener("storage", updateCartBadge);

// ==========================================
// МОН ТАКСАЦИ ХХК
// ХУУДАСНЫ ЧИГЛҮҮЛЭГЧ
// src/js/router.js
// ==========================================

const routes = {
  "/": HomePage,
  "/products": ProductsPage,
  "/about": AboutPage,
  "/privacy": PrivacyPage,
  "/care": CarePage,
  "/cart": CartPage,
  "/checkout": CheckoutPage,
  "/payment": PaymentPage,
  "/orders": OrdersPage
};

// ==========================================
// 404 ХУУДАС
// ==========================================

function notFoundPage() {
  return `
    <section class="section">
      <div class="container has-text-centered py-3">

        <h1 class="title is-1">404</h1>

        <h2 class="title is-4">
          Хуудас олдсонгүй
        </h2>

        <a href="#/" class="button is-success">
          Нүүр хуудас руу буцах
        </a>

      </div>
    </section>
  `;
}

// ==========================================
// ХАЯГ УНШИХ
// ==========================================

function getRouteInfo() {
  const hash = window.location.hash.slice(1) || "/";

  const questionMarkIndex = hash.indexOf("?");

  const path = questionMarkIndex === -1
    ? hash
    : hash.slice(0, questionMarkIndex);

  const queryString = questionMarkIndex === -1
    ? ""
    : hash.slice(questionMarkIndex + 1);

  const params = new URLSearchParams(queryString);

  return {
    path: path || "/",
    params
  };
}

function syncAccountLink(event) {
  const signedIn = isAdminSignedIn();
  const link = document.getElementById("account-link");
  link.href = signedIn ? "#/admin" : "#/login";
  link.querySelector(".mt-footer-admin-label").textContent = signedIn ? "Админ удирдлага" : "Админ нэвтрэх";

  if (event?.detail.expired && getRouteInfo().path === "/admin" &&
      document.querySelector(".admin-layout")) {
    document.getElementById("app").replaceChildren();
    location.replace("#/login?expired=1");
  }
}

window.addEventListener("admin-session-change", syncAccountLink);

async function renderAccountPage(app, path, params) {
  app.innerHTML = `
    <section class="mt-account-state">
      <p role="status">Нэвтрэх эрхийг шалгаж байна…</p>
      <a href="#/">Нүүр хуудас</a>
    </section>
  `;
  const state = app.firstElementChild;
  const route = location.hash;

  try {
    const signedIn = await verifyAdminSession();
    if (!state.isConnected || location.hash !== route) return;

    const target = signedIn ? "/admin" : "/login";
    if (path !== target) {
      location.replace(`#${target}`);
      return;
    }

    if (signedIn) {
      app.innerHTML = AdminPage();
      initAdminDashboard();
    } else {
      app.innerHTML = LoginPage(params.get("expired") === "1");
      initLoginPage();
    }
  } catch (error) {
    if (!state.isConnected || location.hash !== route) return;
    const status = state.querySelector("p");
    status.textContent = error.message;
    const retry = document.createElement("button");
    retry.className = "button is-success";
    retry.type = "button";
    retry.textContent = "Дахин оролдох";
    retry.addEventListener("click", router);
    status.after(retry);
  }
}

// ==========================================
// ХУУДАС АЖИЛЛУУЛАХ
// ==========================================

function initializePage(path, params) {
  switch (path) {
    case "/":
      initHomePage();
      break;

    case "/products":
      return initProductsPage(params);

    case "/about":
      initAboutPage();
      break;

    case "/care":
      initCarePage(params.get("db"));
      break;

    case "/cart":
      initCartPage();
      break;

    case "/checkout":
      initCheckoutPage();
      break;

    case "/payment":
      initPaymentPage(params);
      break;

    case "/orders":
      initOrdersPage(params);
      break;

    default:
      break;
  }
}

// ==========================================
// ҮНДСЭН ROUTER
// ==========================================

let routeTransition;

function animateRoute(app) {
  routeTransition?.cancel();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  routeTransition = app.animate([{ opacity: .72 }, { opacity: 1 }], { duration: 260, easing: "ease-out" });
}

export function router() {
  const app = document.getElementById("app");

  if (!app) {
    console.error(
      "Алдаа: id='app' элемент олдсонгүй."
    );

    return;
  }

  const { path, params } = getRouteInfo();
  updateCartBadge();
  const isAccountRoute = path === "/login" || path === "/admin";
  document.body.classList.toggle("admin-mode", isAccountRoute);
  document.querySelectorAll(".mt-main-navbar .navbar-end a").forEach(link => {
    if (link.hash === `#${path}`) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });

  if (isAccountRoute) {
    window.scrollTo(0, 0);
    void renderAccountPage(app, path, params);
    return;
  }

  if (!isAdminSignedIn()) void verifyAdminSession().catch(() => {});

  const page = routes[path];

  // ========================================
  // 1. ХУУДАС ОЛДООГҮЙ
  // ========================================

  if (!page) {
    app.innerHTML = notFoundPage();
  }

  // ========================================
  // 2. АРЧИЛГААНЫ ХУУДАС
  // ========================================

  else if (path === "/care") {
    const productId = params.get("product");
    const databaseId = params.get("db");

    app.innerHTML = CarePage(
      productId,
      databaseId
    );
  }

  // ========================================
  // 3. БУСАД ХУУДАС
  // ========================================

  else {
    app.innerHTML = page();
  }
  animateRoute(app);

  // ========================================
  // 5. ХУУДАСНЫ ФУНКЦҮҮД
  // ========================================

  if (page) {
    try {
      const result = initializePage(path, params);

      if (
        result &&
        typeof result.catch === "function"
      ) {
        result.catch(error => {
          console.error(
            "Хуудас ажиллуулахад алдаа:",
            error
          );
        });
      }
    } catch (error) {
      console.error(
        `Хуудасны алдаа (${path}):`,
        error
      );
    }
  }

  // ========================================
  // 6. ДЭЭШ ГҮЙЛГЭХ
  // ========================================

  window.scrollTo({
    top: 0,
    left: 0,
    behavior: "instant"
  });

  // ========================================
  // 7. ХӨДӨЛГӨӨНТ ЭФФЕКТ
  // ========================================

  try {
    initPageAnimations();
  } catch (error) {
    console.warn(
      "Хөдөлгөөнт эффект ажилласангүй:",
      error
    );
  }
}

// ==========================================
// ХУУДАС СОЛИГДОХ ҮЕД
// ==========================================

window.addEventListener(
  "hashchange",
  router
);

// ==========================================
// АНХ НЭЭГДЭХ ҮЕД
// ==========================================

if (document.readyState === "loading") {
  window.addEventListener(
    "DOMContentLoaded",
    router,
    { once: true }
  );
} else {
  router();
}
