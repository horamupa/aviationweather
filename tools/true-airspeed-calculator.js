// True airspeed from calibrated airspeed, altitude, altimeter setting and temperature, or the calibrated airspeed for a true airspeed.

import { calibratedAirspeed, trueAirspeed } from "./airspeed.js";
import { altimeterHPa, QNH_HPA, TEMPERATURE_C, thousands } from "./atmosphere.js";

// MARK: Math; the formula is in airspeed.js

/// The ranges of the app's True Airspeed tool, plus a TAS range for the way back.
const RANGES = {
  altitude: [[-1500, 30000], "The altitude is −1,500 to 30,000 ft."],
  altimeter: [QNH_HPA, "Type the altimeter as in the METAR: 29.92 inHg or 1013 hPa."],
  temperature: [TEMPERATURE_C, "The temperature is −100 to 60 °C."],
  cas: [[30, 400], "The calibrated airspeed is 30 to 400 kt."],
  tas: [[30, 650], "The true airspeed is 30 to 650 kt."],
};
const ORDER = ["altitude", "altimeter", "temperature", "speed"];

/// The speed typed is CAS when finding TAS and TAS when finding CAS.
const typedSpeed = find => (find === "tas" ? "cas" : "tas");

function solve({ find, altitude, altimeter, temperature, speed }) {
  const air = { altitude, altimeter, temperature };
  return find === "tas" ? trueAirspeed({ ...air, cas: speed }) : calibratedAirspeed({ ...air, tas: speed });
}

/// The first input to fix as `{ id, text }`, `null` when all are good. `find` is "tas" or "cas"; a value is `null` for an empty box and NaN for what is no number.
export function problem(input) {
  for (const [i, id] of ORDER.entries()) {
    const value = input[id];
    if (value === null) return { id: i, text: "Type the altitude, altimeter setting, temperature and airspeed." };
    const key = id === "speed" ? typedSpeed(input.find) : id;
    const [[low, high], text] = RANGES[key];
    const checked = id === "altimeter" ? altimeterHPa(value) : value;
    if (!(checked >= low && checked <= high)) return { id: i, text };
  }
  const result = solve(input);
  if (result.mach >= 1) return { id: 3, text: "That is above Mach 1. Lower the airspeed or the altitude." };
  if (input.find === "cas" && !(result.cas >= RANGES.cas[0][0] && result.cas <= RANGES.cas[0][1])) {
    return { id: 3, text: `That needs ${thousands(result.cas)} kt calibrated, outside 30 to 400 kt.` };
  }
  return null;
}

/// The speed found in whole knots, density altitude up to 10 ft and the ISA deviation in whole °C, as in the app. `null` while `problem` has something.
export function reading(input) {
  if (problem(input)) return null;
  const result = solve(input);
  return {
    speed: input.find === "tas" ? result.tas : result.cas,
    densityAltitude: result.densityAltitude,
    isaDeviation: result.isaDeviation,
  };
}

/// "+1 °C", "−4 °C", "0 °C".
export const signedC = degrees => `${degrees > 0 ? "+" : ""}${thousands(degrees)} °C`;

// MARK: Page

const $ = id => document.getElementById(id);
const NAMES = { tas: "True airspeed", cas: "Calibrated airspeed" };

/// A number, `null` for an empty box, NaN for anything else.
function number(id) {
  const { value, validity, valueAsNumber } = $(id);
  return value === "" && validity.valid ? null : validity.valid ? valueAsNumber : NaN;
}

const finding = () => document.querySelector("#find [aria-pressed=true]").value;

function read() {
  return { find: finding(), ...Object.fromEntries(ORDER.map(id => [id, number(id)])) };
}

function render() {
  const input = read();
  const issue = problem(input), result = reading(input);
  ORDER.forEach((id, i) => { $(id).ariaInvalid = String(issue?.id === i && $(id).value !== ""); });
  $("problem").textContent = issue?.text ?? "";
  $("found-name").textContent = NAMES[input.find];
  $("found").textContent = result ? `${result.speed} kt` : "—";
  $("da").textContent = result ? `${thousands(result.densityAltitude)} ft` : "—";
  $("isa").textContent = result ? signedC(result.isaDeviation) : "—";
  return result;
}

/// Switches what is found; the speed just found goes into the box, so 124 kt TAS turns back into the 110 kt it came from.
function pickFind(button) {
  const shown = render();
  for (const other of $("find").children) other.ariaPressed = String(other === button);
  $("speed-label").textContent = `${NAMES[typedSpeed(button.value)]}, kt`;
  if (shown) $("speed").value = shown.speed;
  $("speed").max = RANGES[typedSpeed(button.value)][0][1];
  render();
}

function start() {
  for (const id of ORDER) $(id).oninput = render;
  for (const button of $("find").children) button.onclick = () => { if (button.ariaPressed !== "true") pickFind(button); };
  render();
}

if (typeof document !== "undefined") start();
