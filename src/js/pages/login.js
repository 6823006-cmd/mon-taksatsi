import { signInAdmin } from "../services/admin-auth.js";

export function LoginPage(expired = false) {
  return `
    <section class="mt-login">
      <header class="mt-login-header">
        <a class="mt-login-brand" href="#/">
          <span class="oin-brand-symbol" style="--oin-mark-size: 38px"><img class="oin-brand-emblem" src="./images/oin-taksatsi-emblem.webp" alt="" width="38" height="38"></span>
          Ойн Таксаци ХХК
        </a>
        <a class="mt-login-back" href="#/">
          <i class="fa-solid fa-arrow-left" aria-hidden="true"></i>
          Нүүр хуудас
        </a>
      </header>
      <div class="mt-login-panel">
        <div class="mt-login-image">
          <p>Удирдлагын<br>систем</p>
        </div>
        <div class="mt-login-card">
          <div class="mt-login-symbol" aria-hidden="true"><i class="fa-solid fa-lock"></i></div>
          <h1>Админ нэвтрэх</h1>
          <form id="admin-login-form">
            <label for="admin-username">Нэвтрэх нэр</label>
            <input id="admin-username" name="username" autocomplete="username" autocapitalize="none"
              spellcheck="false" placeholder="Нэвтрэх нэрээ оруулна уу" required>
            <label for="admin-password">Нууц үг</label>
            <div class="mt-login-password">
              <input id="admin-password" name="password" type="password" autocomplete="current-password"
                placeholder="Нууц үгээ оруулна уу" required>
              <button class="mt-login-toggle" type="button" aria-label="Нууц үг харуулах"
                aria-controls="admin-password" aria-pressed="false">
                <i class="fa-regular fa-eye" aria-hidden="true"></i>
              </button>
            </div>
            <p id="admin-error" class="mt-login-error" role="alert"
              ${expired ? "" : "hidden"}>${expired ? "Нэвтрэх хугацаа дууссан. Дахин нэвтэрнэ үү." : ""}</p>
            <button class="mt-login-submit" type="submit">
              <span>Нэвтрэх</span>
              <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
            </button>
          </form>
        </div>
      </div>
    </section>
  `;
}

export function initLoginPage() {
  const form = document.getElementById("admin-login-form");
  const { username, password } = form.elements;
  const toggle = form.querySelector(".mt-login-toggle");
  const button = form.querySelector(".mt-login-submit");
  const label = button.querySelector("span");
  const error = document.getElementById("admin-error");

  toggle.addEventListener("click", () => {
    const showPassword = password.type === "password";
    password.type = showPassword ? "text" : "password";
    toggle.setAttribute("aria-pressed", String(showPassword));
    toggle.querySelector("i").className = showPassword ? "fa-regular fa-eye-slash" : "fa-regular fa-eye";
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    button.disabled = true;
    label.textContent = "Нэвтэрч байна…";
    error.hidden = true;

    try {
      await signInAdmin(username.value.trim(), password.value);
      if (form.isConnected) location.replace("#/admin");
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
    } finally {
      button.disabled = false;
      label.textContent = "Нэвтрэх";
    }
  });
}
