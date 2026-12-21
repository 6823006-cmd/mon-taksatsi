const catalog = file => `./images/catalog/${file}`;
const series = file => catalog(`growth/${file}.webp`);
const specimens = {
  "Голт бор": { 0: series("lilac/lilac-seed"), 5: catalog("references/lilac-garden.jpg"), 6: catalog("references/lilac-flowers.jpg"), 7: series("lilac/capsules") },
  "Шинэс": { 3: catalog("references/larch-young.webp"), 5: catalog("siberian-larch.jpg"), 6: series("larch/female-cone") },
  "Улиас": { 5: catalog("album/poplar.jpg") },
  "Хайлаас": { 3: series("elm/seedling"), 5: catalog("references/elm.jpg") },
  "Бургас": { 5: catalog("album/willow.jpg") },
  "Шар хуайс": { 6: series("caragana/flower"), 7: series("caragana/seed-pods") },
  "Монос": { 2: series("bird-cherry/seedling-26"), 3: series("bird-cherry/seedling-10") },
  "Агч": { 5: catalog("album/maple.jpg"), 7: series("maple/amur-samaras") },
  "Гацуур": { 5: catalog("spruce-tree.webp") },
  "Үхрийн нүд": { 6: series("blackcurrant/flowers"), 7: catalog("album/blackcurrant.jpg") },
  "Улаалзгана": { 7: catalog("album/redcurrant.jpg") },
  "Чацаргана": { 7: catalog("sea-buckthorn-fruit.webp") }
};

const notes = {
  "Голт бор": { 0: "Хуурай үрийн ойрын зураг. Ус шингээх агшны гэрэл зураг хараахан бүрдээгүй." },
  "Монос": { 3: "Моносын нэг бодит зургаар хийсэн иш, навчны давхаргат дүрслэл." },
  "Агч": { 7: "Амурын агчны далавчит үр · төрлийн лавлах." }
};

// Зөвхөн тухайн төрөл, үе шаттай таарсан зураг ашиглана.
export function growthPhotos(product) {
  const name = product.name;
  const stages = Object.hasOwn(specimens, name) ? specimens[name] : {};
  return Array.from({ length: 8 }, (_, index) => {
    const url = stages[index] || "";
    return {
      url,
      layer: name === "Монос" && index === 3,
      fit: index < 4 || (name === "Үхрийн нүд" && index === 6) ? "contain" : "cover",
      note: (Object.hasOwn(notes, name) && notes[name][index]) || ""
    };
  });
}
