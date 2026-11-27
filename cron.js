// Standard 5-field cron: parse, explain in English, and compute upcoming runs in any IANA time zone.
// Browser: window.Muhurta. Node: require("./cron.js").
(function (root) {
"use strict";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const FIELDS = [
  { key: "minute", label: "Minute", min: 0, max: 59 },
  { key: "hour", label: "Hour", min: 0, max: 23 },
  { key: "dom", label: "Day of month", min: 1, max: 31 },
  { key: "month", label: "Month", min: 1, max: 12, names: MONTHS, offset: 1 },
  { key: "dow", label: "Day of week", min: 0, max: 7, names: DAYS, offset: 0 },
];

const MACROS = {
  "@yearly": "0 0 1 1 *",
  "@annually": "0 0 1 1 *",
  "@monthly": "0 0 1 * *",
  "@weekly": "0 0 * * 0",
  "@daily": "0 0 * * *",
  "@midnight": "0 0 * * *",
  "@hourly": "0 * * * *",
};

class CronError extends Error {
  constructor(message, field) { super(message); this.field = field; }
}

function parseValue(tok, f) {
  const up = tok.toUpperCase();
  if (f.names) {
    const k = f.names.indexOf(up);
    if (k >= 0) return k + f.offset;
  }
  if (!/^\d+$/.test(tok)) {
    if (/^[LW#]|[LW#]$/i.test(tok) || tok.includes("#")) throw new CronError(`${f.label}: "${tok}" uses L, W or #, which are Quartz extensions and not part of standard cron`, f.key);
    throw new CronError(`${f.label}: "${tok}" is not a number${f.names ? " or a name like " + f.names[1] : ""}`, f.key);
  }
  const v = Number(tok);
  if (v < f.min || v > f.max) throw new CronError(`${f.label}: ${v} is out of range (${f.min}-${f.max})`, f.key);
  return v;
}

function parseField(raw, f) {
  if (raw === "") throw new CronError(`${f.label} is empty`, f.key);
  const parts = [];
  for (const piece of raw.split(",")) {
    if (piece === "") throw new CronError(`${f.label}: empty item in the list "${raw}"`, f.key);
    let [range, stepStr, extra] = piece.split("/");
    if (extra !== undefined) throw new CronError(`${f.label}: "${piece}" has more than one "/"`, f.key);
    let step = 1;
    if (stepStr !== undefined) {
      if (!/^\d+$/.test(stepStr) || Number(stepStr) === 0) throw new CronError(`${f.label}: step "${stepStr}" must be a positive whole number`, f.key);
      step = Number(stepStr);
    }
    let a, b, star = false;
    if (range === "*" || range === "?") {
      if (range === "?" && f.key !== "dom" && f.key !== "dow") throw new CronError(`${f.label}: "?" is only meaningful for the day fields`, f.key);
      a = f.min; b = f.key === "dow" ? 6 : f.max; star = true;
    } else if (range.includes("-")) {
      const [x, y, z] = range.split("-");
      if (z !== undefined || x === "" || y === "") throw new CronError(`${f.label}: "${range}" is not a valid range`, f.key);
      a = parseValue(x, f); b = parseValue(y, f);
      if (f.key === "dow" && b === 7 && a > 0) b = 7;
      if (a > b) throw new CronError(`${f.label}: range ${x}-${y} runs backwards`, f.key);
    } else {
      a = parseValue(range, f);
      b = stepStr !== undefined ? (f.key === "dow" ? 6 : f.max) : a;
    }
    parts.push({ a, b, step, star, single: a === b && stepStr === undefined, raw: piece });
  }
  const set = new Set();
  for (const p of parts) for (let v = p.a; v <= p.b; v += p.step) set.add(f.key === "dow" && v === 7 ? 0 : v);
  const any = parts.length === 1 && parts[0].star && parts[0].step === 1;
  return { raw, parts, set, any, values: [...set].sort((x, y) => x - y) };
}

function parse(expr) {
  let src = String(expr).trim().replace(/\s+/g, " ");
  if (!src) throw new CronError("Type a cron expression, for example 0 9 * * 1-5");
  let macro = null;
  if (src.startsWith("@")) {
    const m = src.toLowerCase();
    if (m === "@reboot") return { macro: "@reboot", reboot: true, expanded: null };
    if (!MACROS[m]) throw new CronError(`Unknown shortcut ${src}. Known: ${Object.keys(MACROS).join(", ")}, @reboot`);
    macro = m;
    src = MACROS[m];
  }
  const raw = src.split(" ");
  if (raw.length !== 5) {
    let hint = "";
    if (raw.length === 6) hint = " This looks like a 6-field (with seconds or year) Quartz expression; standard cron has 5 fields.";
    throw new CronError(`Expected 5 fields (minute hour day-of-month month day-of-week), found ${raw.length}.${hint}`);
  }
  const out = { macro, expanded: src, reboot: false };
  FIELDS.forEach((f, k) => { out[f.key] = parseField(raw[k], f); });
  return out;
}

/* ---------- explanation ---------- */

const pad = (n) => String(n).padStart(2, "0");
const ordinal = (n) => {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd", "th", "th", "th", "th", "th", "th"][n % 10];
  return n + s;
};
const joinAnd = (xs) => (xs.length <= 1 ? xs.join("") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1]);

function partPhrase(p, fmt, unit, units) {
  if (p.star && p.step === 1) return `every ${unit}`;
  if (p.star) return `every ${p.step} ${units}`;
  if (p.single) return fmt(p.a);
  if (p.step === 1) return `${fmt(p.a)} through ${fmt(p.b)}`;
  return `every ${p.step} ${units} from ${fmt(p.a)} through ${fmt(p.b)}`;
}

function fieldPhrase(field, fmt, unit, units) {
  return joinAnd(field.parts.map((p) => partPhrase(p, fmt, unit, units)));
}

const allSingles = (field) => field.parts.every((p) => p.single);
const hourFmt = (h) => `${pad(h)}:00`;
const dayName = (d) => DAY_NAMES[d % 7];

function explain(c) {
  if (c.reboot) return "Once, when the cron daemon starts (usually at boot). It has no schedule, so there are no upcoming times.";
  const { minute, hour, dom, month, dow } = c;
  let time;

  if (allSingles(minute) && allSingles(hour) && minute.values.length * hour.values.length <= 8) {
    const times = [];
    for (const h of hour.values) for (const m of minute.values) times.push(`${pad(h)}:${pad(m)}`);
    time = `At ${joinAnd(times)}`;
  } else {
    if (minute.any) time = "Every minute";
    else if (minute.parts.length === 1 && minute.parts[0].star) time = `Every ${minute.parts[0].step} minutes`;
    else if (allSingles(minute)) time = `At minute ${joinAnd(minute.values.map(String))}`;
    else time = `At ${fieldPhrase(minute, (m) => `minute ${m}`, "minute", "minutes")}`.replace(/^At every/, "Every");

    if (hour.any) time += minute.any || (minute.parts.length === 1 && minute.parts[0].star) ? "" : " past every hour";
    else if (hour.parts.length === 1 && hour.parts[0].star) time += `, every ${hour.parts[0].step} hours`;
    else if (hour.parts.length === 1 && !hour.parts[0].single && hour.parts[0].step === 1) time += `, between ${pad(hour.parts[0].a)}:00 and ${pad(hour.parts[0].b)}:59`;
    else if (allSingles(hour) && hour.values.length === 1) time += `, between ${pad(hour.values[0])}:00 and ${pad(hour.values[0])}:59`;
    else time += `, in the hours ${fieldPhrase(hour, hourFmt, "hour", "hours")}`;
  }

  const bits = [];
  const domTxt = !dom.any ? (dom.parts.length === 1 && dom.parts[0].star
    ? `every ${dom.parts[0].step} days of the month`
    : `on the ${fieldPhrase(dom, ordinal, "day", "days")} of the month`) : null;
  const dowTxt = !dow.any ? (dow.parts.length === 1 && dow.parts[0].star
    ? `every ${dow.parts[0].step} days of the week`
    : `on ${fieldPhrase(dow, dayName, "day", "days")}`) : null;
  const starLike = (fd) => fd.parts.every((p) => p.star);
  if (domTxt && dowTxt) bits.push(!starLike(dom) && !starLike(dow) ? `${domTxt}, or ${dowTxt}` : `${domTxt}, and only ${dowTxt}`);
  else if (domTxt) bits.push(domTxt);
  else if (dowTxt) bits.push(dowTxt);
  if (!month.any) {
    bits.push(month.parts.length === 1 && month.parts[0].star
      ? `every ${month.parts[0].step} months`
      : `in ${fieldPhrase(month, (m) => MONTH_NAMES[m - 1], "month", "months")}`);
  }
  return [time].concat(bits).join(", ") + ".";
}

/* ---------- time zones ---------- */

const fmtCache = new Map();
function partsIn(tz, ms) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", weekday: "short" });
    fmtCache.set(tz, f);
  }
  const o = {};
  for (const p of f.formatToParts(new Date(ms))) o[p.type] = p.value;
  return { y: +o.year, mo: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute, s: +o.second };
}

/** Offset of tz from UTC at instant ms, in milliseconds. */
function offsetAt(tz, ms) {
  const p = partsIn(tz, ms);
  const asUTC = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);
  return asUTC - Math.floor(ms / 1000) * 1000;
}

/** Convert a wall-clock time in tz to a UTC instant. Returns null for times skipped by DST. */
function wallToUTC(tz, y, mo, d, h, mi) {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const cands = new Set([guess - offsetAt(tz, guess - 12 * 3600e3), guess - offsetAt(tz, guess + 12 * 3600e3), guess - offsetAt(tz, guess)]);
  const ok = [...cands].filter((t) => {
    const p = partsIn(tz, t);
    return p.y === y && p.mo === mo && p.d === d && p.h === h && p.mi === mi;
  });
  return ok.length ? Math.min(...ok) : null;
}

function validTimeZone(tz) {
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}

/** The next `count` run instants (ms since epoch) strictly after `from`, evaluated in tz. */
function nextRuns(c, count = 10, tz = "UTC", from = Date.now()) {
  if (c.reboot) return [];
  const now = partsIn(tz, from);
  const runs = [];
  const domRestricted = !c.dom.parts.every((p) => p.star);
  const dowRestricted = !c.dow.parts.every((p) => p.star);
  const base = Date.UTC(now.y, now.mo - 1, now.d);
  for (let k = 0; k < 366 * 30 && runs.length < count; k++) {
    const day = new Date(base + k * 86400e3);
    const y = day.getUTCFullYear(), mo = day.getUTCMonth() + 1, d = day.getUTCDate(), wd = day.getUTCDay();
    if (!c.month.set.has(mo)) continue;
    const domOk = c.dom.set.has(d), dowOk = c.dow.set.has(wd);
    // Vixie cron: when both day fields are restricted, either one matching is enough.
    const dayOk = domRestricted && dowRestricted ? domOk || dowOk : domOk && dowOk;
    if (!dayOk) continue;
    for (const h of c.hour.values) {
      if (k === 0 && h < now.h) continue;
      for (const mi of c.minute.values) {
        if (k === 0 && (h < now.h || (h === now.h && mi <= now.mi))) continue;
        const t = wallToUTC(tz, y, mo, d, h, mi);
        if (t !== null && t > from) runs.push(t);
        if (runs.length >= count) break;
      }
      if (runs.length >= count) break;
    }
  }
  return runs;
}

/** Turn a field back into the simplest builder mode, or "custom". */
function fieldMode(field, f) {
  const p = field.parts;
  if (p.length === 1 && p[0].star && p[0].step === 1) return { mode: "every" };
  if (p.length === 1 && p[0].star) return { mode: "step", step: p[0].step };
  if (p.every((x) => x.single)) return { mode: "specific", values: field.values };
  if (p.length === 1 && !p[0].star && /-/.test(p[0].raw)) return { mode: "range", a: p[0].a, b: p[0].b, step: p[0].step };
  return { mode: "custom", raw: field.raw };
}

const api = { parse, explain, nextRuns, partsIn, offsetAt, wallToUTC, validTimeZone, fieldMode, FIELDS, MACROS, MONTHS, DAYS, MONTH_NAMES, DAY_NAMES, CronError };
if (typeof module !== "undefined" && module.exports) module.exports = api;
root.Muhurta = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
