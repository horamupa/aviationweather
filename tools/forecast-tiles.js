// The app's GFS tiles without a page, a frame every 3 hours: turbulence from 0 to 1 every 0.25° at FL300, FL240 and FL180, and the wind and temperature from 3,000 ft to FL300.
// Format: README of the ga-tiles repository. winds-aloft.js reads the wind of the same tiles with its own copy of the decoder.

const ROOT = "https://ga-tiles.aviationweather.pro/";
const TILE_DEG = 45, STEP_DEG = 0.25, NODES = 181;
export const LEVELS = [{ name: "FL300", hPa: 300 }, { name: "FL240", hPa: 400 }, { name: "FL180", hPa: 500 }];
export const CATEGORIES = ["none", "low", "medium", "high"];

/// 0 none, 1 low, 2 medium, 3 high: the steps of the app. `null` without data.
export const category = value => value === null ? null : value >= 0.75 ? 3 : value >= 0.5 ? 2 : value >= 0.25 ? 1 : 0;

/// The bytes of an 8-bit RGB PNG, its header row first. Read by hand: private browsing adds noise to pixels read from a canvas.
async function unpack(buffer) {
  const view = new DataView(buffer), bytes = new Uint8Array(buffer), data = [];
  for (let at = 8; at < bytes.length;) {
    const length = view.getUint32(at);
    if (String.fromCharCode(...bytes.subarray(at + 4, at + 8)) === "IDAT") data.push(bytes.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const raw = new Uint8Array(await new Response(new Blob(data).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
  const stride = NODES * 3, out = new Uint8Array(stride * (NODES + 1));
  for (let y = 0; y <= NODES; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const i = y * stride + x;
      const left = x >= 3 ? out[i - 3] : 0, up = y ? out[i - stride] : 0, corner = x >= 3 && y ? out[i - stride - 3] : 0;
      const p = left + up - corner, pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - corner);
      out[i] = raw[y * (stride + 1) + 1 + x] + (filter === 1 ? left : filter === 2 ? up : filter === 3 ? (left + up) >> 1 : filter === 4 ? (pa <= pb && pa <= pc ? left : pb <= pc ? up : corner) : 0);
    }
  }
  return out;
}

/// One of the three channels without the header row, which holds the least and the greatest value of each.
function channel(out, index) {
  const header = new DataView(out.buffer, index * 8, 8), min = header.getFloat32(0, true), max = header.getFloat32(4, true);
  return { bytes: Uint8Array.from({ length: NODES * NODES }, (_, i) => out[(NODES + i) * 3 + index]), min, step: (max - min) / 254 };
}

/// The tile of a place and its position between the nodes of the tile.
function locate(lat, lon) {
  const x = ((lon + 180) % 360 + 360) % 360 / TILE_DEG, y = (lat + 90) / TILE_DEG;
  const column = Math.floor(x) % 8, row = Math.min(3, Math.floor(y));
  return { row, column, across: (x - column) * TILE_DEG / STEP_DEG, down: (row + 1 - y) * TILE_DEG / STEP_DEG };
}

/// Bilinear between the four nodes around the place; `null` when one of them has no data, a byte of 0.
function read({ bytes, min, step }, across, down) {
  const i = Math.min(Math.floor(across), NODES - 2), j = Math.min(Math.floor(down), NODES - 2), fx = across - i, fy = down - j, at = j * NODES + i;
  const a = bytes[at], b = bytes[at + 1], c = bytes[at + NODES], d = bytes[at + NODES + 1];
  if (!a || !b || !c || !d) return null;
  return min + ((a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy - 1) * step;
}

const stamp = iso => iso.slice(0, 13).replace(/\D/g, "");
const loading = new Map(), loaded = new Map();

async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response;
}

/// The model run and its frames as ISO times. The wind and the hazards share it.
export const manifest = async () => (await get(ROOT + "wind/v1/manifest.json")).json();

const HOUR = 3600000;
export const zulu = iso => `${iso.slice(11, 13)}Z`;
export const dayOf = iso => new Date(iso).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
let latest;
/// Fills a select with the hours of the last run from now on and returns the run. A picked hour stays picked. One select a page.
export async function forecastHours(select) {
  if (latest && Date.now() - latest.loadedAt < HOUR / 2) return latest.run;
  const { run, frames } = await manifest(), off = frame => Math.abs(Date.parse(frame) - Date.now());
  const ahead = frames.filter(frame => Date.parse(frame) > Date.now() - 3 * HOUR), picked = select.value;
  if (!ahead.length) throw new Error("the run is over");
  latest = { run, loadedAt: Date.now() };
  select.replaceChildren(...ahead.map(frame => {
    const local = new Date(frame).toLocaleString("en-US", { weekday: "short", hour: "numeric" }).replace(",", "");
    return new Option(`${dayOf(frame)} ${zulu(frame)} (${local} local)`, frame);
  }));
  select.value = ahead.includes(picked) ? picked : ahead.reduce((best, frame) => off(frame) < off(best) ? frame : best);
  return run;
}

/// One forecast hour at one level. `load` brings the tiles of the places in, `value` reads what is there: `undefined` where the tile is not loaded.
export function field(run, frame, hPa) {
  const path = ({ row, column }) => `${stamp(run)}/${stamp(frame)}/${hPa}/3/${row}/${column}.png`;
  return {
    async load(places) {
      const paths = new Set(places.map(({ lat, lon }) => path(locate(lat, lon))));
      await Promise.all([...paths].map(tile => {
        if (!loading.has(tile)) {
          loading.set(tile, get(`${ROOT}hazards/v1/${tile}`).then(response => response.arrayBuffer()).then(unpack).then(out => channel(out, 0)).then(result => loaded.set(tile, result)));
          loading.get(tile).catch(() => loading.delete(tile));
        }
        return loading.get(tile);
      }));
    },
    value(lat, lon) {
      const place = locate(lat, lon), tile = loaded.get(path(place));
      return tile && read(tile, place.across, place.down);
    },
    /// The same for many places in a row: finds a tile once instead of building its path for every pixel.
    reader() {
      const tiles = Array.from({ length: 32 }, (_, i) => loaded.get(path({ row: i >> 3, column: i % 8 })));
      return (lat, lon) => {
        const { row, column, across, down } = locate(lat, lon), tile = tiles[row * 8 + column];
        return tile ? read(tile, across, down) : null;
      };
    },
  };
}

// MARK: Wind

const WIND_HPA = [900, 850, 800, 750, 700, 600, 500, 400, 300];
const hPaAt = ft => 1013.25 * (1 - 0.0019812 * ft / 288.15) ** 5.25588;
const winds = new Map();

/// u and v in knots and the temperature in °C at one level; `null` where the level lies under the model's ground.
async function windAt(run, frame, hPa, place) {
  const { row, column, across, down } = locate(place.lat, place.lon), path = `${stamp(run)}/${stamp(frame)}/${hPa}/3/${row}/${column}.png`;
  if (!winds.has(path)) {
    winds.set(path, get(`${ROOT}wind/v1/${path}`).then(response => response.arrayBuffer()).then(unpack).then(out => [0, 1, 2].map(index => channel(out, index))));
    winds.get(path).catch(() => winds.delete(path));
  }
  const [u, v, temperature] = (await winds.get(path)).map(part => read(part, across, down));
  return u === null || v === null ? null : { u, v, temperature };
}

/// Where the forecast wind blows from, in degrees true, its speed in knots and the air temperature in °C, at a pressure altitude from 3,000 ft to FL300.
/// Linear in log pressure between two levels, as in winds-aloft.js; 3,000 ft takes the lowest level. `null` too close to the ground.
export async function windAloft(run, frame, ft, place) {
  const p = Math.max(Math.min(hPaAt(ft), WIND_HPA[0]), WIND_HPA.at(-1)), i = Math.max(1, WIND_HPA.findIndex(hPa => hPa <= p));
  const [low, high] = await Promise.all([WIND_HPA[i - 1], WIND_HPA[i]].map(hPa => windAt(run, frame, hPa, place)));
  const part = Math.log(WIND_HPA[i - 1] / p) / Math.log(WIND_HPA[i - 1] / WIND_HPA[i]);
  if (!low || !high && part > 0) return null;
  const u = low.u + (part && (high.u - low.u) * part), v = low.v + (part && (high.v - low.v) * part), temperature = low.temperature + (part && (high.temperature - low.temperature) * part), speed = Math.hypot(u, v);
  return { from: speed < 0.05 ? 0 : (Math.atan2(-u, -v) * 180 / Math.PI + 360) % 360, speed, temperature };
}
