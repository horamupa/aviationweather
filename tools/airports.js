// The airport box of the tool pages: search over /data/airports.json, the nearest airport, ?airport=CODE in the address.

const RAD = Math.PI / 180;
const $ = id => document.getElementById(id);

/// A row of /data/airports.json; its columns are in tools/build_site_airports.py of the app's repository.
export const airport = ([codes, name, city, lat, lon, elevation, station, variation, runways]) => ({
  codes: codes.split(" "), name, city, lat, lon, elevation, station, variation,
  runways: (runways || "").split(" ").filter(Boolean).map(end => {
    const [ident, heading] = end.split(":");
    return { ident, heading: Number(heading) };
  }),
});

let airports;
const loadAirports = () => airports ??= fetch("/data/airports.json").then(response => {
  if (!response.ok) throw new Error(`${response.status} airports.json`);
  return response.json();
}).then(rows => rows.map(airport)).catch(error => { airports = undefined; throw error; });

function search(list, text) {
  const query = text.trim().toUpperCase();
  if (!query) return [];
  const rank = a => a.codes.includes(query) ? 0
    : a.codes.some(code => code.startsWith(query)) ? 1
    : a.city.toUpperCase().startsWith(query) ? 2
    : a.name.toUpperCase().includes(query) ? 3 : 4;
  return list.map(a => [rank(a), a]).filter(([r]) => r < 4).sort((a, b) => a[0] - b[0]).slice(0, 8).map(([, a]) => a);
}

function nearest(list, lat, lon) {
  const distance = a => Math.hypot(a.lat - lat, ((a.lon - lon + 540) % 360 - 180) * Math.cos(lat * RAD));
  return list.reduce((best, a) => distance(a) < distance(best) ? a : best);
}

/// Wires the #search form; `onPick` gets the airport. Returns the airport of the address, `undefined` without one.
export async function airportBox(onPick) {
  const input = $("airport"), matches = $("matches"), near = $("near");
  const say = text => {
    const line = document.createElement("p");
    line.textContent = text;
    matches.replaceChildren(line);
  };
  const choose = field => {
    input.value = "";
    input.blur();
    matches.replaceChildren();
    history.replaceState(null, "", `?airport=${field.codes[0]}`);
    onPick(field);
  };
  input.onfocus = () => loadAirports().catch(() => {});
  input.oninput = async () => {
    const text = input.value;
    const loading = setTimeout(() => text.trim() && text === input.value && say("Loading the airports…"), 300);
    const list = await loadAirports().catch(() => null);
    clearTimeout(loading);
    if (text !== input.value) return;
    const found = search(list ?? [], text);
    if (text.trim() && !found.length) {
      say(list ? "No airport found. Try its code, name or city." : "The airport list did not load. Try again.");
      return;
    }
    matches.replaceChildren(...found.map(field => {
      const button = document.createElement("button"), name = document.createElement("span");
      button.type = "button";
      name.textContent = [field.name, field.city].filter(Boolean).join(", ");
      button.append(field.codes[0], name);
      button.onclick = () => choose(field);
      return button;
    }));
  };
  $("search").onsubmit = event => { event.preventDefault(); matches.querySelector("button")?.click(); };
  $("search").onkeydown = event => {
    if (event.key === "Escape") { matches.replaceChildren(); input.focus(); }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key], stops = [input, ...matches.querySelectorAll("button")];
    if (!step || stops.length === 1 || !stops.includes(event.target)) return;
    event.preventDefault();
    stops.at((stops.indexOf(event.target) + step) % stops.length).focus();
  };
  document.addEventListener("click", event => { if (!$("search").contains(event.target)) matches.replaceChildren(); });
  near.onclick = () => {
    const label = near.textContent, done = () => { near.textContent = label; near.disabled = false; };
    near.textContent = "Locating…";
    near.disabled = true;
    matches.replaceChildren();
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try { choose(nearest(await loadAirports(), coords.latitude, coords.longitude)); }
        catch { say("The airport list did not load. Try again."); }
        finally { done(); }
      },
      () => { done(); say("The browser did not give a location. Type an airport instead."); },
      { timeout: 15000 }
    );
  };

  const code = new URLSearchParams(location.search).get("airport")?.toUpperCase();
  return code && (await loadAirports().catch(() => [])).find(a => a.codes.includes(code));
}
