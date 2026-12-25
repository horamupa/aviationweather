// The map of the tool pages without a page: projection, camera, outlines of the world, gestures and the marker of a pilot report.

import { face } from "./pirep-reports.js";

/// Web Mercator in units of the world's width: x and y go from 0 to 1, north is up.
export const project = (lat, lon) => {
  const sin = Math.sin(Math.max(-85, Math.min(85, lat)) * Math.PI / 180);
  return { x: lon / 360 + 0.5, y: 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI) };
};

export const unproject = ({ x, y }) => ({
  lat: Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI)) * 180 / Math.PI,
  lon: ((x % 1 + 1) % 1) * 360 - 180,
});

/// One nautical mile at a latitude, in the units of `project`.
export const mile = lat => 1 / (21600 * Math.cos(lat * Math.PI / 180));

/// What the map shows: its centre in the units of `project`, its scale in pixels for the whole world and its size in pixels.
export class Camera {
  x = 0.5;
  y = 0.5;
  scale = 1;
  width = 0;
  height = 0;

  /// Pixels on the map, on the copy of the world nearest to the centre.
  screen({ x, y }) {
    const across = ((x - this.x + 1.5) % 1 + 1) % 1 - 0.5;
    return { x: this.width / 2 + across * this.scale, y: this.height / 2 + (y - this.y) * this.scale };
  }

  /// The place under a pixel, the reverse of `screen`.
  place({ x, y }) {
    return { x: this.x + (x - this.width / 2) / this.scale, y: this.y + (y - this.height / 2) / this.scale };
  }

  /// Between the whole world and 50 nm across.
  inRange(scale) {
    return Math.max(this.width, this.height, Math.min(Math.min(this.width, this.height) / (50 * mile(45)), scale));
  }

  moveTo(next) {
    const scale = this.inRange(next.scale), half = this.height / 2 / scale;
    this.x = (next.x % 1 + 1) % 1;
    this.y = Math.max(half, Math.min(1 - half, next.y));
    this.scale = scale;
  }

  /// The next view after a zoom around a pixel, the centre by default.
  zoomed(factor, { x, y } = { x: this.width / 2, y: this.height / 2 }) {
    const scale = this.inRange(this.scale * factor), shift = 1 / this.scale - 1 / scale;
    return { x: this.x + (x - this.width / 2) * shift, y: this.y + (y - this.height / 2) * shift, scale };
  }

  /// The next view after a drag by so many pixels.
  panned(x, y) {
    return { x: this.x - x / this.scale, y: this.y - y / this.scale, scale: this.scale };
  }

  /// The view of a box from its south-west to its north-east corner, across the 180° meridian too.
  fitted(from, to) {
    const width = to.x > from.x ? to.x - from.x : to.x - from.x + 1, height = from.y - to.y;
    return { x: from.x + width / 2, y: to.y + height / 2, scale: 0.96 * Math.min(this.width / width, this.height / height) };
  }

  /// Puts a group drawn in the units of `project` on the map. `west` and `east` are its copies beyond the 180° meridian, only when one is in view.
  hang(group, west, east) {
    group.setAttribute("transform", `translate(${this.width / 2 - this.x * this.scale} ${this.height / 2 - this.y * this.scale}) scale(${this.scale})`);
    west.style.display = this.x * this.scale < this.width / 2 ? "" : "none";
    east.style.display = (1 - this.x) * this.scale < this.width / 2 ? "" : "none";
  }
}

// MARK: Elements

export function svg(tag, attributes, ...children) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  Object.entries(attributes).forEach(attribute => element.setAttribute(...attribute));
  element.append(...children);
  return element;
}

export function html(tag, className, ...children) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.append(...children);
  return element;
}

/// The marker of a pilot report. The page holds the #glyph-… symbols.
export function glyph(report, kind) {
  const { about, tone } = face(report, kind);
  return svg("g", { class: `mark ${tone}` }, svg("circle", { r: tone === "severe" ? 14 : 11 }), svg("use", { href: `#glyph-${about}`, ...tone === "severe" && { transform: "scale(1.25)" } }));
}

/// Coasts and borders as SVG paths in the units of `project`, and the large airports of North America as [code, lat, lon].
/// The file is in hundredths of a degree: an arc is its first point and then the steps, a shape is rings of arcs, `~i` is arc i backwards.
export async function outlines() {
  const response = await fetch("/tools/pireps-map.json");
  if (!response.ok) throw new Error(`${response.status} pireps-map.json`);
  const { arcs, shapes, airports } = await response.json();
  const lines = arcs.map(arc => {
    let x = 0, y = 0;
    return Array.from({ length: arc.length / 2 }, (_, i) => {
      const point = project((y += arc[2 * i + 1]) / 100, (x += arc[2 * i]) / 100);
      return `${point.x.toFixed(7)} ${point.y.toFixed(7)}`;
    });
  });
  const ring = indexes => `M${indexes.flatMap(i => i < 0 ? [...lines[~i]].reverse() : lines[i]).join("L")}Z`;
  return { paths: shapes.map(shape => shape.map(ring).join("")), airports };
}

/// Drag, pinch, double click and Ctrl or ⌘ with the wheel. The plain wheel scrolls the page.
/// `pan` gets the pixels of a drag, `zoom` a factor and the pixel around which, `tap` a pixel.
export function wireMap(map, { pan, zoom, tap }) {
  const fingers = new Map();
  let moved = 0;
  const at = event => { const box = map.getBoundingClientRect(); return { x: event.clientX - box.left, y: event.clientY - box.top }; };
  const middle = () => {
    const all = [...fingers.values()], mean = axis => all.reduce((sum, point) => sum + axis(point), 0) / all.length;
    return { x: mean(point => point.x), y: mean(point => point.y) };
  };
  const spread = () => { const all = [...fingers.values()]; return all.length > 1 ? Math.hypot(all[0].x - all[1].x, all[0].y - all[1].y) : 0; };
  map.onpointerdown = event => {
    if (event.button) return;
    if (!fingers.size) moved = 0;
    fingers.set(event.pointerId, at(event));
    map.setPointerCapture(event.pointerId);
  };
  map.onpointermove = event => {
    if (!fingers.has(event.pointerId)) return;
    const from = middle(), wide = spread();
    fingers.set(event.pointerId, at(event));
    const to = middle();
    moved += Math.hypot(to.x - from.x, to.y - from.y) + Math.abs(spread() - wide);
    // A finger is never quite still: the first pixels of a tap do not move the map.
    if (moved < 6) return;
    pan(to.x - from.x, to.y - from.y);
    if (wide) zoom(spread() / wide, to);
  };
  map.onpointerup = event => {
    if (!fingers.delete(event.pointerId) || fingers.size || moved >= 6) return;
    tap(at(event));
  };
  map.onpointercancel = event => { fingers.delete(event.pointerId); moved = Infinity; };
  map.ondblclick = event => zoom(2, at(event));
  map.addEventListener("wheel", event => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    // A pinch on a trackpad comes as many small steps, a notch of a mouse as one big one.
    zoom(Math.exp(-Math.max(-60, Math.min(60, event.deltaY * (event.deltaMode ? 20 : 1))) / 100), at(event));
  }, { passive: false });
}
