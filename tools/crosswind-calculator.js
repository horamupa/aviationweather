// Crosswind and headwind on a runway: from the numbers typed, or on every runway of an airport with its last reported wind.

import { airportBox } from "./airports.js";

// MARK: Math, the same rules as the app's RunwayWind

const RAD = Math.PI / 180;

/// `head` is negative for a tailwind, `cross` is positive from the right. Without a direction the wind is variable: all of it across and all of it behind.
export function components(heading, from, speed) {
  if (from === null) return { head: -speed, cross: speed };
  const angle = (from - heading) * RAD;
  return { head: speed * Math.cos(angle), cross: speed * Math.sin(angle) };
}

/// Tenths of a knot, never in the pilot's favour: crosswind and tailwind round up, headwind rounds down. The number shown is the number checked.
export const crosswindShown = cross => Math.ceil(Math.abs(cross) * 10 - 1e-9) / 10 + 0;
export const headwindShown = head => Math.floor(head * 10 + 1e-9) / 10 + 0;

/// True heading of "17L", "17", or a heading of three digits such as "268". A number and a typed heading are magnetic.
/// `known` says that the airport has this runway. Without an airport everything stays in one north, the pilot's.
export function runway(text, field) {
  const [, digits, side] = text.trim().toUpperCase().match(/^(\d{1,3})([LRC]?)$/) ?? [];
  const value = Number(digits), variation = field?.variation ?? 0;
  if (!digits || digits.length === 3 && side) return null;
  if (digits.length === 3) return value <= 360 ? { heading: value + variation, known: true } : null;
  if (value < 1 || value > 36) return null;
  const ident = digits.padStart(2, "0") + side;
  const end = field?.runways.find(end => end.ident === ident) ?? (side ? undefined : field?.runways.find(end => end.ident.startsWith(ident)));
  return end ? { heading: end.heading, known: true } : { heading: value * 10 + variation, known: !field };
}

/// The runways of an airport, parallel ones together, the most headwind first and then the least crosswind, in whole knots.
export function ranked(runways, from, speed) {
  const groups = new Map();
  for (const { ident, heading } of runways) groups.set(Math.round(heading), [...groups.get(Math.round(heading)) ?? [], ident]);
  return [...groups].map(([heading, idents]) => ({ heading, idents, ...components(heading, from, speed) }))
    .sort((a, b) => Math.round(b.head) - Math.round(a.head) || Math.round(Math.abs(a.cross)) - Math.round(Math.abs(b.cross)));
}

/// Wind of a raw METAR in knots; `from` is `null` for VRB. `null` when the report has no wind.
export function metarWind(raw) {
  const [, from, speed, gust, unit] = raw.match(/\b(VRB|\d{3})(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)\b/) ?? [];
  if (!speed) return null;
  const knots = text => Math.round(text * (unit === "MPS" ? 1.943844 : 1));
  return { from: from === "VRB" ? null : Number(from), speed: knots(speed), gust: gust ? knots(gust) : null };
}

/// The last METAR of a station from the National Weather Service; `undefined` without one.
/// Only the raw text counts: the service's own wind fields drop gusts, and its five-minute records between the METARs have no text.
async function lastMETAR(station) {
  const response = await fetch(`https://api.weather.gov/stations/${station}/observations?limit=30`);
  if (!response.ok) return undefined;
  const reports = (await response.json()).features.map(({ properties }) => ({ raw: properties.rawMessage, time: new Date(properties.timestamp) }));
  return reports.find(({ raw }) => raw && metarWind(raw));
}

// MARK: Page

const $ = id => document.getElementById(id);
const WIND = ["from", "speed", "gust"];
let field;

const number = id => $(id).value === "" ? null : $(id).valueAsNumber;
const knots = value => value.toFixed(1);
const side = cross => crosswindShown(cross) === 0 ? "" : cross > 0 ? "right" : "left";
const headText = head => headwindShown(head) < 0 ? `${knots(-headwindShown(head))} tail` : `${knots(headwindShown(head))} head`;
const crossText = cross => `${knots(crosswindShown(cross))} ${side(cross)}`;

function cell(tag, ...content) {
  const element = document.createElement(tag);
  element.append(...content);
  return element;
}

/// The wind of the form with a true direction at an airport; `null` until there is a speed and every number is in range.
function typedWind() {
  const speed = number("speed"), from = number("from"), gust = number("gust");
  if (speed === null || !WIND.every(id => $(id).validity.valid)) return null;
  const variation = field && $("magnetic").checked ? field.variation : 0;
  return { from: from === null ? null : from + variation, speed, gust: gust > speed ? gust : null };
}

function render() {
  const wind = typedWind(), target = runway($("runway").value, field);
  const ready = wind && target;
  $("result").hidden = !ready;
  $("problem").textContent = ready ? "" : !target ? "Type a runway such as 27 or 17L, or a heading such as 268."
    : "Type the wind: a direction from 0 to 360 and a speed in knots.";
  renderRunways(wind);
  if (!ready) return;

  const mean = components(target.heading, wind.from, wind.speed);
  const gust = wind.gust === null ? null : components(target.heading, wind.from, wind.gust);
  const tail = headwindShown(mean.head) < 0, variable = wind.from === null;
  const gusts = key => gust ? `, gusts ${knots(key === "cross" ? crosswindShown(gust.cross) : Math.abs(headwindShown(gust.head)))}` : "";
  $("cross").textContent = `${knots(crosswindShown(mean.cross))} kt`;
  $("cross-note").textContent = (!wind.speed ? "calm" : variable ? "from either side" : side(mean.cross) ? `from the ${side(mean.cross)}` : "straight down the runway") + gusts("cross");
  $("head-label").textContent = tail ? "Tailwind" : "Headwind";
  $("head").textContent = `${knots(Math.abs(headwindShown(mean.head)))} kt`;
  $("head-note").textContent = (!wind.speed ? "calm" : tail ? "from behind" : "on the nose") + gusts("head");

  const limit = $("limit").validity.valid ? number("limit") : null;
  const over = limit !== null && crosswindShown((gust ?? mean).cross) > limit;
  $("verdict").className = over ? "over" : "";
  $("verdict").textContent = limit === null ? "Add your crosswind limit to check the number against it."
    : !over ? `Within your ${limit} kt crosswind limit${gust ? ", gusts included" : ""}.`
    : crosswindShown(mean.cross) > limit ? `Over your ${limit} kt crosswind limit.` : `Over your ${limit} kt crosswind limit in the gusts.`;
  $("caution").textContent = [
    variable && "No wind direction, so this is the worst case: all of the wind across the runway, or all of it behind you.",
    !target.known && `${field.codes[0]} has no runway ${$("runway").value.trim()}. The heading comes from the number you typed.`,
  ].filter(Boolean).join(" ");

  // The runway is drawn with the landing direction up, so the wind comes from its angle to the runway.
  const angle = ((wind.from ?? 0) - target.heading) * RAD, x = 104 * Math.sin(angle), y = -104 * Math.cos(angle);
  $("wind").style.display = variable || !wind.speed ? "none" : "";
  $("arrow").setAttribute("d", `M${x} ${y}L${x * 0.12} ${y * 0.12}`);
  $("legs").setAttribute("d", `M${x} ${y}H0V0`);
  $("number").textContent = $("runway").value.trim().toUpperCase();
}

function renderRunways(wind) {
  $("field").hidden = !field;
  if (!field) return;
  const rows = wind ? ranked(field.runways, wind.from, wind.speed) : [];
  $("runways").hidden = !rows.length;
  $("runways").classList.toggle("with-gust", Boolean(wind?.gust));
  $("rows").replaceChildren(...rows.map((row, i) => {
    const head = cell("th", ...row.idents.flatMap(ident => {
      const button = cell("button", ident);
      button.type = "button";
      button.setAttribute("aria-pressed", ident === $("runway").value.trim().toUpperCase());
      button.onclick = () => { $("runway").value = ident; render(); };
      return button;
    }));
    head.scope = "row";
    const gust = cell("td", wind.gust === null ? "" : crossText(components(row.heading, wind.from, wind.gust).cross));
    gust.className = "gust";
    const tr = cell("tr", head, cell("td", headText(row.head)), cell("td", wind.from === null ? knots(wind.speed) : crossText(row.cross)), gust);
    if (i === 0 && wind.from !== null && Math.round(row.head) > 0) tr.className = "best";
    return tr;
  }));
}

/// Fills the form with the airport's last report. The wind typed for another place goes first, so it never reads as this airport's.
async function pick(airport) {
  field = airport;
  const code = field.codes[0], { variation } = field;
  WIND.forEach(id => { $(id).value = ""; });
  $("metar").textContent = "";
  $("true").checked = true;
  $("runway").value = field.runways[0]?.ident ?? "";
  $("field-name").textContent = `${code} ${field.name}`;
  $("variation").textContent = `Magnetic variation ${Math.abs(variation).toFixed(0)}° ${variation < 0 ? "W" : "E"}.`;
  $("source").textContent = field.station ? "Loading the latest wind…" : "This airport has no weather station. Type the wind yourself.";
  render();
  if (!field.station) return;

  const report = await lastMETAR(field.station).catch(() => undefined);
  if (field !== airport || WIND.some(id => $(id).value !== "")) return;
  if (!report) { $("source").textContent = `No live wind for ${code} here. Type it from the METAR or the ATIS.`; return; }
  const wind = metarWind(report.raw);
  WIND.forEach(id => { $(id).value = wind[id] ?? ""; });
  const best = ranked(field.runways, wind.from, wind.speed)[0];
  if (best && wind.from !== null && wind.speed) $("runway").value = best.idents[0];
  const minutes = Math.round((Date.now() - report.time) / 60000), [sector] = report.raw.match(/\b\d{3}V\d{3}\b/) ?? [];
  $("source").textContent = `METAR of ${report.time.toISOString().slice(11, 16)}Z, ${minutes} min ago.` + (minutes > 90 ? " That is old: check the ATIS." : "")
    + (sector ? ` The direction swings ${sector.replace("V", "° to ")}°, so try both ends.` : "");
  $("metar").textContent = report.raw;
  render();
}

async function start() {
  try { $("limit").value = localStorage.getItem("crosswindLimit") ?? ""; } catch { /* storage is off */ }
  for (const id of ["runway", "true", "magnetic"]) $(id).oninput = render;
  for (const id of WIND) $(id).oninput = () => {
    if (field) { $("source").textContent = "Wind typed by you."; $("metar").textContent = ""; }
    render();
  };
  $("limit").oninput = () => {
    try { localStorage.setItem("crosswindLimit", $("limit").value); } catch { /* storage is off */ }
    render();
  };
  render();
  const airport = await airportBox(pick, text => { $("problem").textContent = text; });
  if (airport) pick(airport);
}

if (typeof document !== "undefined") start();
