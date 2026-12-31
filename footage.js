"use strict";
/* Footage: every video and picture in the open project, in a sidebar on the left (closed until you open it, key F).
   - Click one to preview it, mark the part you want (I / O handles), then add it at the playhead, or drag it.
   - Dropped on the Footage track it is cut into the main footage, splitting the piece it lands in. Dropped anywhere else on
     the timeline, or on the video, it plays on top as a "clip": S.ed.sfx item { kind: "clip", file, off, len, dur, sp, x, y, w, h }.
   - Files dropped from Finder are copied into the project's Footage folder.
   Added footage pieces are plain spans in S.ed.segments with their own source time (see MB in timeline.js).
   FootPlayer wraps the version's player so those pieces play in the same frame, on the same clock. */

/* ---------- the player for pieces that come from other files ---------- */
function FootPlayer(base) {
  const wrap = document.createElement("div"); wrap.id = "footPlay";
  const pool = new Map();   // clip number -> { n, m, el, used, bad }
  let joinAt = -1e9, playAt = 0, seenT = 0, seenAt = 0;
  let cur = 0, want = false, rate = 1, clock = null, prepped = null;   // clock: { t, at } for pictures, which have no time of their own
  const still = x => !!x && (x.m.img || x.bad);
  function clip(n) {
    let x = pool.get(n); if (x) { x.used = performance.now(); return x; }
    const m = mediaOf(n); if (!m) return null;
    const el = document.createElement(m.img ? "img" : "video"); el.draggable = false;
    x = { n, m, el, used: performance.now(), bad: false };
    if (!m.img) {
      el.playsInline = true; el.preload = "auto";
      el.addEventListener("error", () => {
        if (x.bad || !el.getAttribute("src")) return;
        const t = a.time(), on = want; x.bad = true;
        if (cur !== n) return;
        clock = { t, at: on ? performance.now() : 0 };
        api("/api/footage/info?file=" + encodeURIComponent(m.file)).then(d => toast(d && d.error ? `${m.name} isn't in this project any more. Put it back, or take it off the timeline.` : `This browser can't play ${m.name}. It still exports.`, { kind: "warn", id: "footbad" })).catch(() => {});
      });
    }
    else el.addEventListener("error", () => { x.bad = true; });   // refresh() makes it again once the file is back
    el.src = fileUrl(m.file); wrap.appendChild(el); pool.set(n, x);
    if (pool.size > 3) {   // the one showing, the one before and the one after: each open video holds one of the browser's six connections
      const old = [...pool.values()].filter(q => q.n !== cur && q.n !== n).sort((p, q) => p.used - q.used)[0];
      if (old) { free(old); pool.delete(old.n); }
    }
    return x;
  }
  const free = x => { try { if (x.el.pause) x.el.pause(); x.el.removeAttribute("src"); if (x.el.load) x.el.load(); } catch {} x.el.remove(); };
  const show = () => { wrap.classList.toggle("on", !!cur); for (const x of pool.values()) x.el.classList.toggle("on", x.n === cur); };
  // the version's own video ran out while a later piece still has to play
  const baseEnd = () => want && !cur && seqEdited() && base.paused() && base.duration() > 0 && (base.el.ended === true || base.time() >= base.duration() - 0.02);
  const a = {
    base, el: base.el, wrap,
    get ready() { return base.ready; },
    play() {
      want = true; playAt = performance.now();
      const x = cur && clip(cur); if (!x) { cur = 0; show(); base.play(); return; }
      if (still(x)) { if (!clock) clock = { t: srcLo(cur), at: 0 }; if (!clock.at) clock.at = performance.now(); }
      else x.el.play().catch(e => { if (e && e.name === "NotAllowedError") { want = false; err(String(e)); } });
    },
    pause() {
      if (cur) { const x = pool.get(cur); if (still(x)) clock = { t: a.time(), at: 0 }; else if (x) x.el.pause(); }
      want = false; base.pause();
    },
    seek(t, join) {   // join: playback carrying on into the next piece, not the person moving the playhead
      const n = srcN(t), x = n ? clip(n) : null, go = want, ended = baseEnd();
      if (n && !x) return;   // a clip nobody knows any more
      prepped = null; joinAt = join && go ? performance.now() : -1e9;
      if (n !== cur) {
        if (cur) { const old = pool.get(cur); if (old && old.el.pause) old.el.pause(); } else if (!base.paused()) base.pause();
        cur = n;
        if (!n) { base.seek(t); show(); a.setRate(rate); if (go) requestAnimationFrame(() => { if (want && !cur) base.play(); }); return; }
      }
      if (!n) { base.seek(t); if (ended) requestAnimationFrame(() => { if (want && !cur) base.play(); }); return; }
      if (still(x)) clock = { t, at: go ? performance.now() : 0 };
      else {
        const l = Math.max(0, Math.min(localT(t), Math.max(0, x.m.dur - 0.001)));
        if (Math.abs(x.el.currentTime - l) > 0.001) x.el.currentTime = l;
        x.el.playbackRate = Math.max(0.0625, Math.min(16, rate));
        if (go && x.el.paused) x.el.play().catch(() => {});
      }
      show();
    },
    // have a later piece waiting on its first frame, so the cut to it is clean
    prep(t) {
      const n = srcN(t); if (n === cur || prepped === t) return; prepped = t;
      if (!n) { if (base.paused() && Math.abs(base.time() - t) > 0.04) base.seek(t); return; }
      const x = clip(n); if (x && !still(x) && Math.abs(x.el.currentTime - localT(t)) > 0.02) { x.el.pause(); x.el.currentTime = localT(t); }
    },
    time() {
      if (!cur) return baseEnd() ? base.duration() : base.time();
      const x = pool.get(cur);
      if (!x || still(x)) return clock ? Math.min(srcHi(cur) - 1e-3, clock.t + (clock.at ? (performance.now() - clock.at) / 1000 * rate : 0)) : srcLo(cur);
      return x.el.ended ? srcHi(cur) : Math.min(srcHi(cur), srcLo(cur) + (x.el.currentTime || 0));
    },
    paused() {
      if (!cur) return base.paused() && !baseEnd();
      const x = pool.get(cur); if (!x || still(x)) return !want;
      return x.el.ended ? !want : x.el.paused;
    },
    duration: () => base.duration(),
    busy: () => { const x = cur && pool.get(cur); return x ? !still(x) && !!x.el.seeking : !!(base.busy && base.busy()); },
    setRate(r) {
      if (cur && clock && clock.at) clock = { t: a.time(), at: performance.now() };
      rate = r; const x = cur && pool.get(cur);
      if (x) { if (!still(x)) x.el.playbackRate = Math.max(0.0625, Math.min(16, r)); } else base.setRate(r);
    },
    // Playback must never stick at a join: if the browser leaves the next clip paused, or frozen though it has loaded, set it going again.
    // Only just after a join, so a pause from a media key or headphones is left alone.
    unstick() {
      const now = performance.now(), t = a.time();
      if (Math.abs(t - seenT) > 1e-3 || !want) { seenT = t; seenAt = now; return; }
      if (a.paused() && now - Math.max(joinAt, playAt) > 3200) want = false;   // stopped from outside: a seek now must not start it again
      if (now - joinAt > 3000 || now - joinAt < 300 || now - seenAt < 450) return;
      seenAt = now; const x = cur && pool.get(cur);
      if (!cur && !baseEnd() && base.duration() > 0 && ((base.el && base.el.ended) || base.time() >= base.duration() - 0.05)) { want = false; return; }   // it simply finished
      if (x && still(x)) return;
      const el = x ? x.el : base.el && base.el.tagName === "VIDEO" ? base.el : null;
      if (el && !el.paused && el.readyState < 3) return;   // still loading: that sorts itself out
      if (el && !el.paused) el.currentTime = el.currentTime + 0.001;
      if (x) x.el.play().catch(() => {}); else if (!baseEnd()) base.play();
    },
    mediaEl: n => { const x = pool.get(n); return x && !x.bad ? x.el : null; },
    // mirror, crop, move, volume and fades of the added piece that is showing (mainFx does the same for the main footage)
    mediaFx(s, fa) {
      const x = pool.get(cur); if (!x || cur !== srcN(s.in || 0)) return;
      const el = x.el, video = S.comp && S.comp.kind === "video", f = (video && feEdits()["@main"]) || {}, t = s.tf || {}, k = wrap.clientWidth / S.W;
      const dx = ((f.dx || 0) + (t.dx || 0)) * k, dy = ((f.dy || 0) + (t.dy || 0)) * k, sc = (f.s || 1) * (t.s || 1);
      const rot = s.flipH && s.flipV ? "z 180deg" : s.flipH ? "y 180deg" : s.flipV ? "x 180deg" : "", cl = s.crop ? insetFor(s.crop, s.flipH, s.flipV) : "";
      const op = laneSw("prog").hide ? 0 : (s.op == null ? 1 : s.op) * fa;
      const sig = [dx.toFixed(1), dy.toFixed(1), sc, rot, cl, op.toFixed(3)].join("|");
      if (el._sig !== sig) {
        el._sig = sig; el.style.translate = dx || dy ? `${dx}px ${dy}px` : ""; el.style.scale = sc !== 1 ? String(sc) : "";
        el.style.rotate = rot; el.style.clipPath = cl; el.style.opacity = op < 0.999 ? op.toFixed(3) : "";
      }
      if (x.m.img) return;
      const mute = !!(laneSw("prog").mute || laneSw("wave").mute || s.mute), v = Math.max(0, Math.min(1, (s.vol == null ? 1 : s.vol) * fa));
      if (el.muted !== mute) el.muted = mute;
      if (Math.abs(el.volume - v) > 1e-3) el.volume = v;
    },
    // the project's files changed on disk: a clip that failed loads again once its file is back, and one whose file went lets go of it
    refresh(files) {
      for (const x of [...pool.values()]) {
        if (x.bad ? !files.has(x.m.file) : files.has(x.m.file)) continue;
        const on = x.n === cur, t = on ? a.time() : 0;
        free(x); pool.delete(x.n); if (on) { clock = null; a.seek(t); }
      }
    },
    drop() { want = false; for (const x of pool.values()) free(x); pool.clear(); wrap.remove(); },
  };
  base.onready = () => a.onready && a.onready();
  base.ondur = () => a.ondur && a.ondur();
  return a;
}

(() => {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const mmss = t => { t = Math.max(0, +t || 0); const m = Math.floor(t / 60), s = t - m * 60; return m + ":" + String(Math.floor(s)).padStart(2, "0"); };
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const svg = (p, w) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w || 2}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const IC = {
    film: '<rect x="3" y="4.5" width="18" height="15" rx="2.6"/><path d="M8 4.5v15M16 4.5v15M3 9.5h5M3 14.5h5M16 9.5h5M16 14.5h5"/>',
    add: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', back: '<path d="M14 6l-6 6 6 6"/>',
    find: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>', play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke-width="1.4"/>',
    pause: '<path d="M8.5 5.5v13M15.5 5.5v13" stroke-width="3.2"/>', top: '<rect x="3" y="5" width="18" height="14" rx="2.4"/><rect x="11" y="10.5" width="7.5" height="6" rx="1.4" fill="currentColor" stroke="none"/>',
  };
  const IMG_LEN = 3;   // how long a picture lasts when it's added

  const st = document.createElement("style");
  st.textContent = `
  /* the player layers */
  #frame > #footPlay { display: none; background: #000; overflow: hidden; }
  #frame > #footPlay.on { display: block; }
  #footPlay > * { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; visibility: hidden; }
  #footPlay > .on { visibility: visible; }
  #frame > #topLayer { z-index: 1; pointer-events: none; overflow: hidden; }
  #topLayer > * { position: absolute; object-fit: cover; visibility: hidden; }
  #topLayer > .on { visibility: visible; }
  #frame > #topSel { z-index: 3; inset: auto; width: auto; height: auto; pointer-events: none; display: none; outline: 1.5px solid var(--accent); border-radius: 2px; box-shadow: 0 0 0 1px rgba(0,0,0,.35); }
  #topSel i { position: absolute; pointer-events: auto; cursor: nwse-resize; width: 9px; height: 9px; background: #fff; border-radius: 2px; box-shadow: 0 0 0 1px rgba(0,0,0,.35); }
  #topSel i:nth-of-type(even) { cursor: nesw-resize; } #topSel i::after { content: ""; position: absolute; inset: -5px; }
  #topSel b { position: absolute; left: 0; top: -24px; max-width: 220px; overflow: hidden; text-overflow: ellipsis; padding: 3px 8px; border-radius: 999px; background: var(--accent); color: var(--accent-ink); font: 700 10.5px/1.2 -apple-system, system-ui, sans-serif; white-space: nowrap; }
  #topSel.in b { top: 6px; left: 6px; }
  #frame > #footDrop { z-index: 6; pointer-events: none; display: none; place-items: center; background: color-mix(in srgb, var(--top) 22%, transparent); outline: 2px dashed var(--top); outline-offset: -8px; }
  body.foot-drag #frame.foot-over > #footDrop { display: grid; }
  #footDrop span { padding: 8px 14px; border-radius: 999px; background: var(--panel); color: var(--ink); font-weight: 650; font-size: 12.5px; box-shadow: var(--shadow); }

  /* the button that opens it, and the one the drawing tools fold into */
  #footBtn, #toolsBtn { position: absolute; left: 16px; top: 16px; z-index: 6; width: 40px; height: 40px; display: grid; place-items: center; padding: 0; border-radius: 12px; border: 1px solid var(--line); background: var(--panel);
    color: var(--dim); box-shadow: var(--shadow); cursor: pointer; transition: color .15s, background .15s, opacity .18s, transform .22s cubic-bezier(.22,1,.36,1); }
  #footBtn svg, #toolsBtn svg { width: 18px; height: 18px; }
  #footBtn:hover, #toolsBtn:hover { color: var(--ink); background: var(--raise); }
  #footBtn:active, #toolsBtn:active { transform: scale(.96); }
  #tools { top: 64px; max-height: calc(100% - 80px); transition: opacity .16s ease, transform .24s cubic-bezier(.22,1,.36,1), visibility 0s; transform-origin: 20px -10px; }
  #toolsBtn { opacity: 0; visibility: hidden; transform: scale(.9); }
  #toolsBtn::after { content: ""; position: absolute; right: 6px; bottom: 6px; width: 7px; height: 7px; border-radius: 50%; background: var(--ic, var(--accent)); box-shadow: 0 0 0 1.5px var(--panel); }
  #app.foot-on #footBtn { opacity: 0; visibility: hidden; transform: scale(.9); }
  #app.foot-on #toolsBtn { opacity: 1; visibility: visible; transform: none; }
  #app.foot-on #toolsBtn:active { transform: scale(.96); }
  #app.foot-on #tools { opacity: 0; visibility: hidden; pointer-events: none; transform: translateY(-8px) scale(.94); transition: opacity .14s ease, transform .2s ease, visibility 0s .16s; }
  #app.foot-on.tools-on #tools { opacity: 1; visibility: visible; pointer-events: auto; transform: none; transition: opacity .16s ease, transform .24s cubic-bezier(.22,1,.36,1), visibility 0s; }
  #app.foot-on.tools-on #toolsBtn { color: var(--accent-ink); background: var(--accent); border-color: transparent; }

  /* the sidebar */
  #foot { grid-row: 2; grid-column: 1; min-width: 0; min-height: 0; overflow: hidden; position: relative; background: var(--panel); visibility: hidden; transition: visibility 0s .32s; }
  #app.foot-on #foot { visibility: visible; transition: visibility 0s; box-shadow: inset -1px 0 0 var(--line); }
  #foot .fb { position: absolute; inset: 0 auto 0 0; width: 284px; display: flex; flex-direction: column; min-height: 0; }
  #foot .fh { flex: none; display: flex; align-items: center; gap: 6px; padding: 12px 10px 8px 14px; }
  #foot .fh h2 { margin: 0; font-size: 14px; font-weight: 700; letter-spacing: -.01em; }
  #foot .fh .n { color: var(--faint); font-size: 12px; font-variant-numeric: tabular-nums; flex: 1; }
  #foot .ic { width: 30px; height: 30px; display: grid; place-items: center; padding: 0; border: 0; border-radius: 8px; background: transparent; color: var(--dim); cursor: pointer; transition: color .15s, background .15s, transform .12s; }
  #foot .ic svg { width: 16px; height: 16px; } #foot .ic:hover { color: var(--ink); background: var(--raise); } #foot .ic:active { transform: scale(.96); }
  #foot .fs { flex: none; position: relative; margin: 0 12px 8px; }
  #foot .fs svg { position: absolute; left: 10px; top: 9px; width: 14px; height: 14px; color: var(--faint); pointer-events: none; }
  #foot .fs input { box-sizing: border-box; width: 100%; height: 32px; padding: 0 10px 0 30px; border-radius: 9px; border: 1px solid var(--line); background: var(--panel-2); color: var(--ink); font: 13px -apple-system, system-ui, sans-serif; outline: none; transition: border-color .15s, box-shadow .15s; }
  #foot .fs input:focus { border-color: var(--focus); box-shadow: 0 0 0 3px var(--focus-soft); }
  #foot .fs input::placeholder { color: var(--faint); }
  #foot .fl { flex: 1; min-height: 0; overflow-y: auto; padding: 0 12px 14px; scrollbar-width: thin; overscroll-behavior: contain; }
  #foot .fg { position: sticky; top: 0; z-index: 2; margin: 0 -12px; padding: 8px 12px 6px; background: var(--panel); font-size: 11.5px; font-weight: 650; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  #foot .gr { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 8px; padding-bottom: 8px; }
  #foot .fc { position: relative; min-width: 0; cursor: grab; border-radius: 10px; outline: none; touch-action: none; user-select: none; -webkit-user-select: none; }
  #foot .fc .th { position: relative; aspect-ratio: 16 / 10; border-radius: 9px; overflow: hidden; background: var(--panel-2); box-shadow: inset 0 0 0 1px var(--line); }
  #foot .fc .th img, #foot .fc .th video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; background: #0b0b0c; }
  #foot .fc .th img { opacity: 0; transition: opacity .2s; } #foot .fc .th img.ok { opacity: 1; }
  #foot .fc .th::after { content: ""; position: absolute; inset: 0; border-radius: 9px; box-shadow: inset 0 0 0 1px rgba(127,127,127,.22); pointer-events: none; transition: box-shadow .15s; }
  #foot .fc:hover .th::after { box-shadow: inset 0 0 0 1.5px var(--line-2); }
  #foot .fc.on .th::after, #foot .fc:focus-visible .th::after { box-shadow: inset 0 0 0 2px var(--accent); }
  #foot .fc .d { position: absolute; right: 5px; bottom: 5px; z-index: 1; padding: 2px 5px; border-radius: 5px; background: rgba(0,0,0,.68); color: #fff; font-size: 10.5px; font-weight: 600; line-height: 1.2; font-variant-numeric: tabular-nums; }
  #foot .fc .d:empty { display: none; }
  #foot .fc .u { position: absolute; left: 5px; top: 5px; z-index: 1; padding: 2px 6px; border-radius: 5px; background: var(--top); color: #fff; font-size: 10px; font-weight: 700; line-height: 1.25; }
  #foot .fc .plus { position: absolute; right: 5px; top: 5px; z-index: 1; width: 26px; height: 26px; display: grid; place-items: center; padding: 0; border: 0; border-radius: 8px; background: var(--accent); color: var(--accent-ink); cursor: pointer; opacity: 0; transition: opacity .15s, transform .12s; }
  #foot .fc .plus svg { width: 14px; height: 14px; } #foot .fc:hover .plus, #foot .fc:focus-within .plus { opacity: 1; } #foot .fc .plus:active { transform: scale(.96); }
  #foot .fc .nm { margin-top: 5px; font-size: 11.5px; line-height: 1.3; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  #foot .fc.on .nm, #foot .fc:hover .nm { color: var(--ink); }
  #foot .none { padding: 34px 14px; text-align: center; color: var(--dim); font-size: 12.5px; line-height: 1.5; text-wrap: balance; }
  #foot .none svg { width: 26px; height: 26px; color: var(--faint); margin-bottom: 8px; }
  #foot .none button, #foot .fp .go { height: 32px; padding: 0 12px; border-radius: 9px; border: 1px solid var(--line); background: var(--panel); color: var(--ink); font: 600 12.5px -apple-system, system-ui, sans-serif; cursor: pointer; transition: background .15s, transform .12s; }
  #foot .none button { margin-top: 12px; }
  #foot .none button:hover, #foot .fp .go:hover { background: var(--raise); } #foot .fp .go:active { transform: scale(.97); }
  #foot .fp { flex: none; border-top: 1px solid var(--line); padding: 10px 12px 10px; display: none; background: var(--panel); }
  #foot .fp.on { display: block; animation: ftIn .24s cubic-bezier(.22,1,.36,1); }
  @keyframes ftIn { from { opacity: 0; transform: translateY(10px); } }
  #foot .pv { position: relative; height: clamp(96px, 17vh, 170px); border-radius: 10px; overflow: hidden; background: #0b0b0c; cursor: grab; touch-action: none; }
  #foot .pv video, #foot .pv img { width: 100%; height: 100%; object-fit: contain; display: block; pointer-events: none; }
  #foot .pv .bad { position: absolute; inset: 0; display: grid; place-items: center; padding: 14px; text-align: center; color: #d8d8d8; font-size: 12px; line-height: 1.45; }
  #foot .pb { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
  #foot .pb .tm { font-size: 11px; color: var(--dim); font-variant-numeric: tabular-nums; white-space: nowrap; }
  #foot .pr { position: relative; flex: 1; height: 26px; touch-action: none; cursor: pointer; }
  #foot .pr .bar { position: absolute; left: 0; right: 0; top: 10px; height: 6px; border-radius: 3px; background: var(--raise); }
  #foot .pr .sel { position: absolute; top: 6px; height: 14px; border-radius: 4px; background: color-mix(in srgb, var(--top) 42%, transparent); }
  #foot .pr .h { position: absolute; top: 3px; width: 8px; height: 20px; margin-left: -4px; border-radius: 3px; background: var(--top); cursor: ew-resize; }
  #foot .pr .h::before { content: ""; position: absolute; inset: -4px -6px; }
  #foot .pr .p { position: absolute; top: 1px; width: 2px; height: 24px; margin-left: -1px; border-radius: 1px; background: var(--ink); pointer-events: none; }
  #foot .pb[hidden] { display: none; }
  #foot .pi { display: flex; align-items: baseline; gap: 8px; margin-top: 5px; font-size: 12px; white-space: nowrap; }
  #foot .pi b { flex: 0 1 auto; min-width: 0; font-weight: 600; overflow: hidden; text-overflow: ellipsis; }
  #foot .ps { flex: none; margin-left: auto; font-size: 11px; color: var(--faint); font-variant-numeric: tabular-nums; }
  #foot .px { position: absolute; right: 6px; top: 6px; width: 26px; height: 26px; display: grid; place-items: center; padding: 0; border: 0; border-radius: 8px; background: rgba(0,0,0,.6); color: #fff; cursor: pointer; }
  #foot .px svg { width: 13px; height: 13px; } #foot .px:hover { background: rgba(0,0,0,.82); }
  #foot .pa { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-top: 9px; }
  #foot .fp .go { padding: 0 8px; white-space: nowrap; }
  #foot .fp .go.p { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); } #foot .fp .go.p:hover { filter: brightness(1.05); }
  #foot .over { position: absolute; inset: 8px; z-index: 5; display: none; place-items: center; text-align: center; border-radius: 12px; border: 2px dashed var(--top); background: color-mix(in srgb, var(--panel) 90%, var(--top)); color: var(--ink); font-weight: 650; font-size: 13px; pointer-events: none; }
  body.foot-files #foot .over { display: grid; }
  #footGhost { position: fixed; left: 0; top: 0; z-index: 700; display: none; align-items: center; gap: 8px; padding: 5px 10px 5px 5px; border-radius: 10px; background: var(--panel); border: 1px solid var(--line-2); box-shadow: var(--shadow); color: var(--ink);
    font: 600 12px -apple-system, system-ui, sans-serif; pointer-events: none; transform: translate(14px, 12px); white-space: nowrap; }
  #footGhost img { width: 46px; height: 30px; object-fit: cover; border-radius: 6px; background: #0b0b0c; } #footGhost small { display: block; font-weight: 500; color: var(--dim); font-size: 11px; }
  #footGhost.bad { opacity: .6; }
  @media (max-width: 900px) {
    #app.foot-on #foot { justify-self: start; width: 284px; z-index: 9; box-shadow: var(--shadow); }
    #app.foot-on #toolsBtn, #app.foot-on #tools { left: 300px; }
    #app:not(.foot-on) #foot { display: none; }
  }
  @media (prefers-reduced-motion: reduce) { #tools, #app.foot-on #tools, #footBtn, #toolsBtn { transition: opacity .12s; transform: none !important; } #foot .fp.on { animation: none; } }`;
  document.head.appendChild(st);

  const app = $("#app"), stage = $("#stage"), root = $("#foot");
  stage.insertAdjacentHTML("beforeend", `
    <button type="button" id="footBtn" data-tip="Footage (F): every video and picture in this project. Drag them into the timeline" data-tip-pos="right" aria-label="Open footage">${svg(IC.film)}</button>
    <button type="button" id="toolsBtn" data-tip="Drawing tools" data-tip-pos="right" aria-label="Drawing tools" aria-expanded="false"></button>`);
  root.innerHTML = `<div class="fb">
    <div class="fh"><h2>Footage</h2><span class="n"></span>
      <button type="button" class="ic" data-a="files" data-tip="Add videos or pictures to this project" aria-label="Add files">${svg(IC.add)}</button>
      <button type="button" class="ic" data-a="close" data-tip="Close (F)" aria-label="Close footage">${svg(IC.back)}</button></div>
    <div class="fs">${svg(IC.find)}<input type="search" placeholder="Find a clip" aria-label="Find a clip" spellcheck="false"></div>
    <div class="fl"></div><div class="fp"></div><div class="over">Drop to add them to this project</div></div>
    <input type="file" multiple hidden>`;
  const list = root.querySelector(".fl"), pane = root.querySelector(".fp"), find = root.querySelector(".fs input"), pickIn = root.querySelector("input[type=file]"), count = root.querySelector(".fh .n");
  pickIn.accept = ".mov,.mp4,.m4v,.webm,.png,.jpg,.jpeg,.webp";
  const ghost = document.createElement("div"); ghost.id = "footGhost"; document.body.appendChild(ghost);
  const FB = (window.FootageBar = { clips: [], sel: null });
  const byFile = f => FB.clips.find(c => c.file === f);
  const thumbUrl = c => "/api/footage/thumb?file=" + encodeURIComponent(c.file) + "&v=" + c.mtime;

  /* ----- open and close ----- */
  FB.isOpen = () => app.classList.contains("foot-on");
  FB.setOpen = (on, quiet) => {
    if (on === FB.isOpen()) return;
    app.classList.toggle("foot-on", on); if (!on) app.classList.remove("tools-on");
    try { localStorage.setItem("cutnote:foot", on ? "on" : "off"); } catch {}
    paintToolsBtn(); fitTools();
    if (on) load(); else { hoverEnd(); closePreview(); if (root.contains(document.activeElement)) document.activeElement.blur(); }
    const t0 = performance.now(), tick = () => { dispatchEvent(new Event("resize")); if (performance.now() - t0 < 380) requestAnimationFrame(tick); };   // the frame fits to its new width as the sidebar slides
    if (!quiet) requestAnimationFrame(tick); else dispatchEvent(new Event("resize"));
  };
  FB.toggle = () => FB.setOpen(!FB.isOpen());
  $("#footBtn").onclick = () => FB.setOpen(true);
  $("#toolsBtn").onclick = () => { app.classList.toggle("tools-on"); paintToolsBtn(); fitTools(); };
  // the folded button shows the tool in hand
  let btnSig = "";
  function paintToolsBtn() {
    const b = $("#toolsBtn"), src = document.querySelector(`#tools .tb[data-tool="${INK.tool}"] svg`), open = app.classList.contains("tools-on");
    const sig = INK.tool + (src ? src.outerHTML : "") + open + INK.color; if (sig === btnSig) return; btnSig = sig;
    b.replaceChildren(...(src ? [src.cloneNode(true)] : [])); b.setAttribute("aria-expanded", String(open)); b.style.setProperty("--ic", INK.color || "");
    b.dataset.tip = open ? "Fold the drawing tools away" : "Drawing tools: pointer, arrow, scribble, box, blur and colours";
  }

  /* ----- the list ----- */
  let loadedFor = null, loading = false, gone = false;
  async function load(force) {
    const v = S.info && S.info.video; if (!v || loading) return;
    if (!force && loadedFor === v) { paint(); return; }
    loading = true; if (loadedFor !== v) { FB.clips = []; list.innerHTML = ""; count.textContent = ""; sig = ""; }
    try {
      const d = await api("/api/footage"); gone = !d || !!d.error;
      const key = c => c.file + "|" + c.mtime + "|" + c.size, known = new Map(FB.clips.map(c => [key(c), c]));
      FB.clips = ((d && d.clips) || []).map(c => Object.assign(known.get(key(c)) || {}, c));   // the same clip stays the same object: the preview holds on to it
      FB.more = !!(d && d.more); FB.limit = d && d.limit; loadedFor = v;
    } catch { gone = true; }
    loading = false; paint();
  }
  FB.reload = () => load(true);
  // the project's files changed on disk (review.html asks every second or so): the list, the preview and the clips in use follow
  let missing = "";
  FB.sync = async () => {
    while (loading) await new Promise(r => setTimeout(r, 40));
    await load(true); if (gone) return false;
    if (pv && !FB.clips.includes(pv.c)) closePreview();
    if (hov && !hov.el.isConnected) hoverEnd();
    if (FB.more) return true;   // not the whole list, so nothing can be called missing
    const files = new Set(FB.clips.map(c => c.file));
    if (S.player && S.player.refresh) S.player.refresh(files);
    for (const [u, x] of live) if (x.lost ? files.has(x.file) : !files.has(x.file)) { kill(x); live.delete(u); }   // made again by tick()
    for (const [f, x] of strips) if (!files.has(f) || !(x.media || x.img)) strips.delete(f);
    const out = [...usedCount().keys()].filter(f => !files.has(f)), s = out.join("|");
    if (s && s !== missing) toast(out.length > 1 ? `${out.length} clips on the timeline aren't in this project any more. Put them back, or take them off the timeline.` : `${out[0].split("/").pop()} is on the timeline but isn't in this project any more. Put it back, or take it off the timeline.`, { kind: "warn", id: "footgone", ms: 9000 });
    missing = s; draw(); return true;
  };
  // going to the Hub: nothing here keeps playing, and the preview lets go of its file
  FB.quiet = () => { hoverEnd(); if (pv) closePreview(); };
  const usedCount = () => {
    const n = new Map(), add = f => n.set(f, (n.get(f) || 0) + 1);
    for (const s of segs()) { const k = srcN(s.in), m = k && mediaOf(k); if (m) add(m.file); }
    for (const it of sfxItems()) if (it.kind === "clip") add(it.file);
    return n;
  };
  let sig = "";
  function paint(force) {
    if (!FB.isOpen()) return;
    const q = find.value.trim().toLowerCase(), cs = FB.clips.filter(c => !q || (c.folder + "/" + c.name).toLowerCase().includes(q)), used = usedCount(), here = S.comp && S.comp.id;
    const s2 = JSON.stringify([q, here, cs.map(c => [c.file, c.mtime]), FB.more, gone]);
    if (force || s2 !== sig) {
      sig = s2; hoverEnd();
      // cards already drawn go back in as they are, so nothing flashes or scrolls when one file comes or goes
      const old = new Map([...list.querySelectorAll(".fc")].map(el => [el.dataset.f + "|" + el.dataset.m, el])), top = list.scrollTop, act = document.activeElement;
      count.textContent = FB.clips.length ? String(FB.clips.length) + (FB.more ? "+" : "") : "";
      if (!cs.length) {
        list.innerHTML = `<div class="none">${svg(IC.film, 1.6)}<br>${gone ? "Couldn't read this project's footage." : q ? `Nothing called “${esc(find.value.trim())}”.` : "No footage in this project yet.<br>Drop videos or pictures here."}${q || gone ? "" : `<br><button type="button" data-a="files">Choose files</button>`}</div>`;
      } else {
        const groups = new Map(); for (const c of cs) { const g = c.folder || ""; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(c); }
        const one = groups.size === 1 && !q;
        list.innerHTML = [...groups].map(([g, xs]) => `${one && !g ? "" : `<div class="fg" title="${esc(g || "Project folder")}">${esc(g ? g.replace(/\//g, " › ") : "Project folder")}</div>`}<div class="gr">${xs.map(c =>
          `<div class="fc" role="button" tabindex="0" data-f="${esc(c.file)}" data-m="${c.mtime}-${c.size}" aria-label="${esc(c.name)}"><div class="th"><img alt="" data-src="${esc(thumbUrl(c))}"><span class="d"></span><button type="button" class="plus" tabindex="-1" data-a="add" data-tip="Add at the playhead" aria-label="Add ${esc(c.name)} at the playhead">${svg(IC.add, 2.6)}</button></div><div class="nm" title="${esc(c.name)}">${esc(c.name)}</div></div>`).join("")}</div>`).join("")
          + (FB.more ? `<div class="none">Showing the first ${FB.limit}. Search looks through these only.</div>` : "");
        list.querySelectorAll(".fc").forEach(el => { const o = old.get(el.dataset.f + "|" + el.dataset.m); if (o) el.replaceWith(o); else see.observe(el); });
        list.scrollTop = top; if (act && act !== document.activeElement && list.contains(act)) act.focus({ preventScroll: true });
      }
    }
    list.querySelectorAll(".fc").forEach(el => {
      const c = byFile(el.dataset.f); if (!c) return;
      el.classList.toggle("on", FB.sel === c.file);
      const d = el.querySelector(".d"), txt = c.bad ? "can't read" : c.kind === "image" ? "picture" : c.dur ? mmss(c.dur) : ""; if (d.textContent !== txt) d.textContent = txt;
      const n = used.get(c.file) || 0, open = here === c.file, lab = open ? "Open now" : n ? (n > 1 ? "Used " + n + "×" : "Used") : "";
      let u = el.querySelector(".u"); if (lab && !u) { u = document.createElement("span"); u.className = "u"; el.querySelector(".th").appendChild(u); }
      if (u) { if (lab) { if (u.textContent !== lab) u.textContent = lab; } else u.remove(); }
    });
  }
  // thumbnails and lengths as they scroll into view, a few at a time
  const q = []; let busyN = 0;
  const see = new IntersectionObserver(es => {
    for (const e of es) if (e.isIntersecting) {
      see.unobserve(e.target); const im = e.target.querySelector("img[data-src]"), c = byFile(e.target.dataset.f);
      if (im) { im.onload = () => im.classList.add("ok"); im.src = im.dataset.src; im.removeAttribute("data-src"); }
      if (c && c.dur == null && !c.bad) q.push(c);
    }
    pump();
  }, { root: list, rootMargin: "160px 0px" });
  function pump() {
    while (busyN < 2 && q.length) { const c = q.shift(); busyN++; info(c).finally(() => { busyN--; paint(); pump(); }); }
  }
  async function info(c) {   // length, size and sound of a clip (asked for once)
    if (c.w || c.bad) return c;
    if (!c._ask) c._ask = api("/api/footage/info?file=" + encodeURIComponent(c.file)).then(d => { if (d && !d.error) { delete d.file; Object.assign(c, d); } else c.bad = true; }).catch(() => {}).finally(() => { c._ask = null; });
    await c._ask; return c;
  }
  find.addEventListener("input", () => paint());
  find.addEventListener("keydown", e => { if (e.key === "Escape") { e.stopPropagation(); if (find.value) { find.value = ""; paint(); } else find.blur(); } });

  /* ----- resting on a card plays it, muted ----- */
  let hov = null;
  function hoverEnd() { if (!hov) return; clearTimeout(hov.t); if (hov.v) { hov.v.pause(); hov.v.removeAttribute("src"); hov.v.load(); hov.v.remove(); } hov = null; }
  list.addEventListener("pointerover", e => {
    const el = e.target.closest(".fc"); if (!el || (hov && hov.el === el)) return;
    hoverEnd(); const c = byFile(el.dataset.f); if (!c || c.kind === "image" || c.bad || drag || reduce.matches) return;
    hov = { el, t: setTimeout(() => {
      const v = document.createElement("video"); v.muted = true; v.loop = true; v.playsInline = true; v.src = fileUrl(c.file); v.style.opacity = "0";
      v.addEventListener("playing", () => { v.style.opacity = ""; }, { once: true });
      el.querySelector(".th").insertBefore(v, el.querySelector(".d")); hov.v = v; v.play().catch(() => {});
    }, 260) };
  });
  list.addEventListener("pointerleave", hoverEnd); list.addEventListener("scroll", hoverEnd, { passive: true });

  /* ----- the preview: watch it, mark the part you want ----- */
  let pv = null;   // { c, el, a, b }
  function closePreview() { if (pv && pv.el.pause) { pv.el.pause(); pv.el.removeAttribute("src"); pv.el.load(); } pv = null; FB.sel = null; pane.classList.remove("on"); pane.innerHTML = ""; paint(); }
  async function preview(c, play) {
    if (pv && pv.c === c) { if (play !== false) pvPlay(); return; }
    if (pv) closePreview();
    hoverEnd(); FB.sel = c.file; paint(); await info(c); if (FB.sel !== c.file || document.body.classList.contains("hub-on")) return;   // another one was picked, or the Hub opened, meanwhile
    const img = c.kind === "image", el = document.createElement(img ? "img" : "video"); if (!img) { el.playsInline = true; el.preload = "auto"; }
    pv = { c, el, a: 0, b: img ? IMG_LEN : c.dur || 0 };
    pane.innerHTML = `<div class="pv"></div>
      <div class="pb" ${img ? "hidden" : ""}><button type="button" class="ic" data-a="play" aria-label="Play or pause">${svg(IC.play)}</button>
        <div class="pr" data-tip="Drag the ends to pick the part you want"><div class="bar"></div><div class="sel"></div><div class="h" data-h="a"></div><div class="h" data-h="b"></div><div class="p"></div></div><span class="tm"></span></div>
      <div class="pi" title="${esc(c.file)}"><b>${esc(c.name)}</b><span class="ps"></span></div>
      <div class="pa"><button type="button" class="go p" data-a="insert" data-tip="Cut it into the main footage at the playhead">Add at playhead</button><button type="button" class="go" data-a="ontop" data-tip="Play it over the main footage from the playhead">Put on top</button></div>`;
    pane.querySelector(".pv").append(el, xb()); el.src = fileUrl(c.file); pane.classList.add("on");
    el.addEventListener("error", () => { if (!pv || pv.el !== el || !el.getAttribute("src")) return; pane.querySelector(".pv").insertAdjacentHTML("beforeend", `<div class="bad">This browser can't play this file. You can still add it: it exports fine.</div>`); });
    if (!img) { el.addEventListener("play", () => { pvPaint(); CLOCK.wake(100); }); el.addEventListener("pause", pvPaint); }
    if (!img && play !== false) { pause(); el.play().catch(() => {}); }
    pvPaint();
    const card = list.querySelector(".fc.on"); if (card) card.scrollIntoView({ block: "nearest" });
  }
  function xb() { const b = document.createElement("button"); b.type = "button"; b.className = "px"; b.dataset.a = "pvx"; b.dataset.tip = "Close the preview (Esc)"; b.setAttribute("aria-label", "Close the preview"); b.innerHTML = svg(IC.x, 2.4); return b; }
  function pvPlay() { if (!pv || !pv.el.pause) return; const v = pv.el; if (v.paused) { pause(); if (v.currentTime >= pv.b - 0.05 || v.currentTime < pv.a - 0.05) v.currentTime = pv.a; v.play().catch(() => {}); } else v.pause(); }
  function pvPaint() {
    if (!pv) return; const { c, el, a, b } = pv, D = c.dur || 0;
    pane.querySelector(".ps").textContent = [c.w ? `${c.w}×${c.h}` : "", c.kind === "image" ? "picture" : c.audio ? "" : "no sound", c.kind !== "image" && (a > 0.01 || b < D - 0.01) ? `${(b - a).toFixed(1)} s picked` : ""].filter(Boolean).join(" · ");
    if (c.kind === "image" || !D) return;
    const pc = t => Math.max(0, Math.min(100, t / D * 100)) + "%", r = pane.querySelector(".pr");
    r.querySelector(".sel").style.left = pc(a); r.querySelector(".sel").style.width = (b - a) / D * 100 + "%";
    r.querySelector('[data-h="a"]').style.left = pc(a); r.querySelector('[data-h="b"]').style.left = pc(b); r.querySelector(".p").style.left = pc(el.currentTime || 0);
    pane.querySelector(".tm").textContent = `${mmss(el.currentTime)} / ${mmss(D)}`;
    const btn = pane.querySelector('[data-a="play"]'), k = el.paused ? "play" : "pause"; if (btn.dataset.k !== k) { btn.dataset.k = k; btn.innerHTML = svg(IC[k]); }
  }
  pane.addEventListener("pointerdown", e => {
    const r = e.target.closest(".pr");
    if (r && pv && pv.c.dur) {   // the two ends, or the playhead
      e.preventDefault(); const h = e.target.closest(".h"), D = pv.c.dur, me = pv, was = !pv.el.paused; pv.el.pause();
      const at = ev => { const b = r.getBoundingClientRect(); return Math.max(0, Math.min(1, (ev.clientX - b.left) / b.width)) * D; };
      const mv = ev => {
        if (pv !== me) return; let t = at(ev);
        if (h && h.dataset.h === "a") t = pv.a = Math.min(t, pv.b - 0.1); else if (h) t = pv.b = Math.max(t, pv.a + 0.1);
        pv.a = Math.max(0, pv.a); pv.b = Math.min(D, pv.b); pv.el.currentTime = Math.max(0, Math.min(D - 0.01, t)); pvPaint();
      };
      const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); if (was && !h && pv === me) pv.el.play().catch(() => {}); };
      mv(e); addEventListener("pointermove", mv); addEventListener("pointerup", up); addEventListener("pointercancel", up); return;
    }
    if (e.target.closest(".pv") && pv && !e.target.closest("button")) startDrag(e, pv.c);
  });
  pane.addEventListener("click", e => {
    const b = e.target.closest("[data-a]"); if (!pv) return;
    if (!b) { if (e.target.closest(".pv") && !dragged) pvPlay(); return; }
    if (b.dataset.a === "play") pvPlay();
    else if (b.dataset.a === "pvx") closePreview();
    else if (b.dataset.a === "insert") FB.insert(pv.c, nowE()); else if (b.dataset.a === "ontop") FB.onTop(pv.c, nowE());
  });
  root.addEventListener("click", e => {
    const b = e.target.closest("[data-a]"), k = b && b.dataset.a;
    if (k === "files") pickIn.click(); else if (k === "close") FB.setOpen(false);
  });
  list.addEventListener("click", e => {
    const el = e.target.closest(".fc"); if (!el || dragged) return; const c = byFile(el.dataset.f); if (!c) return;
    if (e.target.closest('[data-a="add"]')) FB.insert(c, nowE()); else preview(c);
  });
  root.addEventListener("keydown", e => {
    const el = e.target.closest(".fc");
    if (e.key === "Escape" && pv) { e.stopPropagation(); closePreview(); return; }
    if (!el || e.target !== el) return; const c = byFile(el.dataset.f);
    if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); FB.insert(c, nowE()); }
    else if (e.key === " ") { e.preventDefault(); e.stopPropagation(); preview(c); }
    else if (e.key.startsWith("Arrow")) {
      const all = [...list.querySelectorAll(".fc")], i = all.indexOf(el), to = all[i + ({ ArrowRight: 1, ArrowLeft: -1, ArrowDown: 2, ArrowUp: -2 }[e.key] || 0)];
      e.preventDefault(); e.stopPropagation(); if (to) to.focus();
    }
  });

  // right-click: show it in Finder, move it to another project, or delete it (hub.js has the menu)
  const clipMenu = (e, c) => {
    if (!c || !window.CutnoteHub || !S.info || !S.info.project) return; e.preventDefault(); e.stopPropagation(); hoverEnd();
    CutnoteHub.clipMenu(e, { project: S.info.project, file: c.file, name: c.name, img: thumbUrl(c), open: !!S.comp && S.comp.id === c.file, used: usedCount().get(c.file) || 0, before: () => { if (pv && pv.c.file === c.file) closePreview(); } }, () => syncFiles(true));
  };
  list.addEventListener("contextmenu", e => { const el = e.target.closest(".fc"); if (el) clipMenu(e, byFile(el.dataset.f)); });
  pane.addEventListener("contextmenu", e => { if (pv && e.target.closest(".pv, .pi")) clipMenu(e, pv.c); });

  /* ----- putting a clip on the timeline ----- */
  // the part picked in the preview, or all of it
  const part = c => pv && pv.c === c && c.kind !== "image" ? [pv.a, Math.min(pv.b, c.dur)] : [0, c.kind === "image" ? IMG_LEN : c.dur];
  async function ready(c) {
    if (!canEdit()) return false;
    await info(c);
    if (c.bad || !c.w || (c.kind !== "image" && !(c.dur > 0))) { toast(`Couldn't read ${c.name}`, { kind: "warn" }); return false; }
    if (!(progDur() > 0)) { toast("The video hasn't loaded yet"); return false; }
    return true;
  }
  const stopPreview = () => { if (pv && pv.el.pause) pv.el.pause(); };
  FB.insert = async (c, E) => {   // cut it into the main footage
    if (!await ready(c)) return; stopPreview(); if (S.playing) pause();
    const [a, b] = part(c); E = Math.max(0, Math.min(progDur(), E));
    tlBegin(); const keep = holdPlaces(), n = newMedia({ file: c.file, name: c.name, dur: c.dur, w: c.w, h: c.h, audio: c.audio, img: c.kind === "image" }), ss = clone(segs()), i = openAt(ss, E);
    ss.splice(i, 0, { in: +(srcLo(n) + a).toFixed(4), out: +(srcLo(n) + b).toFixed(4) });
    S.ed = Object.assign(S.ed || { clips: {} }, { segments: ss }); restorePlaces(keep);
    TL.playSeg = null; TL.sel = { kind: "seg", i }; FE.sel = null; tlCommit(); seekE(segStarts()[i] + 1e-3); mainFx(true); reveal(segStarts()[i], b - a);
    toast(`Added ${c.name} to the footage at ${fmt(segStarts()[i])}`, { kind: "ok" });
  };
  // the box a clip fills: all of it showing ("fit"), or the whole frame covered ("fill")
  FB.box = (w, h, how) => {
    if (how === "fill" || !w || !h) return { x: 0, y: 0, w: 1, h: 1 };
    const r = (w / h) / (S.W / S.H), bw = r >= 1 ? 1 : r, bh = r >= 1 ? 1 / r : 1;
    return Math.abs(r - 1) < 0.02 ? { x: 0, y: 0, w: 1, h: 1 } : { x: r5((1 - bw) / 2), y: r5((1 - bh) / 2), w: r5(bw), h: r5(bh) };
  };
  const r5 = v => Math.round(v * 1e4) / 1e4;
  const topRow = (P, dur, not) => {
    for (let r = 0; r < 6; r++) if (!sfxItems().some(it => it.kind === "clip" && it !== not && (it.row || 0) === r && P < toE(it.start) + it.dur - 1e-3 && P + dur > toE(it.start) + 1e-3)) return r;
    return 0;
  };
  FB.onTop = async (c, E, row) => {   // play it over the footage
    if (!await ready(c)) return; stopPreview(); if (S.playing) pause();
    const img = c.kind === "image", [a, b] = part(c), D = progDur(); E = Math.max(0, Math.min(Math.max(0, D - 0.1), E));
    const dur = +Math.max(0.05, Math.min(b - a, D - E)).toFixed(4);
    const clash = row != null && sfxItems().some(it => it.kind === "clip" && (it.row || 0) === row && E < toE(it.start) + it.dur - 1e-3 && E + dur > toE(it.start) + 1e-3);
    const it = Object.assign({ u: Math.random().toString(36).slice(2, 10), kind: "clip", id: c.name, name: c.name, file: c.file, start: +toS(E).toFixed(4), dur, len: img ? STILL_LEN : +c.dur.toFixed(4), off: +a.toFixed(4), vol: 1,
      row: row == null || clash ? topRow(E, dur) : row, ar: r5(c.w / c.h) }, FB.box(c.w, c.h, "fit"));
    if (img) it.img = true; if (c.audio) it.audio = true;
    tlBegin(); S.ed = S.ed || { segments: null, clips: {} }; S.ed.sfx = S.ed.sfx || []; S.ed.sfx.push(it);
    TL.sel = { kind: "clip", key: "sfx:" + it.u }; FE.sel = null; tlCommit(); seekE(E + 1e-3); reveal(E, dur);
    toast(`${c.name} plays on top from ${fmt(E)}${dur < b - a - 0.05 ? ", up to the end of the video" : ""}`, { kind: "ok" });
  };
  function reveal(E, len) { if (E < S.view.start || E + Math.min(len, S.view.len * .3) > S.view.start + S.view.len) { S.view.start = Math.max(0, Math.min(Math.max(0, progDur() - S.view.len), E - S.view.len * .2)); S.follow = false; draw(); } }

  /* ----- dragging one onto the timeline or the video ----- */
  let drag = null, dragged = false;
  function target(ev) {
    const tl = $("#tl").getBoundingClientRect(), tw = $("#tlwrap").getBoundingClientRect(), fr = $("#frame").getBoundingClientRect(), x = ev.clientX, y = ev.clientY;
    if (x >= tl.left && x <= tl.right && y >= Math.max(tl.top, tw.top) && y <= Math.min(tl.bottom, tw.bottom)) {
      const oy = y - tl.top, g = (TL.geom || []).find(g => oy >= g.y - 1 && oy < g.y + g.h + 2), main = g && (g.ln.type === "prog" || g.ln.type === "wave");
      let E = Math.max(0, Math.min(progDur(), T(Math.max(G, x - tl.left)))); E = snapE(E).E;
      if (main) return { kind: "main", E, label: "cuts into the footage at " + fmt(E) };
      return { kind: "top", E, row: g && g.ln.type === "top" ? g.ln.row : null, label: "on top from " + fmt(E) };
    }
    if (x >= fr.left && x <= fr.right && y >= fr.top && y <= fr.bottom) return { kind: "frame", E: nowE(), row: null, label: "on top, at the playhead" };
    return null;
  }
  function startDrag(e, c) {
    if (e.button !== 0) return;
    const x0 = e.clientX, y0 = e.clientY; dragged = false; let last = null;
    const mv = ev => {
      if (!drag) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
        drag = { c }; dragged = true; hoverEnd(); info(c); getSelection().removeAllRanges(); document.body.classList.add("foot-drag"); document.body.style.cursor = "grabbing";
        ghost.innerHTML = `<img alt="" src="${esc(thumbUrl(c))}"><span><b></b><small></small></span>`; ghost.querySelector("b").textContent = c.name.length > 34 ? c.name.slice(0, 32) + "…" : c.name;
        TL.topDrop = true; layoutLanes();
        if (!$("#footDrop")) $("#frame").insertAdjacentHTML("beforeend", `<div id="footDrop"><span>Drop to play it on top here</span></div>`);
      }
      last = target(ev);
      ghost.style.display = "flex"; ghost.style.left = Math.min(innerWidth - ghost.offsetWidth - 24, ev.clientX) + "px"; ghost.style.top = Math.min(innerHeight - ghost.offsetHeight - 20, ev.clientY) + "px";
      ghost.classList.toggle("bad", !last); ghost.querySelector("small").textContent = last ? last.label : "Drag it to the timeline or the video";
      $("#frame").classList.toggle("foot-over", !!last && last.kind === "frame");
      TL.dropE = last && last.kind !== "frame" ? last.E : null; TL.dropMain = !!last && last.kind === "main"; draw();
    };
    const up = ev => {
      removeEventListener("pointermove", mv); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); removeEventListener("keydown", esck, true);
      const on = drag, tg = on && ev.type === "pointerup" ? target(ev) : null; drag = null; ghost.style.display = "none"; document.body.style.cursor = ""; document.body.classList.remove("foot-drag"); $("#frame").classList.remove("foot-over");
      TL.dropE = null; TL.dropMain = false;
      if (on) { TL.topDrop = false; layoutLanes(); draw(); if (tg) tg.kind === "main" ? FB.insert(c, tg.E) : FB.onTop(c, tg.E, tg.row); }
      setTimeout(() => { dragged = false; }, 0);
    };
    const esck = ev => { if (ev.key === "Escape" && drag) { ev.preventDefault(); ev.stopPropagation(); up({ type: "cancel" }); } };
    addEventListener("pointermove", mv); addEventListener("pointerup", up); addEventListener("pointercancel", up); addEventListener("keydown", esck, true);
  }
  list.addEventListener("pointerdown", e => { const el = e.target.closest(".fc"); if (!el || e.target.closest("button")) return; const c = byFile(el.dataset.f); if (c) startDrag(e, c); });
  list.addEventListener("dragstart", e => e.preventDefault());

  /* ----- adding files from the computer ----- */
  const OKEXT = /\.(mp4|mov|m4v|webm|png|jpe?g|webp)$/i;
  let upN = 0;
  function put(f, onp) {
    return new Promise((res, rej) => {
      const x = new XMLHttpRequest(); x.open("POST", "/api/footage/upload?name=" + encodeURIComponent(f.name));
      x.setRequestHeader("X-Cutnote", "1"); x.setRequestHeader("X-Cutnote-Project", S.info.project || ""); x.setRequestHeader("Content-Type", "application/octet-stream");
      x.upload.onprogress = e => e.lengthComputable && onp(e.loaded / e.total);
      x.onload = () => x.status < 300 ? res() : rej(new Error(x.responseText)); x.onerror = () => rej(new Error("upload failed")); x.send(f);
    });
  }
  async function addFiles(files) {
    const ok = files.filter(f => OKEXT.test(f.name)), no = files.length - ok.length;
    if (!ok.length) { toast("Those aren't videos or pictures Cutnote can use", { kind: "warn" }); return; }
    if (upN) { toast("Still copying the last files in"); return; }
    FB.setOpen(true); let bad = 0; upN = ok.length;
    for (let i = 0; i < ok.length; i++) {
      const say = p => toast(`Copying ${ok.length > 1 ? `${i + 1} of ${ok.length}` : ok[i].name}: ${Math.round(p * 100)}%`, { id: "footup", ms: 60000 });
      say(0); try { await put(ok[i], say); } catch { bad++; }
    }
    upN = 0; await load(true);
    toast(bad ? `${bad} of ${ok.length} didn't copy: try again` : `Added ${ok.length === 1 ? ok[0].name : ok.length + " files"} to this project${no ? ` (${no} skipped: not a video or picture)` : ""}`, { id: "footup", kind: bad ? "error" : "ok", ms: 4000 });
  }
  pickIn.addEventListener("change", () => { const fs = [...pickIn.files]; pickIn.value = ""; if (fs.length) addFiles(fs); });
  const hasFiles = e => e.dataTransfer && [...e.dataTransfer.types].includes("Files") && !document.body.classList.contains("hub-on") && S.info && S.info.project;
  let offT = 0;
  addEventListener("dragover", e => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; if (!FB.isOpen()) FB.setOpen(true); document.body.classList.add("foot-files"); clearTimeout(offT); offT = setTimeout(() => document.body.classList.remove("foot-files"), 260); });
  addEventListener("drop", e => { if (!hasFiles(e)) return; e.preventDefault(); clearTimeout(offT); document.body.classList.remove("foot-files"); addFiles([...e.dataTransfer.files]); });

  /* ---------- clips on top, live over the player ---------- */
  const layer = document.createElement("div"); layer.id = "topLayer";
  const box = document.createElement("div"); box.id = "topSel"; box.innerHTML = "<i></i><i></i><i></i><i></i><b></b>";
  const live = new Map();   // u -> { el, file }
  // the corner squares take the press themselves: on a clip as wide as the frame they sit half outside it
  box.addEventListener("pointerdown", e => {
    const i = [...box.querySelectorAll("i")].indexOf(e.target), it = selTop(); if (i < 0 || !it) return;
    if (!FB.down(e, at(e), i)) return;
    e.preventDefault(); e.stopPropagation(); ink.setPointerCapture(e.pointerId);
  });
  const tops = () => sfxItems().filter(it => it.kind === "clip");
  const isOn = (it, E) => { const P = toE(it.start); return E >= P - 1e-3 && E < P + it.dur - 1e-3; };
  const selTop = () => { const s = TL.sel; return s && s.kind === "clip" && s.key.startsWith("sfx:") ? tops().find(it => "sfx:" + it.u === s.key) || null : null; };
  const kill = x => { try { if (x.el.pause) x.el.pause(); x.el.removeAttribute("src"); if (x.el.load) x.el.load(); } catch {} x.el.remove(); };
  FB.top = {
    // the element showing this clip now (Save this frame reads it)
    el: it => { const x = live.get(it.u); return x && x.el.classList.contains("on") ? x.el : null; },
    set: (it, patch) => { for (const [k, v] of Object.entries(patch)) { if (v == null || v === false) { if (k === "vol") it.vol = 1; else delete it[k]; } else it[k] = v; } draw(); },
  };
  let topSig = "";
  function tick() {
    const fr = $("#frame"), its = S.comp ? tops() : [];
    if (ink.parentNode !== fr) return;   // nothing loaded yet
    if (layer.parentNode !== fr) { fr.insertBefore(layer, ink); fr.appendChild(box); }
    if (!its.length) { if (live.size) { for (const x of live.values()) kill(x); live.clear(); } if (topSig) { box.style.display = "none"; topSig = ""; } return; }
    const E = nowE(typeof liveT === "function" ? liveT() : S.t), run = S.playing && !S.drive && !(TL.drag && TL.drag.kind !== "click"), keep = new Set();
    for (const it of its) {
      const P = toE(it.start), on = isOn(it, E), sw = swOf("sfx:" + it.u), near = E > P - 2 * Math.max(1, S.rate) && E < P + it.dur + 1;
      let x = live.get(it.u);
      if (!near) { continue; }
      keep.add(it.u);
      if (x && x.file !== it.file) { kill(x); x = null; }
      if (!x) {
        const el = document.createElement(it.img ? "img" : "video"); el.draggable = false; if (!it.img) { el.playsInline = true; el.preload = "auto"; el.muted = true; }
        el.src = fileUrl(it.file); layer.appendChild(el); x = { el, file: it.file }; live.set(it.u, x);
        el.addEventListener("error", () => { if (el.getAttribute("src")) x.lost = true; });   // x: this one, whatever is made after it
      }
      const el = x.el, show = on && !sw.hide, local = Math.max(0, E - P), sp = it.sp > 0 ? it.sp : 1;
      let fa = 1; if (it.fadeIn > 0) fa = Math.min(fa, local / it.fadeIn); if (it.fadeOut > 0) fa = Math.min(fa, (it.dur - local) / it.fadeOut); fa = Math.max(0, Math.min(1, fa));
      const css = `left:${it.x * 100}%;top:${it.y * 100}%;width:${it.w * 100}%;height:${it.h * 100}%;z-index:${10 - (it.row || 0)};opacity:${((it.op == null ? 1 : it.op) * fa).toFixed(3)};` +
        (it.flipH || it.flipV ? `transform:scale(${it.flipH ? -1 : 1},${it.flipV ? -1 : 1});` : "") + (it.crop ? `clip-path:${insetFor(it.crop, it.flipH, it.flipV)};` : "");
      if (x.css !== css) { x.css = css; el.style.cssText = css; }
      if (el.classList.contains("on") !== show) el.classList.toggle("on", show);
      if (it.img) continue;
      const want = Math.min(Math.max(0, it.len - 0.001), (it.off || 0) + local * sp), quiet = !on || !it.audio || it.mute || sw.mute || sw.hide, vol = Math.max(0, Math.min(1, (it.vol == null ? 1 : it.vol) * fa));
      if (el.muted !== !!quiet) el.muted = !!quiet; if (Math.abs(el.volume - vol) > 1e-3) el.volume = vol;
      const r = Math.max(0.0625, Math.min(16, S.rate * sp)); if (Math.abs(el.playbackRate - r) > 1e-3) el.playbackRate = r;
      if (on && run) { if (el.paused && !el.ended) { if (Math.abs(el.currentTime - want) > 0.08) el.currentTime = want; el.play().catch(() => {}); } else if (!el.seeking && Math.abs(el.currentTime - want) > 0.3 * Math.max(1, r)) el.currentTime = want; }
      else { if (!el.paused) el.pause(); if (!el.seeking && Math.abs(el.currentTime - want) > 0.02) el.currentTime = want; }
    }
    for (const [u, x] of live) if (!keep.has(u)) { kill(x); live.delete(u); }
    // the box round the picked one
    const it = selTop(), vis = it && INK.tool === "select" && isOn(it, nowE()) && !swOf("sfx:" + it.u).hide, W = ink.clientWidth, H = ink.clientHeight;
    const s2 = vis ? [it.x, it.y, it.w, it.h, W, H, it.name].join() : "-";
    if (s2 !== topSig) { topSig = s2; if (!vis) box.style.display = "none"; else { box.style.cssText = `display:block;left:${it.x * W}px;top:${it.y * H}px;width:${it.w * W}px;height:${it.h * H}px`; box.classList.toggle("in", it.y * H < 26); box.lastChild.textContent = it.name;
      box.querySelectorAll("i").forEach((h, n) => { h.style.left = Math.max(5, Math.min(W - 5, (it.x + it.w * HD[n][0]) * W)) - it.x * W - 4.5 + "px"; h.style.top = Math.max(5, Math.min(H - 5, (it.y + it.h * HD[n][1]) * H)) - it.y * H - 4.5 + "px"; }); } }   // always whole and in reach, even when the clip runs past the frame
  }

  /* ----- picking, moving and resizing them on the frame ----- */
  const HD = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const at = e => { const r = ink.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };   // not held inside the frame: a clip can be bigger than it
  const corner = (it, p) => { const W = ink.clientWidth, H = ink.clientHeight; return HD.findIndex(([a, b]) => Math.abs(p[0] - it.x - it.w * a) * W <= 10 && Math.abs(p[1] - it.y - it.h * b) * H <= 10); };
  const inside = (it, p) => { const c = it.crop || {}; return p[0] >= it.x + it.w * (c.l || 0) && p[0] <= it.x + it.w * (1 - (c.r || 0)) && p[1] >= it.y + it.h * (c.t || 0) && p[1] <= it.y + it.h * (1 - (c.b || 0)); };
  function hit(p) {
    const E = nowE(), vis = tops().filter(it => isOn(it, E) && !swOf("sfx:" + it.u).hide), sel = selTop();
    if (sel && vis.includes(sel)) { const k = corner(sel, p); if (k >= 0) return { it: sel, k }; }
    const best = vis.filter(it => inside(it, p)).sort((a, b) => (a.row || 0) - (b.row || 0))[0]; return best ? { it: best, k: -1 } : null;
  }
  const ownSeg = () => { const i = curSegI(), s = segs()[i]; return s && srcN(s.in) && srcN(S.t) ? i : -1; };
  let fd = null;
  FB.down = (e, p, k) => {
    if (e.button !== 0 || !S.comp || !(S.comp.kind === "code" || S.info.layout === "folder")) return false;
    const h = k != null ? { it: selTop(), k } : hit(p); p = at(e);
    if (h) {
      TL.sel = { kind: "clip", key: "sfx:" + h.it.u }; FE.sel = null; INK.sel = null; libUnpick(); if (S.playing) pause(); draw();
      fd = { u: h.it.u, k: h.k, p, o: { x: h.it.x, y: h.it.y, w: h.it.w, h: h.it.h } };
    } else {
      const i = ownSeg(); if (i < 0) return false;   // an added piece of footage: pick it, drag to move it in the frame
      TL.sel = { kind: "seg", i }; FE.sel = null; INK.sel = null; libUnpick(); if (S.playing) pause(); draw();
      fd = { seg: i, p, o: Object.assign({ dx: 0, dy: 0 }, segs()[i].tf || {}) };
    }
    TL.drag = { kind: "frame" }; return true;
  };
  FB.move = (e, p) => {
    if (!fd) return false; p = at(e);
    const W = ink.clientWidth, H = ink.clientHeight; let dx = p[0] - fd.p[0], dy = p[1] - fd.p[1];
    if (!fd.on) { if (Math.hypot(dx * W, dy * H) < 3) return true; tlBegin(); fd.on = true; }
    if (e.shiftKey && !(fd.k >= 0)) { if (Math.abs(dx * W) > Math.abs(dy * H)) dy = 0; else dx = 0; }
    if (fd.seg != null) {
      const ss = clone(segs()), s = ss[fd.seg], q = Object.assign({}, fd.o, { dx: Math.round(fd.o.dx + dx * S.W), dy: Math.round(fd.o.dy + dy * S.H) });
      if (!q.dx) delete q.dx; if (!q.dy) delete q.dy; if (Object.keys(q).length) s.tf = q; else delete s.tf;
      S.ed = Object.assign(S.ed || { clips: {} }, { segments: ss }); mainFx(true); return true;
    }
    const it = tops().find(x => x.u === fd.u); if (!it) { fd = null; TL.drag = null; return true; }
    const o = fd.o, r = ink.getBoundingClientRect();
    if (fd.k < 0) {
      const sn = CutSnap.move({ left: r.left + (o.x + dx) * W, top: r.top + (o.y + dy) * H, width: o.w * W, height: o.h * H }, e, {});
      it.x = r5(o.x + dx + sn.dx / W); it.y = r5(o.y + dy + sn.dy / H);
    } else {   // a corner: keeps its shape, the opposite corner stays put
      const [a, b] = HD[fd.k], fx = o.x + (a ? 0 : o.w), fy = o.y + (b ? 0 : o.h);
      const px = o.x + a * o.w + dx, py = o.y + b * o.h + dy; let k = Math.max((a ? px - fx : fx - px) / o.w, (b ? py - fy : fy - py) / o.h); k = Math.max(0.04 / Math.min(o.w, o.h), Math.min(8 / Math.max(o.w, o.h), k));
      if (!e.altKey) for (const full of [1 / o.w, 1 / o.h]) if (Math.abs(k - full) * o.w * W < 7) { k = full; break; }   // clicks into the full width or height
      it.w = r5(o.w * k); it.h = r5(o.h * k); it.x = r5(a ? fx : fx - o.w * k); it.y = r5(b ? fy : fy - o.h * k);
    }
    return true;
  };
  FB.up = () => { if (!fd) return false; const d = fd; fd = null; TL.drag = null; CutSnap.hide(); if (d.on) tlCommit(); return true; };
  FB.cursor = (e, p) => { const h = hit(p); return h ? (h.k < 0 ? "move" : h.k % 2 ? "nesw-resize" : "nwse-resize") : ownSeg() >= 0 ? "move" : null; };

  /* ----- a block's own frames on the timeline (timeline.js draws them) ----- */
  const strips = new Map();
  FB.strip = it => {
    let x = strips.get(it.file); if (x) return x;
    x = { media: null, img: null }; strips.set(it.file, x);
    const pic = src => { const im = new Image(); im.onload = () => { x.img = im; draw(); }; im.src = src; };
    if (it.img) pic(fileUrl(it.file)); else api("/api/footage/media?file=" + encodeURIComponent(it.file)).then(d => { if (d && !d.error) { x.media = d; if (d.strip) pic(d.strip.url); } }).catch(() => {});
    return x;
  };

  /* ----- every frame: the clips on top; a few times a second: the list, the folded button ----- */
  let slow = 0, lastOk = 0;
  let said = false;
  CLOCK.on(now => {
    try {
      tick(); if (S.player && S.player.unstick && !S.drive) S.player.unstick();
      const n = srcN(S.t); if (!n || segs().some(s => srcN(s.in) === n)) lastOk = S.comp ? nowE() : 0; else if (!TL.drag && S.comp) { TL.playSeg = null; seekE(Math.min(lastOk, progDur())); }   // the clip under the playhead was undone or removed
      if (now - slow > 300) {
        slow = now; if (FB.isOpen()) { if (loadedFor !== (S.info && S.info.video)) load(); else paint(); paintToolsBtn(); }
        else if (btnSig) btnSig = "";
      }
      if (pv && pv.el.pause && !pv.el.paused) { if (pv.el.currentTime >= pv.b - 0.02 && pv.b < pv.c.dur - 0.03) { pv.el.pause(); pv.el.currentTime = pv.b; } if (S.playing) pv.el.pause(); pvPaint(); CLOCK.wake(100); }   // keep every frame while it plays, or it runs past its out point
    } catch (e) { if (!said) { said = true; console.error("footage", e); } }
  });
  try { if (localStorage.getItem("cutnote:foot") === "on") FB.setOpen(true, true); } catch {}
})();
