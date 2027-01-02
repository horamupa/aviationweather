// METAR decoder: pasted METAR, SPECI and TAF text, or the latest reports of an airport, read group by group in plain words.
// Pure functions first, so node can import them and write the first result into metar-decoder.html; the page code runs only where #md-input exists.
// The dictionary is metar-codes.js, the TAF periods are taf.js. This file splits the text, adds the second unit and draws the result.

import { escape, flightCategory, readReport } from "./metar-codes.js";
import { latestTaf, readTaf } from "./taf.js";
import { airportField, loadAirports, searchAirports } from "./airport-route.js";
import { recentMETARs } from "./metar.js";

/** Real reports of 2 January 2027; the first one is the result in the HTML of the page. */
export const EXAMPLES = [
  ["US", "METAR KJFK 021151Z 02009KT 9SM -SNRA BKN031 OVC055 03/M02 A3007 RMK AO2 RAB46SNB32 SLP181 P0000 60000 T00281017 10028 20011 53008 $"],
  ["Snow and RVR", "SPECI KBZN 021331Z 00000KT 1 1/4SM R12/2200VP6000FT BR BKN001 M06/M06 A2947 RMK AO2 I1000 T10561056 $"],
  ["UK", "METAR EGCC 021320Z VRB02KT 0500 R23R/0650N BCFG NSC 00/00 Q1003 BECMG 1200 BR"],
  ["Canada", "SPECI CYQB 021135Z VRB02KT 1 1/4SM R06/5000VP6000FT/U BR BKN003 BKN046 BKN120 M12/M14 A3020 RMK SF5SC1AC1 SLP234"],
  ["Russia", "METAR URKA 021300Z 17008MPS 130V190 CAVOK 11/06 Q1016 R21/010065 TEMPO 18012G20MPS RMK QFE757/1009"],
  ["TAF", "TAF KJFK 021128Z 0212/0318 02010KT P6SM VCSH SCT025 OVC035 PROB30 0212/0214 6SM -SNRA BKN025 OVC035 FM021700 36016G24KT P6SM SKC"],
];

// MARK: Text

const START = /(?:\b(?:METAR|SPECI|TAF)\s+(?:(?:TAF|AMD|COR)\s+)*)?\b[A-Z][A-Z0-9]{3}\s+(?:(?:COR|AMD)\s+)?\d{6}Z(?!\S)/g;
const tidy = (text) => text.replace(/\s+/g, " ").trim();

/** Every report in a pasted text as { kind: "METAR" | "TAF", raw }: any case, line breaks, "=", several reports, no first word. */
export function splitReports(text) {
  const clean = String(text ?? "").toUpperCase().replace(/[\u2212\u2013]/g, "-");
  const reports = [];
  for (const part of clean.split("=")) {
    const starts = [...part.matchAll(START)].map((m) => m.index);
    if (!starts.length && /^\s*(METAR|SPECI|TAF)\s+\S/.test(part)) starts.push(0);
    starts.forEach((start, n) => {
      const raw = tidy(part.slice(start, starts[n + 1]));
      const forecast = /^TAF\b/.test(raw) || !/^(METAR|SPECI)\b/.test(raw) && /^\S+ (?:\S+ )?\d{6}Z \d{4}\/\d{4}(?: |$)/.test(raw);
      reports.push({ kind: forecast ? "TAF" : "METAR", raw });
    });
  }
  if (reports.length) return reports;
  // A piece of a report, such as "27015KT 5SM BR OVC010".
  const raw = tidy(clean.replace(/=/g, " "));
  const piece = raw && readReport(raw).rows.some(([, meaning, unread]) => !unread && !meaning.startsWith("Station:"));
  return piece ? [{ kind: "METAR", raw }] : [];
}

// MARK: Second unit

const plain = (n) => n < 10 ? String(Math.round(n * 10) / 10) : String(Math.round(n));
const grouped = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ",");
const number = (text) => Number(text.replace(/,/g, ""));

/** The meaning with the other unit in brackets: m/s and kt, metres and miles, inHg and hPa, °C and °F; RVR in metres gets feet. */
export function bothUnits(meaning) {
  let text = meaning
    .replace(/(\d+) m\/s/g, (all, v) => `${all} (${Math.round(v * 1.943844)} kt)`)
    .replace(/(−?)(\d+(?:\.\d)?)\s°C/g, (all, sign, v) => `${all} (${String(Math.round((sign ? -v : Number(v)) * 1.8 + 32)).replace("-", "−")} °F)`);
  if (/^QNH /.test(text)) text = text.replace(/(\d+) hPa/, (all, v) => `${all} (${(v / 33.8639).toFixed(2)} inHg)`);
  if (/^Altimeter /.test(text)) text = text.replace(/([\d.]+) inHg/, (all, v) => `${all} (${Math.round(v * 33.8639)} hPa)`);
  if (/^Runway visual range/.test(text)) return text.replace(/([\d,]+) m\b/g, (all, v) => `${all} (${grouped(Math.round(number(v) * 3.28084 / 10) * 10)} ft)`);
  if (!/visibility/i.test(text) || /varying/.test(text)) return text;
  return text
    .replace(/(?:(\d+) )?(\d+)(?:\/(\d+))? statute miles?/, (all, whole, a, b) => `${all} (${plain((Number(whole ?? 0) + a / (b ?? 1)) * 1.609344)} km)`)
    .replace(/(\d+) km\b(?!\))/, (all, v) => `${all} (${plain(v / 1.609344)} statute miles)`)
    .replace(/([\d,]+) m\b(?!\/)/, (all, v) => `${all} (${plain(number(v) / 1609.344)} statute miles)`);
}

// MARK: Summary

const NAME = { VFR: "VFR", MVFR: "Marginal VFR", IFR: "IFR", LIFR: "Low IFR" };
const RULE = {
  MVFR: "MVFR is a ceiling of 1,000 to 3,000 ft or visibility of 3 to 5 miles.",
  IFR: "IFR is a ceiling below 1,000 ft or visibility below 3 miles.",
  LIFR: "LIFR is a ceiling below 500 ft or visibility below 1 mile.",
};

/** "ceiling 300 ft, visibility 1 1/4 miles": what the category stands on. "No ceiling" needs a cloud group that says so. */
function grounds({ ceiling, visText, cavok, clouds, cloudUnknown }) {
  if (cavok) return "ceiling and visibility OK";
  return [ceiling !== undefined ? `ceiling ${grouped(ceiling)} ft` : clouds && !cloudUnknown ? "no ceiling" : "", visText ? `visibility ${visText}` : ""].filter(Boolean).join(", ");
}

/** "the visibility", "the clouds": what the category needs and the report does not give. */
const missing = ({ ceiling, vis, clouds, cloudUnknown }) => [vis === undefined ? "the visibility" : "", ceiling === undefined && cloudUnknown ? (clouds ? "the ceiling height" : "the clouds") : ""].filter(Boolean).join(" or ");

/** The flight category of a METAR and what makes it so, in one line. */
export function summary(report) {
  const { category, ceiling, vis, visText } = report;
  const gap = missing(report);
  if (!category) {
    const known = grounds(report);
    return `No flight category: the report does not give ${gap}.${known ? ` It gives ${known}.` : ""}`;
  }
  if (category === "VFR") return `VFR: ${grounds(report)}.`;
  const causes = [
    ceiling !== undefined && flightCategory({ ceiling }) === category ? `the ceiling is ${grouped(ceiling)} ft` : "",
    vis !== undefined && flightCategory({ vis }) === category ? `visibility is ${visText}` : "",
  ].filter(Boolean);
  return `${NAME[category]} because ${causes.join(" and ")}. ${RULE[category]}${gap ? ` The report does not give ${gap}.` : ""}`;
}

/** The lowest category of a TAF and when it comes. */
function outlook({ periods }) {
  const order = ["LIFR", "IFR", "MVFR", "VFR"];
  const known = periods.filter(({ category }) => category);
  if (!known.length) return "";
  const low = known.reduce((a, b) => order.indexOf(b.category) < order.indexOf(a.category) ? b : a);
  if (low.category === "VFR") return "VFR for the whole forecast.";
  return `Lowest: ${NAME[low.category]}, ${grounds(low)}, ${low.kind === "OVER" ? `${low.label.toLowerCase()}, ` : ""}${low.when}.`;
}

// MARK: HTML

const pill = (category) => category ? `<span class="cat cat-${category.toLowerCase()}" title="Flight category by AIM 7-1-7">${category}</span>` : "";
const unreadFlag = (rows) => {
  const count = rows.filter((row) => row[2]).length;
  return count ? `<span class="md-flag">${count} not read</span>` : "";
};

/** One report as a figure. Each group of the raw text and its row share a data-g number. `about` adds { name, age }. */
export function renderDecoded({ kind, raw }, about = {}) {
  const decoded = kind === "TAF" ? readTaf(raw) : readReport(raw);
  const all = kind === "TAF" ? decoded.groups : decoded.rows;
  const at = new Map(all.map((row, n) => [row, n]));
  const opening = new Set(kind === "TAF" ? decoded.periods.filter(({ code }) => code).map(({ rows }) => rows[0]) : []);
  const rawText = all.map((row) => `${opening.has(row) ? "<br>" : ""}<span tabindex="0" data-g="${at.get(row)}"${row[2] ? ' class="unread"' : ""}>${escape(row[0])}</span>`).join(" ");
  const table = (rows) => rows.length ? `<table class="mc-rows"><tbody>
              ${rows.map((row) => `<tr data-g="${at.get(row)}"${row[2] ? ' class="unread"' : ""}><th scope="row">${escape(row[0])}</th><td>${escape(bothUnits(row[1]))}</td></tr>`).join("\n              ")}
            </tbody></table>` : "";
  const remarks = all.findIndex(([group]) => group === "RMK");
  const remarksHead = (n) => `<h3 class="md-sub" data-g="${n}">Remarks</h3>`;
  const station = kind === "TAF" ? decoded.station : typeof decoded.station === "string" ? decoded.station : null;
  const type = kind === "TAF" ? "TAF" : /^SPECI/.test(raw) ? "SPECI" : "METAR";
  let body;
  if (kind === "TAF") {
    const cut = decoded.rows.findIndex(([group]) => group === "RMK");
    const head = cut < 0 ? decoded.rows : decoded.rows.slice(0, cut);
    body = `${table(head)}
            ${decoded.periods.map((period) => `<section class="md-period">
            <h3${period.code ? ` data-g="${at.get(period.rows[0])}"` : ""}><span><b>${escape(period.label)}</b> ${escape(period.when)}</span>${pill(period.category)}</h3>
            ${grounds(period) ? `<p>${escape(grounds(period).replace(/^./, (c) => c.toUpperCase()))}</p>
            ` : ""}${table(period.code ? period.rows.slice(1) : period.rows)}
          </section>`).join("\n            ")}${cut < 0 ? "" : `
            ${remarksHead(remarks)}
            ${table(decoded.rows.slice(cut + 1))}`}`;
  } else {
    body = `${table(remarks < 0 ? all : all.slice(0, remarks))}${remarks < 0 ? "" : `
            ${remarksHead(remarks)}
            ${table(all.slice(remarks + 1))}`}`;
  }
  const line = kind === "TAF" ? outlook(decoded) : summary(decoded);
  return `<figure class="mc-report">
            <figcaption><span><b>${escape([station, type].filter(Boolean).join(" "))}</b>${about.name ? ` · ${escape(about.name)}` : ""}${about.age ? ` · ${escape(about.age)}` : ""}</span><span class="md-marks">${unreadFlag(all)}${kind === "TAF" ? "" : pill(decoded.category)}</span></figcaption>
            ${line ? `<p class="md-summary">${escape(line)}</p>
            ` : ""}<p class="mc-raw">${rawText}</p>
            ${body}
          </figure>`;
}

/** The decoded report as text to paste into a note or a message. */
export function asText({ kind, raw }) {
  const line = ([group, meaning]) => `${group}: ${bothUnits(meaning)}`;
  if (kind !== "TAF") {
    const report = readReport(raw);
    return [raw, "", summary(report), ...report.rows.map(line)].join("\n");
  }
  const taf = readTaf(raw);
  return [raw, "", outlook(taf), ...taf.rows.map(line), ...taf.periods.flatMap((period) =>
    ["", `${period.label}, ${period.when}${period.category ? `: ${period.category}, ${grounds(period)}` : ""}`, ...(period.code ? period.rows.slice(1) : period.rows).map(line)])].join("\n");
}

/** "12 min ago", "1 h 35 min ago". */
export function age(observed, now) {
  const minutes = Math.max(0, Math.round((now - observed) / 60000));
  return `observed ${minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`} ago`;
}

// MARK: Page

function start() {
  const input = document.getElementById("md-input");
  if (!input) return;
  const $ = (id) => document.getElementById(id);
  const problem = $("md-problem"), result = $("md-result"), reportsBox = $("md-reports"), source = $("md-source"), out = $("md-out"), airportInput = $("md-airport");
  let shown = splitReports(input.value);
  // The text in the box that is already decoded: a paste replaces it, and the first click selects it.
  let done = input.value, focused = false;
  let request = 0;

  const say = (...parts) => problem.replaceChildren(...parts);
  const weatherCenter = () => {
    const link = document.createElement("a");
    link.href = "https://aviationweather.gov/data/metar/";
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = "Aviation Weather Center";
    return link;
  };
  function draw(reports, about = []) {
    shown = reports;
    reportsBox.innerHTML = reports.map((report, n) => renderDecoded(report, about[n])).join("\n");
    source.hidden = !about.length;
    out.hidden = true;
    result.hidden = false;
    done = input.value;
  }
  function decode() {
    const text = input.value.trim();
    request++;
    say("");
    if (/^[A-Za-z0-9]{3,4}$/.test(text)) return loadCode(text.toUpperCase());
    const reports = splitReports(text);
    if (reports.length) return draw(reports);
    result.hidden = true;
    say(text ? "No METAR or TAF found in this text. Paste a report that starts like METAR KJFK 021151Z, or type an airport code." : "Paste a METAR or TAF, or type an airport code such as KJFK.");
  }
  async function loadCode(code) {
    const list = await loadAirports().catch(() => []);
    const airport = searchAirports(list, code).find(({ codes }) => codes.includes(code));
    if (airport) return load(airport.station || airport.codes.find((c) => /^[A-Z][A-Z0-9]{3}$/.test(c)), airport.name);
    if (code.length === 4) return load(code, "");
    result.hidden = true;
    say(`No airport found for ${code}. Try its four-letter code, or paste the report.`);
  }
  async function load(station, name) {
    const mine = ++request;
    if (!station) { result.hidden = true; say(`${name} has no weather station in the feed. Paste a report to decode it.`); return; }
    say(`Loading ${station}…`);
    result.setAttribute("aria-busy", "true");
    const [metar, taf] = await Promise.allSettled([recentMETARs(station), latestTaf(station)]);
    if (mine !== request) return;
    result.removeAttribute("aria-busy");
    const last = metar.status === "fulfilled" ? metar.value?.find(({ rawOb }) => rawOb) : undefined;
    const failed = { METAR: metar.status === "rejected" || metar.value === undefined, TAF: taf.status === "rejected" };
    const reports = [], about = [];
    if (last) {
      reports.push(...splitReports(last.rawOb).slice(0, 1));
      about.push({ name, age: age(last.obsTime * 1000, Date.now()) });
    }
    if (taf.value) { reports.push({ kind: "TAF", raw: taf.value }); about.push({ name }); }
    const missing = [!last && "METAR", !taf.value && "TAF"].filter(Boolean);
    const gone = missing.filter((kind) => failed[kind]), none = missing.filter((kind) => !failed[kind]);
    const lacks = [
      gone.length ? `The ${gone.join(" and ")} for ${station} did not load.` : "",
      none.length ? `No current ${none.join(" or ")} for ${station} in the feeds.` : "",
    ].filter(Boolean).join(" ");
    if (lacks) say(`${lacks} ${gone.length ? "Try again, or look" : "Look"} at the `, weatherCenter(), ". Paste the text to decode it.");
    else say("");
    if (!reports.length) { result.hidden = true; return; }
    input.value = reports.map(({ raw }) => raw).join("\n");
    draw(reports, about);
  }

  $("md-decode").addEventListener("click", decode);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); decode(); }
  });
  input.addEventListener("focus", () => { focused = true; });
  input.addEventListener("click", () => {
    if (focused && input.value === done && input.selectionStart === input.selectionEnd) input.select();
    focused = false;
  });
  input.addEventListener("paste", (event) => {
    const text = event.clipboardData?.getData("text");
    if (text && input.value === done) { event.preventDefault(); input.value = text; }
    setTimeout(decode);
  });
  for (const button of document.querySelectorAll("[data-example]")) {
    button.addEventListener("click", () => { input.value = EXAMPLES[button.dataset.example][1]; decode(); });
  }
  airportField(airportInput, { onPick: (airport) => load(airport.station, airport.name), onClear: () => {}, next: $("md-decode") });

  // A group of the raw text and its row light up together.
  const light = (target) => {
    const group = target.closest?.("[data-g]"), figure = group?.closest("figure");
    for (const old of reportsBox.querySelectorAll(".on")) old.classList.remove("on");
    if (!group) return null;
    const pair = [...figure.querySelectorAll(`[data-g="${group.dataset.g}"]`)];
    for (const item of pair) item.classList.add("on");
    return { group, pair };
  };
  reportsBox.addEventListener("mouseover", (event) => light(event.target));
  reportsBox.addEventListener("focusin", (event) => light(event.target));
  reportsBox.addEventListener("click", (event) => {
    const lit = light(event.target);
    if (lit?.group.closest(".mc-raw")) lit.pair.find((item) => item !== lit.group)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  });

  const copy = async (button, text) => {
    const label = button.textContent;
    try {
      await navigator.clipboard.writeText(text);
      out.hidden = true;
      button.textContent = "Copied";
      setTimeout(() => { button.textContent = label; }, 1600);
    } catch {
      out.value = text;
      out.hidden = false;
      out.focus();
      out.select();
    }
  };
  const copyText = $("md-copy"), copyLink = $("md-link");
  copyText.addEventListener("click", () => { if (copyText.textContent !== "Copied") copy(copyText, shown.map(asText).join("\n\n")); });
  copyLink.addEventListener("click", () => {
    if (copyLink.textContent !== "Copied") copy(copyLink, `${location.origin}${location.pathname}?r=${encodeURIComponent(shown.map(({ raw }) => raw).join("\n"))}`);
  });

  const linked = new URLSearchParams(location.search).get("r");
  if (linked) { input.value = linked; decode(); }
}

if (typeof document !== "undefined") start();
