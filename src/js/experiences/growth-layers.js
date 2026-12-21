// Моносын нэг гэрэл зургаас авсан иш, навчны контур. Координат нь эх зургийн пикселээр.
const specimen = {
  width: 858,
  height: 1200,
  ground: [323, 1062],
  stem: "M314 1067 C316 952 349 874 357 807 C366 737 375 700 391 643 L408 549 L400 507 L443 502 L428 554 C407 648 387 694 376 807 C374 870 340 974 332 1065 Z",
  leaves: [
    { joint: [379, 704], start: .02, path: "M380 703 Q338 666 306 624 Q262 580 285 561 Q306 551 334 568 Q368 594 384 666 L385 694 Z" },
    { joint: [383, 702], start: .09, path: "M379 701 Q438 660 489 664 Q520 660 534 685 L536 700 Q494 707 452 714 Q412 718 389 706 Z" },
    { joint: [418, 507], start: .35, path: "M418 511 Q390 492 365 464 Q301 410 243 386 L181 350 L136 328 L72 283 L132 298 L206 310 L215 276 L251 276 L273 292 L298 282 L337 309 L371 326 L404 346 L424 367 L454 327 L478 329 L499 311 L517 324 L552 309 L579 315 L601 336 L637 340 L665 351 L698 350 L746 368 L707 381 L692 400 L652 410 L636 431 L604 442 L577 453 L555 471 L505 488 L468 501 Z" }
  ]
};

// Иш хөрсний нэг цэгээс сунаж, навч ишин дээрх өөрийн угнаас шат дараалан дэлгэгдэнэ.
export function mountGrowthLayers(canvas, source, signal) {
  const context = canvas.getContext("2d");
  if (!context) return null;
  const photo = new Image();
  const stem = new Path2D(specimen.stem);
  const leaves = specimen.leaves.map(leaf => ({ ...leaf, mask: new Path2D(leaf.path) }));
  let progress = 0;
  let loaded = false;

  function draw() {
    if (!loaded || signal.aborted || canvas.hidden) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const dw = Math.round(width * pixelRatio);
    const dh = Math.round(height * pixelRatio);
    if (canvas.width !== dw || canvas.height !== dh) {
      canvas.width = dw;
      canvas.height = dh;
    }
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, width, height);
    const scale = Math.min(width * .83 / 690, height * .76 / 800);
    const [baseX, baseY] = specimen.ground;
    context.save();
    context.translate(width / 2, height * .84);
    context.scale(scale, scale);

    // Хөрсний хэсгийг зургийн үндэс харагдахгүй өнцгөөс авч, ургамлын байрлалыг тогтвортой барина.
    context.save();
    context.beginPath();
    context.ellipse(0, 7, 284, 56, 0, 0, Math.PI * 2);
    context.clip();
    context.drawImage(photo, 0, 899, 290, 180, -284, -49, 568, 111);
    context.restore();

    const stemScale = .28 + progress * .72;
    context.save();
    context.scale(1, stemScale);
    context.translate(-baseX, -baseY);
    context.clip(stem);
    context.drawImage(photo, 0, 0, specimen.width, specimen.height);
    context.restore();

    for (const leaf of leaves) {
      const amount = Math.max(0, Math.min(1, (progress - leaf.start) / (.85 - leaf.start)));
      const spread = amount * amount * (3 - 2 * amount);
      if (spread === 0) continue;
      const [x, y] = leaf.joint;
      context.save();
      context.translate(x - baseX, (y - baseY) * stemScale);
      context.scale(spread, spread);
      context.translate(-x, -y);
      context.clip(leaf.mask);
      context.drawImage(photo, 0, 0, specimen.width, specimen.height);
      context.restore();
    }
    context.restore();
  }

  photo.addEventListener("load", () => { loaded = true; canvas.dataset.ready = "true"; draw(); }, { signal });
  photo.src = source;
  const observer = new ResizeObserver(draw);
  observer.observe(canvas);
  signal.addEventListener("abort", () => observer.disconnect(), { once: true });
  return value => {
    progress = value;
    draw();
  };
}
