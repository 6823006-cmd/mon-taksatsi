import { safeImageURL } from "./api.js";

const referenceImages = new Map([
  ["улиас", { cover: "poplar", photos: ["album/poplar.jpg", "poplar-2.webp"] }],
  ["бургас", { cover: "willow", photos: ["album/willow.jpg", "willow-2.webp"] }],
  ["монос", { cover: "bird-cherry", photos: ["bird-cherry-1.webp", "bird-cherry-2.webp"] }],
  ["агч", { cover: "maple", photos: ["album/maple.jpg", "maple-2.webp"] }],
  ["голт бор", { cover: "lilac", photos: ["references/lilac-flowers.jpg", "references/lilac-garden.jpg"] }],
  ["шар хуайс", { cover: "caragana", photos: ["caragana-1.webp", "caragana-2.webp"] }],
  ["боролзгоно", { cover: "cinquefoil", photos: ["album/cinquefoil.jpg", "cinquefoil-2.webp"] }],
  ["үхрийн нүд", { cover: "blackcurrant", photos: ["album/blackcurrant.jpg", "blackcurrant-2.webp"] }],
  ["улаалзгана", { cover: "redcurrant", photos: ["album/redcurrant.jpg", "redcurrant-2.webp"] }],
  ["чацаргана", { cover: "sea-buckthorn", photos: ["sea-buckthorn-plant.webp", "sea-buckthorn-fruit.webp"] }],
  ["гацуур", { cover: "spruce", photos: ["spruce-tree.webp", "spruce-branch.webp"] }],
  ["шинэс", { cutout: "studio/siberian-larch-studio.png", photos: ["references/larch-young.webp", "siberian-larch.jpg"] }],
  ["хайлаас", { cutout: "studio/elm-cutout.webp", photos: ["references/elm.jpg", "references/elm-detail.webp"] }],
  ["өрөл", { cutout: "studio/crabapple-cutout.webp", photos: ["references/crabapple.jpg", "references/crabapple-detail.webp"] }],
  ["тэхийн шээг", { cutout: "studio/siberian-currant-cutout.webp", photos: ["references/siberian-currant.jpg"] }],
  ["гүйлс", { cutout: "studio/apricot-cutout.webp", photos: ["references/apricot.jpg"] }],
  ["бүйлс", { cutout: "studio/almond-cutout.webp", photos: ["references/almond.jpg", "references/almond-detail.webp"] }],
  ["долоогоно", { cutout: "studio/hawthorn-cutout.webp", photos: ["references/hawthorn.jpg", "references/hawthorn-detail.webp"] }],
  ["нохойн хошуу", { cutout: "studio/rosehip-cutout.webp", photos: ["references/rosehip.jpg", "references/rosehip-detail.webp"] }],
  ["далан хальс", { cutout: "studio/honeysuckle-cutout.webp", photos: ["references/honeysuckle.jpg"] }]
]);

export function productPhotos(product) {
  const uploaded = [...new Set([product.image, ...(product.images || [])].map(safeImageURL).filter(Boolean))];
  const name = String(product.name || "").split(" · ", 1)[0].trim().toLocaleLowerCase("mn-MN");
  const entry = referenceImages.get(name === "улаалзагана" ? "улаалзгана" : name);
  const photos = uploaded.length
    ? uploaded.map(url => ({ url }))
    : (entry?.photos || []).map(filename => ({ url: `./images/catalog/${filename}`, reference: true }));

  // Older carts save the resolved catalog image in the same field as uploads.
  const catalogFolder = new URL("./images/catalog/", location.href).href;
  if (entry?.cover && (!uploaded.length || uploaded[0].startsWith(catalogFolder))) {
    photos[0].referenceUrl = `./images/catalog/${entry.photos[0]}`;
    photos[0].studio = {
      light: `./images/catalog/studio/light/${entry.cover}.webp`,
      dark: `./images/catalog/studio/${entry.cover}.webp`
    };
  }
  if (entry?.cutout && (!uploaded.length ||
      [entry.cutout, ...entry.photos].some(path => uploaded[0] === new URL(path, catalogFolder).href))) {
    photos[0] = {
      url: `./images/catalog/${entry.cutout}`,
      reference: true,
      referenceUrl: `./images/catalog/${entry.photos[0]}`,
      cutout: true
    };
  }
  return photos;
}

export function productImageSource(photo) {
  const theme = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  return photo?.studio?.[theme] || photo?.url || "";
}
