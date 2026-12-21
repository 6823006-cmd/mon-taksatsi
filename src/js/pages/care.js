import { initPlantingGuide, renderCareFacts, renderPlantingGuide } from "../components/care-guide.js";
import { careData } from "../data/legacy-care.js";
import { escapeHTML } from "../utils/html.js";
import { API_BASE } from "../services/api.js";
import { addToCart, getCart } from "../services/cart.js";
import { productImageSource, productPhotos } from "../services/product-photos.js";
import { catalogPriceRange, catalogVariantLabel, formatPriceRange } from "../services/catalog-price.js";
import { initGrowthStory, renderGrowthStory } from "../experiences/growth-story.js";
import { prepareCartFlight, revealOnScroll } from "../animations.js";
const API_URL = API_BASE;

// ==========================================
// МОН ТАКСАЦИ ХХК
// МОД, СУУЛГАЦЫН АРЧИЛГААНЫ ХУУДАС
// ==========================================

const stepTitles = [
  "Тарих газар сонгох",
  "Хөрс бэлтгэх",
  "Тарих гүн ба суулгалт",
  "Усалгаа, арчилгаа"
];

function backLink() {
  return `
    <a class="care-back" href="#/products">
      <i class="fa-solid fa-arrow-left"></i>
      Бүтээгдэхүүн рүү буцах
    </a>
  `;
}

function notFound(message) {
  return `
    <section class="care-page">
      <div class="care-container">
        ${backLink()}
        <h1>Арчилгааны зөвлөмж</h1>
        <p>${escapeHTML(message)}</p>
      </div>
    </section>
  `;
}

function normalizeName(value) {
  return String(value ?? "")
    .trim()
    .toLocaleLowerCase("mn-MN");
}

// ==========================================
// SQLITE МЭДЭЭЛЛИЙГ БОЛОВСРУУЛАХ
// ==========================================

function normalizeDatabaseCare(product) {
  const fallback = careData.find(item =>
    normalizeName(item.name) === normalizeName(product.name)
  );

  const steps = Array.from({ length: 4 }, (_, index) =>
    String(product[`planting_step${index + 1}`] || fallback?.steps[index] || "").trim());

  return {
    ...product,
    id: Number(product.id),
    name: product.name,
    category: product.category || "Мод, суулгац",
    description: product.description || fallback?.description || "",
    sunlight: product.sunlight || fallback?.sunlight || "",
    watering: product.watering || fallback?.watering || "",
    soil: product.soil || fallback?.soil || "",
    steps,
    warning: product.care_warning || fallback?.warning || "",
    price: Number(product.price || 0),
    stock: Number(product.stock || 0),
    databaseId: Number(product.id)
  };
}

function renderProductDetails(product) {
  const variants = product.variants || [];
  const preview = variants[0] || product;
  return `
    <div class="store-detail">
      <div class="store-detail-comparison" data-height-comparison>${renderHeightComparison(preview)}</div>
      <div class="store-detail-info">
        ${variants.length > 1 ? `
          <fieldset class="store-catalog-variants">
            <legend>Өндөр, үндэсний төрөл сонгох</legend>
            ${variants.map(variant => `
              <label>
                <input type="radio" name="catalog-variant" value="${variant.id}">
                <span>${escapeHTML(catalogVariantLabel(variant))}
                  <strong>${variant.price > 0 ? formatPriceRange({ min: variant.price }) : "Үнэ бүртгэгдээгүй"}</strong>
                </span>
              </label>`).join("")}
          </fieldset>` : ""}
        <div data-catalog-selection aria-live="polite">
          ${variants.length > 1 ? "<p>Сагсанд нэмэхийн өмнө сонголтоо хийнэ үү.</p>" : renderProductOffer(product)}
        </div>
      </div>
      <div class="store-detail-photos" data-reference-photo>${renderProductReferencePhotos(product)}</div>
    </div>`;
}

function renderProductOffer(product) {
  const price = product.catalog_offer
    ? (product.price > 0 ? { min: product.price } : null)
    : catalogPriceRange(product);
  const specifications = [
    ["height", "Өндөр"], ["age", "Нас"], ["size", "Хэмжээ"],
    ["packaging", product.catalog_offer ? "Үндэсний төрөл" : "Савлагаа"], ["origin", "Гарал үүсэл"]
  ].filter(([key]) => String(product[key] || "").trim());
  const seedlingSpec = specifications.length === 0 ? product.catalog_price?.spec : "";
  const available = product.price > 0 && product.stock > 0;
  return `
        <div class="store-card-price">
          <strong>${price ? formatPriceRange(price) : "Үнэ мэдээлээгүй"}${product.catalog_offer?.bundle > 1 ? ` / ${product.catalog_offer.bundle} ш багц` : ""}</strong>
          ${product.catalog_reference_only ? "" : `<span class="store-stock" data-empty="${!product.stock}">${product.stock > 0 ? `${product.stock} ${product.catalog_offer?.bundle > 1 ? "багц" : "ш"} бэлэн` : "Дууссан"}</span>`}
        </div>
        <dl class="store-detail-facts">
          ${seedlingSpec ? `<div><dt>Суулгац</dt><dd>${escapeHTML(seedlingSpec)}</dd></div>` : ""}
          ${specifications.map(([key, label]) => `<div><dt>${label}</dt><dd>${escapeHTML(product[key])}</dd></div>`).join("")}
          ${product.planting_season ? `<div><dt>Тарих улирал</dt><dd>${escapeHTML(product.planting_season)}</dd></div>` : ""}
        </dl>
        <button type="button" class="shop-add-button" id="store-detail-add" ${available ? "" : "disabled"}>
          <i class="fa-solid fa-cart-plus" aria-hidden="true"></i>
          ${product.catalog_reference_only ? "Нөөц бүртгэгдээгүй" :
            !product.stock ? "Үлдэгдэл дууссан" : !product.price ? "Үнэ бүртгэгдээгүй" : "Сагсанд нэмэх"}
        </button>
  `;
}

const plantTurntables = new Map([
  ["голт бор", "lilac"], ["монос", "bird-cherry"], ["агч", "maple"], ["гацуур", "spruce"],
  ["улаалзгана", "redcurrant"], ["улаалзагана", "redcurrant"], ["үхрийн нүд", "blackcurrant"],
  ["чацаргана", "sea-buckthorn"], ["боролзгоно", "cinquefoil"], ["улиас", "poplar"],
  ["бургас", "willow"], ["шар хуайс", "caragana"]
]);

function plantTurntableUrl(product) {
  const turntable = plantTurntables.get(normalizeName(product.name));
  return turntable ? new URL(`./images/catalog/turntables/${turntable}.webp`, location.href).href : "";
}

function renderHeightComparison(product) {
  const heightText = String(product.height || product.catalog_price?.spec || "");
  const height = heightText.match(/(\d+(?:[.,]\d+)?)(?:\s*[–—-]\s*(\d+(?:[.,]\d+)?))?\s*(см|м)(?=\s|[+–—-]|$)/u);
  const parsedMeters = height ? Number((height[2] || height[1]).replace(",", ".")) / (height[3] === "см" ? 100 : 1) : 0;
  const meters = Number.isFinite(parsedMeters) ? parsedMeters : 0;
  const minMeters = height ? Number(height[1].replace(",", ".")) / (height[3] === "см" ? 100 : 1) : 0;
  const tallest = Math.max(1.7, meters);
  const tickStep = tallest <= 2 ? 0.5 : Math.ceil(tallest / 5);
  const tickCount = Math.ceil(tallest / tickStep);
  const scaleTop = meters > 0 ? tickCount * tickStep : tallest;
  const isMinimum = height && /^(?:-ээс\s+өндөр|\+)/.test(heightText.slice(height.index + height[0].length));
  const label = meters > 0 ? height[0].trim() + (isMinimum ? "+" : "") : "Өндөр бүртгэгдээгүй";
  const turntableUrl = plantTurntableUrl(product);
  const photo = productImageSource(productPhotos(product)[0]);
  if (!turntableUrl && !photo && !(meters > 0)) return "";
  const scaleNote = meters <= 0 ? "Өндрийн мэдээлэл нэмэгдэхэд хэмжээгээр нь харьцуулна." :
    isMinimum ? "Дүрслэлд доод хэмжээг харуулав." : height[2] ? "Дүрслэлд дээд хэмжээг харуулав." : "";
  return `
    <figure class="care-height-comparison" aria-labelledby="care-height-title">
      <figcaption id="care-height-title">Өндрийн харьцуулалт</figcaption>
      <div class="care-height-scale${meters > 0 ? " has-ruler" : ""}">
        ${meters > 0 ? `<div class="care-height-ruler" aria-hidden="true">
          ${Array.from({ length: tickCount + 1 }, (_, i) => `<div style="--tick-position: ${i / tickCount}">${i * tickStep} м</div>`).join("")}
        </div>` : ""}
        <div class="care-height-column">
          <div class="care-height-figure" style="--height-ratio: ${1.7 / scaleTop}">
            <div class="care-height-farmer" aria-hidden="true"></div>
          </div>
          <span>Хүн · 1.70 м</span>
        </div>
        <div class="care-height-column care-height-specimen">
          <div class="care-height-figure" style="--height-ratio: ${(meters || 1.7) / scaleTop}">
            ${minMeters < meters ? `<div class="care-height-range" aria-hidden="true" style="--range-start: ${minMeters / scaleTop}; --range-size: ${(meters - minMeters) / scaleTop}"></div>` : ""}
            ${turntableUrl ? `<div class="care-height-plant" role="img" aria-label="${escapeHTML(product.name)} — үндэс, мөчиртэй бүтэн дүрслэл" style="--plant-turntable: url('${escapeHTML(turntableUrl)}')"></div>` :
              photo ? `<img src="${escapeHTML(photo)}" alt="" loading="lazy" decoding="async">` :
              '<i class="fa-solid fa-tree" aria-hidden="true"></i>'}
          </div>
          <div class="care-height-specimen-label">
            <span>${escapeHTML(product.name)} · ${escapeHTML(label)}</span>
            ${scaleNote ? `<details class="care-height-info">
              <summary aria-label="Өндрийн дүрслэлийн тайлбар">ⓘ</summary>
              <p>${scaleNote}</p>
            </details>` : ""}
          </div>
        </div>
      </div>
      <label class="care-height-rotation"><input type="checkbox" checked> Дүрсүүдийг эргүүлэх</label>
    </figure>`;
}

function referencePhotos(product) {
  const photos = productPhotos(product);
  if (photos.length === 1 && !photos[0].reference && !photos[0].referenceUrl) {
    photos.push(...productPhotos({ name: product.name }));
  }
  const images = photos.map(photo => ({ url: photo.referenceUrl || photo.url }));
  const first = photos.find(photo => photo.studio || photo.cutout);
  if (first?.studio || first?.cutout) {
    images.push({ url: productImageSource(first), label: "Студийн дүрслэл", cutout: first.cutout });
  }
  return images;
}

function renderProductReferencePhotos(product, selectedId) {
  const variants = product.variants || [];
  const selected = variants.findIndex(variant => variant.id === selectedId);
  const firstIndex = selected >= 2 ? selected - 1 : 0;
  const shown = variants.length > 1 ? variants.slice(firstIndex, firstIndex + 2) : [];
  const used = new Set();
  const floweringGallery = product.name === "Голт бор";
  const photos = (shown.length ? shown : [product, product]).flatMap(variant => {
    const image = referencePhotos(variant).find(item => {
      const url = new URL(item.url, location.href);
      return !used.has(url.href) && (!floweringGallery || url.pathname.startsWith("/product-images/"));
    });
    if (!image) return [];
    used.add(new URL(image.url, location.href).href);
    return [{ ...image, variant, showVariant: shown.length > 0 }];
  });
  if (floweringGallery) {
    const [flower] = productPhotos({ name: product.name });
    photos.push({ url: flower.referenceUrl, label: "Цэцэглэлтийн үе" });
  }
  if (!photos.length) return "";

  return `<section class="care-reference-photo" aria-labelledby="care-reference-title">
    <h3 id="care-reference-title">${escapeHTML(product.name)} · Зургууд</h3>
    <div class="care-reference-grid">
      ${photos.map(({ url, label, cutout, variant, showVariant }) => `<figure${showVariant && variant.id === selectedId ? ' data-selected="true"' : ""}>
        <div class="care-reference-frame${cutout ? " store-catalog-cutout" : ""}${floweringGallery && variant ? " care-reference-frame-full" : ""}">
          <img src="${escapeHTML(url)}" alt="${escapeHTML(label ? `${product.name} · ${label}` : product.name)}" loading="lazy" decoding="async">
        </div>
        ${showVariant || label ? `<figcaption>
          ${showVariant ? `<strong>${escapeHTML(variant.height)}</strong><span>${escapeHTML(variant.packaging)}</span>` : ""}
          ${label ? `<strong>${escapeHTML(label)}</strong>` : ""}
        </figcaption>` : ""}
      </figure>`).join("")}
    </div>
  </section>`;
}

// ==========================================
// АРЧИЛГААНЫ МЭДЭЭЛЭЛ ХАРУУЛАХ
// ==========================================

const plantingStepDetails = [
  "Тарих газраа өглөө, үдээс хойш ажиглаж, тухайн ургамлын гэрлийн хэрэгцээнд тохирох эсэхийг шалгана. Нас бие гүйцсэн үеийн титмийн өргөнийг тооцож, хашаа, барилга, хөрш ургамлаас зай үлдээнэ.",
  "Борооны дараа ус тогтдог эсэхийг ажиглана. Нүхний ханын нягтарсан хөрсийг суллаж, буцааж дүүргэх хөрсний том бөөнүүдийг бутална. Ингэснээр хөрс үндэс орчимд жигд сууна.",
  "Суулгацыг үндэсний бөөнөөс нь түшиж нүхэнд босоо байрлуулна. Ухсан хөрсөө бага багаар буцааж хийж, үндэс орчмыг усаар норгож суулгана.",
  "Шинээр тарьсан суулгацын үндэс орчмын хөрсийг тогтмол шалгаж, хатаж эхэлбэл усыг бага багаар шингээнэ. Хөрсийг хучлагаар бүрхэхдээ ишийг чөлөөтэй үлдээнэ."
];

function renderCare(product) {
  const description = String(product.description || "").trim();
  const steps = Array.isArray(product.steps)
    ? product.steps
    : [];

  const validSteps = steps
    .map((description, index) => ({
      title: stepTitles[index] || `Алхам ${index + 1}`,
      number: index + 1,
      description: String(description || "").trim()
    }))
    .filter(item => item.description);
  const warning = String(product.warning || "").trim();
  if (warning) validSteps.push({ title: "Анхаарах зүйл", number: 5, description: warning });
  const name = normalizeName(product.name);
  const treeNames = ["улиас", "бургас", "монос", "агч", "гацуур"];
  const holeSize = treeNames.includes(name)
    ? "Үндэсний бөөнтэй суулгацын нүхийг бөөнөөс нь 2–3 дахин өргөн ухна. Гүнийг үндэсний хүзүүвчээс бөөнгийн ёроол хүртэл хэмжинэ. Жишээ нь энэ хэмжээ 30 см бол ойролцоогоор 30 см гүн нүх ухна."
    : "";
  const currantDepth = name === "үхрийн нүд"
    ? "Бут хэлбэрийн үхрийн нүдийг өмнө ургаж байсан түвшнээс 5 см орчим гүн суулгана. Нэг ишээр хэлбэржүүлсэн бол хуучин түвшинд нь суулгана."
    : "";

  const hasCare =
    Boolean(product.sunlight) ||
    Boolean(product.watering) ||
    Boolean(product.soil) ||
    validSteps.length > 0;

  return `
    <section class="care-page care-experience">
      <div class="care-container">
        <div class="care-heading">
          <h1>${escapeHTML(product.name)}${product.category ? ` <span class="care-title-category">(${escapeHTML(product.category)})</span>` : ""}</h1>
        </div>

        ${product.databaseId ? renderProductDetails(product) : renderHeightComparison(product)}
        ${renderGrowthStory(product)}

        ${hasCare ? renderCareFacts(product) : ""}

        ${renderPlantingGuide({
          description,
          steps: validSteps,
          notes: stepTitles.map((_, index) => [
            index === 1 ? holeSize : "",
            index === 2 ? currantDepth : "",
            plantingStepDetails[index]
          ].filter(Boolean))
        })}

        ${!hasCare ? `
          <div class="care-warning">
            <i class="fa-solid fa-circle-info"></i>

            <div>
              <h3>Арчилгааны мэдээлэл</h3>
              <p>
                Энэ бүтээгдэхүүний тарих, арчлах
                зөвлөмж хараахан бүртгэгдээгүй байна.
              </p>
            </div>
          </div>
        ` : ""}

        <a
          class="care-back care-bottom-back"
          href="#/products"
        >
          <i class="fa-solid fa-arrow-left"></i>
          Бүтээгдэхүүн рүү буцах
        </a>

      </div>
    </section>
  `;
}

// ==========================================
// CARE ХУУДАСНЫ ҮНДСЭН ФУНКЦ
// ==========================================

// Демо мод:
// #/care?product=1
//
// SQLite мод:
// #/care?db=3

export function CarePage(productId, databaseId = null) {

  if (databaseId !== null && databaseId !== "") {
    return `
      <section class="care-page">
        <div
          class="care-container"
          id="database-care-content"
        >
          ${backLink()}
          <p>Бүтээгдэхүүний мэдээлэл уншиж байна...</p>
        </div>
      </section>
    `;
  }

  const product = careData.find(
    item => item.id === Number(productId)
  );

  if (!product) {
    return notFound(
      "Мод, суулгацаа сонгон зөвлөмжийг үзнэ үү."
    );
  }

  return renderCare(product);
}

// ==========================================
// SQLITE-ООС БҮТЭЭГДЭХҮҮН УНШИХ
// ==========================================

export async function initCarePage(databaseId) {

  if (databaseId === null || databaseId === "") {
    initGrowthStory(document.querySelector(".growth-story"));
    initPlantingGuide(document.querySelector(".care-visual-guide"));
    return;
  }

  const root = document.getElementById(
    "database-care-content"
  );

  if (!root) return;

  const id = Number(databaseId);

  if (!Number.isSafeInteger(id) || id <= 0) {
    root.innerHTML = `
      ${backLink()}
      <h1>Бүтээгдэхүүний дугаар буруу байна.</h1>
    `;
    return;
  }

  try {
    const response = await fetch(
      `${API_URL}/api/products/${id}`
    );

    if (!response.ok) {
      if (response.status === 404) {
        throw new Error("Бүтээгдэхүүн олдсонгүй.");
      }

      throw new Error(
        "Серверээс мэдээлэл уншихад алдаа гарлаа."
      );
    }

    const data = await response.json();

    if (!data.success || !data.product) {
      throw new Error(
        data.message || "Бүтээгдэхүүн олдсонгүй."
      );
    }

    if (!root.isConnected) return;

    const product = normalizeDatabaseCare(
      data.product
    );
    product.variants = (data.variants || []).map(normalizeDatabaseCare);

    const section = root.closest(".care-page");

    if (!section) return;

    // Өмнөх ногоон загварыг хадгалж,
    // тухайн бүтээгдэхүүний арчилгааг харуулна.

    const wrapper = document.createElement("div");

    wrapper.innerHTML = renderCare(product);

    const newSection = wrapper.firstElementChild;

    if (newSection) {
      section.replaceWith(newSection);
      initGrowthStory(newSection.querySelector(".growth-story"));
      initPlantingGuide(newSection.querySelector(".care-visual-guide"));
      revealOnScroll(newSection.querySelectorAll(".care-reference-photo"));
      let selected = product.variants.length > 1 ? null : product;
      const selection = newSection.querySelector("[data-catalog-selection]");
      const updateAdd = () => {
        const add = selection.querySelector("#store-detail-add");
        if (!add || !selected) return;
        const quantity = getCart().find(item => item.id === selected.id)?.quantity || 0;
        add.disabled = selected.price <= 0 || quantity >= selected.stock;
      };
      newSection.querySelector(".store-catalog-variants")?.addEventListener("change", event => {
        selected = product.variants.find(variant => variant.id === Number(event.target.value));
        if (!selected) return;
        selection.innerHTML = renderProductOffer(selected);
        const comparison = newSection.querySelector("[data-height-comparison]");
        const rotate = comparison.querySelector(".care-height-rotation input")?.checked;
        comparison.innerHTML = renderHeightComparison(selected);
        const rotationToggle = comparison.querySelector(".care-height-rotation input");
        if (rotationToggle && rotate !== undefined) rotationToggle.checked = rotate;
        const reference = newSection.querySelector("[data-reference-photo]");
        reference.innerHTML = renderProductReferencePhotos(product, selected.id);
        updateAdd();
      });
      selection.addEventListener("click", event => {
        if (!selected || !event.target.closest("#store-detail-add")) return;
        const fly = prepareCartFlight(newSection.querySelector(".care-reference-photo img"), newSection.querySelector(".care-reference-photo"));
        if (addToCart({ ...selected, image: productPhotos(selected)[0]?.url || "" })) fly?.();
        updateAdd();
      });
      updateAdd();
    }

  } catch (error) {
    console.error(
      "Арчилгааны мэдээллийн алдаа:",
      error
    );

    if (!root.isConnected) return;

    root.innerHTML = `
      ${backLink()}

      <div class="care-heading">
        <h1>Мэдээлэл авах боломжгүй</h1>
        <p>${escapeHTML(error.message)}</p>
      </div>
    `;
  }
}
