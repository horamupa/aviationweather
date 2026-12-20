// Pilot apps table: HTML for the static pages, and the filters that run on them.
// Pure functions first: a script imports them with pilot-apps-data.js to write the pages.
// In the browser the table is already in the HTML; the code below only hides rows.

const OS = { iphone: "iPhone", ipad: "iPad", android: "Android", watch: "Apple Watch", mac: "Mac", windows: "Windows", web: "Web" };
const DEVICE_CHIPS = ["iphone", "ipad", "android", "watch"];

const esc = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const isFree = (app) => app.tier === "Free" || app.tier === "Free plan";
export const countLabel = (n) => `${n} ${n === 1 ? "app" : "apps"}`;

/** Platform icons, drawn once per page and reused by every row. */
export const SPRITE = `<svg class="pa-sprite" aria-hidden="true" width="0" height="0">
  <symbol id="os-iphone" viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="2.6"/><path d="M10.8 5.2h2.4"/></symbol>
  <symbol id="os-ipad" viewBox="0 0 24 24"><rect x="3.5" y="2.5" width="17" height="19" rx="2.2"/><path d="M9.5 18.8h5"/></symbol>
  <symbol id="os-android" viewBox="0 0 24 24"><path d="M3 17.5a9 9 0 0 1 18 0zM7.6 9.9 5.8 6.8M16.4 9.9l1.8-3.1M8.6 14.2h.01M15.4 14.2h.01"/></symbol>
  <symbol id="os-watch" viewBox="0 0 24 24"><rect x="6" y="6.5" width="12" height="11" rx="3"/><path d="M8.5 6.5 9.2 2.5h5.6l.7 4M8.5 17.5l.7 4h5.6l.7-4M20 10.5v3"/></symbol>
  <symbol id="os-mac" viewBox="0 0 24 24"><rect x="4.5" y="4.5" width="15" height="11" rx="1.6"/><path d="M2 19h20"/></symbol>
  <symbol id="os-windows" viewBox="0 0 24 24"><path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/></symbol>
  <symbol id="os-web" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5.5 5 12.5 0 18M12 3c-5 5.5-5 12.5 0 18"/></symbol>
</svg>`;

function logo(app) {
  const src = app.url.startsWith("/") ? "/img/icon.webp" : app.domain && `https://www.google.com/s2/favicons?domain=${app.domain}&amp;sz=64`;
  return src
    ? `<img src="${src}" width="24" height="24" alt="" loading="lazy">`
    : `<span class="pa-letter" aria-hidden="true">${esc(app.name[0])}</span>`;
}

export function renderRow(app, categories) {
  const icons = Object.keys(OS).filter((os) => app.platforms.includes(os))
    .map((os) => `<span role="img" aria-label="${OS[os]}" title="${OS[os]}"><svg aria-hidden="true"><use href="#os-${os}"/></svg></span>`).join("");
  const category = categories.find((c) => c.slug === app.category).name;
  return `<tr data-cat="${app.category}" data-os="${app.platforms.join(" ")}"${isFree(app) ? " data-free" : ""}>`
    + `<th scope="row"><a href="${esc(app.url)}">${logo(app)}<span>${esc(app.name)}</span></a></th>`
    + `<td class="pa-cat"><span>${category}</span></td>`
    + `<td class="pa-os">${icons}</td>`
    + `<td class="pa-price"><b>${app.tier}</b>${app.price ? ` <span>${esc(app.price)}</span>` : ""}</td>`
    + `<td class="pa-best">${esc(app.best)}</td></tr>`;
}

export function renderTable(apps, categories) {
  return `<table class="pa-table">
          <thead><tr><th scope="col">App</th><th scope="col">Category</th><th scope="col">Platforms</th><th scope="col">Price</th><th scope="col">Best for</th></tr></thead>
          <tbody id="pa-rows">
            ${apps.map((app) => renderRow(app, categories)).join("\n            ")}
          </tbody>
        </table>
        <p class="pa-empty" id="pa-empty" hidden>No app matches all of these. <button type="button" class="pa-clear">Clear the filters</button></p>`;
}

/** Filters for `apps`. `lock` ("cat", "os" or "free") is the one the page has already made; a chip no row matches is left out. */
export function renderFilters(apps, categories, lock) {
  const chip = (group, value, label) => `<button type="button" data-${group}="${value}" aria-pressed="false">${label}</button>`;
  const devices = lock === "os" ? "" : DEVICE_CHIPS.filter((os) => apps.some((app) => app.platforms.includes(os))).map((os) => chip("os", os, OS[os])).join("");
  const free = lock === "free" ? "" : chip("free", "1", "Free or free plan");
  const cats = lock === "cat" ? "" : categories.filter((c) => apps.some((app) => app.category === c.slug)).map((c) => chip("cat", c.slug, c.name)).join("");
  const group = (label, chips) => chips && `<div class="pa-chips" role="group" aria-label="${label}">${chips}</div>`;
  return `<div class="pa-filters" id="pa-filters" hidden>
          <input id="pa-search" type="search" aria-label="Search apps" placeholder="Search apps" autocomplete="off">
          ${[group("Device and price", devices + free), group("Category", cats)].filter(Boolean).join("\n          ")}
        </div>
        <p class="pa-count"><span id="pa-count" aria-live="polite">${countLabel(apps.length)}</span> <button type="button" class="pa-clear" id="pa-reset" hidden>Clear filters</button></p>`;
}

/** The hub's table of split pages, each with the numbers a visitor compares. A zero stays blank: no listing confirmed, not none exist. */
export function renderHubSplits(splits, apps) {
  const row = (split) => {
    const own = apps.filter(split.filter);
    const has = (test) => `<td>${own.filter(test).length || ""}</td>`;
    return `<tr><th scope="row"><a href="/tools/pilot-apps/${split.slug}.html">${split.label}</a></th>${has(() => true)}${has(isFree)}${has((a) => a.platforms.includes("android"))}${has((a) => a.platforms.includes("watch"))}</tr>`;
  };
  return `<table class="pa-splits">
          <thead><tr><th scope="col">List</th><th scope="col">Apps</th><th scope="col">Free or free plan</th><th scope="col">Android</th><th scope="col">Apple Watch</th></tr></thead>
          <tbody>
            ${splits.map(row).join("\n            ")}
          </tbody>
        </table>`;
}

function start() {
  const rows = [...document.getElementById("pa-rows").rows].map((tr) => ({ tr, text: tr.textContent.toLowerCase() }));
  const filters = document.getElementById("pa-filters");
  const search = document.getElementById("pa-search");
  const picked = { cat: "", os: "", free: "" };

  function apply() {
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const { tr, text } of rows) {
      const match = (!picked.cat || tr.dataset.cat === picked.cat)
        && (!picked.os || tr.dataset.os.split(" ").includes(picked.os))
        && (!picked.free || "free" in tr.dataset)
        && words.every((word) => text.includes(word));
      tr.hidden = !match;
      if (match) shown += 1;
    }
    for (const button of filters.querySelectorAll("button")) {
      const [group, value] = Object.entries(button.dataset)[0];
      button.setAttribute("aria-pressed", String(picked[group] === value));
    }
    document.getElementById("pa-count").textContent = countLabel(shown);
    document.getElementById("pa-empty").hidden = shown > 0;
    document.getElementById("pa-reset").hidden = shown === 0 || !(words.length || picked.cat || picked.os || picked.free);
  }

  filters.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const [group, value] = Object.entries(button.dataset)[0];
    picked[group] = picked[group] === value ? "" : value;
    apply();
  });
  search.addEventListener("input", apply);
  for (const button of document.querySelectorAll(".pa-clear")) {
    button.addEventListener("click", () => {
      Object.assign(picked, { cat: "", os: "", free: "" });
      search.value = "";
      apply();
      search.focus();
    });
  }

  filters.hidden = false;
  apply();
}

if (typeof document !== "undefined") start();
