// Winds aloft over one airport, read from the app's GFS wind tiles. Tile format: README of the ga-tiles repository.

import { airport, airportBox } from "./airports.js";

const TILES = "https://ga-tiles.aviationweather.pro/wind/v1/";
const LEVELS_HPA = [900, 850, 800, 750, 700, 600, 500, 400, 300];
const ALTITUDES_FT = [30000, 27000, 24000, 21000, 18000, 15000, 12000, 9000, 6000, 3000];
const STEP_DEG = 0.25;
const TILE_DEG = 45;

// MARK: Math, the same formulas as PilotCore

const RAD = Math.PI / 180;
const hPaAt = ft => 1013.25 * (1 - 0.0019812 * ft / 288.15) ** 5.25588;
const ftAt = hPa => 288.15 / 0.0019812 * (1 - (hPa / 1013.25) ** (1 / 5.25588));

export function wind({ u, v }) {
  const speed = Math.hypot(u, v);
  return { speed, from: speed < 0.05 ? 0 : (Math.atan2(-u, -v) / RAD + 360) % 360 };
}

/// Wind and temperature at a pressure altitude, linear in log pressure between the levels around it.
/// 3,000 ft lies 243 ft under the lowest level and takes that level. `null` where a level lies under the model's ground.
export function readingAt(ft, levels) {
  const p = Math.min(hPaAt(ft), LEVELS_HPA[0]);
  const k = LEVELS_HPA.findIndex((hPa, i) => hPa >= p && p >= LEVELS_HPA[i + 1]);
  const a = levels[k], b = levels[k + 1];
  if (!a || !b) return p === LEVELS_HPA[0] ? a : null;
  const w = Math.log(LEVELS_HPA[k] / p) / Math.log(LEVELS_HPA[k] / LEVELS_HPA[k + 1]);
  const mix = key => a[key] + (b[key] - a[key]) * w;
  return { u: mix("u"), v: mix("v"), t: mix("t") };
}

/// Altitudes where the temperature passes 0 °C, from the ground up.
export function freezingLevels(elevationFt, surface, levels) {
  const air = [{ ft: elevationFt, t: surface?.t }, ...levels.map((level, i) => ({ ft: ftAt(LEVELS_HPA[i]), t: level?.t }))]
    .filter((point, i) => point.t !== undefined && (i === 0 || point.ft > elevationFt));
  return air.slice(1).flatMap((top, i) => {
    const bottom = air[i];
    return (bottom.t > 0) === (top.t > 0) ? [] : [bottom.ft + (top.ft - bottom.ft) * bottom.t / (bottom.t - top.t)];
  });
}

/// The group the retired FB table would have printed: 2130-06 is 210° at 30 kt, −6 °C.
export function fbCode({ speed, from }, t, ft, elevationFt) {
  const two = n => String(n).padStart(2, "0");
  const kt = Math.min(Math.round(speed), 199);
  const tens = Math.round(from / 10) || 36;
  const group = kt < 5 ? "9900" : kt < 100 ? two(tens) + two(kt) : two(tens + 50) + two(kt - 100);
  if (ft <= 3000 || ft < elevationFt + 2500) return group;
  const c = Math.round(t);
  return group + (ft > 24000 ? "" : c < 0 ? "-" : "+") + two(Math.abs(c));
}

/// Ground speed on a true course; `null` when the TAS cannot hold it.
export function groundSpeed(course, tas, { speed, from }) {
  const alpha = (from - course) * RAD;
  const cross = speed * Math.sin(alpha);
  if (Math.abs(cross) > tas) return null;
  const kt = Math.sqrt(tas ** 2 - cross ** 2) - speed * Math.cos(alpha);
  return kt > 0 ? kt : null;
}

// MARK: Tiles

/// Pixels of an 8-bit RGB PNG. Read by hand: private browsing adds noise to pixels read from a canvas.
export async function decodePNG(buffer) {
  const view = new DataView(buffer), bytes = new Uint8Array(buffer), data = [];
  let width = 0, height = 0;
  for (let at = 8; at < bytes.length;) {
    const length = view.getUint32(at), type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (type === "IHDR") { width = view.getUint32(at + 8); height = view.getUint32(at + 12); }
    if (type === "IDAT") data.push(bytes.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const stream = new Blob(data).stream().pipeThrough(new DecompressionStream("deflate"));
  const raw = new Uint8Array(await new Response(stream).arrayBuffer());
  const stride = width * 3, out = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const i = y * stride + x;
      const left = x >= 3 ? out[i - 3] : 0, up = y ? out[i - stride] : 0, corner = x >= 3 && y ? out[i - stride - 3] : 0;
      const p = left + up - corner, pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - corner);
      const paeth = pa <= pb && pa <= pc ? left : pb <= pc ? up : corner;
      out[i] = raw[y * (stride + 1) + 1 + x] + [0, left, up, (left + up) >> 1, paeth][filter];
    }
  }
  return { pixels: out, stride };
}

export const tileOf = (lat, lon) => ({
  row: Math.min(3, Math.floor((lat + 90) / TILE_DEG)),
  column: Math.floor((lon + 180) / TILE_DEG) % 8,
});

/// u and v in knots and T in °C, bilinear between the four nodes around the point; `null` when one of them has no data.
export function sample({ pixels, stride }, lat, lon) {
  const { row, column } = tileOf(lat, lon);
  const header = new DataView(pixels.buffer, 0, 24);
  const x = (lon + 180 - column * TILE_DEG) / STEP_DEG, y = ((row + 1) * TILE_DEG - 90 - lat) / STEP_DEG;
  const i = Math.min(Math.floor(x), 179), j = Math.min(Math.floor(y), 179), fx = x - i, fy = y - j;
  const value = channel => {
    const node = (di, dj) => pixels[(j + dj + 1) * stride + (i + di) * 3 + channel];
    const corners = [node(0, 0), node(1, 0), node(0, 1), node(1, 1)];
    if (corners.includes(0)) return null;
    const byte = (corners[0] * (1 - fx) + corners[1] * fx) * (1 - fy) + (corners[2] * (1 - fx) + corners[3] * fx) * fy;
    const min = header.getFloat32(channel * 8, true), max = header.getFloat32(channel * 8 + 4, true);
    return min + (byte - 1) * (max - min) / 254;
  };
  const [u, v, t] = [0, 1, 2].map(value);
  return u === null || v === null || t === null ? null : { u, v, t };
}

const stamp = iso => iso.slice(0, 13).replace(/\D/g, "");
const tiles = new Map();

async function get(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response;
}

function tile(run, frame, level, { row, column }) {
  const path = `${stamp(run)}/${stamp(frame)}/${level}/3/${row}/${column}.png`;
  if (!tiles.has(path)) {
    const loading = get(TILES + path).then(response => response.arrayBuffer()).then(decodePNG);
    loading.catch(() => tiles.delete(path));
    tiles.set(path, loading);
  }
  return tiles.get(path);
}

export async function column(run, frame, lat, lon) {
  const [surface, ...levels] = await Promise.all(["sfc", ...LEVELS_HPA].map(
    async level => sample(await tile(run, frame, level, tileOf(lat, lon)), lat, lon)
  ));
  return { surface, levels };
}

// MARK: Page

const $ = id => document.getElementById(id);
const state = {
  airport: airport(["KDEN DEN", "Denver International Airport", "Denver", 39.86, -104.674, 5434]),
  manifest: null, frame: null, air: null,
};
const feet = ft => Math.round(ft).toLocaleString("en-US");
const degrees = deg => String(Math.round(deg) % 360 || 360).padStart(3, "0") + "°";
const celsius = t => { const c = Math.round(t); return `${c > 0 ? "+" : c < 0 ? "−" : ""}${Math.abs(c)}`; };
const utc = date => `${String(date.getUTCHours()).padStart(2, "0")}Z`;

function cell(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

function renderTable() {
  const { airport: field, air } = state;
  const course = $("course").valueAsNumber, tas = $("tas").valueAsNumber;
  const withCourse = course >= 0 && course <= 360 && tas > 0;
  $("winds").classList.toggle("with-course", withCourse);

  const rows = ALTITUDES_FT.filter(ft => ft >= field.elevation + 1500).map(ft => ({ ft, at: readingAt(ft, air.levels) }));
  const speeds = rows.map(({ at }) => withCourse && at ? groundSpeed(course, tas, wind(at)) : null);
  const best = Math.max(...speeds);

  const line = (title, at, code, speed) => {
    const tr = document.createElement("tr");
    const head = cell("th", title);
    head.scope = "row";
    tr.append(head);
    if (!at) {
      const none = cell("td", "No data this close to the ground", "none");
      none.colSpan = 4;
      tr.append(none);
      return tr;
    }
    const blowing = wind(at), calm = Math.round(blowing.speed) < 1;
    const direction = cell("td", calm ? "Calm" : degrees(blowing.from));
    if (!calm) {
      const arrow = cell("span", "↓", "arrow");
      arrow.ariaHidden = "true";
      arrow.style.rotate = `${blowing.from}deg`;
      direction.prepend(arrow);
    }
    tr.append(direction, cell("td", calm ? "" : Math.round(blowing.speed)), cell("td", celsius(at.t)), cell("td", code, "code"));
    tr.append(cell("td", !withCourse || speed === undefined ? "" : speed === null ? "—" : Math.round(speed), "gs"));
    if (speed && speed === best) tr.className = "best";
    return tr;
  };

  $("rows").replaceChildren(
    ...rows.map(({ ft, at }, i) => line(
      ft >= 18000 ? `FL${ft / 100}` : `${feet(ft)} ft`, at, at && fbCode(wind(at), at.t, ft, field.elevation), speeds[i]
    )),
    line("Surface", air.surface, "")
  );

  const zero = freezingLevels(field.elevation, air.surface, air.levels).map(ft => `${feet(Math.round(ft / 100) * 100)} ft`);
  const cold = (air.surface ?? air.levels.find(Boolean))?.t <= 0;
  $("freezing").textContent = zero.length ? `0 °C at ${zero.join(" and ")}.`
    : cold ? "Below 0 °C from the surface to FL300." : "Above 0 °C up to FL300.";
}

function renderTimes() {
  const { frames } = state.manifest;
  $("times").replaceChildren(...frames.map(frame => {
    const date = new Date(frame), button = cell("button", utc(date));
    button.type = "button";
    button.setAttribute("aria-pressed", frame === state.frame);
    button.append(cell("small", date.toLocaleString("en-US", { weekday: "short", hour: "numeric" })));
    button.onclick = () => { state.frame = frame; renderTimes(); load(); };
    return button;
  }));
  const pressed = $("times").querySelector("[aria-pressed=true]");
  $("times").scrollLeft = pressed.offsetLeft - $("times").firstChild.offsetLeft;
}

async function load() {
  const { airport: field } = state;
  $("field").textContent = `${field.codes[0]} ${field.name}`;
  $("elevation").textContent = `Elevation ${feet(field.elevation)} ft. Times are UTC, with your local time below.`;
  $("status").textContent = "Loading winds…";
  $("winds").ariaBusy = "true";
  try {
    if (!state.manifest) {
      const { run, frames } = await (await get(TILES + "manifest.json")).json();
      // The run opens with frames already flown through; the last one before now stays, the wind between it and the next is now.
      state.manifest = { run, frames: frames.filter(frame => new Date(frame) > Date.now() - 3 * 3.6e6) };
      const distance = frame => Math.abs(new Date(frame) - Date.now());
      state.frame = state.manifest.frames.reduce((best, frame) => distance(frame) < distance(best) ? frame : best);
      renderTimes();
    }
    const { frame } = state, { run } = state.manifest;
    const air = await column(run, frame, field.lat, field.lon);
    if (field !== state.airport || frame !== state.frame) return;
    state.air = air;
    renderTable();
    const hours = Math.round((Date.now() - new Date(run)) / 3.6e6);
    $("status").textContent = `GFS run ${run.slice(0, 10)} ${utc(new Date(run))}, ${hours} h old. Valid ${frame.slice(0, 10)} ${utc(new Date(frame))}.`
      + (hours > 24 ? " This run is out of date: use another source." : "");
    $("winds").ariaBusy = "false";
  } catch (error) {
    console.error(error);
    $("status").textContent = "The winds did not load. Check the connection and pick the airport again.";
    $("rows").replaceChildren();
    $("freezing").textContent = "";
  }
}

async function start() {
  $("course").oninput = $("tas").oninput = () => state.air && renderTable();
  const pick = field => { state.airport = field; load(); };
  pick(await airportBox(pick, text => { $("status").textContent = text; }) ?? state.airport);
}

if (typeof document !== "undefined") start();
