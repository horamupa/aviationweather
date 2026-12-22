// METAR codes: a group-by-group decoder for real reports, the HTML of the hub and child pages, and the hub's search.
// Pure functions first, so node can import them and write the static pages; the page code runs only with a document.
// Meanings follow AIM 7-1-28/29, FAA-H-8083-28B chapter 24 and the Met Office METAR decode guide.

const PHENOMENA = {
  DZ: "drizzle", RA: "rain", SN: "snow", SG: "snow grains", IC: "ice crystals", PL: "ice pellets", GR: "hail",
  GS: "small hail or snow pellets", UP: "unknown precipitation", BR: "mist", FG: "fog", FU: "smoke", VA: "volcanic ash",
  DU: "widespread dust", SA: "sand", HZ: "haze", PY: "spray", PO: "dust or sand whirls", SQ: "squalls",
  FC: "funnel cloud", SS: "sandstorm", DS: "duststorm",
};
const PRECIPITATION = new Set(["DZ", "RA", "SN", "SG", "IC", "PL", "GR", "GS", "UP"]);
const DESCRIPTORS = { MI: "shallow", PR: "partial", BC: "patches of", DR: "low drifting", BL: "blowing", SH: "showers", TS: "thunderstorm", FZ: "freezing" };
const COVER = { FEW: "Few clouds (1 to 2 eighths of the sky)", SCT: "Scattered clouds (3 to 4 eighths)", BKN: "Broken clouds (5 to 7 eighths)", OVC: "Overcast (8 eighths)" };
const CLOUD_TYPE = { CB: "cumulonimbus", TCU: "towering cumulus" };
const COMPASS = { N: "north", NE: "north-east", E: "east", SE: "south-east", S: "south", SW: "south-west", W: "west", NW: "north-west" };
const TENDENCY = { U: "increasing", D: "decreasing", N: "no change" };
const SENSORS = {
  RVRNO: "RVR missing: it would normally be reported", PWINO: "Present weather sensor not operating", PNO: "Rain gauge not operating",
  FZRANO: "Freezing rain sensor not operating", TSNO: "Lightning detection not operating", PRESFR: "Pressure falling rapidly",
  PRESRR: "Pressure rising rapidly", NOSPECI: "No SPECI reports are taken at this station",
};
const SM_IN_M = 1609.344;

const thousands = (n) => n.toLocaleString("en-US");
const feet = (hundreds) => `${thousands(Number(hundreds) * 100)} ft`;
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const ordinal = (n) => n + (n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th");
const direction = (d) => COMPASS[d] ?? null;

/** "-SHRA" → "Light rain showers"; null when the group is not present weather. */
export function weatherText(code) {
  const m = code.match(/^([+-]|VC)?(MI|PR|BC|DR|BL|SH|TS|FZ)?((?:DZ|RA|SN|SG|IC|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PY|PO|SQ|FC|SS|DS)*)$/);
  if (!m || (!m[2] && !m[3])) return null;
  const [, sign, descriptor, rest] = m;
  const kinds = rest.match(/../g) ?? [];
  if (sign === "+" && descriptor === undefined && kinds.join("") === "FC") return "Tornado or waterspout";
  const precip = kinds.some((k) => PRECIPITATION.has(k));
  const intensity = sign === "-" ? "light " : sign === "+" ? "heavy " : precip && sign !== "VC" ? "moderate " : "";
  const names = kinds.map((k) => PHENOMENA[k]).join(" and ");
  const vicinity = sign === "VC" ? " in the vicinity, 5 to 10 miles from the station" : "";
  let text;
  if (descriptor === "TS") text = names ? `thunderstorm with ${intensity}${names}` : "thunderstorm, no precipitation at the station";
  else if (descriptor === "SH") text = names ? `${intensity}${names} showers` : "showers";
  else if (descriptor) text = `${intensity}${DESCRIPTORS[descriptor]} ${names}`;
  else text = `${intensity}${names}`;
  if (sign === "VC" && descriptor === "TS" && !names) text = "thunderstorm";
  return capital(text + vicinity);
}

function visibilityMiles(text) {
  const m = text.match(/^([PM])?(?:(\d{1,2}) )?(\d{1,3})(?:\/(\d{1,2}))?SM$/);
  if (!m) return null;
  const value = (m[2] ? Number(m[2]) : 0) + (m[4] ? Number(m[3]) / Number(m[4]) : Number(m[3]));
  return { value, qualifier: m[1] ?? "" };
}

function miles(text) {
  return text.replace(/SM$/, "").replace(/^[PM]/, "");
}

/** One body or trend group; null when it is not one. `state` tracks what the report has said so far. */
function bodyGroup(token, state) {
  let m;
  if (!state.station && /^[A-Z][A-Z0-9]{3}$/.test(token)) {
    state.station = token;
    return "Station: ICAO airport identifier";
  }
  if (!state.time && (m = token.match(/^(\d{2})(\d{2})(\d{2})Z$/))) {
    state.time = true;
    return `Observed on the ${ordinal(Number(m[1]))} at ${m[2]}:${m[3]} UTC`;
  }
  if (token === "AUTO") return "Fully automated report, no human observer";
  if (token === "COR") return "Corrected report, replacing one sent with an error";
  if ((m = token.match(/^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)$/))) {
    const unit = m[4] === "KT" ? "kt" : "m/s";
    state.wind = true;
    if (m[1] === "000" && Number(m[2]) === 0) return "Wind calm";
    const from = m[1] === "VRB" ? "Wind variable in direction" : `Wind from ${m[1]}° true`;
    return `${from} at ${Number(m[2])} ${unit}${m[3] ? `, gusting to ${Number(m[3])} ${unit}` : ""}`;
  }
  if (state.wind && (m = token.match(/^(\d{3})V(\d{3})$/))) return `Wind direction varying between ${m[1]}° and ${m[2]}°`;
  if (token === "CAVOK") {
    state.vis = 10; state.cavok = true;
    return "Ceiling and visibility OK: visibility 10 km or more, no cloud below 5,000 ft or the highest minimum sector altitude, no weather significant to aviation";
  }
  if ((m = visibilityMiles(token))) {
    state.vis = m.value;
    const said = m.qualifier === "P" ? "more than " : m.qualifier === "M" ? "less than " : "";
    return `Visibility ${said}${miles(token)} statute mile${m.value > 1 ? "s" : ""}${token === "10SM" ? " or more" : ""}`;
  }
  if ((m = token.match(/^(\d{4})(NDV)?$/)) && state.vis === undefined) {
    const metres = Number(m[1]);
    state.vis = metres === 9999 ? 10 : metres / SM_IN_M;
    const text = metres === 9999 ? "10 km or more" : metres === 0 ? "less than 50 m" : `${thousands(metres)} m`;
    return `Visibility ${text}${m[2] ? ", no directional variation (automated report)" : ""}`;
  }
  if ((m = token.match(/^(\d{4})(N|NE|E|SE|S|SW|W|NW)$/))) return `Minimum visibility ${thousands(Number(m[1]))} m to the ${direction(m[2])}`;
  if ((m = token.match(/^R(\d{2}[LCR]?)\/([PM])?(\d{4})(?:V([PM])?(\d{4}))?(FT)?\/?([UDN])?$/))) {
    const unit = m[6] ? "ft" : "m";
    const value = (q, v) => `${q === "P" ? "more than " : q === "M" ? "less than " : ""}${thousands(Number(v))} ${unit}`;
    const range = m[5] ? `varying from ${value(m[2], m[3])} to ${value(m[4], m[5])}` : value(m[2], m[3]);
    return `Runway visual range on runway ${m[1]}: ${range}${m[7] ? `, ${TENDENCY[m[7]]}` : ""}`;
  }
  if (token === "NSW") return "No significant weather";
  if (token.startsWith("RE") && weatherText(token.slice(2))) return `Recent weather: ${weatherText(token.slice(2)).toLowerCase()}, in the recent past`;
  const weather = weatherText(token);
  if (weather) return weather;
  if ((m = token.match(/^(FEW|SCT|BKN|OVC)(\d{3})(CB|TCU)?$/))) {
    const base = Number(m[2]) * 100;
    const isCeiling = (m[1] === "BKN" || m[1] === "OVC") && state.ceiling === undefined;
    if (isCeiling) state.ceiling = base;
    return `${COVER[m[1]]}${m[3] ? ` of ${CLOUD_TYPE[m[3]]}` : ""} at ${feet(m[2])}${isCeiling ? ": the ceiling" : ""}`;
  }
  if ((m = token.match(/^VV(\d{3}|\/\/\/)$/))) {
    if (m[1] === "///") return "Sky obscured, vertical visibility not given";
    if (state.ceiling === undefined) state.ceiling = Number(m[1]) * 100;
    return `Sky obscured, vertical visibility ${feet(m[1])}: an indefinite ceiling`;
  }
  if (token === "SKC") return "Sky clear (observer)";
  if (token === "CLR") return "No clouds detected at or below 12,000 ft (automated station)";
  if (token === "NSC") return "No significant cloud: none below 5,000 ft";
  if (token === "NCD") return "No cloud detected (automated report)";
  if ((m = token.match(/^(M?\d{2})\/(M?\d{2})?$/)) && !state.temp) {
    state.temp = true;
    const c = (t) => t === "M00" ? "just below 0 °C" : `${t.startsWith("M") ? "−" : ""}${Number(t.replace("M", ""))} °C`;
    return `Temperature ${c(m[1])}, dew point ${m[2] ? c(m[2]) : "missing"}`;
  }
  if ((m = token.match(/^A(\d{2})(\d{2})$/))) return `Altimeter ${m[1]}.${m[2]} inHg`;
  if ((m = token.match(/^Q(\d{4})$/))) return `QNH ${Number(m[1])} hPa`;
  if ((m = token.match(/^(FM|TL|AT)(\d{2})(\d{2})$/))) return `${{ FM: "From", TL: "Until", AT: "At" }[m[1]]} ${m[2]}:${m[3]} UTC`;
  return null;
}

/** Remark phrases, longest first; each returns [group, meaning, tokens used] or null. */
function remark(tokens, i) {
  const t = tokens[i], next = tokens[i + 1], after = tokens[i + 2];
  let m;
  if (t === "AO2") return [t, "Automated station with a precipitation discriminator: it tells liquid from frozen or freezing precipitation", 1];
  if (t === "AO1") return [t, "Automated station without a precipitation discriminator", 1];
  if ((m = t.match(/^SLP(\d{3})$/))) {
    const tenths = Number(m[1]);
    const hPa = (tenths >= 500 ? 9000 + tenths : 10000 + tenths) / 10;
    return [t, `Sea level pressure ${hPa.toFixed(1)} hPa`, 1];
  }
  if (t === "SLPNO") return [t, "Sea level pressure not available", 1];
  if ((m = t.match(/^T([01])(\d{3})(?:([01])(\d{3}))?$/))) {
    const c = (sign, v) => `${sign === "1" ? "−" : ""}${(Number(v) / 10).toFixed(1)} °C`;
    return [t, `Temperature ${c(m[1], m[2])}${m[3] ? `, dew point ${c(m[3], m[4])}` : ""}, to the tenth`, 1];
  }
  if (t === "PK" && next === "WND" && (m = after?.match(/^(\d{3})(\d{2,3})\/(\d{2})?(\d{2})$/))) {
    const at = m[3] ? `${m[3]}:${m[4]} UTC` : `${Number(m[4])} minutes past the hour`;
    return [`PK WND ${after}`, `Peak wind ${Number(m[2])} kt from ${m[1]}° at ${at}`, 3];
  }
  if (t === "WSHFT" && (m = next?.match(/^(\d{2})?(\d{2})$/))) {
    const fropa = after === "FROPA";
    return [`WSHFT ${next}${fropa ? " FROPA" : ""}`, `Wind shift at ${m[1] ? `${m[1]}:${m[2]} UTC` : `${Number(m[2])} minutes past the hour`}${fropa ? ", from a frontal passage" : ""}`, fropa ? 3 : 2];
  }
  if (SENSORS[t]) return [t, SENSORS[t], 1];
  if (t === "LTG" && next === "DSNT" && after) {
    const where = after === "ALQDS" ? "in all quadrants" : after.split("-").map(direction).every(Boolean) ? `to the ${after.split("-").map(direction).join(" through ")}` : null;
    if (where) return [`LTG DSNT ${after}`, `Lightning more than 10 miles away, ${where}`, 3];
  }
  if ((t === "CB" || t === "TCU" || t === "CBMAM") && next) {
    const name = { CB: "Cumulonimbus", TCU: "Towering cumulus", CBMAM: "Cumulonimbus mammatus" }[t];
    const distant = next === "DSNT";
    const place = distant ? after : next;
    const where = place === "OHD" ? "overhead" : place === "ALQDS" ? "in all quadrants" : direction(place) ? `to the ${direction(place)}` : null;
    if (where) {
      let used = distant ? 3 : 2;
      let text = `${name} ${distant ? "more than 10 miles away, " : ""}${where}`;
      if (tokens[i + used] === "MOV" && direction(tokens[i + used + 1])) {
        text += `, moving ${direction(tokens[i + used + 1])}`;
        used += 2;
      }
      return [tokens.slice(i, i + used).join(" "), text, used];
    }
  }
  if ((m = t.match(/^CIG$/)) && (m = next?.match(/^(\d{3})V(\d{3})$/))) return [`CIG ${next}`, `Ceiling varying between ${feet(m[1])} and ${feet(m[2])}`, 2];
  if (t === "VIS" && (m = next?.match(/^(\d{1,2}(?:\/\d{1,2})?)V(\d{1,2}(?:\/\d{1,2})?)$/))) return [`VIS ${next}`, `Visibility varying between ${m[1]} and ${m[2]} statute miles`, 2];
  // Beginning and ending of precipitation or thunderstorms: "RAB05E30", "TSB25", "SNE12".
  if (/^(?:(?:[+-]|VC)?(?:SH|FZ|TS)?(?:DZ|RA|SN|SG|IC|PL|GR|GS|UP)*[BE]\d{2,4})+$/.test(t) && /[BE]\d/.test(t)) {
    const parts = [...t.matchAll(/((?:[+-])?(?:SH|FZ|TS)?(?:DZ|RA|SN|SG|IC|PL|GR|GS|UP)*)?([BE])(\d{2,4})/g)];
    let kind = "";
    const said = parts.map(([, k, be, time]) => {
      if (k) kind = k;
      const when = time.length === 4 ? `${time.slice(0, 2)}:${time.slice(2)} UTC` : `${Number(time)} minutes past the hour`;
      const name = kind === "TS" ? "thunderstorm" : (weatherText(kind) ?? kind).toLowerCase().replace(/^moderate /, "");
      return `${name} ${be === "B" ? "began" : "ended"} at ${when}`;
    });
    if (parts.length && parts.map((p) => p[0]).join("") === t) return [t, capital(said.join("; ")), 1];
  }
  return null;
}

/**
 * Decodes a raw METAR or SPECI group by group. Returns { rows: [[group, meaning]], category } with the AIM 7-1-7 flight
 * category (null when the report gives neither visibility nor ceiling). Throws on a group it does not know.
 */
export function decodeReport(raw) {
  const tokens = raw.trim().split(/\s+/);
  const rows = [];
  const body = {};
  let state = body;
  let i = 0;
  if (tokens[0] === "METAR") rows.push(["METAR", "Routine report"]), i++;
  else if (tokens[0] === "SPECI") rows.push(["SPECI", "Special report, issued between routine reports when the weather changes"]), i++;
  while (i < tokens.length) {
    const t = tokens[i];
    if (t === "RMK") {
      rows.push([t, "Remarks follow"]);
      i++;
      while (i < tokens.length) {
        const r = remark(tokens, i);
        if (!r) throw new Error(`Unknown remark "${tokens[i]}" in: ${raw}`);
        rows.push([r[0], r[1]]);
        i += r[2];
      }
      break;
    }
    if (t === "NOSIG") { rows.push([t, "Trend: no significant change expected in the next 2 hours"]); i++; continue; }
    if (t === "TEMPO" || t === "BECMG") {
      rows.push([t, t === "TEMPO" ? "Trend: temporary change expected within the next 2 hours, to:" : "Trend: gradual change (becoming) expected within the next 2 hours, to:"]);
      state = { station: true, time: true };
      i++;
      continue;
    }
    // "1 1/2SM": a whole number and a fraction in two tokens.
    if (/^\d{1,2}$/.test(t) && /^\d\/\d{1,2}SM$/.test(tokens[i + 1] ?? "") && state.time) {
      const group = `${t} ${tokens[i + 1]}`;
      rows.push([group, bodyGroup(group, state)]);
      i += 2;
      continue;
    }
    const meaning = bodyGroup(t, state);
    if (!meaning) throw new Error(`Unknown group "${t}" in: ${raw}`);
    rows.push([t, meaning]);
    i++;
  }
  return { rows, category: flightCategory(body) };
}

/** AIM 7-1-7: LIFR, IFR, MVFR or VFR from the lowest ceiling (ft) and visibility (SM); null when neither is known. */
export function flightCategory({ ceiling, vis }) {
  if (ceiling === undefined && vis === undefined) return null;
  const c = ceiling ?? Infinity, v = vis ?? Infinity;
  if (c < 500 || v < 1) return "LIFR";
  if (c < 1000 || v < 3) return "IFR";
  if (c <= 3000 || v <= 5) return "MVFR";
  return "VFR";
}

const escape = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const childUrl = (slug) => `/tools/metar-codes/${slug}.html`;

/** The decoded report: the raw text, then one row per group, with the AIM 7-1-7 flight category. */
export function renderReport({ station, name, date, raw }) {
  const { rows, category } = decodeReport(raw);
  const pill = category ? `<span class="cat cat-${category.toLowerCase()}" title="Flight category by AIM 7-1-7">${category}</span>` : "";
  return `<figure class="mc-report">
            <figcaption><span><b>${escape(station)}</b>${name ? ` ${escape(name)}` : ""} · ${escape(date)}</span>${pill}</figcaption>
            <p class="mc-raw">${escape(raw)}</p>
            <table class="mc-rows"><tbody>
              ${rows.map(([g, m]) => `<tr><th scope="row">${escape(g)}</th><td>${escape(m)}</td></tr>`).join("\n              ")}
            </tbody></table>
          </figure>`;
}

/** The hub key: one table per group of codes; a code links only when its page exists. */
export function renderKey(codes, groups, children) {
  const pages = new Set(children.map((c) => c.slug));
  return groups.map((group) => `<section class="mc-group" aria-labelledby="g-${group.id}">
          <h2 id="g-${group.id}">${escape(group.title)}</h2>
          <div class="scroll"><table class="codes mc-key"><thead><tr><th scope="col">Code</th><th scope="col">Meaning</th></tr></thead><tbody>
            ${codes.filter((c) => c.group === group.id).map((c) => {
              const code = c.slug && pages.has(c.slug) ? `<a href="${childUrl(c.slug)}"><code>${escape(c.code)}</code></a>` : `<code>${escape(c.code)}</code>`;
              return `<tr><th scope="row">${code}</th><td>${escape(c.meaning)}</td></tr>`;
            }).join("\n            ")}
          </tbody></table></div>
        </section>`).join("\n        ");
}

/** Links to the hub and to the related child pages of `record`, then any related guides. */
export function renderSiblings(record, children) {
  const bySlug = new Map(children.map((c) => [c.slug, c]));
  const links = [`<a href="/tools/metar-codes.html">All METAR codes</a>`]
    .concat(record.related.filter((s) => bySlug.has(s)).map((s) => `<a href="${childUrl(s)}">${escape(bySlug.get(s).h1)}</a>`))
    .concat((record.guides ?? []).map(([href, text]) => `<a href="${href}">${escape(text)}</a>`));
  return `<p class="mc-links">${links.join("")}</p>`;
}

/** The body of a child page below its header, in the order of the plan; `product` is the shared product block. */
export function renderChild(record, children, product) {
  const code = escape(record.code);
  const section = (title, html) => `<section>
          <h2>${title}</h2>
          ${html}
        </section>`;
  const list = (items) => `<ul>${items.map((x) => `<li>${x}</li>`).join("")}</ul>`;
  const looks = record.lookAlikes.map(([other, text]) => {
    const page = children.find((c) => c.code === other);
    const name = page ? `<a href="${childUrl(page.slug)}"><code>${escape(other)}</code></a>` : `<code>${escape(other)}</code>`;
    return `<li>${name}: ${text}</li>`;
  });
  const faq = record.faq.map(({ q, a }) => `<details>
            <summary>${escape(q)}</summary>
            <p>${a}</p>
          </details>`).join("\n          ");
  return [
    section(`What ${code} means`, `${record.meaning}
          <p class="mc-format"><span>Format</span> ${record.format}</p>`),
    section(`${code} in a real METAR`, `${record.examples.map(renderReport).join("\n          ")}${record.exampleNote ? `
          <p>${record.exampleNote}</p>` : ""}`),
    product,
    section(record.criteriaTitle ?? `When ${code} is reported`, list(record.criteria)),
    record.usIcao ? section("US and ICAO differences", list(record.usIcao)) : "",
    section(`Codes that look like ${code}`, `<ul>${looks.join("")}</ul>`),
    section("What it means for your flight", record.flight),
    `<section class="faq" aria-labelledby="faq-title">
          <h2 id="faq-title">FAQ</h2>
          ${faq}
        </section>`,
    section("More METAR codes", renderSiblings(record, children)),
  ].filter(Boolean).join("\n        ");
}

function start() {
  const search = document.getElementById("mc-search");
  if (!search) return;
  const rows = [...document.querySelectorAll(".mc-key tbody tr")].map((tr) => ({ tr, text: tr.textContent.toLowerCase() }));
  const groups = [...document.querySelectorAll(".mc-group")];
  const empty = document.getElementById("mc-empty");
  search.addEventListener("input", () => {
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    for (const { tr, text } of rows) tr.hidden = !words.every((w) => text.includes(w));
    for (const g of groups) g.hidden = !g.querySelector("tbody tr:not([hidden])");
    empty.hidden = groups.some((g) => !g.hidden);
  });
}

if (typeof document !== "undefined") start();
