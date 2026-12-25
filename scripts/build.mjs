// Builds the site: reads data/, checks it, computes all stats, writes dist/.
// No dependencies. Run: node scripts/build.mjs
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA = path.join(ROOT, "data");
const DIST = path.join(ROOT, "dist");

const errors = [];
const warnings = [];
const err = (file, msg) => errors.push(`${file}: ${msg}`);
const warn = (file, msg) => warnings.push(`${file}: ${msg}`);

// ---------- CSV ----------
function parseCSV(text) {
  const rows = [];
  let row = [], field = "", q = false;
  text = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else q = false;
      } else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((v) => v.trim() !== ""));
}

function readTable(rel, required) {
  const file = path.join(DATA, rel);
  const rows = parseCSV(fs.readFileSync(file, "utf8"));
  if (!rows.length) { err(rel, "file is empty"); return []; }
  const header = rows[0].map((h) => h.trim().toLowerCase());
  for (const col of required) if (!header.includes(col)) err(rel, `missing column "${col}" in the first row`);
  return rows.slice(1).map((r, i) => {
    const o = { _line: i + 2 };
    header.forEach((h, j) => (o[h] = (r[j] ?? "").trim()));
    return o;
  });
}

const isInt = (v) => /^\d+$/.test(v);
const isNum = (v) => v === "" || /^\d+(\.\d+)?$/.test(v);
const yes = (v) => /^(yes|y|true|1)$/i.test(v);
const listFiles = (dir) =>
  fs.existsSync(path.join(DATA, dir))
    ? fs.readdirSync(path.join(DATA, dir)).filter((f) => f.toLowerCase().endsWith(".csv")).sort()
    : [];

// ---------- settings, series, tiers ----------
const settings = JSON.parse(fs.readFileSync(path.join(DATA, "settings.json"), "utf8"));

const series = readTable("series.csv", ["id", "name"]).map((s) => ({
  id: s.id, name: s.name, showPrice: yes(s.show_price), showRound: yes(s.show_round),
  color: /^#[0-9a-f]{6}$/i.test(s.color || "") ? s.color : "#5b6472",
}));
for (const s of readTable("series.csv", ["id"])) if (s.color && !/^#[0-9a-f]{6}$/i.test(s.color)) warn("series.csv", `colour "${s.color}" for ${s.id} should look like #d7192a; using grey`);
const seriesIds = new Set(series.map((s) => s.id));
for (const s of series) if (s.id.includes("-")) err("series.csv", `series id "${s.id}" can't contain "-"`);

const tierNames = readTable("tiers.csv", ["tier"]).map((t) => t.tier);
const tierLookup = new Map(tierNames.map((t) => [t.toLowerCase(), t]));

// ---------- names ----------
const aliasRows = readTable("aliases.csv", ["name", "main"]);
const aliasToMain = new Map();
for (const a of aliasRows) {
  if (!a.name || !a.main) { err("aliases.csv", `line ${a._line} needs both a name and a main`); continue; }
  const k = a.name.toLowerCase();
  if (aliasToMain.has(k) && aliasToMain.get(k) !== a.main)
    err("aliases.csv", `"${a.name}" is listed as an alt of both "${aliasToMain.get(k)}" and "${a.main}"`);
  aliasToMain.set(k, a.main);
}
// follow chains, so "A,B" then "B,C" makes both A and B alts of C
for (const k of aliasToMain.keys()) {
  const seen = new Set([k]);
  let main = aliasToMain.get(k);
  while (aliasToMain.has(main.toLowerCase()) && !seen.has(main.toLowerCase())) { seen.add(main.toLowerCase()); main = aliasToMain.get(main.toLowerCase()); }
  if (seen.has(main.toLowerCase()) && main.toLowerCase() !== k) { err("aliases.csv", `"${main}" goes round in a circle. Each name should lead to one current name`); break; }
  aliasToMain.set(k, main);
}
// mains are case-insensitive too; the main's own spelling wins
const mainSpelling = new Map();
for (const m of new Set(aliasToMain.values())) mainSpelling.set(m.toLowerCase(), m);

const spellings = new Map(); // lower -> Map(spelling -> count)
function noteSpelling(name) {
  const k = name.toLowerCase();
  if (!spellings.has(k)) spellings.set(k, new Map());
  const m = spellings.get(k);
  m.set(name, (m.get(name) || 0) + 1);
}
function writtenAs(name) {
  const k = name.toLowerCase();
  if (aliasToMain.has(k)) return aliasToMain.get(k);
  if (mainSpelling.has(k)) return mainSpelling.get(k);
  const m = spellings.get(k);
  if (!m) return name;
  return [...m.entries()].sort((a, b) => b[1] - a[1])[0][0]; // most-used spelling
}

// ---------- tournaments ----------
const tourIndex = readTable("tournaments.csv", ["id", "series", "edition"]);
const resultFiles = listFiles("results").map((f) => f.replace(/\.csv$/i, ""));
const resultSet = new Set(resultFiles);
const indexIds = new Set();

const tours = [];
for (const t of tourIndex) {
  if (indexIds.has(t.id)) { err("tournaments.csv", `"${t.id}" is listed twice`); continue; }
  indexIds.add(t.id);
  if (!seriesIds.has(t.series)) err("tournaments.csv", `line ${t._line}: series "${t.series}" isn't in series.csv`);
  if (t.id !== `${t.series}-${t.edition}`) warn("tournaments.csv", `id "${t.id}" doesn't match series-edition "${t.series}-${t.edition}"`);
  if (!resultSet.has(t.id)) { warn("tournaments.csv", `no results file data/results/${t.id}.csv yet, so "${t.id}" is skipped`); continue; }
  tours.push({ id: t.id, series: t.series, edition: t.edition, winner: t.winner || "", extras: t.extra_ring_holders || "", notes: t.notes || "" });
}
for (const id of resultFiles) {
  if (indexIds.has(id)) continue;
  const dash = id.indexOf("-");
  const s = dash > 0 ? id.slice(0, dash) : id;
  if (!seriesIds.has(s)) {
    err(`results/${id}.csv`, `file name should start with a series id from series.csv (${[...seriesIds].join(", ")}) then "-", e.g. MPL-XIII.csv`);
    continue;
  }
  warn(`results/${id}.csv`, `not in tournaments.csv yet; added at the end. Add a row there to set its order and winner.`);
  tours.push({ id, series: s, edition: id.slice(dash + 1), winner: "", extras: "", notes: "" });
}

// tournaments recorded before Smogon IDs were required
const idExempt = new Set(settings.without_smogon_ids || []);

// read results (two passes: collect spellings, then resolve)
const rawResults = new Map();
for (const t of tours) {
  const rel = `results/${t.id}.csv`;
  const rows = readTable(rel, ["player", "team", "wins", "losses"]);
  for (const r of rows) {
    if (!r.player) { err(rel, `line ${r._line} has no player name`); continue; }
    if (!isInt(r.wins) || !isInt(r.losses)) err(rel, `line ${r._line} (${r.player}): wins and losses must be whole numbers`);
    if (!isNum(r.price || "")) err(rel, `line ${r._line} (${r.player}): price must be a number or blank`);
    if (!isNum(r.round || "")) err(rel, `line ${r._line} (${r.player}): round must be a number or blank`);
    if (!r.team) warn(rel, `line ${r._line} (${r.player}) has no team`);
    noteSpelling(r.player);
  }
  if (rows.length && !("smogon_id" in rows[0]) && !idExempt.has(t.id)) err(rel, `missing column "smogon_id" in the first row. New tournaments need each player's current Smogon username and ID`);
  rawResults.set(t.id, rows.filter((r) => r.player));
}

const ignorePairs = new Set(
  fs.existsSync(path.join(DATA, "not-duplicates.csv"))
    ? readTable("not-duplicates.csv", ["name_a", "name_b"]).map((r) => [r.name_a, r.name_b].map((s) => s.toLowerCase()).sort().join("|"))
    : []
);

// managers.csv: smogon_id,manager,tournament,team. Managers of the winning team get a ring whether or not they played.
const managerRows = fs.existsSync(path.join(DATA, "managers.csv")) ? readTable("managers.csv", ["manager", "tournament", "team"]) : [];
for (const m of managerRows) if (m.manager) noteSpelling(m.manager);

// ---------- people ----------
// A Smogon ID never changes, so it decides who someone is; the username beside it is only what they were called.
// Rows without an ID (older tournaments) go by name, using aliases.csv.
// When someone's ID turns up with a new username, they take that name and the old one becomes an alt.
const isId = (v) => /^[1-9]\d*$/.test(v || "");
const byKey = new Map();  // name as resolved by aliases.csv -> person
const byAny = new Map();  // every name someone is known by -> person
const byId = new Map();   // Smogon ID -> person
const lc = (v) => v.toLowerCase();
function addPerson(name) {
  const p = { name, ids: [], link: null, old: new Map() };
  if (!byKey.has(lc(name))) byKey.set(lc(name), p);
  byAny.set(lc(name), p);
  return p;
}
function knownAs(name) {
  const key = writtenAs(name);
  const p = byKey.get(lc(key)) || addPerson(key);
  byAny.set(lc(name), p);
  return p;
}
function giveId(p, id) { p.ids.push(id); byId.set(id, p); }
function rename(p, name) {
  p.old.set(lc(p.name), p.name);
  p.old.delete(lc(name));
  p.name = name;
  if (!byKey.has(lc(name))) byKey.set(lc(name), p);
  byAny.set(lc(name), p);
}
const resolve = (name) => { const key = writtenAs(name); return (byKey.get(lc(key)) || { name: key }).name; };
// within one tournament, the names used in its own files come first
const resolveIn = (t, name) => (t && t.entered.has(lc(name)) ? t.entered.get(lc(name)).name : resolve(name));

for (const t of tours) for (const r of rawResults.get(t.id)) if (!isId(r.smogon_id)) knownAs(r.player);
for (const m of managerRows) if (m.manager && !isId(m.smogon_id)) knownAs(m.manager);
for (const a of aliasRows) if (a.name && a.main) knownAs(a.name);

// smogon-ids.csv: smogon_id,player, for people from tournaments that have no IDs.
// Someone with two accounts can have two rows; the first is the one linked.
const idRows = fs.existsSync(path.join(DATA, "smogon-ids.csv")) ? readTable("smogon-ids.csv", ["smogon_id", "player"]) : [];
for (const r of idRows) {
  const where = `line ${r._line}`;
  if (!r.player || !isId(r.smogon_id)) { err("smogon-ids.csv", `${where} needs a player and a Smogon ID number`); continue; }
  const p = knownAs(r.player), id = Number(r.smogon_id), owner = byId.get(id);
  if (owner && owner !== p) { warn("smogon-ids.csv", `${where}: ${p.name} and ${owner.name} have the same ID (${id}). If they're the same person, add one to aliases.csv`); continue; }
  if (!owner) giveId(p, id);
}

function personFor(rel, line, name, id) {
  const k = lc(name), where = `line ${line}`;
  let p = byId.get(id);
  const n = byAny.get(k);
  if (!p && !n) { p = addPerson(name); giveId(p, id); }
  else if (!p && !n.ids.length) { p = n; giveId(p, id); }
  else if (!p && lc(n.name) === k) {
    err(rel, `${where}: ${name} already has the ID ${n.ids[0]}, not ${id}. Check the ID. If they've moved to a new account, add "${id},${n.name}" to smogon-ids.csv`);
    p = n;
  } else if (!p) {
    // someone new is using a name that a different account used to have
    if (!ignorePairs.has([name, n.name].map(lc).sort().join("|"))) warn(rel, `${where}: ${name} (${id}) is counted as a new person, but ${n.name} (${n.ids[0]}) used to be called ${name}. If they're the same person, add "${id},${n.name}" to smogon-ids.csv. If not, add "${name},${n.name}" to not-duplicates.csv`);
    p = addPerson(name); giveId(p, id);
  } else if (n && n !== p && lc(n.name) === k) {
    err(rel, `${where}: the ID ${id} belongs to ${p.name}, but ${name} is already someone else on the site. Check the ID. If they're the same person, add "${p.name},${name}" to aliases.csv. If ${name} is now called something else, add their new name there first`);
  } else if (n !== p) rename(p, name);
  else if (lc(p.name) !== k && p.old.has(k)) rename(p, name); // went back to a name they had before
  p.link = id;
  return p;
}
// oldest tournament first, so the newest username wins
for (const t of tours) {
  const rel = `results/${t.id}.csv`;
  t.entered = new Map();
  const seenIds = new Map();
  for (const r of rawResults.get(t.id)) {
    if (!isId(r.smogon_id)) {
      if ("smogon_id" in r && (r.smogon_id || !idExempt.has(t.id))) err(rel, `line ${r._line} (${r.player}) needs a Smogon ID: the number at the end of their profile address`);
      continue;
    }
    const id = Number(r.smogon_id);
    if (seenIds.has(id)) err(rel, `line ${r._line}: ${r.player} and ${seenIds.get(id)} have the same Smogon ID (${id})`);
    else t.entered.set(lc(r.player), personFor(rel, r._line, r.player, id));
    seenIds.set(id, r.player);
  }
  for (const m of managerRows) {
    if (m.tournament !== t.id || !m.manager) continue;
    if (isId(m.smogon_id)) {
      const already = t.entered.get(lc(m.manager));
      if (already && !already.ids.includes(Number(m.smogon_id))) err("managers.csv", `line ${m._line}: ${m.manager}'s ID doesn't match the one in ${rel}`);
      else t.entered.set(lc(m.manager), personFor("managers.csv", m._line, m.manager, Number(m.smogon_id)));
    } else if (m.smogon_id || (!idExempt.has(t.id) && !t.entered.has(lc(m.manager)))) err("managers.csv", `line ${m._line} (${m.manager}) needs a Smogon ID: the number at the end of their profile address`);
  }
}

for (const t of tours) {
  const rel = `results/${t.id}.csv`;
  const seen = new Map();
  t.rows = [];
  for (const r of rawResults.get(t.id)) {
    const main = resolveIn(t, r.player);
    if (seen.has(main)) err(rel, `"${r.player}" (line ${r._line}) is the same player as "${seen.get(main)}"; each player should appear once per tournament`);
    seen.set(main, r.player);
    t.rows.push({
      player: main, entered: r.player, team: r.team,
      price: r.price === "" ? null : Number(r.price),
      round: r.round === "" ? null : Number(r.round),
      w: Number(r.wins) || 0, l: Number(r.losses) || 0,
    });
  }
  const teams = new Map();
  for (const r of t.rows) {
    const tm = teams.get(r.team) || { name: r.team, w: 0, l: 0, n: 0 };
    tm.w += r.w; tm.l += r.l; tm.n++;
    teams.set(r.team, tm);
  }
  t.teams = [...teams.values()].sort((a, b) => b.w - a.w || a.l - b.l || a.name.localeCompare(b.name));
  if (t.winner && !teams.has(t.winner)) warn("tournaments.csv", `${t.id}: winner "${t.winner}" doesn't match any team in its results file`);
  if (!t.winner) warn("tournaments.csv", `${t.id}: no winner set, so nobody gets a ring for it yet`);
  t.ringHolders = t.winner ? t.rows.filter((r) => r.team === t.winner).map((r) => r.player) : [];
  for (const x of t.extras.split(";").map((s) => s.trim()).filter(Boolean)) {
    const m = resolveIn(t, x);
    if (!spellings.has(x.toLowerCase()) && !aliasToMain.has(x.toLowerCase())) warn("tournaments.csv", `${t.id}: extra ring holder "${x}" hasn't played in any tournament`);
    t.ringHolders.push(m);
  }
}

// ---------- tiers ----------
const tourById = new Map(tours.map((t) => [t.id, t]));
const tierResults = [];
// players confirmed to have tier games in a tournament without a row in its results file
const tierOnly = new Set(
  fs.existsSync(path.join(DATA, "tier-only-players.csv"))
    ? readTable("tier-only-players.csv", ["tournament", "player"]).map((r) => `${r.tournament}|${resolveIn(tourById.get(r.tournament), r.player)}`)
    : []
);
for (const f of listFiles("tiers")) {
  const id = f.replace(/\.csv$/i, "");
  const rel = `tiers/${f}`;
  const t = tourById.get(id);
  if (!t) { warn(rel, `"${id}" doesn't match a tournament, so this file is ignored`); continue; }
  t.hasTiers = true;
  const players = new Set(t.rows.map((r) => r.player));
  for (const r of readTable(rel, ["player", "tier", "wins", "losses"])) {
    if (!r.player) { err(rel, `line ${r._line} has no player name`); continue; }
    const tier = tierLookup.get(r.tier.toLowerCase());
    if (!tier) { err(rel, `line ${r._line}: tier "${r.tier}" isn't in tiers.csv (add it there if it's new)`); continue; }
    if (!isInt(r.wins) || !isInt(r.losses)) { err(rel, `line ${r._line} (${r.player}): wins and losses must be whole numbers`); continue; }
    const main = resolveIn(t, r.player);
    if (!players.has(main) && !tierOnly.has(`${id}|${main}`)) warn(rel, `line ${r._line}: "${r.player}" isn't in results/${id}.csv. If that's right, add "${id},${r.player}" to tier-only-players.csv`);
    tierResults.push([id, main, tier, Number(r.wins), Number(r.losses)]);
  }
}

// ---------- managers ----------
for (const t of tours) t.managers = {};
for (const m of managerRows) {
  const where = `line ${m._line}`;
  if (!m.manager) { err("managers.csv", `${where} has no manager name`); continue; }
  const t = tourById.get(m.tournament);
  if (!t) { err("managers.csv", `${where}: tournament "${m.tournament}" isn't in tournaments.csv`); continue; }
  if (!t.teams.some((x) => x.name === m.team)) { err("managers.csv", `${where}: "${m.team}" isn't a team in results/${t.id}.csv`); continue; }
  const main = resolveIn(t, m.manager);
  const list = (t.managers[m.team] ||= []);
  if (list.includes(main)) { warn("managers.csv", `${where}: ${m.manager} is listed twice for ${t.id} ${m.team}`); continue; }
  list.push(main);
  if (m.team === t.winner) t.ringHolders.push(main);
}
for (const t of tours) t.ringHolders = [...new Set(t.ringHolders)];

// ---------- Smogon profile links ----------
const smogon = {};
const everyone = new Set(tours.flatMap((t) => [...t.rows.map((r) => r.player), ...Object.values(t.managers).flat()]));
const otherIds = {}; // IDs of second accounts, so search finds those too
for (const p of new Set(byId.values())) if (everyone.has(p.name)) {
  smogon[p.name] = p.link || p.ids[0];
  const rest = p.ids.filter((id) => id !== smogon[p.name]);
  if (rest.length) otherIds[p.name] = rest;
}
for (const r of idRows) if (r.player && !everyone.has(resolve(r.player))) warn("smogon-ids.csv", `line ${r._line}: "${r.player}" isn't a player or manager in any tournament`);

// ---------- possible duplicate players ----------
function lev(a, b) {
  if (Math.abs(a.length - b.length) > 1) return 2;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const allMains = [...new Set(tours.flatMap((t) => t.rows.map((r) => r.player)))];
const allPeople = [...new Set([...allMains, ...tours.flatMap((t) => Object.values(t.managers).flat())])];
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const dupes = [];
for (let i = 0; i < allPeople.length; i++)
  for (let j = i + 1; j < allPeople.length; j++) {
    const a = norm(allPeople[i]), b = norm(allPeople[j]);
    if (!a || !b) continue;
    const close = a === b || (Math.min(a.length, b.length) >= 6 && lev(a, b) === 1);
    if (close && !ignorePairs.has([allPeople[i], allPeople[j]].map((s) => s.toLowerCase()).sort().join("|")))
      dupes.push([allPeople[i], allPeople[j]]);
  }
for (const [a, b] of dupes)
  warn("names", `"${a}" and "${b}" look alike. If they're the same person, add one as an alt in aliases.csv; if not, add them to not-duplicates.csv`);

// ---------- stats ----------
const Z = 1.96, Z2 = Z * Z;
function score(w, l) {
  const n = w + l;
  if (!n) return 0;
  // "sheet" reproduces the original spreadsheet formula exactly; "wilson" is the textbook lower bound.
  const spread = settings.scoring === "wilson" ? Math.sqrt((w * l) / n + Z2 / 4) : Math.sqrt(1 + Z2 / 4);
  return (10000 * ((w + Z2 / 2) / n - (Z * spread) / n)) / (1 + Z2 / n);
}
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const round2 = (x) => (x == null ? null : Math.round(x * 100) / 100);

function scopeStats(entries, ringsOf) {
  const by = new Map();
  for (const e of entries) {
    const s = by.get(e.player) || { player: e.player, w: 0, l: 0, tours: 0, prices: [], rounds: [] };
    s.w += e.w; s.l += e.l; s.tours += 1;
    if (e.price != null && e.price > 0) s.prices.push(e.price);
    if (e.round != null && e.round > 0) s.rounds.push(e.round);
    by.set(e.player, s);
  }
  const list = [...by.values()].map((s) => ({
    p: s.player, w: s.w, l: s.l, t: s.tours,
    ap: round2(mean(s.prices)), ar: round2(mean(s.rounds)),
    r: ringsOf ? ringsOf(s.player) : 0,
    s: round2(score(s.w, s.l)),
  }));
  list.sort((a, b) => b.s - a.s || a.p.toLowerCase().localeCompare(b.p.toLowerCase()));
  list.forEach((x, i) => (x.k = i > 0 && x.s === list[i - 1].s ? list[i - 1].k : i + 1));
  return list;
}
const ringMap = (ts) => {
  const c = new Map();
  for (const t of ts) for (const p of t.ringHolders) c.set(p, (c.get(p) || 0) + 1);
  return c;
};
const ringCounter = (ts) => { const c = ringMap(ts); return (p) => c.get(p) || 0; };
// ring holders can include people who didn't play that series, so rings get their own list
const ringList = (ts) => [...ringMap(ts)].sort((a, b) => b[1] - a[1] || a[0].toLowerCase().localeCompare(b[0].toLowerCase()));
const rings = { overall: ringList(tours) };

// rank movement: compare each table with the same table before the latest tournament
const latest = tours[tours.length - 1];
function withMovement(list, prevEntries) {
  const prev = new Map(scopeStats(prevEntries, null).map((x) => [x.p, x.k]));
  for (const x of list) x.m = prev.has(x.p) ? prev.get(x.p) - x.k : null;
  return list;
}
const before = tours.filter((t) => t !== latest);
const stats = { overall: withMovement(scopeStats(tours.flatMap((t) => t.rows), ringCounter(tours)), before.flatMap((t) => t.rows)) };
for (const s of series) {
  const ts = tours.filter((t) => t.series === s.id);
  stats[`series:${s.id}`] = withMovement(scopeStats(ts.flatMap((t) => t.rows), ringCounter(ts)), ts.filter((t) => t !== latest).flatMap((t) => t.rows));
  rings[`series:${s.id}`] = ringList(ts);
}
for (const tier of tierNames) {
  const rows = tierResults.filter((r) => r[2] === tier).map(([, player, , w, l]) => ({ player, w, l }));
  stats[`tier:${tier}`] = scopeStats(rows, null);
}

const alts = {};
const addAlt = (main, alt) => {
  const list = (alts[main] ||= []);
  if (lc(alt) !== lc(main) && !list.some((x) => lc(x) === lc(alt))) list.push(alt);
};
for (const [k, main] of aliasToMain) addAlt(resolve(main), aliasRows.find((a) => a.name.toLowerCase() === k).name);
for (const p of new Set([...byKey.values(), ...byId.values()])) for (const o of p.old.values()) addAlt(p.name, o);
for (const k of Object.keys(alts)) if (!alts[k].length) delete alts[k];

const extra = {};
if (fs.existsSync(path.join(DATA, "extra/hidden-type-usage.csv")))
  extra.hiddenTypeUsage = readTable("extra/hidden-type-usage.csv", ["pokemon", "usage", "win_rate"]).map((r) => [r.pokemon, Number(r.usage), Number(r.win_rate)]);

// ---------- output ----------
const out = {
  generated: new Date().toISOString(),
  latest: latest ? latest.id : null,
  settings,
  series,
  tiers: tierNames,
  tournaments: tours.map((t) => ({
    id: t.id, series: t.series, edition: t.edition, winner: t.winner, notes: t.notes,
    hasTiers: !!t.hasTiers, rings: t.ringHolders, teams: t.teams, managers: t.managers,
    rows: t.rows.map((r) => [r.player, r.team, r.price, r.round, r.w, r.l, r.entered === r.player ? 0 : r.entered]),
  })),
  tierResults,
  stats,
  rings,
  alts,
  smogon,
  otherIds,
  extra,
  about: JSON.parse(fs.readFileSync(path.join(DATA, "about.json"), "utf8")),
  checks: warnings,
};

console.log(`${tours.length} tournaments, ${allMains.length} players, ${tierResults.length} tier results`);
if (warnings.length) console.log(`\n${warnings.length} warning(s):\n  - ${warnings.join("\n  - ")}`);
if (process.env.GITHUB_STEP_SUMMARY) {
  const md = [`## Data check`, `${tours.length} tournaments, ${allMains.length} players.`, ""];
  if (errors.length) md.push(`### ${errors.length} error(s) — the site was not updated`, ...errors.map((e) => `- ${e}`), "");
  if (warnings.length) md.push(`### ${warnings.length} warning(s)`, ...warnings.map((e) => `- ${e}`));
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md.join("\n") + "\n");
}
if (errors.length) {
  console.error(`\n${errors.length} error(s), site not built:\n  - ${errors.join("\n  - ")}`);
  process.exit(1);
}

fs.rmSync(DIST, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, "site"), DIST, { recursive: true });
fs.writeFileSync(path.join(DIST, "data.json"), JSON.stringify(out));
// tag each file with a hash of its contents, so browsers fetch the new one as soon as it changes
const tagged = (name) => `${name}?v=${createHash("sha256").update(fs.readFileSync(path.join(DIST, name))).digest("hex").slice(0, 10)}`;
const retag = (file, names) => {
  const at = path.join(DIST, file);
  let text = fs.readFileSync(at, "utf8");
  for (const name of names) {
    if (text.split(`"${name}"`).length !== 2) throw new Error(`Expected "${name}" once in site/${file}`);
    text = text.replace(`"${name}"`, `"${tagged(name)}"`);
  }
  fs.writeFileSync(at, text);
};
retag("app.js", ["data.json"]); // before app.js itself is tagged, so new data gives it a new tag too
retag("index.html", ["style.css", "features.js", "app.js"]);
console.log(`\nBuilt dist/ (${(fs.statSync(path.join(DIST, "data.json")).size / 1024).toFixed(0)} KB of data)`);
