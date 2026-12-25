"use strict";
// Home, hall of champions, race, player cards and trivia. Shared helpers live in app.js.

// ---------- score ----------
// same formula as scripts/build.mjs, so the race page can score records that haven't happened yet
const SCORE_Z = 1.96, SCORE_Z2 = SCORE_Z * SCORE_Z;
function scoreOf(w, l) {
  const n = w + l;
  if (!n) return 0;
  const spread = D.settings.scoring === "wilson" ? Math.sqrt((w * l) / n + SCORE_Z2 / 4) : Math.sqrt(1 + SCORE_Z2 / 4);
  return (10000 * ((w + SCORE_Z2 / 2) / n - (SCORE_Z * spread) / n)) / (1 + SCORE_Z2 / n);
}
// straight wins until this record passes a score; null if it's out of sight
function winsToPass(x, target) {
  for (let k = 0; k <= 300; k++) if (scoreOf(x.w + k, x.l) > target) return k;
  return null;
}
const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
const raceHref = (scope, p) => `#/race/${encodeURIComponent(scope)}${p ? `/${encodeURIComponent(p)}` : ""}`;
const raceList = (scope) => D.stats[scope === "All-time" ? "overall" : `tier:${scope}`] || [];
const winnerRoster = (t) => sortRows(t.rows.map(rowObj).filter((r) => r.team === t.winner));
// people and tiers seen in the last few tournaments, so highlights are about races still being run
const activePlayers = () => new Set(D.tournaments.slice(-6).flatMap((t) => t.rows.map((r) => r[0])));
const activeTiers = () => { const ids = new Set(D.tournaments.slice(-4).map((t) => t.id)); return D.tiers.filter((x) => D.tierResults.some((r) => r[2] === x && ids.has(r[0]))); };

// the active player who needs the fewest straight wins to take 1st
function closestRace(scope, active) {
  const st = raceList(scope);
  if (st.length < 20) return null;
  const top = scoreOf(st[0].w, st[0].l);
  return st.slice(1, 25).filter((x) => active.has(x.p)).map((x) => ({ scope, x, lead: st[0], k: Math.max(1, winsToPass(x, top) ?? 999) }))
    .sort((a, b) => a.k - b.k || a.x.k - b.x.k)[0] || null;
}

// ---------- trivia ----------
// Questions are written from the records, so every new tournament adds its own.
const shuffle = (a) => a.map((v) => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
const pickOne = (a) => a[Math.floor(Math.random() * a.length)];
const endStop = (x) => (x.endsWith(".") ? x : `${x}.`); // some names already end in a full stop
const triviaKinds = {
  record() {
    const t = pickOne(D.tournaments.filter((x) => x.winner));
    const r = winnerRoster(t).filter((x) => x.w + x.l), top = r[0];
    const rest = r.slice(1).filter((x) => x.w !== top.w || x.l !== top.l);
    if (rest.length < 2 || rest.length !== r.length - 1) return null; // skip ties
    return { key: `record:${t.id}`, text: `Who went ${top.w}–${top.l} for ${t.winner} in ${tourName(t)}?`, a: top.p, opts: [top.p, ...shuffle(rest).slice(0, 2).map((x) => x.p)] };
  },
  team() {
    const t = pickOne(D.tournaments.filter((x) => x.winner));
    return { key: `team:${t.id}`, text: `Which team won ${tourName(t)}?`, a: t.winner, opts: [t.winner, ...shuffle(t.teams.filter((x) => x.name !== t.winner)).slice(0, 2).map((x) => x.name)] };
  },
  manager() {
    const t = pickOne(D.tournaments.filter((x) => x.winner));
    const ms = (t.managers || {})[t.winner] || [];
    const others = [...new Set(Object.values(t.managers || {}).flat())].filter((m) => !ms.includes(m));
    if (!ms.length || others.length < 2) return null;
    const a = pickOne(ms), co = ms.filter((m) => m !== a);
    return { key: `manager:${t.id}`, text: `Who managed ${t.winner} to the ${tourName(t)} title?`, a, opts: [a, ...shuffle(others).slice(0, 2)], more: co.length ? endStop(`Co-managed with ${co.join(" and ")}`) : "" };
  },
  games() {
    const t = pickOne(D.tournaments);
    const by = new Map();
    for (const x of t.rows.map(rowObj)) { const o = by.get(x.p) || { p: x.p, w: 0, l: 0 }; o.w += x.w; o.l += x.l; by.set(x.p, o); }
    const st = [...by.values()].sort((a, b) => b.w - a.w), top = st[0];
    if (st.length < 3 || st[1].w === top.w) return null; // skip ties
    return { key: `games:${t.id}`, text: `Who won the most games in ${tourName(t)}?`, a: top.p, opts: [top.p, ...shuffle(st.slice(1, 8)).slice(0, 2).map((x) => x.p)], more: `${top.p} went ${top.w}–${top.l}.` };
  },
  wins() { return mostOf("wins", D.stats.overall.filter((x) => x.w >= 25).map((x) => [x.p, x.w]), "Which of these players has the most career wins?", (p, n) => `${p} has ${n}.`); },
  rings() { return mostOf("rings", D.rings.overall.filter((x) => x[1] >= 1), "Which of these players has the most rings?", (p, n) => `${p} has ${n}.`); },
  tier() {
    const tier = pickOne(D.tiers.filter((x) => raceList(x).length >= 20));
    if (!tier) return null;
    const st = raceList(tier);
    return { key: `tier:${tier}`, text: `Who is ranked 1st in ${tier}?`, a: st[0].p, opts: [st[0].p, ...shuffle(st.slice(1, 8)).slice(0, 2).map((x) => x.p)], more: `${st[0].w}–${st[0].l}.` };
  },
};
function mostOf(kind, list, text, more) {
  const three = shuffle(list).slice(0, 3).sort((a, b) => b[1] - a[1]);
  if (three.length < 3 || three[0][1] === three[1][1]) return null;
  return { key: `${kind}:${three.map((x) => x[0]).join("|")}`, text, a: three[0][0], opts: three.map((x) => x[0]), more: more(...three[0]) };
}
// one score for the whole site, kept in this browser
let triviaMem = null;
function triviaState() {
  if (triviaMem) return triviaMem;
  let s = null;
  try { s = JSON.parse(localStorage.getItem("trivia")); } catch (e) {}
  const n = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
  triviaMem = { right: n(s && s.right), done: n(s && s.done), seen: Array.isArray(s && s.seen) ? s.seen.slice(-30) : [] };
  return triviaMem;
}
function triviaSave() { try { localStorage.setItem("trivia", JSON.stringify(triviaMem)); } catch (e) { /* storage blocked: the score lasts until reload */ } }
function triviaDraw() {
  const { seen } = triviaState();
  let last = null;
  for (let i = 0; i < 60; i++) {
    const q = triviaKinds[pickOne(["record", "record", "team", "team", "manager", "manager", "games", "games", "wins", "rings", "tier"])]();
    if (!q || new Set(q.opts).size < 3) continue;
    last = q;
    if (!seen.includes(q.key)) break;
  }
  return last && { ...last, opts: shuffle(last.opts) };
}
function mountTrivia(el) {
  if (!el) return;
  let q = triviaDraw(), picked = null;
  if (!q) { el.remove(); return; }
  const draw = (focusNext) => {
    const s = triviaState();
    const verdict = picked === null ? "" : `${picked === q.a ? "Correct." : endStop(`It was ${q.a}`)}${q.more ? ` ${q.more}` : ""}`;
    el.innerHTML = `<div class="tv-q"><p class="tv-h"><b>Trivia</b><span>${s.done ? `${s.right} of ${s.done} right` : ""}</span></p><p class="tv-t">${esc(q.text)}</p><p class="tv-v" role="status">${esc(verdict)}</p></div>
      <div class="tv-a">${q.opts.map((o, i) => `<button type="button" data-i="${i}" class="${picked === null ? "" : o === q.a ? "right" : o === picked ? "wrong" : ""}"${picked === null ? "" : ' aria-disabled="true"'}>${esc(o)}</button>`).join("")}<button type="button" class="tv-n" data-next>Next</button></div>`;
    el.querySelectorAll("[data-i]").forEach((b) => b.addEventListener("click", () => {
      if (picked !== null) return;
      picked = q.opts[Number(b.dataset.i)];
      s.done++; if (picked === q.a) s.right++;
      s.seen = [...s.seen, q.key].slice(-30);
      triviaSave();
      draw(true);
    }));
    const next = el.querySelector("[data-next]");
    next.addEventListener("click", () => { q = triviaDraw(); picked = null; draw(); el.querySelector("[data-i]").focus({ preventScroll: true }); });
    if (focusNext) next.focus({ preventScroll: true });
  };
  draw();
}

// ---------- home ----------
function homePage() {
  // the newest champion of each series, newest first
  const tabs = D.series.map((s) => [...D.tournaments].reverse().find((t) => t.series === s.id && t.winner)).filter(Boolean)
    .sort((a, b) => D.tournaments.indexOf(b) - D.tournaments.indexOf(a));
  if (!tabs.length) return pages.alltime();
  const teamOf = (t) => t.teams.find((x) => x.name === t.winner);
  const hero = (t) => {
    const team = teamOf(t), ms = mgrsOf(t, t.winner), s = seriesOf(t.series);
    const longest = Math.max(...t.winner.split(/\s+/).map((x) => x.length), 6);
    return `<div class="md-team"><div class="md-fit"><p class="md-kick">${esc(s.name)} ${esc(t.edition)} champions</p>
        <h1 class="d" style="--len:${longest}">${esc(t.winner)}</h1></div>
        <div class="md-score"><div><b class="d">${team.w}</b>Wins</div><div class="lost"><b class="d">${team.l}</b>Losses</div>
        ${ms.length ? `<p><strong>${ms.length === 1 ? "Manager" : "Managers"}</strong><br>${ms.map(pLink).join(", ")}</p>` : ""}</div></div>
      <div class="md-top"><h2 class="d">Top records from ${esc(t.winner)}</h2>
        ${winnerRoster(t).slice(0, 5).map((r) => `<a class="md-row" href="${playerHref(r.p)}"><span>${esc(r.p)}</span><b class="d">${r.w}–${r.l}</b></a>`).join("")}
        <a class="md-go" href="${tourHref(t.id)}"><span>Explore all ${esc(tourName(t))} records</span><span aria-hidden="true">→</span></a></div>`;
  };
  // records in reach
  const active = activePlayers(), cards = [];
  const race = activeTiers().map((x) => closestRace(x, active)).filter(Boolean).sort((a, b) => a.k - b.k || b.x.w + b.x.l - a.x.w - a.x.l)[0];
  if (race) cards.push({ n: race.k, unit: race.k === 1 ? "win to go" : "straight wins to go", who: `${race.x.p} to 1st in ${race.scope}`, why: `${race.x.w}–${race.x.l}, chasing ${race.lead.p}`, href: raceHref(race.scope, race.x.p) });
  const mile = D.stats.overall.filter((x) => active.has(x.p)).map((x) => ({ x, goal: Math.floor(x.w / 50) * 50 + 50 })).map((m) => ({ ...m, gap: m.goal - m.x.w }))
    .filter((m) => m.gap <= 15).sort((a, b) => b.goal - a.goal || a.gap - b.gap)[0];
  if (mile) {
    const most = D.stats.overall.every((x) => x.p === mile.x.p || x.w < mile.x.w);
    cards.push({ n: mile.gap, unit: mile.gap === 1 ? "win to go" : "wins to go", who: `${mile.x.p} to ${mile.goal} career wins`, why: `${mile.x.w}–${mile.x.l}${most ? ", the most wins by anyone" : ""}`, href: playerHref(mile.x.p) });
  }
  const R = D.rings.overall;
  if (R.length > 1) {
    const top = R.filter((x) => x[1] === R[0][1]), next = R.filter((x) => x[1] === (R.find((y) => y[1] < R[0][1]) || [])[1]);
    const words = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
    if (top.length === 1 && next.length) { const gap = top[0][1] - next[0][1]; cards.push({ n: gap, unit: gap === 1 ? "ring behind" : "rings behind", who: next.length === 1 ? `${next[0][0]} chasing ${top[0][0]}` : `${words[next.length] || next.length} players chasing ${top[0][0]}`, go: "Hall of champions →", href: "#/champions#rings" }); }
    else cards.push({ n: top[0][1], unit: "rings", who: `${words[top.length] || top.length} players tied for the most`, go: "Hall of champions →", href: "#/champions#rings" });
  }
  // unbeaten records of six wins or more
  const perfect = new Map();
  for (const t of [...D.tournaments].reverse()) for (const r of t.rows.map(rowObj)) if (r.w >= 6 && r.l === 0) perfect.set(r.w, [...(perfect.get(r.w) || []), { r, t }]);
  return {
    title: "Latest",
    html: `<div class="md-tabs" role="group" aria-label="Latest champions">${tabs.map((t, i) => `<button type="button" data-i="${i}" aria-pressed="${!i}" style="--c:${colorOf(t.series)}"><span>${esc(tourName(t))}<br>${esc(t.winner)}</span><b class="d">${teamOf(t).w}–${teamOf(t).l}</b></button>`).join("")}</div>
      <section class="md-hero" style="background:${colorOf(tabs[0].series)}">${hero(tabs[0])}</section>
      <section class="trivia strip" aria-label="Trivia" data-trivia></section>
      <div class="wrap">
        ${cards.length ? `<section class="sec" style="margin-top:48px"><h2 class="d big-h">Records in reach</h2><div class="reach">${cards.map((c) => `<a href="${c.href}"><span class="rn"><b class="d">${c.n}</b>${c.unit}</span><span class="who">${esc(c.who)}</span>${c.go ? `<span class="go">${c.go}</span>` : `<span class="why">${esc(c.why)}</span>`}</a>`).join("")}</div></section>` : ""}
        ${perfect.size ? `<section class="sec" style="margin-top:48px"><h2 class="d big-h">Perfect runs</h2>${[...perfect].sort((a, b) => b[0] - a[0]).map(([w, xs]) => `<div class="perf"><b class="d">${w}–0</b><div>${xs.map(({ r, t }) => `<span>${pLink(r.p)} <a class="dim" href="${tourHref(t.id)}">${esc(tourName(t))}</a></span>`).join("")}</div></div>`).join("")}</section>` : ""}
      </div>`,
    mount(root) {
      const box = root.querySelector(".md-hero"), btns = [...root.querySelectorAll(".md-tabs button")];
      btns.forEach((b) => b.addEventListener("click", () => {
        const t = tabs[Number(b.dataset.i)];
        btns.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        box.style.background = colorOf(t.series);
        box.innerHTML = hero(t);
      }));
      mountTrivia(root.querySelector("[data-trivia]"));
    },
  };
}

// ---------- hall of champions ----------
const CUP = '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M7 3h10v6a5 5 0 0 1-10 0zM7 5H3v2a4 4 0 0 0 4 4M17 5h4v2a4 4 0 0 1-4 4M12 14v4M8 21h8M9 18h6v3H9z"></path></svg>';
const RING = '<svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="19" r="10" fill="none" stroke="var(--gd)" stroke-width="4"></circle><path d="M16 1l5 5-5 6-5-6z" fill="var(--tx)"></path></svg>';
function hallParts() {
  const list = [...D.tournaments].reverse().filter((t) => t.winner);
  const groups = [...new Set(D.rings.overall.map((x) => x[1]))].map((n) => [n, D.rings.overall.filter((x) => x[1] === n)]);
  const detail = (t) => {
    const team = t.teams.find((x) => x.name === t.winner), ms = mgrsOf(t, t.winner);
    return `<div class="hd-name" style="background:${colorOf(t.series)}"><p>${esc(tourName(t))}</p><h2 class="d">${esc(t.winner)}</h2><p class="hd-rec">${team.w}–${team.l}</p></div>
      <div class="hd-info"><div><h3>Top records</h3>${winnerRoster(t).slice(0, 3).map((r) => `<div class="hd-p">${pLink(r.p)} ${r.w}–${r.l}</div>`).join("")}</div>
      <div>${ms.length ? `<h3>Managed by</h3><p class="hd-m">${ms.map(pLink).join(", ")}</p>` : ""}<a class="chip solid" href="${tourHref(t.id)}">Go to ${esc(tourName(t))} →</a></div></div>`;
  };
  return {
    html: `<div class="hall-top"><h1 class="d">Hall of champions</h1>
        <div class="chips" role="group" aria-label="Series" data-hf><button type="button" class="chip" data-s="" aria-pressed="true">All</button>${D.series.map((s) => `<button type="button" class="chip series" data-s="${esc(s.id)}" style="background:${s.color}" aria-pressed="false">${esc(s.id)}</button>`).join("")}</div></div>
      <div class="rail" aria-hidden="true"></div><div class="banners" data-banners></div>
      <section class="hall-d" aria-live="polite" data-hd></section>
      ${groups.length ? `<section class="sec" id="rings"><h2 class="d big-h">Most rings</h2><div class="rings" data-rings></div><button type="button" class="chip" data-more-rings style="margin-top:24px"></button></section>` : ""}`,
    mount(root) {
      let series = "", cur = list[0];
      const wall = root.querySelector("[data-banners]"), panel = root.querySelector("[data-hd]");
      const draw = () => {
        wall.innerHTML = list.filter((t) => !series || t.series === series).map((t) => `<button type="button" data-t="${esc(t.id)}" aria-pressed="${t === cur}" style="--c:${colorOf(t.series)}"><span class="d">${esc(tourName(t))}</span>${CUP}<span class="tm">${esc(t.winner)}</span></button>`).join("");
        panel.innerHTML = detail(cur);
      };
      wall.addEventListener("click", (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        cur = tourOf(b.dataset.t);
        wall.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        panel.innerHTML = detail(cur);
        panel.scrollIntoView({ block: "nearest" });
      });
      root.querySelectorAll("[data-hf] button").forEach((b) => b.addEventListener("click", () => {
        series = b.dataset.s;
        root.querySelectorAll("[data-hf] button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        cur = list.find((t) => !series || t.series === series) || cur;
        draw();
      }));
      draw();
      const box = root.querySelector("[data-rings]"), more = root.querySelector("[data-more-rings]");
      if (!box) return;
      // start with whole groups, so nobody tied is left out
      let shown = 1, count = groups[0][1].length;
      while (shown < groups.length && count + groups[shown][1].length <= 12) count += groups[shown++][1].length;
      const drawRings = () => {
        box.innerHTML = groups.slice(0, shown).flatMap(([n, ps]) => ps.map(([p]) => `<a href="${playerHref(p)}"><span aria-hidden="true">${RING.repeat(n)}</span>${esc(p)} (${n})</a>`)).join("");
        const g = groups[shown];
        more.hidden = !g;
        if (g) more.textContent = `Show ${g[1].length} with ${g[0]} ${g[0] === 1 ? "ring" : "rings"}`;
      };
      more.addEventListener("click", () => { shown++; drawRings(); });
      drawRings();
    },
  };
}

// ---------- race for 1st ----------
// a player box that lists matches as you type, by current name or alt. st is the table being raced
function mountPicker(q, box, st, scope, current, choose) {
  const norm = (x) => x.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() || x.toLowerCase().trim();
  const rank = (k, v) => (k === v ? 0 : k.startsWith(v) ? 1 : (" " + k).includes(" " + v) ? 2 : k.includes(v) ? 3 : 9);
  const here = new Map(st.map((x, i) => [x.p, { x, i }]));
  const people = D.stats.overall.map((x) => ({ p: x.p, g: x.w + x.l, keys: [x.p, ...(D.alts[x.p] || [])].map((n) => [n, norm(n)]) }));
  let shown = [], active = -1;
  const close = () => { box.hidden = true; q.setAttribute("aria-expanded", "false"); q.removeAttribute("aria-activedescendant"); shown = []; active = -1; };
  const setActive = (i) => {
    active = i;
    box.querySelectorAll('[role="option"]').forEach((el, k) => el.setAttribute("aria-selected", String(k === i)));
    const el = document.getElementById(`racer-${i}`);
    if (el) { q.setAttribute("aria-activedescendant", el.id); el.scrollIntoView({ block: "nearest" }); } else q.removeAttribute("aria-activedescendant");
  };
  const render = (all) => {
    const v = all === true ? "" : norm(q.value);
    if (!v) shown = st.slice(0, 8).map((x) => ({ p: x.p }));
    else {
      shown = people.map((m) => {
        const [r, name] = m.keys.map(([n, k]) => [rank(k, v), n]).sort((a, b) => a[0] - b[0])[0];
        return { p: m.p, r, g: m.g, alt: name === m.p ? null : name, out: !here.has(m.p) };
      }).filter((m) => m.r < 9).sort((a, b) => a.r - b.r || a.out - b.out || b.g - a.g || byName(a.p, b.p)).slice(0, 8);
    }
    box.innerHTML = shown.map((m, i) => {
      const h = here.get(m.p), meta = h ? `${ordinal(h.i + 1)} · ${h.x.w}–${h.x.l}` : `no ${scope} record yet`;
      return `<div id="racer-${i}" role="option" aria-selected="false"><b>${esc(m.p)}</b><span>${esc(m.alt ? `played as ${m.alt} · ${meta}` : meta)}</span></div>`;
    }).join("") || `<p class="sg-none">${esc(`No player matches “${q.value.trim()}”.`)}</p>`;
    box.hidden = false;
    box.scrollTop = 0;
    q.setAttribute("aria-expanded", "true");
    setActive(v && shown.length ? 0 : -1);
  };
  const take = (i) => {
    const m = shown[i];
    if (!m) return;
    close();
    choose(m.p);
    q.blur();
  };
  q.addEventListener("focus", () => { q.select(); render(true); });
  q.addEventListener("click", () => { if (box.hidden) render(true); });
  q.addEventListener("input", render);
  q.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (box.hidden) return render(true);
      if (shown.length) setActive(e.key === "ArrowDown" ? (active + 1) % shown.length : (Math.max(active, 0) + shown.length - 1) % shown.length);
    } else if (e.key === "Enter") { e.preventDefault(); take(active); }
    else if (e.key === "Escape" && !box.hidden) { e.preventDefault(); close(); q.value = current(); q.select(); }
  });
  q.addEventListener("blur", () => { close(); q.value = current(); });
  box.addEventListener("mousedown", (e) => e.preventDefault()); // keep focus in the box while clicking
  box.addEventListener("click", (e) => { const o = e.target.closest('[role="option"]'); if (o) take(Number(o.id.slice(6))); });
  box.addEventListener("mousemove", (e) => { const o = e.target.closest('[role="option"]'); if (o) setActive(Number(o.id.slice(6))); });
}
function racePage(scopeArg, who) {
  const scopes = ["All-time", ...D.tiers.filter((x) => raceList(x).length > 1)];
  const scope = scopes.find((x) => x.toLowerCase() === String(scopeArg || "").toLowerCase()) || (scopeArg ? null : activeTiers().find((x) => scopes.includes(x)) || "All-time");
  if (!scope) return notFound();
  const st = raceList(scope).map((x) => ({ p: x.p, w: x.w, l: x.l, s: scoreOf(x.w, x.l) }));
  const active = activePlayers();
  const asked = who ? NAMES.get(who.toLowerCase()) || who : null;
  const near = closestRace(scope, active);
  // anyone in the records can race for any table; with no games there they start from 0–0
  const entry = (p) => st.find((x) => x.p === p) || (D.stats.overall.some((x) => x.p === p) ? { p, w: 0, l: 0, s: 0 } : null);
  let me = (asked && entry(asked)) || st.find((x) => near && x.p === near.x.p) || st[1];
  const missing = asked && me.p !== asked ? asked : null;
  const close = ["All-time", ...activeTiers()].map((x) => closestRace(x, active)).filter(Boolean).sort((a, b) => a.k - b.k).slice(0, 4);
  return {
    title: `Race for 1st: ${scope}`,
    nav: "#/race",
    html: `<div class="wrap page-head">
      <h1 class="d race-h">Race for 1st ${scope === "All-time" ? "all-time" : `in ${esc(scope)}`}</h1>
      <div class="chips" style="margin-top:24px" aria-label="Table">${scopes.map((x) => `<a class="chip" data-scope="${esc(x)}" href="${raceHref(x, asked && !missing ? asked : null)}"${x === scope ? ' aria-current="page"' : ""}>${esc(x)}</a>`).join("")}</div>
      ${missing ? `<p class="sub" style="margin-top:18px">No player called “${esc(missing)}” in the records.</p>` : ""}
      <div class="race">
        <section class="lanes" aria-label="Standings" data-lanes></section>
        <section class="race-me">
          <div class="race-pick"><label for="racer">Player</label><input id="racer" data-who type="text" placeholder="Name or alt" autocomplete="off" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="racers"><div id="racers" role="listbox" aria-label="Players" hidden></div></div>
          <p data-now></p>
          <label for="rw"><span>Next wins</span><b data-vw>0</b></label><input id="rw" type="range" min="0" max="25" step="1" value="0">
          <label for="rl"><span>Next losses</span><b data-vl>0</b></label><input id="rl" type="range" min="0" max="25" step="1" value="0">
          <div class="race-out" aria-live="polite"><b class="d" data-place></b><span data-at></span></div>
          <p class="race-need" data-need></p>
        </section>
      </div>
      ${close.length ? `<section class="sec"><h2 class="d big-h">Closest races</h2><div class="closest">${close.map((r) => `<a href="${raceHref(r.scope, r.x.p)}"><b>${esc(r.scope)}: ${esc(r.x.p)}</b><span>${r.k === 1 ? "1 win from 1st" : `${r.k} straight wins from 1st`}</span></a>`).join("")}</div></section>` : ""}
    </div>`,
    mount(root) {
      const $ = (s) => root.querySelector(s);
      const rw = $("#rw"), rl = $("#rl"), pick = $("[data-who]"), lanes = $("[data-lanes]");
      const top = st[0].s;
      const draw = () => {
        const w = Number(rw.value), l = Number(rl.value), mine = { p: me.p, w: me.w + w, l: me.l + l };
        mine.s = scoreOf(mine.w, mine.l);
        const order = [...st.filter((x) => x !== me), mine].sort((a, b) => b.s - a.s || byName(a.p, b.p));
        const place = order.indexOf(mine) + 1, max = Math.max(order[0].s, 1);
        const none = !(mine.w + mine.l); // nothing played yet, so no place either
        const lane = (x, i) => `<button type="button" data-p="${esc(x.p)}" aria-pressed="${x === mine}"><b class="d">${none && x === mine ? "–" : i + 1}</b><span class="ln"><span><strong>${esc(x.p)}</strong><span>${x.w}–${x.l}</span></span><i><i style="width:${Math.max(1, Math.min(100, (100 * x.s) / max))}%"></i></i></span><b>${none && x === mine ? "–" : fmtInt(x.s)}</b></button>`;
        lanes.innerHTML = order.filter((x) => !none || x !== mine).slice(0, 7).map(lane).join("") + (place > 7 || none ? `<p class="gap" aria-hidden="true">⋯</p>${lane(mine, place - 1)}` : "");
        $("[data-vw]").textContent = w; $("[data-vl]").textContent = l;
        $("[data-now]").textContent = st.includes(me) ? `Now ${ordinal(st.indexOf(me) + 1)} of ${st.length}, ${me.w}–${me.l}` : `No ${scope} games yet`;
        $("[data-place]").textContent = none ? "0–0" : ordinal(place);
        $("[data-at]").textContent = none ? "Not ranked yet. Move the sliders to see where they'd land." : `at ${mine.w}–${mine.l}, score ${fmtInt(mine.s)}`;
        const k = me === st[0] ? 0 : winsToPass(me, top);
        $("[data-need]").textContent = me === st[0] ? "Holding 1st" : k == null ? "1st is out of reach on wins alone" : k <= 1 ? "1 win takes 1st" : `${k} straight wins take 1st`;
      };
      const choose = (p) => {
        const x = entry(p);
        if (!x) return;
        me = x; rw.value = 0; rl.value = 0; pick.value = x.p;
        try { history.replaceState(null, "", raceHref(scope, x.p)); } catch (e) { /* the address just won't update */ }
        for (const a of root.querySelectorAll("[data-scope]")) a.href = raceHref(a.dataset.scope, x.p); // stay with this player across tiers
        draw();
      };
      pick.value = me.p;
      mountPicker(pick, $("#racers"), st, scope, () => me.p, choose);
      rw.addEventListener("input", draw); rl.addEventListener("input", draw);
      lanes.addEventListener("click", (e) => { const b = e.target.closest("[data-p]"); if (b && b.dataset.p !== me.p) { choose(b.dataset.p); lanes.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true }); } });
      draw();
    },
  };
}

// ---------- player cards ----------
function cardInfo(p) {
  const o = D.stats.overall.find((x) => x.p === p);
  const hist = [];
  for (const t of D.tournaments) for (const r of t.rows) if (r[0] === p) hist.push({ t, ...rowObj(r), won: t.rings.includes(p) });
  const best = [...hist].sort((a, b) => b.w - a.w || a.l - b.l)[0];
  const titles = D.tournaments.filter((t) => t.rings.includes(p)), rings = titles.length; // with or without games played
  const badges = [];
  if (o.k <= 10) badges.push(`${ordinal(o.k)} all-time`);
  for (const s of D.series) { const st = D.stats[`series:${s.id}`] || []; if (st[0] && st[0].p === p) badges.push(`1st in ${s.id}`); }
  for (const t of D.tiers) { const st = raceList(t); if (st.length >= 20 && st[0].p === p) badges.push(`1st in ${t}`); }
  if (D.stats.overall.every((x) => x.w <= o.w)) badges.push("Most career wins");
  if (hist.length === D.tournaments.length) badges.push("Every tour played");
  if (best && best.l === 0 && best.w >= 5) badges.push(`Perfect ${best.w}–0`);
  if (rings >= 3) badges.push(`${rings} rings`);
  return { p, o, hist, best, titles, rings, badges, color: best ? colorOf(best.t.series) : "#5b6472" };
}
// win and loss bars with their numbers; twelve tours to a row keeps them readable
const TROPHY_PATH = "M6 2h12v2h4v4a5 5 0 0 1-4.600 5A6 6 0 0 1 13 16.900V19h4v3H7v-3h4v-2.100A6 6 0 0 1 6.600 13 5 5 0 0 1 2 8V4h4zM6 6H4v2a3 3 0 0 0 2 2.800zm12 0v4.800A3 3 0 0 0 20 8V6z";
const RING_YELLOW = "#ffd23f"; // tournaments won, on any card colour
function cardChart(hist, width) {
  const n = hist.length, lines = Math.max(1, Math.ceil(n / 12)), per = Math.max(Math.ceil(n / lines), 6);
  const maxW = Math.max(7, ...hist.map((h) => h.w)), maxL = Math.max(5, ...hist.map((h) => h.l));
  const upH = lines > 1 ? 52 : 84, dnH = lines > 1 ? 24 : 34, base = 20 + upH, rowH = base + 3 + dnH + 22;
  const step = (width - 22) / per, bw = Math.min(step - 5, 42);
  return {
    height: rowH * lines,
    side: Array.from({ length: lines }, (_, r) => [["W", r * rowH + base - 3], ["L", r * rowH + base + 17]]).flat(),
    bars: hist.map((h, i) => {
      const y = Math.floor(i / per) * rowH, x = 22 + (i % per) * step, up = (h.w / maxW) * upH, dn = (h.l / maxL) * dnH;
      return { h, x, bw, cx: x + bw / 2, wy: y + base - up, up, wt: y + base - up - 5, ly: y + base + 3, dn, lt: y + base + 3 + dn + 15 };
    }),
  };
}
const CARD_NAME = '"Big Shoulders Display", sans-serif';
// two versions of the card: the name on its own, or with the all-time rank in the corner. Kept in this browser
let cardRankMem = null;
function cardRank(set) {
  if (set !== undefined) { cardRankMem = set; try { localStorage.setItem("card", set ? "rank" : "name"); } catch (e) { /* storage blocked: lasts until reload */ } }
  if (cardRankMem === null) { try { cardRankMem = localStorage.getItem("card") === "rank"; } catch (e) { cardRankMem = false; } }
  return cardRankMem;
}
const cardCorner = (c) => [...(cardRank() ? [`#${c.o.k} all-time`] : []), `${c.o.t} ${c.o.t === 1 ? "tour" : "tours"}`, `${c.rings} ${c.rings === 1 ? "ring" : "rings"}`];
// the biggest size a name fits at: one line, or two for long names with a space
function fitName(name, width) {
  const x = document.createElement("canvas").getContext("2d");
  x.font = `900 100px ${CARD_NAME}`;
  const s = name.toUpperCase(), size = (max, ...lines) => Math.min(max, (width / Math.max(...lines.map((l) => x.measureText(l).width))) * 98);
  let best = { size: size(72, s), lines: [name] };
  if (best.size < 40) {
    const words = name.split(" ");
    for (let i = 1; i < words.length; i++) {
      const lines = [words.slice(0, i).join(" "), words.slice(i).join(" ")], z = size(46, ...lines.map((l) => l.toUpperCase()));
      if (z > best.size + 4) best = { size: z, lines };
    }
  }
  return best;
}
function cardHtml(c) {
  const ch = cardChart(c.hist, 340), r = (v) => Math.round(v * 10) / 10, corner = cardCorner(c);
  return `<section class="pcard" aria-label="Player card" style="background:${c.color}"><div>
    <div class="pc-top"><h1 class="d">${esc(c.p)}</h1><p>${corner.map((s, i) => `<span${c.rings && i === corner.length - 1 ? ' class="won"' : ""}>${s}</span>`).join("")}</p></div>
    ${c.rings ? `<ul class="pc-won" aria-label="Tournaments won">${c.titles.map((t) => `<li><a href="${tourHref(t.id)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${TROPHY_PATH}"/></svg>${esc(tourName(t))}</a></li>`).join("")}</ul>` : ""}
    <svg viewBox="0 0 340 ${ch.height}" role="img" aria-label="Wins and losses by tournament: ${esc(c.hist.map((h) => `${tourName(h.t)} ${h.w}–${h.l}${h.won ? " (won)" : ""}`).join(", "))}">
      ${ch.side.map(([s, y]) => `<text x="0" y="${y}" font-size="15">${s}</text>`).join("")}
      ${ch.bars.map((b) => `<a href="${tourHref(b.h.t.id)}" tabindex="-1"><title>${esc(tourName(b.h.t))}, ${esc(b.h.team)}: ${b.h.w}–${b.h.l}${b.h.won ? ", champions" : ""}</title><rect x="${r(b.x)}" y="${r(b.wy)}" width="${r(b.bw)}" height="${r(b.up)}" fill="${b.h.won ? RING_YELLOW : "#fff"}"/><rect x="${r(b.x)}" y="${r(b.ly)}" width="${r(b.bw)}" height="${r(b.dn)}" fill="#0b0d10"/><text x="${r(b.cx)}" y="${r(b.wt)}" text-anchor="middle"${b.h.won ? ' class="won"' : ""}>${b.h.w}</text><text x="${r(b.cx)}" y="${r(b.lt)}" text-anchor="middle">${b.h.l}</text></a>`).join("")}
    </svg>
    <div class="pc-stats"><div><b>${c.o.w}–${c.o.l}</b>Career record</div><div><b>${fmtPct(c.o.w, c.o.l)}</b>Win rate</div>
      ${c.best ? `<a class="pc-best" href="${tourHref(c.best.t.id)}"><span>Best tour<strong>${esc(tourName(c.best.t))}</strong></span><b>${c.best.w}–${c.best.l}</b></a>` : ""}</div>
  </div></section>`;
}
// the card with its switch, redrawn in place when the switch changes
function mountCard(box, c) {
  const fit = () => {
    const top = box.querySelector(".pc-top"), h = top && top.querySelector("h1");
    if (!h) return;
    const f = fitName(c.p, top.clientWidth - top.querySelector("p").offsetWidth - 14);
    h.style.fontSize = `${f.size}px`;
    h.innerHTML = f.lines.map(esc).join(" <br>");
  };
  const draw = () => {
    box.innerHTML = `${cardHtml(c)}<div class="pc-view" role="group" aria-label="Card display">${[[false, "Name only"], [true, "With rank"]].map(([v, s]) => `<button type="button" data-rank="${v}" aria-pressed="${v === cardRank()}">${s}</button>`).join("")}</div>`;
    fit();
  };
  box.addEventListener("click", (e) => {
    const b = e.target.closest("[data-rank]");
    if (!b) return;
    cardRank(b.dataset.rank === "true"); draw();
    box.querySelector('[data-rank][aria-pressed="true"]').focus({ preventScroll: true });
  });
  draw();
  document.fonts.load(`900 64px ${CARD_NAME}`, c.p).then(fit, () => {});
  let w = box.clientWidth;
  new ResizeObserver(() => { if (box.clientWidth !== w) { w = box.clientWidth; fit(); } }).observe(box);
}
// the same card as a picture, for pasting into Discord
async function cardPicture(c) {
  const disp = CARD_NAME, body = "Barlow, sans-serif", W = 420;
  await Promise.all([document.fonts.load(`900 64px ${disp}`, `#${c.p}`), ...[500, 700, 800].map((n) => document.fonts.load(`${n} 20px ${body}`))]);
  const ch = cardChart(c.hist, 340), k = 2;
  const cv = document.createElement("canvas"), x = cv.getContext("2d");
  // place the name and trophy list first: their rows set the picture's height
  x.font = `700 17px ${body}`;
  const corner = cardCorner(c), side = Math.max(...corner.map((s) => x.measureText(s).width));
  const fit = fitName(c.p, 340 - side - 14);
  const headY = Math.max(40 + fit.lines.length * 0.93 * fit.size, 40 + corner.length * 24);
  let tx = 40, row = 0;
  const wins = c.titles.map((t) => {
    const name = tourName(t), w = 22 + x.measureText(name).width;
    if (tx > 40 && tx + w > 380) { tx = 40; row++; }
    const at = { name, x: tx, row };
    tx += w + 16;
    return at;
  });
  const top = headY + (wins.length ? 8 + (row + 1) * 27 : 0) + 8, sy = top + ch.height + 12, H = sy + 174;
  cv.width = W * k; cv.height = H * k;
  x.scale(k, k);
  const text = (s, px, py, font, color = "#fff", align = "left") => { x.font = font; x.fillStyle = color; x.textAlign = align; x.fillText(s, px, py); };
  const box = (bx, by, bw, bh, color) => { x.fillStyle = color; x.fillRect(bx, by, bw, bh); };
  box(0, 0, W, H, c.color);
  x.strokeStyle = "#fff"; x.lineWidth = 3; x.strokeRect(13.5, 13.5, W - 27, H - 27);
  fit.lines.forEach((s, i) => text(s.toUpperCase(), 40, 40 + fit.size * (0.72 + 0.93 * i), `900 ${fit.size}px ${disp}`));
  corner.forEach((s, i) => text(s, W - 40, 55 + i * 24, `700 17px ${body}`, c.rings && i === corner.length - 1 ? RING_YELLOW : "#fff", "right"));
  for (const [s, y] of ch.side) text(s, 40, top + y, `800 15px ${body}`);
  for (const b of ch.bars) {
    const up = b.h.won ? RING_YELLOW : "#fff";
    box(40 + b.x, top + b.wy, b.bw, b.up, up); box(40 + b.x, top + b.ly, b.bw, b.dn, "#0b0d10");
    text(String(b.h.w), 40 + b.cx, top + b.wt, `800 17px ${body}`, up, "center"); text(String(b.h.l), 40 + b.cx, top + b.lt, `800 17px ${body}`, "#fff", "center");
  }
  const trophy = new Path2D(TROPHY_PATH);
  for (const v of wins) {
    const y = headY + 24 + v.row * 27;
    x.save(); x.translate(v.x, y - 14.5); x.scale(0.71, 0.71); x.fillStyle = RING_YELLOW; x.fill(trophy); x.restore();
    text(v.name, v.x + 22, y, `700 17px ${body}`, RING_YELLOW);
  }
  box(40, sy, 166, 68, "#fff"); box(214, sy, 166, 68, "#fff"); box(40, sy + 76, 340, 58, "#0b0d10");
  text(`${c.o.w}–${c.o.l}`, 54, sy + 33, `800 27px ${body}`, "#0b0d10"); text("Career record", 54, sy + 55, `500 16px ${body}`, "#0b0d10");
  text(fmtPct(c.o.w, c.o.l), 228, sy + 33, `800 27px ${body}`, "#0b0d10"); text("Win rate", 228, sy + 55, `500 16px ${body}`, "#0b0d10");
  if (c.best) { text("Best tour", 54, sy + 98, `500 16px ${body}`); text(tourName(c.best.t), 54, sy + 121, `700 19px ${body}`); text(`${c.best.w}–${c.best.l}`, 366, sy + 116, `800 32px ${body}`, "#fff", "right"); }
  return new Promise((done, fail) => cv.toBlob((b) => (b ? done(b) : fail(new Error("no picture"))), "image/png"));
}
async function shareCard(c, btn) {
  const say = (s) => { btn.textContent = s; clearTimeout(btn._t); btn._t = setTimeout(() => (btn.textContent = "Copy card"), 3000); };
  const pic = cardPicture(c);
  try {
    if (!navigator.clipboard || !window.ClipboardItem) throw new Error("no clipboard");
    await navigator.clipboard.write([new ClipboardItem({ "image/png": pic })]);
    say("Card copied");
  } catch (e) {
    try {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await pic);
      a.download = `${c.p.replace(/[^\p{L}\p{N}._ -]/gu, "")}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      say("Card downloaded");
    } catch (e2) { say("Couldn't make the card"); }
  }
}
function neighborsHtml(p) {
  const st = D.stats.overall, i = st.findIndex((x) => x.p === p);
  const from = Math.max(0, Math.min(i - 3, st.length - 7));
  const near = st.slice(from, from + 7).filter((x) => x.p !== p);
  if (!near.length) return "";
  return `<section class="sec"><h2 class="d big-h">Ranking neighbors</h2><div class="minis">${near.map((x) => `<a href="${playerHref(x.p)}"><span><b class="d">#${x.k}</b><span><strong>${esc(x.p)}</strong>${x.w}–${x.l}</span></span></a>`).join("")}</div></section>`;
}
const STAR = '<svg width="20" height="20" viewBox="0 0 24 24" fill="#ffd23f" aria-hidden="true"><path d="M12 2l2.9 6.2 6.6.8-4.9 4.6 1.3 6.6-5.900-3.300-5.900 3.300 1.300-6.600L2.500 9l6.600-.800z"></path></svg>';
function ratingsHtml(ranks) {
  const row = (r) => `<a href="${r.href}"><b>${r.color ? swatch(r.color) : ""}${esc(r.short || r.label)}</b><i><i style="width:${pct(r.x.w, r.x.l)}%"></i></i><span>${r.x.w}–${r.x.l}</span><strong title="of ${r.of}">#${r.x.k}</strong></a>`;
  const FIRST = 9;
  return `<div class="ratings">${ranks.slice(0, FIRST).map(row).join("")}${ranks.length > FIRST ? `<div hidden data-rest>${ranks.slice(FIRST).map(row).join("")}</div><button type="button" class="chip" data-all>Show all ${ranks.length}</button>` : ""}</div>`;
}
