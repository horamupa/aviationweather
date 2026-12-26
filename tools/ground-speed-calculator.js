// Ground speed calculator: the wind triangle solved for heading, track, true airspeed or wind, from typed numbers or from two airports and the forecast wind.

import { airportField, along, bearing, distance, loadAirports, searchAirports } from "./airport-route.js";
import { thousands } from "./atmosphere.js";
import { manifest, windAloft } from "./forecast-tiles.js";
import { UNIT_KT, airspeedFor, compass, components, holdCourse, parseNumber, parseWind, trackFrom, trianglePaths, turn, windFrom } from "./wind-triangle.js";

// MARK: What may be typed

/// Box: its range in degrees, knots or nautical miles, its name, and what to say when it is empty ("" when it may be).
const BOXES = {
  heading: { range: [0, 360], name: "true heading", empty: "Type the true heading." },
  course: { range: [0, 360], name: "true course", empty: "Type the true course." },
  tas: { range: [30, 500], name: "true airspeed", empty: "Type the true airspeed.", hasUnit: true },
  gs: { range: [1, 999], name: "ground speed", empty: "Type the ground speed.", hasUnit: true },
  from: { range: [0, 360], name: "wind direction", empty: "Type the direction the wind blows from." },
  speed: { range: [0, 250], name: "wind speed", empty: "Type the wind speed.", hasUnit: true },
  variation: { range: [0, 180], name: "variation", empty: "" },
  distance: { range: [0.1, 9999], name: "distance", empty: "", hasUnit: true },
};

/// What is found, from which boxes.
export const FINDS = {
  heading: ["course", "tas", "from", "speed", "variation", "distance"],
  track: ["heading", "tas", "from", "speed", "variation", "distance"],
  airspeed: ["course", "gs", "from", "speed", "variation", "distance"],
  wind: ["heading", "course", "tas", "gs"],
};
const DISTANCES = { "kt": "nm", "mph": "sm", "km/h": "km" };
/// The path over the ground is a course when it is planned and a track when it is flown.
const nameOf = (id, find) => id === "course" && find === "wind" ? "true track" : BOXES[id].name;

/// The first box to fix as { id, text }, `null` when all are good. A value is `null` for an empty box and NaN for what is no number.
export function problem(find, unit, values) {
  for (const id of FINDS[find]) {
    const { range, empty, hasUnit } = BOXES[id], value = values[id], name = nameOf(id, find);
    if (value === null) {
      if (empty) return { id, text: empty.replace("true course", name) };
      continue;
    }
    const [low, high] = hasUnit ? range.map(limit => limit < 1 ? limit : Math.round(limit / UNIT_KT[unit])) : range;
    if (value >= low && value <= high) continue;
    const measure = !hasUnit ? "°" : ` ${id === "distance" ? DISTANCES[unit] : unit}`;
    return { id, text: `The ${name} is ${low} to ${thousands(high)}${measure}.${id === "variation" ? " Pick W or E for its side." : ""}` };
  }
  return null;
}

/// The whole triangle, not rounded: { course, heading, tas, gs, from, speed }. `null` when no such flight exists.
export function solve(find, { heading, course, tas, gs, from, speed }) {
  if (find === "heading") {
    const held = holdCourse({ course, tas, from, speed });
    return held && { course, heading: held.heading, tas, gs: held.groundSpeed, from, speed };
  }
  if (find === "track") {
    const flown = trackFrom({ heading, tas, from, speed });
    return flown && { course: flown.course, heading, tas, gs: flown.groundSpeed, from, speed };
  }
  if (find === "airspeed") {
    const flown = airspeedFor({ course, groundSpeed: gs, from, speed });
    return flown && { course, heading: flown.heading, tas: flown.tas, gs, from, speed };
  }
  return { course, heading, tas, gs, ...windFrom({ heading, tas, track: course, groundSpeed: gs }) };
}

const NO_FLIGHT = {
  heading: "The wind is too strong to hold this course at this airspeed.",
  track: "The wind is as strong as the airspeed, so the airplane does not move over the ground.",
  airspeed: "The tailwind alone is faster than this ground speed. Type a higher ground speed.",
};

// MARK: What is shown

const degrees = value => `${String(value).padStart(3, "0")}°`;
const sided = (value, ending = "") => { const size = Math.abs(Math.round(value)); return size ? `${size}°${ending} ${value > 0 ? "right" : "left"}` : "0°"; };
export const timeText = minutes => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;

/// The numbers of a solved triangle as { name, value, note }, the one asked for first. `variation` is positive west or `null`, `length` is the distance or `null`.
export function results(find, unit, flight, variation = null, length = null) {
  const { course, heading, tas, gs, from, speed } = flight;
  const { head, cross } = components(flight), fast = value => `${thousands(Math.round(value) + 0)} ${unit}`;
  const correction = turn(course, heading), isCalm = Math.round(speed) < 1;
  const direction = (name, degreesTrue) => {
    const shown = compass(degreesTrue);
    return variation === null ? { name, value: degrees(shown), note: "true" }
      : { name, value: degrees(compass(shown + Math.round(variation))), note: `magnetic (${degrees(shown)} true)` };
  };
  const parts = {
    gs: { name: "Ground speed", value: fast(gs) },
    tas: { name: "True airspeed", value: fast(tas) },
    heading: direction("Heading", heading),
    track: direction("Track", course),
    wind: { name: "Wind", value: isCalm ? "Calm" : `${degrees(compass(from))} ${fast(speed)}`, note: isCalm ? "" : "true" },
    correction: { name: "Wind correction", value: sided(correction) },
    drift: { name: "Drift", value: sided(-correction) },
    head: { name: Math.round(head) < 0 ? "Tailwind" : "Headwind", value: fast(Math.abs(head)) },
    cross: { name: "Crosswind", value: fast(Math.abs(cross)), note: Math.round(cross) ? `from the ${cross > 0 ? "right" : "left"}` : "" },
    time: length !== null && { name: "Leg time", value: timeText(Math.max(1, Math.round(length / gs * 60))) },
  };
  return {
    heading: [parts.gs, parts.heading, parts.correction, parts.head, parts.cross, parts.time],
    track: [parts.track, parts.gs, parts.drift, parts.head, parts.cross, parts.time],
    airspeed: [parts.tas, parts.heading, parts.correction, parts.head, parts.cross, parts.time],
    wind: [parts.wind, parts.drift, parts.head, parts.cross],
  }[find].filter(Boolean);
}

// MARK: Leg between two airports

/// "8,000", "8000 ft" and "FL080" in feet. `null` when empty, NaN when it is no altitude.
export function parseAltitude(text) {
  const [, level] = text.trim().match(/^FL\s*(\d{2,3})$/i) ?? [];
  return level ? level * 100 : parseNumber(text.replace(/\s*(ft|feet)\.?\s*$/i, ""));
}

/// True course and place in the middle of the great circle, its length in nm and the mean variation of the two airports, positive west.
export function legBetween(a, b) {
  const middle = along(a, b, 0.5);
  return { middle, course: bearing(middle, b), nm: distance(a, b), variation: -(a.variation + b.variation) / 2 };
}

// MARK: Page

const $ = id => document.getElementById(id);
const HOUR = 3600000;
const TYPED = Object.keys(BOXES);
const pressed = id => document.querySelector(`#${id} [aria-pressed=true]`).value;
const press = (id, value) => { for (const button of $(id).children) button.ariaPressed = String(button.value === value); };
const isWest = () => $("side").value === "W";
/// At most one decimal, so a number carried to another box comes back the same.
const short = value => String(Number(value.toFixed(1)));

/// "10W" in the variation box: the letter is the side.
const variationText = () => $("variation").value.trim().match(/^(.*?)\s*°?\s*([WE])$/i) ?? [];

/// A whole wind typed into one of the wind boxes, in the unit of the page.
function pastedWind(unit) {
  const wind = parseWind($("from").value) ?? parseWind($("speed").value);
  return wind && { from: wind.from, speed: wind.unit ? wind.speed * UNIT_KT[wind.unit] / UNIT_KT[unit] : wind.speed };
}

function read(find, unit) {
  const values = Object.fromEntries(TYPED.map(id => [id, parseNumber($(id).value, BOXES[id].hasUnit && unit)]));
  const [, number] = variationText();
  if (number !== undefined) values.variation = parseNumber(number);
  return FINDS[find].includes("from") ? { ...values, ...pastedWind(unit) } : values;
}

/// Reads the boxes, shows the answer and returns the triangle, `null` when there is none.
function render() {
  const find = pressed("find"), unit = pressed("unit"), values = read(find, unit), issue = problem(find, unit, values);
  const flight = issue ? null : solve(find, values);
  for (const id of TYPED) {
    $(id).closest(".box").hidden = !FINDS[find].includes(id);
    $(id).ariaInvalid = String(issue?.id === id);
    const name = nameOf(id, find), label = { from: "wind from" }[id] ?? name;
    $(`${id}-label`).textContent = label[0].toUpperCase() + label.slice(1) + (id === "from" ? ", ° true" : id === "distance" ? `, ${DISTANCES[unit]}` : BOXES[id].hasUnit ? `, ${unit}` : ", °");
  }
  $("problem").textContent = issue?.text ?? (flight ? "" : NO_FLIGHT[find]);
  const variation = values.variation === null ? null : values.variation * (isWest() ? 1 : -1);
  const shown = flight ? results(find, unit, flight, variation, values.distance) : [];
  $("result").hidden = !flight;
  [...$("numbers").children].forEach((tile, i) => {
    tile.hidden = !shown[i];
    tile.classList.toggle("wide", find === "wind" && !i);
    ["name", "value", "note"].forEach((part, line) => { tile.children[line].textContent = shown[i]?.[part] ?? ""; });
  });
  if (flight) for (const [name, path] of Object.entries(trianglePaths(flight))) $(`line-${name}`).setAttribute("d", path);
  $("name-course").textContent = find === "heading" || find === "airspeed" ? "Course" : "Track";
  return flight;
}

/// Writes a wind or a variation typed in one piece into its own boxes.
function tidy() {
  const find = pressed("find"), wind = FINDS[find].includes("from") && pastedWind(pressed("unit"));
  if (wind) { $("from").value = String(wind.from).padStart(3, "0"); $("speed").value = short(wind.speed); }
  const [, number, side] = variationText();
  if (side) { $("side").value = side.toUpperCase(); $("variation").value = number; }
}

/// Changes what is found and writes the triangle just shown into every box, so the new question starts from the same flight.
function pickFind(find) {
  tidy();
  const flight = render();
  press("find", find);
  if (flight) {
    for (const id of ["heading", "course", "from"]) $(id).value = short((flight[id] + 360) % 360 || 360);
    for (const id of ["tas", "gs", "speed"]) $(id).value = short(flight[id]);
  }
  changed();
}

function pickUnit(unit) {
  tidy();
  const old = pressed("unit");
  for (const id of TYPED.filter(id => BOXES[id].hasUnit)) {
    const value = parseNumber($(id).value, old);
    if (value !== null && !Number.isNaN(value)) $(id).value = short(value * UNIT_KT[old] / UNIT_KT[unit]);
  }
  press("unit", unit);
  changed();
}

// MARK: Address

function save() {
  const find = pressed("find"), query = new URLSearchParams({ find, unit: pressed("unit") });
  for (const id of FINDS[find]) {
    const text = $(id).value.trim();
    if (text) query.set(id, id === "variation" && !variationText()[2] ? text + $("side").value : text);
  }
  history.replaceState(null, "", `?${query}`);
}

/// Browsers refuse too many address changes in a row, so it waits for a pause in the typing.
function changed() {
  render();
  clearTimeout(changed.timer);
  changed.timer = setTimeout(save, 400);
}

function restore() {
  const query = new URLSearchParams(location.search), find = query.get("find"), unit = query.get("unit");
  if (!Object.hasOwn(FINDS, find)) return;
  press("find", find);
  press("unit", Object.hasOwn(UNIT_KT, unit) ? unit : "kt");
  for (const id of FINDS[find]) $(id).value = (query.get(id) ?? "").slice(0, 20);
  tidy();
}

async function copyLink() {
  clearTimeout(changed.timer);
  save();
  const button = $("copy"), link = $("link");
  try {
    await navigator.clipboard.writeText(location.href);
    link.hidden = true;
    button.textContent = "Copied";
    setTimeout(() => { button.textContent = "Copy link"; }, 2000);
  } catch {
    link.value = location.href;
    link.hidden = false;
    link.select();
  }
}

// MARK: Forecast on the page

let forecast;
/// The airports picked in the two boxes: { from, to }.
const ends = {};
const zulu = iso => `${iso.slice(11, 13)}Z`;
const dayOf = iso => new Date(iso).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });

/// The hours of the last run from now on. A picked hour stays picked.
async function loadForecast() {
  if (forecast && Date.now() - forecast.loadedAt < HOUR / 2) return;
  const { run, frames } = await manifest(), off = frame => Math.abs(Date.parse(frame) - Date.now());
  const ahead = frames.filter(frame => Date.parse(frame) > Date.now() - 3 * HOUR), picked = $("leg-time").value;
  if (!ahead.length) throw new Error("the run is over");
  forecast = { run, loadedAt: Date.now() };
  $("leg-time").replaceChildren(...ahead.map(frame => {
    const local = new Date(frame).toLocaleString("en-US", { weekday: "short", hour: "numeric" }).replace(",", "");
    return new Option(`${dayOf(frame)} ${zulu(frame)} (${local} local)`, frame);
  }));
  $("leg-time").value = ahead.includes(picked) ? picked : ahead.reduce((best, frame) => off(frame) < off(best) ? frame : best);
}

function say(text, id) {
  $("leg-note").textContent = text;
  $("leg-note").className = id ? "problem" : "leg-note";
  for (const box of ["leg-from", "leg-to", "leg-altitude"]) $(box).ariaInvalid = String(box === id);
}

/// Course, distance and variation from the airports, the wind from the forecast over the middle of the leg.
async function fill() {
  const asked = fill.asked = {}, isOld = () => asked !== fill.asked;
  say("Loading the forecast…");
  const list = await loadAirports().catch(() => null);
  if (isOld()) return;
  if (!list) return say("The airport list did not load. Check the connection and try again.", "leg-from");
  for (const [end, name] of [["from", "departure"], ["to", "destination"]]) {
    const text = $(`leg-${end}`).value.trim(), found = ends[end] ?? searchAirports(list, text)[0];
    if (!found) return say(text ? `No airport found for “${text}”. Try its code, name or city.` : `Type the ${name} airport.`, `leg-${end}`);
    fill.pick[end](found);
  }
  const ft = parseAltitude($("leg-altitude").value);
  if (!(ft >= 3000 && ft <= 30000)) return say("The altitude is 3,000 to 30,000 ft.", "leg-altitude");
  if (distance(ends.from, ends.to) < 1) return say("Departure and destination are the same airport.", "leg-to");

  const { middle, course, nm, variation } = legBetween(ends.from, ends.to);
  let wind, hour, isLost = false;
  try {
    await loadForecast();
    hour = $("leg-time").value;
    wind = await windAloft(forecast.run, hour, ft, middle);
  } catch (error) {
    console.error(error);
    isLost = true;
  }
  if (isOld()) return;

  // The airspeed of the triangle shown now stays, whatever was being found.
  if (pressed("find") !== "heading") pickFind("heading");
  const perKt = 1 / UNIT_KT[pressed("unit")];
  $("course").value = String(compass(course)).padStart(3, "0");
  $("distance").value = short(Math.round(nm) * perKt);
  $("variation").value = String(Math.abs(Math.round(variation)));
  $("side").value = variation < 0 ? "E" : "W";
  // Without a forecast the old wind must not stand for this leg.
  $("from").value = wind ? String(compass(wind.from)).padStart(3, "0") : "";
  $("speed").value = wind ? short(Math.round(wind.speed) * perKt) : "";
  changed();
  fill.isDone = true;

  const leg = `${ends.from.codes[0]}–${ends.to.codes[0]}`, height = `${thousands(ft)} ft`;
  if (isLost) return say(`The forecast did not load. Course, distance and variation are for ${leg}: type the wind, or try again.`);
  if (!wind) return say(`No forecast wind at ${height} over the middle of ${leg}: it is too close to the ground. Choose a higher altitude.`, "leg-altitude");
  const age = Math.round((Date.now() - Date.parse(forecast.run)) / HOUR), speed = Math.round(wind.speed);
  say(`Forecast wind at ${height} over the middle of ${leg}: ${speed ? `${degrees(compass(wind.from))} at ${speed} kt` : "calm"}, valid ${dayOf(hour)} ${zulu(hour)}, GFS.`
    + (age > 24 ? ` This run is ${age} hours old: use another source.` : ""));
  // On a phone the numbers stand above this form.
  $("result").scrollIntoView({ block: "nearest" });
}

// MARK: Start

function start() {
  restore();
  for (const id of TYPED) {
    $(id).oninput = event => { if (event.inputType === "insertFromPaste") tidy(); changed(); };
    $(id).onchange = () => { tidy(); changed(); };
  }
  $("side").onchange = changed;
  for (const button of $("find").children) button.onclick = () => { if (button.ariaPressed !== "true") pickFind(button.value); };
  for (const button of $("unit").children) button.onclick = () => { if (button.ariaPressed !== "true") pickUnit(button.value); };
  $("copy").onclick = copyLink;

  const wire = (end, next) => airportField($(`leg-${end}`), { onPick: airport => { ends[end] = airport; }, onClear: () => { delete ends[end]; fill.isDone = false; }, next: $(next) });
  fill.pick = { from: wire("from", "leg-to"), to: wire("to", "leg-altitude") };
  $("leg").onsubmit = event => { event.preventDefault(); fill(); };
  // Once a leg is filled in, another altitude or hour shows its wind at once.
  $("leg-altitude").onchange = $("leg-time").onchange = () => { if (fill.isDone) fill(); };
  loadForecast().catch(() => { /* the button tries again */ });
  render();
}

if (typeof document !== "undefined" && document.getElementById("ground-speed")) start();
