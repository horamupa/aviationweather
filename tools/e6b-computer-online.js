// E6B flight computer: wind triangle, time and distance, fuel, true airspeed, runway wind and unit conversions, all from the numbers typed.

import {
  altimeterHPa, densityAltitudeFt, nearest10, pressureAltitudeFt, pressureRatio, QNH_HPA, SEA_LEVEL_K, TEMPERATURE_C, thousands, upTo10,
} from "./atmosphere.js";

// MARK: Math, the same rules as the app's PilotCore (WindTriangle, CruiseSpeed, FuelReserve) and its E6B screens

const RAD = Math.PI / 180;
/// Speed of sound at the ISA sea level, kt.
const SEA_LEVEL_SOUND_KT = 661.4786;

/// To the next or the previous multiple of 1/`parts`, past floating point noise.
const up = (value, parts = 1) => Math.ceil(value * parts - 1e-9) / parts + 0;
const down = (value, parts = 1) => Math.floor(value * parts + 1e-9) / parts + 0;

/// 1…360: north is 360, not 0.
const compass = degrees => ((Math.round(degrees) - 1) % 360 + 360) % 360 + 1;

/// Heading and ground speed that hold a true course, in whole degrees and knots. `correction` is positive to the right.
/// `variation` is positive west, `null` when not typed. `null` when the wind is too strong to hold the course.
export function windTriangle({ course, tas, from, speed, variation = null }) {
  const angle = (from - course) * RAD;
  const across = speed * Math.sin(angle);
  if (Math.abs(across) > tas) return null;
  const correction = Math.asin(across / tas);
  const groundSpeed = Math.round(tas * Math.cos(correction) - speed * Math.cos(angle));
  if (groundSpeed < 1) return null;
  // The shown course plus the shown correction, so the numbers on the page add up.
  const correctionShown = Math.round(correction / RAD) + 0;
  const trueHeading = compass(Math.round(course) + correctionShown);
  return {
    correction: correctionShown, trueHeading, groundSpeed,
    magneticHeading: variation === null ? null : compass(trueHeading + Math.round(variation)),
  };
}

/// Minutes in "1:30", "130" (the last two digits are minutes), "90" and "1.5" (hours). `null` when empty, NaN when it is no time.
export function parseTime(text) {
  const typed = text.trim();
  if (!typed) return null;
  if (/^(\d+[.,]\d*|[.,]\d+)$/.test(typed)) return Math.round(Number(typed.replace(",", ".")) * 60);
  const [, hours, minutes] = typed.match(/^(\d+):([0-5]\d)$/) ?? typed.match(/^(\d+)([0-5]\d)$/) ?? [];
  if (minutes) return hours * 60 + Number(minutes);
  return /^\d{1,2}$/.test(typed) ? Number(typed) : NaN;
}

/// "0:49", "12:05".
export const timeText = minutes => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;

/// The one of three that is missing: minutes up, whole knots, or tenths of a nautical mile.
export const legTime = (distance, speed) => up(distance * 60 / speed);
export const legSpeed = (distance, minutes) => Math.round(distance * 60 / minutes);
export const legDistance = (speed, minutes) => Math.round(speed * minutes / 6) / 10;

/// Every row up and the tanks down to 0.1, endurance down to the minute. `spare` is negative when short.
export function fuelPlan({ minutes, flow, taxi, reserve, onBoard }) {
  const trip = up(flow * minutes / 60, 10);
  const needed = trip + up(taxi, 10) + up(flow * reserve / 60, 10);
  const tanks = down(onBoard, 10);
  return { trip, needed, spare: down(tanks - needed, 10), endurance: down(tanks / flow * 60) };
}

/// Subsonic compressible flow from calibrated airspeed, with the density and pressure altitude of the same air.
export function trueAirspeed({ altitude, altimeter, temperature, cas }) {
  const pa = pressureAltitudeFt(altitude, altimeterHPa(altimeter));
  const impact = (1 + 0.2 * (cas / SEA_LEVEL_SOUND_KT) ** 2) ** 3.5 - 1;
  const mach = Math.sqrt(5 * ((impact / pressureRatio(pa) + 1) ** (2 / 7) - 1));
  return {
    tas: Math.round(mach * SEA_LEVEL_SOUND_KT * Math.sqrt((temperature + 273.15) / SEA_LEVEL_K)),
    densityAltitude: upTo10(densityAltitudeFt(pa, temperature)),
    pressureAltitude: nearest10(pa),
  };
}

/// Magnetic heading of a runway "27" or "17L", or of three digits "268". `null` when empty, NaN for anything else.
export function runwayHeading(text) {
  const typed = text.trim().toUpperCase();
  if (!typed) return null;
  if (/^\d{3}$/.test(typed)) return Number(typed) <= 360 ? Number(typed) : NaN;
  const [, number] = typed.match(/^(\d{1,2})[LRC]?$/) ?? [];
  return number >= 1 && number <= 36 ? number * 10 : NaN;
}

/// Tenths of a knot, never in the pilot's favour: crosswind and tailwind up, headwind down.
/// `cross` is positive from the right, `head` negative for a tailwind.
export function runwayWind({ heading, from, speed }) {
  const angle = (from - heading) * RAD;
  const cross = speed * Math.sin(angle);
  return { cross: Math.sign(cross) * up(Math.abs(cross), 10) + 0, head: down(speed * Math.cos(angle), 10) };
}

const LITERS_PER_GAL = 3.785411784, KG_PER_LB = 0.45359237;
/// Pounds per US gallon, as in the app: 6.0 in the POH loading forms for 100LL, 6.7 for Jet A.
const fuel = poundsPerGal => ({ gal: [1, "US gallons"], L: [1 / LITERS_PER_GAL, "Liters"], lb: [1 / poundsPerGal, "Pounds"], kg: [1 / KG_PER_LB / poundsPerGal, "Kilograms"] });
/// Unit: its size in the first unit of the group, its name, and where its zero is when that is not zero.
const UNITS = {
  avgas: fuel(6),
  jet: fuel(6.7),
  distance: { nm: [1, "Nautical miles"], sm: [1.609344 / 1.852, "Statute miles"], km: [1 / 1.852, "Kilometers"] },
  height: { ft: [1, "Feet"], m: [1 / 0.3048, "Meters"] },
  speed: { kt: [1, "Knots"], mph: [1.609344 / 1.852, "Miles per hour"], "km/h": [1 / 1.852, "Kilometers per hour"] },
  temperature: { "°C": [1, "Celsius"], "°F": [5 / 9, "Fahrenheit", 32] },
  pressure: { inHg: [1, "Inches of mercury"], hPa: [1 / 33.8639, "Hectopascals"] },
};
const ABSOLUTE_ZERO = { "°C": -273.15, "°F": -459.67 };

/// `value` of "avgas gal" in the other units of its group.
export function convert(value, key) {
  const [group, from] = key.split(" "), units = UNITS[group];
  const [size, , zero = 0] = units[from];
  const base = (value - zero) * size;
  return Object.entries(units).filter(([unit]) => unit !== from)
    .map(([unit, [size, name, zero = 0]]) => ({ unit, name, value: base / size + zero }));
}

/// Two decimals under 10 and for inches of mercury, one under 1,000, whole above; no zeros at the end.
export function amount(value, unit) {
  const size = Math.abs(value);
  const [whole, part] = size.toFixed(unit === "inHg" || size < 10 ? 2 : size < 1000 ? 1 : 0).split(".");
  const decimals = unit === "inHg" ? part : part?.replace(/0+$/, "");
  const text = thousands(Number(whole)) + (decimals ? `.${decimals}` : "");
  return value < 0 && /[1-9]/.test(text) ? `−${text}` : text;
}

// MARK: What may be typed, with the ranges of the app

/// Box: its range, what to say when it is empty and what to say outside the range.
const BOXES = {
  "course": [[0, 360], "Type the true course.", "The true course is 0 to 360°."],
  "tas": [[30, 500], "Type the true airspeed.", "The true airspeed is 30 to 500 kt."],
  "from": [[0, 360], "Type the direction the wind blows from.", "The wind direction is 0 to 360°."],
  "speed": [[0, 250], "Type the wind speed.", "The wind speed is 0 to 250 kt."],
  "variation": [[0, 180], "", "The variation is 0 to 180°. Pick W or E for its side."],
  "distance": [[0.1, 9999], "Type the distance.", "The distance is 0.1 to 9,999 nm."],
  "ground-speed": [[1, 999], "Type the ground speed.", "The ground speed is 1 to 999 kt."],
  "time": [[1, 5999], "Type the time.", "Type the time as 1:30, from 0:01 to 99:59."],
  "fuel-time": [[1, 5999], "Type the flight time.", "Type the time as 1:30, from 0:01 to 99:59."],
  "flow": [[0.1, 9999], "Type the fuel flow.", "The fuel flow is 0.1 to 9,999 gal/h."],
  "taxi": [[0, 99999], "", "The taxi and climb fuel is 0 to 99,999 gal."],
  "on-board": [[0.1, 99999], "Type the fuel on board.", "The fuel on board is 0.1 to 99,999 gal."],
  "altitude": [[-1500, 30000], "Type the altitude.", "The altitude is −1,500 to 30,000 ft."],
  "altimeter": [QNH_HPA, "Type the altimeter setting.", "Type the altimeter as in the METAR: 29.92 inHg or 1013 hPa."],
  "temperature": [TEMPERATURE_C, "Type the outside air temperature at your altitude.", "The temperature is −100 to 60 °C."],
  "cas": [[30, 400], "Type the calibrated airspeed.", "The calibrated airspeed is 30 to 400 kt."],
  "runway": [[0, 360], "Type the runway heading.", "Type a runway such as 27 or 17L, or a heading such as 268."],
  "runway-from": [[0, 360], "Type the direction the wind blows from.", "The wind direction is 0 to 360°."],
  "runway-speed": [[0, 250], "Type the wind speed.", "The wind speed is 0 to 250 kt."],
};

/// The first box to fix as `{ id, text }`, `null` when all are good. A value is `null` for an empty box and NaN for what is no number.
export function problem(values) {
  for (const [id, value] of Object.entries(values)) {
    const [[low, high], empty, outside] = BOXES[id];
    if (value === null) {
      if (empty) return { id, text: empty };
      continue;
    }
    const checked = id === "altimeter" ? altimeterHPa(value) : value;
    if (!(checked >= low && checked <= high)) return { id, text: outside };
  }
  return null;
}

// MARK: Drawing

const RADIUS = 84;
const point = ([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`;

/// An arrow with an open head, as an SVG path.
function arrow([x1, y1], [x2, y2]) {
  const length = Math.hypot(x2 - x1, y2 - y1);
  if (length < 1) return "";
  const head = Math.min(11, length * 0.6), turn = Math.atan2(y2 - y1, x2 - x1);
  const barb = side => [x2 - head * Math.cos(turn + side), y2 - head * Math.sin(turn + side)];
  return `M${point([x1, y1])}L${point([x2, y2])}M${point(barb(0.5))}L${point([x2, y2])}L${point(barb(-0.5))}`;
}

/// The triangle with north up, centred in the circle: the airplane through the air, the wind that carries it, the track over the ground.
export function trianglePaths({ course, tas, from, speed }) {
  const vector = (degrees, length) => [length * Math.sin(degrees * RAD), -length * Math.cos(degrees * RAD)];
  const correction = Math.asin(speed * Math.sin((from - course) * RAD) / tas);
  const air = vector(course + correction / RAD, tas), wind = vector(from + 180, speed);
  const corners = [[0, 0], air, [air[0] + wind[0], air[1] + wind[1]]];
  const middle = axis => (Math.min(...corners.map(corner => corner[axis])) + Math.max(...corners.map(corner => corner[axis]))) / 2;
  const centre = [middle(0), middle(1)];
  const scale = RADIUS / Math.max(...corners.map(([x, y]) => Math.hypot(x - centre[0], y - centre[1])));
  const [start, nose, end] = corners.map(([x, y]) => [(x - centre[0]) * scale, (y - centre[1]) * scale]);
  return { heading: arrow(start, nose), wind: arrow(nose, end), course: arrow(start, end) };
}

// MARK: Page

const $ = id => document.getElementById(id);
const set = (id, text) => { $(id).textContent = text; };
/// "7.4", "1,203.0".
const tenths = value => thousands(Math.trunc(Number(value.toFixed(1)))) + value.toFixed(1).slice(-2);
const degrees = value => `${String(value).padStart(3, "0")}°`;

/// A number, `null` for an empty box, NaN for anything else.
function number(id) {
  const { value, validity, valueAsNumber } = $(id);
  return value === "" && validity.valid ? null : validity.valid ? valueAsNumber : NaN;
}

const READERS = {
  "time": () => parseTime($("time").value),
  "fuel-time": () => parseTime($("fuel-time").value),
  "runway": () => runwayHeading($("runway").value),
};

/// Reads the boxes, marks the first wrong one and returns the values, or `null` when there is something to fix.
function read(mode, ids) {
  const values = Object.fromEntries(ids.map(id => [id, (READERS[id] ?? (() => number(id)))()]));
  const issue = problem(values);
  for (const id of ids) $(id).ariaInvalid = String(issue?.id === id);
  set(`${mode}-problem`, issue?.text ?? "");
  return issue ? null : values;
}

/// A button that carries a shown number to the next mode; it waits while there is no number.
function offer(id, value, text) {
  $(id).disabled = value === undefined;
  $(id).value = value ?? "";
  set(id, text);
}

const RENDER = {
  wind() {
    const typed = read("wind", ["course", "tas", "from", "speed", "variation"]);
    const west = $("side").value === "W" ? 1 : -1;
    const result = typed && windTriangle({ ...typed, variation: typed.variation === null ? null : typed.variation * west });
    if (typed && !result) set("wind-problem", "The wind is too strong to hold this course at this airspeed.");
    const magnetic = result?.magneticHeading ?? null;
    set("heading", result ? degrees(magnetic ?? result.trueHeading) : "—");
    set("heading-note", !result ? "" : magnetic === null ? "true" : `magnetic (${degrees(result.trueHeading)} true)`);
    const turn = result?.correction;
    set("correction", !result ? "—" : turn ? `${Math.abs(turn)}° ${turn > 0 ? "right" : "left"}` : "0°");
    set("gs", result ? `${result.groundSpeed} kt` : "—");
    offer("use-gs", result?.groundSpeed, result ? `Use ${result.groundSpeed} kt for leg time` : "Use for leg time");
    const paths = result ? trianglePaths(typed) : { heading: "", wind: "", course: "" };
    for (const name in paths) $(`line-${name}`).setAttribute("d", paths[name]);
  },

  time() {
    const find = document.querySelector("#find [aria-pressed=true]").value;
    for (const id of ["time", "ground-speed", "distance"]) $(id).parentElement.hidden = id === find;
    const typed = read("time", ["distance", "ground-speed", "time"].filter(id => id !== find));
    let minutes, result = "—";
    if (typed && find === "time") {
      minutes = legTime(typed.distance, typed["ground-speed"]);
      result = timeText(minutes);
    } else if (typed && find === "ground-speed") {
      result = `${thousands(legSpeed(typed.distance, typed.time))} kt`;
    } else if (typed) {
      result = `${tenths(legDistance(typed["ground-speed"], typed.time))} nm`;
    }
    set("found-name", { "time": "Time", "ground-speed": "Ground speed", "distance": "Distance" }[find]);
    set("found", result);
    $("use-time").hidden = find !== "time";
    offer("use-time", minutes && timeText(minutes), minutes ? `Use ${timeText(minutes)} for fuel` : "Use for fuel");
  },

  fuel() {
    const typed = read("fuel", ["fuel-time", "flow", "taxi", "on-board"]);
    const plan = typed && fuelPlan({
      minutes: typed["fuel-time"], flow: typed.flow, taxi: typed.taxi ?? 0, reserve: Number($("reserve").value), onBoard: typed["on-board"],
    });
    const gallons = value => `${tenths(value)} gal`;
    const isShort = plan?.spare < 0;
    set("trip", plan ? gallons(plan.trip) : "—");
    set("needed", plan ? gallons(plan.needed) : "—");
    set("spare", !plan ? "" : isShort ? `Short by ${gallons(-plan.spare)} for this reserve` : `${gallons(plan.spare)} spare`);
    $("spare").className = isShort ? "warning" : "";
    set("endurance", plan ? timeText(plan.endurance) : "—");
  },

  airspeed() {
    const typed = read("airspeed", ["altitude", "altimeter", "temperature", "cas"]);
    const result = typed && trueAirspeed(typed);
    set("tas-found", result ? `${result.tas} kt` : "—");
    set("da", result ? `${thousands(result.densityAltitude)} ft` : "—");
    set("pa", result ? `${thousands(result.pressureAltitude)} ft` : "—");
    offer("use-tas", result?.tas, result ? `Use ${result.tas} kt in the wind triangle` : "Use in the wind triangle");
  },

  crosswind() {
    const typed = read("crosswind", ["runway", "runway-from", "runway-speed"]);
    const result = typed && runwayWind({ heading: typed.runway, from: typed["runway-from"], speed: typed["runway-speed"] });
    const cross = result?.cross, head = result?.head;
    set("cross", result ? `${tenths(Math.abs(cross))} kt` : "—");
    set("cross-note", cross ? `from the ${cross > 0 ? "right" : "left"}` : "");
    set("head-name", head < 0 ? "Tailwind" : "Headwind");
    set("head", result ? `${tenths(Math.abs(head))} kt` : "—");
  },

  convert() {
    const key = $("unit").value, unit = key.split(" ")[1];
    const value = number("value"), least = ABSOLUTE_ZERO[unit] ?? 0;
    const isGood = value !== null && value >= least;
    set("convert-problem", value === null ? "Type a number to convert." : isGood ? ""
      : least ? `Absolute zero is −${-least} ${unit}. Type a number above it.` : "Type a number, 0 or more.");
    $("value").ariaInvalid = String(!isGood);
    const others = convert(isGood ? value : 0, key);
    [...$("converted").children].forEach((box, i) => {
      box.hidden = !others[i];
      if (!others[i]) return;
      box.children[0].textContent = others[i].name;
      box.children[1].textContent = isGood ? `${amount(others[i].value, others[i].unit)} ${others[i].unit}` : "—";
    });
  },
};

const MODES = Object.keys(RENDER);

function show(mode) {
  for (const name of MODES) {
    $(`tab-${name}`).ariaSelected = String(name === mode);
    $(`tab-${name}`).tabIndex = name === mode ? 0 : -1;
    $(`panel-${name}`).hidden = name !== mode;
  }
}

function open(mode) {
  show(mode);
  history.replaceState(null, "", `#${mode}`);
}

/// Writes a shown number into a box of another mode and goes there.
function carry(value, mode, id) {
  $(id).value = value;
  RENDER[mode]();
  open(mode);
  $(id).focus();
}

function pickFind(button) {
  for (const other of $("find").children) other.ariaPressed = String(other === button);
  RENDER.time();
}

function start() {
  for (const mode of MODES) {
    $(`panel-${mode}`).oninput = RENDER[mode];
    $(`tab-${mode}`).onclick = () => open(mode);
    RENDER[mode]();
  }
  $("tabs").onkeydown = event => {
    const at = MODES.findIndex(mode => $(`tab-${mode}`) === document.activeElement);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: MODES.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const mode = MODES.at(to % MODES.length);
    open(mode);
    $(`tab-${mode}`).focus();
  };
  for (const button of $("find").children) button.onclick = () => pickFind(button);
  // "130" turns into "1:30" when the pilot leaves the box, so it is clear how it was read.
  for (const id of ["time", "fuel-time"]) $(id).onchange = () => {
    const minutes = parseTime($(id).value);
    if (minutes) $(id).value = timeText(minutes);
  };
  $("use-tas").onclick = event => carry(event.currentTarget.value, "wind", "tas");
  $("use-gs").onclick = event => {
    pickFind($("find").children[0]);
    carry(event.currentTarget.value, "time", "ground-speed");
  };
  $("use-time").onclick = event => carry(event.currentTarget.value, "fuel", "fuel-time");
  const follow = () => {
    const mode = location.hash.slice(1);
    if (MODES.includes(mode)) show(mode);
  };
  window.onhashchange = follow;
  follow();
}

if (typeof document !== "undefined") start();
