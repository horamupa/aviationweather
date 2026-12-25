// The app's GFS turbulence tiles without a page: a value from 0 to 1 every 0.25° at FL300, FL240 and FL180, a frame every 3 hours.
// Format: README of the ga-tiles repository. winds-aloft.js reads the wind of the same tiles with its own copy of the decoder.

const ROOT = "https://ga-tiles.aviationweather.pro/";
const TILE_DEG = 45, STEP_DEG = 0.25, NODES = 181;
export const LEVELS = [{ name: "FL300", hPa: 300 }, { name: "FL240", hPa: 400 }, { name: "FL180", hPa: 500 }];
export const CATEGORIES = ["none", "low", "medium", "high"];

/// 0 none, 1 low, 2 medium, 3 high: the steps of the app. `null` without data.
export const category = value => value === null ? null : value >= 0.75 ? 3 : value >= 0.5 ? 2 : value >= 0.25 ? 1 : 0;

/// The first channel of an 8-bit RGB PNG without its header row. Read by hand: private browsing adds noise to pixels read from a canvas.
async function decode(buffer) {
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
  const header = new DataView(out.buffer, 0, 8), min = header.getFloat32(0, true), max = header.getFloat32(4, true);
  return { bytes: Uint8Array.from({ length: NODES * NODES }, (_, i) => out[stride + i * 3]), min, step: (max - min) / 254 };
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

/// One forecast hour at one level. `load` brings the tiles of the places in, `value` reads what is there: `undefined` where the tile is not loaded.
export function field(run, frame, hPa) {
  const path = ({ row, column }) => `${stamp(run)}/${stamp(frame)}/${hPa}/3/${row}/${column}.png`;
  return {
    async load(places) {
      const paths = new Set(places.map(({ lat, lon }) => path(locate(lat, lon))));
      await Promise.all([...paths].map(tile => {
        if (!loading.has(tile)) {
          loading.set(tile, get(`${ROOT}hazards/v1/${tile}`).then(response => response.arrayBuffer()).then(decode).then(result => loaded.set(tile, result)));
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
