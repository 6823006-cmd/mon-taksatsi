const drawings = {
  sunlight: `<circle class="care-icon-fill" cx="12" cy="12" r="4.7"/><path class="care-icon-rays"
    d="M12 2.5v2.3m0 14.4v2.3M2.5 12h2.3m14.4 0h2.3M5.3 5.3l1.6 1.6m10.2 10.2 1.6 1.6m0-13.4-1.6 1.6M6.9 17.1l-1.6 1.6"/>`,
  watering: `<path class="care-icon-fill care-icon-drop" d="M12 2.5c-1.9 3.3-5.3 7.3-5.3 10.3a5.3 5.3 0 1 0 10.6 0c0-3-3.4-7-5.3-10.3Z"/>
    <path class="care-icon-ripple" d="M4 20c2.1 1.1 4.8 1.6 8 1.6s5.9-.5 8-1.6"/>`,
  soil: `<path d="M3.5 19c4.5-1.5 12.5-1.5 17 0M6 21h12M12 18v-6"/>
    <g class="care-icon-sprout"><path class="care-icon-fill" d="M12 13C7.6 13 5.5 9.8 5.5 6c3.5 0 6.5 2.3 6.5 7Zm0 0c4.4 0 6.5-3 6.5-6.8-3.5 0-6.5 2.1-6.5 6.8Z"/></g>`,
  location: `<path class="care-icon-fill" d="M18.5 9a6.5 6.5 0 0 0-13 0c0 4.3 6.5 10 6.5 10s6.5-5.7 6.5-10Z"/><circle cx="12" cy="9" r="2"/>`,
  dig: `<path d="m7 17 8-8m-1-1 2.3-2.3L19 8.4 16.7 11M4.7 14.2l5.1 5.1-1.9 1.3c-2.7.8-4.4-.9-3.6-3.6Z" class="care-icon-fill"/><path d="M3 22h18"/>`,
  notice: `<path class="care-icon-fill" d="m10.6 4.5-8 13.9A1.6 1.6 0 0 0 4 20.8h16a1.6 1.6 0 0 0 1.4-2.4l-8-13.9a1.6 1.6 0 0 0-2.8 0Z"/><path d="M12 9v4.6m0 3.4v.1"/>`
};

export function careIcon(name) {
  return `<svg class="care-icon" data-icon="${name}" viewBox="0 0 24 24" aria-hidden="true" fill="none"
    stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">${drawings[name]}</svg>`;
}
