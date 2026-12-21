import { catalogPriceRange } from "./catalog-price.js";

const comparators = {
  name: (a, b) => a.name.localeCompare(b.name, "mn"),
  "price-asc": (a, b) => (catalogPriceRange(a)?.min ?? Infinity) - (catalogPriceRange(b)?.min ?? Infinity),
  "price-desc": (a, b) => (catalogPriceRange(b)?.max ?? -Infinity) - (catalogPriceRange(a)?.max ?? -Infinity)
};

// Нэр, ангилал болон сонголт бүрийн үнийн мужийг шалгана. Эх каталогийн эрэмбийг өөрчлөхгүй.
export function filterCatalog(products, { query, category, minimum, maximum, sort }) {
  const keyword = query.trim().toLocaleLowerCase("mn-MN");
  const min = minimum === "" ? 0 : Number(minimum);
  const max = maximum === "" ? Infinity : Number(maximum);
  const noPriceFilter = minimum === "" && maximum === "";
  const matches = products.filter(product =>
    product.name.toLocaleLowerCase("mn-MN").includes(keyword) &&
    (category === "Бүгд" || product.category === category) &&
    (product.variants || [product]).some(variant => {
      const range = catalogPriceRange(variant);
      return range ? range.max >= min && range.min <= max : noPriceFilter;
    })
  );
  return Object.hasOwn(comparators, sort) ? matches.sort(comparators[sort]) : matches;
}
