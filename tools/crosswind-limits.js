// Crosswind limits: the check on the type pages (#xw) and the search on the hub (#xl-search).
// Pure functions first, so node can import them and write the static pages; the page code runs only with a document.

import { RECORDS, TYPES } from "./crosswind-limits-data.js";
import { components, crosswindShown, fromEitherSide, headwindShown, metarWind, parseWind, ranked, runway } from "./runway-wind.js";

// MARK: Figures

export const fullName = ({ maker, name }) => `${maker} ${name}`;
export const typeOf = slug => TYPES.find(type => type.slug === slug);
export const versionsOf = slug => RECORDS.filter(record => record.type === slug);

const FLAPS = { UP: "with flaps UP", "10°": "with flaps 10°", FULL: "with full flaps" };
const phaseWord = { takeoff: "takeoff", landing: "landing" };

/// Every published figure for a version in a phase, the chosen one first. Empty when it is only in the FCOM.
/// `phrase` completes "1.1 kt above the …".
export function figuresFor(record, { phase, flaps, surface }) {
  const type = typeOf(record.type), kt = record.kt ?? record[phase];
  if (record.flaps) {
    return Object.entries(record.flaps[phase]).sort(([a], [b]) => (b === flaps) - (a === flaps))
      .map(([key, kt]) => ({ kt, gust: null, status: record.status, where: FLAPS[key], short: `flaps ${key}`, phrase: `${kt} kt demonstrated ${FLAPS[key]}` }))
      .filter(({ kt }, i, all) => i === 0 || kt !== all[0].kt);
  }
  const surfaces = phase === "landing" ? type.surfaces ?? [] : [];
  const conditions = surfaces.map(({ key, kt, status, where }) => ({
    key, kt, gust: null, status, where, short: status === "guideline" ? `guideline, ${key}` : where.replace("at ", ""),
    phrase: status === "guideline" ? `${kt} kt Boeing landing guideline ${where}` : `${kt} kt landing limit ${where}`,
  }));
  const chosen = conditions.find(({ key }) => key === surface) ?? (record.status === "limit" ? conditions[0] : undefined);
  const others = conditions.filter(({ key, kt }) => key === conditions[0].key && kt !== chosen?.kt);
  if (record.status === "limit") return kt === undefined ? [] : [chosen, ...others];
  if (chosen && surface !== "dry") return [chosen, ...others];
  const split = record.kt === undefined;
  const own = {
    kt, gust: record.gust ?? null, status: record.status, where: split ? `for ${phaseWord[phase]}` : "", short: record.status,
    phrase: record.status === "flight test" ? `${kt} kt flown in the flight tests` : `${kt} kt demonstrated${split ? ` for ${phaseWord[phase]}` : ""}`,
  };
  return chosen ? [chosen, own] : [own, ...others];
}

// MARK: Check

const knots = value => value.toFixed(1);
const compared = (shown, kt, phrase) => {
  const gap = Math.round((shown - kt) * 10) / 10;
  return gap === 0 ? `equal to the ${phrase}` : `${knots(Math.abs(gap))} kt ${gap > 0 ? "above" : "below"} the ${phrase}`;
};

/// The wind on a runway against the figures of a version. `heading` and `wind` are in the same north.
export function check({ record, phase, flaps, surface, heading, wind, limit = null }) {
  const figures = figuresFor(record, { phase, flaps, surface }), [figure, ...others] = figures;
  const steady = components(heading, wind, wind.speed), cross = crosswindShown(steady.cross);
  const gust = wind.gust === null ? null : crosswindShown(components(heading, wind, wind.gust).cross);
  const worst = gust ?? cross, head = headwindShown(steady.head), inGusts = gust === null ? "" : " in the gusts";
  const lines = [];
  if (figure?.gust && gust !== null) {
    lines.push(`${knots(cross)} kt steady: ${compared(cross, figure.kt, figure.phrase)}.`);
    lines.push(`${knots(gust)} kt in the gusts: ${compared(gust, figure.gust, figure.status === "flight test" ? `${figure.gust} kt gusts met in the flight tests` : `${figure.gust} kt published for gusts`)}.`);
  } else if (figure) {
    lines.push(`${knots(worst)} kt${inGusts}: ${figures.map(({ kt, phrase }) => compared(worst, kt, phrase)).join(", ")}.`);
  } else lines.push(`${knots(worst)} kt${inGusts}. The ${phaseWord[phase]} figure for this aircraft is in your FCOM.`);
  if (limit !== null) lines.push(`${knots(worst)} kt is ${compared(worst, limit, `${limit} kt you set as your own limit`)}.`);
  return {
    figure, others, cross, gust, head, limit, lines,
    isOver: Boolean(figure) && (figure.gust && gust !== null ? cross > figure.kt || gust > figure.gust : worst > figure.kt) || limit !== null && worst > limit,
    side: !wind.speed ? "calm" : fromEitherSide(heading, wind) ? "from either side" : cross === 0 ? "straight down the runway" : steady.cross > 0 ? "from the right" : "from the left",
    crossText: `${knots(cross)}${gust === null ? "" : ` G ${knots(gust)}`} kt`,
    headText: `${head < 0 ? "Tailwind" : "Headwind"} ${knots(Math.abs(head))} kt`,
  };
}

/// "Cessna 172S …, landing, flaps FULL: 15 kt demonstrated …. Runway 27, wind 310/18G25: …"
export function summary({ record, phase, runwayText, windText }, result) {
  const figure = result.figure ? `${result.figure.phrase}${result.figure.gust ? `, gusts ${result.figure.gust} kt` : ""}` : `${phase} figure in the FCOM`;
  return `${fullName(record)}, ${phase}: ${figure}. Runway ${runwayText}, wind ${windText}: crosswind ${result.crossText} ${result.side}. ${result.lines.join(" ")}`;
}

// MARK: Scale

const WIDTH = 360, LEFT = 14, UNIT = (WIDTH - 2 * LEFT) / 60;
const at = kt => LEFT + Math.min(kt, 60) * UNIT;
const label = (kt, y, text, name) => {
  const x = at(kt), anchor = x < 70 ? "start" : x > WIDTH - 70 ? "end" : "middle";
  return `<text class="${name}" x="${(anchor === "start" ? Math.max(LEFT, x - 12) : anchor === "end" ? Math.min(WIDTH - LEFT, x + 12) : x).toFixed(1)}" y="${y}" text-anchor="${anchor}">${text}</text>`;
};

/// 0 to 60 kt: the wind above the line, the published figures and the pilot's own limit below it. Only numbers and our own words go in.
export function scaleSVG({ figure, others, cross, gust, limit }) {
  const marks = [
    ...figure ? [{ kt: figure.kt, text: `${figure.kt} kt ${figure.short}`, name: "xw-main" }] : [],
    ...figure?.gust ? [{ kt: figure.gust, text: `${figure.gust} kt gusts`, name: "xw-other" }] : [],
    ...others.map(({ kt, short }) => ({ kt, text: `${kt} kt ${short}`, name: "xw-other" })),
    ...limit === null ? [] : [{ kt: limit, text: `${limit} kt your limit`, name: "xw-own" }],
  ];
  const isFree = kt => marks.every(mark => Math.abs(mark.kt - kt) > 2);
  const ticks = [0, 10, 20, 30, 40, 50, 60].map(kt => `<path class="xw-tick" d="M${at(kt).toFixed(1)} 40v8"/>${isFree(kt) ? `<text class="xw-num" x="${at(kt).toFixed(1)}" y="62" text-anchor="middle">${kt}</text>` : ""}`).join("");
  const wind = `<path class="xw-steady" d="M${at(0)} 34H${at(cross).toFixed(1)}"/>${gust === null ? "" : `<path class="xw-gust" d="M${at(cross).toFixed(1)} 34H${at(gust).toFixed(1)}"/>`}`;
  const windLabel = label(gust ?? cross, 18, gust === null ? `${knots(cross)} kt across` : `${knots(cross)} G ${knots(gust)} kt across`, "xw-wind");
  // The lines first: a label then covers the line of the next figure.
  const rows = marks.map(({ kt, name }, i) => `<path class="${name}" d="M${at(kt).toFixed(1)} 26V${72 + i * 20}"/>`).join("") + marks.map(({ kt, text, name }, i) => label(kt, 86 + i * 20, text, name)).join("");
  const spoken = `Crosswind ${gust === null ? knots(cross) : `${knots(cross)}, ${knots(gust)} in gusts`} knots. ${marks.map(({ text }) => text).join(", ")}.`;
  return `<svg class="xw-scale" viewBox="0 0 ${WIDTH} ${76 + marks.length * 20}" role="img" aria-label="${spoken}"><path class="xw-axis" d="M${at(0)} 40H${at(60)}"/>${ticks}${rows}${wind}${windLabel}</svg>`;
}

// MARK: Options of the form

const option = (value, text, isOn) => `<option value="${value}"${isOn ? " selected" : ""}>${text}</option>`;
export const typeOptions = slug => TYPES.map(type => option(type.slug, type.name, type.slug === slug)).join("");
export const versionOptions = (slug, id) => versionsOf(slug).map(record => option(record.id, record.name, record.id === id)).join("");
export const flapsOptions = (record, phase, flaps) => record.flaps ? Object.keys(record.flaps[phase]).map(key => option(key, key, key === flaps)).join("") : "";
export function surfaceOptions(record, phase, surface) {
  const { surfaces } = typeOf(record.type);
  if (!surfaces || phase !== "landing") return "";
  const own = record.status === "limit" ? "" : option("", "Demonstrated figure", !surface);
  return own + surfaces.map(({ key, label }) => option(key, record.status === "limit" ? label : `${label}: guideline`, key === surface)).join("");
}

/// Big figure over the result: "15 kt" and what it is.
export const figureText = figure => figure ? [`${figure.kt}${figure.gust ? ` G ${figure.gust}` : ""} kt`, [figure.status, figure.where].filter(Boolean).join(" ")] : ["See FCOM", "the figure is in your airline's manual"];

/// The label over the big figure: a flight test is not a figure published for crews.
export const figureName = figure => figure?.status === "flight test" ? "Flown in tests" : "Published figure";

// MARK: Check on a page

const $ = id => document.getElementById(id);
const OLD_MINUTES = 75;

async function startCheck() {
  const pageSlug = $("xw").dataset.type;
  let state = { slug: pageSlug, phase: "landing", flaps: "FULL", surface: "" };
  let field = null, report = null, isLive = false, isChecked = false, copied = "";
  const record = () => RECORDS.find(({ id }) => id === $("xw-version").value);

  function fillType(slug) {
    const { example } = typeOf(slug);
    $("xw-version").innerHTML = versionOptions(slug, example.record);
    state = { ...state, slug, surface: "" };
    fillChoices();
  }

  function fillChoices() {
    const version = record();
    if (version.flaps && !(state.flaps in version.flaps[state.phase])) state.flaps = state.phase === "landing" ? "FULL" : "UP";
    const flaps = flapsOptions(version, state.phase, state.flaps), surfaces = surfaceOptions(version, state.phase, state.surface);
    $("xw-flaps").innerHTML = flaps;
    $("xw-flaps").parentElement.hidden = !flaps;
    $("xw-surface").innerHTML = surfaces;
    $("xw-surface").parentElement.hidden = !surfaces;
    state.surface = $("xw-surface").value;
  }

  const age = () => Math.round((Date.now() - report.time) / 60000);

  /// The wind of the form. At an airport the runways are true: the METAR wind is too, a typed one is magnetic and is turned.
  function wind() {
    if (isLive) return report.wind;
    const typed = parseWind($("xw-wind").value);
    return typed && field && typed.from !== null ? { ...typed, from: typed.from + field.variation } : typed;
  }

  function render() {
    const now = wind(), target = runway($("xw-runway").value, field), limitBox = $("xw-limit");
    const limit = limitBox.value === "" || !limitBox.validity.valid ? null : limitBox.valueAsNumber;
    const isWaiting = field && !$("xw-wind").value.trim();
    $("xw-runway").ariaInvalid = String(!target);
    $("xw-wind").ariaInvalid = String(!now && !isWaiting);
    limitBox.ariaInvalid = String(!limitBox.validity.valid);
    $("xw-problem").textContent = !target ? "Type a runway such as 27 or 17L, or a heading such as 268."
      : isWaiting ? "" : !now ? "Type the wind as 310/18G25, 31018G25KT or VRB06KT."
      : !limitBox.validity.valid ? "Your limit is 0 to 60 kt." : "";
    const pages = typeOf(state.slug);
    $("xw-page").hidden = state.slug === pageSlug;
    $("xw-page").href = `/tools/crosswind-limits/${state.slug}.html`;
    $("xw-page").textContent = `All ${pages.name} crosswind figures`;
    renderAirport(now);

    const [figure] = figuresFor(record(), state), [big, about] = figureText(figure);
    $("xw-name").textContent = figureName(figure);
    $("xw-figure").textContent = big;
    $("xw-status").textContent = about;
    const isReady = Boolean(now && target);
    $("xw-result").hidden = !isReady;
    if (!isReady) { copied = ""; return; }
    const result = check({ record: record(), ...state, heading: target.heading, wind: now, limit });
    $("xw-cross").textContent = result.crossText;
    $("xw-side").textContent = `${result.side}. ${result.headText}.`;
    $("xw-scale").innerHTML = scaleSVG(result);
    $("xw-lines").classList.toggle("warning", result.isOver);
    $("xw-lines").textContent = result.lines.join(" ");
    $("xw-note").textContent = [
      now.from === null && now.speed > 0 && "No wind direction, so this is the worst case: all of the wind across the runway.",
      now.sector && `The METAR has the wind swinging from ${now.sector[0]}° to ${now.sector[1]}°. This is the worst of that range.`,
      !target.known && `${field.codes[0]} has no runway ${$("xw-runway").value.trim().toUpperCase()} listed. The heading comes from the number.`,
    ].filter(Boolean).join(" ");
    copied = summary({ record: record(), phase: state.phase, runwayText: $("xw-runway").value.trim().toUpperCase(), windText: $("xw-wind").value.trim() }, result)
      + (isLive ? ` ${field.codes[0]} METAR ${report.time.toISOString().slice(11, 16)}Z.` : "");
  }

  function renderAirport(now) {
    $("xw-field").hidden = !field;
    $("xw-hint").textContent = !field ? "Tower or ATIS wind: magnetic, like the runway number. For a METAR, pick the airport." : isLive ? "" : "Read as the magnetic wind of the ATIS or tower.";
    if (!field) return;
    const isOld = isLive && age() > OLD_MINUTES;
    $("xw-source").className = isOld ? "warning" : "";
    $("xw-source").textContent = isLive ? `${field.codes[0]} METAR of ${report.time.toISOString().slice(11, 16)}Z, ${age()} min ago.${isOld ? " That is old: check the ATIS." : ""}`
      : report ? `Wind typed by you for ${field.codes[0]}.`
      : field.station && !isChecked ? "Loading the last METAR…" : `No live METAR for ${field.codes[0]} here. Type the wind.`;
    $("xw-metar").textContent = report?.raw ?? "";
    const selected = $("xw-runway").value.trim().toUpperCase();
    $("xw-ends").replaceChildren(...ranked(field.runways, now).map(({ ident, cross }) => {
      const button = document.createElement("button"), small = document.createElement("small");
      button.type = "button";
      button.setAttribute("aria-pressed", ident === selected);
      small.textContent = now ? `${knots(crosswindShown(cross))} kt` : "";
      button.append(ident, small);
      button.onclick = () => { $("xw-runway").value = ident; render(); $("xw-ends").querySelector("[aria-pressed=true]")?.focus({ preventScroll: true }); };
      return button;
    }));
  }

  /// Opens an airport. The wind typed for another place goes first, so it never reads as this airport's.
  async function pick(airport) {
    [field, report, isLive, isChecked] = [airport, null, false, false];
    $("xw-wind").value = "";
    $("xw-runway").value = airport.runways[0]?.ident ?? $("xw-runway").value;
    render();
    const latest = airport.station && await import("./metar.js").then(({ lastMETAR }) => lastMETAR(airport.station)).catch(() => undefined);
    if (field !== airport) return;
    isChecked = true;
    const now = latest && metarWind(latest.rawOb);
    if (now) {
      report = { raw: latest.rawOb, time: new Date(latest.obsTime * 1000), wind: now };
      if (!$("xw-wind").value) {
        isLive = true;
        $("xw-wind").value = `${now.from === null ? "VRB" : String(now.from).padStart(3, "0")}/${String(now.speed).padStart(2, "0")}${now.gust === null ? "" : `G${now.gust}`}`;
        if (airport.runways.length) $("xw-runway").value = ranked(airport.runways, now)[0].ident;
      }
    }
    render();
  }

  $("xw-type").onchange = () => { fillType($("xw-type").value); render(); };
  $("xw-version").onchange = () => { fillChoices(); render(); };
  document.querySelectorAll("[name=xw-phase]").forEach(radio => { radio.onchange = () => { state.phase = radio.value; fillChoices(); render(); }; });
  $("xw-flaps").onchange = () => { state.flaps = $("xw-flaps").value; render(); };
  $("xw-surface").onchange = () => { state.surface = $("xw-surface").value; render(); };
  $("xw-runway").oninput = render;
  $("xw-wind").oninput = () => { isLive = false; $("xw-example").hidden = true; render(); };
  $("xw-limit").oninput = () => {
    try { localStorage.setItem("crosswindLimit", $("xw-limit").value); } catch { /* storage is off */ }
    render();
  };
  $("xw-copy").onclick = async () => {
    const button = $("xw-copy"), say = text => { button.textContent = text; setTimeout(() => { button.textContent = "Copy result"; }, 2000); };
    try { await navigator.clipboard.writeText(copied); say("Copied"); } catch { say("The browser did not allow copying"); }
  };

  // The browser can bring back an old choice after a reload; the page opens with its own example.
  $("xw-form").reset();
  try { $("xw-limit").value = localStorage.getItem("crosswindLimit") ?? ""; } catch { /* storage is off */ }
  fillType(pageSlug);
  render();
  setInterval(() => { if (isLive && !document.hidden) render(); }, 60000);

  const { airportField } = await import("./airport-route.js");
  airportField($("xw-airport"), {
    onPick: airport => { $("xw-example").hidden = true; pick(airport); },
    onClear: () => {
      if (!field) return;
      // A true METAR wind does not fit a bare runway number.
      [field, report, isLive] = [null, null, false];
      $("xw-wind").value = "";
      render();
    },
    next: $("xw-wind"),
  });
}

// MARK: Hub

/// Knots left to the published figure of a version: negative when the wind is over it, `null` when the figure is only in the FCOM.
/// Versions with flap settings count the lowest figure, and a published gust figure is compared with the gust.
export function marginOf(record, phase, cross, gust) {
  const kt = record.flaps ? Math.min(...Object.values(record.flaps[phase])) : record.kt ?? record[phase];
  if (kt === undefined) return null;
  const left = record.gust && gust !== null ? Math.min(kt - cross, record.gust - gust) : kt - (gust ?? cross);
  return Math.round(left * 10) / 10;
}

/// The record of a table row from its search text, "Cessna 172N (1977) Light aircraft". The longest name wins: one can start another.
const recordOf = text => RECORDS.filter(record => text.startsWith(`${fullName(record)} `)).sort((a, b) => fullName(b).length - fullName(a).length)[0];

async function startAirport() {
  const rows = [...document.querySelectorAll("[data-find]")].map(row => ({
    row, cell: row.lastElementChild, status: row.lastElementChild.textContent,
    record: recordOf(row.dataset.find),
  }));
  let field = null, report = null, isLive = false, ident = "", isChosen = false;

  function wind() {
    if (isLive) return report.wind;
    const typed = parseWind($("xa-wind").value);
    return typed && typed.from !== null ? { ...typed, from: typed.from + field.variation } : typed;
  }

  function render() {
    const now = field && wind();
    // Until a runway is chosen by hand the one with the most headwind counts.
    if (now && !isChosen) ident = ranked(field.runways, now)[0]?.ident ?? "";
    const end = field?.runways.find(end => end.ident === ident), phase = document.querySelector("[name=xa-phase]:checked").value;
    const isReady = Boolean(now && end), isEmpty = !$("xa-wind").value.trim();
    $("xa-wind").ariaInvalid = String(Boolean(field && !now && !isEmpty));
    $("xa-problem").textContent = !field ? "" : !field.runways.length ? `No runways listed for ${field.codes[0]}.` : !now && !isEmpty ? "Type the wind as 310/18G25, 31018G25KT or VRB06KT." : "";
    $("xa-field").hidden = !field;
    $("xa-result").hidden = !isReady;
    if (field) {
      const age = report && Math.round((Date.now() - report.time) / 60000);
      $("xa-source").textContent = isLive ? `${field.codes[0]} METAR of ${report.time.toISOString().slice(11, 16)}Z, ${age} min ago.${age > OLD_MINUTES ? " That is old: check the ATIS." : ""}`
        : isEmpty ? `No live METAR for ${field.codes[0]} here. Type the wind.` : "Your wind, read as magnetic like the ATIS or tower.";
      $("xa-source").className = isLive && age > OLD_MINUTES ? "warning" : "";
      $("xa-ends").replaceChildren(...ranked(field.runways, now).map(({ ident: name, cross }) => {
        const button = document.createElement("button"), small = document.createElement("small");
        button.type = "button";
        button.setAttribute("aria-pressed", name === ident);
        small.textContent = now ? `${knots(crosswindShown(cross))} kt` : "";
        button.append(name, small);
        button.onclick = () => { [ident, isChosen] = [name, true]; render(); $("xa-ends").querySelector("[aria-pressed=true]")?.focus({ preventScroll: true }); };
        return button;
      }));
    }
    const steady = isReady && crosswindShown(components(end.heading, now, now.speed).cross);
    const gust = isReady && now.gust !== null ? crosswindShown(components(end.heading, now, now.gust).cross) : null;
    const over = [];
    rows.forEach(({ row, cell, status, record }) => {
      const margin = isReady && record ? marginOf(record, phase, steady, gust) : null;
      cell.replaceChildren(status);
      row.classList.toggle("is-over", margin !== null && margin < 0);
      if (margin === null) return;
      if (margin < 0) over.push(record);
      const text = document.createElement("b");
      text.className = "xa-margin";
      text.textContent = margin === 0 ? "equal" : `${knots(Math.abs(margin))} kt ${margin < 0 ? "over" : "left"}`;
      cell.append(text);
    });
    if (!isReady) return;
    $("xa-line").textContent = `Runway ${ident}: crosswind ${knots(steady)}${gust === null ? "" : ` G ${knots(gust)}`} kt.`;
    $("xa-count").textContent = over.length
      ? `That is over the published ${phase} figure of ${over.length} of ${rows.length} versions, marked in the tables: ${over.slice(0, 4).map(fullName).join(", ")}${over.length > 4 ? " and others" : ""}.`
      : `That is within the published ${phase} figure of every version listed with one. The tables show the knots left.`;
  }

  async function pick(airport) {
    [field, report, isLive, ident, isChosen] = [airport, null, false, "", false];
    $("xa-wind").value = "";
    render();
    if (airport.station) $("xa-source").textContent = "Loading the last METAR…";
    const latest = airport.station && await import("./metar.js").then(({ lastMETAR }) => lastMETAR(airport.station)).catch(() => undefined);
    if (field !== airport) return;
    const now = latest && metarWind(latest.rawOb);
    if (now && !$("xa-wind").value) {
      report = { time: new Date(latest.obsTime * 1000), wind: now };
      isLive = true;
      $("xa-wind").value = `${now.from === null ? "VRB" : String(now.from).padStart(3, "0")}/${String(now.speed).padStart(2, "0")}${now.gust === null ? "" : `G${now.gust}`}`;
    }
    render();
  }

  $("xa-form").reset();
  $("xa-wind").oninput = () => { isLive = false; render(); };
  document.querySelectorAll("[name=xa-phase]").forEach(radio => { radio.onchange = render; });
  setInterval(() => { if (isLive && !document.hidden) render(); }, 60000);
  const { airportField } = await import("./airport-route.js");
  airportField($("xa-airport"), {
    onPick: pick,
    onClear: () => { if (field) { [field, report, isLive] = [null, null, false]; $("xa-wind").value = ""; render(); } },
    next: $("xa-wind"),
  });
}

function startHub() {
  const search = $("xl-search"), rows = [...document.querySelectorAll("[data-find]")], groups = [...document.querySelectorAll(".xl-group")];
  let group = "";
  const plain = text => text.toLowerCase().replace(/[^a-z0-9]+/g, "");
  function filter() {
    const words = search.value.trim().split(/\s+/).map(plain).filter(Boolean);
    rows.forEach(row => { row.hidden = !words.every(word => plain(row.dataset.find).includes(word)); });
    groups.forEach(section => { section.hidden = Boolean(group) && section.dataset.group !== group || ![...section.querySelectorAll("[data-find]")].some(row => !row.hidden); });
    const count = rows.filter(row => !row.hidden && !row.closest(".xl-group").hidden).length;
    $("xl-count").textContent = count ? `${count} of ${rows.length} versions` : "No version matches. Try the maker or the number, such as 172 or A320.";
  }
  search.oninput = filter;
  document.querySelectorAll("[data-show]").forEach(button => {
    button.onclick = () => {
      group = button.dataset.show;
      document.querySelectorAll("[data-show]").forEach(other => other.setAttribute("aria-pressed", other === button));
      filter();
    };
  });
  filter();
}

if (typeof document !== "undefined") {
  if (document.getElementById("xw")) startCheck();
  if (document.getElementById("xl-search")) { startHub(); startAirport(); }
}
