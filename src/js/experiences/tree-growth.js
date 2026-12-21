const clamp = value => Math.max(0, Math.min(1, value));
const mix = (a, b, time) => a + (b - a) * time;

function makeTree() {
  const segments = [];
  let seed = 57;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const trunk = [[0, 0, 0], [0.01, 0.24, 0], [-0.02, 0.49, 0.01], [0.015, 0.73, 0], [0, 0.97, 0]];
  trunk.slice(1).forEach((end, index) => {
    segments.push({ start: trunk[index], end, time: 0.09 + index * 0.115, length: 0.2, width: 16 - 3.3 * index });
  });
  function grow(start, angle, length, rise, time, depth) {
    const end = [
      start[0] + Math.cos(angle) * length,
      start[1] + rise,
      start[2] + Math.sin(angle) * length
    ];
    const leaves = depth === 0 ? Array.from({ length: 9 }, () => ({
      x: (random() - 0.5) * 0.22, y: (random() - 0.24) * 0.15,
      z: (random() - 0.5) * 0.22, tone: Math.floor(random() * 4), size: 7 + random() * 13
    })) : null;
    segments.push({ start, end, time, length: 0.18, width: 1.1 + depth * 1.6, leaves });
    if (!depth) return;
    grow(end, angle - 0.35 - random() * 0.45, length * 0.61, rise * 0.62, time + 0.115, depth - 1);
    grow(end, angle + 0.43 + random() * 0.35, length * 0.64, rise * 0.69, time + 0.13, depth - 1);
  }
  for (let i = 0; i < 16; i++) {
    const height = 0.31 + i * 0.036;
    grow([0, height, 0], i * 2.4, 0.15 + random() * 0.09,
      0.07 + random() * 0.09, 0.32 + i * 0.018, 2);
  }
  return segments;
}

export function initTreeGrowth(section) {
  if (!section) return;
  const canvas = section.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const { width, height } = canvas;
  const steps = [...section.querySelectorAll("li")];
  const segments = makeTree();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let frame;
  let previous = -1;
  let previousDark;

  function draw(progress, dark) {
    const foliage = dark ? ["#365a3b", "#50754c", "#769354", "#a3aa63"] : ["#315438", "#527847", "#74964a", "#9daf61"];
    const angle = -0.27 + progress * 0.52;
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    const unit = 390;
    const ground = 451;
    const project = ([x, y, z]) => {
      const depth = x * sin + z * cos;
      const zoom = 1 + depth * 0.24;
      return [width / 2 + (x * cos - z * sin) * unit * zoom, ground - y * unit * zoom + depth * 42, depth];
    };
    ctx.clearRect(0, 0, width, height);
    const shadow = ctx.createRadialGradient(width / 2, ground + 4, 5, width / 2, ground + 4, 165);
    shadow.addColorStop(0, dark ? "#080c096b" : "#4f49374f");
    shadow.addColorStop(1, "#00000000");
    ctx.save();
    ctx.translate(0, (ground + 4) * 0.74);
    ctx.scale(1, 0.26);
    ctx.fillStyle = shadow;
    ctx.fillRect(0, 0, width, height * 2);
    ctx.restore();
    ctx.fillStyle = dark ? "#b29259" : "#896038";
    ctx.beginPath();
    ctx.ellipse(width / 2, ground, 9 * (1 - progress * 0.5), 4, -0.25, 0, 2 * Math.PI);
    ctx.fill();

    const objects = [];
    for (const branch of segments) {
      const grown = clamp((progress - branch.time) / branch.length);
      if (grown === 0) continue;
      const start = project(branch.start);
      const end = project(branch.start.map((value, index) => mix(value, branch.end[index], grown)));
      objects.push({ start, end, depth: end[2], width: branch.width });
      const bloom = clamp((progress - branch.time - 0.115) / 0.18);
      if (!bloom || !branch.leaves) continue;
      for (const leaf of branch.leaves) {
        const point = project([branch.end[0] + leaf.x * bloom, branch.end[1] + leaf.y * bloom, branch.end[2] + leaf.z * bloom]);
        objects.push({ point, depth: point[2], size: leaf.size * bloom, tone: leaf.tone });
      }
    }

    for (const object of objects.sort((a, b) => a.depth - b.depth)) {
      ctx.beginPath();
      if (object.point) {
        const [x, y] = object.point;
        ctx.ellipse(x, y, object.size, object.size * 0.60, object.tone * 0.85, 0, 2 * Math.PI);
        ctx.fillStyle = foliage[object.tone];
        ctx.globalAlpha = 0.9;
        ctx.fill();
      } else {
        ctx.globalAlpha = 1;
        ctx.lineCap = "round";
        ctx.strokeStyle = dark ? "#a98a63" : "#71583c";
        ctx.lineWidth = object.width;
        ctx.moveTo(...object.start.slice(0, 2));
        ctx.lineTo(...object.end.slice(0, 2));
        ctx.stroke();
      }
    }
    const sprout = clamp((progress - 0.11) / 0.1) * clamp((0.36 - progress) / 0.09);
    if (sprout > 0) {
      const [, y] = project([0, 0.24 * clamp((progress - 0.09) / 0.2), 0]);
      ctx.fillStyle = foliage[2];
      ctx.globalAlpha = 1;
      for (const direction of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(width / 2 + direction * 14 * sprout, y - 6 * sprout,
          15 * sprout, 6 * sprout, -direction * 0.48, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function update() {
    frame = undefined;
    const rect = section.getBoundingClientRect();
    if (!reduced.matches && (rect.bottom < 0 || rect.top > innerHeight)) return;
    const distance = Math.max(innerHeight * 0.45, rect.height - innerHeight * 0.68);
    const progress = reduced.matches ? 1 : clamp((innerHeight * 0.33 - rect.top) / distance);
    const dark = document.documentElement.dataset.theme === "dark";
    if (Math.abs(progress - previous) < 0.002 && dark === previousDark) return;
    previous = progress;
    previousDark = dark;
    draw(progress, dark);
    const active = progress < 0.11 ? 0 : progress < 0.34 ? 1 : progress < 0.76 ? 2 : 3;
    steps.forEach((step, index) => {
      if (index === active) step.setAttribute("aria-current", "step");
      else step.removeAttribute("aria-current");
    });
  }

  function schedule() {
    if (frame === undefined) frame = requestAnimationFrame(update);
  }

  const lifetime = new AbortController();
  const { signal } = lifetime;
  const theme = new MutationObserver(schedule);
  theme.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  window.addEventListener("scroll", schedule, { passive: true, signal });
  window.addEventListener("resize", schedule, { signal });
  reduced.addEventListener("change", schedule, { signal });
  window.addEventListener("hashchange", () => {
    lifetime.abort();
    theme.disconnect();
    cancelAnimationFrame(frame);
  }, { once: true, signal });
  draw(0, document.documentElement.dataset.theme === "dark");
  schedule();
}
