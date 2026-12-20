"use strict";

let D; // site data, built by scripts/build.mjs
const main = document.getElementById("main");

// ---------- helpers ----------
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nf = new Intl.NumberFormat("en-US");
const fmtInt = (n) => (n == null ? "" : nf.format(Math.round(n)));
const fmtDec = (n, d = 1) => (n == null ? "" : n.toFixed(d));
const pct = (w, l) => (w + l ? (100 * w) / (w + l) : 0);
const fmtPct = (w, l) => (w + l ? pct(w, l).toFixed(1) + "%" : "–");
const rec = (w, l) => `${w}–${l}`;
const playerHref = (p) => `#/player/${encodeURIComponent(p)}`;
const pLink = (p) => `<a href="${playerHref(p)}">${esc(p)}</a>`;
const tourHref = (id) => `#/tour/${encodeURIComponent(id)}`;
const seriesOf = (id) => D.series.find((s) => s.id === id);
const tourOf = (id) => D.tournaments.find((t) => t.id === id);
const tourName = (t) => `${t.series} ${t.edition}`;
const byName = (a, b) => a.toLowerCase().localeCompare(b.toLowerCase());

function nameIndex() {
  const idx = new Map();
  for (const x of D.stats.overall) idx.set(x.p.toLowerCase(), x.p);
  for (const [main, alts] of Object.entries(D.alts)) for (const a of alts) if (!idx.has(a.toLowerCase())) idx.set(a.toLowerCase(), main);
  return idx;
}
let NAMES;

// ---------- sortable table ----------
// cols: {key, label, num, get(row) -> sortable value, cell(row) -> html, cls, desc (default sort direction)}
function sortableTable(el, cols, rows, opts = {}) {
  let sortKey = opts.sortKey || cols[0].key;
  let dir = opts.dir || "desc";
  const tieBreak = opts.tieBreak || (() => 0);
  const rowClass = opts.rowClass || (() => "");
  el.innerHTML = `<div class="table-wrap"><table>
    ${opts.caption ? `<caption class="sr">${esc(opts.caption)}</caption>` : ""}
    <thead><tr>${cols.map((c) => `<th scope="col" class="${c.num ? "num" : ""}" data-key="${c.key}">${c.get ? `<button type="button" title="Sort by ${esc(c.label)}">${esc(c.label)}</button>` : esc(c.label)}</th>`).join("")}</tr></thead>
    <tbody></tbody></table></div>`;
  const tbody = el.querySelector("tbody");
  const ths = [...el.querySelectorAll("th")];
  function draw(list) {
    const col = cols.find((c) => c.key === sortKey);
    const sorted = !col?.get ? [...list] : [...list].sort((a, b) => {
      const va = col.get(a), vb = col.get(b);
      let r = typeof va === "string" ? byName(va, vb) : (va ?? -Infinity) - (vb ?? -Infinity);
      if (dir === "desc") r = -r;
      return r || tieBreak(a, b);
    });
    ths.forEach((th) => (th.dataset.key === sortKey ? th.setAttribute("aria-sort", dir === "desc" ? "descending" : "ascending") : th.removeAttribute("aria-sort")));
    tbody.innerHTML = sorted.length
      ? sorted.map((r) => `<tr class="${rowClass(r)}">${cols.map((c) => `<td class="${[c.num ? "num" : "", c.cls || ""].join(" ")}">${c.cell(r)}</td>`).join("")}</tr>`).join("")
      : `<tr><td class="empty" colspan="${cols.length}">${esc(opts.empty || "No rows match.")}</td></tr>`;
  }
  let current = rows;
  el.querySelectorAll("th button").forEach((b) =>
    b.addEventListener("click", () => {
      const key = b.parentElement.dataset.key;
      const col = cols.find((c) => c.key === key);
      if (key === sortKey) dir = dir === "desc" ? "asc" : "desc";
      else { sortKey = key; dir = col.desc === false ? "asc" : "desc"; }
      draw(current);
    })
  );
  draw(rows);
  return { update(list) { current = list; draw(list); } };
}

// ---------- leaderboard (overall, series, tier) ----------
function leaderboard(scope, { showPrice, showRound, showRings, ringList, extraLeaders = [] }) {
  const rows = D.stats[scope] || [];
  const top = (list, val, fmt) => list.slice(0, 5).map((x) => `<li>${pLink(x.p)}<span>${fmt(x)}</span></li>`).join("");
  const by = (f) => [...rows].sort((a, b) => f(a, b) || byName(a.p, b.p));
  const leaders = [
    ["Most wins", top(by((a, b) => b.w - a.w || a.l - b.l), null, (x) => rec(x.w, x.l))],
    ["Most games", top(by((a, b) => b.w + b.l - (a.w + a.l)), null, (x) => `${x.w + x.l} · ${fmtPct(x.w, x.l)}`)],
    ["Games per tour", top(by((a, b) => (b.w + b.l) / b.t - (a.w + a.l) / a.t), null, (x) => fmtDec((x.w + x.l) / x.t))],
    ...extraLeaders.map(([label, f, fmt]) => [label, top(by(f), null, fmt)]),
  ];
  if (showPrice) leaders.push(["Highest average price", top(by((a, b) => (b.ap ?? 0) - (a.ap ?? 0)), null, (x) => fmtInt(x.ap))]);
  if (showRings && ringList?.length)
    leaders.push(["Most rings", ringList.slice(0, 5).map(([p, n]) => `<li>${pLink(p)}<span>${n}</span></li>`).join("")]);

  const cols = [
    { key: "k", label: "Rank", num: true, cls: "rank", get: (x) => x.k, cell: (x) => x.k, desc: false },
    { key: "p", label: "Player", cls: "player", get: (x) => x.p, cell: (x) => pLink(x.p), desc: false },
    { key: "w", label: "Record", num: true, get: (x) => x.w * 1000 - x.l, cell: (x) => rec(x.w, x.l) },
    { key: "pct", label: "Win %", num: true, get: (x) => pct(x.w, x.l), cell: (x) => fmtPct(x.w, x.l) },
    { key: "g", label: "Games", num: true, get: (x) => x.w + x.l, cell: (x) => x.w + x.l },
    { key: "t", label: "Tours", num: true, get: (x) => x.t, cell: (x) => x.t },
    { key: "gpt", label: "Games/tour", num: true, get: (x) => (x.w + x.l) / x.t, cell: (x) => fmtDec((x.w + x.l) / x.t) },
  ];
  if (showRound) cols.push({ key: "ar", label: "Avg round", num: true, get: (x) => x.ar, cell: (x) => (x.ar == null ? '<span class="dim">–</span>' : fmtDec(x.ar, 2)), desc: false });
  if (showPrice) cols.push({ key: "ap", label: "Avg price", num: true, get: (x) => x.ap, cell: (x) => (x.ap == null ? '<span class="dim">–</span>' : fmtInt(x.ap)) });
  if (showRings) cols.push({ key: "r", label: "Rings", num: true, get: (x) => x.r, cell: (x) => (x.r ? `<span class="ring">${x.r}</span>` : "") });
  cols.push({ key: "s", label: "Score", num: true, cls: "score", get: (x) => x.s, cell: (x) => fmtInt(x.s) });

  const html = `
    <div class="leaders">${leaders.map(([h, li]) => `<section><h3>${esc(h)}</h3><ol>${li}</ol></section>`).join("")}</div>
    <div class="controls">
      <label>Filter players<input type="search" data-f="q" placeholder="Name"></label>
      <label>Minimum games<input type="number" data-f="min" min="0" value="0"></label>
      <span class="count" aria-live="polite"></span>
    </div>
    <div class="board"></div>
    <p class="note">Ranked by score, a confidence-adjusted win rate that rewards a long record over a short lucky one. <a href="#/about">How the score works</a>.</p>`;
  return {
    html,
    mount(root) {
      const t = sortableTable(root.querySelector(".board"), cols, rows, {
        sortKey: "s", tieBreak: (a, b) => byName(a.p, b.p), caption: "Leaderboard",
      });
      const q = root.querySelector('[data-f="q"]'), min = root.querySelector('[data-f="min"]'), count = root.querySelector(".count");
      const apply = () => {
        const s = q.value.trim().toLowerCase(), m = Number(min.value) || 0;
        const list = rows.filter((x) => x.w + x.l >= m && (!s || x.p.toLowerCase().includes(s) || (D.alts[x.p] || []).some((a) => a.toLowerCase().includes(s))));
        count.textContent = `${list.length} of ${rows.length} players`;
        t.update(list);
      };
      q.addEventListener("input", apply);
      min.addEventListener("input", apply);
      apply();
    },
  };
}

// ---------- pages ----------
const pages = {
  overall() {
    const lb = leaderboard("overall", {
      showPrice: true, showRings: true, ringList: D.rings.overall,
      extraLeaders: [["Most tours", (a, b) => b.t - a.t, (x) => x.t]],
    });
    return {
      title: "Overall",
      html: `<h1>All-time records</h1>
        <p class="lede">Every player's combined record across ${D.tournaments.length} team tours: ${D.series.map((s) => esc(s.name)).join(", ")}.</p>${lb.html}`,
      mount: lb.mount,
    };
  },

  series(id) {
    const s = seriesOf(id);
    if (!s) return notFound();
    const tours = D.tournaments.filter((t) => t.series === id);
    const lb = leaderboard(`series:${id}`, { showPrice: s.showPrice, showRound: s.showRound, showRings: true, ringList: D.rings[`series:${id}`] });
    return {
      title: s.id,
      html: `<h1>${esc(s.name)}</h1>
        <p class="lede">${tours.length} editions: ${tours.map((t) => `<a href="${tourHref(t.id)}">${esc(t.edition)}</a>`).join(", ")}.</p>${lb.html}`,
      mount: lb.mount,
    };
  },

  tours() {
    const blocks = D.series.map((s) => {
      const ts = D.tournaments.filter((t) => t.series === s.id);
      return `<section class="series-block"><h2><a href="#/series/${encodeURIComponent(s.id)}">${esc(s.name)}</a></h2><ul>
        ${ts.map((t) => `<li><a href="${tourHref(t.id)}">${esc(tourName(t))}</a><span>${t.winner ? `Won by ${esc(t.winner)}` : "Winner not recorded"}</span></li>`).join("")}
      </ul></section>`;
    });
    return { title: "Tournaments", html: `<h1>Tournaments</h1><div class="grid-list">${blocks.join("")}</div>` };
  },

  tour(id) {
    const t = tourOf(id);
    if (!t) return notFound();
    const s = seriesOf(t.series);
    const rows = t.rows.map(([p, team, price, round, w, l, entered]) => ({ p, team, price, round, w, l, entered }));
    const games = rows.reduce((a, r) => a + r.w + r.l, 0) / 2;
    const tierRows = D.tierResults.filter((r) => r[0] === id);
    const teamCols = [
      { key: "name", label: "Team", get: (x) => x.name, cell: (x) => esc(x.name) + (x.name === t.winner ? ' <span class="ring">Champions</span>' : ""), desc: false },
      { key: "w", label: "Record", num: true, get: (x) => x.w * 1000 - x.l, cell: (x) => rec(x.w, x.l) },
      { key: "pct", label: "Win %", num: true, get: (x) => pct(x.w, x.l), cell: (x) => fmtPct(x.w, x.l) },
      { key: "n", label: "Players", num: true, get: (x) => x.n, cell: (x) => x.n },
    ];
    const anyPrice = rows.some((r) => r.price != null), anyRound = rows.some((r) => r.round != null);
    const playerCols = [
      { key: "p", label: "Player", cls: "player", get: (x) => x.p, cell: (x) => pLink(x.p) + (x.entered ? ` <span class="dim">as ${esc(x.entered)}</span>` : ""), desc: false },
      { key: "team", label: "Team", get: (x) => x.team, cell: (x) => esc(x.team), desc: false },
    ];
    if (anyRound) playerCols.push({ key: "round", label: "Round", num: true, get: (x) => x.round, cell: (x) => x.round ?? "", desc: false });
    if (anyPrice) playerCols.push({ key: "price", label: "Price", num: true, get: (x) => x.price, cell: (x) => fmtInt(x.price) });
    playerCols.push(
      { key: "w", label: "Wins", num: true, get: (x) => x.w, cell: (x) => x.w },
      { key: "l", label: "Losses", num: true, get: (x) => x.l, cell: (x) => x.l, desc: false },
      { key: "pct", label: "Win %", num: true, get: (x) => pct(x.w, x.l), cell: (x) => fmtPct(x.w, x.l) }
    );
    const tierCols = [
      { key: "tier", label: "Tier", get: (x) => D.tiers.indexOf(x[2]), cell: (x) => `<a href="#/tier/${encodeURIComponent(x[2])}">${esc(x[2])}</a>`, desc: false },
      { key: "p", label: "Player", cls: "player", get: (x) => x[1], cell: (x) => pLink(x[1]), desc: false },
      { key: "w", label: "Wins", num: true, get: (x) => x[3], cell: (x) => x[3] },
      { key: "l", label: "Losses", num: true, get: (x) => x[4], cell: (x) => x[4], desc: false },
    ];
    return {
      title: tourName(t),
      html: `<p class="crumbs"><a href="#/series/${encodeURIComponent(s.id)}">${esc(s.name)}</a></p>
        <h1>${esc(tourName(t))}</h1>
        ${t.notes ? `<p class="lede">${esc(t.notes)}</p>` : ""}
        <dl class="facts">
          <div><dt>Champions</dt><dd class="${t.winner ? "ring" : ""}">${esc(t.winner || "Not recorded")}</dd></div>
          <div><dt>Teams</dt><dd>${t.teams.length}</dd></div>
          <div><dt>Players</dt><dd>${rows.length}</dd></div>
          <div><dt>Games</dt><dd>${fmtInt(games)}</dd></div>
        </dl>
        <h2>Teams</h2><div data-t="teams"></div>
        <h2>Players</h2><div data-t="players"></div>
        ${tierRows.length ? `<h2>By tier</h2><div data-t="tiers"></div>` : ""}`,
      mount(root) {
        sortableTable(root.querySelector('[data-t="teams"]'), teamCols, t.teams, { sortKey: "w", rowClass: (x) => (x.name === t.winner ? "won" : "") });
        sortableTable(root.querySelector('[data-t="players"]'), playerCols, rows, {
          sortKey: "w", tieBreak: (a, b) => a.l - b.l || (b.price ?? 0) - (a.price ?? 0) || byName(a.p, b.p),
          rowClass: (x) => (x.team === t.winner ? "won" : ""),
        });
        if (tierRows.length) sortableTable(root.querySelector('[data-t="tiers"]'), tierCols, tierRows, { sortKey: "tier", dir: "asc", tieBreak: (a, b) => b[3] - a[3] || a[4] - b[4] });
      },
    };
  },

  tiers() {
    const items = D.tiers.map((tier) => {
      const st = D.stats[`tier:${tier}`] || [];
      const games = st.reduce((a, x) => a + x.w + x.l, 0) / 2;
      const lead = st[0];
      return `<li><a href="#/tier/${encodeURIComponent(tier)}">${esc(tier)}</a><span>${st.length ? `${st.length} players, ${fmtInt(games)} games${lead ? `, led by ${esc(lead.p)}` : ""}` : "No results yet"}</span></li>`;
    });
    return {
      title: "Tiers",
      html: `<h1>Tiers</h1><p class="lede">Records split by the tier each game was played in.</p>
        <section class="series-block"><ul>${items.join("")}</ul></section>`,
    };
  },

  tier(name) {
    if (!D.tiers.includes(name)) return notFound();
    const lb = leaderboard(`tier:${name}`, {});
    const usage = name === "Hidden Type" && D.extra.hiddenTypeUsage;
    const usageCols = [
      { key: "p", label: "Pokémon", get: (x) => x[0], cell: (x) => esc(x[0]), desc: false },
      { key: "u", label: "Times used", num: true, get: (x) => x[1], cell: (x) => x[1] },
      { key: "w", label: "Win rate", num: true, get: (x) => x[2], cell: (x) => (100 * x[2]).toFixed(0) + "%" },
    ];
    return {
      title: name,
      html: `<p class="crumbs"><a href="#/tiers">Tiers</a></p><h1>${esc(name)}</h1>${lb.html}
        ${usage ? `<h2>Pokémon usage</h2><p class="note">A snapshot copied from the usage spreadsheet when the records moved off Google Sheets.</p><div data-t="usage"></div>` : ""}`,
      mount(root) {
        lb.mount(root);
        if (usage) sortableTable(root.querySelector('[data-t="usage"]'), usageCols, usage, { sortKey: "u", tieBreak: (a, b) => b[2] - a[2] || byName(a[0], b[0]) });
      },
    };
  },

  player(name) {
    const p = NAMES.get(name.toLowerCase()) || name;
    const o = D.stats.overall.find((x) => x.p === p);
    if (!o) return notFound(`No player called “${name}” has played in a recorded tournament.`);
    if (p !== name) location.replace(playerHref(p));
    const hist = [];
    for (const t of D.tournaments)
      for (const r of t.rows) if (r[0] === p) hist.push({ t, team: r[1], price: r[2], round: r[3], w: r[4], l: r[5], entered: r[6], won: t.rings.includes(p) });
    const ringTours = D.tournaments.filter((t) => t.rings.includes(p));
    const scopes = [["Overall", "overall", "#/"], ...D.series.map((s) => [s.name, `series:${s.id}`, `#/series/${encodeURIComponent(s.id)}`])];
    const scopeRows = scopes.map(([label, key, href]) => {
      const list = D.stats[key] || [];
      const x = list.find((y) => y.p === p);
      return x ? { label, href, x, of: list.length } : null;
    }).filter(Boolean);
    const tierRows = D.tiers.map((tier) => {
      const list = D.stats[`tier:${tier}`] || [];
      const x = list.find((y) => y.p === p);
      return x ? { tier, x, of: list.length } : null;
    }).filter(Boolean);
    const anyPrice = hist.some((h) => h.price != null), anyRound = hist.some((h) => h.round != null);
    const histCols = [
      { key: "i", label: "Tournament", get: (h) => D.tournaments.indexOf(h.t), cell: (h) => `<a href="${tourHref(h.t.id)}">${esc(tourName(h.t))}</a>`, desc: false },
      { key: "team", label: "Team", get: (h) => h.team, cell: (h) => esc(h.team) + (h.won ? ' <span class="ring">Ring</span>' : ""), desc: false },
    ];
    if (anyRound) histCols.push({ key: "round", label: "Round", num: true, get: (h) => h.round, cell: (h) => h.round ?? "", desc: false });
    if (anyPrice) histCols.push({ key: "price", label: "Price", num: true, get: (h) => h.price, cell: (h) => fmtInt(h.price) });
    histCols.push(
      { key: "w", label: "Record", num: true, get: (h) => h.w * 1000 - h.l, cell: (h) => rec(h.w, h.l) },
      { key: "pct", label: "Win %", num: true, get: (h) => pct(h.w, h.l), cell: (h) => fmtPct(h.w, h.l) }
    );
    const scopeCols = [
      { key: "label", label: "Series", get: null, cell: (r) => `<a href="${r.href}">${esc(r.label)}</a>` },
      { key: "w", label: "Record", num: true, get: null, cell: (r) => rec(r.x.w, r.x.l) },
      { key: "pct", label: "Win %", num: true, get: null, cell: (r) => fmtPct(r.x.w, r.x.l) },
      { key: "t", label: "Tours", num: true, get: null, cell: (r) => r.x.t },
      { key: "k", label: "Rank", num: true, get: null, cell: (r) => `${r.x.k} <span class="dim">of ${r.of}</span>` },
      { key: "s", label: "Score", num: true, get: null, cell: (r) => fmtInt(r.x.s) },
    ];
    const tierCols = [
      { key: "tier", label: "Tier", get: (r) => D.tiers.indexOf(r.tier), cell: (r) => `<a href="#/tier/${encodeURIComponent(r.tier)}">${esc(r.tier)}</a>`, desc: false },
      { key: "w", label: "Record", num: true, get: (r) => r.x.w * 1000 - r.x.l, cell: (r) => rec(r.x.w, r.x.l) },
      { key: "pct", label: "Win %", num: true, get: (r) => pct(r.x.w, r.x.l), cell: (r) => fmtPct(r.x.w, r.x.l) },
      { key: "t", label: "Tours", num: true, get: (r) => r.x.t, cell: (r) => r.x.t },
      { key: "k", label: "Rank", num: true, get: (r) => r.x.k, cell: (r) => `${r.x.k} <span class="dim">of ${r.of}</span>`, desc: false },
    ];
    const alts = D.alts[p] || [];
    return {
      title: p,
      html: `<p class="crumbs"><a href="#/">All-time records</a></p>
        <h1>${esc(p)}</h1>
        ${alts.length ? `<p class="alts">Also played as ${alts.map(esc).join(", ")}</p>` : ""}
        <dl class="facts">
          <div><dt>Record</dt><dd>${rec(o.w, o.l)}</dd></div>
          <div><dt>Win rate</dt><dd>${fmtPct(o.w, o.l)}</dd></div>
          <div><dt>Tours</dt><dd>${o.t}</dd></div>
          <div><dt>Rings</dt><dd class="${ringTours.length ? "ring" : ""}">${ringTours.length}</dd></div>
          <div><dt>All-time rank</dt><dd>${o.k}</dd></div>
        </dl>
        ${ringTours.length ? `<p class="note">Rings from ${ringTours.map((t) => `<a href="${tourHref(t.id)}">${esc(tourName(t))}</a>`).join(", ")}.</p>` : ""}
        <h2>By series</h2><div data-t="scopes"></div>
        <h2>Tournament history</h2><div data-t="hist"></div>
        ${tierRows.length ? `<h2>By tier</h2><div data-t="tiers"></div>` : ""}`,
      mount(root) {
        sortableTable(root.querySelector('[data-t="scopes"]'), scopeCols, scopeRows, { sortKey: "none" });
        sortableTable(root.querySelector('[data-t="hist"]'), histCols, hist, { sortKey: "i", dir: "asc", rowClass: (h) => (h.won ? "won" : "") });
        if (tierRows.length) sortableTable(root.querySelector('[data-t="tiers"]'), tierCols, tierRows, { sortKey: "tier", dir: "asc" });
      },
    };
  },

  about() {
    const a = D.about;
    const links = (list) => `<ul>${list.map((l) => `<li><a href="${esc(l.url)}" rel="noopener">${esc(l.label)}</a>${l.by ? ` <span class="dim">by ${esc(l.by)}</span>` : ""}</li>`).join("")}</ul>`;
    const scoring = D.settings.scoring === "wilson"
      ? "the lower bound of the Wilson score interval at 95% confidence, multiplied by 10,000"
      : "the formula used by the original spreadsheet: a Wilson-style lower bound at 95% confidence, multiplied by 10,000. It treats every record's spread as the same, so it leans a little more on number of games than the textbook Wilson score does";
    return {
      title: "About",
      html: `<h1>About these records</h1>
        <div class="prose">
          ${a.info.filter((x) => x && x !== "-").map((x) => `<p>${esc(x)}</p>`).join("")}
          <h2>How the score works</h2>
          <p>Win rate alone flatters short runs: a 3–0 record isn't better than 57–24. The score is ${scoring}. ${D.settings.scoring === "wilson"
            ? "Scores run from 0 upward, and a 0–0 record scores 0."
            : "A 0–0 record scores 0. Only records without a single win score below 0: any win puts a record above 0, so even a 1–5 outscores an 0–1, while a near-even 48–49 still scores well."}</p>
          <p>Rings go to every player on the winning team of a tournament, plus anyone the editors add by hand.</p>
          <h2>Editors</h2>
          <ul>${a.editors.filter((x) => x && x !== "-").map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
          <h2>History</h2>
          <ul>${a.changelog.map((x) => `<li>${esc(x)}</li>`).join("")}<li>Moved from Google Sheets to this site in December 2026</li></ul>
          <div class="split">
            <div><h2>Past spreadsheets</h2>${links(a.pastSheets)}</div>
            <div><h2>Type usage spreadsheets</h2>${links(a.usageSheets)}</div>
          </div>
          <h2>Replay threads</h2>${links(a.replays)}
          <p class="note">Editors: the latest <a href="#/checks">data checks</a> list anything in the data that might need a look.</p>
        </div>`,
    };
  },

  checks() {
    return {
      title: "Data checks",
      html: `<h1>Data checks</h1>
        <p class="lede">Things the last update flagged in the data files. None of them stopped the site from updating.</p>
        ${D.checks.length ? `<ul class="prose checks">${D.checks.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : "<p>Nothing to look at.</p>"}`,
    };
  },
};

function notFound(msg) {
  return { title: "Not found", html: `<h1>Not found</h1><p class="lede">${esc(msg || "That page doesn't exist.")} <a href="#/">Go to all-time records</a>.</p>` };
}

// ---------- router ----------
function route() {
  const parts = location.hash.replace(/^#\/?/, "").split("/").map((s) => decodeURIComponent(s));
  const [kind, arg] = parts;
  const page =
    !kind ? pages.overall()
    : kind === "series" ? pages.series(arg)
    : kind === "tours" ? pages.tours()
    : kind === "tour" ? pages.tour(arg)
    : kind === "tiers" ? pages.tiers()
    : kind === "tier" ? pages.tier(arg)
    : kind === "player" ? pages.player(arg || "")
    : kind === "about" ? pages.about()
    : kind === "checks" ? pages.checks()
    : notFound();
  main.innerHTML = page.html;
  page.mount?.(main);
  document.title = `${page.title} · ${D.settings.title}`;
  const navKey = !kind ? "#/" : kind === "series" ? `#/series/${arg}` : kind === "tour" ? `#/series/${tourOf(arg)?.series}` : kind === "tier" ? "#/tiers" : `#/${kind}`;
  document.querySelectorAll("#nav a").forEach((a) => (a.getAttribute("href") === navKey ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  window.scrollTo(0, 0);
  if (route.started) main.focus({ preventScroll: true });
  route.started = true;
}

fetch("data.json")
  .then((r) => r.json())
  .then((data) => {
    D = data;
    NAMES = nameIndex();
    document.getElementById("nav").innerHTML = [
      ["#/", "All-time"],
      ...D.series.map((s) => [`#/series/${encodeURIComponent(s.id)}`, s.id]),
      ["#/tours", "Tournaments"],
      ["#/tiers", "Tiers"],
      ["#/about", "About"],
    ].map(([h, l]) => `<a href="${h}">${esc(l)}</a>`).join("");
    const names = [...D.stats.overall.map((x) => x.p), ...Object.values(D.alts).flat()].sort(byName);
    document.getElementById("players").innerHTML = names.map((n) => `<option value="${esc(n)}">`).join("");
    document.getElementById("search").addEventListener("submit", (e) => {
      e.preventDefault();
      const q = document.getElementById("q");
      const hit = NAMES.get(q.value.trim().toLowerCase());
      if (hit) { location.hash = playerHref(hit); q.value = ""; q.blur(); }
      else if (q.value.trim()) { location.hash = `#/player/${encodeURIComponent(q.value.trim())}`; }
    });
    document.getElementById("q").addEventListener("change", (e) => {
      const hit = NAMES.get(e.target.value.trim().toLowerCase());
      if (hit) { location.hash = playerHref(hit); e.target.value = ""; }
    });
    const updated = new Date(D.generated).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
    document.getElementById("foot").textContent = `${D.settings.title}. Last updated ${updated}. Started by Ticken; data from Smogon monotype team tours.`;
    window.addEventListener("hashchange", route);
    route();
  })
  .catch(() => {
    main.innerHTML = `<h1>Records didn't load</h1><p class="lede">data.json is missing or broken. If you're running this locally, build first with <code>node scripts/build.mjs</code> and open the dist folder through a local server.</p>`;
  });
