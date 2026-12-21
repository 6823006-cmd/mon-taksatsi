import { escapeHTML } from "../utils/html.js";
import { careIcon } from "./care-icons.js";

const facts = [
  ["sunlight", "Нарны гэрэл"],
  ["watering", "Усалгаа"],
  ["soil", "Хөрс"]
];
const plantingIcons = ["location", "dig", "soil", "watering", "notice"];
const missingInformation = "Мэдээлэл бүртгэгдээгүй";

export function renderCareFacts(product) {
  return `<section class="care-editorial" aria-labelledby="care-editorial-title">
    <h2 id="care-editorial-title">Арчилгааны нөхцөл</h2>
    <div class="care-editorial-grid">
      ${facts.map(([key, label]) => `<article class="care-editorial-card" data-care-art="${key}">
        <span class="care-icon-shell">${careIcon(key)}</span>
        <div class="care-editorial-copy"><h3>${label}</h3><p>${escapeHTML(product[key] || missingInformation)}</p></div>
      </article>`).join("")}
    </div>
  </section>`;
}

export function renderPlantingGuide({ description, steps, notes }) {
  if (!description && !steps.length) return "";
  const stepNav = steps.map((step, i) => `<button type="button" data-plant-step="${i}" aria-controls="care-step-${step.number}"
    ${i ? "" : 'aria-current="step"'}>${careIcon(plantingIcons[step.number - 1])}
    <span><span class="care-plant-index">${String(step.number).padStart(2, "0")}</span> ${escapeHTML(step.title)}</span></button>`).join("");
  return `<details class="care-panel care-planting-guide care-visual-guide">
    <summary>
      <i class="fa-solid fa-book-open" aria-hidden="true"></i>
      <span>Тарих дэлгэрэнгүй заавар</span>
      <span class="care-guide-indicator" aria-hidden="true"></span>
    </summary>
    <div class="care-planting-content">
      ${description ? `<p class="care-planting-introduction">${escapeHTML(description)}</p>` : ""}
      ${steps.length ? `<nav class="care-plant-timeline" aria-label="Тарих алхам сонгох" style="--planting-step-count:${steps.length}">${stepNav}</nav>
        <div class="care-visual-steps">
          ${steps.map((step, i) => `<article class="care-step care-visual-step" id="care-step-${step.number}"${i ? " hidden" : ""}>
              <span class="care-icon-shell">${careIcon(plantingIcons[step.number - 1])}</span>
              <div>
                <h3>${escapeHTML(step.title)}</h3>
                <p>${escapeHTML(step.description)}</p>
                ${(notes[step.number - 1] || []).map(note => `<p>${escapeHTML(note)}</p>`).join("")}
              </div>
            </article>`).join("")}
        </div>
        <div class="care-plant-actions">
          <button type="button" data-step-shift="-1">← Өмнөх</button>
          <output aria-live="polite">1 / ${steps.length}</output>
          <button type="button" data-step-shift="1">Дараах →</button>
        </div>` : ""}
    </div>
  </details>`;
}

// Алхам солигдоход дүрс, тайлбар, идэвхтэй удирдлага хамт шинэчлэгдэнэ.
export function initPlantingGuide(guide) {
  if (!guide) return;
  const steps = [...guide.querySelectorAll(".care-visual-step")];
  if (!steps.length) return;
  const progress = [...guide.querySelectorAll("[data-plant-step]")];
  const previous = guide.querySelector('[data-step-shift="-1"]');
  const next = guide.querySelector('[data-step-shift="1"]');
  const output = guide.querySelector("output");
  let active = 0;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");

  function select(index) {
    if (index < 0 || index >= steps.length) return;
    steps[active].hidden = true;
    progress[active].removeAttribute("aria-current");
    active = index;
    steps[index].hidden = false;
    progress[index].setAttribute("aria-current", "step");
    previous.disabled = index === 0;
    next.disabled = index === steps.length - 1;
    output.value = `${index + 1} / ${steps.length}`;
    if (guide.open && !motion.matches) {
      steps[index].animate([{ opacity: .34, translate: "0 7px" }, { opacity: 1, translate: "0 0" }], { duration: 330, easing: "ease-out" });
    }
  }
  guide.addEventListener("click", event => {
    const button = event.target.closest("[data-plant-step], [data-step-shift]");
    if (!button) return;
    select(button.hasAttribute("data-plant-step") ? Number(button.dataset.plantStep) : active + Number(button.dataset.stepShift));
  });
  guide.querySelector(".care-plant-timeline").addEventListener("keydown", event => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    select(event.key === "Home" ? 0 : event.key === "End" ? steps.length - 1 : active + (event.key === "ArrowRight" ? 1 : -1));
    progress[active].focus();
  });
  select(0);
}
