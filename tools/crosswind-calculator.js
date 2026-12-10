// Crosswind and headwind on a runway: from the numbers typed, or on every runway of an airport with its last reported wind.

import { airportBox } from "./airports.js";

// MARK: Math, the same rules as the app's RunwayWind

const RAD = Math.PI / 180;

/// `head` is negative for a tailwind, `cross` is positive from the right. Without a direction the wind is variable: all of it across and all of it behind.
/// Over a reported sector such as 250V310 it is the worst case: the least headwind and the widest crosswind between its ends.
export function components(heading, { from, sector }, speed) {
  if (from === null) return { head: -speed, cross: speed };
  const at = direction => {
    const angle = (direction - heading) * RAD;
    return { head: speed * Math.cos(angle), cross: speed * Math.sin(angle) };
  };
  if (!sector) return at(from);
  const worst = [90, 180, 270].map(turn => heading + turn).filter(direction => isInside(direction, sector));
  const all = [from, ...sector, ...worst].map(at);
  return {
    head: Math.min(...all.map(({ head }) => head)),
    cross: all.map(({ cross }) => cross).reduce((widest, cross) => Math.abs(cross) > Math.abs(widest) ? cross : widest),
  };
}

const turned = degrees => (degrees % 360 + 360) % 360;
const isInside = (direction, [start, end]) => turned(direction - start) <= turned(end - start);

/// The crosswind can come from the left and from the right: no direction, or a sector across the runway.
export const fromEitherSide = (heading, { from, sector }) =>
  from === null || Boolean(sector) && [0, 180].some(turn => isInside(heading + turn, sector));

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

/// The other end: 27 for 09, 35R for 17L.
export function oppositeIdent(ident) {
  const number = (Number(ident.slice(0, 2)) + 17) % 36 + 1;
  return String(number).padStart(2, "0") + ({ L: "R", R: "L" }[ident[2]] ?? ident[2] ?? "");
}

/// The runways of an airport, parallel ones together, the most headwind first and then the least crosswind, in whole knots.
/// Without a wind they stay in the order of the base.
export function ranked(runways, wind) {
  const groups = new Map();
  for (const { ident, heading } of runways) groups.set(heading, [...groups.get(heading) ?? [], ident]);
  const rows = [...groups].map(([heading, idents]) => ({ heading, idents, ...wind && components(heading, wind, wind.speed) }));
  return wind ? rows.sort((a, b) => Math.round(b.head) - Math.round(a.head) || Math.round(Math.abs(a.cross)) - Math.round(Math.abs(b.cross))) : rows;
}

/// Wind of a raw METAR in knots; `from` is `null` for VRB, `sector` is [250, 310] for 250V310. `null` when the report has no wind.
export function metarWind(raw) {
  const [, from, speed, gust, unit] = raw.match(/\b(VRB|\d{3})(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)\b/) ?? [];
  if (!speed) return null;
  const knots = text => Math.round(text * (unit === "MPS" ? 1.943844 : 1));
  const sector = raw.match(/\b(\d{3})V(\d{3})\b/);
  return {
    from: from === "VRB" ? null : Number(from), speed: knots(speed), gust: gust ? knots(gust) : null,
    sector: sector && from !== "VRB" ? [Number(sector[1]), Number(sector[2])] : null,
  };
}

/// The last METAR of a station from the National Weather Service; `undefined` without one.
/// Only the raw text counts: the service's own wind fields drop gusts, and its five-minute records between the METARs have no text.
async function lastMETAR(station) {
  const response = await fetch(`https://api.weather.gov/stations/${station}/observations?limit=30`);
  if (!response.ok) return undefined;
  const reports = (await response.json()).features.map(({ properties }) => ({ raw: properties.rawMessage, time: new Date(properties.timestamp) }));
  const report = reports.find(({ raw }) => raw && metarWind(raw));
  return report && { ...report, wind: metarWind(report.raw) };
}

// MARK: Page

const $ = id => document.getElementById(id);
const WIND = ["from", "speed", "gust"];
const MINUTE = 60000;
const OLD_MINUTES = 90;

/// `report` is the last METAR of `field`; `isLive` while the form holds its wind, `sector` while it holds its direction.
let field, report, isLive = false, sector = null, checkedAt = 0;

const knots = value => value.toFixed(1);
const isCalm = cross => crosswindShown(cross) === 0;
const headText = head => headwindShown(head) < 0 ? `${knots(-headwindShown(head))} tail` : `${knots(headwindShown(head))} head`;
const steadyAndGust = (steady, gust) => gust === null ? knots(steady) : `${knots(steady)} G ${knots(gust)}`;
const age = () => Math.round((Date.now() - report.time) / MINUTE);
const isOld = () => isLive && age() > OLD_MINUTES;

function cell(tag, ...content) {
  const element = document.createElement(tag);
  element.append(...content);
  return element;
}

function number(id) {
  const { value, validity, valueAsNumber } = $(id);
  return value === "" || !validity.valid ? null : valueAsNumber;
}

/// Degrees of the direction box, `null` for VRB or an empty box, `undefined` for anything else.
function direction() {
  const text = $("from").value.trim().toUpperCase();
  if (text === "" || text === "VRB") return null;
  return /^\d{1,3}$/.test(text) && Number(text) <= 360 ? Number(text) : undefined;
}

/// The wind of the form, true at an airport; `null` until there is a speed and every box is in range.
function typedWind() {
  const from = direction(), speed = number("speed"), gust = number("gust");
  if (from === undefined || speed === null || !$("gust").validity.valid) return null;
  const variation = field && $("magnetic").checked ? field.variation : 0;
  return { from: from === null ? null : from + variation, speed, gust: gust > speed ? gust : null, sector: sector && sector.map(end => end + variation) };
}

function render() {
  const wind = typedWind(), target = runway($("runway").value, field), limit = number("limit");
  $("runway").ariaInvalid = String(!target);
  $("from").ariaInvalid = String(direction() === undefined);
  for (const id of ["speed", "gust", "limit"]) $(id).ariaInvalid = String(!$(id).validity.valid);
  $("problem").textContent = !target ? "Type a runway such as 27 or 17L, or a heading such as 268."
    : direction() === undefined ? "The wind direction is 0 to 360, or VRB."
    : !wind ? (field?.station && !checkedAt ? "" : "Type the wind speed in knots.")
    : !$("limit").validity.valid ? "The limit is 0 to 60 kt." : "";
  $("north").hidden = !field;
  $("north").disabled = isLive;
  $("magnetic-hint").hidden = Boolean(field);
  renderAirport(wind, limit);
  renderResult(target, target && wind, limit);
}

function renderResult(target, wind, limit) {
  const at = speed => components(target.heading, wind, speed);
  const mean = wind && at(wind.speed), gust = wind && wind.gust !== null ? at(wind.gust) : null;
  const tail = Boolean(wind) && headwindShown(mean.head) < 0;
  $("cross").textContent = wind ? `${steadyAndGust(crosswindShown(mean.cross), gust && crosswindShown(gust.cross))} kt` : "—";
  $("head").textContent = wind ? `${steadyAndGust(Math.abs(headwindShown(mean.head)), gust && Math.abs(headwindShown(gust.head)))} kt` : "—";
  $("head-label").textContent = tail ? "Tailwind" : "Headwind";
  $("cross-note").textContent = !wind ? "" : !wind.speed ? "calm" : fromEitherSide(target.heading, wind) ? "from either side"
    : isCalm(mean.cross) ? "straight down the runway" : mean.cross > 0 ? "from the right" : "from the left";
  $("head-note").textContent = !wind ? "" : !wind.speed ? "calm" : tail ? "from behind" : "on the nose";

  const checked = wind && crosswindShown((gust ?? mean).cross), over = wind && limit !== null && checked > limit;
  $("verdict").className = over || wind && limit !== null && isOld() ? "warning" : "";
  $("verdict").textContent = !wind ? ""
    : limit === null ? "Add your crosswind limit to check the number against it."
    : (over ? `Over your ${limit} kt crosswind limit${gust && crosswindShown(mean.cross) <= limit ? " in the gusts" : ""}`
      : `Within your ${limit} kt crosswind limit${gust ? ", gusts included" : ""}`) + (isOld() ? `, ${over ? "and" : "but"} the METAR is ${age()} min old.` : ".");

  const ident = $("runway").value.trim().toUpperCase();
  const other = target && /^\d{1,2}[LRC]?$/.test(ident) ? oppositeIdent(ident.replace(/^\d(?!\d)/, "0$&")) : null;
  const helps = tail && other && components(target.heading + 180, wind, wind.speed).head > 0 && (!field || field.runways.some(end => end.ident === other));
  $("tailwind").textContent = tail && wind.from !== null ? `Tailwind ${knots(-headwindShown((gust ?? mean).head))} kt${helps ? `: check runway ${other}` : ""}.` : "";
  $("caution").textContent = [
    wind && wind.from === null && wind.speed > 0 && "No wind direction, so this is the worst case: all of the wind across the runway, or all of it behind you.",
    wind?.sector && `The METAR has the wind swinging from ${wind.sector[0]}° to ${wind.sector[1]}°. These numbers are the worst of that range.`,
    wind && number("gust") !== null && number("gust") < wind.speed && "The gust is below the wind speed, so it is left out.",
    target && !target.known && field.runways.length > 0 && `${field.codes[0]} has no runway ${ident}. The heading comes from the number you typed.`,
  ].filter(Boolean).join(" ");

  // The runway is drawn with the landing direction up, so the wind comes from its angle to the runway.
  const angle = ((wind?.from ?? 0) - (target?.heading ?? 0)) * RAD, x = 104 * Math.sin(angle), y = -104 * Math.cos(angle);
  $("wind").style.display = !wind || wind.from === null || !wind.speed ? "none" : "";
  $("arrow").setAttribute("d", `M${x} ${y}L${x * 0.12} ${y * 0.12}`);
  $("legs").setAttribute("d", `M${x} ${y}H0V0`);
  $("number").textContent = target ? ident : "";
}

function renderAirport(wind, limit) {
  $("field").hidden = !field;
  if (!field) return;
  const rows = ranked(field.runways, wind), selected = $("runway").value.trim().toUpperCase();
  const crossAt = (row, speed) => {
    const { cross } = components(row.heading, wind, speed), shown = crosswindShown(cross);
    const side = isCalm(cross) ? "" : fromEitherSide(row.heading, wind) ? " L or R" : cross > 0 ? " right" : " left";
    const td = cell("td", knots(shown) + side);
    if (limit !== null && shown > limit) td.className = "warning";
    return td;
  };
  $("runways").hidden = !rows.length;
  $("runways").classList.toggle("with-gust", Boolean(wind?.gust));
  $("rows").replaceChildren(...rows.map((row, i) => {
    const head = cell("th", ...row.idents.map(ident => {
      const button = cell("button", ident);
      button.type = "button";
      button.setAttribute("aria-pressed", ident === selected);
      button.onclick = () => {
        $("runway").value = ident;
        render();
        $("rows").querySelector("[aria-pressed=true]").focus({ preventScroll: true });
        $("result").scrollIntoView({ block: "nearest" });
      };
      return button;
    }));
    head.scope = "row";
    if (!wind) return cell("tr", head, cell("td", "—"), cell("td", "—"), cell("td"));
    if (i === 0 && wind.from !== null && !wind.sector && Math.round(row.head) > 0) head.append(cell("small", "Best wind"));
    const gust = wind.gust === null ? cell("td") : crossAt(row, wind.gust);
    gust.classList.add("gust");
    return cell("tr", head, cell("td", headText(row.head)), crossAt(row, wind.speed), gust);
  }));
  const allOver = wind && limit !== null && rows.length > 0 && rows.every(({ heading }) => crosswindShown(components(heading, wind, wind.gust ?? wind.speed).cross) > limit);
  $("all-over").textContent = allOver ? `Every runway here is over your ${limit} kt crosswind limit${wind.gust ? " in the gusts" : ""}.`
    : rows.length ? "" : "The runways of this airport are not in our list. Type the runway number above.";

  $("source").className = isOld() ? "warning" : "";
  $("source").textContent = isLive ? `METAR of ${report.time.toISOString().slice(11, 16)}Z, ${age()} min ago.${isOld() ? " That is old: check the ATIS." : ""}`
    : report ? "Wind typed by you."
    : !field.station ? "No METAR for this airport. Type the wind from the ATIS or AWOS."
    : checkedAt ? `No live METAR for ${field.codes[0]} here. Type the wind yourself.` : "Loading the last METAR…";
  $("use-metar").hidden = isLive || !report;
  $("metar").textContent = report?.raw ?? "";
}

function useMETAR() {
  const { wind } = report;
  $("from").value = wind.from === null ? "VRB" : String(wind.from).padStart(3, "0");
  $("speed").value = wind.speed;
  $("gust").value = wind.gust ?? "";
  $("true").checked = true;
  sector = wind.sector;
  isLive = true;
}

/// Reads the last METAR. A wind typed by the pilot stays; the one of an older METAR is replaced.
async function refresh() {
  const airport = field;
  const latest = await lastMETAR(airport.station).catch(() => undefined);
  if (field !== airport) return;
  checkedAt = Date.now();
  const isUntouched = !report && WIND.every(id => $(id).value === "");
  report = latest ?? report;
  if (latest && (isLive || isUntouched)) useMETAR();
  render();
}

/// Opens an airport. The wind typed for another place goes first, so it never reads as this airport's.
async function pick(airport) {
  field = airport;
  report = undefined;
  isLive = false;
  sector = null;
  checkedAt = 0;
  WIND.forEach(id => { $(id).value = ""; });
  $("magnetic").checked = true;
  $("runway").value = field.runways[0]?.ident ?? "";
  $("field-name").textContent = `${field.codes[0]} ${field.name}`;
  $("variation").textContent = `Magnetic variation ${Math.abs(field.variation).toFixed(0)}° ${field.variation < 0 ? "W" : "E"}.`;
  render();
  if (!field.station) return;
  await refresh();
  if (field !== airport || !isLive || !report.wind.speed || report.wind.from === null || !field.runways.length) return;
  $("runway").value = ranked(field.runways, typedWind())[0].idents[0];
  render();
}

/// Back to the plain calculator. The wind goes too: a true one does not fit a runway number.
function leaveAirport() {
  field = report = undefined;
  isLive = false;
  sector = null;
  WIND.forEach(id => { $(id).value = ""; });
  history.replaceState(null, "", location.pathname);
  render();
  $("runway").focus();
}

/// Once a minute and on coming back to the tab: the age of the METAR, and a new one every five minutes.
function tick() {
  if (document.hidden || !field?.station || !checkedAt) return;
  if (Date.now() - checkedAt > 5 * MINUTE) refresh(); else render();
}

async function start() {
  try { $("limit").value = localStorage.getItem("crosswindLimit") ?? ""; } catch { /* storage is off */ }
  for (const id of ["runway", "true", "magnetic"]) $(id).oninput = render;
  $("from").oninput = () => {
    // A direction typed over the METAR's is from the ATIS or the tower until the pilot says otherwise.
    if (isLive || sector) $("magnetic").checked = true;
    isLive = false;
    sector = null;
    render();
  };
  $("speed").oninput = $("gust").oninput = () => { isLive = false; render(); };
  $("limit").oninput = () => {
    try { localStorage.setItem("crosswindLimit", $("limit").value); } catch { /* storage is off */ }
    render();
  };
  $("use-metar").onclick = () => { useMETAR(); render(); };
  $("leave").onclick = leaveAirport;
  document.addEventListener("visibilitychange", tick);
  setInterval(tick, MINUTE);
  render();
  const airport = await airportBox(async airport => {
    await pick(airport);
    $("field").scrollIntoView({ block: "nearest" });
  });
  if (airport) pick(airport);
}

if (typeof document !== "undefined") start();
