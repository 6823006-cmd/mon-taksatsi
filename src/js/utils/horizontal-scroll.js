export function enableMouseDrag(track, signal) {
  let drag;
  let moved = false;
  track.addEventListener("pointerdown", event => {
    moved = false;
    if (!event.isPrimary || event.pointerType !== "mouse" || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, offset: track.scrollLeft };
  }, { signal });
  track.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId || !(event.buttons & 1)) return;
    const delta = event.clientX - drag.x;
    if (!moved && Math.abs(delta) < 6) return;
    if (!moved) track.setPointerCapture(event.pointerId);
    moved = true;
    track.classList.add("is-dragging");
    track.scrollLeft = drag.offset - delta;
  }, { signal });
  const release = () => { drag = undefined; track.classList.remove("is-dragging"); };
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) track.addEventListener(type, release, { signal });
  track.addEventListener("pointerleave", () => { if (!moved) release(); }, { signal });
  track.addEventListener("dragstart", event => event.preventDefault(), { signal });
  track.addEventListener("click", event => {
    if (!moved || event.detail === 0) return;
    event.preventDefault();
    event.stopPropagation();
    moved = false;
  }, { capture: true, signal });
}
