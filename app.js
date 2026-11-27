(function () {
"use strict";
const H = window.Muhurta;
const $ = (s) => document.querySelector(s);
const exprEl = $("#expr");
const tzEl = $("#tz");

const UNITS = {
  minute: ["minute", "minutes"],
  hour: ["hour", "hours"],
  dom: ["day", "days"],
  month: ["month", "months"],
  dow: ["day", "days"],
};
const PRESETS = [
  ["Every minute", "* * * * *"],
  ["Every 5 minutes", "*/5 * * * *"],
  ["Every 15 minutes", "*/15 * * * *"],
  ["Every hour, on the hour", "0 * * * *"],
  ["Every 6 hours", "0 */6 * * *"],
  ["Every day at midnight", "0 0 * * *"],
  ["Every day at 09:00", "0 9 * * *"],
  ["Weekdays at 09:00", "0 9 * * 1-5"],
  ["Weekends at 10:30", "30 10 * * 6,0"],
  ["Every Monday at 08:00", "0 8 * * 1"],
  ["Twice a day, 08:00 and 20:00", "0 8,20 * * *"],
  ["Office hours, every 30 min", "*/30 9-17 * * 1-5"],
  ["First day of every month", "0 0 1 * *"],
  ["1st and 15th at noon", "0 12 1,15 * *"],
  ["Quarterly", "0 0 1 1,4,7,10 *"],
  ["Once a year (@yearly)", "@yearly"],
];

/* ---------- builder ---------- */
const bstate = {};
const fieldMeta = Object.fromEntries(H.FIELDS.map((f) => [f.key, f]));
const pickRange = (f) => {
  const max = f.key === "dow" ? 6 : f.max;
  return Array.from({ length: max - f.min + 1 }, (_, k) => f.min + k);
};
const valueLabel = (f, v) => (f.key === "month" ? H.MONTHS[v - 1][0] + H.MONTHS[v - 1].slice(1).toLowerCase()
  : f.key === "dow" ? H.DAYS[v][0] + H.DAYS[v].slice(1).toLowerCase() : String(v));

function compress(values) {
  const v = [...values].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < v.length;) {
    let j = i;
    while (j + 1 < v.length && v[j + 1] === v[j] + 1) j++;
    if (j - i >= 2) out.push(`${v[i]}-${v[j]}`);
    else for (let k = i; k <= j; k++) out.push(String(v[k]));
    i = j + 1;
  }
  return out.join(",");
}

function compose(key) {
  const s = bstate[key];
  const f = fieldMeta[key];
  switch (s.mode) {
    case "every": return "*";
    case "step": return `${s.start === "*" ? "*" : s.start}/${Math.max(1, s.step | 0)}`;
    case "specific": return s.values.size ? compress(s.values) : "*";
    case "range": {
      const a = Math.min(s.a, s.b), b = Math.max(s.a, s.b);
      return `${a}-${b}${s.rstep > 1 ? "/" + s.rstep : ""}`;
    }
    default: return s.raw || "*";
  }
}

function options(f, selected, withStar) {
  const opts = withStar ? [`<option value="*"${selected === "*" ? " selected" : ""}>${f.key === "dow" || f.key === "month" ? "the first" : f.min}</option>`] : [];
  for (const v of pickRange(f)) opts.push(`<option value="${v}"${Number(selected) === v && selected !== "*" ? " selected" : ""}>${valueLabel(f, v)}</option>`);
  return opts.join("");
}

function buildBuilder() {
  const host = $("#builder");
  host.innerHTML = "";
  for (const f of H.FIELDS) {
    const key = f.key;
    const [unit, units] = UNITS[key];
    bstate[key] = { mode: "every", step: key === "minute" ? 5 : 2, start: "*", values: new Set(), a: f.min, b: key === "dow" ? 6 : f.max, rstep: 1, raw: "*" };
    const fs = document.createElement("fieldset");
    fs.className = "fb";
    fs.id = `fb-${key}`;
    fs.style.setProperty("--fc", `var(--f-${key})`);
    const named = key === "month" || key === "dow";
    fs.innerHTML = `
      <legend>${f.label}</legend>
      <div class="modes">
        ${[["every", `Every ${unit}`], ["step", `Every N ${units}`], ["specific", "Specific"], ["range", "Range"], ["custom", "Custom"]]
          .map(([m, l]) => `<label><input type="radio" name="mode-${key}" value="${m}"${m === "every" ? " checked" : ""}> ${l}</label>`).join("")}
      </div>
      <div class="body" data-mode="every"><p class="note">Matches every ${unit}.</p></div>
      <div class="body" data-mode="step" hidden><div class="row">
        <label>Every <input type="number" min="1" max="${f.max}" value="${bstate[key].step}" data-k="step" aria-label="Interval in ${units}"> ${units}</label>
        <label>starting at <select data-k="start" aria-label="Starting value">${options(f, "*", true)}</select></label>
      </div></div>
      <div class="body" data-mode="specific" hidden>
        <div class="picks${named ? " named" : ""}" role="group" aria-label="${f.label} values">
          ${pickRange(f).map((v) => `<button type="button" data-v="${v}" aria-pressed="false">${valueLabel(f, v)}</button>`).join("")}
        </div>
        <p class="note">Nothing selected means every ${unit}.</p>
      </div>
      <div class="body" data-mode="range" hidden><div class="row">
        <label>From <select data-k="a">${options(f, f.min, false)}</select></label>
        <label>to <select data-k="b">${options(f, key === "dow" ? 6 : f.max, false)}</select></label>
        <label>every <input type="number" min="1" max="${f.max}" value="1" data-k="rstep" aria-label="Step within the range"> ${unit}(s)</label>
      </div></div>
      <div class="body" data-mode="custom" hidden><div class="row">
        <label>Field text <input type="text" data-k="raw" value="*" spellcheck="false"></label>
      </div><p class="note">Any mix of lists, ranges and steps, like 1-5,10,20-30/5.</p></div>`;
    fs.addEventListener("change", (e) => onBuilderEdit(key, e));
    fs.addEventListener("input", (e) => { if (e.target.matches("input[type=number], input[type=text]")) onBuilderEdit(key, e); });
    fs.querySelector(".picks").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-v]");
      if (!b) return;
      const v = Number(b.dataset.v);
      const s = bstate[key];
      if (s.values.has(v)) s.values.delete(v); else s.values.add(v);
      b.setAttribute("aria-pressed", String(s.values.has(v)));
      writeFromBuilder();
    });
    host.append(fs);
  }
}

function showMode(key) {
  const fs = document.getElementById(`fb-${key}`);
  const mode = bstate[key].mode;
  fs.querySelectorAll(".body").forEach((b) => { b.hidden = b.dataset.mode !== mode; });
  fs.querySelectorAll(`input[name="mode-${key}"]`).forEach((r) => { r.checked = r.value === mode; });
}

function onBuilderEdit(key, e) {
  const s = bstate[key];
  const t = e.target;
  const f = fieldMeta[key];
  if (t.name === `mode-${key}`) {
    const previous = compose(key);
    s.mode = t.value;
    if (s.mode === "specific" && !s.values.size) {
      s.values.add(key === "dow" ? 1 : f.min);
      syncPicks(key);
    }
    if (s.mode === "custom") {
      s.raw = previous;
      document.querySelector(`#fb-${key} [data-k="raw"]`).value = previous;
    }
    showMode(key);
  } else if (t.dataset.k) {
    const k = t.dataset.k;
    if (k === "raw") s.raw = t.value.trim().replace(/\s+/g, "");
    else if (k === "start") s.start = t.value === "*" ? "*" : Number(t.value);
    else {
      const n = Number(t.value);
      if (!Number.isFinite(n) || n < (k === "a" || k === "b" ? f.min : 1)) return;
      s[k] = n;
    }
  }
  writeFromBuilder();
}

function syncPicks(key) {
  document.querySelectorAll(`#fb-${key} .picks button`).forEach((b) => b.setAttribute("aria-pressed", String(bstate[key].values.has(Number(b.dataset.v)))));
}

function writeFromBuilder() {
  exprEl.value = H.FIELDS.map((f) => compose(f.key)).join(" ");
  render({ fromBuilder: true });
}

function syncBuilder(c) {
  for (const f of H.FIELDS) {
    const key = f.key;
    const m = H.fieldMode(c[key], f);
    const s = bstate[key];
    const fs = document.getElementById(`fb-${key}`);
    s.mode = m.mode;
    s.raw = c[key].raw;
    if (m.mode === "step") {
      s.step = m.step;
      s.start = c[key].parts[0].raw.startsWith("*") ? "*" : c[key].parts[0].a;
      fs.querySelector('[data-k="step"]').value = s.step;
      fs.querySelector('[data-k="start"]').value = String(s.start);
    }
    if (m.mode === "specific") s.values = new Set(m.values);
    if (m.mode === "range") {
      s.a = m.a; s.b = Math.min(m.b, key === "dow" ? 6 : f.max); s.rstep = m.step;
      fs.querySelector('[data-k="a"]').value = String(s.a);
      fs.querySelector('[data-k="b"]').value = String(s.b);
      fs.querySelector('[data-k="rstep"]').value = s.rstep;
    }
    fs.querySelector('[data-k="raw"]').value = s.raw;
    syncPicks(key);
    showMode(key);
  }
}

/* ---------- time zones ---------- */
const localTz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; } })();
function fillZones() {
  let zones = [];
  try { zones = Intl.supportedValuesOf("timeZone"); } catch { /* older browsers */ }
  if (!zones.length) zones = ["UTC", "Europe/London", "Europe/Berlin", "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "Asia/Kolkata", "Asia/Singapore", "Asia/Tokyo", "Australia/Sydney"];
  const top = [localTz, "UTC"].filter((z, k, a) => a.indexOf(z) === k);
  const rest = zones.filter((z) => !top.includes(z));
  tzEl.innerHTML = top.map((z) => `<option value="${z}">${z === localTz ? `${z} (this device)` : z}</option>`).join("") +
    `<option disabled>──────────</option>` + rest.map((z) => `<option value="${z}">${z.replace(/_/g, " ")}</option>`).join("");
}

/* ---------- rendering ---------- */
function relTime(ms) {
  const m = Math.round(ms / 60000);
  if (m < 1) return "in under a minute";
  if (m < 60) return `in ${m} min`;
  const h = Math.floor(m / 60), mm = m % 60;
  if (h < 24) return mm ? `in ${h} h ${mm} min` : `in ${h} h`;
  const d = Math.floor(h / 24), hh = h % 24;
  if (d < 60) return hh ? `in ${d} d ${hh} h` : `in ${d} d`;
  if (d < 730) return `in about ${Math.round(d / 30.44)} months`;
  return `in about ${Math.round(d / 365.25)} years`;
}

let fmt, fmtTz;
function whenFmt(tz) {
  if (fmtTz !== tz) {
    fmtTz = tz;
    try {
      fmt = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "shortOffset" });
    } catch {
      fmt = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "short" });
    }
  }
  return fmt;
}

let lastParsed = null;
function renderRuns() {
  const ul = $("#runs");
  const tz = tzEl.value || "UTC";
  const now = Date.now();
  $("#now").textContent = `Now in ${tz}: ${whenFmt(tz).format(now)}`;
  ul.textContent = "";
  const empty = (msg) => { const li = document.createElement("li"); li.className = "none-row"; li.innerHTML = `<span class="none"></span>`; li.firstChild.textContent = msg; ul.append(li); };
  if (!lastParsed) { empty("Fix the expression to see upcoming runs."); return; }
  if (lastParsed.reboot) { empty("@reboot runs once at startup, so there is no calendar to show."); return; }
  const runs = H.nextRuns(lastParsed, 10, tz, now);
  if (!runs.length) { empty("This schedule never matches a real date (for example 30 February)."); return; }
  for (const t of runs) {
    const li = document.createElement("li");
    const w = document.createElement("span");
    w.className = "when";
    w.textContent = whenFmt(tz).format(t);
    const r = document.createElement("span");
    r.className = "rel";
    r.textContent = relTime(t - now);
    const time = document.createElement("time");
    time.dateTime = new Date(t).toISOString();
    time.append(w);
    li.append(time, r);
    ul.append(li);
  }
}

function renderFields(tokens, badKey) {
  const ol = $("#fields");
  ol.innerHTML = H.FIELDS.map((f, k) => {
    return `<li class="${f.key === badKey ? "bad" : ""}"><button type="button" data-key="${f.key}" title="Edit ${f.label.toLowerCase()} in the builder">
      <span class="v c-${f.key}"></span><span class="l">${f.label}</span></button></li>`;
  }).join("");
  ol.querySelectorAll(".v").forEach((el, k) => { el.textContent = tokens[k] === undefined ? "missing" : tokens[k]; });
}
$("#fields").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-key]");
  if (!b) return;
  const fs = document.getElementById(`fb-${b.dataset.key}`);
  fs.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  const r = fs.querySelector("input:checked");
  if (r) r.focus({ preventScroll: true });
});

function render({ fromBuilder = false } = {}) {
  const src = exprEl.value;
  let c = null, err = null;
  try { c = H.parse(src); } catch (e) { err = e; }
  lastParsed = c;
  exprEl.setAttribute("aria-invalid", String(!!err));
  $("#error").textContent = err ? err.message : "";
  const explain = $("#explain");
  if (c) {
    explain.textContent = H.explain(c);
    if (c.macro) {
      const s = document.createElement("span");
      s.className = "macro";
      s.textContent = `${c.macro} is shorthand for ${c.expanded}`;
      explain.append(s);
    }
    renderFields(c.reboot ? [] : c.expanded.split(" "), null);
    if (!fromBuilder && !c.reboot) syncBuilder(c);
  } else {
    explain.textContent = "";
    renderFields(src.trim().split(/\s+/).filter(Boolean), err && err.field);
  }
  renderRuns();
  writeHash();
}

/* ---------- hash & persistence ---------- */
function writeHash() {
  const p = new URLSearchParams({ cron: exprEl.value.trim(), tz: tzEl.value });
  history.replaceState(null, "", "#" + p.toString());
}
function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  return { cron: p.get("cron"), tz: p.get("tz") };
}

/* ---------- wiring ---------- */
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove("show"), 1400);
}

exprEl.addEventListener("input", () => render());
tzEl.addEventListener("change", () => {
  renderRuns();
  writeHash();
  try { localStorage.setItem("muhurta:tz", tzEl.value); } catch { /* ignore */ }
});
$("#copy").addEventListener("click", async () => {
  const text = exprEl.value.trim();
  try { await navigator.clipboard.writeText(text); toast("Copied"); }
  catch {
    exprEl.select();
    try { document.execCommand("copy"); toast("Copied"); } catch { toast("Copy is blocked here"); }
  }
});
$("#presets").innerHTML = PRESETS.map(([label, expr]) =>
  `<li><button type="button" data-expr="${expr}"><span class="pl">${label}</span><code>${expr}</code></button></li>`).join("");
$("#presets").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-expr]");
  if (!b) return;
  exprEl.value = b.dataset.expr;
  render();
});
window.addEventListener("hashchange", () => {
  const h = readHash();
  if (h.cron !== null && h.cron !== exprEl.value.trim()) { exprEl.value = h.cron; render(); }
});

const root = document.documentElement;
try { const t = localStorage.getItem("muhurta:theme"); if (t) root.dataset.theme = t; } catch { /* ignore */ }
$("#theme").addEventListener("click", () => {
  const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.theme = dark ? "light" : "dark";
  try { localStorage.setItem("muhurta:theme", root.dataset.theme); } catch { /* ignore */ }
});

/* ---------- boot ---------- */
fillZones();
buildBuilder();
const h = readHash();
let savedTz = null;
try { savedTz = localStorage.getItem("muhurta:tz"); } catch { /* ignore */ }
const tz = [h.tz, savedTz, localTz].find((z) => z && H.validTimeZone(z) && [...tzEl.options].some((o) => o.value === z));
tzEl.value = tz || "UTC";
exprEl.value = h.cron || "0 9 * * 1-5";
render();
setInterval(renderRuns, 30000);
})();
