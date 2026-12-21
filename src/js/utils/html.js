// API болон хэрэглэгчээс ирсэн текстийг HTML загварт аюулгүй оруулна.
const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => entities[character]);
}
