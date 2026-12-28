// Airports and the great circle between two of them, without a page: search, the airport field, distance, bearing. The turbulence forecast and the ground speed calculator use it.
// airports.js is the single airport box of the older tools.

import { airport as airportOf } from "./airports.js";
import { html } from "./map-view.js";
import { MAJORS } from "./turbulence-forecast-data.js";

const RAD = Math.PI / 180;

// MARK: Great circle

/// Great circle distance in nautical miles.
export function distance(a, b) {
  const h = Math.sin((b.lat - a.lat) * RAD / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin((b.lon - a.lon) * RAD / 2) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(h))) / RAD * 60;
}

/// The place at a part of the great circle, 0 to 1.
export function along(a, b, part) {
  const angle = distance(a, b) / 60 * RAD, from = Math.sin((1 - part) * angle) / Math.sin(angle), to = Math.sin(part * angle) / Math.sin(angle);
  const vector = ({ lat, lon }) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
  const p = vector(a), q = vector(b), [x, y, z] = p.map((value, i) => value * from + q[i] * to);
  return { lat: Math.atan2(z, Math.hypot(x, y)) / RAD, lon: Math.atan2(y, x) / RAD };
}

/// The true course at `a` of the great circle to `b`, 0 to 360.
export function bearing(a, b) {
  const turn = (b.lon - a.lon) * RAD, y = Math.sin(turn) * Math.cos(b.lat * RAD);
  const x = Math.cos(a.lat * RAD) * Math.sin(b.lat * RAD) - Math.sin(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos(turn);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}

// MARK: Search

const plain = text => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim().replace(/\s+/g, " ");
const hasIATA = ({ codes }) => codes.some(code => /^[A-Z]{3}$/.test(code));
/// The place in the list of large airports, -1 for the others. The coordinates tell Cape Town from Cleburne, both CPT.
const majorIndex = ({ codes, lat, lon }) => MAJORS.findIndex(major => codes.includes(major.code) && Math.abs(major.lat - lat) < 0.2 && Math.abs(major.lon - lon) < 0.2);
/// "JFK" for passengers, the first code when there is no IATA one.
export const shortCode = ({ codes }) => codes.find(code => /^[A-Z]{3}$/.test(code)) ?? codes[0];
export const airportLabel = airport => `${shortCode(airport)} ${airport.city || airport.name}`;

/// The exact code first, then the city, then the start of a code, then the name. Large airports lead within each.
export function searchAirports(list, text) {
  const query = plain(text);
  if (!query) return [];
  const rank = airport => airport.codes.includes(query) ? 0 : plain(airport.city).startsWith(query) ? 1
    : airport.codes.some(code => code.startsWith(query)) ? 2 : plain(airport.name).includes(query) ? 3 : 4;
  const found = list.map(airport => ({ airport, rank: rank(airport) })).filter(({ rank }) => rank < 4);
  if (!found.length && query.includes(" ")) {
    // "JFK New York", the label this page writes itself.
    const code = query.split(" ").find(word => /^[A-Z0-9]{3,4}$/.test(word) && list.some(({ codes }) => codes.includes(word)));
    return code ? searchAirports(list, code) : [];
  }
  const order = ({ airport, rank }) => [rank, (majorIndex(airport) + MAJORS.length + 1) % (MAJORS.length + 1), hasIATA(airport) ? 0 : 1, -airport.runways.length];
  return found.map(item => ({ ...item, order: order(item) }))
    .sort((a, b) => { const i = a.order.findIndex((value, i) => value !== b.order[i]); return i < 0 ? 0 : a.order[i] - b.order[i]; })
    .slice(0, 8).map(({ airport }) => airport);
}

// MARK: Field

let airports;
export const loadAirports = () => airports ??= fetch("/data/airports.json", { signal: AbortSignal.timeout(20000) }).then(response => {
  if (!response.ok) throw new Error(`${response.status} airports.json`);
  return response.json();
}).then(rows => rows.map(airportOf)).catch(error => { airports = undefined; throw error; });

/// Wires a text input that has a `.matches` box beside it: search as you type, arrows, Enter and Escape.
/// `onPick` gets the airport, `onClear` runs when the text changes, `next` gets the focus after a choice. Returns a function that picks an airport from code.
/// `load` and `search` replace the airport list, as the AWOS and ASOS phone numbers page does with its stations.
export function airportField(input, { onPick, onClear, next, load = loadAirports, search = searchAirports }) {
  const matches = input.parentElement.querySelector(".matches"), say = text => matches.replaceChildren(html("p", "", text));
  const pick = airport => { input.value = airportLabel(airport); matches.replaceChildren(); onPick(airport); };
  input.onfocus = () => { input.select(); load().catch(() => {}); };
  input.oninput = async () => {
    const text = input.value;
    onClear();
    const list = await load().catch(() => null);
    if (text !== input.value) return;
    const found = search(list ?? [], text);
    if (text.trim() && !found.length) return say(list ? "No airport found. Try its code, name or city." : "The airport list did not load. Try again.");
    matches.replaceChildren(...found.map(airport => {
      const button = html("button", "", shortCode(airport), html("span", "", [airport.name, airport.city].filter(Boolean).join(", ")));
      button.type = "button";
      button.onclick = () => { pick(airport); next.focus(); };
      return button;
    }));
  };
  input.parentElement.onkeydown = event => {
    const buttons = [...matches.querySelectorAll("button")], step = { ArrowDown: 1, ArrowUp: -1 }[event.key], stops = [input, ...buttons];
    if (event.key === "Escape") { matches.replaceChildren(); input.focus(); }
    if (event.key === "Enter" && event.target === input && buttons.length) { event.preventDefault(); buttons[0].click(); }
    if (!step || stops.length === 1) return;
    event.preventDefault();
    stops.at((stops.indexOf(event.target) + step) % stops.length).focus();
  };
  input.parentElement.addEventListener("focusout", event => { if (!input.parentElement.contains(event.relatedTarget)) setTimeout(() => matches.replaceChildren(), 150); });
  return pick;
}
