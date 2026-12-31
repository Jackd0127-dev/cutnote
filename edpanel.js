/* The edits panel: click the "N edits · not in the build yet" chip and a sidebar slides in listing every edit you made on
   the timeline (cuts, moves, speed, frame changes, sounds, blurs…), in timeline order. Pick one and the player goes to
   that exact spot and shows it before and after: the video dips to the version without your edits ("Before", faded),
   then back to it with them ("After"), twice, and the chip on the video lets you flip between the two yourself.
   "Before" only borrows the player for a moment: nothing is saved while it shows, and any key or click puts the edits
   straight back. Depends on timeline.js and review.html globals (S, TL, segs, eff, toE, seek…). */
(() => {
  const $ = s => document.querySelector(s);
  const aside = $("#insp").parentElement;
  aside.insertAdjacentHTML("beforeend", `<section id="edp" aria-label="Your timeline edits">
    <header><span id="edpIc"></span><div class="nm"><h2 class="it">Your edits</h2><small id="edpN"></small></div>
      <button class="ib icon" id="edpX" type="button" data-tip="Close (Esc)" aria-label="Close">✕</button></header>
    <div class="body" id="edpB"></div>
    <footer><p>Ask Claude to bake these into the build. Pick one to see it before and after.</p></footer></section>`);
  const cmp = document.createElement("div"); cmp.id = "edCmp"; cmp.hidden = true;
  cmp.innerHTML = `<div class="seg"><span class="pill"></span><button type="button" data-v="before">Before</button><button type="button" data-v="after">After</button></div><button type="button" class="x" data-tip="Stop comparing" aria-label="Stop comparing">✕</button>`;
  $("#stage").appendChild(cmp);
  const st = document.createElement("style");
  st.textContent = [...document.styleSheets].flatMap(sh => { try { return [...sh.cssRules]; } catch { return []; } })
    .filter(r => r.selectorText && r.selectorText.includes("#insp")).map(r => r.cssText.replace(/#insp/g, "#edp")).join("\n") + `
  #edp { z-index: 7; transform: translateX(104%); opacity: 0; transition: transform .34s cubic-bezier(.22,1,.36,1), opacity .24s ease, visibility 0s .34s; }
  #edp.on { transform: none; opacity: 1; transition: transform .34s cubic-bezier(.22,1,.36,1), opacity .2s ease, visibility 0s; }
  #edp header #edpIc { flex: none; display: flex; }
  #edp .body { padding: 10px 12px 14px; }
  #edp footer { padding: 12px 14px 14px; border-top: 1px solid var(--line); }
  #edp footer p { margin: 0; font-size: 11.5px; line-height: 1.5; color: var(--dim); }
  .edc { display: flex; align-items: flex-start; gap: 10px; width: 100%; text-align: left; padding: 10px 11px; margin: 0 0 6px; border-radius: 12px; cursor: pointer;
    background: var(--panel); border: 1px solid var(--line); color: var(--ink); font: inherit; position: relative; overflow: hidden; isolation: isolate;
    transition: border-color .15s, box-shadow .18s, background .15s; animation: edcIn .36s cubic-bezier(.22,1,.36,1) both; }
  ${Array.from({ length: 16 }, (_, i) => `.edc:nth-child(${i + 1}) { animation-delay: ${0.04 + i * 0.03}s; }`).join(" ")}
  @keyframes edcIn { from { opacity: 0; transform: translateX(10px); } }
  .edc:hover { border-color: var(--line-2); background: var(--hover); }
  .edc:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
  .edc .tx { flex: 1; min-width: 0; }
  .edc .tt { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .edc b { flex: 1; min-width: 0; font-size: 13px; font-weight: 600; line-height: 1.35; overflow-wrap: anywhere; }
  .edc .when { flex: none; font-size: 11px; font-weight: 600; padding: 3px 7px; border-radius: 7px; background: var(--panel-2); border: 1px solid var(--line); color: var(--dim); font-variant-numeric: tabular-nums; }
  .edc small { display: block; margin-top: 3px; font-size: 12px; line-height: 1.45; color: var(--dim); overflow-wrap: anywhere; }
  .edc.on { border-color: color-mix(in srgb, var(--accent) 55%, transparent); background: color-mix(in srgb, var(--accent) 6%, var(--panel));
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 9%, transparent), 0 0 18px -6px color-mix(in srgb, var(--accent) 75%, transparent); }
  .edc.on .when { color: var(--accent-text); border-color: color-mix(in srgb, var(--accent) 40%, transparent); background: var(--accent-soft); }
  .edc.on::after { content: ""; position: absolute; inset: -1px; z-index: -1; pointer-events: none; background-size: 260% 100%;
    background-image: linear-gradient(105deg, transparent 38%, color-mix(in srgb, var(--accent) 18%, transparent) 50%, transparent 62%); animation: replyShine 4.2s cubic-bezier(.45,0,.25,1) infinite; }
  #edp .none { color: var(--dim); text-align: center; padding: 40px 16px; line-height: 1.6; font-size: 13px; }
  @media (prefers-reduced-motion: reduce) { #edp, #edp.on, .edc { transition: none; animation: none; } .edc.on::after { animation: none; background: none; } }
  /* before / after on the video */
  #frame { transition: opacity .17s ease, filter .3s ease; }
  #frame.ed-dip { opacity: .12; }
  #frame.ed-before { filter: saturate(.45) brightness(.78) contrast(.92); }
  #edCmp { position: absolute; bottom: 14px; left: 50%; transform: translateX(-50%); z-index: 9; display: flex; align-items: center; gap: 4px; padding: 4px; border-radius: 12px;
    background: color-mix(in srgb, var(--panel) 88%, transparent); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); border: 1px solid var(--line-2); box-shadow: var(--shadow); animation: edCmpIn .26s cubic-bezier(.22,1,.36,1); }
  #edCmp[hidden] { display: none; }
  @keyframes edCmpIn { from { opacity: 0; transform: translate(-50%, 6px); } }
  #edCmp .seg { position: relative; display: flex; gap: 2px; }
  #edCmp .seg button { position: relative; z-index: 1; height: 28px; padding: 0 14px; border: 0; border-radius: 8px; background: transparent; color: var(--dim); font: 600 12.5px -apple-system, system-ui, sans-serif; cursor: pointer; transition: color .2s; white-space: nowrap; }
  #edCmp .seg button.on { color: var(--accent-ink); }
  #edCmp .pill { position: absolute; top: 0; bottom: 0; left: 0; width: 0; border-radius: 8px; background: var(--accent); box-shadow: 0 0 14px -4px var(--accent); transition: left .3s cubic-bezier(.22,1,.36,1), width .3s cubic-bezier(.22,1,.36,1); }
  #edCmp .seg[data-v="before"] .pill { background: var(--ink); box-shadow: none; }
  #edCmp .seg[data-v="before"] button.on { color: var(--panel); }
  #edCmp .x { width: 28px; height: 28px; border: 0; border-radius: 8px; background: transparent; color: var(--dim); cursor: pointer; font-size: 12px; }
  #edCmp .x:hover { background: var(--raise); color: var(--ink); }`;
  document.head.appendChild(st);
  $("#edpIc").innerHTML = CnIcons.tile("cut");
  const P = $("#edp"), B = $("#edpB");
  const ED = (window.EdPanel = { open: false, pick: -1, list: [] });

  /* ----- every edit, in plain words, with where it sits and what to compare ----- */
  const one = v => String(v == null ? "" : v).replace(/\s+/g, " ").trim();
  const kindOf = c => c.type === "cap" ? "caption" : c.type === "audio" ? "audio" : c.type === "video" ? "broll" : "overlay";
  const what = c => `${c.id}${c.text ? ` “${one(c.text).slice(0, 40)}”` : ""}`;
  // "Before" beside an added clip: the footage that played on from there
  const beforeT = (ss, i) => { for (let k = i - 1; k >= 0; k--) if (!srcN(ss[k].in)) return Math.max(0, ss[k].out - 0.05); const n = ss.find(s => !srcN(s.in)); return n ? n.in : 0; };
  function list() {
    const L = [], ed = S.ed || {}, ss = segs(), st0 = segStarts(), D = progDur();
    const capsIn = (a, b) => S.clips.filter(c => c.type === "cap" && c.start < b && c.end > a).map(c => c.text).join(" ").replace(/\s+/g, " ").trim().slice(0, 90);
    if (seqEdited()) {
      for (const [a, b] of cutsOf(ss)) {
        const nx = ss.findIndex(s => !srcN(s.in) && s.in >= b - 0.01), E = nx >= 0 ? st0[nx] : D, c = capsIn(a, b);
        L.push({ ic: "cut", title: `Cut ${(b - a).toFixed(2)} s`, sub: `${fmt(a)}–${fmt(b)} of the footage${c ? `: “${c}”` : ""}`, E, bt: a + Math.min(0.12, (b - a) / 2), sel: nx >= 0 ? { kind: "seg", i: nx } : null });
      }
      ss.forEach((s, i) => { if (srcN(s.in)) L.push({ ic: "seg", title: `Added “${one(clipName(srcN(s.in))).slice(0, 50)}”`, sub: `${(mediaOf(srcN(s.in)) || {}).img ? "A picture" : srcRange(s.in, s.out).replace(clipName(srcN(s.in)) + " ", "")} · ${segLen(s).toFixed(2)} s in the footage`, E: st0[i], bt: beforeT(ss, i), at: s.in, sel: { kind: "seg", i } }); });
      const own = ss.map((s, i) => [s, i]).filter(([s]) => !srcN(s.in));
      for (let k = 1; k < own.length; k++) { const [s, i] = own[k], w = own[k - 1][0]; if (s.in < w.in)
        L.push({ ic: "move", title: "Moved a piece of footage", sub: `${fmt(s.in)}–${fmt(s.out)} now plays after ${fmt(w.in)}–${fmt(w.out)}`, E: st0[i], bt: s.in, sel: { kind: "seg", i } }); }
    }
    ss.forEach((s, i) => {
      const bits = [spOf(s) !== 1 && (spOf(s) < 1 ? `slow motion ${spOf(s)}×` : `sped up ${spOf(s)}×`), s.rev && "reversed", s.flipH && "mirrored", s.flipV && "flipped upside down",
        s.crop && "cropped", s.mute && "audio taken out", s.vol != null && `volume ${Math.round(s.vol * segBaseVol(s) * 100)}%`, s.fadeIn > 0 && `fades in ${(+s.fadeIn).toFixed(1)} s`,
        s.fadeOut > 0 && `fades out ${(+s.fadeOut).toFixed(1)} s`, s.op != null && `opacity ${Math.round(s.op * 100)}%`, s.tf && `scaled ${Math.round((s.tf.s || 1) * 100)}%${s.tf.dx || s.tf.dy ? " and moved" : ""}`].filter(Boolean);
      if (bits.length) L.push({ ic: spOf(s) !== 1 ? "speed" : "seg", title: `Footage: ${bits[0]}`, sub: `${srcRange(s.in, s.out)}${bits.length > 1 ? " · " + bits.slice(1).join(", ") : ""}`, E: st0[i], bt: srcN(s.in) ? beforeT(ss, i) : s.in, at: s.in, sel: { kind: "seg", i } });
    });
    for (const [key, o] of Object.entries(ed.clips || {})) {
      const c = clipBy(key); if (!c) continue;
      const k = kindOf(c), E = toE(o.del ? c.start : o.start);
      if (o.del) { L.push({ ic: k, title: `Removed ${what(c)}`, sub: `Was ${fmt(c.start)}–${fmt(c.end)}`, E: toE(c.start), bt: c.start + Math.min(0.3, (c.end - c.start) / 2), sel: null }); continue; }
      const moved = Math.abs(o.start - c.start) > 1e-3, len = Math.abs(o.dur - (c.end - c.start)) > 1e-3;
      const bits = [+o.sp > 0 && +o.sp !== 1 && `${o.sp}× speed`, o.lane != null && `row ${o.lane + 1} of its track`, o.rev && "reversed", o.flipH && "mirrored", o.flipV && "flipped",
        o.crop && "cropped", o.vol != null && `volume ${Math.round(o.vol * baseVol(c) * 100)}%`, o.fadeIn > 0 && `fades in ${(+o.fadeIn).toFixed(1)} s`, o.fadeOut > 0 && `fades out ${(+o.fadeOut).toFixed(1)} s`].filter(Boolean);
      const title = moved && !len ? `Moved ${what(c)} ${o.start > c.start ? "later" : "earlier"} by ${Math.abs(o.start - c.start).toFixed(2)} s` : len ? `Retimed ${what(c)}` : `${what(c)}: ${bits.shift() || "changed"}`;
      L.push({ ic: k, title, sub: [(moved || len) && `${fmt(c.start)}–${fmt(c.end)} → ${fmt(o.start)}–${fmt(o.start + o.dur)}`, ...bits].filter(Boolean).join(" · "), E, bt: c.start + Math.min(0.3, (c.end - c.start) / 2), at: o.start + Math.min(0.3, o.dur / 2), sel: { kind: "clip", key } });
    }
    for (const [key, o] of Object.entries((ed.frame) || {})) {
      const bits = [o.hide && "removed", (o.dx || o.dy) && `moved ${[o.dx && Math.abs(Math.round(o.dx)) + " px " + (o.dx > 0 ? "right" : "left"), o.dy && Math.abs(Math.round(o.dy)) + " px " + (o.dy > 0 ? "down" : "up")].filter(Boolean).join(", ")}`,
        o.s && Math.abs(o.s - 1) > 1e-3 && `${Math.round(o.s * 100)}% size`, o.color && `text colour ${o.color}`, o.op != null && `opacity ${Math.round(o.op * 100)}%`, o.text != null && `text now “${one(o.text).slice(0, 50)}”`].filter(Boolean);
      if (!bits.length) continue;
      const c = clipBy(key), t = c ? eff(c).start + Math.min(0.4, (eff(c).end - eff(c).start) / 2) : S.t;
      L.push({ ic: "frame", title: `${isMainKey(key) ? "Your footage" : one(o.name || key)} on the frame`, sub: bits.join(" · "), E: toE(t), bt: c ? c.start + Math.min(0.4, (c.end - c.start) / 2) : t, at: t, sel: c && !eff(c).del ? { kind: "clip", key } : null });
    }
    for (const it of sfxItems()) {
      const k = it.kind === "clip" ? "top" : it.kind === "music" ? "music" : it.kind === "blur" ? "blur" : it.kind === "ext" ? "ext" : "sfx", off = swOf("sfx:" + it.u);
      const title = k === "top" ? `“${one(it.name)}” plays on top` : k === "music" ? `Music “${one(it.name || it.file)}”` : k === "blur" ? "Blurred part of the frame" : k === "ext" ? "Footage audio on its own track" : `Sound “${one(it.name || it.id)}”`;
      const sub = `${fmt(toE(it.start))}–${fmt(toE(it.start) + it.dur)}${k === "music" || k === "sfx" ? ` · volume ${Math.round((it.vol == null ? 1 : it.vol) * 100)}%` : ""}${off.mute || off.hide ? " · switched off" : ""}`;
      L.push({ ic: k, title, sub, E: toE(it.start), bt: srcN(it.start) ? beforeT(ss, Math.max(0, ss.findIndex(s => it.start >= s.in && it.start < s.out))) : it.start + Math.min(0.3, it.dur / 2), at: it.start + Math.min(0.3, it.dur / 2), sel: { kind: "clip", key: "sfx:" + it.u } });
    }
    const NAMES = { top: "Clips on top", prog: "Footage", wave: "Footage audio", lib: "Library", video: "B-roll", other: "Overlays", cap: "Captions", blur: "Blur", audio: "Sound", sfx: "Sound FX", ext: "Audio", music: "Music" };
    for (const [k, o] of Object.entries(ed.lanes || {})) {
      if (k === "clips") { const n = Object.values(o || {}).filter(x => x && (x.hide || x.mute)).length; if (n) L.push({ ic: "hide", title: `${n} clip${n === 1 ? "" : "s"} switched off`, sub: "Hidden or muted from their row's eye or speaker", E: S.t, sel: null, here: true }); continue; }
      if (o.hide || o.mute) L.push({ ic: "hide", title: `${NAMES[k] || k} track ${o.hide ? "switched off" : "muted"}`, sub: "The whole track", E: S.t, sel: null, here: true });
    }
    const f = fmtOf(); if (f) L.push({ ic: "format", title: `Reframed to ${f.aspect}`, sub: `${f.w}×${f.h}, the window you placed`, E: S.t, sel: null, here: true });
    for (const it of L) { if (it.bt == null) it.bt = toS(it.E); }
    return L.sort((a, b) => (a.here ? 1e9 : a.E) - (b.here ? 1e9 : b.E));
  }

  /* ----- the panel ----- */
  function render() {
    ED.list = list();
    const n = ED.list.length;
    P.querySelector("footer p").textContent = S.comp && S.comp.kind === "video" ? "Export cut saves them as a new video. Pick one to see it before and after." : "Ask Claude to bake these into the build. Pick one to see it before and after.";
    $("#edpN").textContent = n ? `${n} ${n === 1 ? "edit" : "edits"} · ${S.comp && S.comp.kind === "video" ? "not exported yet" : "not in the build yet"}` : "Nothing changed yet";
    if (!n) { B.innerHTML = `<div class="none">No timeline edits on this version.<br>Cut, trim or move something and it shows here.</div>`; return; }
    B.innerHTML = ED.list.map((it, i) => `<button type="button" class="edc${i === ED.pick ? " on" : ""}" data-i="${i}">${CnIcons.tile(it.ic, "sm")}<span class="tx"><span class="tt"><b></b>${it.here ? "" : `<span class="when">${fmt(it.E)}</span>`}</span><small></small></span></button>`).join("");
    B.querySelectorAll(".edc").forEach((el, i) => { el.querySelector("b").textContent = ED.list[i].title; const sm = el.querySelector("small"); if (ED.list[i].sub) sm.textContent = ED.list[i].sub; else sm.remove(); });
  }
  function open(on) {
    if (on === ED.open) { if (on) render(); return; }
    ED.open = on; if (on) { ED.pick = -1; render(); if (window.SidePane && !SidePane.isOpen()) SidePane.setOpen(true); }
    else peekEnd();
    P.classList.toggle("on", on);
  }
  ED.toggle = () => open(!ED.open);
  ED.refresh = () => { if (ED.open) render(); };
  $("#edpX").onclick = () => open(false);
  B.addEventListener("click", e => { const c = e.target.closest(".edc"); if (c) pickAt(+c.dataset.i); });
  B.addEventListener("keydown", e => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault(); e.stopPropagation(); const n = ED.list.length; if (!n) return;
    pickAt(Math.max(0, Math.min(n - 1, ED.pick + (e.key === "ArrowDown" ? 1 : -1)))); B.querySelector(`.edc[data-i="${ED.pick}"]`).focus();
  });
  function pickAt(i) {
    const it = ED.list[i]; if (!it) return;
    ED.pick = i; B.querySelectorAll(".edc").forEach(el => el.classList.toggle("on", +el.dataset.i === i));
    const el = B.querySelector(`.edc[data-i="${i}"]`); el && el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    peekEnd(); pause(); FE.sel = null; TL.sel = it.sel;
    if (!it.here) {
      if (it.E < S.view.start || it.E > S.view.start + S.view.len) { S.view.start = Math.max(0, Math.min(progDur() - S.view.len, it.E - S.view.len * .2)); S.follow = false; }
      TL.cutFlash = [{ E: it.E, t0: performance.now() }]; requestAnimationFrame(bladeTick);
    }
    show(it, "after", true); compare(it);
  }

  /* ----- before / after: borrow the player for a moment without the edits ----- */
  const PK = (window.EdPeek = { on: false, saved: null, it: null, timers: [], end: h => peekEnd(h) });
  function swap(before, it) {
    if (before && !PK.on) { PK.saved = S.ed; PK.on = true; S.ed = null; applyClipEdits(); }
    if (!before && PK.on) { S.ed = PK.saved; PK.saved = null; PK.on = false; applyClipEdits(); }
    if (before) seek(it.bt); else if (it.at != null) seek(it.at); else seekE(it.E);
    $("#frame").classList.toggle("ed-before", before);
  }
  function show(it, v, now) {
    const f = $("#frame"), seg = cmp.querySelector(".seg");
    seg.dataset.v = v; seg.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.v === v));
    const on = seg.querySelector("button.on"), pill = seg.querySelector(".pill"); if (on) { pill.style.left = on.offsetLeft + "px"; pill.style.width = on.offsetWidth + "px"; }
    if (now) { swap(v === "before", it); return; }
    f.classList.add("ed-dip");
    PK.timers.push(setTimeout(() => { swap(v === "before", it); requestAnimationFrame(() => f.classList.remove("ed-dip")); }, 180));
  }
  function clearTimers() { PK.timers.forEach(clearTimeout); PK.timers = []; }
  function compare(it) {
    clearTimers(); PK.it = it; cmp.hidden = false; show(it, "after", true);
    const seq = ["before", "after", "before", "after"];   // before, after, twice, then it rests on after
    seq.forEach((v, k) => PK.timers.push(setTimeout(() => show(it, v), 450 + k * 1500)));
  }
  function peekEnd(hide) {
    clearTimers(); $("#frame").classList.remove("ed-dip");
    if (PK.on) { S.ed = PK.saved; PK.saved = null; PK.on = false; applyClipEdits(); if (PK.it) { if (PK.it.at != null) seek(PK.it.at); else seekE(PK.it.E); } draw(); }
    $("#frame").classList.remove("ed-before");
    if (hide !== false) { cmp.hidden = true; PK.it = null; }
  }
  cmp.addEventListener("click", e => {
    if (e.target.closest(".x")) { peekEnd(); return; }
    const b = e.target.closest("button[data-v]"); if (!b || !PK.it) return;
    clearTimers(); show(PK.it, b.dataset.v);
  });
  // anything else you do puts your edits straight back first, so nothing is ever changed or saved without them
  const guard = e => { if (!PK.on) return; if (e.target.closest && (e.target.closest("#edCmp") || e.target.closest("#edp"))) return; peekEnd(false); };
  window.addEventListener("pointerdown", guard, true);
  window.addEventListener("keydown", e => { if (PK.on && !(e.target.closest && e.target.closest("#edp"))) peekEnd(false); if (e.key === "Escape" && ED.open && !e.target.closest("textarea, input")) { open(false); } }, true);
  // a click on the timeline itself hands the sidebar back to the clip you clicked
  const cv = document.querySelector("canvas#tl");
  if (cv) cv.addEventListener("pointerdown", () => { if (ED.open) open(false); });
})();
