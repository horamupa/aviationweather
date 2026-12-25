// Live map of pilot reports: the last 3 hours of PIREPs, each one decoded from its raw text.

import { airportBox } from "./airports.js";
import { Camera, glyph, html, mile, outlines, project, svg, wireMap } from "./map-view.js";
import { ageText, decode, face, feedURL, matches, parseFeed, ranked, sentence, thinned } from "./pirep-reports.js";

const $ = id => document.getElementById(id);
const MINUTE = 60000, REFRESH = 5 * MINUTE, PAGE = 30;
/// The 48 states: south-west and north-east corners.
const STATES = { from: project(24.4, -125), to: project(49.6, -66.7) };
/// Scale, in pixels for the whole world, from which the markers carry their level.
const LABELS_FROM = 14000;

/// `isFirstView` while nobody has moved it, so it can fit the 48 states again when the window changes. `picked` holds the ids in the open panel, the chosen one first.
const camera = new Camera();
let isFirstView = true;
let reports = [], loadedAt = null, isLoading = false, hasFailed = false;
let kind = "all", band = "any", field, picked = [], limit = PAGE;
let cities = [], markers = [], found = [];

/// The map follows at once, the list when the movement stops.
function setView(next) {
  camera.moveTo(next);
  draw();
  clearTimeout(setView.timer);
  setView.timer = setTimeout(renderList, 120);
}

/// Zooms around a point of the map, its centre by default.
function zoom(factor, point) {
  isFirstView = false;
  setView(camera.zoomed(factor, point));
}

function showStates() {
  isFirstView = true;
  setView(camera.fitted(STATES.from, STATES.to));
}

/// About 150 nm around an airport.
function showAirport(airport) {
  field = airport;
  isFirstView = false;
  setView({ ...project(airport.lat, airport.lon), scale: Math.min(camera.width, camera.height) / (300 * mile(airport.lat)) });
}

function draw() {
  const { width, height, scale } = camera;
  camera.hang($("land"), $("west"), $("east"));

  const isOnMap = ({ x, y }, margin) => x > -margin && y > -margin && x < width + margin && y < height + margin;
  // Cells are counted from the corner of the world, not of the screen: the markers stay the same while the map moves.
  const onMap = found.filter(report => isOnMap(camera.screen(report.at), 14));
  markers = thinned(onMap, ({ at }) => ({ x: at.x * scale, y: at.y * scale }), kind).map(marker => {
    const isPicked = marker.reports.some(({ id }) => id === picked[0]), lead = isPicked ? marker.reports.find(({ id }) => id === picked[0]) : marker.lead;
    return { ...marker, lead, isPicked, at: camera.screen(lead.at) };
  }).sort((a, b) => a.isPicked - b.isPicked);
  $("marks").replaceChildren(...markers.map(({ lead, isPicked, at }) => {
    const mark = glyph(lead, kind);
    mark.setAttribute("transform", `translate(${at.x} ${at.y})`);
    if (isPicked) mark.append(svg("circle", { class: "ring", r: 19 }));
    if (scale >= LABELS_FROM && lead.altitude) mark.append(svg("text", { y: face(lead, kind).tone === "severe" ? 26 : 23 }, `FL${String(lead.altitude / 100).padStart(3, "0")}`));
    return mark;
  }));

  // An airport gives way to the markers and to the airports before it.
  const placed = [], isFree = ({ x, y }) => placed.every(city => Math.abs(city.x - x) > 56 || Math.abs(city.y - y) > 26)
    && markers.every(({ at }) => Math.abs(at.x - x) > 26 || Math.abs(at.y - y + 5) > 20);
  for (const { code, at } of cities) {
    const point = camera.screen(at);
    if (!field?.codes.includes(code) && isOnMap(point, 0) && isFree(point)) placed.push({ ...point, code });
  }
  $("cities").replaceChildren(...placed.map(({ x, y, code }) => svg("g", { transform: `translate(${x} ${y})` }, svg("circle", { r: 2 }), svg("text", { y: -6 }, code))));

  $("home").replaceChildren();
  if (field) {
    const { x, y } = camera.screen(project(field.lat, field.lon));
    $("home").replaceChildren(svg("rect", { x: x - 5, y: y - 5, width: 10, height: 10 }), svg("text", { x, y: y - 11 }, field.codes[0]));
  }
}

const badge = report => report.urgent ? [html("b", "urgent", "Urgent")] : [];

function renderList() {
  const now = Date.now(), onMap = ranked(found.filter(report => {
    const { x, y } = camera.screen(report.at);
    return x >= 0 && y >= 0 && x <= camera.width && y <= camera.height;
  }), kind);
  const time = loadedAt && `${new Date(loadedAt).toISOString().slice(11, 16)}Z`;
  // Before the first reports the state stands on the map: an empty map alone reads as "no reports".
  $("first").hidden = Boolean(loadedAt);
  $("first-text").textContent = hasFailed && !isLoading ? "Pilot reports did not load." : "Loading pilot reports…";
  $("first-retry").hidden = !hasFailed || isLoading;
  $("status").textContent = !loadedAt ? "" : `${onMap.length} ${onMap.length === 1 ? "report" : "reports"} on the map · ${hasFailed ? `the update failed, these are from ${time}` : `updated ${time}`}`;
  $("retry").hidden = !loadedAt || !hasFailed;
  $("empty-text").textContent = `No pilot reports here in the last 3 hours${kind === "all" && band === "any" ? "" : " with these filters"}.`;
  $("empty").hidden = !loadedAt || onMap.length > 0;

  // The list is built again every minute for the ages, so the focus goes back to the row that had it.
  const focused = $("list").contains(document.activeElement) ? document.activeElement.dataset.id : null;
  $("list").replaceChildren(...onMap.slice(0, limit).map(report => {
    const { title, detail } = sentence(report, now, kind), button = html("button", "", svg("svg", { viewBox: "-15 -15 30 30", "aria-hidden": "true" }, glyph(report, kind)),
      html("span", "", html("strong", "", ...badge(report), title), html("small", "", detail)));
    button.type = "button";
    button.dataset.id = report.id;
    button.setAttribute("aria-pressed", report.id === picked[0]);
    button.onclick = () => pick(report, markers.find(marker => marker.reports.includes(report))?.reports);
    return html("li", "", button);
  }));
  if (focused) [...$("list").querySelectorAll("button")].find(button => button.dataset.id === focused)?.focus({ preventScroll: true });
  $("more").hidden = onMap.length <= limit;
  renderPanel(now);
}

function renderPanel(now) {
  const open = picked.map(id => found.find(report => report.id === id)).filter(Boolean);
  $("panel").hidden = !open.length;
  $("panel-title").textContent = open.length === 1 ? "Pilot report" : `${open.length} pilot reports here`;
  $("reports").replaceChildren(...open.map(report => {
    const { title, detail, facts } = sentence(report, now, kind);
    return html("article", "", html("h3", "", ...badge(report), title), html("p", "", detail), ...facts.length ? [html("p", "", facts.join(". ") + ".")] : [], html("p", "raw-report", report.text));
  }));
}

/// Opens a report together with the others under its marker.
function pick(report, others = []) {
  picked = [report, ...others.filter(other => other !== report)].map(({ id }) => id);
  draw();
  renderList();
  $("reports").scrollTop = 0;
  $("panel").scrollIntoView({ block: "nearest" });
}

function closePanel() {
  picked = [];
  draw();
  renderList();
}

/// After new reports or a new filter.
function refilter() {
  found = reports.filter(report => matches(report, { kind, band }));
  for (const button of $("kind").children) button.setAttribute("aria-pressed", button.value === kind);
  $("band").value = band;
  draw();
  renderList();
}

async function load() {
  if (isLoading) return;
  isLoading = true;
  $("retry").disabled = true;
  if (!loadedAt) renderList();
  try {
    const response = await fetch(feedURL(Date.now()), { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`${response.status} pireps`);
    reports = parseFeed(await response.text()).map(row => ({ ...decode(row), at: project(row.lat, row.lon) }));
    loadedAt = Date.now();
    hasFailed = false;
  } catch { hasFailed = true; }
  isLoading = false;
  $("retry").disabled = false;
  refilter();
}

async function loadLand() {
  const { paths, airports } = await outlines();
  $("world").replaceChildren(...paths.map(d => svg("path", { class: "land", d })));
  cities = airports.map(airport => ({ code: airport[0], at: project(airport[1], airport[2]) }));
  draw();
}

/// A tap opens the marker next to it.
function tap(point) {
  const distance = marker => Math.hypot(marker.at.x - point.x, marker.at.y - point.y);
  const nearest = markers.reduce((best, marker) => !best || distance(marker) <= distance(best) ? marker : best, null);
  if (nearest && distance(nearest) <= 22) pick(nearest.lead, nearest.reports);
}

function pan(x, y) {
  isFirstView = false;
  setView(camera.panned(x, y));
}

/// Once a minute and on coming back to the tab: the ages, and new reports every 5 minutes.
function tick() {
  if (document.hidden) return;
  if (!loadedAt || Date.now() - loadedAt >= REFRESH) load();
  else renderList();
}

async function start() {
  const map = $("map");
  new ResizeObserver(([{ contentRect: { width, height } }]) => {
    camera.width = width;
    camera.height = height;
    if (isFirstView) showStates(); else setView(camera);
  }).observe(map);
  const box = map.getBoundingClientRect();
  camera.width = box.width;
  camera.height = box.height;
  showStates();
  wireMap(map, { pan, zoom, tap });
  $("zoom-in").onclick = () => zoom(2);
  $("zoom-out").onclick = () => zoom(0.5);
  $("kind").onclick = event => { if (event.target.value) { kind = event.target.value; limit = PAGE; refilter(); } };
  $("band").onchange = () => { band = $("band").value; limit = PAGE; refilter(); };
  $("more").onclick = () => { limit += PAGE; renderList(); };
  $("close").onclick = closePanel;
  $("retry").onclick = $("first-retry").onclick = load;
  $("all").onclick = () => {
    kind = "all";
    band = "any";
    field = undefined;
    picked = [];
    limit = PAGE;
    history.replaceState(null, "", location.pathname);
    showStates();
    refilter();
  };
  document.addEventListener("visibilitychange", tick);
  setInterval(tick, MINUTE);
  load();
  loadLand().catch(() => { /* the markers and the list work without the outlines */ });
  const airport = await airportBox(airport => {
    picked = [];
    limit = PAGE;
    showAirport(airport);
    map.scrollIntoView({ block: "nearest" });
  });
  if (airport) showAirport(airport);
}

if (typeof document !== "undefined") start();
