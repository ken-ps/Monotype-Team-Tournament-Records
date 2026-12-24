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
const rec = (w, l) => `<span class="nw">${w}–${l}</span>`;
const byName = (a, b) => a.toLowerCase().localeCompare(b.toLowerCase());
const playerHref = (p) => `#/player/${encodeURIComponent(p)}`;
// link to someone's Smogon profile; empty when their ID isn't in data/smogon-ids.csv
const smogonLink = (p, cls) => (D.smogon && D.smogon[p] ? `<a class="${cls}" href="https://www.smogon.com/forums/members/${D.smogon[p]}/" target="_blank" rel="noopener" aria-label="${esc(p)} on Smogon (opens in a new tab)"><span>Smogon profile <span aria-hidden="true">↗</span></span></a>` : "");
const pLink = (p) => `<a href="${playerHref(p)}">${esc(p)}</a>`;
const tourHref = (id) => `#/tour/${encodeURIComponent(id)}`;
const seriesHref = (id) => `#/series/${encodeURIComponent(id)}`;
const tierHref = (t) => `#/tier/${encodeURIComponent(t)}`;
const seriesOf = (id) => D.series.find((s) => s.id === id);
const tourOf = (id) => D.tournaments.find((t) => t.id === id);
const tourName = (t) => `${t.series} ${t.edition}`;
const mgrsOf = (t, team) => (t.managers && t.managers[team]) || [];
const managedBy = (p) => D.tournaments.flatMap((t) => Object.entries(t.managers || {}).filter(([, ms]) => ms.includes(p)).map(([team]) => ({ t, team, won: team === t.winner })));
const mgrTag = '<span class="role-tag">Manager</span>';
const mgrLine = (ms) => (ms.length ? `<span class="mgr">Managed by ${listJoin(ms.map(pLink))}</span>` : "");
const colorOf = (seriesId) => (seriesOf(seriesId) || {}).color || "#5b6472";
const swatch = (c) => `<span class="swatch" style="background:${c}" aria-hidden="true"></span>`;
const ordinalWord = (k) => ["first", "second", "third"][k - 1] || `#${k}`;
const listJoin = (a) => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);
const sortRows = (rows) => [...rows].sort((a, b) => b.w - a.w || a.l - b.l || (b.price ?? 0) - (a.price ?? 0) || byName(a.p, b.p));
const rowObj = ([p, team, price, round, w, l, entered]) => ({ p, team, price, round, w, l, entered });

function moveHtml(m) {
  if (m == null) return '<span class="dim" style="font-size:13px">New</span>';
  if (m > 0) return `<span class="mv up">▲${m}</span>`;
  if (m < 0) return `<span class="mv dn">▼${-m}</span>`;
  return '<span class="dim">–</span>';
}

let NAMES;
function nameIndex() {
  const idx = new Map();
  for (const x of D.stats.overall) idx.set(x.p.toLowerCase(), x.p);
  for (const t of D.tournaments) for (const ms of Object.values(t.managers || {})) for (const m of ms) if (!idx.has(m.toLowerCase())) idx.set(m.toLowerCase(), m);
  for (const [m, alts] of Object.entries(D.alts)) for (const a of alts) if (!idx.has(a.toLowerCase())) idx.set(a.toLowerCase(), m);
  return idx;
}

// ---------- theme ----------
const SUN = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"></path></svg>';
const MOON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke-width="2" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"></path></svg>';
function paintThemeButton() {
  const dark = document.documentElement.getAttribute("data-theme") !== "light";
  const b = document.getElementById("theme");
  b.innerHTML = dark ? SUN : MOON;
  b.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
}
document.getElementById("theme").addEventListener("click", () => {
  const next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", next);
  try { localStorage.setItem("theme", next); } catch (e) { /* storage blocked: the choice lasts until reload */ }
  paintThemeButton();
});
paintThemeButton();

// ---------- sortable table ----------
// cols: {key, label, num, cls, get(row) -> sort value (omit to make it unsortable), cell(row) -> html, desc}
function sortableTable(el, cols, rows, opts = {}) {
  let sortKey = opts.sortKey || cols[0].key;
  let dir = opts.dir || "desc";
  let limit = opts.pageSize || Infinity;
  const tieBreak = opts.tieBreak || (() => 0);
  const rowClass = opts.rowClass || (() => "");
  el.innerHTML = `<div class="table-wrap"><table>
    ${opts.caption ? `<caption class="sr">${esc(opts.caption)}</caption>` : ""}
    <thead><tr>${cols.map((c) => `<th scope="col" class="${c.num ? "num" : ""}" data-key="${c.key}">${c.get ? `<button type="button">${esc(c.label)}</button>` : esc(c.label)}</th>`).join("")}</tr></thead>
    <tbody></tbody></table></div>
    ${opts.pageSize ? '<div style="display:flex;justify-content:center;margin-top:22px"><button type="button" class="chip" data-more hidden></button></div>' : ""}`;
  const tbody = el.querySelector("tbody");
  const ths = [...el.querySelectorAll("th")];
  const moreBtn = el.querySelector("[data-more]");
  let current = rows;
  function draw() {
    const col = cols.find((c) => c.key === sortKey);
    const sorted = col && col.get
      ? [...current].sort((a, b) => {
          const va = col.get(a), vb = col.get(b);
          let r = typeof va === "string" ? byName(va, vb) : (va ?? -Infinity) - (vb ?? -Infinity);
          if (dir === "desc") r = -r;
          return r || tieBreak(a, b);
        })
      : current;
    ths.forEach((th) => (th.dataset.key === sortKey && col && col.get ? th.setAttribute("aria-sort", dir === "desc" ? "descending" : "ascending") : th.removeAttribute("aria-sort")));
    const shown = sorted.slice(0, limit);
    tbody.innerHTML = shown.length
      ? shown.map((r) => `<tr class="${rowClass(r)}">${cols.map((c) => {
          const tag = c.rowHeader ? "th" : "td";
          return `<${tag}${c.rowHeader ? ' scope="row"' : ""} class="${[c.num ? "num" : "", c.cls || ""].join(" ").trim()}">${c.cell(r)}</${tag}>`;
        }).join("")}</tr>`).join("")
      : `<tr><td class="empty" colspan="${cols.length}">${esc(opts.empty || "No rows match.")}</td></tr>`;
    if (moreBtn) {
      const left = sorted.length - shown.length;
      moreBtn.hidden = left <= 0;
      moreBtn.textContent = `Show the next ${Math.min(left, opts.pageSize)}`;
    }
  }
  el.querySelectorAll("th button").forEach((b) =>
    b.addEventListener("click", () => {
      const key = b.parentElement.dataset.key;
      const col = cols.find((c) => c.key === key);
      if (key === sortKey) dir = dir === "desc" ? "asc" : "desc";
      else { sortKey = key; dir = col.desc === false ? "asc" : "desc"; }
      draw();
    })
  );
  if (moreBtn) moreBtn.addEventListener("click", () => { limit += opts.pageSize; draw(); });
  draw();
  return { update(list) { current = list; if (opts.pageSize) limit = opts.pageSize; draw(); } };
}

// leaderboard columns shared by all-time, series and tier tables
function boardCols({ showMove, showRound, showPrice, showRings }) {
  const cols = [
    { key: "k", label: "Rank", cls: "rank", get: (x) => x.k, desc: false, cell: (x) => `<span class="d rk${x.k <= 3 ? " top" : ""}">${x.k}</span>` },
  ];
  if (showMove) cols.push({ key: "m", label: "Move", get: (x) => x.m ?? -999, cell: (x) => moveHtml(x.m) });
  cols.push(
    { key: "p", label: "Player", cls: "player", rowHeader: true, get: (x) => x.p, desc: false, cell: (x) => `<span style="font-size:${x.k <= 3 ? 20 : 17}px">${pLink(x.p)}</span>` },
    { key: "w", label: "Record", num: true, get: (x) => x.w * 1000 - x.l, cell: (x) => rec(x.w, x.l) },
    { key: "pct", label: "Win %", num: true, get: (x) => pct(x.w, x.l), cell: (x) => fmtPct(x.w, x.l) },
    { key: "g", label: "Games", num: true, get: (x) => x.w + x.l, cell: (x) => x.w + x.l },
    { key: "t", label: "Tours", num: true, get: (x) => x.t, cell: (x) => x.t }
  );
  if (showRound) cols.push({ key: "ar", label: "Avg round", num: true, cls: "sec2", get: (x) => x.ar, desc: false, cell: (x) => (x.ar == null ? "–" : fmtDec(x.ar, 2)) });
  if (showPrice) cols.push({ key: "ap", label: "Avg price", num: true, cls: "sec2", get: (x) => x.ap, cell: (x) => (x.ap == null ? "–" : fmtInt(x.ap)) });
  if (showRings) cols.push({ key: "r", label: "Rings", num: true, get: (x) => x.r, cell: (x) => (x.r ? `<b class="gold">${x.r}</b>` : "") });
  cols.push({ key: "s", label: "Score", num: true, get: (x) => x.s, cell: (x) => `<b>${fmtInt(x.s)}</b>` });
  return cols;
}

function filterControls(extra = "") {
  return `<div class="controls">
    <label>Filter players<input type="search" data-f="q" placeholder="Name or alt"></label>
    <label>Minimum games<input type="number" data-f="min" min="0" value="0"></label>
    ${extra}
    <span class="count" aria-live="polite"></span>
  </div>`;
}
function wireFilters(root, rows, table, noun = "players") {
  const q = root.querySelector('[data-f="q"]'), min = root.querySelector('[data-f="min"]'), count = root.querySelector(".count");
  const apply = () => {
    const s = q.value.trim().toLowerCase(), m = Number(min.value) || 0;
    const list = rows.filter((x) => x.w + x.l >= m && (!s || x.p.toLowerCase().includes(s) || (D.alts[x.p] || []).some((a) => a.toLowerCase().includes(s))));
    count.textContent = list.length === rows.length ? `Showing all ${rows.length} ${noun}` : `Showing ${list.length} of ${rows.length} ${noun}`;
    table.update(list);
  };
  q.addEventListener("input", apply);
  min.addEventListener("input", apply);
  apply();
}

function seriesChips(active, hrefFor) {
  const all = `<a class="chip" href="${hrefFor(null)}"${active ? "" : ' aria-current="page"'}>All</a>`;
  return `<div class="chips" aria-label="Series">${all}${D.series.map((s) =>
    `<a class="chip series" href="${hrefFor(s.id)}" style="background:${s.color}"${active === s.id ? ' aria-current="page" aria-pressed="true"' : ""}>${esc(s.id)}</a>`).join("")}</div>`;
}

function rosterSentence(t) {
  if (!t.winner) return "Final standings and every player's record.";
  const team = t.teams.find((x) => x.name === t.winner);
  const roster = sortRows(t.rows.map(rowObj).filter((r) => r.team === t.winner));
  let s = `Final Record: ${rec(team.w, team.l)}.`;
  if (roster.length >= 2) {
    // group by identical record so ties are named together
    const groups = [];
    for (const r of roster) {
      const g = groups[groups.length - 1];
      if (g && g[0].w === r.w && g[0].l === r.l) g.push(r); else groups.push([r]);
    }
    const words = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
    const who = (g, cap) => {
      if (g.length <= 3) return listJoin(g.map((r) => esc(r.p)));
      const n = words[g.length] || String(g.length);
      return `${cap ? n[0].toUpperCase() + n.slice(1) : n} players`;
    };
    const [lead, next] = groups;
    s += ` ${who(lead, true)} led the roster at ${rec(lead[0].w, lead[0].l)}`;
    s += next ? `, followed by ${who(next)} at ${rec(next[0].w, next[0].l)}.` : ".";
  }
  const ms = mgrsOf(t, t.winner);
  if (ms.length) { const list = listJoin(ms.map(esc)); s += ` Managed by ${list}${list.endsWith(".") ? "" : "."}`; }
  return s;
}

function heroHtml(t, { kicker, title, lede, links = "", cta = "" }) {
  return `<div class="hero-wrap">
    <div class="hero-bg" style="background:${colorOf(t.series)}"><div class="hero-num d" aria-hidden="true">${esc(t.edition)}</div></div>
    <div class="hero">
      ${links}
      <p class="kicker">${kicker}</p>
      <h1 class="d">${title}</h1>
      <p class="lede">${lede}</p>
      ${cta}
    </div>
  </div>`;
}

// ---------- pages ----------
const pages = {
  home() {
    const t = tourOf(D.latest);
    if (!t) return pages.alltime();
    const s = seriesOf(t.series);
    const rows = t.rows.map(rowObj);
    const o = D.stats.overall;
    const inLatest = new Map(rows.map((r) => [r.p, r]));
    const climbers = o.filter((x) => x.m > 0 && x.k <= 25).sort((a, b) => b.m - a.m || a.k - b.k);
    const fallers = o.filter((x) => x.m < 0 && x.k - x.m <= 25).sort((a, b) => a.m - b.m || a.k - b.k);
    const movers = [...climbers.slice(0, fallers.length ? 3 : 4), ...fallers.slice(0, 1)];
    const moverBlock = (x) => {
      const r = inLatest.get(x.p);
      const why = x.m > 0 ? `Now #${x.k} all-time${r ? ` after a ${r.w}–${r.l} ${esc(tourName(t))}` : ""}` : `Down to #${x.k} all-time`;
      return `<a href="${playerHref(x.p)}"><span class="d big ${x.m > 0 ? "up" : "dn"}">${x.m > 0 ? "▲" : "▼"}${Math.abs(x.m)}</span><span class="who">${esc(x.p)}</span><span class="why">${why}</span></a>`;
    };
    const standouts = sortRows(rows.filter((r) => r.w + r.l >= 6)).slice(0, 5);
    const winnerColor = s.color;
    return {
      title: "Latest",
      color: true,
      html: heroHtml(t, {
        kicker: `${esc(s.name)} ${esc(t.edition)} champions`,
        title: esc(t.winner || tourName(t)),
        lede: rosterSentence(t),
        cta: `<div class="cta"><a class="solid" href="${tourHref(t.id)}"><span>See the roster</span></a><a class="line" href="${tourHref(t.id)}#standings"><span>Final standings</span></a></div>`,
      }) + `<div class="wrap">
        ${movers.length ? `<section><h2 class="d" style="margin-bottom:18px">Who moved</h2><div class="blocks">${movers.map(moverBlock).join("")}</div></section>` : ""}
        <div class="cols sec">
          <section><h2 class="d">Season standouts</h2><p class="sub" style="margin-bottom:14px">Best records in ${esc(tourName(t))}, six games or more.</p><div data-t="standouts"></div></section>
          <section class="narrow"><h2 class="d">Final table</h2><p class="sub" style="margin-bottom:14px">${esc(tourName(t))}, by team record.</p><div data-t="table"></div></section>
        </div>
        <section class="sec">
          <div class="sec-head"><h2 class="d" style="font-size:56px">All-time top 10</h2><div data-chips></div></div>
          <div data-t="top"></div>
          <a class="more" data-full href="#/all-time">Full leaderboard</a>
        </section>
      </div>`,
      mount(root) {
        const anyPrice = standouts.some((r) => r.price != null);
        sortableTable(root.querySelector('[data-t="standouts"]'), [
          { key: "p", label: "Player", cls: "player", rowHeader: true, cell: (r) => pLink(r.p) },
          { key: "team", label: "Team", cls: "sec2", cell: (r) => esc(r.team) },
          ...(anyPrice ? [{ key: "price", label: "Price", num: true, cls: "sec2", cell: (r) => fmtInt(r.price) }] : []),
          { key: "w", label: "Record", num: true, cell: (r) => `<span class="d rec">${r.w}–${r.l}</span>` },
        ], standouts, { sortKey: "none", empty: "Nobody played six games or more." });
        sortableTable(root.querySelector('[data-t="table"]'), [
          { key: "i", label: "#", num: true, cell: (x) => `<span class="d rec" style="color:${x.name === t.winner ? winnerColor : "var(--dim)"}">${t.teams.indexOf(x) + 1}</span>` },
          { key: "name", label: "Team", rowHeader: true, cell: (x) => (x.name === t.winner ? `<b>${esc(x.name)}</b>` : esc(x.name)) },
          { key: "w", label: "Record", num: true, cell: (x) => (x.name === t.winner ? `<b>${x.w}–${x.l}</b>` : `${x.w}–${x.l}`) },
        ], t.teams, { sortKey: "none" });
        let scope = null;
        const host = root.querySelector('[data-t="top"]'), chips = root.querySelector("[data-chips]"), full = root.querySelector("[data-full]");
        const drawTop = () => {
          const key = scope ? `series:${scope}` : "overall";
          const sr = scope ? seriesOf(scope) : null;
          chips.innerHTML = `<div class="chips" aria-label="Series"><button type="button" class="chip" data-s="" aria-pressed="${!scope}">All</button>${D.series.map((x) => `<button type="button" class="chip series" data-s="${esc(x.id)}" style="background:${x.color}" aria-pressed="${scope === x.id}">${esc(x.id)}</button>`).join("")}</div>`;
          chips.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { scope = b.dataset.s || null; drawTop(); }));
          sortableTable(host, boardCols({ showMove: true, showRings: true, showPrice: false }).filter((c) => !["g", "t"].includes(c.key) || c.key === "t"), D.stats[key].slice(0, 10), { sortKey: "k", dir: "asc" });
          full.href = scope ? seriesHref(scope) : "#/all-time";
          full.textContent = `Full ${sr ? sr.id : "all-time"} leaderboard of ${D.stats[key].length} players`;
        };
        drawTop();
      },
    };
  },

  alltime() { return leaderboardPage(null); },
  series(id) { return seriesOf(id) ? leaderboardPage(id) : notFound(); },

  tours() { return pages.champions(); },

  tour(id) {
    const t = tourOf(id);
    if (!t) return notFound();
    const s = seriesOf(t.series);
    const inSeries = D.tournaments.filter((x) => x.series === t.series);
    const i = inSeries.indexOf(t);
    const prev = inSeries[i - 1], next = inSeries[i + 1];
    const rows = t.rows.map(rowObj);
    const roster = sortRows(rows.filter((r) => r.team === t.winner));
    const winMgrs = mgrsOf(t, t.winner);
    const mgrOnly = winMgrs.filter((m) => !roster.some((r) => r.p === m));
    const extraRings = t.rings.filter((p) => !roster.some((r) => r.p === p) && !winMgrs.includes(p));
    const ringRows = [...roster, ...mgrOnly.map((m) => ({ p: m, noRec: true })), ...extraRings.map((m) => ({ p: m, noRec: true }))];
    const games = rows.reduce((a, r) => a + r.w + r.l, 0) / 2;
    const anyPrice = rows.some((r) => r.price != null), anyRound = rows.some((r) => r.round != null);
    const tierRows = D.tierResults.filter((r) => r[0] === id);
    const links = `<nav class="edlinks" aria-label="Other editions">${prev ? `<a href="${tourHref(prev.id)}">← ${esc(tourName(prev))}</a>` : ""}<a href="${seriesHref(s.id)}">All ${esc(s.name.replace(/^Monotype /, ""))} editions</a>${next ? `<a href="${tourHref(next.id)}">${esc(tourName(next))} →</a>` : ""}</nav>`;
    const costCols = [
      ...(anyRound ? [{ key: "round", label: "Round", num: true, cls: "sec2", get: (r) => r.round, desc: false, cell: (r) => r.round ?? "" }] : []),
      ...(anyPrice ? [{ key: "price", label: "Price", num: true, cls: "sec2", get: (r) => r.price, cell: (r) => fmtInt(r.price) }] : []),
    ];
    return {
      title: tourName(t),
      color: true,
      html: heroHtml(t, {
        links,
        kicker: `${esc(s.name)} ${esc(t.edition)}${t.winner ? " champions" : ""}`,
        title: esc(t.winner || tourName(t)),
        lede: rosterSentence(t) + (t.notes ? ` ${esc(t.notes)}` : ""),
      }) + `<div class="wrap">
        <div class="cols" id="standings">
          <section><h2 class="d">Standings</h2><p class="sub" style="margin-bottom:14px">By team record across the season. ${rows.length} players, ${fmtInt(games)} games.</p><div data-t="teams"></div></section>
          ${roster.length ? `<section class="narrow"><h2 class="d">Ring holders</h2><p class="sub" style="margin-bottom:14px">${esc(t.winner)}</p><div data-t="roster"></div></section>` : ""}
        </div>
        <section class="sec">
          <div class="sec-head"><h2 class="d" style="font-size:56px">Every player</h2>
            ${tierRows.length ? `<div class="chips" role="group" aria-label="View"><button type="button" class="chip" data-view="players" aria-pressed="true">All players</button><button type="button" class="chip" data-view="tiers" aria-pressed="false">By tier</button></div>` : ""}
          </div>
          <div data-t="players"></div>
          <div data-t="tiers" hidden></div>
        </section>
      </div>`,
      mount(root) {
        sortableTable(root.querySelector('[data-t="teams"]'), [
          { key: "i", label: "#", num: true, get: (x) => t.teams.indexOf(x), desc: false, cell: (x) => `<span class="d rec" style="color:${x.name === t.winner ? s.color : "var(--dim)"}">${t.teams.indexOf(x) + 1}</span>` },
          { key: "name", label: "Team", rowHeader: true, get: (x) => x.name, desc: false, cell: (x) => (x.name === t.winner ? `<b>${esc(x.name)}</b><span class="champ-tag" style="color:${s.color === "#13853e" ? "var(--up)" : s.color}">Champions</span>` : esc(x.name)) + mgrLine(mgrsOf(t, x.name)) },
          { key: "w", label: "Record", num: true, get: (x) => x.w * 1000 - x.l, cell: (x) => (x.name === t.winner ? `<b>${x.w}–${x.l}</b>` : `${x.w}–${x.l}`) },
          { key: "pct", label: "Win %", num: true, cls: "sec2", get: (x) => pct(x.w, x.l), cell: (x) => fmtPct(x.w, x.l) },
          { key: "n", label: "Players", num: true, cls: "sec2", get: (x) => x.n, cell: (x) => x.n },
        ], t.teams, { sortKey: "i", dir: "asc" });
        if (roster.length) sortableTable(root.querySelector('[data-t="roster"]'), [
          { key: "p", label: "Player", cls: "player", rowHeader: true, cell: (r) => pLink(r.p) + (winMgrs.includes(r.p) ? mgrTag : "") },
          ...costCols.map((c) => ({ ...c, get: undefined, cell: (r) => (r.noRec ? "" : c.cell(r)) })),
          { key: "w", label: "Record", num: true, cell: (r) => (r.noRec ? "" : `<span class="d rec">${r.w}–${r.l}</span>`) },
        ], ringRows, { sortKey: "none" });
        sortableTable(root.querySelector('[data-t="players"]'), [
          { key: "p", label: "Player", cls: "player", rowHeader: true, get: (r) => r.p, desc: false, cell: (r) => pLink(r.p) + (r.entered ? ` <span class="dim" style="font-weight:400">as ${esc(r.entered)}</span>` : "") + (mgrsOf(t, r.team).includes(r.p) ? mgrTag : "") },
          { key: "team", label: "Team", cls: "sec2", get: (r) => r.team, desc: false, cell: (r) => esc(r.team) },
          ...costCols,
          { key: "w", label: "Record", num: true, get: (r) => r.w * 1000 - r.l, cell: (r) => `<span class="d rec">${r.w}–${r.l}</span>` },
          { key: "pct", label: "Win %", num: true, cls: "sec2", get: (r) => pct(r.w, r.l), cell: (r) => fmtPct(r.w, r.l) },
        ], rows, { sortKey: "w", tieBreak: (a, b) => a.l - b.l || (b.price ?? 0) - (a.price ?? 0) || byName(a.p, b.p), pageSize: 30 });
        if (tierRows.length) {
          sortableTable(root.querySelector('[data-t="tiers"]'), [
            { key: "tier", label: "Tier", get: (x) => D.tiers.indexOf(x[2]), desc: false, cell: (x) => `<a href="${tierHref(x[2])}">${esc(x[2])}</a>` },
            { key: "p", label: "Player", cls: "player", rowHeader: true, get: (x) => x[1], desc: false, cell: (x) => pLink(x[1]) },
            { key: "w", label: "Record", num: true, get: (x) => x[3] * 1000 - x[4], cell: (x) => `<span class="d rec">${x[3]}–${x[4]}</span>` },
          ], tierRows, { sortKey: "tier", dir: "asc", tieBreak: (a, b) => b[3] - a[3] || a[4] - b[4], pageSize: 30 });
          root.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => {
            root.querySelectorAll("[data-view]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
            root.querySelector('[data-t="players"]').hidden = b.dataset.view !== "players";
            root.querySelector('[data-t="tiers"]').hidden = b.dataset.view !== "tiers";
          }));
        }
        if (location.hash.endsWith("#standings")) root.querySelector("#standings")?.scrollIntoView();
      },
    };
  },

  player(name) {
    const p = NAMES.get(name.toLowerCase()) || name;
    const o = D.stats.overall.find((x) => x.p === p);
    const managed = managedBy(p);
    if (!o && !managed.length) return notFound(`No player called “${name}” has played in or managed a recorded tournament.`);
    if (p !== name) { location.replace(playerHref(p)); return { title: p, html: "" }; }
    if (!o) return managerPage(p, managed);
    const hist = [];
    for (const t of D.tournaments) for (const r of t.rows) if (r[0] === p) hist.push({ t, ...rowObj(r), won: t.rings.includes(p) });
    const ringTours = D.tournaments.filter((t) => t.rings.includes(p));
    const best = [...hist].sort((a, b) => b.w - a.w || a.l - b.l)[0];
    const mates = new Map();
    for (const h of hist) for (const r of h.t.rows) if (r[1] === h.team && r[0] !== p) mates.set(r[0], (mates.get(r[0]) || 0) + 1);
    const topMates = [...mates].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || byName(a[0], b[0])).slice(0, 5);
    const ranks = [];
    for (const s of D.series) {
      const list = D.stats[`series:${s.id}`] || [];
      const x = list.find((y) => y.p === p);
      if (x) ranks.push({ label: s.name.replace(/^Monotype /, ""), href: seriesHref(s.id), color: s.color, x, of: list.length });
    }
    const tierRanks = D.tiers.map((tier) => {
      const list = D.stats[`tier:${tier}`] || [];
      const x = list.find((y) => y.p === p);
      return x ? { label: tier, href: tierHref(tier), x, of: list.length } : null;
    }).filter(Boolean).sort((a, b) => b.x.w + b.x.l - (a.x.w + a.x.l));
    const anyPrice = hist.some((h) => h.price != null), anyRound = hist.some((h) => h.round != null);
    const alts = D.alts[p] || [];
    // tournaments they only managed still belong in their history
    const histAll = [...hist, ...managed.filter((m) => !hist.some((h) => h.t === m.t)).map((m) => ({ t: m.t, team: m.team, won: m.won, mgrOnly: true, w: null, l: null, price: null, round: null }))]
      .sort((a, b) => D.tournaments.indexOf(a.t) - D.tournaments.indexOf(b.t));
    const bars = hist.map((h) => {
      const height = Math.max(6, Math.round(pct(h.w, h.l) * 1.7));
      return `<a class="bar-col" href="${tourHref(h.t.id)}" title="${esc(tourName(h.t))}: ${esc(h.team)}, ${h.w}–${h.l}"><span class="bar-rec${h.won ? " won" : ""}">${h.w}–${h.l}</span><span class="bar${h.won ? " won" : ""}" style="height:${height}px;background:${colorOf(h.t.series)}"></span></a>`;
    }).join("");
    const labels = hist.map((h) => `<span>${esc(tourName(h.t))}<br>${esc(h.team)}</span>`).join("");
    const usedSeries = D.series.filter((s) => hist.some((h) => h.t.series === s.id));
    return {
      title: p,
      html: `<div class="wrap page-head">
        <p class="crumbs" style="color:var(--gd)">${o.k <= 3 ? `Ranked ${ordinalWord(o.k)} all-time` : `Ranked #${o.k} of ${D.stats.overall.length} all-time`}</p>
        <h1 class="d" style="max-width:none">${esc(p)}</h1>
        ${alts.length ? `<p class="lede" style="margin-top:12px">Also played as ${alts.map(esc).join(", ")}</p>` : ""}
        <p class="chips" style="margin:18px 0 0"><a class="chip" href="#/compare/${encodeURIComponent(p)}/">Compare with another player</a>${smogonLink(p, "chip")}</p>
        <div class="stats">
          <div><div class="d v">${o.w}–${o.l}</div><div class="k">Record</div></div>
          <div><div class="d v">${fmtPct(o.w, o.l)}</div><div class="k">Win rate</div></div>
          <div><div class="d v gold">${ringTours.length}</div><div class="k">Rings</div></div>
          <div><div class="d v">${o.t}</div><div class="k">Played in</div></div>
          ${managed.length ? `<div><div class="d v">${managed.length}</div><div class="k">Managed</div></div>` : ""}
        </div>
      </div>
      <div class="wrap">
        <section class="sec">
          <div class="sec-head"><h2 class="d" style="font-size:56px">Career</h2>
            <div class="legend">${usedSeries.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name.replace(/^Monotype /, ""))}</span>`).join("")}${ringTours.length ? '<span><i class="won"></i>Won it</span>' : ""}</div>
          </div>
          <div class="chart" style="--n:${hist.length}"><div class="bars" style="min-width:${hist.length * 88}px">${bars}</div><div class="labels" style="min-width:${hist.length * 88}px">${labels}</div></div>
        </section>
        <div class="cols sec">
          <section><h2 class="d" style="margin-bottom:14px">Where they rank</h2><div data-t="ranks"></div></section>
          <section class="narrow" style="display:flex;flex-direction:column;gap:28px">
            ${best ? `<div class="callout" style="background:${colorOf(best.t.series)}"><div><p class="lab">Career high</p><p class="d big">${best.w}–${best.l} in ${esc(tourName(best.t))}</p><p>With ${esc(best.team)}${best.won ? ", and they won it" : ""}.</p></div></div>` : ""}
            ${topMates.length ? `<div><h2 class="d" style="font-size:32px;margin-bottom:8px">Most-shared rosters</h2><ul class="plain">${topMates.map(([m, n]) => `<li>${pLink(m)}<span>${n} tournaments</span></li>`).join("")}</ul></div>` : ""}
            ${managed.length ? `<div><h2 class="d" style="font-size:32px;margin-bottom:8px">Managed</h2><ul class="plain">${managed.map((m) => `<li><a href="${tourHref(m.t.id)}">${esc(tourName(m.t))}</a><span>${esc(m.team)}${m.won ? ' <b class="gold">Ring</b>' : ""}</span></li>`).join("")}</ul></div>` : ""}
            ${ringTours.length ? `<div><h2 class="d" style="font-size:32px;margin-bottom:8px">Rings</h2><ul class="plain">${ringTours.map((t) => `<li><a href="${tourHref(t.id)}">${esc(tourName(t))}</a><span>${esc(t.winner)}</span></li>`).join("")}</ul></div>` : ""}
          </section>
        </div>
        <section class="sec"><h2 class="d" style="font-size:56px;margin-bottom:14px">Every tournament</h2><div data-t="hist"></div></section>
      </div>`,
      mount(root) {
        sortableTable(root.querySelector('[data-t="ranks"]'), [
          { key: "label", label: "Series or tier", rowHeader: true, cell: (r) => (r.color ? `${swatch(r.color)}<a href="${r.href}" style="color:var(--tx);font-weight:700;text-decoration:none">${esc(r.label)}</a>` : `<a href="${r.href}" style="color:var(--s2);font-weight:600;text-decoration:none">${esc(r.label)}</a>`) },
          { key: "w", label: "Record", num: true, cell: (r) => `${r.x.w}–${r.x.l}` },
          { key: "k", label: "Rank", num: true, cell: (r) => `<span class="d" style="font-size:26px">${r.x.k}</span> <span class="dim">of ${r.of}</span>` },
        ], [...ranks, ...tierRanks], { sortKey: "none" });
        sortableTable(root.querySelector('[data-t="hist"]'), [
          { key: "i", label: "Tournament", get: (h) => D.tournaments.indexOf(h.t), desc: false, cell: (h) => `${swatch(colorOf(h.t.series))}<a href="${tourHref(h.t.id)}">${esc(tourName(h.t))}</a>` },
          { key: "team", label: "Team", get: (h) => h.team, desc: false, cell: (h) => esc(h.team) + (mgrsOf(h.t, h.team).includes(p) ? mgrTag : "") + (h.won ? ' <span class="gold" style="font-weight:800;margin-left:6px">Ring</span>' : "") },
          ...(anyRound ? [{ key: "round", label: "Round", num: true, cls: "sec2", get: (h) => h.round, desc: false, cell: (h) => h.round ?? "" }] : []),
          ...(anyPrice ? [{ key: "price", label: "Price", num: true, cls: "sec2", get: (h) => h.price, cell: (h) => fmtInt(h.price) }] : []),
          { key: "w", label: "Record", num: true, get: (h) => (h.mgrOnly ? -1e9 : h.w * 1000 - h.l), cell: (h) => (h.mgrOnly ? "" : `<span class="d rec">${h.w}–${h.l}</span>`) },
          { key: "pct", label: "Win %", num: true, cls: "sec2", get: (h) => (h.mgrOnly ? -1 : pct(h.w, h.l)), cell: (h) => (h.mgrOnly ? "" : fmtPct(h.w, h.l)) },
        ], histAll, { sortKey: "i", dir: "asc" });
      },
    };
  },

  compare(aName, bName) {
    const pick = (n) => (n ? NAMES.get(n.toLowerCase()) || null : null);
    const a = pick(aName), b = pick(bName);
    const bad = [aName && !a ? aName : null, bName && !b ? bName : null].filter(Boolean);
    const picker = `<form class="controls" data-cmp style="margin-top:28px">
        <label>First player<input data-p="a" list="players" value="${esc(a || aName || "")}" placeholder="Name or alt" autocomplete="off" style="width:240px"></label>
        <button type="button" class="chip" data-swap aria-label="Swap the two players">⇄</button>
        <label>Second player<input data-p="b" list="players" value="${esc(b || bName || "")}" placeholder="Name or alt" autocomplete="off" style="width:240px"></label>
        <button type="submit" class="chip" aria-pressed="true">Compare</button>
      </form>
      ${bad.length ? `<p class="sub">No player called ${bad.map((x) => `“${esc(x)}”`).join(" or ")} has played in a recorded tournament.</p>` : ""}`;
    const head = `<div class="wrap page-head"><h1 class="d">Compare</h1>
      ${picker}`;
    if (!a || !b) {
      return { title: "Compare", nav: "#/compare", html: head + `<p class="note" style="margin-top:24px">Pick two players above, or use the Compare button on any player page.</p></div>`, mount: wireCompare };
    }
    const info = (p) => {
      const o = D.stats.overall.find((x) => x.p === p);
      const hist = [];
      for (const t of D.tournaments) for (const r of t.rows) if (r[0] === p) hist.push({ t, ...rowObj(r), won: t.rings.includes(p) });
      const best = [...hist].sort((x, y) => y.w - x.w || x.l - y.l)[0];
      return { p, o, hist, best, rings: D.tournaments.filter((t) => t.rings.includes(p)).length };
    };
    const A = info(a), B = info(b);
    // one comparison line: higher is better unless lowerBetter
    const line = (label, va, vb, fa, fb, lowerBetter = false) => {
      let wa = "", wb = "";
      if (va != null && vb != null && va !== vb) {
        const aWins = lowerBetter ? va < vb : va > vb;
        wa = aWins ? "win" : "lose"; wb = aWins ? "lose" : "win";
      }
      const cell = (txt, w) => `<td class="num cmp-${w || "tie"}">${txt}</td>`;
      return `<tr><th scope="row">${label}</th>${cell(fa, wa)}${cell(fb, wb)}</tr>`;
    };
    const overall = [
      line("All-time rank", A.o.k, B.o.k, `#${A.o.k}`, `#${B.o.k}`, true),
      line("Record", A.o.w - A.o.l, B.o.w - B.o.l, `${A.o.w}–${A.o.l}`, `${B.o.w}–${B.o.l}`),
      line("Win rate", pct(A.o.w, A.o.l), pct(B.o.w, B.o.l), fmtPct(A.o.w, A.o.l), fmtPct(B.o.w, B.o.l)),
      line("Games", A.o.w + A.o.l, B.o.w + B.o.l, A.o.w + A.o.l, B.o.w + B.o.l),
      line("Tours", A.o.t, B.o.t, A.o.t, B.o.t),
      line("Rings", A.rings, B.rings, A.rings, B.rings),
      line("Score", A.o.s, B.o.s, fmtInt(A.o.s), fmtInt(B.o.s)),
      line("Average price", null, null, A.o.ap == null ? "–" : fmtInt(A.o.ap), B.o.ap == null ? "–" : fmtInt(B.o.ap)),
      `<tr><th scope="row">Best tournament</th><td class="num cmp-tie">${A.best ? `${A.best.w}–${A.best.l} in ${esc(tourName(A.best.t))}` : "–"}</td><td class="num cmp-tie">${B.best ? `${B.best.w}–${B.best.l} in ${esc(tourName(B.best.t))}` : "–"}</td></tr>`,
    ].join("");
    const scopeLines = (keys) => keys.map(({ key, label }) => {
      const list = D.stats[key] || [];
      const xa = list.find((x) => x.p === a), xb = list.find((x) => x.p === b);
      if (!xa && !xb) return "";
      const f = (x) => (x ? `${x.w}–${x.l} <span class="dim">· #${x.k}</span>` : '<span class="dim">Didn\u2019t play</span>');
      return line(label, xa ? -xa.k : null, xb ? -xb.k : null, f(xa), f(xb));
    }).join("");
    const seriesRows = scopeLines(D.series.map((s) => ({ key: `series:${s.id}`, label: `${swatch(s.color)}${esc(s.name.replace(/^Monotype /, ""))}` })));
    const tierRows = scopeLines(D.tiers.map((t) => ({ key: `tier:${t}`, label: esc(t) })));
    const shared = D.tournaments.map((t) => {
      const ra = A.hist.find((h) => h.t === t), rb = B.hist.find((h) => h.t === t);
      return ra && rb ? { t, ra, rb } : null;
    }).filter(Boolean);
    const sharedRows = shared.map(({ t, ra, rb }) => `<tr>
      <th scope="row">${swatch(colorOf(t.series))}<a href="${tourHref(t.id)}">${esc(tourName(t))}</a></th>
      <td>${ra.team === rb.team ? "<b>Teammates</b>" : '<span class="dim">Different teams</span>'}</td>
      <td class="num">${esc(ra.team)}${ra.won ? ' <span class="gold" style="font-weight:800">Ring</span>' : ""} <span class="d rec" style="margin-left:8px">${ra.w}–${ra.l}</span></td>
      <td class="num">${esc(rb.team)}${rb.won ? ' <span class="gold" style="font-weight:800">Ring</span>' : ""} <span class="d rec" style="margin-left:8px">${rb.w}–${rb.l}</span></td>
    </tr>`).join("");
    const mates = shared.filter((x) => x.ra.team === x.rb.team).length;
    const nameCell = (p) => `<a href="${playerHref(p)}" class="d" style="color:var(--tx);text-decoration:none;font-size:clamp(34px,5vw,64px)">${esc(p)}</a>`;
    const table = (rows, first = "") => `<div class="table-wrap"><table class="cmp"><thead><tr><th scope="col" style="width:30%">${first}</th><th scope="col" class="num" style="width:35%">${esc(a)}</th><th scope="col" class="num" style="width:35%">${esc(b)}</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    return {
      title: `${a} and ${b}`,
      nav: "#/compare",
      html: head + `</div>
      <div class="wrap">
        <div class="cmp-names"><div>${nameCell(a)}${smogonLink(a, "ext")}</div><div class="cmp-and d">&amp;</div><div style="text-align:right">${nameCell(b)}${smogonLink(b, "ext")}</div></div>
        <section class="sec" style="margin-top:28px">${table(overall)}</section>
        <div class="cols sec">
          <section><h2 class="d" style="margin-bottom:14px">By series</h2>${table(seriesRows, "Series")}</section>
          <section><h2 class="d" style="margin-bottom:14px">By tier</h2>${tierRows ? table(tierRows, "Tier") : '<p class="sub">No tier results recorded for either player.</p>'}</section>
        </div>
        <section class="sec">
          <h2 class="d">Tournaments they both played</h2>
          <p class="sub" style="margin-bottom:14px">${shared.length ? `${shared.length} tournament${shared.length > 1 ? "s" : ""}, ${mates ? `teammates in ${mates}` : "never on the same team"}.` : "They've never played in the same tournament."}</p>
          ${shared.length ? `<div class="table-wrap"><table><thead><tr><th scope="col">Tournament</th><th scope="col">Teams</th><th scope="col" class="num">${esc(a)}</th><th scope="col" class="num">${esc(b)}</th></tr></thead><tbody>${sharedRows}</tbody></table></div>` : ""}
        </section>
        <p class="note" style="margin-top:28px">Ranks are each player's place in that table. Better values are highlighted; results between the two players aren't recorded yet.</p>
      </div>`,
      mount: wireCompare,
    };
  },

  champions() {
    const wins = new Map();
    for (const t of D.tournaments) if (t.winner) wins.set(t.winner, [...(wins.get(t.winner) || []), t]);
    const walls = D.series.map((s) => {
      const ts = D.tournaments.filter((t) => t.series === s.id);
      return `<section class="sec" style="margin-top:44px">
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:18px">${swatch(s.color).replace("12px;height:12px", "16px;height:16px")}<h2 class="d" style="font-size:40px">${esc(s.name)}</h2><span class="dim" style="font-size:15px">${ts.length} ${ts.length === 1 ? "edition" : "editions"}</span></div>
        <div class="wall">${ts.map((t) => {
          const n = (wins.get(t.winner) || []).length;
          return `<a class="pen" href="${tourHref(t.id)}"><span class="flag${t.id === D.latest ? " latest" : ""}" style="background:${s.color}"><span class="d">${esc(t.edition)}</span></span><span class="tm">${esc(t.winner || "Not recorded")}</span>${n > 1 ? `<span class="x">×${n} titles</span>` : ""}${t.id === D.latest ? '<span class="x">Latest</span>' : ""}</a>`;
        }).join("")}</div>
      </section>`;
    }).join("");
    const ring = D.rings.overall;
    const repeats = [...wins].filter(([, ts]) => ts.length > 1).sort((a, b) => b[1].length - a[1].length);
    const callouts = repeats.map(([team, ts]) => {
      const same = ts.every((t) => t.series === ts[0].series);
      const idx = ts.map((t) => D.tournaments.filter((x) => x.series === t.series).indexOf(t));
      const b2b = same && idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
      return `<div class="callout" style="background:${colorOf(ts[0].series)}"><div><p class="d big">${esc(team)} ×${ts.length}</p><p>${b2b && ts.length === 2 ? "Back-to-back in " : ""}${listJoin(ts.map((t) => esc(tourName(t))))}.</p></div></div>`;
    }).join("");
    // winningest managers: titles first, then combined team win rate, then teams managed
    const mstat = new Map();
    for (const t of D.tournaments) for (const [team, ms] of Object.entries(t.managers || {})) {
      const rec = t.teams.find((x) => x.name === team);
      for (const m of ms) {
        const x = mstat.get(m) || { p: m, titles: [], n: 0, w: 0, l: 0 };
        x.n++; x.w += rec.w; x.l += rec.l;
        if (team === t.winner) x.titles.push(t);
        mstat.set(m, x);
      }
    }
    const mgrs = [...mstat.values()];
    const MIN_TEAMS = 4;
    const titleChips = (x) => x.titles.map((t) => `<a class="tchip" href="${tourHref(t.id)}" style="background:${colorOf(t.series)}">${esc(tourName(t))}</a>`).join("");
    return {
      title: "Champions",
      html: `<div class="wrap page-head">
        <h1 class="d">Champions</h1>
        ${walls}
        <div class="cols" style="margin-top:72px">
          <section>
            <h2 class="d" style="font-size:56px;margin-bottom:18px">Most rings</h2>
            ${ring[0] ? `<a class="ring-top" href="${playerHref(ring[0][0])}"><span class="d">${ring[0][1]}</span><span style="display:flex;flex-direction:column;gap:4px;padding-bottom:8px"><span style="font-size:40px;font-weight:800;line-height:1">${esc(ring[0][0])}</span></span></a>` : ""}
            <ol class="plain ring-list">${ring.slice(1, 10).map(([p, n]) => `<li><span class="d">${n}</span>${pLink(p)}</li>`).join("")}</ol>
          </section>
          ${repeats.length ? `<section class="narrow" style="display:flex;flex-direction:column;gap:18px"><h2 class="d" style="font-size:56px">Repeat champions</h2>${callouts}</section>` : ""}
        </div>
        ${mgrs.length ? `<section class="sec" style="margin-top:72px">
          <div class="sec-head"><h2 class="d" style="font-size:56px">Winningest managers</h2>
            <div class="chips" role="group" aria-label="Sort managers by"><button type="button" class="chip" data-mview="titles" aria-pressed="true">Most titles</button><button type="button" class="chip" data-mview="record" aria-pressed="false">Best record</button></div>
          </div>
          <p class="sub" data-mnote style="margin-bottom:14px"></p>
          <div data-t="mgrs"></div>
        </section>` : ""}
      </div>`,
      mount(root) {
        const host = root.querySelector('[data-t="mgrs"]');
        if (!host) return;
        const note = root.querySelector("[data-mnote]");
        const recCell = (x) => `<span class="d rec">${x.w}–${x.l}</span>`;
        const show = (view) => {
          root.querySelectorAll("[data-mview]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mview === view)));
          try { localStorage.setItem("mgrView", view); } catch (e) {}
          if (view === "record") {
            const rows = mgrs.filter((x) => x.n >= MIN_TEAMS).sort((a, b) => pct(b.w, b.l) - pct(a.w, a.l) || b.n - a.n || b.titles.length - a.titles.length || byName(a.p, b.p));
            note.textContent = `Managers with ${MIN_TEAMS} or more teams, by their teams' combined win rate.`;
            sortableTable(host, [
              { key: "pct", label: "Win %", num: true, get: (x) => pct(x.w, x.l), cell: (x) => `<span class="d big-num">${fmtPct(x.w, x.l)}</span>` },
              { key: "p", label: "Manager", cls: "player", rowHeader: true, get: (x) => x.p, desc: false, cell: (x) => pLink(x.p) },
              { key: "w", label: "Team record", num: true, get: (x) => x.w * 1000 - x.l, cell: recCell },
              { key: "n", label: "Teams", num: true, get: (x) => x.n, cell: (x) => x.n },
              { key: "t", label: "Titles", num: true, cls: "sec2", get: (x) => x.titles.length, cell: (x) => (x.titles.length ? `<b class="gold">${x.titles.length}</b>` : "") },
            ], rows, { sortKey: "none", pageSize: 10 });
          } else {
            const rows = mgrs.filter((x) => x.titles.length).sort((a, b) => b.titles.length - a.titles.length || pct(b.w, b.l) - pct(a.w, a.l) || b.n - a.n || byName(a.p, b.p));
            note.textContent = "Titles won by teams they managed. Co-managers each get full credit.";
            sortableTable(host, [
              { key: "t", label: "Titles", num: true, get: (x) => x.titles.length, cell: (x) => `<span class="d big-num gold">${x.titles.length}</span>` },
              { key: "p", label: "Manager", cls: "player", rowHeader: true, get: (x) => x.p, desc: false, cell: (x) => pLink(x.p) },
              { key: "won", label: "Won", cls: "sec2", cell: (x) => `<span class="tchips">${titleChips(x)}</span>` },
              { key: "n", label: "Teams", num: true, get: (x) => x.n, cell: (x) => x.n },
              { key: "w", label: "Team record", num: true, get: (x) => x.w * 1000 - x.l, cell: recCell },
            ], rows, { sortKey: "none", pageSize: 10 });
          }
        };
        root.querySelectorAll("[data-mview]").forEach((b) => b.addEventListener("click", () => show(b.dataset.mview)));
        let saved = "titles";
        try { saved = localStorage.getItem("mgrView") === "record" ? "record" : "titles"; } catch (e) {}
        show(saved);
      },
    };
  },

  tiers() {
    const first = D.tiers.find((t) => (D.stats[`tier:${t}`] || []).length);
    return first ? pages.tier(first) : notFound("No tier results have been recorded yet.");
  },

  tier(name) {
    if (!D.tiers.includes(name)) return notFound();
    const st = D.stats[`tier:${name}`] || [];
    const games = st.reduce((a, x) => a + x.w + x.l, 0) / 2;
    const order = D.tournaments.map((t) => t.id);
    const tours = [...new Set(D.tierResults.filter((r) => r[2] === name).map((r) => r[0]))].sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const most = [...st].sort((a, b) => b.w - a.w || a.l - b.l)[0];
    const over = D.tiers.map((t) => {
      const s2 = D.stats[`tier:${t}`] || [];
      return { t, g: s2.reduce((a, x) => a + x.w + x.l, 0) / 2, n: s2.length, lead: s2[0] && s2[0].p };
    }).filter((x) => x.n).sort((a, b) => b.g - a.g);
    const usage = name === "Hidden Type" && D.extra.hiddenTypeUsage;
    return {
      title: name,
      nav: "#/tiers",
      html: `<div class="wrap page-head">
        <h1 class="d">Tiers</h1>
        <div class="chips" style="margin-top:30px" aria-label="Tier">${over.map((x) => x.t).sort((a, b) => D.tiers.indexOf(a) - D.tiers.indexOf(b)).map((t) => `<a class="chip" href="${tierHref(t)}"${t === name ? ' aria-current="page"' : ""}>${esc(t)}</a>`).join("")}</div>
        <div style="display:flex;flex-wrap:wrap;align-items:flex-end;gap:12px 40px;margin-top:48px">
          <h2 class="d" style="font-size:clamp(64px,9vw,120px)">${esc(name)}</h2>
          <div class="stats" style="margin:0;padding-bottom:8px;gap:10px 40px">
            <div><div class="d v" style="font-size:56px">${st.length}</div><div class="k">Players</div></div>
            <div><div class="d v" style="font-size:56px">${fmtInt(games)}</div><div class="k">Games</div></div>
            <div><div class="d v" style="font-size:56px">${tours.length}</div><div class="k">Tournaments</div></div>
          </div>
        </div>
        ${st.length ? `<p class="sub">Played in ${listJoin(tours.map((id) => `<a href="${tourHref(id)}">${esc(tourName(tourOf(id)))}</a>`))}. Most wins: ${esc(most.p)}, ${most.w}–${most.l}.</p>` : '<p class="sub">No results recorded for this tier yet.</p>'}
        <div class="cols" style="margin-top:8px">
          <section style="flex:2 1 600px">${filterControls()}<div data-t="board"></div></section>
          <section class="narrow"><h2 class="d" style="font-size:44px;margin-top:40px">Every tier</h2><p class="sub" style="margin-bottom:14px">By number of games recorded.</p><div data-t="over"></div></section>
        </div>
        ${usage ? `<section class="sec"><h2 class="d">Pokémon usage</h2><p class="sub" style="margin-bottom:14px">A snapshot copied from the usage spreadsheet when the records moved off Google Sheets.</p><div data-t="usage"></div></section>` : ""}
      </div>`,
      mount(root) {
        const table = sortableTable(root.querySelector('[data-t="board"]'), boardCols({}), st, { sortKey: "s", tieBreak: (a, b) => byName(a.p, b.p), pageSize: 50, caption: `${name} leaderboard` });
        wireFilters(root, st, table);
        sortableTable(root.querySelector('[data-t="over"]'), [
          { key: "t", label: "Tier", rowHeader: true, cell: (x) => `<a href="${tierHref(x.t)}" style="color:var(--tx);text-decoration:none;font-weight:${x.t === name ? 800 : 600}">${esc(x.t)}</a>` },
          { key: "g", label: "Games", num: true, cell: (x) => fmtInt(x.g) },
          { key: "n", label: "Players", num: true, cls: "sec2", cell: (x) => x.n },
          { key: "lead", label: "Leader", cls: "sec2", cell: (x) => esc(x.lead) },
        ], over, { sortKey: "none" });
        if (usage) sortableTable(root.querySelector('[data-t="usage"]'), [
          { key: "p", label: "Pokémon", get: (x) => x[0], desc: false, cell: (x) => esc(x[0]) },
          { key: "u", label: "Times used", num: true, get: (x) => x[1], cell: (x) => x[1] },
          { key: "w", label: "Win rate", num: true, get: (x) => x[2], cell: (x) => (100 * x[2]).toFixed(0) + "%" },
        ], usage, { sortKey: "u", tieBreak: (a, b) => b[2] - a[2] || byName(a[0], b[0]) });
      },
    };
  },

  about() {
    const a = D.about;
    const scoring = D.settings.scoring === "wilson"
      ? "the lower bound of the Wilson score interval at 95% confidence, multiplied by 10,000"
      : "the formula used by the original spreadsheet: a Wilson-style lower bound at 95% confidence, multiplied by 10,000. It treats every record's spread as the same, so it leans a little more on number of games than the textbook Wilson score does";
    return {
      title: "About",
      html: `<div class="wrap page-head">
        <h1 class="d">About</h1>
        <div class="prose">
          ${a.info.filter((x) => x && x !== "-").map((x) => `<p>${esc(x)}</p>`).join("")}
          <h2 class="d">How the score works</h2>
          <p>Win rate alone flatters short runs: a 3–0 record isn't better than 57–24. The score is ${scoring}. ${D.settings.scoring === "wilson"
            ? "Scores run from 0 upward, and a 0–0 record scores 0."
            : "A 0–0 record scores 0. Only records without a single win score below 0: any win puts a record above 0, so even a 1–5 outscores an 0–1, while a near-even 48–49 still scores well."}</p>
          <p>Rings go to every player on the winning team of a tournament, plus anyone the editors add by hand. Rank movement compares each table with the same table before the latest tournament.</p>
          <h2 class="d">History</h2>
          <ul>${a.changelog.map((x) => `<li>${esc(x)}</li>`).join("")}<li>Moved from Google Sheets to this site in December 2026</li></ul>
          <p class="note">Editors: the latest <a href="#/checks">data checks</a> list anything in the data that might need a look.</p>
        </div>
      </div>`,
    };
  },

  checks() {
    return {
      title: "Data checks",
      nav: "#/about",
      html: `<div class="wrap page-head">
        <h1 class="d">Data checks</h1>
        <p class="lede">Things the last update flagged in the data files. None of them stopped the site from updating.</p>
        ${D.checks.length ? `<ul class="prose">${D.checks.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : '<p class="prose">Nothing to look at.</p>'}
      </div>`,
    };
  },
};

function wireCompare(root) {
  const form = root.querySelector("[data-cmp]");
  if (!form) return;
  const ia = form.querySelector('[data-p="a"]'), ib = form.querySelector('[data-p="b"]');
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const va = ia.value.trim(), vb = ib.value.trim();
    const canon = (v) => (v ? NAMES.get(v.toLowerCase()) || v : "");
    location.hash = `#/compare/${encodeURIComponent(canon(va))}/${encodeURIComponent(canon(vb))}`;
  });
  form.querySelector("[data-swap]").addEventListener("click", () => { const t = ia.value; ia.value = ib.value; ib.value = t; });
}

function leaderboardPage(seriesId) {
  const s = seriesId ? seriesOf(seriesId) : null;
  const key = s ? `series:${s.id}` : "overall";
  const rows = D.stats[key] || [];
  const ringList = D.rings[key] || [];
  const ts = s ? D.tournaments.filter((t) => t.series === s.id) : D.tournaments;
  const rank = new Map(rows.map((r, i) => [r.p, i]));
  const byRank = (a, b) => (rank.get(a) ?? 1e9) - (rank.get(b) ?? 1e9) || byName(a, b);
  // every player sharing the top value, in table order
  const leaders = (val) => { if (!rows.length) return []; const m = Math.max(...rows.map(val)); return rows.filter((r) => val(r) === m).map((r) => r.p).sort(byRank); };
  const tied = (n) => (n > 1 ? `${n} players tied. ` : "");
  const block = (lab, big, who, why, cls = "") => {
    if (!who || !who.length) return `<div><span class="lab">${lab}</span><span class="d big">–</span><span class="why">${why}</span></div>`;
    if (who.length === 1) return `<a href="${playerHref(who[0])}"><span class="lab">${lab}</span><span class="d big ${cls}">${big}</span><span class="who">${esc(who[0])}</span><span class="why">${why}</span></a>`;
    const links = who.map((p) => `<a href="${playerHref(p)}">${esc(p)}</a>`);
    const more = who.length - 3;
    const names = more > 0
      ? `<span>${links.slice(0, 3).join(", ")} and <button type="button" class="more" data-more aria-expanded="false">${more} more</button></span><span hidden>${listJoin(links)}</span>`
      : listJoin(links);
    return `<div><span class="lab">${lab}</span><span class="d big ${cls}">${big}</span><span class="who multi">${names}</span><span class="why">${why}</span></div>`;
  };
  const one = (p) => rows.find((r) => r.p === p);
  const mwP = leaders((r) => r.w), mtP = leaders((r) => r.t), topP = leaders((r) => r.s);
  const mw = one(mwP[0]), mt = one(mtP[0]), top = one(topP[0]);
  const ringTop = ringList.length ? ringList[0][1] : 0;
  const ringP = ringList.filter((r) => r[1] === ringTop).map((r) => r[0]).sort(byRank);
  const blocks = rows.length ? `<div class="blocks" style="margin-top:40px">
    ${block("Most wins", mw.w, mwP, mwP.length > 1 ? `${tied(mwP.length)}Best record: ${mw.w}–${mw.l}` : `${mw.w}–${mw.l} over ${mw.t} ${mw.t === 1 ? "tour" : "tours"}`)}
    ${ringList.length ? block("Most rings", ringTop, ringP, tied(ringP.length) + (s ? `In the ${esc(s.name.replace(/^Monotype /, ""))}` : ""), "gold") : block("Most rings", "–", null, "No winners recorded yet")}
    ${block("Most tours", mt.t, mtP, tied(mtP.length) + (mt.t === ts.length ? (mtP.length > 1 ? "Played every edition on record" : "Has played every edition on record") : `Of ${ts.length} on record`))}
    ${block("Top score", fmtInt(top.s), topP, topP.length > 1 ? `${tied(topP.length)}${top.w}–${top.l}` : `${top.w}–${top.l}, ${fmtPct(top.w, top.l)} win rate`)}
  </div>` : "";
  const latest = tourOf(D.latest);
  return {
    title: s ? s.id : "All-time",
    nav: s ? seriesHref(s.id) : "#/all-time",
    html: `<div class="wrap page-head">
      ${s ? `<p class="crumbs"><span class="swatch" style="background:${s.color};width:16px;height:16px"></span>${esc(s.id)}</p>` : ""}
      <h1 class="d" style="max-width:none">${s ? esc(s.name.replace(/^Monotype /, "")) : "All-time leaderboard"}</h1>
      ${s ? `<div class="chips" style="margin-top:24px" aria-label="Editions">${ts.map((t) => `<a class="chip" href="${tourHref(t.id)}">${esc(t.edition)}</a>`).join("")}</div>` : ""}
      ${blocks}
      ${filterControls(seriesChips(s && s.id, (id) => (id ? seriesHref(id) : "#/all-time")))}
      <div data-t="board"></div>
      <p class="note" style="margin-top:24px">Click any column to sort by it.${latest && (!s || latest.series === s.id) ? ` Move compares each rank with the table before ${esc(tourName(latest))}.` : ""} <a href="#/about">How the score works</a>.</p>
    </div>`,
    mount(root) {
      for (const btn of root.querySelectorAll("[data-more]")) btn.addEventListener("click", () => {
        const short = btn.parentElement, full = short.nextElementSibling;
        short.hidden = true; full.hidden = false; full.querySelector("a")?.focus();
      });
      const table = sortableTable(root.querySelector('[data-t="board"]'),
        boardCols({ showMove: !s || (latest && latest.series === s.id), showRound: s && s.showRound, showPrice: s ? s.showPrice : true, showRings: true }),
        rows, { sortKey: "s", tieBreak: (a, b) => byName(a.p, b.p), pageSize: 50, caption: "Leaderboard" });
      wireFilters(root, rows, table);
    },
  };
}

// ---------- header search: players, teams and tournaments ----------
function initSearch() {
  const form = document.getElementById("search"), q = document.getElementById("q"), box = document.getElementById("sugg");
  const norm = (x) => x.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const romanToNum = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12, XIII: 13, XIV: 14, XV: 15, XVI: 16, XVII: 17, XVIII: 18, XIX: 19, XX: 20 };
  const rings = new Map();
  for (const t of D.tournaments) for (const p of t.rings) rings.set(p, (rings.get(p) || 0) + 1);
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const playerMeta = (p) => {
    const o = D.stats.overall.find((x) => x.p === p), m = managedBy(p).length, r = rings.get(p) || 0;
    const bits = [];
    if (o) bits.push(`${o.w}–${o.l}`, `played in ${o.t}`);
    if (m) bits.push(`managed ${m}`);
    if (r) bits.push(plural(r, "ring"));
    return bits.join(" · ");
  };
  // build the index once
  const items = [];
  const people = new Set(D.stats.overall.map((x) => x.p));
  for (const t of D.tournaments) for (const ms of Object.values(t.managers || {})) ms.forEach((m) => people.add(m));
  const games = new Map(D.stats.overall.map((x) => [x.p, x.w + x.l]));
  for (const p of people) {
    const keys = [[p, null], ...(D.alts[p] || []).map((a) => [a, a])];
    items.push({ group: "Players", label: p, href: playerHref(p), keys: keys.map(([k, alt]) => ({ k: norm(k), alt })), weight: games.get(p) || 0, meta: null });
  }
  D.tournaments.forEach((t, i) => {
    t.teams.forEach((team, k) => {
      const n = k + 1, ord = n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
      const where = team.name === t.winner ? `${tourName(t)} champions` : `${tourName(t)} · finished ${ord} of ${t.teams.length}`;
      items.push({ group: "Teams", label: team.name, href: tourHref(t.id), keys: [{ k: norm(team.name) }], weight: (team.name === t.winner ? 1000 : 0) + i, meta: where });
    });
    const s = seriesOf(t.series), num = romanToNum[t.edition];
    const keys = [tourName(t), `${t.series}${t.edition}`, s ? `${s.name} ${t.edition}` : null, num ? `${t.series} ${num}` : null, s && num ? `${s.name} ${num}` : null].filter(Boolean);
    items.push({ group: "Tournaments", label: tourName(t), href: tourHref(t.id), keys: keys.map((k) => ({ k: norm(k) })), weight: i, meta: `${s ? s.name : t.series} · won by ${t.winner}` });
  });
  for (const s of D.series) {
    const n = D.tournaments.filter((t) => t.series === s.id).length;
    items.push({ group: "Tournaments", label: s.name, href: seriesHref(s.id), keys: [{ k: norm(s.name) }, { k: norm(s.id) }], weight: 1000, meta: `${s.id} · ${plural(n, "edition")}` });
  }
  const LIMIT = { Players: 6, Teams: 5, Tournaments: 4 };
  // 0 exact, 1 starts with, 2 a word starts with, 3 contains
  const score = (k, v) => (k === v ? 0 : k.startsWith(v) ? 1 : (" " + k).includes(" " + v) ? 2 : k.includes(v) ? 3 : 9);
  let shown = [], active = -1;
  const search = (raw) => {
    const v = norm(raw);
    if (!v) return [];
    const out = [];
    for (const it of items) {
      let best = 9, alt = null;
      for (const { k, alt: a } of it.keys) { const sc = score(k, v); if (sc < best) { best = sc; alt = a; } }
      if (best < 9) out.push({ it, best, alt });
    }
    const groups = ["Players", "Teams", "Tournaments"].map((g) => out.filter((x) => x.it.group === g)
      .sort((a, b) => a.best - b.best || b.it.weight - a.it.weight || byName(a.it.label, b.it.label)).slice(0, LIMIT[g]));
    return groups.filter((g) => g.length);
  };
  // "name, name" compares two players
  const overall = new Map(D.stats.overall.map((x) => [x.p, x]));
  const playerItems = items.filter((it) => it.group === "Players" && overall.has(it.label));
  const bestPlayers = (raw, n) => {
    const v = norm(raw);
    if (!v) return [];
    const out = [];
    for (const it of playerItems) {
      let best = 9;
      for (const { k } of it.keys) best = Math.min(best, score(k, v));
      if (best < 9) out.push({ it, best });
    }
    return out.sort((a, b) => a.best - b.best || b.it.weight - a.it.weight || byName(a.it.label, b.it.label)).slice(0, n);
  };
  const compareSearch = (raw) => {
    const i = raw.indexOf(",");
    const left = raw.slice(0, i).trim(), right = raw.slice(i + 1).trim();
    const rec = (p) => { const o = overall.get(p); return `${o.w}–${o.l}`; };
    const fillRow = (group, x, value) => ({ it: { group, label: x.it.label, fill: value, meta: rec(x.it.label) } });
    if (!left) return { msg: "Type a player's name before the comma, then another after it, to compare them." };
    const As = bestPlayers(left, 5);
    if (!As.length) return { msg: `No player matches “${left}”.` };
    const A = As[0];
    // nothing after the comma yet: help fill in the first name
    if (!right) {
      const exact = As[0].best === 0;
      return { groups: exact ? [] : [As.map((x) => fillRow("First player", x, `${x.it.label}, `))], msg: `Type a second player after the comma to compare with ${A.it.label}.`, tip: true };
    }
    const Bs = bestPlayers(right, 6).filter((x) => x.it.label !== A.it.label).slice(0, 5);
    if (!Bs.length) return { msg: `No player matches “${right}”.` };
    const B = Bs[0];
    const pair = { it: { group: "Compare", label: `${A.it.label} vs ${B.it.label}`, href: `#/compare/${encodeURIComponent(A.it.label)}/${encodeURIComponent(B.it.label)}`, meta: `${rec(A.it.label)} vs ${rec(B.it.label)}` } };
    // the best pair is the default; the other matches fill in the second name
    const fills = B.best === 0 && Bs.length === 1 ? [] : Bs.map((x) => fillRow("Second player", x, `${A.it.label}, ${x.it.label}`));
    return { groups: [[pair], fills].filter((g) => g.length) };
  };
  const close = () => { box.hidden = true; q.setAttribute("aria-expanded", "false"); q.removeAttribute("aria-activedescendant"); active = -1; shown = []; };
  const setActive = (i) => {
    active = i;
    box.querySelectorAll('[role="option"]').forEach((el, k) => el.setAttribute("aria-selected", String(k === i)));
    if (i >= 0) { q.setAttribute("aria-activedescendant", `sugg-${i}`); document.getElementById(`sugg-${i}`).scrollIntoView({ block: "nearest" }); }
    else q.removeAttribute("aria-activedescendant");
  };
  const render = () => {
    if (!q.value.trim()) { close(); return; }
    const cmp = q.value.includes(",") ? compareSearch(q.value) : null;
    const groups = cmp ? cmp.groups || [] : search(q.value);
    shown = groups.flat();
    let i = 0;
    box.innerHTML = groups.length
      ? groups.map((g) => `<div role="group" aria-label="${g[0].it.group}"><p class="sg-h" aria-hidden="true">${g[0].it.group}</p>${g.map((x) => {
          const meta = x.it.group === "Players" ? [x.alt ? `played as ${x.alt}` : "", playerMeta(x.it.label)].filter(Boolean).join(" · ") : x.it.meta;
          return `<a id="sugg-${i++}" role="option" aria-selected="false" ${x.it.fill ? 'href="#" data-fill="1"' : `href="${x.it.href}"`} tabindex="-1"><b>${esc(x.it.label)}</b><span>${esc(meta)}</span></a>`;
        }).join("")}</div>`).join("") + `<p class="sg-tip" aria-hidden="true">Use ↑ ↓ to move${cmp ? "" : ". Put a comma between two players to compare them."}</p>`
      : "";
    if (cmp && cmp.msg) box.innerHTML = `<p class="sg-none"${groups.length ? ' style="border-bottom:1px solid var(--ru)"' : ""}>${esc(cmp.msg)}</p>` + box.innerHTML;
    else if (!groups.length) box.innerHTML = `<p class="sg-none">${esc(`No matches for “${q.value.trim()}”. Try an old name, or a tournament like MPL X.`)}</p>`;
    box.hidden = false;
    // on phones the list spans the screen just under the search box
    if (window.matchMedia("(max-width: 820px)").matches) {
      const top = form.getBoundingClientRect().bottom + 8;
      box.style.top = `${top}px`;
      box.style.maxHeight = `${Math.max(200, window.innerHeight - top - 12)}px`;
    } else { box.style.top = ""; box.style.maxHeight = ""; }
    q.setAttribute("aria-expanded", "true");
    setActive(shown.length ? 0 : -1);
  };
  const open = (i) => {
    const x = shown[i];
    if (!x) return;
    if (x.it.fill) { q.value = x.it.fill; q.focus(); q.setSelectionRange(q.value.length, q.value.length); render(); return; }
    location.hash = x.it.href;
    q.value = ""; close(); q.blur();
  };
  q.addEventListener("input", render);
  q.addEventListener("focus", () => { if (q.value.trim()) render(); });
  q.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (box.hidden) { render(); return e.preventDefault(); }
      if (!shown.length) return;
      e.preventDefault();
      setActive((active + (e.key === "ArrowDown" ? 1 : shown.length - 1)) % shown.length);
    } else if (e.key === "Escape") {
      if (!box.hidden) { close(); e.preventDefault(); } else if (q.value) { q.value = ""; e.preventDefault(); }
    } else if (e.key === "Tab") close();
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (active >= 0) return open(active);
    const v = q.value.trim();
    if (!v) return;
    const hit = NAMES.get(v.toLowerCase());
    location.hash = hit ? playerHref(hit) : `#/player/${encodeURIComponent(v)}`;
    q.value = ""; close(); q.blur();
  });
  box.addEventListener("mousedown", (e) => e.preventDefault()); // keep focus in the box while clicking
  box.addEventListener("click", (e) => { const a = e.target.closest('[role="option"]'); if (a) { e.preventDefault(); open(Number(a.id.slice(5))); } });
  box.addEventListener("mousemove", (e) => { const a = e.target.closest('[role="option"]'); if (a) setActive(Number(a.id.slice(5))); });
  q.addEventListener("blur", () => setTimeout(close, 0));
  // "/" jumps to search from anywhere that isn't a text field
  document.addEventListener("keydown", (e) => {
    if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t.closest && t.closest("input, textarea, select, [contenteditable]")) return;
    e.preventDefault(); q.focus();
  });
}

function managerPage(p, managed) {
  const ringTours = D.tournaments.filter((t) => t.rings.includes(p));
  const alts = D.alts[p] || [];
  const finish = (m) => m.t.teams.findIndex((x) => x.name === m.team) + 1;
  return {
    title: p,
    html: `<div class="wrap page-head">
      <p class="crumbs" style="color:var(--gd)">Manager</p>
      <h1 class="d" style="max-width:none">${esc(p)}</h1>
      ${alts.length ? `<p class="lede" style="margin-top:12px">Also known as ${alts.map(esc).join(", ")}</p>` : ""}
      <p class="lede" style="margin-top:12px">Managed ${managed.length === 1 ? "a team" : `${managed.length} teams`}${ringTours.length ? ` and won ${ringTours.length === 1 ? "a title" : `${ringTours.length} titles`}` : ""}.</p>
      ${smogonLink(p, "chip") ? `<p style="margin:18px 0 0">${smogonLink(p, "chip")}</p>` : ""}
      <div class="stats">
        <div><div class="d v gold">${ringTours.length}</div><div class="k">Rings</div></div>
        <div><div class="d v">${managed.length}</div><div class="k">Teams managed</div></div>
      </div>
    </div>
    <div class="wrap"><section class="sec"><h2 class="d" style="font-size:56px;margin-bottom:14px">Teams managed</h2><div data-t="managed"></div></section></div>`,
    mount(root) {
      sortableTable(root.querySelector('[data-t="managed"]'), [
        { key: "i", label: "Tournament", get: (m) => D.tournaments.indexOf(m.t), desc: false, cell: (m) => `${swatch(colorOf(m.t.series))}<a href="${tourHref(m.t.id)}">${esc(tourName(m.t))}</a>` },
        { key: "team", label: "Team", rowHeader: true, get: (m) => m.team, desc: false, cell: (m) => esc(m.team) + (m.won ? ' <span class="gold" style="font-weight:800;margin-left:6px">Ring</span>' : "") },
        { key: "f", label: "Finish", num: true, get: (m) => finish(m), desc: false, cell: (m) => `${finish(m)} <span class="dim">of ${m.t.teams.length}</span>` },
        { key: "w", label: "Team record", num: true, get: (m) => { const x = m.t.teams.find((y) => y.name === m.team); return x.w * 1000 - x.l; }, cell: (m) => { const x = m.t.teams.find((y) => y.name === m.team); return `<span class="d rec">${x.w}–${x.l}</span>`; } },
      ], managed, { sortKey: "i", dir: "asc" });
    },
  };
}

function notFound(msg) {
  return { title: "Not found", html: `<div class="wrap page-head"><h1 class="d">Not found</h1><p class="lede">${esc(msg || "That page doesn't exist.")} <a href="#/">Go to the latest results</a>.</p></div>` };
}

// ---------- router ----------
function route() {
  const raw = location.hash.replace(/^#\/?/, "").split("#")[0];
  const [kind, arg, arg2] = raw.split("/").map((s) => decodeURIComponent(s));
  const page =
    !kind ? pages.home()
    : kind === "all-time" ? pages.alltime()
    : kind === "series" ? pages.series(arg)
    : kind === "tours" ? pages.tours()
    : kind === "tour" ? pages.tour(arg)
    : kind === "tiers" ? pages.tiers()
    : kind === "tier" ? pages.tier(arg)
    : kind === "player" ? pages.player(arg || "")
    : kind === "compare" ? pages.compare(arg, arg2)
    : kind === "champions" ? pages.champions()
    : kind === "about" ? pages.about()
    : kind === "checks" ? pages.checks()
    : notFound();
  document.body.classList.toggle("on-color", !!page.color);
  main.innerHTML = page.html;
  page.mount?.(main);
  document.title = `${page.title} · ${D.settings.title}`;
  const navKey = page.nav || (!kind ? "#/" : kind === "tour" ? seriesHref(tourOf(arg)?.series || "") : kind === "player" ? "#/all-time" : kind === "tours" ? "#/champions" : `#/${kind}`);
  document.querySelectorAll("#nav a").forEach((a) => (a.getAttribute("href") === navKey ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  if (!location.hash.endsWith("#standings")) window.scrollTo(0, 0);
  if (route.started) main.focus({ preventScroll: true });
  route.started = true;
}

fetch("data.json")
  .then((r) => r.json())
  .then((data) => {
    D = data;
    NAMES = nameIndex();
    document.getElementById("nav").innerHTML = [
      ["#/", "Latest"],
      ["#/all-time", "All-time"],
      ...D.series.map((s) => [seriesHref(s.id), s.id]),
      ["#/tiers", "Tiers"],
      ["#/champions", "Champions"],
      ["#/compare", "Compare"],
      ["#/about", "About"],
    ].map(([h, l]) => `<a href="${h}">${esc(l)}</a>`).join("");
    initSearch();
    const updated = new Date(D.generated).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
    document.getElementById("foot").textContent = `${D.settings.title}. Last updated ${updated}. Started by Ticken; data from Smogon monotype team tours.`;
    window.addEventListener("hashchange", route);
    route();
  })
  .catch((err) => {
    console.error(err);
    main.innerHTML = `<div class="wrap page-head"><h1 class="d">Records didn't load</h1><p class="lede">data.json is missing or broken. If you're running this locally, build first with <code>node scripts/build.mjs</code> and open the dist folder through a local server.</p></div>`;
  });
