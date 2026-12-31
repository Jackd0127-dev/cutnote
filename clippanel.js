/* Cutnote's type icons: one glyph per kind of piece (footage, b-roll, overlay, caption, sound, blur, music…) drawn on a
   tile tinted with that track's colour. The clip panel and the edits panel both use them. */
window.CnIcons = (() => {
  const paths = {
    seg: '<rect x="3" y="5" width="18" height="14" rx="3.2"/><path d="M10.3 9.3v5.4l4.5-2.7z" fill="currentColor" stroke-width="1.4"/><path d="M6.6 8.2v0M6.6 12v0M6.6 15.8v0M17.4 8.2v0M17.4 12v0M17.4 15.8v0" stroke-width="2.3"/>',
    broll: '<rect x="2.8" y="7" width="13.2" height="10.6" rx="2.8"/><path d="M16 10.6l4.1-2.3c.4-.2.9.1.9.5v6.6c0 .5-.5.7-.9.5L16 13.6"/><path d="M6 4.4h7.2" opacity=".55"/>',
    overlay: '<path d="M12 3.6l8.6 4.5L12 12.6 3.4 8.1z"/><path d="M3.4 12.2l8.6 4.5 8.6-4.5" opacity=".7"/><path d="M3.4 16.1l8.6 4.4 8.6-4.4" opacity=".4"/>',
    caption: '<path d="M4 6.6A2.6 2.6 0 0 1 6.6 4h10.8A2.6 2.6 0 0 1 20 6.6v6.8a2.6 2.6 0 0 1-2.6 2.6H11.2l-4.4 3.7V16h-.2A2.6 2.6 0 0 1 4 13.4z"/><path d="M8 8.9h8M8 11.9h5"/>',
    audio: '<path d="M4 10.2v3.6M8 7v10M12 4.2v15.6M16 8.2v7.6M20 10.8v2.4"/>',
    blur: '<circle cx="12" cy="12" r="8.2" stroke-dasharray="2.1 2.5"/><circle cx="12" cy="12" r="3.4" fill="currentColor" opacity=".5" stroke="none"/>',
    music: '<path d="M9 17.6V6.4l10-2.4v11.4"/><circle cx="6.6" cy="17.6" r="2.5"/><circle cx="16.6" cy="15.4" r="2.5"/>',
    sfx: '<path d="M4 9.6h3.1l4.6-3.9v12.6l-4.6-3.9H4z"/><path d="M15.4 9.2a4 4 0 0 1 0 5.6M18.2 6.6a7.6 7.6 0 0 1 0 10.8"/>',
    ext: '<path d="M3.5 12h2.2M7.6 8.4v7.2M11.4 5.6v12.8M15.2 9.2v5.6"/><path d="M18.2 9.5l2.6 2.5-2.6 2.5"/>',
    cut: '<circle cx="6.4" cy="7" r="2.6"/><circle cx="6.4" cy="17" r="2.6"/><path d="M8.5 8.5L19.5 17M8.5 15.5L19.5 7"/>',
    move: '<path d="M3.8 12h16.4M7.4 8.4L3.8 12l3.6 3.6M16.6 8.4l3.6 3.6-3.6 3.6"/>',
    speed: '<path d="M4.4 16.4a8 8 0 1 1 15.2 0"/><path d="M12 13.4l4-4.4"/><circle cx="12" cy="13.6" r="1.4" fill="currentColor"/>',
    frame: '<path d="M7 3.4v13.6h13.6M3.4 7H17v13.6"/>',
    hide: '<path d="M3 12s3.3-6 9-6 9 6 9 6-3.3 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.6"/><path d="M4 20L20 4"/>',
    format: '<rect x="5.2" y="3.4" width="13.6" height="17.2" rx="2.6"/><path d="M8.6 9h6.8v6H8.6z" stroke-dasharray="2 1.6"/>',
  };
  const tint = { seg: "--accent", broll: "--video", overlay: "--other", caption: "--remember", audio: "--audio", blur: "--blur", music: "--music",
    sfx: "--sfx", ext: "--audio", cut: "--chg-cut", move: "--chg-timing", speed: "--chg-timing", frame: "--chg-look", hide: "--chg-other", format: "--chg-look" };
  const svg = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[k] || paths.overlay}</svg>`;
  paths.top = '<rect x="3" y="5" width="18" height="14" rx="2.6"/><rect x="11" y="10.4" width="7.4" height="5.8" rx="1.4" fill="currentColor" stroke-width="0"/>'; tint.top = "--top";
  const tile = (k, cls = "") => `<span class="cn-ic ${cls}" style="--c: var(${tint[k] || "--accent"})">${svg(k)}</span>`;
  const st = document.createElement("style");
  st.textContent = `
  .cn-ic { flex: none; width: 30px; height: 30px; border-radius: 9px; display: grid; place-items: center; position: relative;
    color: color-mix(in srgb, var(--c) 82%, var(--ink)); background: linear-gradient(180deg, color-mix(in srgb, var(--c) 24%, transparent), color-mix(in srgb, var(--c) 11%, transparent));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c) 34%, transparent), inset 0 1px 0 color-mix(in srgb, #fff 14%, transparent), 0 4px 14px -6px color-mix(in srgb, var(--c) 70%, transparent); }
  .cn-ic svg { width: 17px; height: 17px; }
  .cn-ic.sm { width: 26px; height: 26px; border-radius: 8px; } .cn-ic.sm svg { width: 15px; height: 15px; }`;
  document.head.appendChild(st);
  return { paths, tint, svg, tile };
})();

"use strict";
/* ---------- the Clip panel: select a clip on the timeline and it slides in from the right ----------
   It shows only what that kind of clip can change:
     footage piece  speed + presets, reverse, volume, opacity, fades, scale / position / alignment, crop, mirror,
                    save this frame, extract audio, split, delete
     b-roll         speed + presets, reverse, volume, opacity, fades, scale / position / alignment, crop, mirror, show,
                    save this frame, delete
     overlay        opacity, fades, scale / position / alignment, text and colour (if it has words), show, delete
     caption        text and colour, opacity, fades, scale / position / alignment, show, delete
     clip on top    speed, volume, opacity, fades, fit or fill the frame, scale / position / alignment, crop, mirror, mute,
                    save this frame, split, delete   (footage dragged in from the Footage sidebar)
     sound clip     volume, fades, mute, delete            (sound effects and music keep the Sound panel)
   Every change is a timeline edit (S.ed): live in the player, undoable, written to review-notes.md for the rebuild,
   and Export cut applies the footage ones to a plain video file. */
(() => {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const PRESETS = [0.25, 0.5, 1, 1.5, 2, 4];
  const TYPES = {
    seg:     { title: "Footage",  secs: ["speed", "sound", "look", "fades", "frame", "crop", "mirror", "acts"] },
    broll:   { title: "B-roll",   secs: ["speed", "sound", "look", "fades", "frame", "crop", "mirror", "show", "acts"] },
    overlay: { title: "Overlay",  secs: ["text", "look", "fades", "frame", "show", "acts"] },
    caption: { title: "Caption",  secs: ["text", "look", "fades", "frame", "show", "acts"] },
    audio:   { title: "Sound",    secs: ["sound", "fades", "mute", "acts"] },
    top:     { title: "Clip on top", secs: ["speed", "sound", "look", "fades", "fit", "frame", "crop", "mirror", "mute", "acts"] },
    blur:    { title: "Blur",     secs: ["bshape", "bamt", "bwhen", "acts"] },
  };
  const I = window.CnIcons.paths;
  const svg = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;

  /* ----- the panel ----- */
  const aside = $("#insp").parentElement;
  aside.insertAdjacentHTML("beforeend", `<section id="clipp" aria-label="Clip settings">
    <header><span id="cpIc"></span><div class="nm"><h2 class="it" id="cpT">Clip</h2><small id="cpN"></small></div>
      <button class="ib aboutBtn" id="cpNote" type="button" data-tip="Write a note about this clip: it gets tagged in the note"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Note</button>
      <button class="ib icon" id="cpX" type="button" data-tip="Close (Esc)" aria-label="Close">✕</button></header>
    <div class="body" id="cpB"></div></section>`);
  const sst = document.createElement("style");   // same look as the on-frame editor, then its own pieces
  sst.textContent = [...document.styleSheets].flatMap(sh => { try { return [...sh.cssRules]; } catch { return []; } })
    .filter(r => r.selectorText && r.selectorText.includes("#insp")).map(r => r.cssText.replace(/#insp/g, "#clipp")).join("\n") + `
  #clipp { z-index: 6; }
  #clipp header #cpIc { flex: none; display: flex; }
  #clipp .body > .grp { animation: cpIn .32s cubic-bezier(.22,1,.36,1) both; }
  ${Array.from({ length: 12 }, (_, i) => `#clipp .body > .grp:nth-child(${i + 1}) { animation-delay: ${0.03 + i * 0.025}s; }`).join(" ")}
  @keyframes cpIn { from { opacity: 0; transform: translateY(6px); } }
  @media (prefers-reduced-motion: reduce) { #clipp .body > .grp { animation: none; } }
  #clipp .lbl { width: 64px; flex: none; font-size: 12px; color: var(--dim); }
  #clipp .meter { min-width: 52px; text-align: right; font-variant-numeric: tabular-nums; font-size: 12px; color: var(--ink); white-space: nowrap; }
  #clipp .slide + .slide { margin-top: 8px; }
  #clipp .chips { display: flex; gap: 4px; margin-top: 10px; padding: 3px; border-radius: 10px; background: var(--panel-2); border: 1px solid var(--line); }
  #clipp .chips button { flex: 1; min-width: 0; height: 26px; border: 0; border-radius: 7px; background: transparent; color: var(--dim); font-size: 11.5px; font-weight: 600; cursor: pointer; white-space: nowrap; font-variant-numeric: tabular-nums; position: relative; z-index: 1; }
  #clipp .chips button.on { color: var(--accent-ink); }
  #clipp .chips > .cn-pill { background: var(--accent); }
  #clipp .opt { padding: 8px 0 0; }
  #clipp .opt + .opt { padding-top: 10px; }
  #clipp .opt b { font-size: 13px; font-weight: 600; }
  #clipp .frm { display: grid; grid-template-columns: minmax(0, 1fr) 84px; gap: 12px; align-items: start; margin-top: 10px; }
  #clipp .frm .two { grid-template-columns: minmax(0, 1fr); gap: 6px; }
  #clipp .algn { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3px; padding: 4px; border-radius: 10px; background: var(--panel-2); border: 1px solid var(--line); aspect-ratio: 1; }
  #clipp .algn button { border: 0; border-radius: 6px; background: transparent; cursor: pointer; display: grid; place-items: center; padding: 0; transition: background .12s; }
  #clipp .algn button i { width: 7px; height: 7px; border-radius: 2px; background: var(--faint); transition: background .12s, transform .12s; }
  #clipp .algn button:hover { background: var(--raise); } #clipp .algn button:hover i { background: var(--ink); transform: scale(1.2); }
  #clipp .algn button.on i { background: var(--accent); }
  #clipp .algn:has(button:disabled) { opacity: .45; } #clipp .algn button:disabled { cursor: default; }
  #clipp .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  #clipp .tg { display: flex; align-items: center; justify-content: center; gap: 7px; height: 34px; border-radius: 8px; border: 1px solid var(--line); background: var(--panel-2); color: var(--ink); font-size: 12.5px; font-weight: 600; cursor: pointer; white-space: nowrap; transition: background .12s, border-color .12s, color .12s; }
  #clipp .tg svg { width: 15px; height: 15px; flex: none; color: var(--dim); }
  #clipp .tg:hover { background: var(--raise); }
  #clipp .tg.on { border-color: var(--accent); background: var(--accent-soft); color: var(--accent-text); } #clipp .tg.on svg { color: var(--accent-text); }
  #clipp .acts { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  #clipp .acts button { display: flex; align-items: center; gap: 7px; height: 34px; padding: 0 10px; border-radius: 8px; border: 1px solid var(--line); background: var(--panel); color: var(--ink); font-weight: 600; font-size: 12.5px; cursor: pointer; white-space: nowrap; min-width: 0; transition: background .12s; }
  #clipp .acts button span { overflow: hidden; text-overflow: ellipsis; }
  #clipp .acts button:hover:not(:disabled) { background: var(--raise); }
  #clipp .acts button:disabled { color: var(--faint); cursor: default; }
  #clipp .acts button svg { width: 15px; height: 15px; flex: none; color: var(--dim); }
  #clipp .acts button.danger, #clipp .acts button.danger svg { color: #e5484d; }
  #clipp .cp-note { font-size: 12px; color: var(--dim); line-height: 1.5; margin: 8px 0 0; }
  #clipp .sws { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 10px; }
  #clipp .sws button { width: 24px; height: 24px; border-radius: 50%; border: 2px solid var(--panel); box-shadow: 0 0 0 1px var(--line-2); cursor: pointer; padding: 0; transition: transform .12s, box-shadow .12s; }
  #clipp .sws button:hover { transform: scale(1.1); }
  #clipp .sws button.on { box-shadow: 0 0 0 2px var(--accent); }`;
  document.head.appendChild(sst);
  const P = $("#clipp"), B = $("#cpB");

  /* ----- what's selected ----- */
  const CP = (window.ClipPanel = { cur: null, begun: false });
  function current() {
    const s = TL.sel; if (!s || !S.comp) return null;
    if (s.kind === "seg") {
      const seg = segs()[s.i]; if (!seg) return null;
      const ok = S.comp.kind === "code" || (S.comp.kind === "video" && S.info.layout === "folder");
      return ok ? { type: "seg", i: s.i, key: "seg:" + s.i } : null;
    }
    if (s.kind !== "clip") return null;
    const c = clipBy(s.key); if (!c) return null;
    if (c.sfx && c.sfx.kind === "blur") return { type: "blur", c, key: c.key };
    if (c.sfx && c.sfx.kind === "clip") return { type: "top", c, key: c.key };
    if (c.sfx || c.type === "lib" || !editable(c) || eff(c).del) return null;
    const type = c.type === "video" ? "broll" : c.type === "cap" ? "caption" : c.type === "audio" ? "audio" : "overlay";
    return { type, c, key: c.key };
  }
  CP.isOpen = () => !!CP.cur;

  /* ----- reading and writing the edit ----- */
  const seg = () => segs()[CP.cur.i] || {};
  const isTop = () => CP.cur && CP.cur.type === "top";
  const topIt = () => sfxItems().find(x => "sfx:" + x.u === CP.cur.key) || CP.cur.c.sfx;   // undo swaps the object
  const addedPic = () => { const m = CP.cur.type === "seg" && mediaOf(srcN(seg().in || 0)); return m && srcN(seg().in || 0) ? m : isTop() ? topIt() : null; };   // an added clip: { img, audio }
  const clipO = () => isTop() ? topIt() : (S.ed && S.ed.clips && S.ed.clips[CP.cur.c.key]) || {};
  function elOf(c) { const fr = compFrame(); return fr ? compEls(fr).get(c.key) || null : null; }
  function frameKey() {   // the on-frame key of the selected clip (the footage piece moves on its own)
    const cur = CP.cur; if (!cur || !cur.c) return null;
    if (cur.c.elId) return "#" + cur.c.elId;
    const fr = compFrame(), el = fr && elOf(cur.c); return el ? feKey(el, fr.d) : null;
  }
  const frameO = () => { const k = frameKey(); return (k && feEdits()[k]) || {}; };
  const begin = () => { if (!CP.begun) { tlBegin(); CP.begun = true; } };
  const commit = () => { if (CP.begun) { CP.begun = false; tlCommit(); } };
  function segPatch(patch) {
    const ss = clone(segs()), s = ss[CP.cur.i]; if (!s) return;   // the piece went while its panel was still closing
    for (const [k, v] of Object.entries(patch)) { if (v == null || v === false) delete s[k]; else s[k] = v; }
    S.ed = Object.assign(S.ed || { clips: {} }, { segments: ss }); mainFx(true);
  }
  function clipPatch(patch) {
    if (isTop()) { FootageBar.top.set(topIt(), patch); return; }
    const c = CP.cur.c, e = eff(c); S.ed = S.ed || { segments: null, clips: {} }; S.ed.clips = S.ed.clips || {};
    const o = Object.assign({ start: e.start, dur: e.end - e.start, del: false }, S.ed.clips[c.key] || {});
    for (const [k, v] of Object.entries(patch)) { if (v == null || v === false) delete o[k]; else o[k] = v; }
    S.ed.clips[c.key] = o; applyClipEdits();
  }
  function framePatch(patch) {
    const k = frameKey(); if (!k) { toast("Move the playhead to where it's on screen first"); return false; }
    const c = CP.cur.c; feSet(k, patch, c.id);
    const fr = compFrame(); if (fr) applyFrameEdits(fr); else applyVideoFe();
    return true;
  }
  // one place per field: where it lives for each kind of clip
  const F = {
    sp: { get: () => CP.cur.type === "seg" ? spOf(seg()) : eff(CP.cur.c).sp },
    rev: { get: () => !!(CP.cur.type === "seg" ? seg().rev : clipO().rev), set: v => CP.cur.type === "seg" ? segPatch({ rev: v }) : clipPatch({ rev: v }) },
    // shown and set as the real level: the edit keeps a multiple of the level it was built at (data-volume)
    vol: { base: () => CP.cur.type === "seg" ? segBaseVol(seg()) : isTop() ? 1 : baseVol(CP.cur.c),
      get: () => { const o = CP.cur.type === "seg" ? seg() : clipO(); return (o.vol == null ? 1 : +o.vol) * F.vol.base(); },
      set: v => { const b = F.vol.base(); let m = v / b; m = Math.abs(v - b) < 0.005 ? null : Math.round(m * 10000) / 10000; CP.cur.type === "seg" ? segPatch({ vol: m }) : clipPatch({ vol: m }); } },
    op: { get: () => { const o = CP.cur.type === "seg" ? seg() : isTop() ? topIt() : frameO(); return o.op == null ? 1 : +o.op; },
      set: v => { v = v > 0.995 ? null : v; CP.cur.type === "seg" ? segPatch({ op: v }) : isTop() ? clipPatch({ op: v }) : framePatch({ op: v }); } },
    fadeIn: { get: () => +((CP.cur.type === "seg" ? seg() : clipO()).fadeIn || 0), set: v => fadeSet("fadeIn", v) },
    fadeOut: { get: () => +((CP.cur.type === "seg" ? seg() : clipO()).fadeOut || 0), set: v => fadeSet("fadeOut", v) },
    s: { get: () => { if (isTop()) return topIt().w / topFit().w; const o = CP.cur.type === "seg" ? seg().tf || {} : frameO(); return o.s || 1; }, set: v => tfSet({ s: Math.abs(v - 1) < 0.005 ? null : v }) },
    dx: { get: () => isTop() ? Math.round((topIt().x + topIt().w / 2 - .5) * S.W) : Math.round((CP.cur.type === "seg" ? seg().tf || {} : frameO()).dx || 0), set: v => tfSet({ dx: v || null }) },
    dy: { get: () => isTop() ? Math.round((topIt().y + topIt().h / 2 - .5) * S.H) : Math.round((CP.cur.type === "seg" ? seg().tf || {} : frameO()).dy || 0), set: v => tfSet({ dy: v || null }) },
    flipH: { get: () => !!(CP.cur.type === "seg" ? seg().flipH : clipO().flipH), set: v => CP.cur.type === "seg" ? segPatch({ flipH: v }) : clipPatch({ flipH: v }) },
    flipV: { get: () => !!(CP.cur.type === "seg" ? seg().flipV : clipO().flipV), set: v => CP.cur.type === "seg" ? segPatch({ flipV: v }) : clipPatch({ flipV: v }) },
    hide: { get: () => !!frameO().hide, set: v => framePatch({ hide: v || null }) },
    mute: { get: () => !!clipSw(CP.cur.c).mute, set: v => { setClipSw(CP.cur.c, "mute", v); applyClipEdits(); } },
  };
  const lenNow = () => CP.cur.type === "seg" ? segLen(seg()) : (() => { const e = eff(CP.cur.c); return e.end - e.start; })();
  function fadeSet(k, v) {
    v = Math.min(v, lenNow() / 2); v = v < 0.01 ? null : +v.toFixed(2);
    CP.cur.type === "seg" ? segPatch({ [k]: v }) : clipPatch({ [k]: v });
  }
  const r4 = v => Math.round(v * 1e4) / 1e4;
  const topFit = () => { const it = topIt(); return FootageBar.box(it.ar || it.w * S.W / (it.h * S.H), 1, "fit"); };   // the size at which all of it shows
  function tfSet(p) {
    if (isTop()) {   // its box, kept round its centre
      const it = topIt(), f = topFit(), full = "s" in p && p.s == null, k = full ? null : p.s, w = full ? f.w : k ? f.w * k : it.w, h = full ? f.h : k ? f.h * k : it.h;
      let cx = it.x + it.w / 2, cy = it.y + it.h / 2;
      if ("dx" in p) cx = .5 + (p.dx || 0) / S.W; if ("dy" in p) cy = .5 + (p.dy || 0) / S.H;
      Object.assign(it, { x: r4(cx - w / 2), y: r4(cy - h / 2), w: r4(w), h: r4(h) }); draw(); return;
    }
    if (CP.cur.type !== "seg") { framePatch(p); return; }
    const t = Object.assign({}, seg().tf || {}, p); for (const k of Object.keys(t)) if (t[k] == null) delete t[k];
    segPatch({ tf: Object.keys(t).length ? t : null });
  }
  const cropOf = () => Object.assign({ l: 0, r: 0, t: 0, b: 0 }, (CP.cur.type === "seg" ? seg().crop : clipO().crop) || {});
  function cropSet(k, v) {
    const c = cropOf(); c[k] = v; const on = c.l || c.r || c.t || c.b;
    CP.cur.type === "seg" ? segPatch({ crop: on ? c : null }) : clipPatch({ crop: on ? c : null });
  }

  /* ----- building the sections ----- */
  const row = (lbl, f, min, max, step) => `<div class="slide"><span class="lbl">${lbl}</span><input type="range" min="${min}" max="${max}" step="${step || 1}" data-f="${f}" aria-label="${lbl}"><span class="meter" data-m="${f}"></span></div>`;
  const sw = (f, title, hint) => `<div class="row2 opt"><div><b>${title}</b>${hint ? `<div class="hint">${hint}</div>` : ""}</div><span class="switch"><input type="checkbox" data-t="${f}" aria-label="${title}"><i></i></span></div>`;
  const ACT = {
    frame: ['<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 8"/>', "Save this frame"],
    ext: ['<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2"/>', "Extract audio"], back: ['<path d="M9 14l-5-5 5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>', "Put audio back"],
    split: ['<path d="M12 3v18M5 8l-3 4 3 4M19 8l3 4-3 4"/>', "Split here"], del: ['<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M9 7V4h6v3"/>', "Delete"],
  };
  const act = (k, danger) => `<button type="button" data-a="${k}"${danger ? ' class="danger"' : ""}>${svg(ACT[k][0])}<span>${ACT[k][1]}</span></button>`;
  const SEC = {
    fit: () => `<div class="grp"><h3>In the frame</h3><div class="pair"><button type="button" class="tg" data-fit="fit">Show all of it</button><button type="button" class="tg" data-fit="fill">Fill the frame</button></div></div>`,
    speed: () => `<div class="grp"><h3>Speed<button class="lnk" data-r="sp" type="button">Reset</button></h3>${row("Speed", "sp", 0, 100)}
      <div class="chips" id="cpSp">${PRESETS.map(v => `<button type="button" data-sp="${v}">${v}×</button>`).join("")}</div>
      ${CP.cur.type === "top" ? "" : sw("rev", "Reverse", S.comp && S.comp.kind === "video" ? "Backwards in the export, forwards here" : "Backwards in the build, forwards here")}</div>`,
    sound: () => `<div class="grp"><h3>Volume<button class="lnk" data-r="vol" type="button">Reset</button></h3>${row("Volume", "vol", 0, 200)}<p class="cp-note" data-n="vol" hidden></p></div>`,
    look: () => `<div class="grp"><h3>Opacity<button class="lnk" data-r="op" type="button">Reset</button></h3>${row("Opacity", "op", 0, 100)}</div>`,
    fades: () => `<div class="grp"><h3>Fade in and out<button class="lnk" data-r="fade" type="button">Reset</button></h3>${row("Fade in", "fadeIn", 0, 300, 5)}${row("Fade out", "fadeOut", 0, 300, 5)}
      <p class="cp-note">${CP.cur.type === "seg" ? "Fades the picture from and to black, and the sound with it." : CP.cur.type === "audio" ? "Fades the sound up at the start and down at the end." : "Fades it on and off the frame."}</p></div>`,
    frame: () => `<div class="grp"><h3>Position and size<button class="lnk" data-r="frame" type="button">Reset</button></h3>${row("Scale", "s", 10, 300)}
      <div class="frm"><div class="two"><label class="num">X<input type="number" data-n="dx" step="1"> px</label><label class="num">Y<input type="number" data-n="dy" step="1"> px</label></div>
      <div class="algn" role="group" aria-label="Line it up on the frame">${[["t", "l"], ["t", "c"], ["t", "r"], ["m", "l"], ["m", "c"], ["m", "r"], ["b", "l"], ["b", "c"], ["b", "r"]].map(([v, h]) =>
        `<button type="button" data-al="${v}${h}" data-tip="${{ t: "Top", m: "Middle", b: "Bottom" }[v]} ${{ l: "left", c: "centre", r: "right" }[h]}" aria-label="Line up ${{ t: "top", m: "middle", b: "bottom" }[v]} ${{ l: "left", c: "centre", r: "right" }[h]}"><i></i></button>`).join("")}</div></div>
      <p class="cp-note" data-n="frame" hidden></p></div>`,
    crop: () => `<div class="grp"><h3>Crop<button class="lnk" data-r="crop" type="button">Reset</button></h3>${row("Left", "cl", 0, 45)}${row("Right", "cr", 0, 45)}${row("Top", "ct", 0, 45)}${row("Bottom", "cb", 0, 45)}</div>`,
    mirror: () => `<div class="grp"><h3>Mirror</h3><div class="pair">
      <button type="button" class="tg" data-tg="flipH">${svg('<path d="M12 3v18" stroke-dasharray="2 3"/><path d="M9 6L3 18h6zM15 6l6 12h-6z"/>')}Left to right</button>
      <button type="button" class="tg" data-tg="flipV">${svg('<path d="M3 12h18" stroke-dasharray="2 3"/><path d="M6 9L18 3v6zM6 15l12 6v-6z"/>')}Upside down</button></div></div>`,
    show: () => `<div class="grp">${sw("hide", "Show on screen", "Turn off to take it out of the video")}</div>`,
    mute: () => `<div class="grp">${sw("mute", "Mute", "Silence this clip")}</div>`,
    bshape: () => `<div class="grp"><h3>Shape</h3><div class="chips" id="cpShape"><button type="button" data-bs="square">Square</button><button type="button" data-bs="circle">Circle</button></div></div>`,
    bamt: () => `<div class="grp"><h3>Strength<button class="lnk" data-r="bamt" type="button">Reset</button></h3>${row("Blur", "bamt", 30, 250, 5)}<p class="cp-note">Strong enough that what's under it can't be read.</p></div>`,
    bwhen: () => `<div class="grp"><h3>When</h3><p class="cp-note" data-n="bwhen"></p><p class="cp-note">Drag its block on the Blur track to move it, or its edges to blur for longer. Drag the box on the frame to move or resize it.</p></div>`,
    text: () => `<div class="grp" data-g="text"><h3>Text<button class="lnk" data-r="text" type="button">Original</button></h3><textarea data-x="text" placeholder="Words on screen"></textarea>
      <div class="sws" data-g="cols">${INSP_COLORS.map(c => `<button type="button" data-c="${c}" style="background:${c}" data-tip="Text colour ${c}" aria-label="Text colour ${c}"></button>`).join("")}</div></div>`,
    acts: () => {
      const t = CP.cur.type, s = t === "seg" ? seg() : null;
      const own = addedPic(), quiet = own && (own.img || !own.audio);   // nothing to extract from a picture or a silent clip
      const a = t === "seg" ? [act("frame"), quiet ? "" : act(s.mute ? "back" : "ext"), act("split"), act("del", true)] : t === "top" ? [act("frame"), act("split"), act("del", true)] : t === "broll" ? [act("frame"), act("del", true)] : [act("del", true)];
      return `<div class="grp"><div class="acts">${a.join("")}</div></div>`;
    },
  };
  function build() {
    const cur = CP.cur, T = TYPES[cur.type];
    $("#cpIc").outerHTML = `<span id="cpIc">${CnIcons.tile(cur.type)}</span>`;
    $("#cpT").textContent = T.title;
    const own = addedPic(), leave = own ? (own.img ? ["speed", "sound", "mute"] : own.audio ? [] : ["sound", "mute"]) : [];
    CP.img = !!(own && own.img);
    B.innerHTML = T.secs.filter(k => !leave.includes(k)).map(k => SEC[k]()).join("");
    const chips = $("#cpSp"); if (chips) CNSlider.attach(chips, "button[data-sp]");
    const shp = $("#cpShape"); if (shp) CNSlider.attach(shp, "button[data-bs]");
    B.scrollTop = 0; CP.sig = ""; paint();
  }

  /* ----- showing the values ----- */
  const spToX = v => Math.round(Math.log(v / 0.25) / Math.log(16) * 100), xToSp = x => { const v = 0.25 * Math.pow(16, x / 100); const p = PRESETS.find(p => Math.abs(p - v) / p < 0.04); return p || +v.toFixed(2); };
  function paint() {
    const cur = CP.cur; if (!cur) return;
    const t = cur.type;
    const sig = t === "blur" ? JSON.stringify([cur.c.sfx, clipSw(cur.c)]) : JSON.stringify([t === "seg" ? seg() : clipO(), t === "seg" || t === "top" ? null : frameO(), t === "seg" ? null : clipSw(cur.c), S.t > -1 && t !== "seg" && !!elOf(cur.c)]);
    if (sig === CP.sig) return; CP.sig = sig;
    if (t === "blur") {
      const it = cur.c.sfx, P = toE(it.start);
      $("#cpN").textContent = `Hides what's under it · ${it.dur.toFixed(1)} s`;
      B.querySelectorAll("[data-bs]").forEach(b => b.classList.toggle("on", b.dataset.bs === (it.shape === "circle" ? "circle" : "square")));
      const a = it.amt || 1, i = B.querySelector('[data-f="bamt"]'); if (i && document.activeElement !== i) i.value = Math.round(a * 100);
      const m = B.querySelector('[data-m="bamt"]'); if (m) m.textContent = Math.round(a * 100) + "%"; rDis("bamt", a === 1);
      const w = B.querySelector('[data-n="bwhen"]'); if (w) w.textContent = `${fmt(P)} to ${fmt(P + it.dur)} on the edited video`;
      return;
    }
    $("#cpN").textContent = t === "seg" ? `${srcRange(seg().in, seg().out)}${srcN(seg().in) ? "" : " of the source"} · ${segLen(seg()).toFixed(2)} s` : t === "top" ? `${topIt().name} · ${topIt().dur.toFixed(2)} s` : `${cur.c.id}${cur.c.text ? ": " + cur.c.text.replace(/\s+/g, " ").trim() : ""}`;
    const setR = (f, v) => { const i = B.querySelector(`[data-f="${f}"]`); if (i && document.activeElement !== i) i.value = v; };
    const setM = (f, txt) => { const m = B.querySelector(`[data-m="${f}"]`); if (m) m.textContent = txt; };
    const has = f => !!B.querySelector(`[data-f="${f}"],[data-t="${f}"],[data-tg="${f}"],[data-n="${f}"]`);
    if (has("sp")) { const v = F.sp.get(); setR("sp", spToX(v)); setM("sp", v.toFixed(2) + "×"); B.querySelectorAll("[data-sp]").forEach(b => b.classList.toggle("on", Math.abs(+b.dataset.sp - v) < 1e-3)); rDis("sp", v === 1); }
    if (has("vol")) {
      const v = F.vol.get(), out = t === "seg" && seg().mute;
      setR("vol", Math.round(v * 100)); setM("vol", Math.round(v * 100) + "%"); rDis("vol", Math.abs(v - F.vol.base()) < 0.005);
      const i = B.querySelector('[data-f="vol"]'); i.disabled = !!out;
      const n = B.querySelector('[data-n="vol"]'); n.hidden = !(out || v > 1);
      n.textContent = out ? "Its sound is on the Audio track now: select it there to change its volume, or put it back below." : "Above 100% plays at full volume here; the export and rebuild make it louder.";
    }
    if (has("op")) { const v = F.op.get(); setR("op", Math.round(v * 100)); setM("op", Math.round(v * 100) + "%"); rDis("op", v === 1); }
    if (has("fadeIn")) { const a = F.fadeIn.get(), b = F.fadeOut.get(); setR("fadeIn", Math.round(a * 100)); setR("fadeOut", Math.round(b * 100)); setM("fadeIn", a.toFixed(2) + " s"); setM("fadeOut", b.toFixed(2) + " s"); rDis("fade", !a && !b);
      const mx = Math.round(Math.min(300, lenNow() / 2 * 100)); for (const f of ["fadeIn", "fadeOut"]) { const i = B.querySelector(`[data-f="${f}"]`); if (i) i.max = Math.max(5, mx); } }
    if (has("s")) {
      const s = F.s.get(); setR("s", Math.round(s * 100)); setM("s", Math.round(s * 100) + "%");
      for (const f of ["dx", "dy"]) { const i = B.querySelector(`[data-n="${f}"]`); if (i && document.activeElement !== i) i.value = F[f].get(); }
      rDis("frame", s === 1 && !F.dx.get() && !F.dy.get());
      const off = t !== "seg" && t !== "top" && !elOf(cur.c), n = B.querySelector('[data-n="frame"]');
      n.hidden = !off; n.textContent = "Not on screen at this moment: move the playhead to where it shows to line it up. Scale and position still apply.";
      B.querySelectorAll("[data-al]").forEach(b => { b.disabled = off; b.classList.toggle("on", b.dataset.al === alignedAt()); });
    }
    if (t === "top") { const it = topIt(), f = topFit(), full = it.w >= .998 && it.h >= .998 && it.x <= .002 && it.y <= .002, all = Math.abs(it.w - f.w) < .003 && Math.abs(it.h - f.h) < .003;
      B.querySelectorAll("[data-fit]").forEach(b => { const on = b.dataset.fit === "fit" ? all : full && !all; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); }); }
    if (has("cl")) { const c = cropOf(); for (const [k, f] of [["l", "cl"], ["r", "cr"], ["t", "ct"], ["b", "cb"]]) { setR(f, Math.round(c[k] * 100)); setM(f, Math.round(c[k] * 100) + "%"); } rDis("crop", !(c.l || c.r || c.t || c.b)); }
    B.querySelectorAll("[data-tg]").forEach(b => { const on = F[b.dataset.tg].get(); b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
    B.querySelectorAll("[data-t]").forEach(i => { const f = i.dataset.t; i.checked = f === "hide" ? !F.hide.get() : F[f].get(); });
    const tg = B.querySelector('[data-g="text"]');
    if (tg) {
      const el = elOf(cur.c), k = frameKey(), o = frameO(), words = el ? feText0(el) : "";
      tg.hidden = !(el && (words || o.text != null));
      const ta = tg.querySelector("textarea"); if (document.activeElement !== ta) ta.value = o.text != null ? o.text : words;
      tg.querySelector('[data-r="text"]').disabled = o.text == null && !o.color;
      tg.querySelectorAll("[data-c]").forEach(b => b.classList.toggle("on", b.dataset.c === o.color));
      if (!k) tg.hidden = true;
    }
    const a = B.querySelector('[data-a="del"]'); if (a) a.disabled = t === "seg" && segs().length < 2;
  }
  function rDis(r, on) { const b = B.querySelector(`[data-r="${r}"]`); if (b) b.disabled = on; }

  /* ----- lining up on the frame ----- */
  function frameBox() {   // the clip's box on the canvas now, and the canvas size
    const cur = CP.cur;
    if (cur.type === "seg") { const t = seg().tf || {}, s = t.s || 1, W = S.W, H = S.H; return { x: (W - W * s) / 2 + (t.dx || 0), y: (H - H * s) / 2 + (t.dy || 0), w: W * s, h: H * s, W, H }; }
    if (cur.type === "top") { const it = topIt(); return { x: it.x * S.W, y: it.y * S.H, w: it.w * S.W, h: it.h * S.H, W: S.W, H: S.H }; }
    const g = feGeom(), el = g && elOf(cur.c); if (!el) return null;
    const r = feRect(el, g); if (r.w < 1) return null;
    return { x: (r.x - g.r.left) / g.k, y: (r.y - g.r.top) / g.k, w: r.w / g.k, h: r.h / g.k, W: S.W, H: S.H };
  }
  function alignedAt() {
    const b = frameBox(); if (!b) return null; const near = (a, c) => Math.abs(a - c) < 1.5;
    const h = near(b.x + b.w / 2, b.W / 2) ? "c" : near(b.x, 0) ? "l" : near(b.x + b.w, b.W) ? "r" : null;   // centre wins when it fills the frame
    const v = near(b.y + b.h / 2, b.H / 2) ? "m" : near(b.y, 0) ? "t" : near(b.y + b.h, b.H) ? "b" : null;
    return h && v ? v + h : null;
  }
  function align(code) {
    const b = frameBox(); if (!b) { toast("Move the playhead to where it's on screen first"); return; }
    const [v, h] = code, tx = h === "l" ? 0 : h === "c" ? (b.W - b.w) / 2 : b.W - b.w, ty = v === "t" ? 0 : v === "m" ? (b.H - b.h) / 2 : b.H - b.h;
    tlBegin(); tfSet({ dx: Math.round(F.dx.get() + tx - b.x) || null, dy: Math.round(F.dy.get() + ty - b.y) || null }); tlCommit();
  }

  /* ----- input ----- */
  B.addEventListener("input", e => {
    const f = e.target.dataset.f, cur = CP.cur; if (!cur) return;
    if (f) {
      const x = +e.target.value;
      if (f === "sp") { const v = xToSp(x); B.querySelector('[data-m="sp"]').textContent = v.toFixed(2) + "×"; return; }   // speed changes length: it lands when you let go
      if (f === "bamt") { begin(); BlurFx.setAmt(cur.c.sfx, x / 100); CP.sig = ""; paint(); return; }
      begin();
      if (f === "vol") F.vol.set(x / 100); else if (f === "op") F.op.set(x / 100);
      else if (f === "fadeIn" || f === "fadeOut") F[f].set(x / 100);
      else if (f === "s") F.s.set(x / 100);
      else if (f[0] === "c" && f.length === 2) cropSet(f[1], x / 100);
      CP.sig = ""; paint(); draw(); return;
    }
    const n = e.target.dataset.n; if (n === "dx" || n === "dy") { begin(); F[n].set(Math.round(+e.target.value || 0)); return; }
    if (e.target.dataset.x === "text") { const el = elOf(cur.c), was = el ? feText0(el) : ""; const prev = frameO(); const w0 = prev.was != null ? prev.was : was; const v = e.target.value.replace(/\s+/g, " ").trim(); begin(); framePatch(v && v !== w0 ? { text: v, was: w0 } : { text: null, was: null }); }
  });
  B.addEventListener("change", e => {
    if (!CP.cur) return;
    if (e.target.dataset.f === "sp") { const v = xToSp(+e.target.value); tlSetSpeed(v); return; }
    const t = e.target.dataset.t;
    if (t) { tlBegin(); if (t === "hide") F.hide.set(!e.target.checked); else F[t].set(e.target.checked); tlCommit(); CP.sig = ""; paint(); return; }
    commit();
  });
  B.addEventListener("focusout", () => setTimeout(() => { if (!B.contains(document.activeElement)) commit(); }, 0));
  B.addEventListener("keydown", e => { if (e.target.dataset.x === "text" && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.target.blur(); } });
  B.addEventListener("click", e => {
    const cur = CP.cur; if (!cur) return;
    const sp = e.target.closest("[data-sp]"); if (sp) { tlSetSpeed(+sp.dataset.sp); return; }
    const bs = e.target.closest("[data-bs]"); if (bs) { BlurFx.setShape(cur.c.sfx, bs.dataset.bs); CP.sig = ""; paint(); return; }
    const tg = e.target.closest("[data-tg]"); if (tg) { const f = tg.dataset.tg; tlBegin(); F[f].set(!F[f].get()); tlCommit(); CP.sig = ""; paint(); return; }
    const ft = e.target.closest("[data-fit]"); if (ft) { const it = topIt(), ar = it.ar || it.w * S.W / (it.h * S.H); tlBegin(); Object.assign(it, FootageBar.box(ar, 1, ft.dataset.fit)); tlCommit(); CP.sig = ""; paint(); return; }
    const al = e.target.closest("[data-al]"); if (al && !al.disabled) { align(al.dataset.al); return; }
    const cb = e.target.closest("[data-c]"); if (cb) { tlBegin(); framePatch({ color: cb.dataset.c }); tlCommit(); return; }
    const r = e.target.closest("[data-r]");
    if (r && !r.disabled) {
      const k = r.dataset.r;
      if (k === "sp") { tlSetSpeed(1); return; }
      if (k === "bamt") { tlBegin(); BlurFx.setAmt(cur.c.sfx, 1); tlCommit(); CP.sig = ""; paint(); return; }
      tlBegin();
      if (k === "vol") F.vol.set(F.vol.base()); else if (k === "op") F.op.set(1);
      else if (k === "fade") { F.fadeIn.set(0); F.fadeOut.set(0); }
      else if (k === "frame") tfSet({ s: null, dx: null, dy: null });
      else if (k === "crop") cur.type === "seg" ? segPatch({ crop: null }) : clipPatch({ crop: null });
      else if (k === "text") framePatch({ text: null, was: null, color: null });
      tlCommit(); CP.sig = ""; paint(); return;
    }
    const a = e.target.closest("[data-a]"); if (!a || a.disabled) return;
    const what = a.dataset.a;
    if (what === "frame") saveFrame();
    else if (what === "split") tlSplitAt(nowE());
    else if (what === "del") tlDelete();
    else if (what === "ext" || what === "back") {   // the footage menu's own actions
      what === "ext" ? SegAudio.extract(cur.i) : SegAudio.restore(cur.i); CP.sig = ""; setTimeout(() => { if (CP.cur) build(); }, 0);
    }
  });
  /* ----- save this frame: a full-size PNG from the clip's video file, into Frames/ ----- */
  async function saveFrame() {
    const cur = CP.cur, own = cur.type === "top" ? FootageBar.top.el(topIt()) : cur.type === "seg" && srcN(S.t) ? S.player.mediaEl(srcN(S.t)) : null;
    if (cur.type === "top" && !own) { toast("Move the playhead to where it's on screen first"); return; }
    if (own && own.tagName === "IMG") { toast("That's already a picture: it's in this project's folder"); return; }
    const m = own || (cur.type === "seg" ? (S.comp.kind === "video" ? S.player && S.player.el : mainMedia()) : (() => { const el = elOf(cur.c); return el ? mediaIn(el)[0] : null; })());
    if (!m || !m.currentSrc && !m.src) { toast("This clip has no video file to take a frame from", { kind: "warn" }); return; }
    if (!own && cur.type !== "seg" && !elOf(cur.c)) { toast("Move the playhead to where it's on screen first"); return; }
    let rel; try { const u = new URL(m.currentSrc || m.src, location.href); rel = u.pathname.startsWith("/f/") ? decodeURIComponent(u.pathname.slice(3)) : null; } catch { rel = null; }
    if (!rel) { toast("This clip's video isn't a file in this folder", { kind: "warn" }); return; }
    const t = !own && S.comp.kind === "video" && cur.type === "seg" ? S.t : m.currentTime;
    try {
      const r = await api("/api/frame", { src: rel, t, name: (rel.split("/").pop() || "Frame").replace(/\.[^.]+$/, "") });
      if (r && r.out) toast("Saved " + r.out, { kind: "ok" }); else toast((r && r.error) || "Couldn't save the frame", { kind: "error" });
    } catch { toast("Couldn't save the frame", { kind: "error" }); }
  }

  /* ----- b-roll, overlays and captions: their fades and volume play live ----- */
  let ek = { at: 0, map: null };
  window.ClipFxTick = () => {
    const eds = (S.ed && S.ed.clips) || {}, fr = compFrame(); if (!fr) return;
    const now = performance.now(); if (!ek.map || now - ek.at > 400) ek = { at: now, map: compEls(fr) };
    for (const [key, o] of Object.entries(eds)) {
      const el = ek.map.get(key); if (!el) continue;
      if (!(o.fadeIn || o.fadeOut || o.vol != null || el._cnF || el._cnFV)) continue;
      const c = S.clips.find(x => x.key === key); const fk = c && c.elId ? "#" + c.elId : null, fo = (fk && feEdits()[fk]) || {};
      const at = S.t - o.start, L = o.dur; let a = 1;
      if (o.fadeIn) a = Math.min(a, at / o.fadeIn); if (o.fadeOut) a = Math.min(a, (L - at) / o.fadeOut); a = Math.max(0, Math.min(1, a));
      const op = (fo.op == null ? 1 : fo.op) * a;
      if (o.fadeIn || o.fadeOut) { el.style.setProperty("filter", `opacity(${op.toFixed(3)})`, "important"); el._cnF = 1; }
      else if (el._cnF) { el.style.removeProperty("filter"); el._cnF = 0; }
      const v = (o.vol == null ? 1 : +o.vol) * a;
      for (const md of mediaIn(el)) {
        if (md._cnV0 === undefined) md._cnV0 = md.getAttribute("data-volume");
        if (o.vol == null && !(o.fadeIn || o.fadeOut)) { if (md._cnV0 == null) md.removeAttribute("data-volume"); else md.setAttribute("data-volume", md._cnV0); el._cnFV = 0; continue; }
        const w = Math.min(1, Math.max(0, v * (md._cnV0 == null ? 1 : +md._cnV0 || 1))); md.setAttribute("data-volume", w.toFixed(3)); if (!md.muted) md.volume = w; el._cnFV = 1;
      }
    }
  };

  /* ----- open, follow the selection, close ----- */
  function open(cur) {
    commit();
    const same = CP.cur && CP.cur.type === cur.type; CP.cur = cur;
    if (!same) build(); else { CP.sig = ""; build(); }
    if (!P.classList.contains("on")) { P.classList.add("on"); if (window.SidePane && !SidePane.isOpen()) SidePane.setOpen(true); }
  }
  function close() { commit(); CP.cur = null; P.classList.remove("on"); }
  $("#cpNote").onclick = () => {
    const cur = CP.cur; if (!cur) return;
    const name = cur.type === "seg" ? "Footage " + srcRange(seg().in, seg().out) : cur.type === "top" ? "Clip on top: " + topIt().name : cur.type === "blur" ? "Blur box at " + fmt(toE(cur.c.start)) : ($("#cpN").textContent || $("#cpT").textContent);
    commit(); close(); noteAbout({ key: cur.type === "seg" ? null : cur.key, name, kind: cur.type });
  };
  $("#cpX").onclick = () => { close(); TL.sel = null; FE.sel = null; draw(); };
  let lastKey = null;
  setInterval(() => {
    if (CLOCK.away()) return;
    const cur = current(), key = cur ? cur.key + "|" + cur.type + "|" + (S.comp && S.comp.id) : null;
    if (key !== lastKey) { lastKey = key; if (cur) open(cur); else if (CP.cur) close(); return; }
    if (cur && CP.cur) { CP.cur = Object.assign(CP.cur, cur); paint(); }
  }, 120);
})();
