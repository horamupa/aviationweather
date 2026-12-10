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

/// Wires the #search form. `onPick` gets the airport, `say` a problem to show.
/// Returns the airport of the address, `undefined` without one.
export async function airportBox(onPick, say) {
  const input = $("airport"), matches = $("matches");
  const choose = field => {
    input.value = "";
    matches.replaceChildren();
    history.replaceState(null, "", `?airport=${field.codes[0]}`);
    onPick(field);
  };
  input.onfocus = () => loadAirports().catch(() => {});
  input.oninput = async () => {
    const text = input.value;
    const list = await loadAirports().catch(() => null);
    if (text !== input.value) return;
    const found = search(list ?? [], text);
    matches.replaceChildren(...found.map(field => {
      const button = document.createElement("button"), name = document.createElement("span");
      button.type = "button";
      name.textContent = [field.name, field.city].filter(Boolean).join(", ");
      button.append(field.codes[0], name);
      button.onclick = () => choose(field);
      return button;
    }));
    if (!text.trim() || found.length) return;
    const none = document.createElement("p");
    none.textContent = list ? "No airport found. Try its code, name or city." : "The airport list did not load. Try again.";
    matches.append(none);
  };
  $("search").onsubmit = event => { event.preventDefault(); matches.querySelector("button")?.click(); };
  input.onkeydown = event => { if (event.key === "Escape") matches.replaceChildren(); };
  document.addEventListener("click", event => { if (!$("search").contains(event.target)) matches.replaceChildren(); });
  $("near").onclick = () => navigator.geolocation.getCurrentPosition(
    async ({ coords }) => {
      try { choose(nearest(await loadAirports(), coords.latitude, coords.longitude)); }
      catch { say("The airport list did not load. Try again."); }
    },
    () => say("The browser did not give a location. Type an airport instead.")
  );

  const code = new URLSearchParams(location.search).get("airport")?.toUpperCase();
  return code && (await loadAirports().catch(() => [])).find(a => a.codes.includes(code));
}
