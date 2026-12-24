// IFR fuel under 14 CFR 91.167: taxi, destination, alternate and reserve rows from leg times and a cruise fuel flow.
// Rounding as in the E6B's fuelPlan (tools/e6b-computer-online.js): every row up to 0.1, the tanks down, endurance down.

/// To the next or the previous multiple of 1/`parts`, past floating point noise.
const up = (value, parts = 1) => Math.ceil(value * parts - 1e-9) / parts + 0;
const down = (value, parts = 1) => Math.floor(value * parts + 1e-9) / parts + 0;
const tenth = value => Math.round(value * 10) / 10 + 0;

/// Minutes in "1:15", "115" (the last two digits are minutes) and "75". `null` when empty, NaN when it is no time.
export function parseTime(text) {
  const typed = String(text).trim();
  if (!typed) return null;
  const [, hours, minutes] = typed.match(/^(\d{1,2}):([0-5]\d)$/) ?? typed.match(/^(\d{1,2})([0-5]\d)$/) ?? [];
  if (minutes) return hours * 60 + Number(minutes);
  return /^\d{1,2}$/.test(typed) ? Number(typed) : NaN;
}

/// "9.5" and "9,5". `null` when empty, NaN when it is no number.
export function parseNumber(text) {
  const typed = String(text).trim();
  if (!typed) return null;
  return /^(\d+([.,]\d*)?|[.,]\d+)$/.test(typed) ? Number(typed.replace(",", ".")) : NaN;
}

/// "0:27", "1:14".
export const timeText = minutes => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;

/// Fuel rows in one unit from minutes and a flow per hour. `spare` is negative when short.
export function ifrFuel({ destination, alternate = 0, flow, taxi = 0, reserve = 45, alternateRequired = true, onBoard }) {
  const rows = {
    taxi: up(taxi, 10),
    destination: up(flow * destination / 60, 10),
    alternate: alternateRequired ? up(flow * alternate / 60, 10) : 0,
    reserve: up(flow * reserve / 60, 10),
  };
  const required = tenth(rows.taxi + rows.destination + rows.alternate + rows.reserve);
  const tanks = down(onBoard, 10);
  return { ...rows, required, tanks, spare: tenth(tanks - required), endurance: down(tanks / flow * 60) };
}

const amount = (value, unit) =>
  `${value.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ${unit}`;

/// The rows the table, the bar and the copied text share.
function lines(input, fuel) {
  return [
    ["taxi", "Taxi and climb", "", fuel.taxi],
    ["destination", "To destination", timeText(input.destination), fuel.destination],
    ["alternate", "To alternate", input.alternateRequired ? timeText(input.alternate) : "1-2-3 met", fuel.alternate],
    ["reserve", "Reserve", timeText(input.reserve), fuel.reserve],
  ];
}

const verdict = (fuel, unit) => fuel.spare < 0
  ? `SHORT by ${amount(-fuel.spare, unit)}`
  : `${amount(fuel.spare, unit)} spare`;

/// The result block: rows, total, spare or short, endurance and the bar against the fuel on board.
export function renderResult(input, unit) {
  const fuel = ifrFuel(input);
  const rows = lines(input, fuel);
  const scale = Math.max(fuel.required, fuel.tanks);
  const width = value => `${tenth(value / scale * 100)}%`;
  const short = fuel.spare < 0;
  return `<table class="fuel-rows">
          <thead><tr><th scope="col">Row</th><th scope="col">Time</th><th scope="col">Fuel</th></tr></thead>
          <tbody>
${rows.map(([key, name, time, value]) => `            <tr><th scope="row"><i class="k-${key}"></i>${name}</th><td>${time}</td><td>${amount(value, unit)}</td></tr>`).join("\n")}
            <tr class="total"><th scope="row">Fuel required</th><td></td><td>${amount(fuel.required, unit)}</td></tr>
          </tbody>
        </table>
        <p class="fuel-verdict${short ? " short" : ""}"><b>${verdict(fuel, unit)}</b> with ${amount(fuel.tanks, unit)} usable on board. Endurance ${timeText(fuel.endurance)}.</p>
        <div class="fuel-bar" role="img" aria-label="Fuel required ${amount(fuel.required, unit)} against ${amount(fuel.tanks, unit)} on board">
${rows.filter(([, , , value]) => value > 0).map(([key, , , value]) => `          <span class="k-${key}" style="width: ${width(value)}"></span>`).join("\n")}
          <b style="left: ${width(fuel.tanks)}"></b>
        </div>
        <p class="fuel-key">White line: fuel on board.</p>`;
}

/// Plain lines for a nav log.
export function copyText(input, unit) {
  const fuel = ifrFuel(input);
  const row = (name, value) => `${name.padEnd(24)}${amount(value, unit).padStart(12)}`;
  return [
    "IFR fuel, 14 CFR 91.167",
    ...lines(input, fuel).map(([, name, time, value]) => row(time ? `${name} ${time}` : name, value)),
    row("Fuel required", fuel.required),
    row("Usable on board", fuel.tanks),
    verdict(fuel, unit),
    `Endurance ${timeText(fuel.endurance)}`,
  ].join("\n");
}

// MARK: Page

/// What is typed, or the box to fix and what to say.
function read(box) {
  const alternateRequired = !box("meets").checked;
  const time = (id, empty) => {
    const minutes = parseTime(box(id).value);
    if (minutes === null) return [id, empty];
    if (Number.isNaN(minutes)) return [id, "Type leg times as h:mm, such as 1:30."];
    return minutes;
  };
  const destination = time("leg-destination", "Type the time to the destination, such as 1:15.");
  if (Array.isArray(destination)) return { problem: destination };
  if (destination < 1) return { problem: ["leg-destination", "The time to the destination is at least 1 minute."] };
  const alternate = alternateRequired ? time("leg-alternate", "Type the time from the destination to the alternate, such as 0:27.") : 0;
  if (Array.isArray(alternate)) return { problem: alternate };
  const flow = parseNumber(box("flow").value);
  if (flow === null) return { problem: ["flow", "Type the fuel flow at normal cruise."] };
  if (!(flow > 0 && flow <= 9999)) return { problem: ["flow", "Type the fuel flow as a number, such as 9.5."] };
  const taxi = parseNumber(box("taxi").value) ?? 0;
  if (!(taxi >= 0 && taxi <= 99999)) return { problem: ["taxi", "Type taxi and climb fuel as a number, such as 1.5."] };
  const onBoard = parseNumber(box("on-board").value);
  if (onBoard === null) return { problem: ["on-board", "Type the usable fuel on board."] };
  if (!(onBoard > 0 && onBoard <= 99999)) return { problem: ["on-board", "Type the usable fuel on board as a number, such as 40."] };
  return { input: { destination, alternate, flow, taxi, reserve: Number(box("aircraft").value), alternateRequired, onBoard } };
}

export function start() {
  const root = document.getElementById("ifr-fuel");
  if (!root) return;
  const box = id => root.querySelector(`#${id}`);
  const result = box("fuel-result"), problem = box("fuel-problem"), copy = box("fuel-copy");
  let text = "";

  const draw = () => {
    const unit = box("unit").value;
    root.querySelectorAll(".u").forEach(label => { label.textContent = unit; });
    box("leg-alternate").disabled = box("meets").checked;
    root.querySelectorAll("[aria-invalid]").forEach(field => field.removeAttribute("aria-invalid"));
    const { input, problem: [id, message] = [] } = read(box);
    problem.textContent = message ?? "";
    if (id) { box(id).setAttribute("aria-invalid", "true"); return; }
    result.innerHTML = renderResult(input, unit);
    text = copyText(input, unit);
  };

  root.addEventListener("input", draw);
  root.addEventListener("change", draw);
  copy.addEventListener("click", () => {
    const done = label => { copy.textContent = label; setTimeout(() => { copy.textContent = "Copy breakdown"; }, 2000); };
    if (!navigator.clipboard) return done("Copy failed");
    navigator.clipboard.writeText(text).then(() => done("Copied"), () => done("Copy failed"));
  });
  draw();
}

if (typeof document !== "undefined") start();
