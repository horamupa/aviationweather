// Density altitude of a field: from the numbers typed, or from the last METAR of an airport.

import { airportBox } from "./airports.js";
import { lastMETAR, metarAltimeter } from "./metar.js";
import {
  altimeterHPa, densityAltitudeFt, isaDeviationC, isaTemperatureC, nearest10, pressureAltitudeFt, QNH_HPA, TEMPERATURE_C, thousands, upTo10,
} from "./atmosphere.js";

export { altimeterHPa, densityAltitudeFt, isaDeviationC, isaTemperatureC, metarAltimeter, pressureAltitudeFt, QNH_HPA, TEMPERATURE_C, thousands };

// MARK: Math, the same as the app's DensityAltitudeReading; the atmosphere is in atmosphere.js

export const ELEVATION_FT = [-1500, 20000];
/// The trigger of AWOS density altitude advisories (AIM 7-1-10), as in the app.
const CUE_ABOVE_FIELD_FT = 1000;
const M_PER_FT = 0.3048;
/// Units of the boxes and the results: length "ft" or "m", temperature "C" or "F".
export const FT_C = { length: "ft", temperature: "C" };
const SYMBOL = { ft: "ft", m: "m", C: "°C", F: "°F" };

const within = (value, [low, high]) => Number.isFinite(value) && value >= low && value <= high;

export const toFeet = (value, unit) => unit === "m" ? value / M_PER_FT : value;
export const toCelsius = (value, unit) => unit === "F" ? (value - 32) * 5 / 9 : value;
const fromFeet = (feet, unit) => unit === "m" ? feet * M_PER_FT : feet;
const fromCelsius = (celsius, unit) => unit === "F" ? celsius * 9 / 5 + 32 : celsius;

/// The limits of the boxes in the unit typed, rounded inwards: −457 to 6,096 m, −148 to 140 °F.
export const elevationLimits = unit => [Math.ceil(fromFeet(ELEVATION_FT[0], unit)), Math.floor(fromFeet(ELEVATION_FT[1], unit))];
export const temperatureLimits = unit => [Math.ceil(fromCelsius(TEMPERATURE_C[0], unit)), Math.floor(fromCelsius(TEMPERATURE_C[1], unit))];
const limitText = ([low, high], unit) => `${thousands(low)} to ${thousands(high)} ${SYMBOL[unit]}`;

/// The first input to fix, `null` when all are good. Values are in `units`; `null` stands for an empty box; only the dew point may stay empty.
export function problem({ elevation, altimeter, temperature, dewPoint }, units = FT_C) {
  if (elevation === null || altimeter === null || temperature === null) return { id: [elevation, altimeter, temperature].indexOf(null), text: "Type the field elevation, altimeter and temperature." };
  if (!within(elevation, elevationLimits(units.length))) return { id: 0, text: `The field elevation is ${limitText(elevationLimits(units.length), units.length)}.` };
  if (!within(altimeterHPa(altimeter), QNH_HPA)) return { id: 1, text: "Type the altimeter as in the METAR: 29.92 inHg or 1013 hPa." };
  const temperatures = temperatureLimits(units.temperature);
  if (!within(temperature, temperatures)) return { id: 2, text: `The temperature is ${limitText(temperatures, units.temperature)}.` };
  if (dewPoint !== null && !within(dewPoint, temperatures)) return { id: 3, text: `The dew point is ${limitText(temperatures, units.temperature)}.` };
  if (dewPoint !== null && dewPoint > temperature) return { id: 3, text: "The dew point cannot be above the temperature." };
  return null;
}

/// Feet and °C, unrounded; `null` while `problem` has something.
export function reading(input, units = FT_C) {
  if (problem(input, units)) return null;
  const elevation = toFeet(input.elevation, units.length);
  const temperature = toCelsius(input.temperature, units.temperature);
  const dewPoint = input.dewPoint === null ? null : toCelsius(input.dewPoint, units.temperature);
  const pa = pressureAltitudeFt(elevation, altimeterHPa(input.altimeter));
  const da = densityAltitudeFt(pa, temperature, dewPoint);
  return {
    elevation,
    pressureAltitude: pa,
    densityAltitude: da,
    isaDeviation: isaDeviationC(temperature, pa),
    isaTemperature: isaTemperatureC(pa),
    aboveField: da - elevation > CUE_ABOVE_FIELD_FT ? da - elevation : null,
    humid: dewPoint !== null,
  };
}

/// A height as shown: whole metres, or feet rounded by `round` (pressure altitude to the nearest 10 ft, density altitude up to the next 10 ft).
const shown = (feet, unit, round = nearest10) => unit === "m" ? Math.round(feet * M_PER_FT) + 0 : round(feet);
export const height = (feet, unit, round = nearest10) => `${thousands(shown(feet, unit, round))} ${unit}`;
/// "+25 °C", "+45 °F", "−3 °C", as POH tables are entered.
export function signedDegrees(celsius, unit) {
  const degrees = Math.round(unit === "F" ? celsius * 9 / 5 : celsius) + 0;
  return `${degrees > 0 ? "+" : ""}${thousands(degrees)} ${SYMBOL[unit]}`;
}
export const degrees = (celsius, unit) => `${thousands(Math.round(fromCelsius(celsius, unit)) + 0)} ${SYMBOL[unit]}`;
const signed = (value, unit) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${thousands(Math.abs(value))} ${unit}`;

// MARK: Scale

/// A label at `left`% kept inside the strip: its own `left`% sits on the point, for a long label.
const label = left => `left:${left}%;transform:translateX(-${left}%)`;
/// A short label centred on its point, sliding to the edge of the strip in the last 10%.
const centred = left => label(+(left < 10 ? left * 5 : left > 90 ? 50 + (left - 90) * 5 : 50).toFixed(2)).replace(/^left:[^;]*/, `left:${left}%`);
/// Two marker labels closer than this, in percent of the strip, go on separate rows.
const MARK_ROOM = 24;

/// The ELEV, PA and DA strip under the numbers, with the pressure and the temperature gap between them. HTML, the same on the server and in the browser.
export function scale(result, unit) {
  const { elevation, pressureAltitude, densityAltitude, humid } = result;
  const metres = unit === "m";
  const step = metres ? 500 : 1000;
  const shownElevation = metres ? Math.round(elevation * M_PER_FT) + 0 : Math.round(elevation) + 0;
  const shownPA = shown(pressureAltitude, unit), shownDA = shown(densityAltitude, unit, upTo10);
  const gaps = [
    ["pressure", "pressure", metres ? shownPA - shownElevation : nearest10(pressureAltitude - elevation), elevation, pressureAltitude],
    ["temperature", humid ? "temperature and humidity" : "temperature", shownDA - shownPA, pressureAltitude, densityAltitude],
  ];
  const values = [elevation, pressureAltitude, densityAltitude].map(feet => fromFeet(feet, unit));
  let low = Math.floor(Math.min(...values) / step) * step, high = Math.ceil(Math.max(...values) / step) * step;
  if (Math.min(...values) - low < step / 5) low -= step;
  if (high - Math.max(...values) < step / 5) high += step;
  const at = feet => +((fromFeet(feet, unit) - low) / (high - low) * 100).toFixed(2);

  const rows = gaps.filter(([, , gap]) => gap !== 0).map(([kind, name, gap, from, to]) => {
    const left = Math.min(at(from), at(to)), width = +Math.abs(at(to) - at(from)).toFixed(2);
    return `<div class="scale-row is-${kind}"><span class="gap-label" style="${label(+(left + width / 2).toFixed(2))}">${name} ${signed(gap, unit)}</span><span class="gap" style="left:${left}%;width:${width}%"></span></div>`;
  }).join("");

  const count = (high - low) / step, every = Math.ceil((count + 1) / 7);
  const ticks = Array.from({ length: count + 1 }, (_, i) => {
    const left = +(i / count * 100).toFixed(2);
    return `<span class="tick" style="left:${left}%"></span>${i % every ? "" : `<span class="tick-label" style="${centred(left)}">${thousands(low + i * step)}</span>`}`;
  }).join("");

  const marks = [["ELEV", "elev", elevation, shownElevation], ["PA", "pa", pressureAltitude, shownPA], ["DA", "da", densityAltitude, shownDA]]
    .map(([name, kind, feet, value]) => ({ name, kind, left: at(feet), value }));
  const lastInRow = [];
  for (const mark of [...marks].sort((a, b) => a.left - b.left)) {
    mark.row = lastInRow.findIndex(left => mark.left - left >= MARK_ROOM);
    if (mark.row < 0) mark.row = lastInRow.length;
    lastInRow[mark.row] = mark.left;
  }
  const lines = marks.map(({ kind, left }) => `<span class="mark-line is-${kind}" style="left:${left}%"></span>`).join("");
  const labels = marks.map(({ name, kind, left, value, row }) => `<span class="mark is-${kind}" style="${centred(left)};top:${row * 50}px"><b>${name}</b>${thousands(value)} ${unit}</span>`).join("");

  const summary = `Field elevation ${thousands(shownElevation)} ${unit}, pressure altitude ${thousands(shownPA)} ${unit}, density altitude ${thousands(shownDA)} ${unit}`;
  return `<div class="scale" role="img" aria-label="${summary}">${rows}<div class="scale-axis">${ticks}${lines}</div><div class="scale-marks" style="height:${lastInRow.length * 50}px">${labels}</div></div>`;
}

// MARK: Shared link

const LINK_KEYS = ["elevation", "altimeter", "temperature", "dew"];

/// The numbers and units of a shared link, `?elevation=1650m&altimeter=30.01&temperature=86F&dew=45F`; `null` without numbers. No suffix means ft and °C; "4,99" reads as 4.99.
export function linkNumbers(search) {
  const params = new URLSearchParams(search);
  if (!LINK_KEYS.some(key => params.has(key))) return null;
  const units = { ...FT_C }, values = {};
  for (const key of LINK_KEYS) {
    const raw = (params.get(key) ?? "").trim().replace(",", ".").replace("−", "-");
    const [, value, suffix = ""] = raw.match(/^(-?\d*\.?\d+)\s*(m|ft|f|c)?$/i) ?? [];
    if (value === undefined) continue;
    values[key] = String(Number(value));
    if (key === "elevation" && suffix.toLowerCase() === "m") units.length = "m";
    if ((key === "temperature" || key === "dew") && suffix.toLowerCase() === "f") units.temperature = "F";
  }
  return { values, units };
}

/// The query of a shared link from the boxes as typed; the airport goes first while one is picked.
export function linkQuery(airport, boxes, units) {
  const params = new URLSearchParams();
  if (airport) params.set("airport", airport);
  const suffix = { elevation: units.length === "m" ? "m" : "", altimeter: "", temperature: units.temperature === "F" ? "F" : "", dew: units.temperature === "F" ? "F" : "" };
  for (const key of LINK_KEYS) if (boxes[key] !== "") params.set(key, boxes[key] + suffix[key]);
  const query = params.toString();
  return query ? `?${query}` : "";
}

// MARK: Page

const $ = id => document.getElementById(id);
const INPUTS = ["elevation", "altimeter", "temperature", "dew"];
const MINUTE = 60000;
/// The same limit as in the app: an hourly report is late by then.
const OLD_MINUTES = 75;
/// As in the app: past this a neighbour's temperature errs by the terrain.
const STATION_LIMIT_FT = 1000;
const UNITS_KEY = "density-altitude-units";

let field, loading = false;
const units = { ...FT_C };

/// A number, `null` for an empty box, NaN for anything else.
function number(id) {
  const { value, validity, valueAsNumber } = $(id);
  return value === "" && validity.valid ? null : validity.valid ? valueAsNumber : NaN;
}

/// One decimal at most, the way a pilot would type it: 1524, 84.2.
const tidy = value => String(Math.round(value * 10) / 10 + 0);

function render() {
  const input = { elevation: number("elevation"), altimeter: number("altimeter"), temperature: number("temperature"), dewPoint: number("dew") };
  const issue = problem(input, units), result = reading(input, units);
  INPUTS.forEach((id, i) => { $(id).ariaInvalid = String(issue?.id === i && $(id).value !== ""); });
  $("problem").textContent = issue && !loading ? issue.text : "";
  $("pa").textContent = result ? height(result.pressureAltitude, units.length) : "—";
  $("da").textContent = result ? height(result.densityAltitude, units.length, upTo10) : "—";
  $("isa").textContent = result ? signedDegrees(result.isaDeviation, units.temperature) : "—";
  $("da-note").textContent = result?.aboveField ? `${height(result.aboveField, units.length, upTo10)} above the field` : "";
  $("isa-note").textContent = result ? `standard ${degrees(result.isaTemperature, units.temperature)}` : "";
  $("scale-box").hidden = !result;
  if (result) $("scale-box").innerHTML = scale(result, units.length);
}

function writeLink() {
  const boxes = Object.fromEntries(INPUTS.map(id => [id, $(id).value]));
  history.replaceState(null, "", location.pathname + linkQuery(field?.codes[0], boxes, units));
}

/// Switches the length ("ft"/"m") or temperature ("C"/"F") unit; `convert` turns the numbers already typed into it.
function setUnit(kind, unit, convert) {
  const old = units[kind];
  const ids = kind === "length" ? ["elevation"] : ["temperature", "dew"];
  const typed = ids.map(number);
  units[kind] = unit;
  const [min, max] = kind === "length" ? elevationLimits(unit) : temperatureLimits(unit);
  ids.forEach((id, i) => {
    Object.assign($(id), { min, max });
    if (!convert || old === unit || !Number.isFinite(typed[i])) return;
    $(id).value = tidy(kind === "length" ? fromFeet(toFeet(typed[i], old), unit) : fromCelsius(toCelsius(typed[i], old), unit));
  });
  for (const button of $(`${kind}-unit`).querySelectorAll("button")) button.ariaPressed = String(button.value === unit);
  $("dew-unit").textContent = SYMBOL[units.temperature];
}

function say(text, isWarning = false) {
  $("source").textContent = text;
  $("source").className = isWarning ? "warning" : "";
}

/// The airport header, without touching the boxes.
function showField(airport) {
  field = airport;
  $("field").hidden = false;
  $("field-name").textContent = `${airport.codes[0]} ${airport.name}`;
  $("metar").textContent = "";
}

/// Fills the boxes from the airport and its last METAR. A neighbour's temperature is left out when it is far above or below the field.
async function pick(airport) {
  showField(airport);
  loading = true;
  $("elevation").value = airport.elevation === null ? "" : tidy(fromFeet(airport.elevation, units.length));
  for (const id of ["altimeter", "temperature", "dew"]) $(id).value = "";
  say(airport.station ? "Loading the last METAR…" : "");
  render();
  const report = airport.station ? await lastMETAR(airport.station).catch(() => undefined) : undefined;
  if (field !== airport) return;
  loading = false;
  if (!report) {
    say("No METAR here. Type the temperature and altimeter.");
    render();
    writeLink();
    $("altimeter").focus();
    return;
  }
  const age = Math.round((Date.now() - report.obsTime * 1000) / MINUTE);
  const time = new Date(report.obsTime * 1000).toISOString().slice(11, 16);
  const own = airport.codes.includes(report.icaoId);
  const heightFt = Number.isFinite(report.elev) && airport.elevation !== null ? Math.round(report.elev / 0.3048 - airport.elevation) : null;
  const borrowsTemperature = own || heightFt !== null && Math.abs(heightFt) <= STATION_LIMIT_FT;
  $("altimeter").value = metarAltimeter(report.rawOb, report.altim);
  if (borrowsTemperature) {
    $("temperature").value = tidy(fromCelsius(report.temp, units.temperature));
    $("dew").value = Number.isFinite(report.dewp) ? tidy(fromCelsius(report.dewp, units.temperature)) : "";
  }
  $("metar").textContent = report.rawOb;
  const old = age > OLD_MINUTES ? " That is old: check the ATIS." : "";
  say(`${own ? "METAR" : `METAR of ${report.icaoId}`} at ${time}Z, ${age} min ago.${old}${borrowsTemperature ? ""
    : ` ${report.icaoId} is ${heightFt === null ? "at an unknown height" : `${thousands(Math.abs(Math.round(heightFt / 10) * 10))} ft ${heightFt > 0 ? "higher" : "lower"}`}, so its temperature is left out. Type the temperature at the field.`}`, Boolean(old));
  render();
  writeLink();
  if (!borrowsTemperature) $("temperature").focus();
}

/// Back to the plain calculator; the numbers stay for the pilot to change.
function leaveAirport() {
  field = undefined;
  loading = false;
  $("field").hidden = true;
  writeLink();
  render();
  $("elevation").focus();
}

async function start() {
  for (const id of INPUTS) $(id).oninput = () => { render(); writeLink(); };
  for (const kind of ["length", "temperature"]) {
    for (const button of $(`${kind}-unit`).querySelectorAll("button")) button.onclick = () => {
      setUnit(kind, button.value, true);
      localStorage.setItem(UNITS_KEY, JSON.stringify(units));
      render();
      writeLink();
    };
  }
  $("leave").onclick = leaveAirport;
  const shared = linkNumbers(location.search);
  if (shared) {
    setUnit("length", shared.units.length, false);
    setUnit("temperature", shared.units.temperature, false);
    for (const id of INPUTS) $(id).value = shared.values[id] ?? "";
  } else {
    const saved = (() => { try { return JSON.parse(localStorage.getItem(UNITS_KEY)) ?? {}; } catch { return {}; } })();
    if (saved.length === "m") setUnit("length", "m", true);
    if (saved.temperature === "F") setUnit("temperature", "F", true);
  }
  render();
  const airport = await airportBox(async airport => {
    await pick(airport);
    $("field").scrollIntoView({ block: "nearest" });
  });
  if (!airport) return;
  if (shared) {
    showField(airport);
    say("Numbers from the shared link. Pick the airport again for its latest METAR.");
  } else pick(airport);
}

if (typeof document !== "undefined") start();
