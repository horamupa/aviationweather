// The app's logbook in the browser: totals, 14 CFR 61.57 recency, flight review, medical and the CSV file.
// The rules are those of Aviation Weather/Features/Logbook (LogbookRecency, LogbookTotals, LogbookCSV, LogbookFormModel).
// A day is an ISO string, "2026-12-25": it sorts, compares and fills a date box as it is. Hours are whole tenths, 14 is 1.4 h.

const LANDING_DAYS = 90, LANDINGS = 3, INSTRUMENT_MONTHS = 6, APPROACHES = 6, REVIEW_MONTHS = 24, CLASS_MONTHS = 12, NEARING_DAYS = 30;

const CLASSES = {
  singleLand: ["Airplane single land", "ASEL"],
  tailwheel: ["Airplane single land, tailwheel", "ASEL Tailwheel"],
  multiLand: ["Airplane multi land", "AMEL"],
  singleSea: ["Airplane single sea", "ASES"],
  multiSea: ["Airplane multi sea", "AMES"],
  other: ["Other", "Other"],
};
const ROLES = {
  pic: ["PIC", "PIC"],
  picDual: ["PIC and dual received", "PIC+DUAL"],
  sic: ["SIC", "SIC"],
  dual: ["Dual received", "DUAL"],
  solo: ["Solo", "SOLO"],
};
const MEDICALS = {
  privateUnder40: [60, "60 months: private privileges, under 40 at exam"],
  privateOver40: [24, "24 months: private privileges, 40 or older at exam"],
  commercial: [12, "12 months: commercial privileges, or ATP PIC under 40 at exam"],
  atpOver40: [6, "6 months: ATP PIC, 40 or older at exam"],
  basicMed: [24, "24 months: BasicMed course"],
};
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// MARK: Days

const iso = date => date.toISOString().slice(0, 10);
const parts = day => day.split("-").map(Number);
const addDays = (day, count) => { const [y, m, d] = parts(day); return iso(new Date(Date.UTC(y, m - 1, d + count))); };
const monthIndex = day => { const [y, m] = parts(day); return y * 12 + m - 1; };
const lastOfMonth = index => iso(new Date(Date.UTC(Math.floor(index / 12), index % 12 + 1, 0)));
/// The same day of another month, or that month's last day.
const addMonths = (day, count) => {
  const last = lastOfMonth(monthIndex(day) + count);
  return last.slice(8) < day.slice(8) ? last : last.slice(0, 8) + day.slice(8);
};
/// Today on the calendar of this device.
const deviceDay = (now = new Date()) => iso(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));
const shortDay = day => { const [, m, d] = parts(day); return `${MONTHS[m - 1].slice(0, 3)} ${d}`; };
const longDay = day => `${shortDay(day)}, ${parts(day)[0]}`;

export const lastLandingDay = day => addDays(day, LANDING_DAYS);
/// The last day of the month `months` calendar months after the month of `day`.
export const endOfMonth = (months, day) => lastOfMonth(monthIndex(day) + months);
const lastInstrumentDay = day => endOfMonth(INSTRUMENT_MONTHS, day);

// MARK: Rules

const sum = (items, count) => items.reduce((all, item) => all + count(item), 0);
const newestDay = flights => flights.map(flight => flight.date).sort().at(-1) ?? null;

/// The day of the `rank`-th newest of what `count` counts; `null` with fewer.
function newest(rank, flights, count) {
  let seen = 0;
  for (const flight of [...flights].sort((a, b) => b.date.localeCompare(a.date))) {
    seen += count(flight);
    if (seen >= rank) return flight.date;
  }
  return null;
}

/// "1.4" and "1,4" as 14. `null` when empty, NaN when it is no number or has more than one decimal: 1.25 is a typo.
export function tenths(text) {
  const typed = String(text).trim();
  if (!typed) return null;
  if (!/^-?(\d+([.,]\d*)?|[.,]\d+)$/.test(typed)) return NaN;
  const exact = Number(typed.replace(",", ".")) * 10, whole = Math.round(exact);
  return Math.abs(whole - exact) < 1e-9 ? whole : NaN;
}

const hoursText = value => (value / 10).toFixed(1);

export function totals(flights) {
  const inRoles = roles => sum(flights, flight => roles.includes(flight.role) ? flight.total : 0);
  return {
    total: sum(flights, flight => flight.total),
    pic: inRoles(["pic", "picDual", "solo"]),
    sic: inRoles(["sic"]),
    dual: inRoles(["dual", "picDual"]),
    solo: inRoles(["solo"]),
    night: sum(flights, flight => flight.night),
    crossCountry: sum(flights, flight => flight.crossCountry),
    instrument: sum(flights, flight => flight.instrument),
    simulated: sum(flights, flight => flight.simulated),
    landings: sum(flights, flight => flight.dayLandings + flight.nightLandings),
    approaches: sum(flights, flight => flight.approaches),
  };
}

/// A last day against today: `none`, `ahead`, `nearing` from 30 days before it, `ended`.
export function deadline(lastDay, today) {
  if (!lastDay) return { status: "none", lastDay: null };
  const status = today > lastDay ? "ended" : today >= addDays(lastDay, -NEARING_DAYS) ? "nearing" : "ahead";
  return { status, lastDay };
}

export const medicalDeadline = (exam, months, today) => deadline(exam ? endOfMonth(months, exam) : null, today);

/// 61.57(d) month by month, oldest first: past six calendar months after the last month that met the rule, only an IPC restores it.
function monthWalk(underInstruments, ipcs, today) {
  const approaches = new Map(), holds = new Set(), checks = new Set(ipcs.map(flight => monthIndex(flight.date)));
  for (const flight of underInstruments) {
    const month = monthIndex(flight.date);
    if (flight.approaches > 0) approaches.set(month, (approaches.get(month) ?? 0) + flight.approaches);
    if (flight.hold) holds.add(month);
  }
  const months = [...approaches.keys(), ...holds, ...checks];
  let ipcNeeded = false, lastMet = null;
  if (!months.length) return { ipcNeeded, lastMet };
  for (let month = Math.min(...months); month <= monthIndex(today); month++) {
    if (checks.has(month)) {
      ipcNeeded = false;
      lastMet = month;
      continue;
    }
    if (lastMet !== null && month - lastMet > INSTRUMENT_MONTHS) ipcNeeded = true;
    if (ipcNeeded) continue;
    const window = Array.from({ length: INSTRUMENT_MONTHS + 1 }, (_, back) => month - back);
    const count = sum(window, item => approaches.get(item) ?? 0);
    if (window.some(item => checks.has(item)) || (count >= APPROACHES && window.some(item => holds.has(item)))) lastMet = month;
  }
  return { ipcNeeded, lastMet };
}

/// 61.57(c) and (d). `null` until a flight has an approach, a hold or an IPC.
function instrumentRecency(flights, today) {
  const flown = flights.filter(flight => flight.date <= today);
  if (!flown.some(flight => flight.approaches > 0 || flight.hold || flight.ipc)) return null;
  const underInstruments = flown.filter(flight => flight.instrument + flight.simulated > 0);
  const ipcs = flown.filter(flight => flight.ipc);
  const first = `${lastOfMonth(monthIndex(today) - INSTRUMENT_MONTHS).slice(0, 8)}01`;
  const hold = newestDay(underInstruments.filter(flight => flight.hold));
  const newestHold = hold && lastInstrumentDay(hold) >= today ? hold : null;
  const sixth = newest(APPROACHES, underInstruments, flight => flight.approaches);
  const tested = sixth && hold ? lastInstrumentDay(sixth < hold ? sixth : hold) : null;
  const checked = ipcs.length ? lastInstrumentDay(newestDay(ipcs)) : null;
  const through = [tested, checked].filter(Boolean).sort().at(-1);
  const { ipcNeeded, lastMet } = monthWalk(underInstruments, ipcs, today);
  const status = ipcNeeded ? { kind: "ipcNeeded" }
    : through >= today ? { kind: "met", lastDay: through }
    : { kind: "short", makeUpBy: lastMet === null ? null : lastOfMonth(lastMet + INSTRUMENT_MONTHS) };
  return {
    approaches: sum(underInstruments.filter(flight => flight.date >= first), flight => flight.approaches),
    status, newestHold, holdLastDay: newestHold && lastInstrumentDay(newestHold),
  };
}

/// What 61.57 and 61.56 ask of the log, as counts and dates. Never an answer: the log does not know the takeoffs or who flew.
export function recency(flights, today) {
  const start = addDays(today, -LANDING_DAYS), classStart = addMonths(today, -CLASS_MONTHS);
  const recent = flights.filter(flight => flight.date >= start && flight.date <= today);
  const flown = flights.filter(flight => flight.date >= classStart && flight.date <= today);
  const landingClass = flight => flight.aircraftClass === "tailwheel" ? "singleLand" : flight.aircraftClass;
  const landings = (list, count) => {
    const third = newest(LANDINGS, list, count);
    return { count: sum(list, count), lastDay: third && lastLandingDay(third) };
  };
  const all = flight => flight.dayLandings + flight.nightLandings;
  const classes = Object.keys(CLASSES).filter(name => flown.some(flight => landingClass(flight) === name));
  return {
    classes: (classes.length ? classes : ["singleLand"]).map(aircraftClass => {
      const list = recent.filter(flight => landingClass(flight) === aircraftClass);
      return { aircraftClass, all: landings(list, all), nightFullStop: landings(list, flight => flight.nightLandings) };
    }),
    tailwheel: flown.some(flight => flight.aircraftClass === "tailwheel")
      ? landings(recent.filter(flight => flight.aircraftClass === "tailwheel"), all) : null,
    instrument: instrumentRecency(flights, today),
    flightReview: (day => deadline(day && endOfMonth(REVIEW_MONTHS, day), today))(
      newestDay(flights.filter(flight => flight.review && flight.date <= today))),
  };
}

// MARK: CSV

const HEADER = [
  "Date", "From", "To", "Aircraft Type", "Registration", "Total", "PIC", "SIC", "Dual Received", "Solo", "Night", "Cross Country",
  "Instrument", "Simulated Instrument", "Landings", "Night Landings", "Approaches", "Holds", "Class", "Flight Review", "IPC", "Remarks",
];
const oldestFirst = (a, b) => a.date.localeCompare(b.date) || a.loggedAt - b.loggedAt;

/// The header and one row per flight, oldest first.
function csvRows(flights) {
  const flag = isSet => isSet ? "1" : "0";
  return [HEADER, ...[...flights].sort(oldestFirst).map(flight => {
    const seat = totals([flight]);
    return [
      flight.date, flight.from, flight.to, flight.aircraft, flight.registration, hoursText(seat.total), hoursText(seat.pic),
      hoursText(seat.sic), hoursText(seat.dual), hoursText(seat.solo), hoursText(seat.night), hoursText(seat.crossCountry),
      hoursText(seat.instrument), hoursText(seat.simulated), String(seat.landings), String(flight.nightLandings),
      String(flight.approaches), flag(flight.hold), CLASSES[flight.aircraftClass][1], flag(flight.review), flag(flight.ipc), flight.remarks,
    ];
  })];
}

/// RFC 4180, lines ending in CRLF. The file starts with a byte order mark, added at download.
export function csv(flights) {
  const field = value => /[,"\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
  return csvRows(flights).map(row => `${row.map(field).join(",")}\r\n`).join("");
}

export const csvName = today => `AviationWeather-logbook-${today}.csv`;

// MARK: Flights

export const flight = fields => ({
  id: "", sample: false, loggedAt: 0, date: "", from: "", to: "", aircraft: "", registration: "", aircraftClass: "singleLand", role: "pic",
  total: 0, night: 0, crossCountry: 0, instrument: 0, simulated: 0, dayLandings: 0, nightLandings: 0, approaches: 0,
  hold: false, ipc: false, review: false, remarks: "", ...fields,
});

/// Eight flights counted back from today, two night full stops among them: one short.
export function sampleFlights(today) {
  return [
    [10, { from: "KGCK", to: "KICT", total: 14, crossCountry: 14, dayLandings: 2 }],
    [16, { from: "KICT", to: "KGCK", total: 21, night: 8, crossCountry: 21, dayLandings: 1, nightLandings: 2 }],
    [23, { from: "KICT", to: "KICT", total: 12, simulated: 6, dayLandings: 3, approaches: 3, hold: true,
      remarks: "KICT ILS 01L, ILS 19R, RNAV (GPS) Y 14; hold; safety pilot J. Smith" }],
    [31, { from: "KSLN", to: "KICT", total: 10, crossCountry: 10, dayLandings: 2 }],
    [31, { from: "KICT", to: "KSLN", total: 9, crossCountry: 9, dayLandings: 1 }],
    [52, { from: "KICT", to: "KICT", total: 8, dayLandings: 3 }],
    [66, { from: "KICT", to: "KICT", total: 18, crossCountry: 18, dayLandings: 2, remarks: "KMHK and back" }],
    [256, { from: "KICT", to: "KICT", total: 13, dayLandings: 4, review: true, remarks: "Flight review" }],
  ].map(([daysAgo, fields], index) => flight({
    id: `sample-${index}`, sample: true, loggedAt: -index, date: addDays(today, -daysAgo), aircraft: "Piper PA-28", registration: "N12345", ...fields,
  }));
}

const HOURS = [["total", "Total time"], ["night", "Night"], ["crossCountry", "Cross-country"], ["instrument", "Instrument"], ["simulated", "Simulated instrument"]];

/// What is typed on the sheet: the hours are text, the rest as in a flight.
export const draftOf = item => ({ ...item, ...Object.fromEntries(HOURS.map(([key]) => [key, item[key] ? String(item[key] / 10) : ""])) });

/// Red fields, prompts and whether Save works. Total time takes 0.1 to 24.0 h; no part is longer than the total.
export function checkDraft(draft) {
  const total = tenths(draft.total);
  const invalid = { total: total !== null && !(total >= 1 && total <= 240) };
  for (const [key] of HOURS.slice(1)) {
    const part = tenths(draft[key]);
    invalid[key] = part !== null && !(part >= 0 && part <= (total || 240));
  }
  return {
    invalid,
    canSave: total !== null && draft.date >= "1920-01-01" && !Object.values(invalid).includes(true),
    routeMissing: [draft.from, draft.to, draft.registration].some(text => !text.trim()),
    instrumentMissing: (draft.approaches > 0 || draft.hold) && !((tenths(draft.instrument) || 0) + (tenths(draft.simulated) || 0)),
    hasSimulated: tenths(draft.simulated) > 0,
  };
}

/// The flight as Save writes it: hours in tenths, codes in capitals.
export function flightOf(draft) {
  const code = text => text.trim().toUpperCase();
  return {
    ...draft, from: code(draft.from), to: code(draft.to), registration: code(draft.registration),
    aircraft: draft.aircraft.trim(), remarks: draft.remarks.trim(),
    ...Object.fromEntries(HOURS.map(([key]) => [key, tenths(draft[key]) || 0])),
  };
}

// MARK: HTML

const esc = text => String(text).replace(/[&<>"]/g, sign => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[sign]);

const row = (key, title, value, caution = false, note = "") =>
  `<div class="lb-row" data-row="${key}"><span>${title}${note && `<small>${note}</small>`}</span><b${caution ? ' class="lb-caution"' : ""}>${value}</b></div>`;

const deadlineText = ({ status, lastDay }) =>
  status === "none" ? "Not logged" : `${status === "ended" ? "Ended" : "to"} ${longDay(lastDay)}`;
const isCaution = ({ status }) => status === "nearing" || status === "ended";

function medicalRow(medical, today) {
  const due = medicalDeadline(medical?.exam, medical && MEDICALS[medical.validity][0], today);
  return `<button type="button" class="lb-row" data-act="medical" data-row="medical"><span>Medical</span><b${isCaution(due) ? ' class="lb-caution"' : ""}>${deadlineText(due)}</b></button>`;
}

function recencyRows(flights, today) {
  const { classes, tailwheel, instrument, flightReview } = recency(flights, today);
  const landings = (key, title, { count, lastDay }, note) =>
    row(key, title, `${count} of ${LANDINGS}${lastDay ? ` · to ${shortDay(lastDay)}` : ""}`, !lastDay, note);
  const rows = classes.flatMap(({ aircraftClass, all, nightFullStop }) => {
    const note = classes.length > 1 ? CLASSES[aircraftClass][0] : "";
    return [
      landings(`landings-${aircraftClass}`, "Landings, 90 days", all, note),
      landings(`night-${aircraftClass}`, "Night full stop, 90 days", nightFullStop, note),
    ];
  });
  if (tailwheel) rows.push(landings("tailwheel", "Tailwheel, full stop", tailwheel));
  if (instrument) {
    const { status, approaches, newestHold, holdLastDay } = instrument, met = status.kind === "met";
    const count = `${approaches} of ${APPROACHES}`;
    const text = met ? `${count} · to ${shortDay(status.lastDay)}`
      : status.kind === "ipcNeeded" ? "IPC needed by the flights logged here"
      : status.makeUpBy ? `${count} · make up by ${shortDay(status.makeUpBy)}` : count;
    rows.push(
      row("approaches", "Approaches, 6 calendar months", text, !met),
      row("holding", "Holding, 6 calendar months", newestHold ? `${shortDay(newestHold)} · to ${shortDay(holdLastDay)}` : "None", !newestHold && !met),
    );
  }
  rows.push(row("review", "Flight review", deadlineText(flightReview), isCaution(flightReview)));
  return rows.join("\n");
}

function totalsRows(flights, isOpen) {
  const all = totals(flights), hours = value => `${hoursText(value)} h`;
  const rows = [
    ["PIC", hours(all.pic)], ["SIC", hours(all.sic)], ["Dual received", hours(all.dual)], ["Solo", hours(all.solo)], ["Night", hours(all.night)],
    ["Cross-country", hours(all.crossCountry)], ["Instrument", hours(all.instrument)], ["Simulated instrument", hours(all.simulated)],
    ["Landings", all.landings], ["Approaches", all.approaches],
  ];
  return `<details class="lb-group" id="lb-totals"${isOpen ? " open" : ""}>
<summary class="lb-row" data-row="total"><span>Logged here</span><b>${hours(all.total)}</b></summary>
${rows.map(([title, value]) => row(`total-${title}`, title, value)).join("\n")}
</details>`;
}

function monthSections(flights) {
  const months = new Map();
  for (const item of [...flights].sort(oldestFirst).reverse()) {
    const month = item.date.slice(0, 7);
    months.set(month, [...(months.get(month) ?? []), item]);
  }
  return [...months].map(([month, list]) => {
    const [year, number] = parts(month);
    return `<h3>${MONTHS[number - 1]} ${year} · ${hoursText(sum(list, item => item.total))} h</h3>
<div class="lb-group">
${list.map(item => {
      const route = [item.from, item.to].filter(Boolean).join("–");
      const line = [shortDay(item.date), route, hoursText(item.total)].filter(Boolean).join(" · ");
      const details = [item.aircraft, item.registration, ROLES[item.role][1]].filter(Boolean).join(" · ");
      return `<button type="button" class="lb-flight" data-act="edit" data-id="${esc(item.id)}">${esc(line)}<small>${esc(details)}</small></button>`;
    }).join("\n")}
</div>`;
  }).join("\n");
}

const icon = path => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="${path}"/></svg>`;

/// The Logbook screen. `state`: flights, medical `{ exam, validity }` or null, isTotalsOpen.
export function renderLogbook({ flights, medical, isTotalsOpen = false }, today) {
  const isEmpty = !flights.length;
  return `<div class="lb-bar">
<h2>Logbook</h2>
${isEmpty ? "" : `<button type="button" data-act="export" aria-label="Export logbook">${icon("M12 15V3.5M8 7l4-3.5L16 7M7 11H5v9.5h14V11h-2")}</button>`}
<button type="button" data-act="add" aria-label="Add flight">${icon("M12 4v16M4 12h16")}</button>
</div>
${isEmpty ? `<div class="lb-group">
${medicalRow(medical, today)}
</div>
<p class="lb-empty"><b>No flights</b>Add your first flight with the + button.</p>` : `<h3>Recency</h3>
<div class="lb-group">
${recencyRows(flights, today)}
${medicalRow(medical, today)}
</div>
<p class="lb-foot">Counts only flights logged here. If your instrument recency lapsed before these flights, an IPC is still required. The landing rows apply with anyone on board, the approach rows to any IFR flight as PIC. 14 CFR 61.57 asks for takeoffs too, flown by you, in the same category, class and type. The approach rows do not check tracking or category. Your logbook decides.</p>
${totalsRows(flights, isTotalsOpen)}
${monthSections(flights)}`}`;
}

/// The file as a table, every column of it.
export function renderCSVPreview(flights) {
  const [head, ...rows] = csvRows(flights);
  return `<table>
<thead><tr>${head.map(name => `<th scope="col">${name}</th>`).join("")}</tr></thead>
<tbody>
${rows.map(cells => `<tr>${cells.map(cell => `<td>${esc(cell)}</td>`).join("")}</tr>`).join("\n")}
</tbody>
</table>`;
}

/// The line under the phone: the sample leaves and returns, the visitor's own flights stay.
export function renderNote(flights) {
  const button = label => `<button type="button" id="lb-sample">${label}</button>`;
  if (!flights.some(item => item.sample)) return button("Bring back the sample");
  return flights.every(item => item.sample)
    ? `Sample flights. Add yours, or ${button("start with an empty logbook")}.`
    : `Sample flights and yours. ${button("Remove the sample")}`;
}

const sheetBar = (title, isReady) => `<div class="lb-sheet-bar">
<button type="button" data-act="cancel">Cancel</button><h2 id="lb-sheet-title" tabindex="-1">${title}</h2><button type="submit"${isReady ? "" : " disabled"}>Save</button>
</div>`;

function renderFlightSheet(draft, isEditing) {
  const text = (key, title, prompt = "", capitals = "characters") => `<label class="lb-row"><span>${title}</span><input name="${key}" value="${esc(draft[key])}" placeholder="${prompt}" autocomplete="off" autocapitalize="${capitals}" spellcheck="false"></label>`;
  const select = (key, title, options) => `<label class="lb-row"><span>${title}</span><select name="${key}">${Object.entries(options).map(([value, [name]]) => `<option value="${value}"${draft[key] === value ? " selected" : ""}>${name}</option>`).join("")}</select></label>`;
  const stepper = (key, title, most) => `<div class="lb-row lb-stepper"><span><i data-title="${key}">${title}</i>: <output name="${key}">${draft[key]}</output></span><button type="button" data-step="-1" data-for="${key}" data-most="${most}" aria-label="${title}, one less">−</button><button type="button" data-step="1" data-for="${key}" data-most="${most}" aria-label="${title}, one more">+</button></div>`;
  const toggle = (key, title) => `<label class="lb-row"><span>${title}</span><input type="checkbox" role="switch" name="${key}"${draft[key] ? " checked" : ""}></label>`;
  return `<form novalidate autocomplete="off">
${sheetBar(isEditing ? "Edit flight" : "New flight", false)}
<div class="lb-group">
<label class="lb-row"><span>Date</span><input type="date" name="date" min="1920-01-01" value="${draft.date}"></label>
${text("from", "From", "ICAO")}
${text("to", "To", "ICAO")}
${text("aircraft", "Aircraft", "", "words")}
${text("registration", "Registration", "N12345")}
${select("aircraftClass", "Class", CLASSES)}
${select("role", "Role", ROLES)}
</div>
<p class="lb-foot" data-hint="routeMissing">14 CFR 61.51 asks for the route and the aircraft's identification.</p>
<h3>Hours</h3>
<div class="lb-group">
${HOURS.map(([key, title]) => `<label class="lb-row"><span>${title}</span><input class="lb-hours" name="${key}" value="${esc(draft[key])}" placeholder="–" inputmode="decimal"></label>`).join("\n")}
</div>
<p class="lb-foot">In tenths, as on the Hobbs: 1.4. Total time is needed.</p>
<div class="lb-group">
${stepper("dayLandings", "Day landings", 50)}
${stepper("nightLandings", "Night full stop", 50)}
</div>
<p class="lb-foot">Only what you flew yourself. Night full stop: takeoff and landing from 1 hour after sunset to 1 hour before sunrise (14 CFR 61.57). Night hours start earlier, at the end of civil twilight.</p>
<div class="lb-group">
${stepper("approaches", "Approaches", 30)}
${toggle("hold", "Holding")}
${toggle("ipc", "IPC or instrument checkride")}
</div>
<p class="lb-foot lb-caution" data-hint="instrumentMissing">Approaches and holding count only with instrument or simulated time on this flight.</p>
<p class="lb-foot">An approach counts only in actual or simulated instrument conditions. In actual, they must exist at or beyond the final approach fix. Simulated conditions continue to minimums.</p>
<div class="lb-group">
${toggle("review", "Flight review completed, or checkride")}
</div>
<p class="lb-foot">A WINGS phase counts too. Your instructor's endorsement is the record.</p>
<div class="lb-group"><textarea name="remarks" rows="2" placeholder="Remarks" aria-label="Remarks">${esc(draft.remarks)}</textarea></div>
<p class="lb-foot" data-hint="hasApproaches">14 CFR 61.51(g): note the place and type of each approach here.</p>
<p class="lb-foot" data-hint="hasSimulated">Note the safety pilot's name here.</p>
${isEditing ? '<div class="lb-group"><button type="button" class="lb-row lb-delete" data-act="delete">Delete</button></div>' : ""}
</form>`;
}

function renderMedicalSheet(medical, today) {
  return `<form novalidate>
${sheetBar("Medical", Boolean(medical))}
<div class="lb-group"><label class="lb-row"><span>Exam date</span><input type="date" name="exam" min="1920-01-01" value="${medical?.exam ?? today}"></label></div>
<p class="lb-foot">For BasicMed, the date of the course. The physician exam runs its own 48 months.</p>
<h3 id="lb-valid">Valid for</h3>
<div class="lb-group" role="radiogroup" aria-labelledby="lb-valid">
${Object.entries(MEDICALS).map(([key, [, title]]) => `<label class="lb-row"><span>${title}</span><input type="radio" name="validity" value="${key}"${medical?.validity === key ? " checked" : ""}></label>`).join("\n")}
</div>
${medical ? '<div class="lb-group"><button type="button" class="lb-row lb-delete" data-act="remove-medical">Remove medical date</button></div>' : ""}
</form>`;
}

// MARK: Page

export function start() {
  const demo = document.getElementById("logbook-demo");
  if (!demo) return;
  const main = demo.querySelector(".lb-main"), sheet = demo.querySelector(".lb-sheet"), status = demo.querySelector("[role=status]");
  const note = document.getElementById("lb-note"), preview = document.getElementById("lb-csv");
  const download = document.getElementById("lb-download"), fileName = document.getElementById("lb-file");
  const state = { flights: sampleFlights(deviceDay()), medical: null, isTotalsOpen: false };
  let logged = 0;           // orders the flights of one day, newest entry last
  let isTonightOffered = true;  // the sheet opens on the night flight that is one short until a flight is saved
  let submit = null;        // what Save does on the open sheet

  const values = () => new Map([...main.querySelectorAll("[data-row]")].map(item => [item.dataset.row, item.querySelector("b").textContent]));

  /// Draws everything from `state` and lights the rows whose value changed.
  function draw() {
    const before = values(), scroll = main.scrollTop;
    main.innerHTML = renderLogbook(state, deviceDay());
    main.scrollTop = scroll;
    for (const item of main.querySelectorAll("[data-row]")) {
      if (before.has(item.dataset.row) && before.get(item.dataset.row) !== item.querySelector("b").textContent) item.classList.add("lb-changed");
    }
    note.innerHTML = renderNote(state.flights);
    preview.innerHTML = renderCSVPreview(state.flights);
    fileName.textContent = csvName(deviceDay());
    download.disabled = !state.flights.length;
  }

  function open(html, onSubmit) {
    sheet.innerHTML = html;
    sheet.hidden = false;
    sheet.scrollTop = 0;
    main.inert = true;
    submit = onSubmit;
    document.getElementById("lb-sheet-title").focus({ preventScroll: true });
  }

  function close(message = "", focus = "[data-act=add]") {
    sheet.hidden = true;
    sheet.innerHTML = "";
    main.inert = false;
    if (message) { draw(); main.scrollTop = 0; }
    status.textContent = message;
    main.querySelector(focus)?.focus({ preventScroll: true });
  }

  /// "Night full stop, 90 days 3 of 3 · to Mar 9": the changed rows for a screen reader.
  const changes = () => [...main.querySelectorAll(".lb-changed")].map(item => `${item.querySelector("span").textContent} ${item.querySelector("b").textContent}`).join(". ");

  function readFlight(form, base) {
    const draft = { ...base };
    for (const field of form.elements) {
      if (!field.name) continue;
      draft[field.name] = field.type === "checkbox" ? field.checked : field.tagName === "OUTPUT" ? Number(field.value) : field.value;
    }
    return draft;
  }

  function openFlight(draft, edited = null) {
    open(renderFlightSheet(draft, Boolean(edited)), form => {
      const typed = readFlight(form, draft);
      if (!checkDraft(typed).canSave) return;
      const saved = { ...flightOf(typed), sample: false };
      if (edited) {
        state.flights = state.flights.map(item => item === edited ? saved : item);
      } else {
        logged += 1;
        state.flights = [...state.flights, { ...saved, id: `own-${logged}`, loggedAt: logged }];
        isTonightOffered = false;
      }
      close("Flight saved.");
      status.textContent = `Flight saved. ${changes()}`;
    });
    const form = sheet.querySelector("form");
    const check = () => {
      const typed = readFlight(form, draft), result = checkDraft(typed);
      const hints = { ...result, hasApproaches: typed.approaches > 0 };
      for (const [key, isInvalid] of Object.entries(result.invalid)) form.elements[key].setAttribute("aria-invalid", isInvalid);
      for (const hint of form.querySelectorAll("[data-hint]")) hint.hidden = !hints[hint.dataset.hint];
      form.querySelector("[data-title=dayLandings]").textContent = typed.aircraftClass === "tailwheel" ? "Day full stop" : "Day landings";
      form.querySelector("[type=submit]").disabled = !result.canSave;
    };
    form.addEventListener("input", check);
    form.addEventListener("click", event => {
      const button = event.target.closest("[data-step]");
      if (button) {
        const output = form.elements[button.dataset.for];
        output.value = Math.min(Number(button.dataset.most), Math.max(0, Number(output.value) + Number(button.dataset.step)));
        check();
      }
      if (event.target.closest("[data-act=delete]")) {
        state.flights = state.flights.filter(item => item !== edited);
        close("Flight deleted.");
      }
    });
    check();
  }

  function addFlight() {
    const today = deviceDay();
    const last = [...state.flights].sort(oldestFirst).at(-1);
    const { from, to, aircraft, registration, aircraftClass, role } = last ?? flight();
    const tonight = isTonightOffered && state.flights.some(item => item.sample)
      ? { from: "KICT", to: "KSLN", total: 10, night: 10, crossCountry: 10, nightLandings: 1 } : {};
    openFlight(draftOf(flight({ date: today, from, to, aircraft, registration, aircraftClass, role, ...tonight })));
  }

  function openMedical() {
    open(renderMedicalSheet(state.medical, deviceDay()), form => {
      const { exam, validity } = Object.fromEntries(new FormData(form));
      if (!validity || !(exam >= "1920-01-01")) return;
      state.medical = { exam, validity };
      close("Medical saved.", "[data-act=medical]");
    });
    const form = sheet.querySelector("form");
    form.addEventListener("input", () => {
      form.querySelector("[type=submit]").disabled = !form.elements.validity.value || !(form.elements.exam.value >= "1920-01-01");
    });
    form.querySelector("[data-act=remove-medical]")?.addEventListener("click", () => {
      state.medical = null;
      close("Medical date removed.", "[data-act=medical]");
    });
  }

  function saveFile() {
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv(state.flights)], { type: "text/csv;charset=utf-8" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: csvName(deviceDay()) });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  main.addEventListener("click", event => {
    const button = event.target.closest("[data-act]");
    if (!button) return;
    const edited = state.flights.find(item => item.id === button.dataset.id);
    ({ add: addFlight, export: saveFile, medical: openMedical, edit: () => openFlight(draftOf(edited), edited) })[button.dataset.act]();
  });
  main.addEventListener("toggle", event => { state.isTotalsOpen = event.target.open; }, true);
  sheet.addEventListener("click", event => { if (event.target.closest("[data-act=cancel]")) close(); });
  sheet.addEventListener("submit", event => { event.preventDefault(); submit(event.target); });
  sheet.addEventListener("keydown", event => { if (event.key === "Escape") close(); });
  note.addEventListener("click", event => {
    if (!event.target.closest("button")) return;
    const own = state.flights.filter(item => !item.sample);
    const isSampleShown = own.length < state.flights.length;
    state.flights = isSampleShown ? own : [...own, ...sampleFlights(deviceDay()).filter(item => !own.some(({ id }) => id === item.id))];
    isTonightOffered = !isSampleShown && !own.length;
    close(isSampleShown ? "Sample removed." : "Sample is back.");
    note.querySelector("button").focus({ preventScroll: true });
  });
  download.addEventListener("click", saveFile);
  document.getElementById("lb-try").addEventListener("click", event => {
    event.preventDefault();
    demo.scrollIntoView({ block: "nearest" });
    if (sheet.hidden) addFlight();
  });
  draw();
  main.querySelectorAll(".lb-changed").forEach(item => item.classList.remove("lb-changed"));
}

if (typeof document !== "undefined") start();
