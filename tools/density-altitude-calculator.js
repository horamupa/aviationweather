// Density altitude of a field: from the numbers typed, or from the last METAR of an airport.

import { airportBox } from "./airports.js";

// MARK: Math, the same as the app's PilotCore (ISA, Pressure) and DensityAltitudeReading

const STANDARD_HPA = 1013.25;
const HPA_PER_INHG = 33.8639;
const SEA_LEVEL_K = 288.15;
/// K per ft.
const LAPSE_RATE = -0.0019812;
const PRESSURE_EXPONENT = 5.25588;
/// 288.15 / 0.0065 m in ft: the altitude of zero pressure in ISA.
const ISA_BASE_FT = 288.15 / 0.0065 / 0.3048;
const PA_EXPONENT = 0.190263;

export const ELEVATION_FT = [-1500, 20000];
export const QNH_HPA = [850, 1100];
export const TEMPERATURE_C = [-100, 60];
/// The trigger of AWOS density altitude advisories (AIM 7-1-10), as in the app.
const CUE_ABOVE_FIELD_FT = 1000;

const within = (value, [low, high]) => Number.isFinite(value) && value >= low && value <= high;

/// 25 to 35 is read as inHg, anything else as hPa.
export const altimeterHPa = value => value >= 25 && value <= 35 ? value * HPA_PER_INHG : value;

/// PA = elevation + H0 · (1 − (QNH / 1013.25)^0.190263): exactly the elevation at 1013.25 hPa.
export const pressureAltitudeFt = (elevationFt, qnhHPa) => ISA_BASE_FT * (1 - (qnhHPa / STANDARD_HPA) ** PA_EXPONENT) + elevationFt;

export const isaTemperatureC = altitudeFt => 15 + LAPSE_RATE * altitudeFt;

export const isaDeviationC = (temperatureC, altitudeFt) => temperatureC - isaTemperatureC(altitudeFt);

/// The ISA altitude of the same air density. Moist air with a dew point (NWS virtual temperature), dry air without one.
export function densityAltitudeFt(pressureAltitude, temperatureC, dewPointC = null) {
  const pressure = STANDARD_HPA * (1 + LAPSE_RATE * pressureAltitude / SEA_LEVEL_K) ** PRESSURE_EXPONENT;
  const vapour = dewPointC === null ? 0 : 6.11 * 10 ** (7.5 * dewPointC / (237.3 + dewPointC));
  const virtualK = (temperatureC + 273.15) / (1 - 0.378 * vapour / pressure);
  const densityRatio = pressure / STANDARD_HPA / (virtualK / SEA_LEVEL_K);
  return SEA_LEVEL_K / -LAPSE_RATE * (1 - densityRatio ** (1 / (PRESSURE_EXPONENT - 1)));
}

const upTo10 = feet => Math.ceil(feet / 10) * 10 + 0;

/// The first input to fix, `null` when all are good. `null` stands for an empty box; only the dew point may stay empty.
export function problem({ elevation, altimeter, temperature, dewPoint }) {
  if (elevation === null || altimeter === null || temperature === null) return { id: [elevation, altimeter, temperature].indexOf(null), text: "Type the field elevation, altimeter and temperature." };
  if (!within(elevation, ELEVATION_FT)) return { id: 0, text: "The field elevation is −1,500 to 20,000 ft." };
  if (!within(altimeterHPa(altimeter), QNH_HPA)) return { id: 1, text: "Type the altimeter as in the METAR: 29.92 inHg or 1013 hPa." };
  if (!within(temperature, TEMPERATURE_C)) return { id: 2, text: "The temperature is −100 to 60 °C." };
  if (dewPoint !== null && !within(dewPoint, TEMPERATURE_C)) return { id: 3, text: "The dew point is −100 to 60 °C." };
  if (dewPoint !== null && dewPoint > temperature) return { id: 3, text: "The dew point cannot be above the temperature." };
  return null;
}

/// Pressure altitude to the nearest 10 ft, density altitude up to the next 10 ft, ISA deviation in whole °C. `null` while `problem` has something.
export function reading(input) {
  if (problem(input)) return null;
  const { elevation, altimeter, temperature, dewPoint } = input;
  const pa = pressureAltitudeFt(elevation, altimeterHPa(altimeter));
  const da = densityAltitudeFt(pa, temperature, dewPoint);
  return {
    pressureAltitude: Math.round(pa / 10) * 10 + 0,
    densityAltitude: upTo10(da),
    isaDeviation: Math.round(isaDeviationC(temperature, pa)) + 0,
    isaTemperature: Math.round(isaTemperatureC(pa)) + 0,
    aboveField: da - elevation > CUE_ABOVE_FIELD_FT ? upTo10(da - elevation) : null,
  };
}

/// "7,810", "−1,230": the same text on the server and in every browser.
export function thousands(value) {
  const digits = String(Math.abs(value)).replace(/\B(?=(\d{3})+$)/g, ",");
  return value < 0 ? `−${digits}` : digits;
}

/// "+25 °C", "−3 °C", "0 °C", as POH tables are entered.
export const signedC = degrees => `${degrees > 0 ? "+" : ""}${thousands(degrees)} °C`;

/// Altimeter of a METAR as the pilot hears it: "30.01" from A3001, "1003" from Q1003.
export function metarAltimeter(raw, hPa) {
  const [, inHg] = raw.match(/ A(\d{4})(?= |$)/) ?? [];
  if (inHg) return (inHg / 100).toFixed(2);
  const [, q] = raw.match(/ Q(\d{4})(?= |$)/) ?? [];
  return q ? String(Number(q)) : hPa ? String(Math.round(hPa)) : "";
}

/// The newest METAR of a station with a temperature and an altimeter, from tools/site-api of the app's repository; `undefined` without one.
async function lastMETAR(station) {
  const response = await fetch(`https://api.aviationweather.pro/metar/${station}`);
  if (!response.ok) return undefined;
  return (await response.json()).find(({ temp, altim }) => Number.isFinite(temp) && Number.isFinite(altim));
}

// MARK: Page

const $ = id => document.getElementById(id);
const INPUTS = ["elevation", "altimeter", "temperature", "dew"];
const MINUTE = 60000;
/// The same limit as in the app: an hourly report is late by then.
const OLD_MINUTES = 75;
/// As in the app: past this a neighbour's temperature errs by the terrain.
const STATION_LIMIT_FT = 1000;

let field, loading = false;

/// A number, `null` for an empty box, NaN for anything else.
function number(id) {
  const { value, validity, valueAsNumber } = $(id);
  return value === "" && validity.valid ? null : validity.valid ? valueAsNumber : NaN;
}

function render() {
  const input = { elevation: number("elevation"), altimeter: number("altimeter"), temperature: number("temperature"), dewPoint: number("dew") };
  const issue = problem(input), result = reading(input);
  INPUTS.forEach((id, i) => { $(id).ariaInvalid = String(issue?.id === i && $(id).value !== ""); });
  $("problem").textContent = issue && !loading ? issue.text : "";
  $("pa").textContent = result ? `${thousands(result.pressureAltitude)} ft` : "—";
  $("da").textContent = result ? `${thousands(result.densityAltitude)} ft` : "—";
  $("isa").textContent = result ? signedC(result.isaDeviation) : "—";
  $("da-note").textContent = result?.aboveField ? `${thousands(result.aboveField)} ft above the field` : "";
  $("isa-note").textContent = result ? `standard ${thousands(result.isaTemperature)} °C` : "";
}

function say(text, isWarning = false) {
  $("source").textContent = text;
  $("source").className = isWarning ? "warning" : "";
}

/// Fills the boxes from the airport and its last METAR. A neighbour's temperature is left out when it is far above or below the field.
async function pick(airport) {
  field = airport;
  loading = true;
  $("field").hidden = false;
  $("field-name").textContent = `${airport.codes[0]} ${airport.name}`;
  $("metar").textContent = "";
  $("elevation").value = airport.elevation ?? "";
  for (const id of ["altimeter", "temperature", "dew"]) $(id).value = "";
  say(airport.station ? "Loading the last METAR…" : "");
  render();
  const report = airport.station ? await lastMETAR(airport.station).catch(() => undefined) : undefined;
  if (field !== airport) return;
  loading = false;
  if (!report) {
    say("No METAR here. Type the temperature and altimeter.");
    render();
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
    $("temperature").value = report.temp;
    $("dew").value = Number.isFinite(report.dewp) ? report.dewp : "";
  }
  $("metar").textContent = report.rawOb;
  const old = age > OLD_MINUTES ? " That is old: check the ATIS." : "";
  say(`${own ? "METAR" : `METAR of ${report.icaoId}`} at ${time}Z, ${age} min ago.${old}${borrowsTemperature ? ""
    : ` ${report.icaoId} is ${heightFt === null ? "at an unknown height" : `${thousands(Math.abs(Math.round(heightFt / 10) * 10))} ft ${heightFt > 0 ? "higher" : "lower"}`}, so its temperature is left out. Type the temperature at the field.`}`, Boolean(old));
  render();
  if (!borrowsTemperature) $("temperature").focus();
}

/// Back to the plain calculator; the numbers stay for the pilot to change.
function leaveAirport() {
  field = undefined;
  loading = false;
  $("field").hidden = true;
  history.replaceState(null, "", location.pathname);
  render();
  $("elevation").focus();
}

async function start() {
  for (const id of INPUTS) $(id).oninput = render;
  $("leave").onclick = leaveAirport;
  render();
  const airport = await airportBox(async airport => {
    await pick(airport);
    $("field").scrollIntoView({ block: "nearest" });
  });
  if (airport) pick(airport);
}

if (typeof document !== "undefined") start();
