const amount = new Intl.NumberFormat("mn-MN");

export function formatCatalogPrice(value) {
  return `${amount.format(value)} ₮`;
}

export function formatPriceRange(offer) {
  return offer.max > offer.min
    ? `${amount.format(offer.min)}–${amount.format(offer.max)} ₮`
    : formatCatalogPrice(offer.min);
}

export function catalogPriceRange(product) {
  if (product.variants?.length) {
    const ranges = product.variants.map(catalogPriceRange).filter(Boolean);
    if (ranges.length) return { min: Math.min(...ranges.map(offer => offer.min)), max: Math.max(...ranges.map(offer => offer.max)) };
  }
  if (product.price > 0) return { min: product.price, max: product.price };
  const offer = product.catalog_price;
  return offer ? { min: offer.min, max: offer.max ?? offer.min } : null;
}

export function catalogVariantLabel(product) {
  if (!product.catalog_offer) return "";
  return [product.height, product.packaging, product.catalog_offer.bundle > 1 ? `${product.catalog_offer.bundle} ш багц` : ""].filter(Boolean).join(" · ");
}
