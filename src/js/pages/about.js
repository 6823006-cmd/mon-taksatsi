import { activities, aboutPhotoCredits, aboutStats, companyPhotos, heroPhotos, projects } from "../data/about-media.js";

const CONTACT_ADDRESS = "Улаанбаатар хот, Сүхбаатар дүүрэг, 16-р хороо, Ойчдын 1-114";
const MAP_URL = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(CONTACT_ADDRESS);
const number = index => String(index + 1).padStart(2, "0");

function renderForestPhotoLayers() {
  return Object.entries(heroPhotos).map(([theme, { full, small, width }]) => {
    const source = `data-forest-theme="${theme}" src="${full}" srcset="${small} 760w, ${full} ${width}w" sizes="(max-width: 1152px) calc(100vw - 2rem), 1120px" alt="" decoding="async" loading="lazy"`;
    return `<img class="forest-hero-background" ${source}><img class="forest-hero-foreground" ${source}>`;
  }).join("");
}

function renderActivities() {
  return `<section class="forest-activities" aria-labelledby="store-about-services-title">
    <div class="forest-activities-stage">
      <header class="forest-activities-header">
        <h2 id="store-about-services-title">Үйл ажиллагааны чиглэл</h2>
        <button type="button" class="forest-activity-skip">Дараагийн хэсэг <span aria-hidden="true">↓</span></button>
      </header>
      <div class="forest-activity-window">
        <div class="forest-activity-track">
          ${activities.map(([title, description, photo, caption, accent, tag], i) => `<article id="forest-activity-${i}" class="forest-activity-scene">
            ${photo ? `<figure class="forest-activity-photo">
              <img src="${photo}" alt="" loading="lazy" decoding="async">
              <figcaption>${caption}</figcaption>
            </figure>` : ""}
            <div class="forest-activity-copy">
              <div class="forest-activity-meta forest-copy-reveal">
                <span class="forest-activity-index">${number(i)} / ${number(activities.length - 1)}</span>
                <span>Чиглэл</span>
              </div>
              <h3>
                <span class="forest-copy-reveal">${title.slice(0, -accent.length).trimEnd()}</span>
                <span class="forest-copy-reveal forest-activity-accent">${accent}</span>
              </h3>
              <span class="forest-activity-rule forest-copy-reveal" aria-hidden="true"></span>
              <p class="forest-copy-reveal">${description}</p>
              <span class="forest-activity-tag forest-copy-reveal">${tag}</span>
            </div>
          </article>`).join("")}
        </div>
      </div>
      <nav class="forest-activity-progress" aria-label="Үйл ажиллагааны чиглэл сонгох">
        ${activities.map(([title], i) => `<button type="button" aria-controls="forest-activity-${i}" aria-label="${title}"${i ? "" : ' aria-current="step"'}>${number(i)}</button>`).join("")}
      </nav>
    </div>
  </section>`;
}

function renderGallery() {
  const controls = (kind, label, symbol) => `<button type="button" data-gallery-action="${kind}" aria-label="${label}">${symbol}</button>`;
  return `<section class="forest-gallery" aria-labelledby="store-nursery-album">
    <h2 id="store-nursery-album">Үржүүлгийн газар, хээрийн ажлын зургууд</h2>
    <div class="forest-gallery-masonry">
      ${companyPhotos.map(([file, caption, category], i) => `<figure>
        <button type="button" data-photo="${i}" aria-label="${caption} · Томруулж харах">
          <img src="${file}" alt="" loading="lazy" decoding="async">
        </button>
        <figcaption><span>${category}</span>${caption}</figcaption>
      </figure>`).join("")}
    </div>
    <dialog class="forest-lightbox" aria-labelledby="forest-photo-caption">
      <div class="forest-lightbox-frame">
        <img alt="">
      </div>
      <div class="forest-lightbox-footer">
        <div><p class="forest-photo-category"></p><h3 id="forest-photo-caption"></h3></div>
        <div class="forest-lightbox-actions">
          ${controls("previous", "Өмнөх зураг", "←")}
          <span class="forest-photo-count" aria-live="polite"></span>
          ${controls("next", "Дараагийн зураг", "→")}
          ${controls("zoom-out", "Зургийг жижигрүүлэх", "−")}
          ${controls("zoom-in", "Зургийг томруулах", "+")}
          ${controls("close", "Зургийг хаах", "×")}
        </div>
      </div>
    </dialog>
  </section>`;
}

function renderCapacity() {
  return `<section class="forest-capacity" aria-labelledby="store-about-capacity">
    <figure class="forest-capacity-photo">
      <img src="${companyPhotos[1][0]}" alt="${companyPhotos[1][1]}" loading="lazy" decoding="async">
    </figure>
    <div class="forest-capacity-body">
      <h2 id="store-about-capacity">Мод үржүүлгийн хүчин чадал</h2>
      <dl class="forest-stats">
        ${aboutStats.map(([label, value, unit, kind]) => `
          <div class="forest-stat${kind ? " forest-stat-annual" : ""}">
            <dt>${label}</dt>
            <dd><span class="forest-stat-value">${value}</span> <small>${unit}</small></dd>
          </div>`).join("")}
      </dl>
      <p>Гүний худаг бүхий усалгааны системтэй. 12 хүлэмж тус бүр 60 м², 4 хүлэмж тус бүр 120 м² талбайтай.</p>
      <ul class="store-about-sites">
        <li><strong>1.8 га</strong> · Сүхбаатар дүүрэг, 16-р хороо, Ойчдын 66 тоот</li>
        <li><strong>2.0 га</strong> · Төв аймаг, Батсүмбэр сум, Үдлэг баг, 1-147 тоот</li>
      </ul>
      <a class="store-primary-link" href="#/products">Мод, суулгац үзэх <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></a>
    </div>
  </section>`;
}

export function AboutPage() {
  return `<section class="about-page store-about forest-about">
    <div class="store-about-inner forest-about-inner">
      <header class="forest-hero">
        <div class="forest-hero-depth" aria-hidden="true">
          ${renderForestPhotoLayers()}
          <div class="forest-hero-mist"></div>
          <div class="forest-hero-leaves">${Array.from({ length: 6 }, (_, i) => `<i style="--leaf-left:${52 + i * 7}%;--leaf-top:${19 + (i * 17) % 62}%;--leaf-delay:-${i * 2}s"></i>`).join("")}</div>
        </div>
        <div class="forest-hero-copy">
          <span class="oin-brand-symbol oin-about-symbol"><img class="oin-brand-emblem" src="./images/oin-taksatsi-emblem.webp" alt="" width="72" height="72"></span>
          <h1>Ойн Таксаци ХХК</h1>
          <p>2000 оны 3-р сарын 20-нд байгуулагдсан ойн мэргэжлийн байгууллага. Монгол орны ойг хамгаалах, нөхөн сэргээх, зохистой ашиглах чиглэлээр судалгаа хийж, мод үржүүлэг, ойжуулалт, ногоон байгууламжийн ажлыг гүйцэтгэдэг.</p>
          <button type="button" class="forest-explore">Үйл ажиллагаатай танилцах <span aria-hidden="true">↓</span></button>
        </div>
      </header>
      ${renderActivities()}
      ${renderCapacity()}
      ${renderGallery()}
      <section class="forest-projects" aria-labelledby="store-projects-title">
        <h2 id="store-projects-title">Гүйцэтгэсэн ажлуудаас</h2>
        <ol class="forest-timeline">
          ${projects.map(([years, description]) => `<li><strong>${years}</strong><p>${description}</p></li>`).join("")}
        </ol>
      </section>
      <section class="forest-contact" aria-labelledby="store-contacts">
        <div class="forest-contact-copy">
          <h2 id="store-contacts">Холбоо барих</h2>
          <strong>Ойн Таксаци ХХК</strong>
          <address>${CONTACT_ADDRESS}</address>
          <ul class="store-about-phones" aria-label="Утас, и-мэйл">
            <li><a href="tel:+97688008145">8800-8145</a></li>
            <li><a href="tel:+97680181758">8018-1758</a></li>
            <li><a href="mailto:ointaksatsi@gmail.com">ointaksatsi@gmail.com</a></li>
            <li><a href="mailto:puje65kh@gmail.com">puje65kh@gmail.com</a></li>
          </ul>
          <div class="forest-contact-actions">
            <a class="store-primary-link" href="tel:+97688008145">Утсаар холбогдох</a>
            <a class="store-primary-link" href="${MAP_URL}">Газрын зураг <i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i></a>
          </div>
        </div>
        <figure>
          <img src="${companyPhotos[3][0]}" alt="" loading="lazy" decoding="async">
          <figcaption>${companyPhotos[3][1]}</figcaption>
        </figure>
      </section>
      <details class="forest-photo-credits">
        <summary>Зургийн эх сурвалж</summary>
        <ul>${aboutPhotoCredits.map(([title, author, file, license, licenseUrl]) =>
          `<li>${author} · <a href="https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file)}">${title}</a> ·
            ${licenseUrl ? `<a href="${licenseUrl}">${license}</a>` : license}</li>`).join("")}</ul>
        <p>Зургийн хэмжээг вебд тохируулж, WebP болгон хөрвүүлсэн.</p>
      </details>
    </div>
  </section>`;
}

export function initAboutPage() {
  const root = document.querySelector(".forest-about");
  if (!root) return;
  import("../experiences/about-experience.js").then(({ initAboutExperience }) => {
    if (root.isConnected) initAboutExperience(root, companyPhotos);
  }).catch(error => console.warn("Танилцуулгын интерактив хэсгийг ачаалж чадсангүй.", error));
}

