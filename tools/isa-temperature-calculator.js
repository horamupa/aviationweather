// ISA temperature calculator: standard temperature and ISA deviation at an altitude or flight level, the way back from ISA +15 to an OAT, the standard atmosphere by altitude and the forecast deviation over an airport.

import { SEA_LEVEL_SOUND_KT } from "./airspeed.js";
import { airportField, airportLabel, loadAirports } from "./airport-route.js";
import {
  altimeterHPa, altitudeOfDensityFt, densityKgM3, inHg, nearest10, pressureAltitudeFt, QNH_HPA, SEA_LEVEL_K, STANDARD_ALTITUDE_FT, standardAir, TEMPERATURE_C, thousands, upTo10,
} from "./atmosphere.js";
import { manifest, windAloft } from "./forecast-tiles.js";
import { parseNumber } from "./wind-triangle.js";

const M_PER_FT = 0.3048;
const LB_FT3_PER_KG_M3 = 0.0624279606;
const SYMBOL = { C: "°C", F: "°F" };

// MARK: Typed text. `null` for an empty box, NaN for what cannot be read

/// "8000", "8,000 ft", "1500 m", "8k" and "FL350" as { feet, isLevel }. `unit` is "ft" or "m", for a number without its own.
export function parseAltitude(text, unit = "ft") {
  const typed = text.trim();
  if (!typed) return null;
  const [, level] = typed.match(/^FL\s*(\d{1,3})$/i) ?? [];
  if (level) return { feet: level * 100, isLevel: true };
  const [, digits, kilo, own] = typed.match(/^(.*?\d[.,]?)\s*(k)?\s*(ft|feet|['′]|m|meters?|metres?)?\.?$/i) ?? [];
  if (!digits) return { feet: NaN, isLevel: false };
  const value = parseNumber(digits.replace(/(\d)[\s\u00a0\u202f](?=\d{3}(\D|$))/g, "$1")) * (kilo ? 1000 : 1);
  return { feet: (own ? /^m/i.test(own) : unit === "m") ? value / M_PER_FT : value, isLevel: false };
}

/// "30.12", "1013", "A3012" and "Q1013" in hPa.
export function parseAltimeter(text) {
  const value = parseNumber(text.trim().replace(/^[AQ]\s*(?=\d)/i, "").replace(/\s*(inHg|in|hPa|mb|mbar)\.?$/i, ""));
  return value === null ? null : altimeterHPa(value >= 2500 && value <= 3500 ? value / 100 : value);
}

/// A number and its own C or F, if any: "-45", "−45", "22,5", "77F", "M05".
function parseDegrees(text) {
  const [, digits, own] = text.trim().replace(/^M\s*(?=\d)/i, "-").match(/^([+−–-]?\s*[\d.,]+)\s*°?\s*([CF])?$/i) ?? [];
  return digits ? { value: parseNumber(digits.replace("–", "-").replace(/\s/g, "")), own: own?.toUpperCase() } : { value: NaN };
}

export function parseTemperature(text, unit = "C") {
  if (!text.trim()) return null;
  const { value, own = unit } = parseDegrees(text);
  return own === "F" ? (value - 32) * 5 / 9 : value;
}

/// "+15", "ISA+15", "ISA -10" and "ISA" as a difference in °C.
export function parseDeviation(text, unit = "C") {
  const typed = text.trim().replace(/^ISA\s*/i, "");
  if (!typed) return text.trim() ? 0 : null;
  const { value, own = unit } = parseDegrees(typed);
  return own === "F" ? value * 5 / 9 : value;
}

// MARK: Math; the atmosphere is in atmosphere.js

/// 29.92 inHg and 1013 hPa are the standard setting itself: the altimeter then reads pressure altitude.
const isStandard = hPa => [altimeterHPa(29.92), 1013, 1013.25].some(standard => Math.abs(hPa - standard) < 0.001);
const within = (value, [low, high]) => value >= low && value <= high;

/// `find` is "deviation" or "temperature", `altitude` and `altimeter` come from the parsers, `degrees` is the OAT or the deviation in °C.
/// The air, not rounded. Without a usable temperature it is only { pressureAltitude, standard }; a box to fix comes as `problem`: { id, text }, alone when the altitude or the altimeter is wrong.
export function solve({ find, altitude, altimeter, degrees }, units = { length: "ft", temperature: "C" }) {
  const problem = (id, text) => ({ problem: { id, text } });
  const inUnit = value => units.temperature === "F" ? Math.round(value * 9 / 5 + 32) : value;
  const limits = `${TEMPERATURE_C.map(inUnit).map(thousands).join(" to ")} ${SYMBOL[units.temperature]}`;
  const [low, high] = units.length === "m" ? STANDARD_ALTITUDE_FT.map(feet => Math.trunc(feet * M_PER_FT)) : STANDARD_ALTITUDE_FT;
  const altitudes = `${thousands(low)} to ${thousands(high)} ${units.length}`;

  if (!altitude) return problem("altitude", "Type an altitude or a flight level.");
  if (!within(altitude.feet, STANDARD_ALTITUDE_FT)) return problem("altitude", `The altitude is ${altitudes}, or a flight level such as FL350.`);
  if (!altitude.isLevel) {
    if (altimeter === null) return problem("altimeter", "Type the altimeter setting, or 29.92.");
    if (!within(altimeter, QNH_HPA)) return problem("altimeter", "Type the altimeter as in the METAR: 29.92 inHg or 1013 hPa.");
  }
  const pressureAltitude = altitude.isLevel || isStandard(altimeter) ? altitude.feet : pressureAltitudeFt(altitude.feet, altimeter);
  if (pressureAltitude > STANDARD_ALTITUDE_FT[1]) return problem("altitude", `The pressure altitude is above ${thousands(high)} ${units.length}. Lower the altitude.`);

  const standard = standardAir(pressureAltitude), known = { pressureAltitude, standard };
  if (degrees === null) return known;
  if (Number.isNaN(degrees)) return { ...known, ...problem("degrees", find === "deviation" ? "Type the temperature as a number, such as −5 or 23F." : "Type the deviation as a number, such as +15 or ISA−10.") };
  const temperature = find === "deviation" ? degrees : standard.temperatureC + degrees;
  if (!within(temperature, TEMPERATURE_C)) return { ...known, ...problem("degrees", find === "deviation" ? `The temperature is ${limits}.` : `That gives an outside air temperature beyond ${limits}.`) };
  const density = densityKgM3(standard.pressureHPa, temperature);
  return {
    ...known, temperature, density,
    deviation: temperature - standard.temperatureC,
    densityAltitude: altitudeOfDensityFt(density),
    soundKt: SEA_LEVEL_SOUND_KT * Math.sqrt((temperature + 273.15) / SEA_LEVEL_K),
  };
}

// MARK: What is shown: plain string code, the same text on the server and in every browser

/// "−56.5", "0.0": a half goes away from zero even when the last bit of the number fell short.
function fixed(value, places = 1) {
  const scale = 10 ** places, size = Math.round(Math.abs(value) * scale + 1e-7) / scale;
  const [whole, part] = size.toFixed(places).split(".");
  return `${value < 0 && size ? "−" : ""}${thousands(Number(whole))}.${part}`;
}
const signed = (text, isPositive) => isPositive && /[1-9]/.test(text) ? `+${text}` : text;
const other = unit => unit === "F" ? "C" : "F";
const temperatureIn = (celsius, unit) => unit === "F" ? celsius * 9 / 5 + 32 : celsius;
const differenceIn = (celsius, unit) => unit === "F" ? celsius * 9 / 5 : celsius;

const temperatureText = (celsius, unit) => `${fixed(temperatureIn(celsius, unit))} ${SYMBOL[unit]}`;
const deviationText = (celsius, unit) => `${signed(fixed(differenceIn(celsius, unit)), celsius > 0)} ${SYMBOL[unit]}`;
const altitudeText = (feet, unit, round) => unit === "m" ? `${thousands(Math.round(feet * M_PER_FT) + 0)} m` : `${thousands(round(feet))} ft`;
const pressureText = hPa => `${fixed(hPa)} hPa, ${fixed(inHg(hPa), 2)} inHg`;
const densityText = density => `${fixed(density, 3)} kg/m³, ${fixed(density * LB_FT3_PER_KG_M3, 4)} lb/ft³`;

/// "10.8 °C (19.5 °F) warmer than standard".
function deviationWords(celsius, unit) {
  const size = value => `${fixed(Math.abs(differenceIn(celsius, value)))} ${SYMBOL[value]}`;
  return Number(fixed(Math.abs(celsius))) === 0 ? "standard" : `${size(unit)} (${size(other(unit))}) ${celsius > 0 ? "warmer" : "colder"} than standard`;
}

/// The text of every result by the id of its element: a dash for what the air from `solve` does not hold.
export function texts(find, air, units) {
  const { length, temperature: unit } = units, { standard } = air;
  const shown = {
    "isa": "—", "isa-note": "", "found-name": find === "deviation" ? "ISA deviation" : "Outside air temperature", "found": "—", "found-note": "",
    "pa": "—", "da": "—", "pressure": "—", "standard-density": "—", "density": "—", "sound": "—",
  };
  if (!standard) return shown;
  Object.assign(shown, {
    "isa": temperatureText(standard.temperatureC, unit), "isa-note": temperatureText(standard.temperatureC, other(unit)),
    "pa": altitudeText(air.pressureAltitude, length, nearest10),
    "pressure": pressureText(standard.pressureHPa),
    "standard-density": densityText(standard.densityKgM3),
  });
  if (air.temperature === undefined) return shown;
  return Object.assign(shown, {
    "found": find === "deviation" ? deviationText(air.deviation, unit) : temperatureText(air.temperature, unit),
    "found-note": find === "deviation" ? deviationWords(air.deviation, unit) : temperatureText(air.temperature, other(unit)),
    // The model ends at 20 km.
    "da": (air.densityAltitude > STANDARD_ALTITUDE_FT[1] + 1 ? "above " : "") + altitudeText(Math.min(air.densityAltitude, STANDARD_ALTITUDE_FT[1]), length, feet => upTo10(Math.round(feet))),
    "density": densityText(air.density),
    "sound": `${thousands(Math.round(air.soundKt))} kt`,
  });
}

// MARK: Chart

export const CHART_FT = [...Array.from({ length: 11 }, (_, i) => i * 1000), 12000, 15000, 18000, 21000, 24000, 27000, 30000, 33000, 36000, 39000, 41000, 45000, 51000];
const hasForecast = feet => feet >= 4000 && feet <= 30000;
const levelText = feet => feet >= 18000 ? `FL${feet / 100}` : `${thousands(feet)} ft`;

/// The rows of the chart, written into the page's HTML by the build of this page. The last two cells wait for a forecast.
export const chartRows = () => CHART_FT.map(feet => {
  const { temperatureC, pressureHPa, densityKgM3: density } = standardAir(feet);
  const cells = [fixed(temperatureC), fixed(temperatureIn(temperatureC, "F"))].map(text => `<td>${text}</td>`)
    .concat([fixed(pressureHPa), fixed(inHg(pressureHPa), 2), fixed(density, 3)].map(text => `<td class="air">${text}</td>`));
  return `<tr data-feet="${feet}"><th scope="row"><button type="button">${levelText(feet)}</button></th>${cells.join("")}<td class="forecast"></td><td class="forecast"></td></tr>`;
}).join("\n                ");

/// A forecast temperature in whole degrees and the deviation of that number, so the row and the calculator agree.
export function forecastCells(feet, celsius, unit) {
  const temperature = Math.round(temperatureIn(celsius, unit)) + 0;
  const deviation = Math.round(temperature - temperatureIn(standardAir(feet).temperatureC, unit)) + 0;
  return { temperature: thousands(temperature), deviation: signed(thousands(deviation), deviation > 0), side: Math.sign(deviation) };
}

// MARK: Page

const $ = id => document.getElementById(id);
const HOUR = 3600000;
const BOXES = ["altitude", "altimeter", "degrees"];
const LABELS = { deviation: "Outside air temp at altitude", temperature: "ISA deviation" };
const pressed = id => document.querySelector(`#${id} [aria-pressed=true]`).value;
const press = (id, value) => { for (const button of $(id).children) button.ariaPressed = String(button.value === value); };
const unitsNow = () => ({ length: pressed("length-unit"), temperature: pressed("temperature-unit") });
const parseBox = (find, unit) => (find === "deviation" ? parseTemperature : parseDeviation)($("degrees").value, unit);
/// At most one decimal, so a number carried over and back stays the same.
const short = value => fixed(value).replace(/\.0$/, "");
const shortDeviation = value => signed(short(value), value > 0);

/// Reads the boxes, shows what they are enough for and returns the air from `solve`.
function render() {
  const find = pressed("find"), units = unitsNow(), altitude = parseAltitude($("altitude").value, units.length);
  const air = solve({ find, altitude, altimeter: parseAltimeter($("altimeter").value), degrees: parseBox(find, units.temperature) }, units);
  for (const id of BOXES) $(id).ariaInvalid = String(air.problem?.id === id);
  $("problem").textContent = air.problem?.text ?? "";
  $("degrees-label").textContent = LABELS[find];
  $("altimeter").disabled = Boolean(altitude?.isLevel);
  $("altimeter-label").textContent = altitude?.isLevel ? "Altimeter, not used with FL" : "Altimeter, inHg or hPa";
  $("result").classList.toggle("is-empty", !air.standard);
  for (const [id, text] of Object.entries(texts(find, air, units))) $(id).textContent = text;
  return air;
}

/// The answer just shown goes into the box, so ISA +10.8 turns back into the 10 °C it came from. A box that gave no answer is emptied: its number would mean something else now.
function pickFind(find) {
  const air = render(), unit = pressed("temperature-unit");
  press("find", find);
  if (air.standard) $("degrees").value = air.temperature === undefined ? "" : find === "deviation" ? short(temperatureIn(air.temperature, unit)) : shortDeviation(differenceIn(air.deviation, unit));
  changed();
}

function pickLength(unit) {
  const altitude = parseAltitude($("altitude").value, pressed("length-unit"));
  press("length-unit", unit);
  if (altitude && !altitude.isLevel && !Number.isNaN(altitude.feet)) $("altitude").value = short(unit === "m" ? altitude.feet * M_PER_FT : altitude.feet);
  changed();
}

function pickTemperature(unit) {
  const find = pressed("find"), celsius = parseBox(find, pressed("temperature-unit"));
  press("temperature-unit", unit);
  if (celsius !== null && !Number.isNaN(celsius)) $("degrees").value = find === "deviation" ? short(temperatureIn(celsius, unit)) : shortDeviation(differenceIn(celsius, unit));
  changed();
  showForecast();
}

/// A row of the chart is a pressure altitude, so the altimeter goes to standard; a row with a forecast brings its temperature.
function pickRow(row) {
  const feet = Number(row.dataset.feet), celsius = forecast.rows?.get(feet), unit = pressed("temperature-unit");
  $("altitude").value = levelText(feet);
  $("altimeter").value = "29.92";
  if (celsius !== undefined) {
    press("find", "deviation");
    $("degrees").value = forecastCells(feet, celsius, unit).temperature;
  }
  changed();
  $("isa-calculator").scrollIntoView({ block: "start" });
}

// MARK: Address

function save() {
  const find = pressed("find"), units = unitsNow();
  const query = new URLSearchParams({ find, altitude: $("altitude").value.trim(), altimeter: $("altimeter").value.trim(), [find === "deviation" ? "temperature" : "deviation"]: $("degrees").value.trim(), units: `${units.length},${units.temperature}` });
  if (forecast.airport) {
    query.set("airport", forecast.airport.codes[0]);
    if ($("time").value) query.set("time", $("time").value);
  }
  history.replaceState(null, "", `?${query}`);
}

/// Browsers refuse too many address changes in a row, so it waits for a pause in the typing.
function changed() {
  render();
  clearTimeout(changed.timer);
  changed.timer = setTimeout(save, 400);
}

function restore(query) {
  const find = query.get("find") ?? (query.has("deviation") ? "temperature" : "deviation"), [length, temperature] = (query.get("units") ?? "").split(",");
  if (!Object.hasOwn(LABELS, find)) return;
  press("find", find);
  if (["ft", "m"].includes(length)) press("length-unit", length);
  if (Object.hasOwn(SYMBOL, temperature)) press("temperature-unit", temperature);
  for (const [id, key] of [["altitude", "altitude"], ["altimeter", "altimeter"], ["degrees", find === "deviation" ? "temperature" : "deviation"]]) {
    if (query.has(key)) $(id).value = query.get(key).slice(0, 20);
    else if (id === "degrees" && find === "temperature") $(id).value = "+15";
  }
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

/// `airport` picked, `run` and when it was read, `rows`: feet to °C while a forecast is shown.
const forecast = {};
const zulu = iso => `${new Date(iso).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" })} ${iso.slice(11, 13)}Z`;

/// The hours of the last run from now on. A picked hour stays picked; `wanted` comes from a link.
async function loadTimes(wanted) {
  if (forecast.run && Date.now() - forecast.loadedAt < HOUR / 2) return;
  const { run, frames } = await manifest(), off = frame => Math.abs(Date.parse(frame) - Date.now());
  const ahead = frames.filter(frame => Date.parse(frame) > Date.now() - 3 * HOUR), picked = $("time").value || wanted;
  if (!ahead.length) throw new Error("the run is over");
  Object.assign(forecast, { run, loadedAt: Date.now() });
  $("time").replaceChildren(...ahead.map(frame => {
    const local = new Date(frame).toLocaleString("en-US", { weekday: "short", hour: "numeric" }).replace(",", "");
    return new Option(`${zulu(frame)} (${local} local)`, frame);
  }));
  $("time").value = ahead.includes(picked) ? picked : ahead.reduce((best, frame) => off(frame) < off(best) ? frame : best);
}

/// Writes the forecast into the chart in the unit of the page, or hides its columns.
function showForecast() {
  const { rows } = forecast, unit = pressed("temperature-unit");
  $("chart").classList.toggle("with-forecast", Boolean(rows));
  for (const id of ["forecast-unit", "deviation-unit"]) $(id).textContent = SYMBOL[unit];
  if (!rows) return;
  for (const row of $("chart").tBodies[0].rows) {
    const feet = Number(row.dataset.feet), celsius = rows.get(feet), [temperature, deviation] = row.querySelectorAll(".forecast");
    const cells = celsius === undefined ? { temperature: "—", deviation: "—", side: 0 } : forecastCells(feet, celsius, unit);
    temperature.textContent = cells.temperature;
    deviation.textContent = cells.deviation;
    deviation.className = `forecast${{ "1": " is-warm", "-1": " is-cold" }[cells.side] ?? ""}`;
  }
}

function clearForecast() {
  loadForecast.asked = {};
  forecast.airport = forecast.rows = undefined;
  showForecast();
  $("forecast-note").textContent = "";
  $("retry").hidden = true;
}

async function loadForecast(wanted) {
  const { airport } = forecast;
  if (!airport) return;
  const asked = loadForecast.asked = {}, isOld = () => asked !== loadForecast.asked;
  $("retry").hidden = true;
  $("forecast-note").textContent = "Loading the forecast…";
  let rows;
  try {
    await loadTimes(wanted);
    const { run } = forecast, time = $("time").value;
    const found = await Promise.all(CHART_FT.filter(hasForecast).map(async feet => [feet, (await windAloft(run, time, feet, airport))?.temperature]));
    rows = new Map(found.filter(([, celsius]) => Number.isFinite(celsius)));
  } catch (error) {
    console.error(error);
  }
  if (isOld()) return;
  forecast.rows = rows?.size ? rows : undefined;
  showForecast();
  if (!rows) {
    $("forecast-note").textContent = "The forecast did not load. The standard values below still hold.";
    $("retry").hidden = false;
    return;
  }
  if (!rows.size) { $("forecast-note").textContent = `No forecast temperature over ${airportLabel(airport)}.`; return; }
  const age = Math.round((Date.now() - Date.parse(forecast.run)) / HOUR);
  $("forecast-note").textContent = `GFS over ${airportLabel(airport)}, valid ${zulu($("time").value)}, run ${age} ${age === 1 ? "hour" : "hours"} old.${age > 24 ? " Too old for planning: use another source." : ""} Pick a row to use its temperature.`;
}

// MARK: Start

async function start() {
  const query = new URLSearchParams(location.search), code = query.get("airport");
  restore(query);
  for (const id of BOXES) $(id).oninput = changed;
  const onPick = (id, pick) => { for (const button of $(id).children) button.onclick = () => { if (button.ariaPressed !== "true") pick(button.value); }; };
  onPick("find", pickFind);
  onPick("length-unit", pickLength);
  onPick("temperature-unit", pickTemperature);
  $("copy").onclick = copyLink;
  $("chart").tBodies[0].onclick = event => { const row = event.target.closest("tr"); if (row) pickRow(row); };
  const useAirport = (airport, wanted) => { clearForecast(); forecast.airport = airport; loadForecast(wanted).then(() => { if (!wanted) changed(); }); };
  airportField($("airport"), { onPick: airport => useAirport(airport), onClear: clearForecast, next: $("time") });
  $("time").onchange = () => { loadForecast(); changed(); };
  $("retry").onclick = () => loadForecast();
  render();
  showForecast();
  if (code) {
    const airport = (await loadAirports().catch(() => []))?.find(({ codes }) => codes.includes(code.toUpperCase()));
    if (airport && !forecast.airport && !$("airport").value) {
      $("airport").value = airportLabel(airport);
      useAirport(airport, query.get("time") ?? undefined);
    }
  } else loadTimes().catch(() => { /* picking an airport tries again */ });
}

if (typeof document !== "undefined" && document.getElementById("isa-calculator")) start();
