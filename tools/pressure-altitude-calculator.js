// Pressure altitude from an elevation or indicated altitude and the altimeter setting, or from the last METAR of an airport.

import { airportBox } from "./airports.js";
import { altimeterHPa, nearest10, pressureAltitudeFt, QNH_HPA, thousands } from "./atmosphere.js";
import { lastMETAR, metarAltimeter } from "./metar.js";

// MARK: Math; the atmosphere is in atmosphere.js

export const ALTITUDE_FT = [-1500, 50000];

const within = (value, [low, high]) => Number.isFinite(value) && value >= low && value <= high;
/// The same split as altimeterHPa: 25 to 35 is inHg.
const isInHg = altimeter => altimeter >= 25 && altimeter <= 35;

/// The first input to fix, `null` when both are good. `null` stands for an empty box.
export function problem({ altitude, altimeter }) {
  if (altitude === null || altimeter === null) return { id: altitude === null ? 0 : 1, text: "Type the elevation or altitude and the altimeter setting." };
  if (!within(altitude, ALTITUDE_FT)) return { id: 0, text: "The altitude is −1,500 to 50,000 ft." };
  if (!within(altimeterHPa(altimeter), QNH_HPA)) return { id: 1, text: "Type the altimeter as in the METAR: 29.92 inHg or 1013 hPa." };
  return null;
}

/// Pressure altitude to the nearest 10 ft, the correction that gets there and the rule of thumb: 1,000 ft per inHg below 29.92, or 30 ft per hPa below 1013. `null` while `problem` has something.
export function reading(input) {
  if (problem(input)) return null;
  const { altitude, altimeter } = input;
  const pressureAltitude = nearest10(pressureAltitudeFt(altitude, altimeterHPa(altimeter)));
  const inHg = isInHg(altimeter);
  return {
    pressureAltitude,
    correction: Math.round(pressureAltitude - altitude) + 0,
    rule: Math.round(altitude + (inHg ? (29.92 - altimeter) * 1000 : (1013 - altimeter) * 30)) + 0,
    ruleName: inHg ? "1,000 ft rule" : "30 ft per hPa rule",
  };
}

/// "+160 ft", "−210 ft", "0 ft".
export const signedFt = feet => `${feet > 0 ? "+" : ""}${thousands(feet)} ft`;

// MARK: Page

const $ = id => document.getElementById(id);
const INPUTS = ["elevation", "altimeter"];
const MINUTE = 60000;
/// The same limit as in the app: an hourly report is late by then.
const OLD_MINUTES = 75;

let field, loading = false;

/// A number, `null` for an empty box, NaN for anything else.
function number(id) {
  const { value, validity, valueAsNumber } = $(id);
  return value === "" && validity.valid ? null : validity.valid ? valueAsNumber : NaN;
}

function render() {
  const input = { altitude: number("elevation"), altimeter: number("altimeter") };
  const issue = problem(input), result = reading(input);
  INPUTS.forEach((id, i) => { $(id).ariaInvalid = String(issue?.id === i && $(id).value !== ""); });
  $("problem").textContent = issue && !loading ? issue.text : "";
  $("pa").textContent = result ? `${thousands(result.pressureAltitude)} ft` : "—";
  $("corr").textContent = result ? signedFt(result.correction) : "—";
  $("rule").textContent = result ? `${thousands(result.rule)} ft` : "—";
  if (result) $("rule-name").textContent = `By the ${result.ruleName}`;
}

function say(text, isWarning = false) {
  $("source").textContent = text;
  $("source").className = isWarning ? "warning" : "";
}

/// Fills the elevation from the airport and the altimeter from its last METAR; a neighbour's altimeter setting serves the field too.
async function pick(airport) {
  field = airport;
  loading = true;
  $("field").hidden = false;
  $("field-name").textContent = `${airport.codes[0]} ${airport.name}`;
  $("metar").textContent = "";
  $("elevation").value = airport.elevation ?? "";
  $("altimeter").value = "";
  say(airport.station ? "Loading the last METAR…" : "");
  render();
  const report = airport.station ? await lastMETAR(airport.station).catch(() => undefined) : undefined;
  if (field !== airport) return;
  loading = false;
  if (!report) {
    say("No METAR here. Type the altimeter setting.");
    render();
    $("altimeter").focus();
    return;
  }
  const age = Math.round((Date.now() - report.obsTime * 1000) / MINUTE);
  const time = new Date(report.obsTime * 1000).toISOString().slice(11, 16);
  const own = airport.codes.includes(report.icaoId);
  $("altimeter").value = metarAltimeter(report.rawOb, report.altim);
  $("metar").textContent = report.rawOb;
  const old = age > OLD_MINUTES ? " That is old: check the ATIS." : "";
  say(`${own ? "METAR" : `METAR of ${report.icaoId}`} at ${time}Z, ${age} min ago.${old}`, Boolean(old));
  render();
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
