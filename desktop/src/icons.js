"use strict";
const GlassIcons = {
  minus: "M5 12h14",
  grid: "M4 4h6v6H4ZM14 4h6v6h-6ZM4 14h6v6H4ZM14 14h6v6h-6Z",
  expand: "M14 4h6v6m0-6-8 8M4 14v6h6",
  right: "m9 5 7 7-7 7",
  volume: "m11 5-6 4H2v6h3l6 4Zm4 3a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14",
  timer: "M9 2h6m-3 4v7l4 2M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-2-7 2-2",
  phone:
    "M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Zm4 17h2",
  sort: "M4 5h16M4 12h11M4 19h6m8-3 3 3 3-3",
  star: "m12 3 2.8 5.7 6.3.9-4.5 4.4 1 6.3-5.6-3-5.6 3 1-6.3L3.2 9.6l6.3-.9Z",
  car: "m5 6-2 7v6h3v-3h12v3h3v-6l-2-7ZM3 12h18M6 13v1m12-1v1",
  crown: "m3 6 4 4 5-7 5 7 4-4-2 14H5Z",
  cassette: "M3 5h18v14H3Zm4 3h10v5H7Zm-1 8h12M9 10h.1m6 0h.1",
  settings:
    "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1Z",
  moon: "M20 15.5A9 9 0 0 1 8.5 4 9 9 0 1 0 20 15.5Z",
  bolt: "m13 2-9 12h7l-1 8 10-12h-7Z",
  home: "M3 10.5 12 3l9 7.5V21h-6v-7H9v7H3Z",
  search: "M21 21l-5-5M18 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0",
  library: "M4 4v16M9 4v16M14 4v16M18 4l3 16",
  play: "M8 5v14l11-7Z",
  pause: "M8 5v14M16 5v14",
  next: "M18 5v14M5 5v14l10-7Z",
  previous: "M6 5v14M19 5v14L9 12Z",
  heart:
    "M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z",
  plus: "M12 5v14M5 12h14",
  close: "m6 6 12 12M6 18 18 6",
  down: "m5 9 7 7 7-7",
  chevron: "m9 5 7 7-7 7",
  back: "m15 5-7 7 7 7",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  shuffle: "M3 6h3l12 12h3M3 18h3L18 6h3M17 3l4 3-4 3M17 15l4 3-4 3",
  repeat:
    "m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3",
  queue: "M4 5h16M4 10h12M4 15h8m4-1 6 4-6 4Z",
  speaker: "M11 5 6 9H2v6h4l5 4Zm4 3a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14",
  widget: "M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3Zm11 0h7v7h-7Z",
  music:
    "M9 18V5l12-2v13M9 5v5l12-2M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3Zm12-2a3 3 0 1 1-3-3 3 3 0 0 1 3 3Z",
  refresh: "M20 7V3l-3 2A9 9 0 1 0 3 15m17-8h-5",
  check: "m5 12 4 4L19 6",
  edit: "m15 5 4 4M4 20l5-1L21 7l-4-4L5 15Z",
  remove: "M4 7h16M9 3h6m-8 4 1 14h8l1-14M10 10v7m4-7v7",
  up: "m5 15 7-7 7 7",
  playlist: "M4 5h16M4 10h12M4 15h8m7-1v8m-4-4h8",
};
function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", name === "more" ? "3.5" : "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", GlassIcons[name] || GlassIcons.music);
  svg.append(path);
  return svg;
}
function hydrateIcons(root = document) {
  root.querySelectorAll("[data-icon]").forEach((el) => {
    el.replaceChildren(icon(el.dataset.icon));
  });
}

window.GlassIcon = icon;
