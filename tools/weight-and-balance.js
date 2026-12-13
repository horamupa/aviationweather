// Weight and balance calculator: the method of PilotCore's WeightBalanceCalculator, in the browser.
// Pure functions first, so node can import and test them; the page code runs only with a document.

import { AIRCRAFT, variantOf } from "./weight-and-balance-aircraft.js";

/** Absorbs float error at a CG limit. */
const TOLERANCE = 1e-9;
/** Absorbs unit conversion of typed fuel, in the units of the data; it is not a margin. */
const WEIGHT_TOLERANCE = 0.05;

const KG_PER_LB = 0.45359237;
const M_PER_IN = 0.0254;
const L_PER_GAL = 3.785411784;

/** The arm of `line` (weight-arm point pairs) at `weight`; null outside it. `orLess`: the lowest point holds below it. */
function armOn(line, weight, orLess) {
  const sorted = [...line].sort((a, b) => a[0] - b[0]);
  const first = sorted[0], last = sorted[sorted.length - 1];
  if (!first || weight > last[0] + WEIGHT_TOLERANCE) return null;
  if (weight < first[0] - WEIGHT_TOLERANCE) return orLess ? first[1] : null;
  const w = Math.min(Math.max(weight, first[0]), last[0]);
  const upper = sorted.findIndex((p) => p[0] >= w);
  if (upper <= 0) return first[1];
  const lo = sorted[upper - 1], hi = sorted[upper];
  return lo[1] + (hi[1] - lo[1]) * (w - lo[0]) / (hi[0] - lo[0]);
}

/** Forward and aft limits at `weight`, read between the points around it; null outside the table. */
export function limitsAt(envelope, weight) {
  const forward = armOn(envelope.forward, weight, envelope.orLess);
  const aft = armOn(envelope.aft, weight, envelope.orLess);
  return forward === null || aft === null ? null : { forward, aft };
}

/** "within", "forward" or "aft" with the limit, "zone" for a landing in a no-landing zone, or "outside" the table. */
export function check(envelope, weight, arm, landing = false) {
  const limits = Number.isFinite(arm) ? limitsAt(envelope, weight) : null;
  if (!limits) return { kind: "outside" };
  if (arm < limits.forward - TOLERANCE) return { kind: "forward", limit: limits.forward };
  if (arm > limits.aft + TOLERANCE) return { kind: "aft", limit: limits.aft };
  const zone = landing && envelope.landingForward && armOn(envelope.landingForward, weight, false);
  if (zone && arm < zone - TOLERANCE) return { kind: "zone", limit: zone };
  return { kind: "within" };
}

/** Envelope rows {weight, forwardArm, aftArm}, the form of the app and of the POH, as forward and aft lines. */
export function envelopeFromRows(rows, orLess = false) {
  return { forward: rows.map((r) => [r.weight, r.forwardArm]), aft: rows.map((r) => [r.weight, r.aftArm]), orLess };
}

/** Every weight where a line bends, with both limits there: the table a POH prints. */
export function envelopeRows(envelope) {
  const weights = [...new Set([...envelope.forward, ...envelope.aft].map((p) => p[0]))].sort((a, b) => a - b);
  return weights.map((w) => ({ weight: w, ...limitsAt(envelope, w) }));
}

function isValid(config) {
  const env = config.envelope;
  const lines = [env.forward, env.aft];
  const numbers = [config.emptyWeight, config.emptyArm, config.maxTakeoff, config.maxLanding, config.maxZeroFuel, config.fuelArm]
    .concat(config.stations.flatMap((s) => [s.arm, s.max]), lines.flat(2))
    .filter((n) => n !== undefined && n !== null);
  return numbers.every(Number.isFinite)
    && config.emptyWeight > 0 && config.maxTakeoff > 0
    && lines.every((l) => l.length >= (env.orLess ? 1 : 2) && new Set(l.map((p) => p[0])).size === l.length)
    && envelopeRows(env).every((r) => r.forward === undefined || r.forward <= r.aft);
}

/**
 * Zero fuel: the empty aircraft and the stations. Takeoff: plus the fuel at takeoff, at the fuel arm.
 * Landing: takeoff less the trip fuel. Weights in the units of the config; a station missing in `load.weights` carries 0.
 * Returns { error: "config" | "negative" | "trip" } when there is nothing to calculate.
 */
export function calculate(config, load) {
  if (!isValid(config)) return { error: "config" };
  const loads = config.stations.map((_, i) => load.weights[i] ?? 0);
  if (![...loads, load.takeoffFuel, load.tripFuel].every((w) => Number.isFinite(w) && w >= 0)) return { error: "negative" };
  if (load.tripFuel > load.takeoffFuel) return { error: "trip" };

  let weight = config.emptyWeight;
  let moment = config.emptyWeight * config.emptyArm;
  config.stations.forEach((s, i) => {
    weight += loads[i];
    if (loads[i]) moment += loads[i] * s.arm;
  });
  const point = (fuel, limit, landing) => {
    const total = weight + fuel;
    const arm = (moment + (fuel ? fuel * config.fuelArm : 0)) / total;
    const over = limit !== undefined && limit !== null && total > limit + WEIGHT_TOLERANCE;
    const envelope = check(config.envelope, total, arm, landing);
    return { weight: total, arm, limit, over, envelope, within: !over && envelope.kind === "within" };
  };
  const overloaded = config.stations.flatMap((s, i) => (s.max !== undefined && loads[i] > s.max + TOLERANCE ? [i] : []));
  const combinedOver = (config.combined ?? []).filter((c) =>
    c.names.reduce((sum, name) => sum + (loads[config.stations.findIndex((s) => s.name === name)] ?? 0), 0) > c.max + TOLERANCE);
  const result = {
    zeroFuel: point(0, config.maxZeroFuel),
    takeoff: point(load.takeoffFuel, config.maxTakeoff),
    landing: point(load.takeoffFuel - load.tripFuel, config.maxLanding ?? config.maxTakeoff, true),
    overloaded,
    combinedOver,
  };
  result.within = !overloaded.length && !combinedOver.length && [result.zeroFuel, result.takeoff, result.landing].every((p) => p.within);
  return result;
}

// Units

const UNITS = {
  "lb-in": { weight: "lb", arm: "in", volume: "US gal", density: "lb/US gal", w: "lb", a: "in", v: "gal", armDigits: 2, density0: 6 },
  "kg-m": { weight: "kg", arm: "m", volume: "L", density: "kg/L", w: "kg", a: "m", v: "L", armDigits: 3, density0: 0.719 },
};
const OTHER = { slug: "", name: "Other aircraft", units: "lb-in", variants: [{ name: "" }] };

/** Factor from `from` units to `to` units for a weight, an arm, a volume and a fuel density. */
function factors(from, to) {
  if (from === to) return { w: 1, a: 1, v: 1, d: 1 };
  const toKg = from === "lb-in";
  return {
    w: toKg ? KG_PER_LB : 1 / KG_PER_LB,
    a: toKg ? M_PER_IN : 1 / M_PER_IN,
    v: toKg ? L_PER_GAL : 1 / L_PER_GAL,
    d: toKg ? KG_PER_LB / L_PER_GAL : L_PER_GAL / KG_PER_LB,
  };
}

/** A preset value in `units`: the sheet's own figure when it prints one, otherwise converted. */
function inUnits(value, kind, model, units) {
  if (value === undefined || value === null) return undefined;
  const key = UNITS[units][kind];
  if (typeof value === "object") {
    if (value[key] !== undefined) return value[key];
    const [other] = Object.values(value);
    return other * factors(units === "lb-in" ? "kg-m" : "lb-in", units)[kind];
  }
  return value * factors(model.units, units)[kind];
}

/** A model's variant with every number in `units`. */
export function presetIn(model, index, units) {
  const v = variantOf(model, index);
  const w = (x) => inUnits(x, "w", model, units), a = (x) => inUnits(x, "a", model, units);
  const line = (l) => l && l.map((pt) => [w(pt[0]), a(pt[1])]);
  return {
    ...v,
    maxRamp: w(v.maxRamp), maxTakeoff: w(v.maxTakeoff), maxLanding: w(v.maxLanding), maxZeroFuel: w(v.maxZeroFuel),
    envelope: { forward: line(v.envelope.forward), aft: line(v.envelope.aft), orLess: !!v.envelope.orLess, landingForward: line(v.envelope.landingForward) },
    stations: v.stations.map((s) => ({ name: s.name, arm: a(s.arm), range: s.range && s.range.map(a), max: w(s.max) })),
    combined: v.combined.map((c) => ({ names: c.names, max: w(c.max) })),
    fuelArm: a(v.fuelArm),
    usable: inUnits(v.usable, "v", model, units),
  };
}

// Text

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** "2,550" or "47.3": up to `digits` decimals, no trailing zeros. */
export function fmt(x, digits = 1) {
  return x.toLocaleString("en-US", { maximumFractionDigits: digits });
}
const armText = (x, units) => fmt(x, UNITS[units].armDigits);
const fixed = (x, units) => x.toFixed(UNITS[units].armDigits);

function input(id, label, attrs = "") {
  return `<input id="${id}" type="number" inputmode="decimal" step="any" min="0" aria-label="${esc(label)}" ${attrs}>`;
}

/** The load part of the form for a model ("" = other aircraft) in `units`; `count` sizes the rows of other aircraft. */
export function renderForm(slug, variant, units, count = { stations: 4, rows: 3 }) {
  const u = UNITS[units];
  const model = AIRCRAFT.find((m) => m.slug === slug);
  const p = model && presetIn(model, variant, units);
  const rows = [];
  const row = (name, arm, weight, note = "") =>
    rows.push(`<div class="wb-row"><div class="wb-name">${name}</div><div>${arm}</div><div>${weight}</div><div class="wb-note">${note}</div></div>`);

  row(`<b>Empty aircraft</b><small>From its weight and balance record. Arm = moment ÷ weight.</small>`,
    input("empty-a", `Empty aircraft arm, ${u.arm}`, `placeholder="arm"`),
    input("empty-w", `Empty weight, ${u.weight}`, `placeholder="weight"`));

  if (p) {
    p.stations.forEach((s, i) => {
      const label = `${s.name} arm, ${u.arm}`;
      const arm = s.arm !== undefined
        ? `<span class="wb-fixed">${armText(s.arm, units)}</span>`
        : input(`s${i}-a`, label, `placeholder="${s.range ? `${armText(s.range[0], units)}–${armText(s.range[1], units)}` : "from POH"}"`);
      row(`<b>${esc(s.name)}</b>`, arm, input(`s${i}-w`, `${s.name} weight, ${u.weight}`, `placeholder="0"`),
        s.max !== undefined ? `max ${fmt(s.max)} ${u.weight}` : "");
    });
  } else {
    const names = ["Front seats", "Rear seats", "Baggage 1", "Baggage 2"];
    for (let i = 0; i < count.stations; i++) {
      row(`<input id="s${i}-n" type="text" class="wb-text" aria-label="Station ${i + 1} name" placeholder="Station ${i + 1}" value="${esc(names[i] ?? "")}">`,
        input(`s${i}-a`, `Station ${i + 1} arm, ${u.arm}`, `placeholder="arm"`),
        input(`s${i}-w`, `Station ${i + 1} weight, ${u.weight}`, `placeholder="0"`),
        input(`s${i}-m`, `Station ${i + 1} maximum, ${u.weight}`, `placeholder="max"`));
    }
  }

  const fuelArm = p && p.fuelArm !== undefined
    ? `<span class="wb-fixed">${armText(p.fuelArm, units)}</span>`
    : input("fuel-a", `Fuel arm, ${u.arm}`, `placeholder="${p ? "from POH" : "arm"}"`);
  row(`<b>Fuel at takeoff, ${u.volume}</b>`, fuelArm, input("fuel-v", `Fuel at takeoff, ${u.volume}`, `placeholder="0"`),
    p && p.usable !== undefined ? `usable ${fmt(p.usable)} ${u.volume}` : "");
  row(`<b>Trip fuel, ${u.volume}</b>`, "", input("trip-v", `Trip fuel, ${u.volume}`, `placeholder="0"`));

  const head = `<div class="wb-row wb-head" aria-hidden="true"><div></div><div>Arm, ${u.arm}</div><div>Weight, ${u.weight}</div><div></div></div>`;
  const more = p ? "" : `<button type="button" class="wb-add" id="add-station">Add a station</button>`;
  const density = `<p class="wb-density"><label for="density">Fuel weighs</label>${input("density", `Fuel density, ${u.density}`, `value="${u.density0}"`)}<span>${u.density}</span></p>`;
  return head + rows.join("") + more + density + renderLimits(p, units, count.rows);
}

/** Maximum weights (editable) and the CG limits: the sheet's for a preset, typed rows for other aircraft. */
function renderLimits(p, units, rowCount) {
  const u = UNITS[units];
  const value = (x) => (x !== undefined ? `value="${+x.toFixed(2)}"` : "");
  const weights = `<div class="wb-max">
    <div><label for="max-to">Max takeoff, ${u.weight}</label>${input("max-to", "Maximum takeoff weight", value(p?.maxTakeoff))}</div>
    <div><label for="max-ldg">Max landing, ${u.weight}</label>${input("max-ldg", "Maximum landing weight", `${value(p?.maxLanding)} placeholder="as takeoff"`)}</div>
    <div><label for="max-zf">Max zero fuel, ${u.weight}</label>${input("max-zf", "Maximum zero fuel weight", `${value(p?.maxZeroFuel)} placeholder="none"`)}</div>
  </div>`;
  let table;
  if (p) {
    table = `<table class="wb-env"><thead><tr><th scope="col">Weight, ${u.weight}</th><th scope="col">Forward, ${u.arm}</th><th scope="col">Aft, ${u.arm}</th></tr></thead><tbody>${
      envelopeRows(p.envelope).map((r, i) => `<tr><td>${fmt(r.weight)}${i === 0 && p.envelope.orLess ? " or less" : ""}</td><td>${fixed(r.forward, units)}</td><td>${fixed(r.aft, units)}</td></tr>`).join("")
    }</tbody></table>`;
  } else {
    const cells = [];
    for (let i = 0; i < rowCount; i++) {
      cells.push(`<tr><td>${input(`e${i}-w`, `Row ${i + 1} weight, ${u.weight}`)}</td><td>${input(`e${i}-f`, `Row ${i + 1} forward limit, ${u.arm}`)}</td><td>${input(`e${i}-r`, `Row ${i + 1} aft limit, ${u.arm}`)}</td></tr>`);
    }
    table = `<table class="wb-env wb-env-edit"><thead><tr><th scope="col">Weight, ${u.weight}</th><th scope="col">Forward, ${u.arm}</th><th scope="col">Aft, ${u.arm}</th></tr></thead><tbody>${cells.join("")}</tbody></table>
      <button type="button" class="wb-add" id="add-row">Add a row</button>`;
  }
  const notes = p ? p.notes.map((n) => `<p class="wb-note">${esc(n)}</p>`).join("") : "";
  return `<details class="wb-limits" id="wb-limits"${p ? "" : " open"}><summary>CG limits and maximum weights</summary>${weights}${table}${notes}</details>`;
}

/** The aircraft, version and units pickers. */
export function renderPicker(slug, variant, units) {
  const model = AIRCRAFT.find((m) => m.slug === slug) ?? OTHER;
  const option = (value, text, on) => `<option value="${esc(value)}"${on ? " selected" : ""}>${esc(text)}</option>`;
  const models = AIRCRAFT.map((m) => option(m.slug, m.title ?? m.name, m.slug === slug)).join("") + option("", OTHER.name, !model.slug);
  const variants = model.variants.map((v, i) => option(i, v.name, i === variant)).join("");
  return `<div class="wb-pick">
    <div><label for="model">Aircraft</label><select id="model">${models}</select></div>
    <div${model.variants.length < 2 ? " hidden" : ""}><label for="variant">Version</label><select id="variant">${variants}</select></div>
    <div><label for="units">Units</label><select id="units">${option("lb-in", "lb and in", units === "lb-in")}${option("kg-m", "kg and m", units === "kg-m")}</select></div>
    <a class="wb-page" id="wb-page" hidden></a>
  </div>`;
}

/** The envelope with the three points, as SVG markup. Points: [{ weight, arm, within, label }]. */
export function chartSVG(envelope, maxTakeoff, maxLanding, points = [], units = "lb-in") {
  const W = 640, H = 400, L = 74, R = 20, T = 24, B = 56;
  const rows = envelopeRows(envelope).filter((r) => r.forward !== undefined);
  if (!rows.length) return `<svg class="wb-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="CG envelope"></svg>`;
  const ws = rows.map((r) => r.weight).concat(points.map((p) => p.weight));
  const arms = rows.flatMap((r) => [r.forward, r.aft]).concat(points.map((p) => p.arm));
  let wLow = Math.min(...ws), wHigh = Math.max(...ws, maxTakeoff ?? 0);
  if (envelope.orLess) wLow -= (wHigh - wLow) * 0.25;
  const wPad = (wHigh - wLow) * 0.06 || 1;
  wLow -= wPad; wHigh += wPad;
  let aLow = Math.min(...arms), aHigh = Math.max(...arms);
  const aPad = (aHigh - aLow) * 0.12 || 0.1;
  aLow -= aPad; aHigh += aPad;
  const x = (a) => L + (a - aLow) / (aHigh - aLow) * (W - L - R);
  const y = (w) => T + (wHigh - w) / (wHigh - wLow) * (H - T - B);
  const n = (v) => v.toFixed(1);

  const top = rows[rows.length - 1].weight;
  const bottom = envelope.orLess ? wLow : rows[0].weight;
  const ladder = [...new Set([bottom, ...rows.map((r) => r.weight)])].filter((w) => w >= bottom).sort((a, b) => a - b);
  const at = (w) => limitsAt(envelope, Math.max(w, rows[0].weight));
  const outline = ladder.map((w) => `${n(x(at(w).forward))},${n(y(w))}`)
    .concat([...ladder].reverse().map((w) => `${n(x(at(w).aft))},${n(y(w))}`));
  // "Or less" has no lower edge: the outline stays open at the bottom.
  const shape = outline.join(" "), edge = (envelope.orLess ? outline : [...outline, outline[0]]).join(" ");

  const ticks = (lo, hi) => {
    const raw = (hi - lo) / 5, mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw);
    const out = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(+v.toFixed(6));
    return out;
  };
  const grid = ticks(wLow, wHigh).map((w) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${n(y(w))}" y2="${n(y(w))}"/><text class="tick" x="${L - 8}" y="${n(y(w) + 4)}" text-anchor="end">${fmt(w, 0)}</text>`)
    .concat(ticks(aLow, aHigh).map((a) => `<line class="grid" y1="${T}" y2="${H - B}" x1="${n(x(a))}" x2="${n(x(a))}"/><text class="tick" y="${H - B + 22}" x="${n(x(a))}" text-anchor="middle">${fmt(a, 3)}</text>`));
  // Takeoff labelled at the right, landing at the left, so the two never overlap.
  const limitLine = (w, text, left) => (w && w < top + WEIGHT_TOLERANCE
    ? `<line class="limit" x1="${L}" x2="${W - R}" y1="${n(y(w))}" y2="${n(y(w))}"/><text class="tick" x="${left ? L + 6 : W - R - 4}" y="${n(y(w) - 6)}" text-anchor="${left ? "start" : "end"}">${text}</text>` : "");
  const zone = envelope.landingForward ? `<polyline class="zone" points="${envelope.landingForward.map((pt) => `${n(x(pt[1]))},${n(y(pt[0]))}`).join(" ")}"/>` : "";

  const path = points.length ? `<polyline class="burn" points="${points.map((p) => `${n(x(p.arm))},${n(y(p.weight))}`).join(" ")}"/>` : "";
  const marks = points.map((p) => `<g class="pt${p.within ? "" : " out"}"><circle cx="${n(x(p.arm))}" cy="${n(y(p.weight))}" r="6"/><text x="${n(x(p.arm) + 10)}" y="${n(y(p.weight) + 5)}">${p.label}</text></g>`).join("");
  const u = UNITS[units];
  return `<svg class="wb-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="CG envelope: weight against CG arm">
    ${grid.join("")}<polygon class="env" points="${shape}"/><polyline class="edge" points="${edge}"/>${zone}
    ${limitLine(maxLanding !== maxTakeoff ? maxLanding : undefined, "max landing", true)}${limitLine(maxTakeoff, "max takeoff")}
    ${path}${marks}
    <text class="axis" x="${(L + W - R) / 2}" y="${H - 8}" text-anchor="middle">CG, ${u.arm} aft of datum</text>
    <text class="axis" x="14" y="${(T + H - B) / 2}" text-anchor="middle" transform="rotate(-90 14 ${(T + H - B) / 2})">Weight, ${u.weight}</text>
  </svg>`;
}

// Page

function start() {
  const main = document.querySelector("main[data-model]");
  const pageSlug = main.dataset.model;
  const $ = (id) => document.getElementById(id);
  const modelSelect = $("model"), variantSelect = $("variant"), unitsSelect = $("units");
  const formBox = $("wb-form"), status = $("wb-status"), chartBox = $("wb-chart-box"), pageLink = $("wb-page");

  const key = (slug) => `wb:${slug || "other"}`;
  const load = (slug) => {
    const model = AIRCRAFT.find((m) => m.slug === slug);
    try {
      const saved = JSON.parse(localStorage.getItem(key(slug)));
      if (saved && UNITS[saved.units]) return saved;
    } catch {}
    return { variant: 0, units: (model ?? OTHER).units, values: {}, count: { stations: 4, rows: 3 } };
  };
  let slug = pageSlug;
  let state = load(slug);
  let openLimits = !slug;

  const save = () => { try { localStorage.setItem(key(slug), JSON.stringify(state)); } catch {} };

  function render() {
    const model = AIRCRAFT.find((m) => m.slug === slug);
    modelSelect.value = slug;
    variantSelect.innerHTML = (model ?? OTHER).variants.map((v, i) => `<option value="${i}">${esc(v.name)}</option>`).join("");
    variantSelect.value = String(state.variant);
    variantSelect.closest("div").hidden = !model || model.variants.length < 2;
    unitsSelect.value = state.units;
    formBox.innerHTML = renderForm(slug, state.variant, state.units, state.count);
    $("wb-limits").open = openLimits;
    for (const id of Object.keys(state.values)) {
      const value = state.values[id];
      const el = $(id);
      if (el) el.value = value;
    }
    pageLink.hidden = !model || slug === pageSlug;
    if (model) {
      pageLink.href = `/tools/weight-and-balance/${model.slug}.html`;
      pageLink.textContent = `Open the ${model.name} page`;
    }
    update();
  }

  const number = (id) => {
    const el = $(id);
    if (!el || el.value.trim() === "") return undefined;
    const v = Number(el.value);
    return Number.isFinite(v) ? v : NaN;
  };

  function readConfig() {
    const model = AIRCRAFT.find((m) => m.slug === slug);
    const u = UNITS[state.units];
    const missing = [];
    const p = model && presetIn(model, state.variant, state.units);
    const stations = p
      ? p.stations.map((s, i) => ({ name: s.name, arm: s.arm ?? number(`s${i}-a`), max: s.max }))
      : Array.from({ length: state.count.stations }, (_, i) => ({
        name: $(`s${i}-n`).value.trim() || `Station ${i + 1}`, arm: number(`s${i}-a`), max: number(`s${i}-m`),
      }));
    const weights = stations.map((_, i) => number(`s${i}-w`) ?? 0);
    const density = number("density") ?? u.density0;
    const takeoffFuel = (number("fuel-v") ?? 0) * density;
    const tripFuel = (number("trip-v") ?? 0) * density;
    const fuelArm = p?.fuelArm ?? number("fuel-a");

    let envelope = p?.envelope;
    if (!p) {
      const rows = [];
      for (let i = 0; i < state.count.rows; i++) {
        const r = { weight: number(`e${i}-w`), forwardArm: number(`e${i}-f`), aftArm: number(`e${i}-r`) };
        if ([r.weight, r.forwardArm, r.aftArm].every((v) => v !== undefined)) rows.push(r);
      }
      envelope = envelopeFromRows(rows);
    }
    const config = {
      emptyWeight: number("empty-w"), emptyArm: number("empty-a"),
      maxTakeoff: number("max-to"), maxLanding: number("max-ldg"), maxZeroFuel: number("max-zf"),
      stations: stations.map((s, i) => ({ ...s, arm: weights[i] ? s.arm : s.arm ?? 0 })),
      combined: p?.combined ?? [], fuelArm, envelope,
    };
    if (config.emptyWeight === undefined) missing.push("the empty weight");
    if (config.emptyArm === undefined) missing.push("the empty aircraft arm");
    stations.forEach((s, i) => { if (weights[i] && s.arm === undefined) missing.push(`the ${s.name.toLowerCase()} arm`); });
    if (takeoffFuel && fuelArm === undefined) missing.push("the fuel arm");
    if (config.maxTakeoff === undefined) missing.push("the maximum takeoff weight");
    if (envelope.forward.length < 2 && !envelope.orLess) missing.push("at least two rows of CG limits");
    return { config, load: { weights, takeoffFuel, tripFuel }, missing, units: state.units };
  }

  const reason = (p, name, units, envelope) => {
    const u = UNITS[units];
    if (p.over) return `Over the maximum ${name} weight of ${fmt(p.limit)} ${u.weight} by ${fmt(p.weight - p.limit)} ${u.weight}`;
    switch (p.envelope.kind) {
      case "forward": return `Forward of the ${fixed(p.envelope.limit, units)} ${u.arm} limit`;
      case "aft": return `Aft of the ${fixed(p.envelope.limit, units)} ${u.arm} limit`;
      case "zone": return `In the no-landing zone, forward of ${fixed(p.envelope.limit, units)} ${u.arm}`;
      case "outside": return p.weight < Math.min(...envelope.forward.map((q) => q[0]))
        ? "Under the lowest weight of the CG limits: check the POH chart"
        : "Over the highest weight of the CG limits";
      default: return "Within limits";
    }
  };

  function update() {
    const { config, load: carried, missing, units } = readConfig();
    const u = UNITS[units];
    const cells = ["zf", "to", "ldg"];
    const empty = () => cells.forEach((c) => { $(`${c}-w`).textContent = "–"; $(`${c}-cg`).textContent = "–"; $(`${c}-s`).textContent = ""; $(`row-${c}`).className = ""; });
    const drawEnvelope = () => {
      chartBox.innerHTML = config.envelope.forward.length >= 2 ? chartSVG(config.envelope, config.maxTakeoff, config.maxLanding ?? config.maxTakeoff, [], units) : "";
    };
    if (missing.length) {
      empty(); drawEnvelope();
      status.textContent = `Type ${missing.slice(0, 2).join(" and ")}.`;
      status.className = "wb-status";
      return;
    }
    const r = calculate(config, carried);
    if (r.error) {
      empty(); drawEnvelope();
      status.textContent = {
        trip: "The trip fuel is more than the fuel at takeoff.",
        negative: "A weight is not a number above 0.",
        config: "Check the CG limits: each row needs its own weight, and the forward limit forward of the aft one.",
      }[r.error];
      status.className = "wb-status out";
      return;
    }
    const points = [
      { p: r.zeroFuel, c: "zf", name: "zero fuel", label: "ZF" },
      { p: r.takeoff, c: "to", name: "takeoff", label: "TO" },
      { p: r.landing, c: "ldg", name: "landing", label: "LDG" },
    ];
    for (const { p, c, name } of points) {
      $(`${c}-w`).textContent = `${fmt(p.weight)} ${u.weight}`;
      $(`${c}-cg`).textContent = `${fixed(p.arm, units)} ${u.arm}`;
      $(`${c}-s`).textContent = reason(p, name, units, config.envelope);
      $(`row-${c}`).className = p.within ? "ok" : "out";
    }
    const issues = r.overloaded.map((i) => `${config.stations[i].name} is over its ${fmt(config.stations[i].max)} ${u.weight} limit.`)
      .concat(r.combinedOver.map((c) => `${c.names.join(" and ")} together are over ${fmt(c.max)} ${u.weight}.`));
    // One sentence per reason: "Zero fuel and takeoff: under the lowest weight of the CG limits."
    const byReason = new Map();
    for (const { p, name } of points.filter((pt) => !pt.p.within)) {
      const why = reason(p, name, units, config.envelope);
      byReason.set(why, [...(byReason.get(why) ?? []), name]);
    }
    const failed = Array.from(byReason.keys(), (why) => {
      const names = byReason.get(why);
      const who = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
      return `${who[0].toUpperCase()}${who.slice(1)}: ${why[0].toLowerCase()}${why.slice(1)}.`;
    });
    status.textContent = r.within ? "Within limits at zero fuel, takeoff and landing." : ["Out of limits.", ...failed, ...issues].join(" ");
    status.className = `wb-status ${r.within ? "ok" : "out"}`;
    chartBox.innerHTML = chartSVG(config.envelope, config.maxTakeoff, config.maxLanding ?? config.maxTakeoff,
      points.map((pt) => ({ ...pt.p, label: pt.label })), units);
  }

  // A typed value's kind, for a change of units: weight, arm, volume or density.
  const kindOf = (id) => (id === "density" ? "d" : /-(v)$/.test(id) ? "v" : /-(a|f|r)$/.test(id) ? "a" : /-(w|m)$|^max-/.test(id) ? "w" : null);

  formBox.addEventListener("input", (e) => {
    if (!e.target.id) return;
    state.values[e.target.id] = e.target.value;
    save();
    update();
  });
  formBox.addEventListener("toggle", (e) => { if (e.target.id === "wb-limits") openLimits = e.target.open; }, true);
  formBox.addEventListener("click", (e) => {
    if (e.target.id === "add-station") state.count.stations++;
    else if (e.target.id === "add-row") state.count.rows++;
    else return;
    save();
    render();
  });
  const resetMaxWeights = () => { if (slug) for (const id of ["max-to", "max-ldg", "max-zf"]) delete state.values[id]; };
  modelSelect.addEventListener("change", () => {
    slug = modelSelect.value;
    state = load(slug);
    openLimits = !slug;
    render();
  });
  variantSelect.addEventListener("change", () => {
    state.variant = Number(variantSelect.value);
    resetMaxWeights();
    save();
    render();
  });
  unitsSelect.addEventListener("change", () => {
    const f = factors(state.units, unitsSelect.value);
    for (const id of Object.keys(state.values)) {
      const value = state.values[id];
      const kind = kindOf(id);
      const digits = { w: 2, a: unitsSelect.value === "kg-m" ? 5 : 3, v: 2, d: 4 }[kind];
      if (kind && value.trim() !== "" && Number.isFinite(Number(value))) state.values[id] = String(+(Number(value) * f[kind]).toFixed(digits));
    }
    resetMaxWeights();
    state.units = unitsSelect.value;
    save();
    render();
  });

  render();
}

if (typeof document !== "undefined") start();
