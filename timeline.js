"use strict";
/* Timeline editor for the review player.
   - Program lane: the main footage as a sequence of spans. Split (S / razor C), delete (ripple), drag to reorder, drag edges to trim.
   - Clip lanes (b-roll, overlays, captions, sound): drag to move, drag edges to trim, Delete hides.
   Everything is stored in SOURCE time (this build's composition time); the timeline shows PROGRAM time (after the edits).
   Edits play live here and are saved per version in review-notes.json "edits"; the editing session bakes them into a clean
   rebuild from source footage, then clears them. Nothing here touches the composition file. */

/* ---------- soft snapping for anything dragged on the frame ----------
   Shared by on-frame pieces (overlays, captions, b-roll, your footage), Library components and caption styles, the
   delivery crop window and drawing marks. Lines: the frame's edges, centre, thirds and quarters (and the crop window's
   when a delivery format is set), plus other pieces' edges and centres. Soft: within LOCK px of a line it sits exactly
   on it; out to R px it eases back to the pointer, so nothing jumps. Hold ⌥ (or ⌘) to move freely. Thin guides show
   while something sits on a line. All values are client (CSS) px. */
const CutSnap = (() => {
  const FR = [0, 0.25, 1 / 3, 0.5, 2 / 3, 0.75, 1], R = 8, LOCK = 4;
  let el = null;
  const off = e => !!(e && (e.altKey || e.metaKey || e.ctrlKey));
  const frameRect = () => { const f = document.getElementById("frame"); return f ? f.getBoundingClientRect() : null; };
  // the lines to snap to: { x: [{ v, k, f }], y: [...] }
  function targets(others, o) {
    const r = frameRect(), L = { x: [], y: [] }; if (!r || !r.width) return L;
    const add = (b, fr, k) => { for (const f of fr) { L.x.push({ v: b.left + b.width * f, k, f }); L.y.push({ v: b.top + b.height * f, k, f }); } };
    add(r, FR, "frame");
    const f = typeof S !== "undefined" && S.ed && S.ed.format;
    if (f && !(o && o.noCrop) && typeof cropBox === "function") { const b = cropBox(f); add({ left: r.left + b.x * r.width, top: r.top + b.y * r.height, width: b.w * r.width, height: b.h * r.height }, FR, "crop"); }
    for (const b of others || []) if (b && b.width > 2 && b.height > 2) add(b, [0, 0.5, 1], "el");
    return L;
  }
  // how far to shift a feature that is `o` px from its line: exact inside LOCK, eased back to 0 at R
  function pull(o) { const a = Math.abs(o); if (a >= R) return null; if (a <= LOCK) return -o; return Math.sign(o) * (a - LOCK) * R / (R - LOCK) - o; }
  // the frame's centre wins a near-tie, then the nearest line
  const rank = (o, ln) => Math.abs(o) - (ln.k !== "el" && ln.f === 0.5 ? 0.75 : 0) - (ln.k === "crop" ? 0.25 : 0);
  function axis(feats, lines) {
    let best = null;
    for (const v of feats) for (const ln of lines) { const o = v - ln.v; if (Math.abs(o) < R && (!best || rank(o, ln) < best.r)) best = { o, ln, r: rank(o, ln) }; }
    if (!best) return null;
    const sh = pull(best.o); return sh == null ? null : { shift: sh, v: best.ln.v, exact: Math.abs(best.o + sh) < 0.01 };
  }
  // a box being dragged (client px: left, top, width, height) -> the nudge { dx, dy } that snaps it
  function move(box, e, o) {
    o = o || {};
    if (off(e)) { hide(); return { dx: 0, dy: 0 }; }
    const L = o.lines || targets(o.others, o);
    const ax = o.lockX ? null : axis([box.left, box.left + box.width / 2, box.left + box.width], L.x);
    const ay = o.lockY ? null : axis([box.top, box.top + box.height / 2, box.top + box.height], L.y);
    show(ax && ax.exact ? ax.v : null, ay && ay.exact ? ay.v : null);
    return { dx: ax ? ax.shift : 0, dy: ay ? ay.shift : 0, x: !!(ax && ax.exact), y: !!(ay && ay.exact) };
  }
  // a box scaled about its centre (cx, cy), hw/hh its half size at scale 1 -> the scale that puts its nearest edge on a line
  function scale(cx, cy, hw, hh, s, e, o) {
    o = o || {};
    if (off(e) || !(hw > 0 && hh > 0)) { hide(); return s; }
    const L = o.lines || targets(o.others, o);
    let best = null;
    for (const [c, h, lines, ax] of [[cx, hw, L.x, "x"], [cy, hh, L.y, "y"]]) for (const sg of [-1, 1]) {
      const edge = c + sg * h * s;
      for (const ln of lines) { if (Math.sign(ln.v - c) !== sg || Math.abs(ln.v - c) < 4) continue; const d = edge - ln.v; if (Math.abs(d) < R && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, ln, c, h, ax, sg }; }
    }
    if (!best) { hide(); return s; }
    const sh = pull(best.d); if (sh == null) { hide(); return s; }
    const edge = best.c + best.sg * best.h * s + sh, s2 = Math.abs(edge - best.c) / best.h;
    const exact = Math.abs(best.d + sh) < 0.01;
    show(exact && best.ax === "x" ? best.ln.v : null, exact && best.ax === "y" ? best.ln.v : null);
    return s2;
  }
  function guides() {
    const f = document.getElementById("frame"); if (!f) return null;
    if (!el) { el = document.createElement("div"); el.id = "snapG"; el.setAttribute("aria-hidden", "true"); el.innerHTML = '<i class="gx"></i><i class="gy"></i>'; }
    if (el.parentNode !== f) f.appendChild(el);
    return el;
  }
  function show(x, y) {
    const g = (x != null || y != null || el) ? guides() : null; if (!g) return;
    const r = frameRect(), [gx, gy] = g.children;
    if (x != null) gx.style.left = (x - r.left) + "px";
    if (y != null) gy.style.top = (y - r.top) + "px";
    gx.classList.toggle("on", x != null); gy.classList.toggle("on", y != null);
  }
  function hide() { if (el) for (const i of el.children) i.classList.remove("on"); }
  return { targets, move, scale, hide, off, R, LOCK };
})();
window.CutSnap = CutSnap;

const TL = {
  mreg: {},   // every added clip this version has known, by number (see mediaOf)
  tool: "select", wave: store.get("hfr:wave") === "1", snap: store.get("hfr:snap") !== "0", magnet: store.get("hfr:magnet") !== "0", follow: store.get("hfr:follow") !== "0", strip: store.get("hfr:strip") !== "0", ink: store.get("hfr:ink") !== "0", sel: null, drag: null, hist: [], fut: [], playSeg: null,
  h: Math.max(200, Math.min(640, +(store.get("hfr:tlh") || 300))), media: null, img: null, pending: null, lanes: [], geom: null,
};
const G = 112, RULER = 24, NOTES_H = 26, CHG_H = 26, PROG_H = 58, WAVE_H = 30, ROW_H = 22, CAP_H = 18, SFX_H = 16, EDGE = 7;
const clone = o => JSON.parse(JSON.stringify(o));
// the AI edits row (changes.js) sits under the Notes row, only on a version that has logged edits
const chgH = () => (window.Chg && Chg.has() ? CHG_H : 0);
const LANES_TOP = () => RULER + NOTES_H + chgH();
/* the blade: open scissors riding the cut line, blades pointing down it. They snap shut when you press (TL.blade.shut
   eases to 1) and spring open again when you let go, so a cut feels like a cut. */
TL.blade = { v: 0, to: 0, t0: 0, from: 0 };
function bladeShut(to) { const b = TL.blade; b.from = bladeNow(); b.to = to; b.t0 = performance.now(); bladeTick(); }
function bladeNow() { const b = TL.blade, k = Math.min(1, (performance.now() - b.t0) / (b.to ? 90 : 260)); if (k >= 1) return b.to;
  const e = b.to ? 1 - Math.pow(1 - k, 3) : 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2);   // open overshoots a touch
  return b.from + (b.to - b.from) * e; }
function bladeTick() { draw(); if (performance.now() - TL.blade.t0 < 300 || (TL.cutFlash || []).some(f => performance.now() - f.t0 < 400)) requestAnimationFrame(bladeTick); else TL.cutFlash = []; }
function bladeScissors(x, y, col) {
  const shut = Math.max(-.1, Math.min(1.05, bladeNow())), a = (1 - shut) * 0.42 + 0.03;   // half the opening angle
  ctx.save(); ctx.translate(x, y); ctx.lineCap = "round"; ctx.lineJoin = "round";
  const arm = (s, pass) => {   // one blade and its handle, turned by s·a about the pivot; the blade points down the line
    ctx.save(); ctx.rotate(s * a);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(s * -2.6, 7, 0, 15); ctx.quadraticCurveTo(s * 1.2, 7, 0, 0);   // blade
    ctx.moveTo(0, 0); ctx.lineTo(s * 2.2, -6);   // shank
    if (pass) { ctx.fill(); ctx.stroke(); } else ctx.stroke();
    ctx.beginPath(); ctx.ellipse(s * 3.6, -10, 3.4, 4.3, s * 0.35, 0, 7); ctx.stroke();   // finger ring
    ctx.restore();
  };
  ctx.strokeStyle = TC["tl-bg"] || "#000"; ctx.fillStyle = TC["tl-bg"] || "#000"; ctx.lineWidth = 4.2; arm(-1, true); arm(1, true);   // a dark halo so it reads on any clip
  ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.8; arm(-1, true); arm(1, true);
  ctx.fillStyle = TC["tl-bg"] || "#000"; ctx.beginPath(); ctx.arc(0, 0, 1.3, 0, 7); ctx.fill();   // pivot
  ctx.restore();
}
const BLADE_CURSOR = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><g fill="none" stroke="#000" stroke-width="4" stroke-linecap="round"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12"/></g><g fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12"/></g></svg>')}") 12 12, crosshair`;

/* ---------- the edit model ---------- */
/* Clips added from the Footage sidebar (footage.js) play in their own stretch of source time: clip number n runs from
   n * MB seconds on, so 200003.5 is 3.5 s into clip 2. Everything below MB is the video this version was built from.
   S.ed.media = { "2": { file, name, dur, w, h, audio, img } } says what each number is. A piece on the Footage track is
   then just another { in, out } span, so cutting, trimming, moving, speed, fades and undo treat every clip alike. */
const MB = 1e5, STILL_LEN = 36000;   // a picture has no length of its own: it can be stretched as far as you like
const srcN = t => (t >= MB ? Math.floor(t / MB) : 0);
const localT = t => t - srcN(t) * MB;
function mediaOf(n) {
  const m = S.ed && S.ed.media && S.ed.media[n]; if (m) { TL.mreg[n] = m; return m; }
  return TL.mreg[n] || null;   // (undone or shown "Before": still known by its number)
}
const srcLo = n => n * MB;
const srcHi = n => { if (!n) return S.dur || 0; const m = mediaOf(n); return n * MB + (m ? (m.img ? STILL_LEN : m.dur) : 0); };
const clipName = n => { const m = mediaOf(n); return m ? m.name : "added clip"; };
// a source moment in words: "0:03.50", or "beach.mp4 0:03.50" inside an added clip
const srcFmt = t => srcN(t) ? clipName(srcN(t)) + " " + fmt(localT(t)) : fmt(t);
function srcRange(a, b) {
  const n = srcN(a); if (!n) return fmt(a) + "–" + fmt(b);
  const m = mediaOf(n); return m && m.img ? m.name + " (picture)" : clipName(n) + " " + fmt(localT(a)) + "–" + fmt(localT(b));
}
function newMedia(info) {   // give a clip its own number
  S.ed = S.ed || { segments: null, clips: {} }; S.ed.media = S.ed.media || {};
  // never a number that was used before, notes included: a note on a clip that has gone must not land on the next one
  const n = Math.max(0, ...Object.keys(S.ed.media).map(Number), ...Object.keys(TL.mreg).map(Number), ...(S.notes || []).flatMap(x => [srcN(+x.t || 0), srcN(+x.end || 0)])) + 1;
  const m = { file: info.file, name: info.name || info.file.split("/").pop(), dur: info.img ? STILL_LEN : +(+info.dur).toFixed(4), w: info.w || 0, h: info.h || 0, audio: !!info.audio };
  if (info.img) m.img = true;
  S.ed.media[n] = m; TL.mreg[n] = m; return n;
}
// a copy of an added piece gets a number of its own, so the two copies never share a moment (info: when it was copied elsewhere)
function segFresh(seg, info) {
  const n = srcN(seg.in), m = n && (info || mediaOf(n)); if (!m) return clone(seg);
  const k = newMedia(m), d = (k - n) * MB; return Object.assign(clone(seg), { in: +(seg.in + d).toFixed(4), out: +(seg.out + d).toFixed(4) });
}
function pruneMedia() {   // forget clips nothing plays any more (undo brings them back)
  const M = S.ed && S.ed.media; if (!M) return;
  const used = new Set(segs().map(s => srcN(s.in))); for (const it of sfxItems()) if (it.kind === "ext") used.add(srcN(it.off || 0));
  for (const k of Object.keys(M)) if (!used.has(+k)) delete M[k];
  if (!Object.keys(M).length) delete S.ed.media;
}
// a sound, blur or clip pinned inside an added piece stays put when that piece is trimmed away or deleted
function anchorFix() {
  const old = TL.hist.length ? TL.hist[TL.hist.length - 1] : null, os = old && old.segments; if (!os) return;
  const ss = segs(), D = progDur(); let E = 0;
  for (const o of os) {
    const n = srcN(o.in);
    if (n) for (const it of sfxItems()) {
      if (!(it.start >= o.in - 1e-6 && it.start < o.out - 1e-6) || ss.some(s => it.start >= s.in - 1e-6 && it.start < s.out - 1e-6)) continue;
      const at = ss.some(s => srcN(s.in) === n) ? E + (it.start - o.in) / spOf(o) : E;
      it.start = +toS(Math.max(0, Math.min(at, D - 0.05))).toFixed(4);
    }
    E += segLen(o);
  }
}
// cut the list open at program time E (splitting the piece there when it falls inside one): the place a new piece goes in
function openAt(ss, E) {
  let acc = 0;
  for (let i = 0; i < ss.length; i++) {
    const s = ss[i], L = segLen(s);
    if (E < acc + 1.5 / FPS) return i;
    if (E < acc + L - 1.5 / FPS) {
      const t = +(s.in + (E - acc) * spOf(s)).toFixed(4), a = Object.assign({}, s, { out: t }), b = Object.assign({}, s, { in: t });
      delete a.fadeOut; delete b.fadeIn; ss.splice(i, 1, a, b); return i + 1;
    }
    acc += L;
  }
  return ss.length;
}
function segs() { const e = S.ed; return e && e.segments && e.segments.length ? e.segments : [{ in: 0, out: S.dur || 0 }]; }
// a footage piece can play slower or faster: sp 0.5 = half speed (twice as long on the timeline)
const spOf = s => (s && +s.sp > 0 ? +s.sp : 1);
const segLen = s => (s.out - s.in) / spOf(s);
const segFxOn = x => !!(x.rev || x.flipH || x.flipV || x.crop || x.mute || x.vol != null || x.fadeIn || x.fadeOut || x.op != null || x.tf);
function seqEdited() { const s = segs(); return s.some(x => spOf(x) !== 1 || segFxOn(x)) || !(s.length === 1 && s[0].in < 1e-3 && Math.abs(s[0].out - (S.dur || 0)) < 1e-3); }
function edActive() { return !!S.ed && (seqEdited() || Object.keys(S.ed.clips || {}).length > 0 || !!S.ed.format || Object.keys(S.ed.frame || {}).length > 0 || (S.ed.sfx || []).length > 0 || Object.keys(S.ed.lanes || {}).length > 0); }
function progDur() { return segs().reduce((a, s) => a + segLen(s), 0); }
function segStarts() { let E = 0; return segs().map(s => { const r = E; E += segLen(s); return r; }); }
// source time -> program time (a removed moment maps to the next kept frame)
function toE(t) {
  let E = 0, best = null, k = 0; const n = srcN(t), V = TL.vis;   // V: where the pieces are drawn while they slide (see "picking clips up")
  for (const s of segs()) {
    const A = V ? V[k++] : E;
    if (t >= s.in - 1e-6 && t < s.out - 1e-6) return A + (t - s.in) / spOf(s);
    if (s.in >= t && srcN(s.in) === n && (!best || s.in < best.in)) best = { in: s.in, E: A };
    E += segLen(s);
  }
  return best ? best.E : E;
}
function toS(E) {
  let acc = 0; const ss = segs();
  for (const s of ss) { const L = segLen(s); if (E < acc + L - 1e-6) return s.in + Math.max(0, E - acc) * spOf(s); acc += L; }
  return ss.length ? ss[ss.length - 1].out : 0;
}
function segAtE(E) { let acc = 0; const ss = segs(); for (let i = 0; i < ss.length; i++) { const L = segLen(ss[i]); if (E < acc + L - 1e-6) return i; acc += L; } return ss.length - 1; }
// where the playhead is in program time. The same moment can play twice (a duplicated piece), so go by the piece it is in
function nowE(t) {
  if (t == null) t = S.t;
  const ss = segs(), i = TL.playSeg, s = i != null ? ss[i] : null, tol = 1.5 / FPS;
  if (!s || t < s.in - tol || t > s.out + tol) return toE(t);
  let E = 0; if (TL.vis) E = TL.vis[i]; else for (let k = 0; k < i; k++) E += segLen(ss[k]);
  return E + Math.max(0, Math.min(s.out - s.in, t - s.in)) / spOf(s);
}
function seekE(E, exact) { E = Math.max(0, Math.min(progDur(), E)); seek(toS(E), exact); TL.playSeg = segAtE(E); }
function mainClip() { return S.clips.filter(c => c.type === "video").sort((a, b) => (b.end - b.start) - (a.end - a.start))[0] || null; }
// the volume a clip was built at (its data-volume, 1 when it has none). An edit keeps a multiple of it ({vol}); the
// panels and the change list show the real level, so a sound the assistant set to 22% reads 22%, not 100%.
const baseVol = c => (c && c.vol0 > 0 ? c.vol0 : 1);
const segBaseVol = s => { if ((s && srcN(s.in || 0)) || S.comp && S.comp.kind === "video") return 1; const f = footSound(); return baseVol(f.length ? f[0] : mainClip()); };
// the footage's sound when the build keeps it apart: a muted face video with its voice on its own audio (id or file name
// "voice", or data-footage-audio). The Footage panel's volume, fades and mute then play on that audio, so you hear them.
// An audio with its own volume or fade edit keeps those instead.
function footSound() {
  if (!S.comp || S.comp.kind !== "code") return [];
  const mc = mainClip(), m = mainMedia(); if (!mc || !m || !(m.hasAttribute("muted") || m.defaultMuted)) return [];
  const eds = (S.ed && S.ed.clips) || {};
  return S.clips.filter(c => c.fa && !(eds[c.key] && (eds[c.key].vol != null || eds[c.key].fadeIn || eds[c.key].fadeOut)) && c.start < mc.end - 0.5 && c.end > mc.start + 0.5);
}
function footSoundEls() { const fr = compFrame(); if (!fr) return []; const els = compEls(fr); return footSound().map(c => els.get(c.key)).filter(Boolean).flatMap(mediaIn); }
function eff(c) {   // a clip with its edits applied (source time)
  if (c.sfx) return { start: c.sfx.start, end: c.sfx.start + c.sfx.dur, del: false, lane: c.sfx.row || 0, sp: c.sfx.kind === "clip" && c.sfx.sp > 0 ? +c.sfx.sp : 1 };
  const o = S.ed && S.ed.clips && S.ed.clips[c.key];
  return o ? { start: o.start, end: o.start + o.dur, del: !!o.del, lane: o.lane != null ? o.lane : null, sp: +o.sp > 0 ? +o.sp : 1 } : { start: c.start, end: c.end, del: false, lane: null, sp: 1 };
}
/* kind "clip" = footage playing on top of the main footage, placed from the Footage sidebar: file, off, len, sp and its box
   x, y, w, h as fractions of the frame. It sits on the Clips rows above the Footage track (the top row is in front).
   sound effects placed from the Sounds tab: S.ed.sfx = [{u, id, name, file, start (source time), dur, len, off, vol, row}].
   start is anchored to the footage (it moves with cuts like every clip); dur and off are real seconds of the sound. */
const sfxItems = () => (S.ed && S.ed.sfx) || [];
// kind "ext" = audio taken out of the footage (Extract audio): it plays the footage's own sound from `off` (source time)
// kind "music" = a track from the project's Music/ folder (Music tab): file "Music/<name>", on the Music track (2 rows), same
// move / trim / slip / fades / volume as a sound effect; the blade splits it, and deleting a piece closes the gap after it
const sfxType = it => it.kind === "ext" ? "ext" : it.kind === "music" ? "music" : it.kind === "blur" ? "blur" : it.kind === "clip" ? "top" : "sfx";
function sfxClips() { return sfxItems().map(it => ({ key: "sfx:" + it.u, id: it.name || it.id, type: sfxType(it), sfx: it, start: it.start, end: it.start + it.dur, text: "" })); }
// where a placed sound's file is served from: the Cutnote library, or the opened folder for music
const sfxSrc = it => it.kind === "music" ? "/f/" + String(it.file || "").split("/").map(encodeURIComponent).join("/") : "/lib/" + it.file;
function allClips() { return S.clips.concat(sfxClips()); }
function clipBy(key) { return allClips().find(c => c.key === key) || null; }
// where extracted audio plays from: the footage itself, or the added clip it was taken from
const extFile = it => { const n = srcN(it.off || 0), m = n ? mediaOf(n) : null; return m ? fileUrl(m.file) : null; };
const fileUrl = f => "/f/" + String(f || "").split("/").map(encodeURIComponent).join("/");
// where a clip sits in program time: pieces of the kept footage it overlaps (a sound plays in real time from its anchor)
function spansOf(c, e) { e = e || eff(c); if (c.sfx) { const P = toE(c.sfx.start); return [[P, P + c.sfx.dur]]; } return pieces(e.start, e.end); }
// where a clip shows in program time: one piece per kept span it overlaps
function pieces(a, b) {
  const out = [], V = TL.vis; let E = 0, i = 0;
  for (const s of segs()) {
    const x = Math.max(a, s.in), y = Math.min(b, s.out), k = spOf(s), A = V ? V[i++] : E;
    if (y > x + 1e-4) out.push([A + (x - s.in) / k, A + (y - s.in) / k]);
    E += segLen(s);
  }
  return out;
}
function editable(c) { if (c && c.sfx) return !!S.comp; return S.comp && S.comp.kind === "code" && c !== mainClip(); }

/* ---------- track switches (eye / speaker in the track headers) ---------- */
const LANE_SW = { top: ["mute", "hide"], prog: ["mute", "hide"], wave: ["mute"], lib: ["hide"], video: ["mute", "hide"], other: ["hide"], cap: ["hide"], blur: ["hide"], audio: ["mute"], sfx: ["mute"], ext: ["mute"], music: ["mute"] };
const laneKey = ln => ["prog", "wave", "lib"].includes(ln.type) ? ln.type : ln.type + ":" + (ln.row || 0);
const laneSw = k => (S.ed && S.ed.lanes && S.ed.lanes[k]) || {};
/* Whole tracks (prog, wave, lib) keep one switch each. Packed tracks (b-roll, overlays, captions, sounds) repack their
   rows when clips are trimmed or moved, so their switches live on the clips themselves: S.ed.lanes.clips =
   {"<clip key>": {hide, mute, id, type}}. A row's eye/speaker switches every clip on it at that moment. */
const PACKED = ["top", "video", "other", "cap", "blur", "audio", "sfx", "ext", "music"];
const swOf = key => (S.ed && S.ed.lanes && S.ed.lanes.clips && S.ed.lanes.clips[key]) || {};
const clipSw = c => swOf(c.key);
const rowClips = ln => (ln.clips || []).filter(c => !eff(c).del);
// what a track header shows: a packed row is off when it has clips and every one of them is switched off
function laneState(ln) {
  if (!PACKED.includes(ln.type)) { const sw = Object.assign({}, laneSw(laneKey(ln))); if (ln.type === "prog" && laneSw("wave").mute) sw.mute = true; return sw; }
  const cs = rowClips(ln), o = {};
  if (cs.length) for (const what of ["hide", "mute"]) if (cs.every(c => clipSw(c)[what])) o[what] = true;
  return o;
}
function setClipSw(c, what, on) {
  const L = S.ed.lanes = S.ed.lanes || {}, m = L.clips = L.clips || {};
  const o = Object.assign({}, m[c.key] || {});
  if (on) Object.assign(o, { [what]: true, id: c.id, type: c.type }); else delete o[what];
  if (o.hide || o.mute) m[c.key] = o; else delete m[c.key];
  if (!Object.keys(m).length) delete L.clips;
}
// older saves kept packed-track switches by row number ("other:1"): move them onto the clips that row holds now.
// Returns true when anything changed (the caller saves it). Rows that no longer exist switched nothing, so they go.
function migrateLanes() {
  const L = S.ed && S.ed.lanes; if (!L) return false;
  const old = Object.keys(L).filter(k => /^(video|other|cap|audio|sfx|ext|music):\d+$/.test(k));
  if (!old.length) return false;
  layoutLanes();
  for (const k of old) {
    const ln = TL.lanes.find(l => PACKED.includes(l.type) && laneKey(l) === k), o = L[k];
    delete L[k];
    if (ln) for (const c of rowClips(ln)) for (const what of ["hide", "mute"]) if (o[what]) setClipSw(c, what, true);
  }
  if (!Object.keys(L).length) delete S.ed.lanes;
  return true;
}
// a removed sound takes its switch with it (undo brings both back)
function pruneLanes() {
  const m = S.ed && S.ed.lanes && S.ed.lanes.clips; if (!m) return;
  const have = new Set(sfxItems().map(it => "sfx:" + it.u));
  for (const k of Object.keys(m)) if (k.startsWith("sfx:") && !have.has(k)) delete m[k];
  if (!Object.keys(m).length) { delete S.ed.lanes.clips; if (!Object.keys(S.ed.lanes).length) delete S.ed.lanes; }
}
function laneToggle(ln, what) {
  if (!S.comp) return;
  if (PACKED.includes(ln.type)) {
    const cs = rowClips(ln);
    if (!cs.length) { toast("Nothing on this row yet"); return; }
    const on = !laneState(ln)[what];
    tlBegin(); S.ed = S.ed || { segments: null, clips: {} };
    for (const c of cs) setClipSw(c, what, on);
    const n = cs.length + (cs.length === 1 ? " clip" : " clips");
    tlCommit(); toast(what === "mute" ? (on ? "Muted " : "Unmuted ") + n : (on ? "Hid " : "Showing ") + n);
    return;
  }
  const k = laneKey(ln);
  tlBegin(); S.ed = S.ed || { segments: null, clips: {} }; S.ed.lanes = S.ed.lanes || {};
  const o = Object.assign({}, S.ed.lanes[k] || {});
  if (k === "prog" && what === "mute") {   // one switch for the footage's sound (older saves kept it on the waveform track)
    const was = !!(o.mute || laneSw("wave").mute);
    if (S.ed.lanes.wave) { delete S.ed.lanes.wave.mute; if (!Object.keys(S.ed.lanes.wave).length) delete S.ed.lanes.wave; }
    o.mute = !was;
  } else o[what] = !o[what];
  if (!o[what]) delete o[what];
  if (Object.keys(o).length) S.ed.lanes[k] = o; else delete S.ed.lanes[k];
  tlCommit(); toast(what === "mute" ? (o.mute ? "Track muted" : "Track unmuted") : (o.hide ? "Track hidden" : "Track showing"));
}
// the switch buttons a lane header shows, right-aligned: [{what, x}] (x = left of the 14 px hit box, the button's centre is x + 7)
function laneIcons(ln) { const w = LANE_SW[ln.type] || []; return w.map((what, i) => ({ what, x: G - 22 - (w.length - 1 - i) * 18 })); }
/* switch animation: per switch (laneKey + what) three eased values, worked out from the time on each draw.
   tog 0 = on, 1 = off (eye shut / speaker struck out); hov = hover; prs = pressed. Nothing redraws once they all settle. */
const SWA = new Map();
const RMQ = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : null;
const easeOut = t => 1 - Math.pow(1 - t, 3);
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const twVal = (tw, now) => !tw.d || now - tw.t0 >= tw.d ? tw.b : tw.a + (tw.b - tw.a) * easeOut((now - tw.t0) / tw.d);
function twTo(tw, b, ms, now) {
  if (tw.b === b) return;
  tw.a = twVal(tw, now); tw.b = b; tw.t0 = now;
  tw.d = RMQ && RMQ.matches ? 0 : ms * Math.max(0.35, Math.abs(b - tw.a));   // a reversal half-way takes the time that is left
}
function swState(key, off, hot, down, now) {
  let s = SWA.get(key);
  if (!s) { const tw = v => ({ a: v, b: v, t0: 0, d: 0 }); s = { tog: tw(off ? 1 : 0), hov: tw(hot ? 1 : 0), prs: tw(0) }; SWA.set(key, s); }
  twTo(s.tog, off ? 1 : 0, 240, now); twTo(s.hov, hot ? 1 : 0, hot ? 140 : 200, now); twTo(s.prs, down ? 1 : 0, down ? 70 : 170, now);
  if (now - s.tog.t0 < s.tog.d || now - s.hov.t0 < s.hov.d || now - s.prs.t0 < s.prs.d) swKick();
  return { p: twVal(s.tog, now), h: twVal(s.hov, now), d: twVal(s.prs, now) };
}
// one extra frame while a switch moves. The page's frame loop already draws every frame once the player is ready, so
// this only draws itself before that; either way it stops asking once the switches settle.
let swRaf = 0;
function swKick() { if (!swRaf) swRaf = requestAnimationFrame(() => { swRaf = 0; draw(); }); }
function swRelease() { if (TL.swPress) { TL.swPress = null; draw(); } }
// theme colours as [r, g, b, a] so the switches can blend between them (the canvas normalises any CSS colour)
const COLS = new Map(); let colCtx = null;
function rgbOf(c) {
  let v = COLS.get(c); if (v) return v;
  colCtx = colCtx || document.createElement("canvas").getContext("2d");
  colCtx.fillStyle = "#000"; colCtx.fillStyle = c || "#000"; const s = String(colCtx.fillStyle);
  if (s[0] === "#") v = [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16), 1];
  else { const m = /^rgba?\(/.test(s) ? s.match(/[\d.]+/g) : null; v = m ? [+m[0], +m[1], +m[2], m[3] != null ? +m[3] : 1] : [128, 128, 128, 1]; }
  COLS.set(c, v); return v;
}
const mixRGB = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const rgbaS = v => `rgba(${Math.round(v[0])},${Math.round(v[1])},${Math.round(v[2])},${v[3].toFixed(3)})`;

/* ---------- magnetic timeline ---------- */
// on: overlays, captions and sounds stay stuck to the footage under them when you cut, move or retime it.
// off: they keep their place in time instead.
function holdPlaces() {
  if (TL.magnet) return null;
  const m = new Map();
  for (const c of allClips()) { if (c === mainClip()) continue; const e = eff(c); if (!e.del) m.set(c.key, toE(e.start)); }
  return m;
}
function restorePlaces(m) {
  if (!m) return;
  for (const [key, E0] of m) {
    const c = clipBy(key); if (!c) continue;
    const e = eff(c), ns = +toS(Math.min(E0, Math.max(0, progDur() - 1e-3))).toFixed(4);
    if (Math.abs(ns - e.start) < 1e-4) continue;
    if (c.sfx) { c.sfx.start = ns; continue; }
    if (srcN(ns)) continue;   // part of the build: it can't play over an added clip, so it stays with its footage
    S.ed.clips = S.ed.clips || {};
    const o = Object.assign({}, S.ed.clips[key] || {}, { start: ns, dur: +(e.end - e.start).toFixed(4), del: false });
    S.ed.clips[key] = o;
  }
}
const fmtOf = () => (S.ed && S.ed.format) || null;

/* ---------- history + saving ---------- */
// UNDO: "tl" | {ink: owner, shapes} | "draft" | {undo, redo} (a step kept elsewhere, e.g. a Library placement): what ⌘Z steps back through, newest last.
// REDO: "tl" | {undo, redo}: what ⇧⌘Z steps forward through. Any new edit clears it.
const UNDO = [], REDO = [];
const HIST = { busy: false };
function tlBegin() { if (window.EdPeek && EdPeek.on) EdPeek.end();   // never edit while the edits panel shows "Before"
  TL.hist.push(clone(S.ed || null)); if (TL.hist.length > 200) TL.hist.shift(); TL.fut = []; REDO.length = 0; UNDO.push("tl"); if (UNDO.length > 400) UNDO.shift(); }
// record an edit that isn't part of S.ed (it undoes and redoes itself, maybe asynchronously)
function histPush(step) { UNDO.push(step); if (UNDO.length > 400) UNDO.shift(); REDO.length = 0; TL.fut = []; tlStatus(); }
function histDrop(step) { for (const L of [UNDO, REDO]) { const i = L.lastIndexOf(step); if (i >= 0) L.splice(i, 1); } tlStatus(); }
async function histRun(step, back) {
  HIST.busy = true;
  try { await (back ? step.undo() : step.redo()); toast((back ? "Undo" : "Redo") + (step.label ? ": " + step.label : "")); }
  catch { toast(back ? "Couldn't undo that" : "Couldn't redo that"); }
  finally { HIST.busy = false; tlStatus(); }
}
// ⌘Z. tlOnly (the timeline's own Undo button): skip drawing marks, step back through timeline and Library edits only.
function undoAny(tlOnly) {
  if (HIST.busy || TL.drag) return;
  if (window.CropOpen) { toast("Finish the crop first: Done or Cancel"); return; }
  for (let i = UNDO.length - 1; i >= 0; i--) {
    const u = UNDO[i];
    if (tlOnly && (u === "draft" || (u && u.ink))) continue;
    UNDO.splice(i, 1);
    if (u === "tl") { if (TL.hist.length) { tlUndo(true); return; } continue; }
    if (u === "draft") { if (INK.draft.length) { INK.draft.pop(); INK.sel = null; updateAt(); inkBump(); return; } continue; }
    if (u && u.ink) { const arr = ownerShapes(u.ink); if (arr) { arr.splice(0, arr.length, ...u.shapes); INK.sel = null; inkCommit(u.ink, true); toast("Undo"); return; } continue; }
    if (u && u.undo) { REDO.push(u); histRun(u, true); return; }
  }
  if (TL.hist.length) tlUndo(true);
}
// ⇧⌘Z / ⌘Y
function redoAny() {
  if (HIST.busy || TL.drag) return;
  if (window.CropOpen) { toast("Finish the crop first: Done or Cancel"); return; }
  while (REDO.length) {
    const r = REDO.pop();
    if (r === "tl") { if (TL.fut.length) { tlRedo(true); return; } continue; }
    if (r && r.redo) { UNDO.push(r); histRun(r, false); return; }
  }
}
function tlCommit() {
  migrateLanes(); pruneLanes(); anchorFix(); pruneMedia();
  if (S.ed && !edActive()) S.ed = null;
  layoutLanes(); applyClipEdits(); tlStatus(); fmtSync(); draw(); tlSave();
}
// after undo / redo nothing stays selected, on the timeline or on the frame (a leftover frame selection would take the next ⌫)
// a timeline or frame selection (or none) replaces a picked Library component
const libUnpick = () => { if (window.LibDrawer && LibDrawer.unpick) LibDrawer.unpick(); };
function tlUndo(fromStack) { if (!TL.hist.length) return; if (!fromStack) { const k = UNDO.lastIndexOf("tl"); if (k >= 0) UNDO.splice(k, 1); } TL.fut.push(clone(S.ed || null)); REDO.push("tl"); S.ed = TL.hist.pop(); TL.sel = null; FE.sel = null; libUnpick(); tlCommit(); toast("Undo"); }
function tlRedo(fromStack) { if (!TL.fut.length) return; if (!fromStack) { const k = REDO.lastIndexOf("tl"); if (k >= 0) REDO.splice(k, 1); } TL.hist.push(clone(S.ed || null)); UNDO.push("tl"); S.ed = TL.fut.pop(); TL.sel = null; FE.sel = null; libUnpick(); tlCommit(); toast("Redo"); }
function tlSave() {
  if (!S.comp) return;
  if (window.EdPeek && EdPeek.on) EdPeek.end(false);   // save the real edits, never the borrowed "Before"
  clearTimeout(TL.saveT);
  // capture everything now: the version may change before the timer fires
  const comp = S.comp.id, label = S.comp.label, kind = S.comp.kind;
  const edits = S.ed && edActive() ? edPayload() : null;
  const summary = edits ? edSummary() : [];
  const gen = TL.gen = (TL.gen || 0) + 1;
  TL.pending = true;
  TL.saveT = setTimeout(() => { TL.inflight = (async () => {
    try {
      const d = await api("/api/notes", { op: "edits", comp, label, kind, edits, summary });
      if (gen === TL.gen) S.allEdits = d.edits || {};
      const st = await api("/api/stat"); if (gen === TL.gen) S.notesMtime = st.__notes;
    } catch { toast("Couldn't save the timeline edits"); }
    if (gen === TL.gen) { TL.pending = false; if (TL.needSync) tlSync(); }
  })(); }, 350);
}
const sortKeys = v => Array.isArray(v) ? v.map(sortKeys) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sortKeys(v[k])])) : v;
const canon = e => e ? JSON.stringify(sortKeys({ segments: e.segments || null, clips: e.clips || {}, format: e.format || null, frame: e.frame || {}, sfx: e.sfx || [], lanes: e.lanes || {}, media: e.media || {} })) : "null";
function edPayload() { return { segments: seqEdited() ? clone(segs()) : null, clips: clone(S.ed.clips || {}), format: fmtOf() ? clone(fmtOf()) : null, frame: clone(S.ed.frame || {}), sfx: clone(S.ed.sfx || []), lanes: clone(S.ed.lanes || {}), media: clone(S.ed.media || {}) }; }
function edFrom(srv) { if (srv && srv.media) Object.assign(TL.mreg, clone(srv.media)); return srv ? { segments: srv.segments ? clone(srv.segments) : null, clips: clone(srv.clips || {}), format: srv.format ? clone(srv.format) : null, frame: clone(srv.frame || {}), sfx: clone(srv.sfx || []), lanes: clone(srv.lanes || {}), ...(srv.media && Object.keys(srv.media).length ? { media: clone(srv.media) } : {}) } : null; }
// called whenever notes are (re)loaded: adopt the server's edits for this version unless ours are still being saved
function tlSync() {
  if (window.EdPeek && EdPeek.on) EdPeek.end(false);
  if (!S.comp || TL.pending || TL.drag || (typeof IN !== "undefined" && IN.begun) || (window.SoundPanel && SoundPanel.begun) || window.CropOpen) { TL.needSync = true; return; }
  TL.needSync = false;
  const srv = (S.allEdits || {})[S.comp.id] || null;
  const mine = S.ed && edActive() ? edPayload() : null;
  if (canon(srv) === canon(mine)) return;
  S.ed = edFrom(srv);
  TL.sel = null; FE.sel = null; libUnpick(); TL.hist = []; TL.fut = [];
  for (const L of [UNDO, REDO]) for (let i = L.length - 1; i >= 0; i--) if (L[i] === "tl") L.splice(i, 1);
  if (migrateLanes()) tlSave();
  layoutLanes(); applyClipEdits(); tlStatus(); fmtSync(); draw();
}
// the parts of the original footage no piece plays any more
function cutsOf(ss) {
  const rem = []; let cur = 0;
  for (const s of ss.filter(s => !srcN(s.in)).sort((a, b) => a.in - b.in)) { if (s.in > cur + 0.01) rem.push([cur, s.in]); cur = Math.max(cur, s.out); }
  if (cur < S.dur - 0.01) rem.push([cur, S.dur]);
  return rem;
}
function edSummary() {
  const out = [], ss = segs();
  const capsIn = (a, b) => S.clips.filter(c => c.type === "cap" && c.start < b && c.end > a).map(c => c.text).join(" ").replace(/\s+/g, " ").trim().slice(0, 160);
  if (seqEdited()) {
    const added = Object.entries((S.ed && S.ed.media) || {}).filter(([n]) => ss.some(s => srcN(s.in) === +n));
    if (added.length) out.push("Clips from this project's folder are cut into the main footage (full frame, scaled to fit, black round them where the shape differs): " +
      added.map(([, m]) => `"${m.name}" = file ${m.file}${m.img ? ", a still picture" : m.audio ? "" : ", no sound"}`).filter((x, i, a) => a.indexOf(x) === i).join("; ") + ". Times beside a clip's name are that file's own time");
    out.push("Main footage, play these spans in this order: " + ss.map(s => srcRange(s.in, s.out) + (srcN(s.in) && mediaOf(srcN(s.in)) && mediaOf(srcN(s.in)).img ? ` for ${segLen(s).toFixed(2)} s` : "") + (spOf(s) !== 1 ? ` at ${spOf(s)}× speed` : "")).join(", "));
    for (const s of ss) if (spOf(s) !== 1) out.push(spOf(s) < 1
      ? `Slow motion: ${srcRange(s.in, s.out)} plays at ${spOf(s)}× (${segLen(s).toFixed(2)} s on screen). Retime with frame blending or optical-flow interpolation (ffmpeg minterpolate) so it stays smooth; slow its audio with atempo or replace it with room tone, and keep captions on the words`
      : `Speed up: ${srcRange(s.in, s.out)} plays at ${spOf(s)}× (${segLen(s).toFixed(2)} s on screen); speed its audio with atempo (pitch kept) and retime captions to match`);
    for (const [a, b] of cutsOf(ss)) { const c = capsIn(a, b); out.push(`Cut ${fmt(a)}–${fmt(b)} (${(b - a).toFixed(2)} s)` + (c ? `: "${c}"` : "")); }
    const own = ss.filter(s => !srcN(s.in));
    for (let i = 1; i < own.length; i++) if (own[i].in < own[i - 1].in) out.push(`Moved ${fmt(own[i].in)}–${fmt(own[i].out)} to play after ${fmt(own[i - 1].in)}–${fmt(own[i - 1].out)}`);
  }
  for (const [key, o] of Object.entries((S.ed && S.ed.clips) || {})) {
    const c = S.clips.find(x => x.key === key); if (!c) continue;
    if (+o.sp > 0 && +o.sp !== 1 && !o.del) out.push(`Play ${c.id} [b-roll] at ${o.sp}× speed${o.sp < 1 ? " (slow motion, smooth it with frame blending)" : ""}: it now runs ${fmt(o.start)}–${fmt(o.start + o.dur)}`);
    const name = `${c.id}${c.text ? ` ("${c.text.slice(0, 50)}")` : ""} [${c.type === "cap" ? "caption" : c.type === "audio" ? "sound" : c.type === "video" ? "b-roll" : "overlay"}]`;
    if (o.del) { out.push(`Remove ${name} (was ${fmt(c.start)}–${fmt(c.end)})`); continue; }
    if (o.lane != null) out.push(`Layer ${name}: put it on row ${o.lane + 1} of its track in the editor (top row is in front), so it sits ${o.lane === 0 ? "in front of" : "behind"} the clips on the rows above it`);
    const moved = Math.abs(o.start - c.start) > 1e-3, len = Math.abs(o.dur - (c.end - c.start)) > 1e-3;
    if (moved && !len) out.push(`Move ${name} ${o.start > c.start ? "later" : "earlier"} by ${Math.abs(o.start - c.start).toFixed(2)} s: ${fmt(c.start)}–${fmt(c.end)} → ${fmt(o.start)}–${fmt(o.start + o.dur)} (animations move with it)`);
    else if (len) out.push(`Retime ${name}: ${fmt(c.start)}–${fmt(c.end)} → ${fmt(o.start)}–${fmt(o.start + o.dur)}`);
  }
  for (const [key, o] of Object.entries((S.ed && S.ed.frame) || {})) {
    const bits = [];
    if (o.hide) bits.push("remove it");
    const one = v => String(v).replace(/\s+/g, " ").trim();
    if (o.dx || o.dy) bits.push(`move it ${o.dx ? Math.abs(Math.round(o.dx)) + " px " + (o.dx > 0 ? "right" : "left") : ""}${o.dx && o.dy ? " and " : ""}${o.dy ? Math.abs(Math.round(o.dy)) + " px " + (o.dy > 0 ? "down" : "up") : ""} (CSS translate in its own pixels, which are canvas pixels unless a parent is scaled; the whole time it's on screen)`);
    if (o.s && Math.abs(o.s - 1) > 1e-3) bits.push(`scale it to ${Math.round(o.s * 100)}% (CSS scale around its transform origin)`);
    if (o.color) bits.push(`make its text colour ${o.color}`);
    if (o.op != null) bits.push(`set its opacity to ${Math.round(o.op * 100)}%`);
    if (o.text != null) bits.push(`change its text${o.was != null ? ` from "${one(o.was).slice(0, 120)}"` : ""} to "${one(o.text).slice(0, 300)}"`);
    if (bits.length) out.push(isMainKey(key) ? `Your footage itself on the frame: ${bits.join("; ")}` : `On the frame, ${one(o.name || key)} (element ${key}${key[0] === "/" ? ", child path from the composition root" : ""}): ${bits.join("; ")}`);
  }
  ss.forEach((s, i) => {
    const bits = [s.rev && "play it in reverse (video and audio)", s.flipH && "mirror it left to right", s.flipV && "flip it upside down",
      s.crop && `crop it: ${Math.round(s.crop.l * 100)}% off the left, ${Math.round(s.crop.r * 100)}% off the right, ${Math.round(s.crop.t * 100)}% off the top, ${Math.round(s.crop.b * 100)}% off the bottom (leave the cropped area black, don't zoom)`,
      s.mute && "take its audio out (it now lives on the Audio track, see below)",
      s.vol != null && volLine(s.vol, segBaseVol(s), !srcN(s.in) && footSound().length ? `set its sound (the ${footSound().map(c => "#" + c.id).join(", ")} audio) to` : "set its volume to"),
      s.fadeIn > 0 && `fade it in from black (picture and sound) over ${(+s.fadeIn).toFixed(2)} s`, s.fadeOut > 0 && `fade it out to black (picture and sound) over ${(+s.fadeOut).toFixed(2)} s`,
      s.op != null && `opacity ${Math.round(s.op * 100)}% over black`,
      s.tf && `scale it to ${Math.round((s.tf.s || 1) * 100)}%${s.tf.dx || s.tf.dy ? ` and move it ${Math.round(s.tf.dx || 0)} px across, ${Math.round(s.tf.dy || 0)} px down` : ""} on the ${S.W}×${S.H} frame (black where it no longer covers)`].filter(Boolean);
    if (bits.length) out.push(`Footage ${srcRange(s.in, s.out)}: ${bits.join("; ")}`);
  });
  for (const [key, o] of Object.entries((S.ed && S.ed.clips) || {})) {
    const c = S.clips.find(x => x.key === key); if (!c || o.del) continue;
    const bits = [o.rev && "play it in reverse", o.flipH && "mirror it left to right", o.flipV && "flip it upside down", o.crop && `crop ${Math.round(o.crop.l * 100)}% left, ${Math.round(o.crop.r * 100)}% right, ${Math.round(o.crop.t * 100)}% top, ${Math.round(o.crop.b * 100)}% bottom`,
      o.vol != null && volLine(o.vol, baseVol(c), "volume"), o.fadeIn > 0 && `fade it in over ${(+o.fadeIn).toFixed(2)} s`, o.fadeOut > 0 && `fade it out over ${(+o.fadeOut).toFixed(2)} s`].filter(Boolean);
    if (bits.length) out.push(`${c.id} [${c.type === "cap" ? "caption" : c.type === "audio" ? "sound" : c.type === "video" ? "b-roll" : "overlay"}]: ${bits.join("; ")}`);
  }
  for (const it of sfxItems().filter(x => x.kind === "ext")) {
    const P = toE(it.start), opts = [it.vol != null && it.vol !== 1 && `volume ${Math.round(it.vol * 100)}%`, it.fadeIn > 0 && `fade in ${it.fadeIn.toFixed(2)} s`, it.fadeOut > 0 && `fade out ${it.fadeOut.toFixed(2)} s`,
      it.sp > 0 && it.sp !== 1 && `at ${it.sp}× speed like its footage`, it.rev && "reversed like its footage", it.denoise && "reduce background noise", it.voice && "make the voice clearer (EQ: cut below 80 Hz, lift 2–5 kHz)", it.norm && "even out the loudness (-14 LUFS)", it.mute && "muted"].filter(Boolean);
    out.push(`${swOf("sfx:" + it.u).mute ? "(Muted, leave out) " : ""}Footage audio, separated: play ${srcN(it.off || 0) ? "the sound of" : "the footage's own sound from"} ${srcFmt(it.off)} (${(it.dur * (it.sp || 1)).toFixed(2)} s of it) for ${it.dur.toFixed(2)} s at ${fmt(P)} on the edited timeline${opts.length ? ": " + opts.join(", ") : ""}`);
  }
  for (const it of sfxItems().filter(x => x.kind === "blur")) {
    const P = toE(it.start), px = (v, n) => Math.round(v * n), hidden = swOf("sfx:" + it.u).hide;
    out.push(`${hidden ? "(Switched off, leave out) " : ""}Blur out private information: ${it.shape === "circle" ? "an ellipse" : "a box"} at x ${px(it.x, S.W)}–${px(it.x + it.w, S.W)}, y ${px(it.y, S.H)}–${px(it.y + it.h, S.H)} on the ${S.W}×${S.H} frame, from ${fmt(P)} to ${fmt(P + it.dur)} on the edited timeline (composition time ${srcFmt(it.start)}). Strong Gaussian blur (about ${Math.round((it.amt || 1) * 24 * S.W / 1080)} px) over just that area with a soft edge, so what's under it can't be read; if what it covers moves, keep the blur over it`);
  }
  for (const it of sfxItems().filter(x => x.kind === "clip").sort((a, b) => toE(a.start) - toE(b.start))) out.push(topLine(it));
  for (const it of sfxItems().filter(x => sfxType(x) === "sfx")) {
    const P = toE(it.start), muted = swOf("sfx:" + it.u).mute;
    out.push(`${muted ? "(Muted, leave out) " : ""}Sound effect "${it.name || it.id}" (Cutnote library file library/${it.file}) at ${fmt(P)} on the edited timeline (composition time ${srcFmt(it.start)}), ${it.dur.toFixed(2)} s${it.off > 0.005 ? `, starting ${it.off.toFixed(2)} s into the sound` : ""}, volume ${Math.round((it.vol == null ? 1 : it.vol) * 100)}%`);
  }
  for (const it of sfxItems().filter(x => x.kind === "music").sort((a, b) => (a.row || 0) - (b.row || 0) || toE(a.start) - toE(b.start))) out.push(musicLine(it));
  const NAMES = { top: "Clips on top", prog: "Footage", wave: "Footage audio", lib: "Library", video: "B-roll", other: "Overlays", cap: "Captions", blur: "Blur", audio: "Sound", sfx: "Sound FX", ext: "Audio", music: "Music" };
  for (const [k, o] of Object.entries((S.ed && S.ed.lanes) || {})) {
    if (k === "clips") continue;
    if (o.hide) out.push(k === "prog" ? "Footage track switched off: show black where the footage is (keep its timing and audio)" : `${NAMES[k] || k} track switched off: leave it out`);
    if (o.mute) out.push(k === "wave" || k === "prog" ? "Mute the footage's own audio" : `${NAMES[k] || k} track muted: no audio from it`);
  }
  // clips switched off from their row's eye / speaker (they stay switched wherever they move)
  const name = c => c.key.startsWith("#") || c.sfx ? c.id : `${c.id}${c.type === "cap" && c.text ? ` "${c.text.replace(/\s+/g, " ").trim().slice(0, 40)}"` : ""} at ${fmt(toE(eff(c).start))}`;
  for (const what of ["hide", "mute"]) for (const t of PACKED) {
    const cs = Object.entries((S.ed && S.ed.lanes && S.ed.lanes.clips) || {}).filter(([, o]) => o[what]).map(([key]) => clipBy(key)).filter(c => c && c.type === t && !eff(c).del);
    if (!cs.length || (what === "mute" && (t === "sfx" || t === "ext" || t === "music")) || t === "blur" || t === "top") continue;   // switched-off blurs are marked on their own lines   // muted sounds are marked on their own lines above
    const ids = cs.map(name).join(", ");
    out.push(what === "hide" ? `${NAMES[t]} switched off: leave these clips out (keep everything else on their rows): ${ids}` : `${NAMES[t]} muted: no audio from these clips: ${ids}`);
  }
  const f = fmtOf();
  if (f) {
    const b = cropBox(f), px = (v, n) => Math.round(v * n);
    out.push(`Deliver as ${f.aspect} (${f.w}×${f.h}): crop the ${S.W}×${S.H} canvas to x ${px(b.x, S.W)}–${px(b.x + b.w, S.W)}, y ${px(b.y, S.H)}–${px(b.y + b.h, S.H)} (window centre ${Math.round(f.x * 100)}%, ${Math.round(f.y * 100)}%), then scale to ${f.w}×${f.h}. Re-check captions and overlays sit inside that window.`);
  }
  return out;
}
// one music clip, spelled out for whoever bakes it into a build: which file, which part of the track, where, how loud, fades
// a volume edit for the assistant: the real level (built level × the edit), and what it was built at when that isn't 100%
const volLine = (m, base, verb) => { const v = m * base; return `${verb} ${Math.round(v * 100)}% (data-volume ${+v.toFixed(3)}, ${volDb(v)})${Math.abs(base - 1) > 1e-3 ? `; it was built at ${Math.round(base * 100)}%` : ""}`; };
const volDb = v => v > 0 ? (20 * Math.log10(v) >= 0 ? "+" : "") + (20 * Math.log10(v)).toFixed(1) + " dB" : "silent";
// one clip playing on top of the footage, spelled out for whoever bakes it in
function topLine(it) {
  const P = toE(it.start), sp = it.sp || 1, px = (v, n) => Math.round(v * n), sw = swOf("sfx:" + it.u), full = it.x <= 0.002 && it.y <= 0.002 && it.x + it.w >= 0.998 && it.y + it.h >= 0.998;
  const fx = [sp !== 1 && `at ${sp}× speed`, it.flipH && "mirrored left to right", it.flipV && "flipped upside down", it.op != null && `opacity ${Math.round(it.op * 100)}%`,
    it.crop && `with ${Math.round(it.crop.l * 100)}% cut off its left, ${Math.round(it.crop.r * 100)}% off its right, ${Math.round(it.crop.t * 100)}% off its top, ${Math.round(it.crop.b * 100)}% off its bottom`,
    it.fadeIn > 0 && `fade in ${(+it.fadeIn).toFixed(2)} s`, it.fadeOut > 0 && `fade out ${(+it.fadeOut).toFixed(2)} s`].filter(Boolean);
  const snd = it.img || !it.audio ? "it has no sound" : it.mute || sw.mute || it.vol === 0 ? "leave its sound out" : `its own sound at ${Math.round((it.vol == null ? 1 : it.vol) * 100)}% (${volDb(it.vol == null ? 1 : it.vol)})`;
  return `${sw.hide ? "(Switched off, leave out) " : ""}Clip on top "${it.name}" (${it.img ? "picture" : "video"} file ${it.file} in this project's folder): show it over the main footage, under the captions and overlays (this player shows it over them), from ${fmt(P)} to ${fmt(P + it.dur)} on the edited timeline (composition time ${srcFmt(it.start)})` +
    `${it.img ? "" : `, playing ${fmt(it.off || 0)}–${fmt((it.off || 0) + it.dur * sp)} of the file`}, ${full ? "covering the whole frame" : `at x ${px(it.x, S.W)}–${px(it.x + it.w, S.W)}, y ${px(it.y, S.H)}–${px(it.y + it.h, S.H)}`} on the ${S.W}×${S.H} frame (fill that box, keep its shape)${fx.length ? ", " + fx.join(", ") : ""}; ${snd}; row ${(it.row || 0) + 1} of the clips on top (row 1 is in front)`;
}
function musicLine(it) {
  const P = toE(it.start), vol = it.vol == null ? 1 : it.vol, off = it.off || 0, end = Math.min(P + it.dur, progDur());
  const why = [swOf("sfx:" + it.u).mute && "muted", it.mute && "muted clip"].filter(Boolean);
  const fades = [it.fadeIn > 0 ? `fade in ${(+it.fadeIn).toFixed(2)} s` : "no fade in", it.fadeOut > 0 ? `fade out ${(+it.fadeOut).toFixed(2)} s` : "no fade out"];
  return `${why.length ? `(${why.join(", ")}: leave out) ` : ""}Music "${it.name || it.file}"${it.artist ? " by " + it.artist : ""} (file ${it.file} in the opened folder), Music row ${(it.row || 0) + 1}: ` +
    `play the track from ${fmt(off)} for ${it.dur.toFixed(2)} s (track ${fmt(off)}–${fmt(off + it.dur)}), placed at ${fmt(P)}–${fmt(end)} on the edited timeline (composition time ${srcFmt(it.start)}), ` +
    `volume ${Math.round(vol * 100)}% (${volDb(vol)}), ${fades.join(", ")}. Mix it under the footage's own sound` + (P + it.dur > progDur() + 0.01 ? "; it runs past the end of the video, so stop it there" : "");
}
// the places on the timeline your edits touch, in timeline order: clicking the edits chip walks through them
function edPlaces() {
  if (!edActive()) return [];
  const out = [], ss = segs(), st = segStarts(), ed = S.ed || {};
  const add = (E, t, sel) => out.push({ E, t, sel });
  ss.forEach((s, i) => {
    const changed = s.rev || s.flipH || s.flipV || s.crop || s.mute || s.vol != null || s.fadeIn > 0 || s.fadeOut > 0 || s.op != null || s.tf || spOf(s) !== 1;
    if (changed || (seqEdited() && (i > 0 || s.in > 0.01))) add(st[i], s.in, { kind: "seg", i });
  });
  for (const key of new Set([...Object.keys(ed.clips || {}), ...Object.keys(ed.frame || {}), ...Object.keys((ed.lanes && ed.lanes.clips) || {})])) {
    const c = clipBy(key); if (!c) continue;
    const e = eff(c); add(toE(e.start), e.start, e.del ? null : { kind: "clip", key });
  }
  for (const it of sfxItems()) add(toE(it.start), it.start, { kind: "clip", key: "sfx:" + it.u });
  const seen = new Set();
  return out.filter(p => { const k = p.E.toFixed(2) + JSON.stringify(p.sel); if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => a.E - b.E);
}
function edGo() {
  const ps = edPlaces(); if (!ps.length) return;
  const now = nowE(), same = JSON.stringify(TL.sel || null);
  const cur = ps.findIndex(p => Math.abs(p.E - now) < 0.03 && JSON.stringify(p.sel) === same);   // standing on one: go to the next
  let k = cur >= 0 ? cur + 1 : ps.findIndex(p => p.E >= now - 0.02); if (k < 0 || k >= ps.length) k = 0;
  const p = ps[k];
  pause(); FE.sel = null; TL.sel = p.sel; seek(p.t);
  if (p.E < S.view.start || p.E > S.view.start + S.view.len) { S.view.start = Math.max(0, Math.min(progDur() - S.view.len, p.E - S.view.len * .2)); S.follow = false; }
  TL.cutFlash = [{ E: p.E, t0: performance.now() }]; requestAnimationFrame(bladeTick);
  toast(`Edit ${k + 1} of ${ps.length}`);
}
function tlStatus() {
  const el = $("#tlEdits"); if (!el) return;
  const n = edActive() ? edSummary().length : 0;
  const vid = S.comp && S.comp.kind === "video";
  el.textContent = n ? n + (n === 1 ? " edit" : " edits") + (vid ? " · not exported yet" : " · not in the build yet") : "No timeline edits";
  el.title = "";
  if (window.EdPanel) EdPanel.refresh();
  el.dataset.tip = n ? "Click to see every edit, and each one before and after. " + (vid ? "Export cut writes a new file next to the original" : "Ask Claude to bake these into a clean rebuild from the source footage") : "";
  el.setAttribute("role", n ? "button" : ""); el.tabIndex = n ? 0 : -1;
  el.classList.toggle("on", !!n);
  $("#tlReset").style.display = n ? "" : "none";
  const osp = typeof outSpeed === "function" ? outSpeed() : 0;
  $("#tlExport").style.display = (n || osp) && vid ? "inline-flex" : "none";
  $("#tlExport").dataset.tip = "Export cut (⌘E): save this " + (n ? "cut" : "video") + (osp ? ` at ${spText(osp)}` : "") + " as a new video file next to the original";
  $("#tlUndo").disabled = !TL.hist.length && !UNDO.some(u => u && u.undo);
  $("#tlRedo").disabled = !REDO.some(r => (r === "tl" && TL.fut.length) || (r && r.redo));
}

/* ---------- live preview of clip edits inside the composition ---------- */
function compFrame() {
  const p = S.player && S.player.el; if (!p || p.tagName === "VIDEO") return null;
  const f = p.shadowRoot && p.shadowRoot.querySelector("iframe");
  try { return f && f.contentDocument ? { w: f.contentWindow, d: f.contentDocument } : null; } catch { return null; }
}
const TWEEN0 = new WeakMap();
function compEls(fr) {
  const d = fr.d, all = [...d.querySelectorAll("[data-start]")], byKey = new Map();
  for (const c of S.clips) {
    const el = c.elId ? d.getElementById(c.elId) : all[c.idx];
    if (el && (c.elId || el.tagName.toLowerCase() === c.tag)) byKey.set(c.key, el);
  }
  return byKey;
}

/* ---------- on-frame editing: select an overlay or caption on the frame, drag to move, corner to resize, double-click to retype ---------- */
// Stored as S.ed.frame[key] = {dx, dy, s, hide, text, was, name}. key is "#id", or "/i.j.k" (child path from the composition root).
// Works on anything visible in the composition, including elements its scripts build at runtime.
// Applied with !important rules on CSS translate/scale, which stack on top of the composition's own GSAP transforms.
const FE = { drag: null, text0: new Map(), box: null, sel: null, hoverT: 0, hoverC: null };
const feEdits = () => (S.ed && S.ed.frame) || {};
const feRoot = d => d.querySelector("[data-composition-id]") || d.body;
function feKey(el, d) {
  if (el.id && d.querySelectorAll("#" + CSS.escape(el.id)).length === 1) return "#" + el.id;
  const root = feRoot(d), path = [];
  for (let n = el; n && n !== root; n = n.parentElement) { if (!n.parentElement) return null; path.unshift([...n.parentElement.children].indexOf(n)); }
  return "/" + path.join(".");
}
function feResolve(key, d) {
  if (key === "@main") return S.comp && S.comp.kind === "video" && S.player ? S.player.el : null;   // a plain video file: the video itself
  if (key[0] === "#") return d.getElementById(key.slice(1));
  if (key[0] !== "/") return null;
  let el = feRoot(d); for (const i of key.slice(1).split(".").filter(Boolean)) el = el && el.children[+i];
  return el || null;
}
// the main footage on the frame: "@main" for a plain video file, or the composition's main video element
function isMainKey(key) { const m = mainClip(); return key === "@main" || !!(m && m.elId && key === "#" + m.elId); }
function feName(el) {
  const t = feText0(el).slice(0, 50), cls = typeof el.className === "string" ? el.className.trim().split(/\s+/)[0] : "";
  return (el.id ? "#" + el.id : el.tagName.toLowerCase() + (cls ? "." + cls : "")) + (t ? ` "${t}"` : "");
}
function applyVideoFe() {   // plain video file: move/resize the <video> itself (dx, dy in video pixels)
  const v = S.player && S.player.el; if (!v || v.tagName !== "VIDEO") return;
  const cs = curSeg(), o = feEdits()["@main"] || {}, t = (!srcN(cs.in || 0) && cs.tf) || {}, b = v.getBoundingClientRect(), s0 = parseFloat(getComputedStyle(v).scale) || 1;
  const k = (b.width / s0) / (v.videoWidth || S.W), dx = (o.dx || 0) + (t.dx || 0), dy = (o.dy || 0) + (t.dy || 0), sc = (o.s || 1) * (t.s || 1);
  v.style.translate = dx || dy ? `${dx * k}px ${dy * k}px` : "";
  v.style.scale = sc !== 1 ? String(sc) : "";
}
function applyFrameEdits(fr) {
  if (fr && fr.d === document) { applyVideoFe(); return; }
  const d = fr.d;
  for (const [node, v] of FE.text0) node.nodeValue = v;
  FE.text0.clear();
  for (const e of d.querySelectorAll("[data-hfr-fe]")) e.removeAttribute("data-hfr-fe");
  let st = d.getElementById("hfr-fe-style");
  if (!st) { st = d.createElement("style"); st.id = "hfr-fe-style"; (d.head || d.documentElement).appendChild(st); }
  const rules = []; let n = 0;
  for (const [key, o] of Object.entries(feEdits())) {   // text first (it can replace children), then positions
    const el = feResolve(key, d); if (el && o.text != null) feRetype(el, o.text, d);
  }
  for (const [key, o] of Object.entries(feEdits())) {
    const el = feResolve(key, d); if (!el || !(o.dx || o.dy || (o.s && o.s !== 1) || o.hide || o.color || o.op != null)) continue;
    const id = "f" + n++, sel = `[data-hfr-fe="${id}"]`; el.setAttribute("data-hfr-fe", id);
    if (o.hide) { rules.push(`${sel}{visibility:hidden !important}`); continue; }
    if (o.dx || o.dy || (o.s && o.s !== 1)) rules.push(`${sel}{translate:${+o.dx || 0}px ${+o.dy || 0}px !important;scale:${+o.s || 1} !important}`);
    if (o.op != null && !isMainKey(key)) rules.push(`${sel}{filter:opacity(${Math.max(0, Math.min(1, +o.op))}) !important}`);   // the footage's own opacity is set by mainFx
    if (/^#[0-9a-f]{6}$/i.test(o.color || "")) rules.push(`${sel},${sel} *{color:${o.color} !important;-webkit-text-fill-color:${o.color} !important}`);
  }
  st.textContent = rules.join("\n");
}
// put new words into the element's existing text pieces, so word-by-word styling and animation keep working
function feRetype(el, text, d) {
  const nodes = [], tw = d.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) if (n.nodeValue.trim()) nodes.push(n);
  if (!nodes.length) return;
  const words = text.split(/\s+/).filter(Boolean), last = nodes.length - 1;
  nodes.forEach((n, i) => {
    if (!FE.text0.has(n)) FE.text0.set(n, n.nodeValue);
    const m = n.nodeValue.match(/^(\s*)[\s\S]*?(\s*)$/);
    const part = nodes.length === 1 ? text : i < last ? (words[i] || "") : words.slice(last).join(" ");
    n.nodeValue = m[1] + part + m[2];
  });
}
const feText0 = el => (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
function feGeom() {
  if (S.comp && S.comp.kind === "video" && S.player && S.player.el && S.player.el.tagName === "VIDEO") {   // plain video: page coordinates
    const v = S.player.el, b = v.getBoundingClientRect(); if (!b.width) return null;
    return { video: v, fr: { d: document, w: window }, r: { left: 0, top: 0 }, k: 1, vk: b.width / ((feEdits()["@main"] || {}).s || 1) / (v.videoWidth || S.W) };
  }
  const fr = compFrame(); if (!fr || !S.comp || S.comp.kind !== "code") return null;
  const ifr = S.player.el.shadowRoot && S.player.el.shadowRoot.querySelector("iframe"); if (!ifr) return null;
  const r = ifr.getBoundingClientRect(); if (!r.width) return null;
  return { fr, r, k: r.width / (fr.w.innerWidth || S.W) };
}
function feRect(el, g) { const b = el.getBoundingClientRect(); return { x: g.r.left + b.left * g.k, y: g.r.top + b.top * g.k, w: b.width * g.k, h: b.height * g.k }; }
function feOpacity(el, w) {
  if (el === (S.player && S.player.el) && el.tagName === "VIDEO") return 1;
  let o = 1;
  for (let a = el; a && a.nodeType === 1; a = a.parentElement) {
    const cs = w.getComputedStyle(a); if (cs.display === "none" || cs.visibility === "hidden") return 0;
    o *= +cs.opacity; if (o < 0.05) return 0;
  }
  return o;
}
// is this element something you'd move as one piece? (not the footage, not a full-screen layer)
function feUnit(el, g) {
  const main = mainClip(), root = feRoot(g.fr.d), b = el.getBoundingClientRect(), W = g.fr.w.innerWidth, H = g.fr.w.innerHeight;
  if (el === root || el === g.fr.d.body || (main && main.elId && el.id === main.elId)) return false;
  if (b.width * b.height > 0.8 * W * H || b.height > 1.15 * H || b.width > 1.15 * W) return false;
  return true;
}
// what's under a point (client coords): the smallest visible piece, and the unit to move (nearest timed/id'd ancestor that isn't full-screen)
function feHit(cx, cy) {
  if (srcN(S.t)) return null;   // an added clip is showing: the build isn't on screen (footage.js picks the clip)
  const g = feGeom(); if (!g) return null;
  if (g.video) {   // a plain video file: the only thing to grab is the video
    const b = g.video.getBoundingClientRect();
    if (cx < b.left || cx > b.right || cy < b.top || cy > b.bottom) return null;
    return { g, leaf: g.video, el: g.video, key: "@main", r: feRect(g.video, g), main: true };
  }
  const px = (cx - g.r.left) / g.k, py = (cy - g.r.top) / g.k, d = g.fr.d;
  let best = null;
  for (const e of feRoot(d).querySelectorAll("*")) {
    if (e.closest("svg") && e.tagName.toLowerCase() !== "svg") continue;
    if (e.closest(".cutnote-live, .cn-top")) continue;   // library previews aren't part of the build: library.js moves those
    const b = e.getBoundingClientRect();
    if (b.width < 2 || b.height < 2 || px < b.left || px > b.right || py < b.top || py > b.bottom) continue;
    if (best && b.width * b.height >= best.a) continue;
    if (!feUnit(e, g) || feOpacity(e, g.fr.w) < 0.05) continue;
    best = { leaf: e, a: b.width * b.height };
  }
  if (!best) {   // nothing on top here: your own footage is what you grabbed
    const m = mainClip(), el = m && compEls(g.fr).get(m.key);
    if (!el) return null;
    const b = el.getBoundingClientRect();
    if (px < b.left || px > b.right || py < b.top || py > b.bottom) return null;
    return { g, leaf: el, el, key: feKey(el, d), r: feRect(el, g), main: true };
  }
  let unit = best.leaf;
  for (let a = best.leaf; a && a !== feRoot(d); a = a.parentElement) {
    if (!feUnit(a, g)) break;
    if (a.hasAttribute("data-start") || a.id) { unit = a; break; }
  }
  return { g, leaf: best.leaf, el: unit, key: feKey(unit, d), r: feRect(unit, g) };
}
function feSelected() {
  if (!FE.sel || srcN(S.t)) return null;
  const g = feGeom(); if (!g) return null;
  const el = feResolve(FE.sel, g.fr.d); if (!el || feOpacity(el, g.fr.w) < 0.05) return null;
  const r = feRect(el, g); return r.w >= 2 && r.h >= 2 ? { key: FE.sel, el, r, g } : null;
}
function feSelect(key) {
  FE.sel = key;
  // keep the timeline in step when the piece is also a clip there
  const c = key && key[0] === "#" ? S.clips.find(x => x.elId === key.slice(1)) : null;
  TL.sel = c ? { kind: "clip", key: c.key } : null; draw();
}
// selection box drawn over the frame each animation frame
const feBox = document.createElement("div"); feBox.id = "elsel";
feBox.innerHTML = '<i data-h="0"></i><i data-h="1"></i><i data-h="2"></i><i data-h="3"></i><span></span>';
function feDraw() {
  // a frame selection of a timeline clip lives only as long as that clip is selected on the timeline (undo, reset and
  // sync clear the timeline selection; a leftover frame selection would otherwise take the next ⌫ and hide the clip)
  if (FE.sel && !TL.sel && !FE.drag && FE.sel[0] === "#" && S.clips.some(x => x.elId === FE.sel.slice(1))) FE.sel = null;
  if (!FE.sel && TL.sel && TL.sel.kind === "clip") { const c = S.clips.find(x => x.key === TL.sel.key); if (c && c.elId && editable(c) && c.type !== "audio") FE.sel = "#" + c.elId; }
  if (FE.sel && TL.sel && TL.sel.kind === "clip") { const c = S.clips.find(x => x.key === TL.sel.key); if (c && c.elId && "#" + c.elId !== FE.sel && editable(c) && c.type !== "audio") FE.sel = "#" + c.elId; }
  const s = INK.tool === "select" ? feSelected() : null,   // on-frame pieces aren't drawings: hiding drawings keeps their selection box
  fr = $("#frame").getBoundingClientRect();
  if (!s) { if (FE.box) { feBox.style.display = "none"; FE.box = null; } return; }
  FE.box = { x: s.r.x, y: s.r.y, w: s.r.w, h: s.r.h };
  Object.assign(feBox.style, { display: "block", left: (s.r.x - fr.left) + "px", top: (s.r.y - fr.top) + "px", width: s.r.w + "px", height: s.r.h + "px" });
  feBox.classList.toggle("in", s.r.y - fr.top < 26);   // no room above: the name tag goes inside, never cut off
  const o = feEdits()[s.key] || {}, lbl = (isMainKey(s.key) ? "Your footage" : s.el.id || s.el.tagName.toLowerCase()) + (o.s && o.s !== 1 ? "  " + Math.round(o.s * 100) + "%" : "");
  const sp = feBox.querySelector("span"); if (sp.textContent !== lbl) sp.textContent = lbl;
}
function feCorner(cx, cy) {
  const b = FE.box; if (!b) return -1;
  const pts = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]];
  return pts.findIndex(([x, y]) => Math.abs(cx - x) <= 9 && Math.abs(cy - y) <= 9);
}
function feCursor(cx, cy) {
  const k = feCorner(cx, cy); if (k >= 0) return k % 2 ? "nesw-resize" : "nwse-resize";
  const now = performance.now(); if (now - FE.hoverT > 90) { FE.hoverT = now; FE.hoverC = feHit(cx, cy) ? "move" : null; }
  return FE.hoverC;
}
function feSet(key, patch, name) {
  S.ed = S.ed || { segments: null, clips: {} }; S.ed.frame = S.ed.frame || {};
  const o = Object.assign({}, S.ed.frame[key] || {}, patch);
  for (const k of Object.keys(o)) if (o[k] == null) delete o[k];
  if (name && !o.name) o.name = name;
  if (!o.dx && !o.dy && (!o.s || o.s === 1) && !o.hide && o.text == null && !o.color && o.op == null) delete S.ed.frame[key]; else S.ed.frame[key] = o;
}
// pointer down on the frame with the select tool, after no drawing mark was hit
function feDown(e) {
  if (!S.comp || (S.comp.kind !== "code" && S.comp.kind !== "video")) return false;
  libUnpick();
  const k = feCorner(e.clientX, e.clientY), sel = k >= 0 ? feSelected() : null;
  if (sel) {
    const o = feEdits()[sel.key] || {}, cx = sel.r.x + sel.r.w / 2, cy = sel.r.y + sel.r.h / 2;
    FE.drag = { kind: "scale", key: sel.key, name: sel.key === "@main" || (mainClip() && sel.el.id && sel.el.id === mainClip().elId) ? "Your footage" : feName(sel.el), cx, cy, d0: Math.max(4, Math.hypot(e.clientX - cx, e.clientY - cy)), s0: o.s || 1,
      hw: sel.r.w / 2 / (o.s || 1), hh: sel.r.h / 2 / (o.s || 1), lines: CutSnap.targets(feOthers(sel.el, sel.g)) };
  } else {
    const h = feHit(e.clientX, e.clientY);
    if (!h || !h.key) { if (FE.sel) feSelect(null); return false; }
    feSelect(h.key); if (!h.main) feTextPick(h); else { FE.textKey = null; FE.textFor = h.key; }
    const o = feEdits()[h.key] || {};
    FE.drag = { kind: "move", key: h.key, name: h.main ? "Your footage" : feName(h.el), x0: e.clientX, y0: e.clientY, dx0: o.dx || 0, dy0: o.dy || 0, k: h.g.video ? h.g.vk : h.g.k,
      box0: h.r, lines: CutSnap.targets(feOthers(h.el, h.g)) };
  }
  TL.drag = { kind: "frame" };   // hold back server syncs until the drag ends
  if (S.playing) pause();
  return true;
}
function feMove(e) {
  const d = FE.drag; if (!d) return false;
  if (!d.began) { if (d.kind === "move" && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 3) return true; tlBegin(); d.began = true; }
  if (d.kind === "move") {
    let mx = e.clientX - d.x0, my = e.clientY - d.y0, lockX = false, lockY = false;
    if (e.shiftKey) { if (Math.abs(mx) > Math.abs(my)) { my = 0; lockY = true; } else { mx = 0; lockX = true; } }   // ⇧ keeps it on one axis
    // soft snap: the piece's edges and centre to the frame's centre, thirds, quarters and edges (⌥ moves freely)
    const sn = d.box0 ? CutSnap.move({ left: d.box0.x + mx, top: d.box0.y + my, width: d.box0.w, height: d.box0.h }, e, { lines: d.lines, lockX, lockY }) : { dx: 0, dy: 0 };
    const q = (v, exact) => exact ? Math.round(v * 100) / 100 : Math.round(v);
    const dx = q(d.dx0 + (mx + sn.dx) / d.k, sn.x), dy = q(d.dy0 + (my + sn.dy) / d.k, sn.y);
    feSet(d.key, { dx, dy }, d.name);
  } else {
    let s = Math.max(0.1, Math.min(8, d.s0 * Math.hypot(e.clientX - d.cx, e.clientY - d.cy) / d.d0));
    if (d.hw) s = CutSnap.scale(d.cx, d.cy, d.hw, d.hh, s, e, { lines: d.lines });   // an edge lands softly on a line
    feSet(d.key, { s: Math.round(Math.max(0.1, Math.min(8, s)) * 10000) / 10000 }, d.name);
  }
  const fr = compFrame(); if (fr) applyFrameEdits(fr); else applyVideoFe();
  return true;
}
// other pieces showing now (client rects), so a dragged piece can line up with them; never the footage or full-screen layers
function feOthers(skip, g) {
  if (!g || g.video) return [];
  const out = [];
  try {
    for (const [, el] of compEls(g.fr)) {
      if (el === skip || el.contains(skip) || skip.contains(el) || !feUnit(el, g) || feOpacity(el, g.fr.w) < 0.05) continue;
      const r = feRect(el, g); if (r.w > 2 && r.h > 2) out.push({ left: r.x, top: r.y, width: r.w, height: r.h });
      if (out.length > 24) break;
    }
  } catch (err) {}
  return out;
}
function feUp() {
  const d = FE.drag; if (!d) return false; FE.drag = null; TL.drag = null; CutSnap.hide();
  if (d.began) { tlCommit(); toast(d.kind === "move" ? "Moved" : "Resized to " + Math.round(((feEdits()[d.key] || {}).s || 1) * 100) + "%"); }
  if (TL.needSync) setTimeout(tlSync, 0);
  return true;
}
// ⌫ on a selected piece that isn't a timeline clip hides it (undo brings it back)
function feDelete() {
  if (!FE.sel || TL.sel) return false;   // a timeline selection wins: ⌫ deletes that instead
  if (isMainKey(FE.sel)) { toast("That's your footage: hide it with the eye on its track instead"); return true; }
  const s = feSelected(); if (!s) return false;
  tlBegin(); feSet(FE.sel, { hide: true }, feName(s.el)); feSelect(null); tlCommit(); toast("Hidden (⌘Z brings it back)"); return true;
}
// the text piece under the pointer for a hit: a caption as one line, elsewhere the smallest block of text
function feTextPick(h) {
  const w = h.g.fr.w, isCap = el => /(^|[\s_-])cap/i.test((el.id || "") + " " + (typeof el.className === "string" ? el.className : ""));
  let leaf = h.leaf;
  while (leaf && !(leaf.textContent || "").trim() && leaf !== h.el) leaf = leaf.parentElement;
  for (let a = leaf; a && a !== h.el.parentElement; a = a.parentElement) if (isCap(a)) { leaf = a; break; }
  while (leaf && leaf !== h.el && w.getComputedStyle(leaf).display === "inline" && leaf.parentElement && (leaf.parentElement.textContent || "").trim().length < 200) leaf = leaf.parentElement;
  const key = leaf && (leaf.textContent || "").trim() ? feKey(leaf, h.g.fr.d) : null;
  FE.textKey = key; FE.textFor = h.key;
  return key;
}
// double-click: open the sidebar with the text ready to change
function feText(cx, cy) {
  const h = feHit(cx, cy); if (!h) return false;
  feSelect(h.key); const key = feTextPick(h); if (S.playing) pause();
  renderInsp();
  if (!key) { toast("No text there: use the sidebar to move or resize it"); return true; }
  const ta = $("#inspText"); setTimeout(() => { ta.focus(); ta.select(); }, 60);
  return true;
}

function applyClipEdits() {
  const fr = compFrame(); if (!fr) { applyVideoFe(); mainFx(true); return; }
  const { w, d } = fr;
  prewarm(fr);   // once per loaded version, after its player is ready
  const byKey = compEls(fr);
  for (const e of d.querySelectorAll("[data-hfr-lm]")) { e.muted = e.dataset.hfrLm === "1"; e.removeAttribute("data-hfr-lm"); }   // track mutes come off first, then deletes, then both go back on
  applyFrameEdits(fr);
  const tls = Object.values(w.__timelines || {}).filter(t => t && t.getChildren);
  const tweens = tls.flatMap(t => t.getChildren(true, true, false));
  // put back what we changed last time, then apply the current edits
  for (const tw of tweens) if (TWEEN0.has(tw)) tw.startTime(TWEEN0.get(tw));
  for (const [key, el] of byKey) {
    if (el.dataset.hfrStart != null) {
      el.setAttribute("data-start", el.dataset.hfrStart);
      if (el.dataset.hfrDur) el.setAttribute("data-duration", el.dataset.hfrDur); else el.removeAttribute("data-duration");
    }
    if (el.dataset.hfrZ != null) { el.style.zIndex = el.dataset.hfrZ; delete el.dataset.hfrZ; }
    if (el.dataset.hfrHid) { el.style.display = el.dataset.hfrDisp || ""; if ("muted" in el) el.muted = el.dataset.hfrMuted === "1"; delete el.dataset.hfrHid; }
  }
  const edits = (S.ed && S.ed.clips) || {};
  for (const [key, o] of Object.entries(edits)) {
    const el = byKey.get(key), c = S.clips.find(x => x.key === key); if (!el || !c) continue;
    if (el.dataset.hfrStart == null) { el.dataset.hfrStart = el.getAttribute("data-start"); el.dataset.hfrDur = el.getAttribute("data-duration") || ""; }
    if (o.del) {
      el.dataset.hfrHid = "1"; el.dataset.hfrDisp = el.style.display; el.style.display = "none";
      if ("muted" in el) { el.dataset.hfrMuted = el.muted ? "1" : "0"; el.muted = true; }
      continue;
    }
    el.setAttribute("data-start", o.start.toFixed(3));
    if (c.hasDur || Math.abs(o.dur - (c.end - c.start)) > 1e-4) el.setAttribute("data-duration", o.dur.toFixed(3));
    const delta = o.start - c.start;
    if (Math.abs(delta) > 1e-4) for (const tw of tweens) {
      const tg = tw.targets ? tw.targets() : [];
      if (tg.some(t => t && t.nodeType === 1 && (t === el || el.contains(t)))) {
        if (!TWEEN0.has(tw)) TWEEN0.set(tw, tw.startTime());
        tw.startTime(TWEEN0.get(tw) + delta);
      }
    }
  }
  // layer order preview: when any clip of a kind was moved to another row, order that kind by row (top row in front)
  const rowOf = new Map(); for (const ln of TL.lanes) if (ln.clips) for (const c of ln.clips) rowOf.set(c.key, ln.row);
  for (const type of ["video", "other", "cap", "audio"]) {
    const list = S.clips.filter(c => c.type === type && byKey.has(c.key) && rowOf.has(c.key));
    if (!list.some(c => eff(c).lane != null)) continue;
    const zs = list.map(c => parseInt(w.getComputedStyle(byKey.get(c.key)).zIndex, 10) || 0), rows = Math.max(...list.map(c => rowOf.get(c.key))) + 1;
    const base = Math.max(0, ...zs) + rows;
    for (const c of list) {
      const el = byKey.get(c.key); if (w.getComputedStyle(el).position === "static") continue;
      el.dataset.hfrZ = el.style.zIndex || ""; el.style.zIndex = String(base - rowOf.get(c.key));
    }
  }
  applyLanes(fr, byKey, rowOf);
  try { if (!S.playing) S.player.seek(S.t); } catch {}
}
const mediaIn = el => el.matches("video,audio") ? [el] : [...el.querySelectorAll("video,audio")];
// track switches: hidden tracks fade to nothing (their timing stays), muted tracks lose their sound
function applyLanes(fr, byKey, rowOf) {
  const d = fr.d;
  for (const e of d.querySelectorAll("[data-hfr-lh]")) e.removeAttribute("data-hfr-lh");
  for (const e of d.querySelectorAll("[data-hfr-lm]")) { e.muted = e.dataset.hfrLm === "1"; e.removeAttribute("data-hfr-lm"); }
  for (const e of d.querySelectorAll("[data-hfr-sp]")) e.removeAttribute("data-hfr-sp");
  const mute = el => { for (const m of mediaIn(el)) if (!m.hasAttribute("data-hfr-lm")) { m.dataset.hfrLm = m.muted ? "1" : "0"; m.muted = true; } };
  const main = mainClip();
  for (const [key, el] of byKey) {
    const c = S.clips.find(x => x.key === key); if (!c) continue;
    if (c === main ? laneSw("prog").hide : clipSw(c).hide) el.setAttribute("data-hfr-lh", "");
    if (c !== main && clipSw(c).mute) mute(el);
    const sp = eff(c).sp; if (sp !== 1) for (const m of mediaIn(el)) m.dataset.hfrSp = String(sp);
  }
  let st = d.getElementById("hfr-lane-style");
  if (!st) { st = d.createElement("style"); st.id = "hfr-lane-style"; (d.head || d.documentElement).appendChild(st); }
  // b-roll mirrored or cropped from the right-click menu
  for (const e of d.querySelectorAll("[data-hfr-fx]")) e.removeAttribute("data-hfr-fx");
  const fx = []; let n = 0;
  for (const [key, o] of Object.entries((S.ed && S.ed.clips) || {})) {
    if (!(o.flipH || o.flipV || o.crop)) continue;
    const el = byKey.get(key); if (!el) continue;
    const id = "x" + n++; el.setAttribute("data-hfr-fx", id);
    const rot = o.flipH && o.flipV ? "z 180deg" : o.flipH ? "y 180deg" : o.flipV ? "x 180deg" : "none", c = o.crop;
    fx.push(`[data-hfr-fx="${id}"]{rotate:${rot} !important;${c ? `clip-path:${insetFor(c, o.flipH, o.flipV)} !important;` : ""}}`);
  }
  st.textContent = "[data-hfr-lh]{opacity:0 !important}" + (laneSw("lib").hide ? ".cutnote-live{opacity:0 !important}" : "") + fx.join("");
  mainFx(true);
}

/* ---------- playback through the edited sequence ---------- */
// the player runs at the playback speed times the speed of the footage piece under the playhead
function rateTick() {
  if (!S.player || S.drive) return;   // over 16× the playhead is moved by hand (review.html driveStep)
  const sp = seqEdited() ? spOf(segs()[TL.playSeg != null && segs()[TL.playSeg] ? TL.playSeg : segAtE(nowE())]) : 1;
  const want = Math.max(0.0625, Math.min(16, S.rate * sp));
  if (S.player._r !== want) { S.player._r = want; S.player.setRate(want); }
  TL.curSp = sp;
}
function seqTick() {
  rateTick(); sfxTick(); mainFx(); if (window.ClipFxTick) ClipFxTick();
  if (!S.playing || S.drive || !seqEdited() || TL.drag) return;
  const ss = segs(), t = S.t, eps = 0.5 / FPS, now = performance.now();
  if (TL.jumpUntil && now < TL.jumpUntil) return;   // a jump just happened: let the player land first
  let i = TL.playSeg;
  const jump = j => { TL.playSeg = j; TL.landI = null; TL.jumpAt = now; TL.jumpT = t; TL.jumpUntil = now + 200; S.player.seek(ss[j].in + 0.5 / FPS, true); S.t = ss[j].in; };
  if (i != null && ss[i]) {
    if (t >= ss[i].in - 2 * eps && t <= ss[i].out + 6 * eps) { TL.landI = i; TL.overAt = 0; }
    // ran well past the end of its piece (another tab was in front, a slow moment, a high speed): carry on with the next piece
    else if (t > ss[i].out && (TL.landI === i || (srcN(t) === srcN(ss[i].in) && Math.abs(t - (TL.jumpT || 0)) > 0.25))) {
      if (!TL.overAt) TL.overAt = now;
      if (now - TL.overAt < 60) return;   // (one late report from before a jump doesn't count)
      TL.overAt = 0; let j = i + 1; const joined = k => ss[k] && Math.abs(ss[k].in - ss[k - 1].out) < 1.5 / FPS;
      while (joined(j) && t > ss[j].out) j++;
      if (!ss[j]) { pause(); seekE(progDur()); } else if (joined(j)) TL.playSeg = j; else jump(j);
      return;
    } else if (TL.jumpAt && now - TL.jumpAt < 1500 && ss.findIndex(s => t >= s.in - 2 * eps && t < s.out - eps) < 0) return;   // still on its way there
  }
  if (i == null || !ss[i] || t < ss[i].in - 2 * eps || t > ss[i].out + 6 * eps) i = ss.findIndex(s => t >= s.in - 2 * eps && t < s.out - eps);
  if (i < 0) { const E = toE(t); if (E >= progDur() - eps) { pause(); seekE(progDur()); } else jump(segAtE(E)); return; }
  TL.playSeg = i;
  { const n = ss[i + 1]; if (n && S.player.prep && (ss[i].out - t) / spOf(ss[i]) < 1.6 * Math.max(1, S.rate) && Math.abs(n.in - ss[i].out) > 1.5 / FPS) S.player.prep(n.in + 0.5 / FPS); }   // have the next clip ready on its first frame
  if (t >= ss[i].out - eps) {
    const n = ss[i + 1];
    if (!n) { pause(); S.player.seek(ss[i].out - 1 / FPS); sfxTick(); return; }
    if (Math.abs(n.in - ss[i].out) < 1.5 / FPS) { TL.playSeg = i + 1; return; }   // back-to-back pieces: just keep playing
    jump(i + 1);
  }
}

// Watchdog: while the player plays, every video clip that should be on screen must be playing and in sync.
// (After seeks the HyperFrames player can resume its animations while a video element stays paused.)
let mwLast = 0;
function mediaWatch() {
  const now = performance.now(); if (now - mwLast < 250) return; mwLast = now;
  if (!S.playing || S.drive || TL.drag || srcN(S.t)) return;   // (an added clip is on: the build waits behind it)
  const fr = compFrame(); if (!fr) return;
  for (const m of fr.d.querySelectorAll("[data-hfr-lm]")) if (!m.muted) m.muted = true;   // the player can unmute on play
  { const el = mainEl(); if (el) el._mfx = null; } mainFx();
  const base = S.rate * (TL.curSp || 1);
  for (const v of fr.d.querySelectorAll("video[data-start]")) {
    const csp = +v.dataset.hfrSp || 1;
    if (v.dataset.hfrHid || (csp === 1 && (v.hasAttribute("data-media-start") || v.hasAttribute("data-playback-start")))) continue;
    const a = parseFloat(v.getAttribute("data-start")), d = parseFloat(v.getAttribute("data-duration"));
    if (!isFinite(a)) continue;
    const off = parseFloat(v.getAttribute("data-media-start") || v.getAttribute("data-playback-start") || "0") || 0;
    const local = S.t - a, at = off + local * csp;
    if (local < 0 || (isFinite(d) && local >= d) || (v.duration && at >= v.duration - 0.05)) continue;
    if (Math.abs(v.currentTime - at) > 0.3) { try { v.currentTime = at; } catch {} }
    if (v.paused) v.play().catch(() => {});
    if (Math.abs(v.playbackRate - base * csp) > 1e-3) v.playbackRate = base * csp;
  }
  // look-ahead: a clip starting within the next second that sits paused away from its first frame is parked there once,
  // so it is decoded when it starts (the window widens with the playback speed)
  const ahead = Math.max(1, base);
  for (const m of fr.d.querySelectorAll("video, audio")) {
    if (!m.paused) continue;
    const a = mediaStart(m); if (a == null || a <= S.t || a - S.t > ahead || m.closest("[data-hfr-hid]")) continue;
    const off = mediaOff(m); if (Math.abs((m.currentTime || 0) - off) <= 0.05) continue;
    const was = LOOK.get(m); if (was && now - was < 1500) continue;
    LOOK.set(m, now); try { m.currentTime = off; } catch {}
  }
}
const LOOK = new WeakMap();   // media element -> when the look-ahead last parked it

/* ---------- pre-warm: decode every later clip's first frame before the first play ----------
   On a version's first play, a clip that hasn't been decoded yet stalls playback for ~180 ms when it starts. Once the
   player is ready, walk the composition's video and audio, one every 120 ms (no burst), soonest first: each one that
   hasn't buffered (readyState < 3) gets preload="auto" and is parked at its media start. A clip that is playing or has
   already started is never touched. Another version or a seek stops the walk. */
const mediaOff = m => parseFloat(m.getAttribute("data-media-start") || m.getAttribute("data-playback-start") || "0") || 0;
function mediaStart(m) {
  const u = m.hasAttribute("data-start") ? m : m.closest("[data-start]"), a = u ? parseFloat(u.getAttribute("data-start")) : NaN;
  return isFinite(a) ? a : null;
}
const PW = { doc: null, timer: 0 };
function prewarmStop() { clearTimeout(PW.timer); PW.timer = 0; }
function prewarm(fr) {
  if (!fr || PW.doc === fr.d || !S.comp || S.comp.kind !== "code" || !(S.player && S.player.ready)) return;
  prewarmStop(); PW.doc = fr.d;
  const comp = S.comp, doc = fr.d;
  const list = [...doc.querySelectorAll("video, audio")].map(m => ({ m, a: mediaStart(m) })).filter(x => x.a != null && x.a > S.t).sort((x, y) => x.a - y.a);
  let i = 0, last = { t: S.t, at: performance.now(), playing: S.playing };
  const step = () => {
    PW.timer = 0;
    const f = compFrame(); if (S.comp !== comp || !f || f.d !== doc) return;   // another version
    const now = performance.now(), run = last.playing && S.playing ? (now - last.at) / 1000 * S.rate * (TL.curSp || 1) : 0;
    if (Math.abs(S.t - (last.t + run)) > (last.playing || S.playing ? 0.5 : 1.5 / FPS)) return;   // a seek: stop here
    last = { t: S.t, at: now, playing: S.playing };
    while (i < list.length) {
      const m = list[i++].m, a = mediaStart(m);
      if (!m.isConnected || !m.paused || a == null || a <= S.t || m.readyState >= 3 || m.closest("[data-hfr-hid]")) continue;
      if (m.preload !== "auto") m.preload = "auto";
      const off = mediaOff(m);
      if (m.readyState < 2 || Math.abs((m.currentTime || 0) - off) > 0.05) { try { m.currentTime = off; } catch {} }
      break;
    }
    if (i < list.length) PW.timer = setTimeout(step, 120);
  };
  PW.timer = setTimeout(step, 120);
}

/* sound effects play from the page (they aren't part of the composition) */
const SFXA = new Map();
// the footage's own media element and its source URL / clock (for extracted audio, mirror, crop and mute)
function mainEl() {
  if (S.comp && S.comp.kind === "video") return S.player && S.player.el;
  const fr = compFrame(), m = mainClip(); return fr && m ? compEls(fr).get(m.key) || null : null;
}
function mainMedia() { const el = mainEl(); return el ? (el.matches("video,audio") ? el : el.querySelector("video,audio")) : null; }
function mainSrc() { const v = mainMedia(); return v ? v.currentSrc || v.src || null : null; }
function mainMediaAt(t) {
  const m = mainClip(), v = mainMedia();
  const off = v ? parseFloat(v.getAttribute("data-media-start") || v.getAttribute("data-playback-start") || "0") || 0 : 0;
  return t - (m && S.comp && S.comp.kind === "code" ? m.start : 0) + off;
}
// what the piece under the playhead asks of the footage: mirrored, cropped, muted (its audio taken out)
function curSegI() { const ss = segs(); return TL.playSeg != null && ss[TL.playSeg] ? TL.playSeg : segAtE(nowE()); }
function curSeg() { return segs()[curSegI()] || {}; }
// how far a piece's fades have it at this moment: 0 (black / silent) to 1
function segFadeAt(i, E) {
  const s = segs()[i]; if (!s || !(s.fadeIn || s.fadeOut)) return 1;
  const L = segLen(s), at = (E == null ? nowE() : E) - segStarts()[i];
  let a = 1; if (s.fadeIn) a = Math.min(a, at / s.fadeIn); if (s.fadeOut) a = Math.min(a, (L - at) / s.fadeOut);
  return Math.max(0, Math.min(1, a));
}
function mainFx(force) {
  const i = curSegI(), s = segs()[i] || {}, c = s.crop, fa = segFadeAt(i);
  if (srcN(s.in || 0)) { if (S.player && S.player.mediaFx) S.player.mediaFx(s, fa); return; }
  const el = mainEl(); if (!el) return;
  const rot = s.flipH && s.flipV ? "z 180deg" : s.flipH ? "y 180deg" : s.flipV ? "x 180deg" : "";
  const clip = c ? insetFor(c, s.flipH, s.flipV) : "";
  const muted = !!(laneSw("prog").mute || laneSw("wave").mute || s.mute);
  const off = S.comp && S.comp.kind === "video" && laneSw("prog").hide;   // the track is switched off: black, as it exports
  const op = off ? 0 : (s.op == null ? 1 : s.op) * fa, vol = (s.vol == null ? 1 : s.vol) * fa, tf = s.tf ? JSON.stringify(s.tf) : "";
  const sig = rot + "|" + clip + "|" + muted + "|" + op.toFixed(3) + "|" + vol.toFixed(3) + "|" + tf;
  if (!force && el._mfx === sig) return;
  const tfChanged = (el._mtf || "") !== tf; el._mfx = sig; el._mtf = tf;
  el.style.rotate = rot; el.style.clipPath = clip;
  el.style.filter = op < 0.999 ? `opacity(${op.toFixed(3)})` : "";   // over the black stage: fading the footage fades it to black
  if (tfChanged || force) mainTf(el, s.tf);
  muteMain(muted); if (!muted) mainVol(vol);
}
// a footage piece's own scale and position (canvas px), on top of any move made to the whole footage on the frame
function mainTf(el, t) {
  if (S.comp && S.comp.kind === "video") { applyVideoFe(); return; }
  const m = mainClip(), o = (m && m.elId && feEdits()["#" + m.elId]) || {};
  if (!t) { el.style.removeProperty("translate"); el.style.removeProperty("scale"); return; }
  el.style.setProperty("translate", `${(o.dx || 0) + (t.dx || 0)}px ${(o.dy || 0) + (t.dy || 0)}px`, "important");
  el.style.setProperty("scale", String((o.s || 1) * (t.s || 1)), "important");
}
// a footage piece's volume (and its fades). A page can't play louder than 100%: louder plays at full here and in the export.
function mainVol(v) {
  const m = mainMedia(); if (!m) return;
  if (S.comp && S.comp.kind === "video") { const w = Math.min(1, Math.max(0, v)); if (Math.abs(m.volume - w) > 1e-3) m.volume = w; return; }
  for (const x of [m, ...footSoundEls()]) volOn(x, v);
}
function volOn(m, v) {   // v times the level it was built at: data-volume (the composition's player mixes by it) and the element
  if (m._cnV0 === undefined) m._cnV0 = m.getAttribute("data-volume");
  const base = m._cnV0 == null ? 1 : +m._cnV0 || 1;
  if (Math.abs(v - 1) < 1e-3) { if (m._cnV0 == null) m.removeAttribute("data-volume"); else m.setAttribute("data-volume", m._cnV0); m.volume = Math.min(1, base); return; }
  const w = Math.min(1, Math.max(0, v * base)); m.setAttribute("data-volume", w.toFixed(3)); m.volume = w;
}
// crop sides as seen on screen -> inset() in the element's own (mirrored) coordinates
function insetFor(c, fh, fv) {
  const l = fh ? c.r : c.l, r = fh ? c.l : c.r, t = fv ? c.b : c.t, b = fv ? c.t : c.b;
  return `inset(${(t || 0) * 100}% ${(r || 0) * 100}% ${(b || 0) * 100}% ${(l || 0) * 100}%)`;
}
// silence the footage. A composition's player mixes media itself and reads data-volume every frame, so set that
// (and the element volume); a plain video file is just muted. Only ever undo what we did.
function muteMain(on) {
  const m = mainMedia(); if (!m) return;
  if (S.comp && S.comp.kind === "video") {
    if (on && !m._cnMute) { m._cnMute = { muted: m.muted }; m.muted = true; }
    else if (!on && m._cnMute) { m.muted = m._cnMute.muted; m._cnMute = null; }
    else if (on && !m.muted) m.muted = true;
    return;
  }
  for (const x of [m, ...footSoundEls()]) {
    if (on) {
      if (!x._cnMute) x._cnMute = { vol: x.getAttribute("data-volume") };
      if (x.getAttribute("data-volume") !== "0") x.setAttribute("data-volume", "0");
      if (x.volume !== 0) x.volume = 0;
    } else if (x._cnMute) {
      const v = x._cnMute.vol; x._cnMute = null;
      if (v == null) x.removeAttribute("data-volume"); else x.setAttribute("data-volume", v);
      x.volume = Math.min(1, v == null ? 1 : +v || 1);
    }
  }
}
/* The player's clock moves in steps (a few times a second, about once a second in a background tab), while page
   audio runs smoothly. Between steps, run the clock on from its last change, so long sounds such as music aren't
   pulled back on every step (that made music stutter and sound muffled). */
const LT = { t: null, at: 0 };
function liveT() {
  const now = performance.now();
  if (S.t !== LT.t || !S.playing) { LT.t = S.t; LT.at = now; return S.t; }
  return S.t + Math.min(1.5, (now - LT.at) / 1000) * (S.rate || 1);
}
function sfxTick() {
  const keep = new Set(), E = nowE(liveT()), run = S.playing && !S.drive && !(TL.drag && TL.drag.kind !== "click");
  for (const it of sfxItems()) {
    if (it.kind === "blur" || it.kind === "clip") continue;   // a blur is silent, a clip on top plays its own sound (footage.js)
    keep.add(it.u);
    const ext = it.kind === "ext", src = ext ? extFile(it) || mainSrc() : sfxSrc(it); if (!src) continue;
    let a = SFXA.get(it.u);
    if (!a || a._f !== src) { if (a) a.pause(); a = new Audio(src); a.preload = "auto"; a._f = src; SFXA.set(it.u, a); }
    const local = E - toE(it.start);
    // (while a track from the Music tab is auditioned, placed music stays quiet so the two don't play over each other)
    const on = run && !swOf("sfx:" + it.u).mute && !it.mute && !(it.kind === "music" && TL.audition)
      && local >= -0.02 && local < it.dur - 0.01 && (it.kind !== "music" || E < progDur() - 0.01);
    if (!on) { if (!a.paused) a.pause(); continue; }
    const isp = ext && it.sp > 0 ? it.sp : 1;
    const want = ext ? (srcN(it.off || 0) ? localT(it.off) : mainMediaAt(it.off || 0)) + Math.max(0, local) * isp : (it.off || 0) + Math.max(0, local);
    let gain = it.vol == null ? 1 : it.vol;
    if (it.fadeIn > 0 && local < it.fadeIn) gain *= Math.max(0, local / it.fadeIn);
    if (it.fadeOut > 0 && it.dur - local < it.fadeOut) gain *= Math.max(0, (it.dur - local) / it.fadeOut);
    a.volume = Math.max(0, Math.min(1, gain));
    { const r = S.rate * (ext && it.sp > 0 ? it.sp : 1); if (Math.abs(a.playbackRate - r) > 1e-3) a.playbackRate = r; }
    if (a.paused) { try { a.currentTime = want; } catch {} a.play().catch(() => {}); }
    else if (Math.abs(a.currentTime - want) > 0.25 * Math.max(1, S.rate)) { try { a.currentTime = want; } catch {} }
  }
  for (const [u, a] of SFXA) if (!keep.has(u)) { a.pause(); SFXA.delete(u); }
}
// add a sound from the Sounds tab at program time E (on a given Sound FX row, or the first free one)
function sfxAdd(snd, E, row) {
  if (!S.comp) { toast("Pick a version first"); return; }
  if (S.comp.kind === "video" && S.info.layout !== "folder") { toast("Sound effects need the live version or a plain video"); return; }
  E = Math.max(0, Math.min(Math.max(0, progDur() - 0.05), E));
  if (row == null) {
    const busy = r => sfxItems().some(it => sfxType(it) === "sfx" && (it.row || 0) === r && E < toE(it.start) + it.dur - 1e-3 && E + snd.dur > toE(it.start) + 1e-3);
    row = 0; while (row < 7 && busy(row)) row++;
  }
  tlBegin(); S.ed = S.ed || { segments: null, clips: {} }; S.ed.sfx = S.ed.sfx || [];
  const it = { u: Math.random().toString(36).slice(2, 10), id: snd.id, name: snd.name, file: snd.file, start: +toS(E).toFixed(4), dur: +snd.dur, len: +snd.dur, off: 0, vol: 1, row };
  S.ed.sfx.push(it); TL.sel = { kind: "clip", key: "sfx:" + it.u };
  tlCommit(); toast(`Added "${snd.name}" at ${fmt(E)}`);
}

/* ---------- actions ---------- */
function tlSetTool(t) {
  TL.tool = t; cv.dataset.tool = t; TL.hoverCut = null;
  document.querySelectorAll("#tlbar [data-ttool]").forEach(b => b.classList.toggle("on", b.dataset.ttool === t));
}
function canEdit() {
  if (S.comp && S.comp.kind === "code") return true;
  if (S.comp && S.comp.kind === "video" && S.info.layout === "folder") return true;
  toast(S.comp && S.comp.kind === "video" ? (S.info.comps.some(c => c.kind === "code") ? "Rendered files can't be edited here: pick the live version" : "There's no edit in this project yet, only its videos. Ask your AI assistant to build one, then cut it here") : "Pick a version to edit first"); return false;
}
function tlSplitAt(E) {
  if (!canEdit()) return;
  const ss = segs(), i = segAtE(E), st = segStarts()[i], s = ss[i];
  const t = s.in + (E - st) * spOf(s);
  if (t - s.in < 2 / FPS || s.out - t < 2 / FPS) { toast("Too close to a cut"); return; }
  tlBegin();
  const n = clone(ss); n.splice(i, 1, Object.assign({}, s, { out: +t.toFixed(4) }), Object.assign({}, s, { in: +t.toFixed(4) }));
  S.ed = Object.assign(S.ed || { clips: {} }, { segments: n });
  TL.sel = { kind: "seg", i: i + 1 }; tlCommit(); toast("Split at " + fmt(E));
}
function tlDelete() {
  if (!canEdit()) return;
  const sel = TL.sel; if (!sel) { toast("Select a clip on the timeline first"); return; }
  if (sel.kind === "seg") {
    const ss = segs(); if (ss.length < 2) { toast("Split first (S) — that's the whole video"); return; }
    tlBegin(); const keep = holdPlaces(); const n = clone(ss); const [g] = n.splice(sel.i, 1);
    S.ed = Object.assign(S.ed || { clips: {} }, { segments: n }); restorePlaces(keep);
    TL.sel = null; tlCommit(); toast("Removed " + segLen(g).toFixed(2) + " s");
    return;
  }
  const c = clipBy(sel.key); if (!c) return;
  if (c.sfx && c.type === "music") { musicDelete(c.sfx); return; }
  if (c.sfx) { tlBegin(); S.ed.sfx = sfxItems().filter(it => it !== c.sfx); TL.sel = null; tlCommit(); toast("Removed " + c.id); return; }
  tlBegin(); const e = eff(c);
  S.ed = S.ed || { segments: null, clips: {} }; S.ed.clips = S.ed.clips || {};
  S.ed.clips[c.key] = { start: e.start, dur: e.end - e.start, del: true };
  TL.sel = null; FE.sel = null; tlCommit(); toast("Removed " + c.id);
}
/* ---------- music clips: blade and ripple delete ---------- */
// split a music clip at program time E into two clips that play on without a break (the second one starts further into the track)
function musicSplit(it, E) {
  if (!canEdit()) return false;
  const P = toE(it.start), local = E - P;
  if (local < 0.1 || it.dur - local < 0.1) { toast("Too close to the end of the music clip"); return false; }
  tlBegin();
  const b = Object.assign(clone(it), { u: Math.random().toString(36).slice(2, 10), start: +toS(E).toFixed(4), off: +((it.off || 0) + local).toFixed(4), dur: +(it.dur - local).toFixed(4) });
  it.dur = +local.toFixed(4);
  delete it.fadeOut; delete b.fadeIn;   // the join plays straight through: the fades stay at the outer ends
  if (it.fadeIn > it.dur / 2) it.fadeIn = +(it.dur / 2).toFixed(3);
  if (b.fadeOut > b.dur / 2) b.fadeOut = +(b.dur / 2).toFixed(3);
  const arr = S.ed.sfx; arr.splice(arr.indexOf(it) + 1, 0, b);
  TL.sel = { kind: "clip", key: "sfx:" + b.u }; tlCommit(); toast("Split the music at " + fmt(E));
  return true;
}
// split a clip on top at program time E: the second half carries on from the same moment of the file
function topSplit(it, E) {
  const local = E - toE(it.start), sp = it.sp || 1;
  if (local < 0.05 || it.dur - local < 0.05) { toast("Too close to the end of the clip"); return; }
  tlBegin();
  const b = Object.assign(clone(it), { u: Math.random().toString(36).slice(2, 10), start: +toS(E).toFixed(4), off: it.img ? 0 : +((it.off || 0) + local * sp).toFixed(4), dur: +(it.dur - local).toFixed(4) });
  it.dur = +local.toFixed(4); delete it.fadeOut; delete b.fadeIn;
  if (it.fadeIn > it.dur / 2) it.fadeIn = +(it.dur / 2).toFixed(3);
  if (b.fadeOut > b.dur / 2) b.fadeOut = +(b.dur / 2).toFixed(3);
  S.ed.sfx.splice(S.ed.sfx.indexOf(it) + 1, 0, b);
  TL.sel = { kind: "clip", key: "sfx:" + b.u }; tlCommit(); toast("Split the clip at " + fmt(E));
}
// blade at the playhead (⌘B): a selected music clip under the playhead is split, otherwise the footage
function tlBladeAt(E) {
  const c = TL.sel && TL.sel.kind === "clip" ? clipBy(TL.sel.key) : null;
  if (c && c.type === "top") { const P = toE(c.sfx.start); if (E > P && E < P + c.sfx.dur) { topSplit(c.sfx, E); return; } }
  if (c && c.type === "music") { const P = toE(c.sfx.start); if (E > P && E < P + c.sfx.dur) { musicSplit(c.sfx, E); return; } }
  tlSplitAt(E);
}
// delete a piece of music; the music clips butted up after it on its row move up to close the gap (ripple)
function musicDelete(it) {
  if (!canEdit()) return;
  const row = it.row || 0, others = sfxItems().filter(x => x !== it && x.kind === "music" && (x.row || 0) === row);
  const chain = []; let end = toE(it.start) + it.dur;
  for (;;) { const n = others.find(x => !chain.includes(x) && Math.abs(toE(x.start) - end) < 0.02); if (!n) break; chain.push(n); end = toE(n.start) + n.dur; }
  tlBegin();
  const P0 = toE(it.start);
  let at = P0; for (const x of chain) { x.start = +toS(at).toFixed(4); at += x.dur; }
  S.ed.sfx = sfxItems().filter(x => x !== it); TL.sel = null; tlCommit();
  toast(chain.length ? "Removed that piece of music: the rest moved up to close the gap" : "Removed " + (it.name || "the music"));
}
// Q / W: ripple-trim the footage span under the playhead from its start (or to its end)
function tlTrimTo(which) {
  if (!canEdit()) return;
  const E = nowE(), ss = segs(), i = segAtE(E), s = ss[i], t = s.in + (E - segStarts()[i]) * spOf(s);
  if (which === "start" ? t - s.in < 2 / FPS : s.out - t < 2 / FPS) { toast("Nothing to trim here"); return; }
  if (which === "start" ? t >= s.out - 2 / FPS : t <= s.in + 2 / FPS) { toast("That would leave nothing of this piece. To take it out, click it and press Delete"); return; }
  tlBegin(); const keep = holdPlaces();
  const n = clone(ss);
  if (which === "start") n[i].in = +t.toFixed(4); else n[i].out = +t.toFixed(4);
  S.ed = Object.assign(S.ed || { clips: {} }, { segments: n }); restorePlaces(keep);
  TL.playSeg = null; tlCommit(); seekE(which === "start" ? segStarts()[i] : segStarts()[i] + segLen(n[i]) - 1 / FPS);
  toast(which === "start" ? "Trimmed the start to the playhead" : "Trimmed the end to the playhead");
}
function tlJumpEdit(dir) {
  const E = nowE(), pts = new Set([0, progDur(), ...segStarts()]);
  for (const c of allClips()) { const e = eff(c); if (!e.del && c.type !== "cap") for (const [a, b] of spansOf(c, e)) { pts.add(a); pts.add(b); } }
  const list = [...pts].sort((a, b) => a - b);
  const to = dir > 0 ? list.find(p => p > E + 0.5 / FPS) : [...list].reverse().find(p => p < E - 0.5 / FPS);
  if (to != null) { pause(); seekE(to); }
}
// speed of the selected footage piece or b-roll clip
function tlSetSpeed(v) {
  if (!canEdit()) return;
  v = +v; const sel = TL.sel;
  const label = v === 1 ? "Normal speed" : v < 1 ? `Slow motion ${v}×` : `Sped up ${v}×`;
  if (sel && sel.kind === "seg") {
    tlBegin(); const keep = holdPlaces(); const n = clone(segs());
    if (v === 1) delete n[sel.i].sp; else n[sel.i].sp = v;
    S.ed = Object.assign(S.ed || { clips: {} }, { segments: n }); restorePlaces(keep);
    tlCommit(); seekE(segStarts()[sel.i]); toast(label); return;
  }
  const c = sel && sel.kind === "clip" ? clipBy(sel.key) : null;
  if (c && c.type === "video" && editable(c)) {
    const e = eff(c); tlBegin();
    S.ed = S.ed || { segments: null, clips: {} }; S.ed.clips = S.ed.clips || {};
    const o = Object.assign({}, S.ed.clips[c.key] || {}, { start: e.start, dur: +((e.end - e.start) * e.sp / v).toFixed(4), del: false });
    if (v === 1) delete o.sp; else o.sp = v;
    S.ed.clips[c.key] = o; tlCommit(); toast(label); return;
  }
  if (c && c.type === "top" && !c.sfx.img) {   // same part of the file, played slower or faster
    const it = c.sfx; tlBegin(); it.dur = +(it.dur * (it.sp || 1) / v).toFixed(4);
    if (v === 1) delete it.sp; else it.sp = v;
    for (const k of ["fadeIn", "fadeOut"]) if (it[k] > it.dur / 2) it[k] = +(it.dur / 2).toFixed(3);
    tlCommit(); toast(label); return;
  }
  toast("Select a footage piece or a b-roll clip first");
}
function tlSetVol(v) {
  const c = TL.sel && TL.sel.kind === "clip" ? clipBy(TL.sel.key) : null;
  if (!c || !c.sfx) { toast("Select a sound effect first"); return; }
  tlBegin(); c.sfx.vol = +v; tlCommit(); toast("Volume " + Math.round(v * 100) + "%");
}
function tlReset() {
  if (!edActive() || !confirm("Throw away all timeline edits on " + S.comp.label + "?")) return;
  tlBegin(); S.ed = null; TL.sel = null; FE.sel = null; libUnpick(); tlCommit(); fmtSync();
}
function zoomBy(f, aroundX) {
  const w = tlW() - G, D = progDur() || 10;
  const ax = aroundX == null ? (X(nowE()) - G) : aroundX - G;
  const at = S.view.start + ax / w * S.view.len;
  const len = Math.max(1, Math.min(D, S.view.len * f));
  S.view.start = Math.max(0, Math.min(D - len, at - ax / w * len)); S.view.len = len; S.follow = false; draw();
}

/* ---------- layout ---------- */
// the Music track has two rows: a music clip pasted or duplicated onto a higher row moves to a free one of the two
function musicRows() {
  const ms = sfxItems().filter(x => x.kind === "music");
  for (const it of ms) {
    if ((it.row || 0) <= 1) continue;
    const P = toE(it.start), busy = r => ms.some(o => o !== it && (o.row || 0) === r && P < toE(o.start) + o.dur - 1e-3 && P + it.dur > toE(o.start) + 1e-3);
    it.row = busy(0) && !busy(1) ? 1 : 0;
  }
}
function layoutLanes() {
  const main = mainClip();
  musicRows();
  // rows of one kind of clip: clips dragged to a row stay there, the rest pack into the first row with room
  const rowsOf = (type, cap) => {
    const rows = [], mk = () => { const r = { type, clips: [], spans: [] }; rows.push(r); return r; };
    const list = allClips().filter(c => c.type === type && c !== main && !eff(c).del).map(c => ({ c, e: eff(c) })).sort((a, b) => a.e.start - b.e.start);
    for (const it of list.filter(it => it.e.lane != null)) {
      const L = Math.max(0, Math.min(type === "music" || type === "top" ? cap - 1 : 11, it.e.lane)); while (rows.length <= L) mk();
      rows[L].clips.push(it.c); rows[L].spans.push([it.e.start, it.e.end]);
    }
    for (const it of list.filter(it => it.e.lane == null)) {
      let r = rows.find(r => !r.spans.some(([a, b]) => it.e.start < b - 1e-3 && it.e.end > a + 1e-3));
      if (!r) r = rows.length >= cap ? rows[rows.length - 1] : mk();
      r.clips.push(it.c); r.spans.push([it.e.start, it.e.end]);
    }
    const dg = TL.drag && TL.drag.kind === "clipmove" && TL.drag.type === type;
    if (dg && rows.length < (type === "music" || type === "top" ? cap : type === "sfx" || type === "ext" ? 8 : 12)) mk().ghost = true;   // an empty row to drop into while dragging
    return rows;
  };
  TL.lanes = [
    // library components and caption styles placed from the sidebar (library.js draws their blocks over this lane)
    ...(window.LibDrawer && LibDrawer.hasLane() ? [{ type: "lib", label: "Library", h: LibDrawer.laneH(), clips: [] }] : []),
    // clips playing on top of the footage; an empty row to drop into while a clip is dragged in from the Footage sidebar
    ...(() => { if (!S.comp) return []; const r = rowsOf("top", 6); if (!r.length && TL.topDrop) r.push({ type: "top", clips: [], spans: [] }); return r.map((x, i) => ({ ...x, label: i ? "" : "Clips", h: ROW_H, row: i })); })(),
    ...(main ? [{ type: "prog", label: "Footage", h: PROG_H }, ...(TL.wave ? [{ type: "wave", label: "Waveform", h: WAVE_H }] : [])] : []),
    ...rowsOf("ext", 4).map((r, i) => ({ ...r, label: i ? "" : "Audio", h: ROW_H, row: i })),
    ...rowsOf("video", 3).map((r, i) => ({ ...r, label: i ? "" : "B-roll", h: ROW_H, row: i })),
    ...rowsOf("other", 6).map((r, i) => ({ ...r, label: i ? "" : "Overlays", h: ROW_H, row: i })),
    ...rowsOf("cap", 2).map((r, i) => ({ ...r, label: i ? "" : "Captions", h: CAP_H, row: i })),
    ...rowsOf("blur", 4).map((r, i) => ({ ...r, label: i ? "" : "Blur", h: ROW_H, row: i })),   // private things blurred out (blurfx.js)
    ...rowsOf("audio", 3).map((r, i) => ({ ...r, label: i ? "" : "Sound", h: SFX_H, row: i })),
    ...(() => { if (!S.comp) return []; const r = rowsOf("sfx", 8); if (!r.length) r.push({ type: "sfx", clips: [], spans: [] }); return r.map((x, i) => ({ ...x, label: i ? "" : "Sound FX", h: ROW_H, row: i })); })(),
    // Music: shown once a track is placed, or as a drop zone while one is dragged in from the Music tab
    ...(() => { if (!S.comp) return []; const r = rowsOf("music", 2); if (!r.length && TL.musicDrop) r.push({ type: "music", clips: [], spans: [] }); return r.map((x, i) => ({ ...x, label: i ? "" : "Music", h: ROW_H, row: i })); })(),
  ];
  // deleted clips leave the lanes; undo (⌘Z) or Reset brings them back
}
async function loadMedia() {
  TL.media = null; TL.img = null;
  const m = mainClip(); if (!m || !S.comp || !m.src) return;
  try {
    const info = await api("/api/media?comp=" + encodeURIComponent(S.comp.id) + "&src=" + encodeURIComponent(m.src));
    if (!info || info.error) return;
    TL.media = info;
    if (info.strip) { const img = new Image(); img.onload = () => { TL.img = img; draw(); }; img.src = info.strip.url; }
    draw();
  } catch {}
}

/* ---------- drawing ---------- */
const cv = $("#tl"), ctx = cv.getContext("2d");
function fitView() { S.view = { start: 0, len: progDur() || S.dur || 10 }; draw(); }
// the canvas's width, remembered: X() runs thousands of times a frame and asking the page each time made it re-measure itself
let CW = 0; const tlW = () => CW || (CW = cv.clientWidth);
new ResizeObserver(() => { CW = cv.clientWidth; draw(); }).observe(cv);
const X = E => G + (E - S.view.start) / S.view.len * (tlW() - G);
const T = x => S.view.start + (x - G) / (tlW() - G) * S.view.len;
// text widths, remembered per font
const TWS = new Map();
function textW(t) {
  const f = ctx.font; let m = TWS.get(f); if (!m) TWS.set(f, m = new Map());
  let w = m.get(t); if (w === undefined) { if (m.size > 4000) m.clear(); m.set(t, w = ctx.measureText(t).width); } return w;
}
const TC = {};
function readTheme() {
  const cs = getComputedStyle(document.documentElement);
  for (const k of ["accent", "dim", "faint", "ink", "fix", "change", "remember", "done", "video", "audio", "cap", "cap-ink", "other", "tl-bg", "tl-ruler", "tl-grid", "tl-beyond", "tl-head",
    "tl-band", "tl-tick", "tl-line", "tl-prog", "tl-edge", "tl-label-bg", "tl-label", "playhead", "cut", "snap", "blade", "panel", "sfx", "top", "blur", "blur-ink", "music", "music-ink", "tl-fade", "warn"]) TC[k] = cs.getPropertyValue("--" + k).trim();
}
readTheme();
const css = v => TC[v.slice(2)] || getComputedStyle(document.documentElement).getPropertyValue(v).trim();
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)) : ctx.rect(x, y, w, h); }
// draw() asks for a repaint: however many times it's called, the timeline is painted once, with the next frame (paintTl)
function draw() { TL.dirty = true; tlGeom(); CLOCK.wake(); }
// where each lane sits. Worked out straight away, because the pointer code reads it between frames
function tlGeom() {
  const LT = LANES_TOP(), contentH = TL.lanes.reduce((a, ln) => a + ln.h + 3, 0) + 10;
  TL.maxScroll = Math.max(0, Math.round(contentH - (cv.clientHeight - LT - 4)));
  TL.scrollY = Math.max(0, Math.min(TL.maxScroll, TL.scrollY || 0));
  let y = LT + 4 - TL.scrollY; const geom = [];
  for (const ln of TL.lanes) { geom.push({ ln, y, h: ln.h }); y += ln.h + 3; }
  TL.geom = geom; return LT;
}
/* While the video plays and nobody is touching anything, only the playhead, the ruler and the clock move. The rest is kept as a
   picture and put back underneath them, and painted afresh 8 times a second in case something else changed. */
/* ---------- picking clips up ----------
   Press and hold a clip and it lifts off its track; drag and it stays under the pointer. Footage pieces make room for it as it
   passes: TL.slide holds where each piece is drawn (program time), and each glides to its place in the order you'd get by letting go.
   Nothing is changed until you do. TL.vis is that list while the timeline is painted, so whatever sits on a piece slides with it.
   Clips on the other tracks (TL.held) already move as you drag: they lift, and glide between rows and onto snaps. */
const calm = () => !!(RMQ && RMQ.matches), HOLD_MS = 130;
const glide = (z, now, ms) => calm() ? 1 : 1 - Math.exp(-Math.min(50, now - z.at) / ms);
// the order the pieces would have: the held one takes the slot its start is nearest to. Returns { to, want, starts }
function slidePlan(d) {
  const L = segs().map(segLen), D = L.reduce((a, b) => a + b, 0), want = d.a0 + T(d.x) - d.E0;
  let acc = 0, to = 0, best = Infinity, n = 0;
  for (let j = 0; j <= L.length; j++) {
    if (j === d.i) continue;
    if (Math.abs(acc - want) < best) { best = Math.abs(acc - want); to = n; }
    if (j < L.length) acc += L[j];
    n++;
  }
  const starts = []; acc = 0; n = 0;
  for (let j = 0; j < L.length; j++) { if (j === d.i) continue; if (n === to) { starts[d.i] = acc; acc += L[d.i]; } starts[j] = acc; acc += L[j]; n++; }
  if (starts[d.i] == null) starts[d.i] = acc;
  return { to, want, starts, max: D - L[d.i] };
}
function slideStep(now) {
  const z = TL.slide; if (!z) return;
  if (z.pos.length !== segs().length) { TL.slide = null; return; }
  const d = TL.drag === z.d ? z.d : null, k = glide(z, now, 65), px = S.view.len / Math.max(1, tlW() - G);
  let goal;
  if (d && d.moved) {
    const D = progDur(), w = tlW(), l = G + 34 - d.x, r = d.x - (w - 34);   // held near an end of the view: it scrolls along
    if (S.view.len < D - 1e-6 && (l > 0 || r > 0)) {
      S.view.start = Math.max(0, Math.min(D - S.view.len, S.view.start + (r > 0 ? 1 : -1) * Math.min(1.6, Math.max(l, r) / 34) * S.view.len * .6 * Math.min(50, now - z.at) / 1000)); S.follow = false;
    }
    const p = slidePlan(d), over = p.want < 0 ? p.want : p.want > p.max ? p.want - p.max : 0;
    goal = p.starts;
    z.pos[z.i] = over ? (over < 0 ? 0 : p.max) + Math.sign(over) * 16 * px * (1 - Math.exp(-Math.abs(over) / px / 60)) : p.want;   // past the ends it only gives a little
  } else { goal = segStarts(); z.pos[z.i] += (goal[z.i] - z.pos[z.i]) * k; }
  let far = 0;
  for (let j = 0; j < goal.length; j++) { if (j !== z.i) z.pos[j] += (goal[j] - z.pos[j]) * k; far = Math.max(far, Math.abs(goal[j] - z.pos[j]) / px); }
  z.slot = z.slot == null ? goal[z.i] : z.slot + (goal[z.i] - z.slot) * k;
  z.up += ((d && (d.moved || now - z.t0 > HOLD_MS) ? 1 : 0) - z.up) * glide(z, now, 55);
  z.at = now;
  if (!d && far < .4 && z.up < .015) TL.slide = null;
}
// draw something lifted off the timeline: a little bigger, a little higher, with a shadow under it
function raise(up, x, y, w, h, r, fn) {
  const dpr = devicePixelRatio || 1;
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2 - 4 * up); ctx.scale(1 + up * Math.min(.05, 6 / Math.max(1, w)), 1 + up * Math.min(.08, 3 / h)); ctx.translate(-x - w / 2, -y - h / 2);
  if (up > .01) { ctx.save(); ctx.shadowColor = `rgba(0,0,0,${(.5 * up).toFixed(3)})`; ctx.shadowBlur = 18 * up * dpr; ctx.shadowOffsetY = 7 * up * dpr; ctx.fillStyle = TC["tl-bg"]; rr(x, y, w, h, r); ctx.fill(); ctx.restore(); }
  fn(); ctx.restore();
}
function drawSlide(z, geom, ss) {
  const gs = geom.filter(g => g.ln.type === "prog" || g.ln.type === "wave"); if (!gs.length) return;
  const x = X(z.pos[z.i]) + 1, w = segLen(ss[z.i]) / S.view.len * (tlW() - G) - 2, y = gs[0].y, h = gs[gs.length - 1].y + gs[gs.length - 1].h - y;
  if (w < 1) return;
  raise(z.up, x, y, w, h, 5, () => { for (const g of gs) if (g.ln.type === "prog") drawPiece(g, ss, z.pos, z.i); else drawWavePiece(g, ss, z.pos, z.i); });
}
function drawHeld(now) {
  const z = TL.held; if (!z) return;
  const c = clipBy(z.key), g = z.g, sp = c && g && spansOf(c, eff(c));
  if (!sp || !sp.length) { TL.held = null; return; }
  const d = TL.drag === z.d ? z.d : null, a = sp[0][0], y = g.y + (TL.scrollY || 0), px = S.view.len / Math.max(1, tlW() - G);
  if (z.E == null) { z.E = a; z.y = y; }
  z.E += (a - z.E) * glide(z, now, d ? 22 : 45); z.y += (y - z.y) * glide(z, now, 50);
  z.up += ((d && (d.moved || now - z.t0 > HOLD_MS) ? 1 : 0) - z.up) * glide(z, now, 55); z.at = now;
  const at = { ln: { ...g.ln, clips: [c] }, y: z.y - (TL.scrollY || 0), h: g.h }, x0 = X(a), x1 = Math.max(x0 + 2, X(sp[sp.length - 1][1])), sw = clipSw(c), dim = sw.hide || sw.mute ? 0.38 : 1;
  ctx.save(); ctx.translate((z.E - a) / px, 0);
  raise(z.up, x0, at.y, x1 - x0, at.h, 3, () => { drawClip(c, at, dim); ctx.globalAlpha = 1; if (at.h >= 12) laneLabels(at, true); });
  ctx.restore(); ctx.globalAlpha = 1;
  if (!d && z.up < .015 && Math.abs(z.E - a) / px < .4 && Math.abs(z.y - y) < .4) TL.held = null;
}
const STILL = document.createElement("canvas"), sctx = STILL.getContext("2d"); let stillSig = "", stillAt = 0;
function paintTl() {
  const dpr = devicePixelRatio || 1, w = CW = cv.clientWidth, h = cv.clientHeight, now = performance.now();
  if (!w || !h) { TL.dirty = false; return; }
  slideStep(now);
  const quiet = S.playing && !TL.dirty && !TL.drag && !TL.slide && !TL.held && now - CLOCK.used > 300 && !(TL.cutFlash || []).length;
  const sig = quiet ? [w, h, dpr, S.view.start, S.view.len, TL.scrollY, TL.tool].join("|") : "";
  TL.dirty = false;
  if (quiet && sig === stillSig && now - stillAt < 120) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(STILL, 0, 0); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); paintHead(w, h); if (window.LibDrawer) LibDrawer.paintFrame(); return; }
  TL.vis = TL.slide ? TL.slide.pos : null;
  try { paintStill(dpr, w, h); } finally { if (!TL.slide) TL.vis = null; }
  stillSig = sig;
  if (quiet) { stillAt = now; if (STILL.width !== cv.width || STILL.height !== cv.height) { STILL.width = cv.width; STILL.height = cv.height; } sctx.drawImage(cv, 0, 0); }
  try { paintHead(w, h); } finally { TL.vis = null; }
  if (TL.slide || TL.held) { TL.dirty = true; CLOCK.wake(); }   // still moving: paint the next frame too
}
// ruler steps: a labelled line every stp seconds
const rulerStep = w => [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120].find(s => s / S.view.len * (w - G) >= 70) || 300;
function paintStill(dpr, w, h) {
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = TC["tl-bg"]; ctx.fillRect(0, 0, w, h);
  if (!S.view.len) S.view = { start: 0, len: progDur() || 10 };
  const v0 = S.view.start, v1 = v0 + S.view.len, PD = progDur();
  ctx.font = "10px -apple-system, system-ui, sans-serif"; ctx.textBaseline = "alphabetic";

  // lanes: when they don't all fit, they scroll up and down under the ruler (wheel over them, or drag a clip to the edge)
  const LT = tlGeom(), geom = TL.geom;
  const lanesClip = x0 => { ctx.save(); ctx.beginPath(); ctx.rect(x0, LT, w - x0, h - LT); ctx.clip(); };
  const ll = document.getElementById("libLane"); if (ll && ll._lt !== LT) { ll._lt = LT; ll.style.clipPath = `inset(${LT}px 0 0 0)`; }
  ctx.save(); ctx.beginPath(); ctx.rect(G, 0, w - G, h); ctx.clip();
  // grid
  const stp = rulerStep(w);
  // lane bands
  lanesClip(G); for (const g of geom) { ctx.fillStyle = TC["tl-band"]; ctx.fillRect(G, g.y - 1, w - G, g.h + 2); } ctx.restore();
  ctx.strokeStyle = TC["tl-grid"]; ctx.beginPath();
  for (let t = Math.ceil(v0 / stp) * stp; t <= v1; t += stp) { const x = Math.round(X(t)) + .5; ctx.moveTo(x, RULER); ctx.lineTo(x, h); }
  ctx.stroke();
  // beyond the end
  if (X(PD) < w) { ctx.fillStyle = TC["tl-beyond"]; ctx.fillRect(X(PD), RULER, w - X(PD), h); }
  // I–O range
  if (S.inT != null || S.outT != null) {
    const a = X(S.inT != null ? toE(S.inT) : v0), b = X(S.outT != null ? toE(S.outT) : v1);
    ctx.fillStyle = "rgba(198,244,50,.07)"; ctx.fillRect(a, RULER, b - a, h);
    ctx.fillStyle = css("--accent"); if (S.inT != null) ctx.fillRect(a, RULER, 2, h); if (S.outT != null) ctx.fillRect(b - 2, RULER, 2, h);
  }
  const starts = TL.vis || segStarts(), ss = segs(), z = TL.slide, apart = z && z.d.keep;   // apart: the other tracks keep their places
  lanesClip(G);
  for (const g of geom) {
    if (g.y + g.h < LT || g.y > h) continue;
    const ln = g.ln, sw = laneSw(laneKey(ln)), dimOf = o => o.hide || o.mute ? 0.38 : 1;
    ctx.globalAlpha = PACKED.includes(ln.type) ? 1 : dimOf(sw);
    if (ln.type === "prog") drawProgram(g, ss, starts, v0, v1);
    else if (ln.type === "wave") drawWave(g, ss, starts);
    else if (ln.clips) {
      if (apart) TL.vis = null;
      for (const c of ln.clips) if (TL.held && TL.held.key === c.key) TL.held.g = g; else drawClip(c, g, dimOf(clipSw(c)));
      if (g.h >= 12) laneLabels(g);
      if (apart) TL.vis = z.pos;
    }
    ctx.globalAlpha = 1;
    if ((ln.type === "sfx" || ln.type === "music" || ln.type === "top") && !ln.clips.length && g.ln.row === 0) {   // an empty Sound FX (or Music) track: a drop zone with its hint inside it
      const zx = Math.max(G, X(0)) + 2, zw = Math.min(w, X(PD)) - 2 - zx;
      if (zw > 60) {
        ctx.save(); ctx.strokeStyle = TC["tl-line"]; ctx.setLineDash([4, 3]); rr(zx + .5, g.y + .5, zw - 1, g.h - 1, 4); ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.rect(zx, g.y, zw, g.h); ctx.clip();
        ctx.fillStyle = TC.faint; ctx.font = "11px -apple-system, system-ui, sans-serif";
        const t = fitText(ln.type === "top" ? "Drop here to play it on top" : ln.type === "music" ? "Drop the music here" : "Drag sounds here from the Sounds tab", zw - 20), tx = t ? dodgePlayhead(zx + 10, textW(t), zx + 10, zx + zw - 10) : null;
        if (t && tx != null) ctx.fillText(t, tx, g.y + g.h / 2 + 4);
        ctx.restore();
      }
    }
  }
  ctx.restore();
  noteHits = paintMarkers(S.notes.filter(pinned).map(n => ({
    n, t: n.t, end: n.end, selected: S.sel === n.id,
    label: n.status === "done" ? "✓ Done" : ({ fix: "Fix", change: "Change", remember: "Remember" }[n.kind] || "Note"),
    col: n.status === "done" ? TC.done : TC[n.kind] || TC.fix
  })), RULER);
  if (window.Chg && chgH()) Chg.paint();
  // the clip in your hand, over everything else, then the snap line
  if (z || TL.held) { ctx.save(); ctx.beginPath(); ctx.rect(G, LT - 6, w - G, h); ctx.clip(); if (z) drawSlide(z, geom, ss); drawHeld(performance.now()); ctx.restore(); }
  const d = TL.drag;
  if (d && d.snapE != null) { ctx.strokeStyle = TC.snap; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(X(d.snapE) + .5, RULER); ctx.lineTo(X(d.snapE) + .5, h); ctx.stroke(); ctx.setLineDash([]); }
  // roll: the cut you'd grab
  if (TL.tool === "roll" && TL.hoverCut != null) { const x = X(segStarts()[TL.hoverCut]); ctx.fillStyle = TC.accent; ctx.fillRect(x - 1.5, RULER, 3, h); }
  // where a dragged sound will land
  if (TL.dropE != null) { ctx.fillStyle = (TL.dropMain ? TC.accent : TL.topDrop ? TC.top : TL.musicDrop ? TC.music : TC.sfx) || "#ffa53d"; ctx.fillRect(X(TL.dropE) - 1, RULER, 2, h); }
  // razor preview
  // razor preview: the line shows where the cut will really land, so it eases onto the playhead (or a cut) when snapping is on
  if (TL.tool === "razor" && TL.hoverX != null && TL.hoverX > G) {
    const sn = snapE(T(TL.hoverX)), bx = sn.s != null ? Math.round(X(sn.E)) : TL.hoverX, col = sn.s != null ? TC.snap : TC.blade;
    ctx.strokeStyle = col; ctx.globalAlpha = .9; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(bx + .5, RULER); ctx.lineTo(bx + .5, h); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; ctx.lineWidth = 1;
    if (sn.s != null) { ctx.fillStyle = TC.snap; ctx.beginPath(); ctx.moveTo(bx - 4.5, RULER); ctx.lineTo(bx + 5.5, RULER); ctx.lineTo(bx + .5, RULER + 6); ctx.fill(); }
    bladeScissors(bx + .5, Math.max(RULER + 14, Math.min(h - 14, TL.hoverY || RULER + 30)), col);
  }
  for (const f of TL.cutFlash || []) {   // a cut just made: the line flashes and fades
    const k = 1 - (performance.now() - f.t0) / 380; if (k <= 0) continue;
    ctx.fillStyle = TC.blade; ctx.globalAlpha = k * .55; ctx.fillRect(X(f.E) - 3 * k - .5, RULER, 6 * k + 1, h); ctx.globalAlpha = 1;
  }
  ctx.restore();
  if (window.LibDrawer) LibDrawer.paintLane();
  tlSelSync();

  // track headers
  const swNow = performance.now();
  ctx.fillStyle = TC["tl-ruler"]; ctx.fillRect(0, RULER, G, h - RULER);
  ctx.strokeStyle = TC["tl-line"]; ctx.beginPath(); ctx.moveTo(G - .5, 0); ctx.lineTo(G - .5, h); ctx.stroke();
  const head = (y, hh, col, label, sub2) => {
    ctx.fillStyle = TC["tl-head"]; rr(6, y, G - 12, hh, 5); ctx.fill();
    ctx.fillStyle = col; rr(9, y + 3, 3, hh - 6, 1.5); ctx.fill();
    if (!label) return;
    ctx.fillStyle = TC.ink; ctx.font = "600 11px -apple-system, system-ui, sans-serif";
    const ty = hh >= 30 ? y + 15 : y + hh / 2 + 4; ctx.fillText(label, 18, ty);
    if (sub2 && hh >= 30) { ctx.fillStyle = TC.faint; ctx.font = "10px -apple-system, system-ui, sans-serif"; ctx.fillText(sub2, 18, ty + 13); }
  };
  const noteCount = S.notes.filter(pinned).length;
  head(RULER + 2, NOTES_H, TC.fix, "Notes" + (noteCount ? " · " + noteCount : ""));
  if (chgH()) head(RULER + NOTES_H + 2, CHG_H - 2, TC.accent, Chg.headLabel());
  lanesClip(0);
  for (const g of geom) {
    if (g.y + g.h < LT || g.y > h) continue;
    const t = g.ln.type, col = t === "prog" ? TC.video : t === "wave" ? TC.audio : t === "cap" ? TC.cap : t === "lib" ? "#39ff88" : t === "sfx" ? TC.sfx : TC[t] || TC.dim;
    const sub2 = t === "prog" ? (segs().length > 1 ? segs().length + " pieces" : "1 piece") : "";
    head(g.y, g.h, col, g.ln.label, sub2);
    const sw = laneState(g.ln);
    const lk = laneKey(g.ln), hk = TL.hoverIcon ? laneKey(TL.hoverIcon.g) + TL.hoverIcon.what : "";   // by key: a toggle rebuilds the lanes
    for (const ic of laneIcons(g.ln)) laneIcon(ic.what, ic.x + 7, g.y + g.h / 2, g.h, swState(lk + ic.what, !!sw[ic.what], hk === lk + ic.what, TL.swPress === lk + ic.what, swNow));
  }
  ctx.restore();
  if (TL.maxScroll > 0) {   // where you are in the tracks: a slim bar on the right edge
    const room = h - LT - 8, th = Math.max(24, room * room / (room + TL.maxScroll)), ty = LT + 4 + (room - th) * TL.scrollY / TL.maxScroll;
    ctx.fillStyle = TC.faint; ctx.globalAlpha = TL.scrollHot ? 0.7 : 0.4; rr(w - 6, ty, 4, th, 2); ctx.fill(); ctx.globalAlpha = 1;
  }
}
// everything that moves with the playhead: the ruler (its labels step aside for it), the time and the line itself
function paintHead(w, h) {
  const v0 = S.view.start, v1 = v0 + S.view.len, stp = rulerStep(w);
  // ruler
  ctx.fillStyle = TC["tl-ruler"]; ctx.fillRect(0, 0, w, RULER);
  ctx.strokeStyle = TC["tl-line"]; ctx.beginPath(); ctx.moveTo(0, RULER + .5); ctx.lineTo(w, RULER + .5); ctx.stroke();
  ctx.save(); ctx.beginPath(); ctx.rect(G, 0, w - G, RULER); ctx.clip();
  ctx.fillStyle = TC.dim; ctx.strokeStyle = TC["tl-tick"]; ctx.beginPath(); ctx.font = "10px ui-monospace, SF Mono, Menlo, monospace";
  const sub = stp / 5;
  const phx = X(nowE());
  for (let t = Math.ceil(v0 / sub) * sub; t <= v1; t += sub) {
    const x = Math.round(X(t)) + .5; const major = Math.abs(t / stp - Math.round(t / stp)) < 1e-6; ctx.moveTo(x, major ? 10 : 17); ctx.lineTo(x, RULER);
    if (major) { const lb = stp < 1 ? fmt(t) : fmt(t).replace(/\.00$/, ""), lw = textW(lb); let lx = x + 3;
      if (lx < phx + 8 && lx + lw > phx - 8) lx = phx + 8;   // the playhead's head would cover it: step past it
      ctx.fillText(lb, lx, 11); }
  }
  ctx.stroke(); ctx.restore();
  ctx.strokeStyle = TC["tl-line"]; ctx.beginPath(); ctx.moveTo(G - .5, 0); ctx.lineTo(G - .5, RULER); ctx.stroke();
  // playhead + time readout
  const px = Math.round(X(nowE())) + .5;
  ctx.fillStyle = TC.accent; rr(6, 4, G - 12, RULER - 8, 4); ctx.fill();
  ctx.fillStyle = "#141a00"; ctx.font = "600 10px ui-monospace, SF Mono, Menlo, monospace"; ctx.textAlign = "center"; ctx.fillText(fmt(nowE()), G / 2, RULER - 8); ctx.textAlign = "left";
  if (px >= G) {
    ctx.strokeStyle = TC.playhead; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(px, 6); ctx.lineTo(px, RULER); ctx.moveTo(px, LANES_TOP()); ctx.lineTo(px, h); ctx.stroke();
    ctx.fillStyle = TC.playhead; ctx.beginPath(); ctx.moveTo(px - 6, 2); ctx.lineTo(px + 6, 2); ctx.lineTo(px + 6, 9); ctx.lineTo(px, 14); ctx.lineTo(px - 6, 9); ctx.closePath(); ctx.fill();
  }
}
// eye / speaker switch in a track header: a round button, cx/cy its centre, lh the lane's height, st = swState(...).
// Off: the button takes a calm --warn tint, the eye's lid closes and a slash draws across it, the speaker's waves
// shrink away and an x draws in. All of it runs backwards when the switch goes back on.
function laneIcon(what, cx, cy, lh, st) {
  const p = st.p, h = st.h, dn = st.d, TAU = Math.PI * 2;
  const r = Math.max(5, Math.min(7.5, (lh - 2) / 2)), offC = TC.warn || TC.fix;
  ctx.save(); ctx.translate(cx, cy);
  const sc = 1 + 0.07 * h - 0.12 * dn; ctx.scale(sc, sc);
  // the button: a faint ink wash at rest that deepens on hover, crossfading to a warn wash and hairline ring when off
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU);
  ctx.globalAlpha = (0.045 + 0.085 * h) * (1 - p); ctx.fillStyle = TC.ink; ctx.fill();
  if (p > 0) {
    ctx.globalAlpha = (0.13 + 0.07 * h) * p; ctx.fillStyle = offC; ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, r - 0.5, 0, TAU); ctx.globalAlpha = (0.3 + 0.15 * h) * p; ctx.strokeStyle = offC; ctx.lineWidth = 1; ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // the glyph, drawn on a 15 px grid and scaled to the button
  const k = r / 7.5; ctx.scale(k, k);
  const col = rgbaS(mixRGB(mixRGB(rgbOf(TC.dim), rgbOf(TC.ink), h), rgbOf(offC), p));
  ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.35; ctx.lineCap = "round"; ctx.lineJoin = "round";
  const seg = (x0, y0, x1, y1, t) => { if (t <= 0) return; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t); ctx.stroke(); };
  if (what === "hide") {
    const s = 5.2, lid = easeOut(clamp01(p / 0.65)), sl = clamp01((p - 0.3) / 0.7);
    const up = -1.2 * s + 1.75 * s * lid, lo = 1.2 * s - 0.65 * s * lid;   // the upper lid sweeps down onto the lower one
    const ey = -0.75 * lid;   // and the shut lid rises a little to sit on the button's centre
    const eye = () => { ctx.beginPath(); ctx.moveTo(-s, ey); ctx.quadraticCurveTo(0, ey + up, s, ey); ctx.quadraticCurveTo(0, ey + lo, -s, ey); };
    ctx.save();
    if (sl > 0) {   // keep a clear gap either side of the slash: clip that band out of the eye
      const L = 4.6, x1 = -L + 2 * L * sl, w = 1.75 / Math.SQRT2;
      ctx.beginPath(); ctx.rect(-10, -10, 20, 20);
      ctx.moveTo(-L - w - 1, -L + w - 1); ctx.lineTo(x1 - w + 1, x1 + w + 1); ctx.lineTo(x1 + w + 1, x1 - w + 1); ctx.lineTo(-L + w - 1, -L - w - 1); ctx.closePath();
      ctx.clip("evenodd");
    }
    eye(); ctx.stroke();
    if (lid < 1) { ctx.save(); eye(); ctx.clip(); ctx.beginPath(); ctx.arc(0, 0, 2.05, 0, TAU); ctx.fill(); ctx.restore(); }   // the pupil hides behind the lid
    ctx.restore();
    seg(-4.6, -4.6, 4.6, 4.6, sl);
  } else {
    ctx.translate(-0.7, 0);   // optical centre of speaker + waves / speaker + x
    ctx.beginPath(); ctx.moveTo(-5, -1.9); ctx.lineTo(-2.7, -1.9); ctx.lineTo(0.3, -4.7); ctx.lineTo(0.3, 4.7); ctx.lineTo(-2.7, 1.9); ctx.lineTo(-5, 1.9); ctx.closePath(); ctx.fill();
    const wave = (r0, r1, a, t) => { if (t >= 1) return; ctx.globalAlpha = 1 - t; ctx.beginPath(); ctx.arc(1.4, 0, r0 + (r1 - r0) * t, -a, a); ctx.stroke(); ctx.globalAlpha = 1; };
    wave(5.4, 3.2, 0.8, easeOut(clamp01(p / 0.4)));          // the outer wave goes first
    wave(3.1, 1.6, 0.9, easeOut(clamp01((p - 0.1) / 0.4)));
    const xc = 4.1, xh = 2.05;
    seg(xc - xh, -xh, xc + xh, xh, easeOut(clamp01((p - 0.35) / 0.35)));
    seg(xc + xh, -xh, xc - xh, xh, easeOut(clamp01((p - 0.55) / 0.45)));
  }
  ctx.restore();
}
// the filmstrip and waveform of an added clip, fetched the first time its piece is on screen
const FMED = new Map();
function fileMedia(n) {
  const m = mediaOf(n); if (!m) return null;
  let x = FMED.get(m.file); if (x) return x;
  x = { media: null, img: null, still: !!m.img }; FMED.set(m.file, x);
  const pic = src => { const im = new Image(); im.onload = () => { x.img = im; draw(); }; im.src = src; };
  if (m.img) pic(fileUrl(m.file));
  else api("/api/footage/media?file=" + encodeURIComponent(m.file)).then(d => { if (!d || d.error) return; x.media = d; if (d.strip) pic(d.strip.url); draw(); }).catch(() => {});
  return x;
}
// the last frame a filmstrip really has (its final tile is spare, and black)
const stripEnd = (st, m) => Math.max(0, Math.min(st.n - 1, Math.round((m.duration || 0) * st.fps) - 1));
function drawProgram(g, ss, starts, v0, v1) {
  const z = TL.slide;
  if (z && z.up > .01) {   // the place it will land in
    const x = X(z.slot) + 1.5, w = segLen(ss[z.i]) / S.view.len * (tlW() - G) - 3;
    if (w > 2) { ctx.save(); ctx.globalAlpha *= z.up; ctx.strokeStyle = TC.accent; ctx.setLineDash([4, 3]); rr(x, g.y + .5, w, g.h - 1, 5); ctx.stroke(); ctx.restore(); }
  }
  for (let i = 0; i < ss.length; i++) if (!(z && z.i === i) && starts[i] + segLen(ss[i]) >= v0 && starts[i] <= v1) drawPiece(g, ss, starts, i);
  // cut marks between spans
  ctx.save(); if (z) ctx.globalAlpha *= 1 - z.up;
  ctx.fillStyle = TC.cut;
  for (let i = 1; i < ss.length; i++) { const x = X(starts[i]); if (x > G) { ctx.beginPath(); ctx.moveTo(x - 4, g.y - 3); ctx.lineTo(x + 4, g.y - 3); ctx.lineTo(x, g.y + 2); ctx.fill(); } }
  ctx.restore();
}
function drawPiece(g, ss, starts, i) {
  const main = mainClip();
  {
    const s = ss[i], a = starts[i], b = a + segLen(s);
    const n = srcN(s.in), fm = n ? fileMedia(n) : null, m = n ? fm && fm.media : TL.media, img = n ? fm && fm.img : TL.img, st = m && m.strip, base = n ? srcLo(n) : main ? main.start : 0;
    const x0 = X(a) + (i ? 1 : 0), x1 = X(b) - 1, wv = x1 - x0; if (wv < 1) return;
    ctx.save(); rr(x0, g.y, wv, g.h, 5); ctx.clip();
    ctx.fillStyle = TC["tl-prog"]; ctx.fillRect(x0, g.y, wv, g.h);
    if (img && st && TL.strip) {   // filmstrip: one thumbnail per tile, taken from the source time under it
      const th = g.h, tw = st.w * th / st.h;
      for (let x = Math.max(x0, G) - ((Math.max(x0, G) - x0) % tw); x < x1; x += tw) {
        const srcT = s.in + (T(x + tw / 2) - a) * spOf(s) - base;
        const k = Math.max(0, Math.min(stripEnd(st, m), Math.round(srcT * st.fps)));
        ctx.drawImage(img, k * st.w, 0, st.w, st.h, x, g.y, tw, th);
      }
      ctx.fillStyle = "rgba(10,14,24,.25)"; ctx.fillRect(x0, g.y, wv, g.h);
    }
    if (fm && fm.still && fm.img && TL.strip) {   // a picture: itself, side by side
      const th = g.h, tw = Math.max(12, Math.min(160, fm.img.naturalWidth * th / fm.img.naturalHeight));
      for (let x = Math.max(x0, G) - ((Math.max(x0, G) - x0) % tw); x < x1; x += tw) ctx.drawImage(fm.img, x, g.y, tw, th);
      ctx.fillStyle = "rgba(10,14,24,.25)"; ctx.fillRect(x0, g.y, wv, g.h);
    }
    if (n) { ctx.fillStyle = TC.top; ctx.fillRect(x0, g.y, wv, 2.5); }   // added from the sidebar: a coloured top edge
    const sel = TL.sel && TL.sel.kind === "seg" && TL.sel.i === i;
    ctx.restore();
    ctx.lineWidth = sel ? 2 : 1; ctx.strokeStyle = sel ? TC.accent : TC["tl-edge"]; rr(x0 + .5, g.y + .5, wv - 1, g.h - 1, 5); ctx.stroke(); ctx.lineWidth = 1;
    ctx.save(); rr(x0, g.y, wv, g.h, 5); ctx.clip();   // a piece's labels and badges stay inside the piece
    { const room = x1 - Math.max(x0, G) - 16, lbl = n ? (textW(srcRange(s.in, s.out)) <= room ? srcRange(s.in, s.out) : fitText(clipName(n), Math.max(0, room))) : fmt(s.in) + "–" + fmt(s.out), tw = textW(lbl) + 8;   // its source range, when it fits
      const lx = dodgePlayhead(Math.max(x0, G) + 4, tw, Math.max(x0, G) + 4, x1 - 4);   // never under the playhead line
      if (lbl && lx != null) { ctx.fillStyle = TC["tl-label-bg"]; rr(lx, g.y + 4, tw, 14, 3); ctx.fill(); ctx.fillStyle = TC["tl-label"]; ctx.fillText(lbl, lx + 4, g.y + 14); } }
    const fxs = [s.rev && "Reversed", (s.flipH || s.flipV) && "Mirrored", s.crop && "Cropped", s.mute && "Audio out",
      (s.fadeIn || s.fadeOut) && "Fades", s.vol != null && !s.mute && `Vol ${Math.round(s.vol * 100)}%`, s.op != null && `${Math.round(s.op * 100)}% opacity`, s.tf && "Moved"].filter(Boolean);
    if (fxs.length && wv > 60) {   // what's been done to this piece
      ctx.font = "600 9.5px -apple-system, system-ui, sans-serif"; let bx = x0 + 4;
      for (const f of fxs) { const w2 = textW(f) + 10; if (bx + w2 > x1 - 50) break; ctx.fillStyle = "rgba(10,14,24,.72)"; rr(bx, g.y + g.h - 18, w2, 14, 7); ctx.fill(); ctx.fillStyle = "#fff"; ctx.fillText(f, bx + 5, g.y + g.h - 8); bx += w2 + 4; }
      ctx.font = "10px -apple-system, system-ui, sans-serif";
    }
    if (spOf(s) !== 1 && wv > 34) {   // speed badge
      const lbl = (spOf(s) < 1 ? "◀ " : "▶▶ ") + spOf(s) + "×", tw = textW(lbl) + 10;
      ctx.fillStyle = spOf(s) < 1 ? "#6ec1ff" : "#ffb340"; rr(Math.max(x0 + 4, x1 - tw - 4), g.y + g.h - 18, tw, 14, 7); ctx.fill();
      ctx.fillStyle = "#0b1020"; ctx.font = "600 10px -apple-system, system-ui, sans-serif"; ctx.fillText(lbl, Math.max(x0 + 4, x1 - tw - 4) + 5, g.y + g.h - 8); ctx.font = "10px -apple-system, system-ui, sans-serif";
    }
    ctx.restore();
  }
}
// while pieces slide, each brings its own stretch of the waveform
function drawWavePiece(g, ss, starts, i) {
  const s = ss[i], n = srcN(s.in), fm = n ? fileMedia(n) : null, wv = n ? fm && fm.media && fm.media.wave : TL.media && TL.media.wave, main = mainClip();
  const x0 = X(starts[i]), x1 = X(starts[i] + segLen(s)), mid = g.y + g.h / 2, W = tlW();
  if (x1 < G || x0 > W) return;
  ctx.fillStyle = TC["tl-band"]; if (TL.slide && TL.slide.i === i) { rr(x0 + 1, g.y, x1 - x0 - 2, g.h, 3); ctx.fill(); }
  if (!wv) return;
  ctx.fillStyle = TC.audio;
  for (let x = x0 + 2 + Math.max(0, Math.ceil((G - x0) / 2) * 2); x < Math.min(W, x1 - 2); x += 2) {
    const t = s.in + (x - x0) / (x1 - x0) * (s.out - s.in) - (n ? srcLo(n) : main ? main.start : 0), a = Math.max(1, (wv.peaks[Math.floor(t * wv.rate)] || 0) / 100 * (g.h / 2 - 1));
    ctx.fillRect(x, mid - a, 1.5, a * 2);
  }
}
function drawWave(g, ss, starts) {
  if (TL.slide) { for (let i = 0; i < ss.length; i++) if (i !== TL.slide.i) drawWavePiece(g, ss, starts, i); return; }
  const main = mainClip(), own = TL.media && TL.media.wave, D = progDur();
  const mid = g.y + g.h / 2, w = tlW();
  ctx.fillStyle = TC.audio;
  let i = 0;
  for (let x = G; x < w; x += 2) {
    const E = T(x); if (E < 0 || E > D) continue;
    while (i < ss.length - 1 && E >= starts[i + 1]) i++;
    const s = ss[i], n = srcN(s.in), fm = n ? fileMedia(n) : null, wv = n ? fm && fm.media && fm.media.wave : own; if (!wv) continue;
    const t = s.in + (E - starts[i]) * spOf(s) - (n ? srcLo(n) : main ? main.start : 0), k = Math.floor(t * wv.rate);
    const v = wv.peaks[k] || 0, a = Math.max(1, v / 100 * (g.h / 2 - 1));
    ctx.fillRect(x, mid - a, 1.5, a * 2);
  }
  ctx.fillStyle = TC["tl-bg"]; for (let i = 1; i < ss.length; i++) ctx.fillRect(X(starts[i]) - 1, g.y, 2, g.h);
}
// where to put a label of width w (preferred x, allowed lo..hi) so the playhead line never runs through it; null = no room
function dodgePlayhead(x, w, lo, hi) {
  const px = X(nowE()), gap = 5;
  if (x + w > hi + 0.5) return null;
  if (S.playing || px < x - 2 || px > x + w + 2 || px < G) return x;   // (while playing it stays put: the line only passes over it)
  if (px + gap + w <= hi) return px + gap;          // just after the playhead
  if (px - gap - w >= lo) return px - gap - w;      // or just before it
  return null;
}
// shorten a label with … so it fits a width ("" when not even two letters fit)
function fitText(t, w) {
  if (textW(t) <= w) return t;
  let lo = 1, hi = t.length; while (lo < hi) { const k = (lo + hi + 1) >> 1; if (textW(t.slice(0, k) + "…") <= w) lo = k; else hi = k - 1; }   // the longest start that fits
  return lo > 1 ? t.slice(0, lo) + "…" : "";
}
// clip names on one track: always inside their own block (never floating beside it), shortened with … when the block is
// short, and left out when there's no room at all (hovering shows the full name). Names never overlap each other.
function laneLabels(g, held) {
  const W = tlW(), items = [];
  for (const c of g.ln.clips || []) {
    const e = eff(c); if (e.del || (!held && TL.held && TL.held.key === c.key)) continue;
    for (const [a, b] of spansOf(c, e)) { const x0 = X(a), x1 = Math.max(X(a) + 2, X(b)); if (x1 >= G && x0 <= W) items.push({ c, x0, x1 }); }
  }
  items.sort((u, v) => u.x0 - v.x0 || (u.c.key < v.c.key ? -1 : 1));
  ctx.save();
  let lastEnd = -Infinity;
  const y = g.y + g.h / 2 + 4;
  items.forEach((it, k) => {
    const c = it.c, csw = clipSw(c); ctx.globalAlpha = csw.hide || csw.mute ? 0.38 : 1;
    const text = c.type === "cap" ? c.text : c.id + (c.type === "other" && c.text ? "  " + c.text : "") + (c.sfx && c.sfx.vol != null && c.sfx.vol !== 1 ? "  " + Math.round(c.sfx.vol * 100) + "%" : "");
    if (!text) return;
    ctx.font = (c.sfx ? "600 " : "") + (g.h >= 18 ? "11px" : "10px") + " -apple-system, system-ui, sans-serif";
    const inkIn = c.type === "cap" ? TC["cap-ink"] : c.type === "music" ? TC["music-ink"] : c.type === "blur" ? TC["blur-ink"] : c.type === "top" ? "#fff" : c.sfx ? "#2a1500" : "#fff";
    let q = k + 1; while (q < items.length && items[q].x0 <= it.x0 + 0.5) q++; const nx = items[q], nextX = nx ? nx.x0 : W;
    const sp = eff(c).sp, badge = sp !== 1 && it.x1 - it.x0 > 40 && it.x1 <= nextX ? textW(sp + "×") + 12 : 0;   // leave the speed badge clear
    const x0 = Math.max(G, it.x0), start = Math.max(x0 + 5, lastEnd + 6), end = Math.min(it.x1 - badge, nextX, W) - 5, room = end - start;
    if (room < 14) return;
    const t = fitText(text, room); if (!t) return;
    ctx.save(); ctx.beginPath(); ctx.rect(x0, g.y, Math.max(0, end + 5 - x0), g.h); ctx.clip();
    ctx.fillStyle = inkIn; ctx.fillText(t, start, y); ctx.restore();
    lastEnd = start + textW(t);
  });
  ctx.restore();
}
function drawClip(c, g, alpha) {
  const e = eff(c); const col = c.type === "ext" ? TC.audio : css("--" + c.type) || "#888", A = alpha == null ? 1 : alpha;
  const sel = TL.sel && TL.sel.kind === "clip" && TL.sel.key === c.key;
  for (const [a, b] of spansOf(c, e)) {
    const x0 = X(a), x1 = X(b), wv = Math.max(2, x1 - x0);
    if (x1 < G || x0 > tlW()) continue;
    const E = nowE(), on = c.sfx ? a <= E && E < b : e.start <= S.t && S.t < e.end;
    ctx.globalAlpha = A * (e.del ? .2 : on ? 1 : .72);
    ctx.fillStyle = col; rr(x0, g.y, wv, g.h, 3); ctx.fill();
    if (c.type === "blur" && wv > 6) {   // a blur block: soft frosted stripes, so it reads as "blurred" at a glance
      ctx.save(); rr(x0, g.y, wv, g.h, 3); ctx.clip(); ctx.strokeStyle = "rgba(255,255,255,.28)"; ctx.lineWidth = 3; ctx.beginPath();
      for (let x = Math.max(x0, G) - g.h; x < x1; x += 9) { ctx.moveTo(x, g.y + g.h); ctx.lineTo(x + g.h, g.y); }
      ctx.stroke(); ctx.restore();
    } else if (c.type === "top") {   // a clip on top: its own frames along the block
      const fm = window.FootageBar && FootageBar.strip(c.sfx);
      if (fm && fm.img && wv > 16) {
        const st = fm.media && fm.media.strip, th = g.h, tw = st ? st.w * th / st.h : Math.max(10, Math.min(60, fm.img.naturalWidth * th / fm.img.naturalHeight));
        ctx.save(); rr(x0, g.y, wv, g.h, 3); ctx.clip(); ctx.globalAlpha *= .5;
        for (let x = Math.max(x0, G) - ((Math.max(x0, G) - x0) % tw); x < x1; x += tw) {
          if (!st) { ctx.drawImage(fm.img, x, g.y, tw, th); continue; }
          const k = Math.max(0, Math.min(stripEnd(st, fm.media), Math.round(((c.sfx.off || 0) + (x + tw / 2 - x0) / Math.max(1, x1 - x0) * c.sfx.dur * (c.sfx.sp || 1)) * st.fps)));
          ctx.drawImage(fm.img, k * st.w, 0, st.w, st.h, x, g.y, tw, th);
        }
        ctx.restore();
      }
    } else if (c.sfx) {   // the sound's own waveform
      const en = c.type === "ext" ? srcN(c.sfx.off || 0) : 0, efm = en ? fileMedia(en) : null, wvs = en ? efm && efm.media && efm.media.wave : TL.media && TL.media.wave, mstart = en ? srcLo(en) : (mainClip() || {}).start || 0;
      const pk = c.type === "ext" ? (wvs ? { ext: true } : null) : c.type === "music" ? window.MusicDrawer && MusicDrawer.peaksFor(c.sfx.file) : window.SfxDrawer && SfxDrawer.peaksFor(c.sfx.id);
      if (pk && wv > 6) {
        ctx.save(); rr(x0, g.y, wv, g.h, 3); ctx.clip(); ctx.fillStyle = "rgba(0,0,0,.28)";
        const len = c.sfx.len || c.sfx.dur, mid = g.y + g.h / 2;
        for (let x = Math.max(x0, G); x < x1; x += 2) {
          const tt = (c.sfx.off || 0) + (x - x0) / (x1 - x0) * c.sfx.dur * (c.type === "ext" && c.sfx.sp > 0 ? c.sfx.sp : 1);
          const v = pk.ext ? (wvs.peaks[Math.floor((tt - mstart) * wvs.rate)] || 0) / 100 : pk[Math.min(pk.length - 1, Math.floor(tt / len * pk.length))] || 0, hh = Math.max(1, v * (g.h / 2 - 2));
          ctx.fillRect(x, mid - hh, 1.4, hh * 2);
        }
        ctx.restore();
      }
    }
    if (c.type === "music" && wv > 6) drawFades(c.sfx, x0, x1, g);
    if (e.sp !== 1 && wv > 40) { ctx.save(); rr(x0, g.y, wv, g.h, 3); ctx.clip(); ctx.fillStyle = "rgba(0,0,0,.35)"; const lbl = e.sp + "×", tw = textW(lbl) + 8; rr(x1 - tw - 3, g.y + 2, tw, g.h - 4, 3); ctx.fill(); ctx.fillStyle = "#fff"; ctx.fillText(lbl, x1 - tw + 1, g.y + g.h / 2 + 4); ctx.restore(); }
    ctx.globalAlpha = A;
    if (sel) { ctx.strokeStyle = TC.playhead; ctx.lineWidth = 2; rr(x0 + 1, g.y + 1, wv - 2, g.h - 2, 3); ctx.stroke(); ctx.lineWidth = 1; }

  }
}

// a music clip's fades as ramps: the faded-out corner is shaded, with a line from silence up to full level
function drawFades(it, x0, x1, g) {
  const pps = (x1 - x0) / Math.max(1e-6, it.dur), top = g.y + 1.5, bot = g.y + g.h - 1.5;
  const fi = Math.min(it.fadeIn || 0, it.dur / 2) * pps, fo = Math.min(it.fadeOut || 0, it.dur / 2) * pps;
  if (fi < 1.5 && fo < 1.5) return;
  ctx.save(); rr(x0, g.y, x1 - x0, g.h, 3); ctx.clip();
  ctx.fillStyle = TC["tl-fade"]; ctx.beginPath();
  if (fi >= 1.5) { ctx.moveTo(x0, top); ctx.lineTo(x0 + fi, top); ctx.lineTo(x0, bot); ctx.closePath(); }
  if (fo >= 1.5) { ctx.moveTo(x1, top); ctx.lineTo(x1 - fo, top); ctx.lineTo(x1, bot); ctx.closePath(); }
  ctx.fill();
  ctx.strokeStyle = TC["music-ink"]; ctx.lineWidth = 1.25; ctx.beginPath();
  if (fi >= 1.5) { ctx.moveTo(x0, bot); ctx.lineTo(x0 + fi, top); }
  if (fo >= 1.5) { ctx.moveTo(x1 - fo, top); ctx.lineTo(x1, bot); }
  ctx.stroke(); ctx.restore();
}

// Keep the time ticks exact. Pack neighbouring labels to the right and cycle dense groups on click.
let noteHits = [];
function paintMarkers(marks, y) {
  const hits = [], w = tlW();
  ctx.save();
  ctx.beginPath(); ctx.rect(G, y, w - G, NOTES_H); ctx.clip();
  ctx.fillStyle = TC["tl-band"]; ctx.fillRect(G, y + 1, w - G, NOTES_H - 2);
  ctx.font = "600 10px -apple-system, system-ui, sans-serif";
  for (const m of marks) m.x = X(toE(m.t));
  for (const m of marks.sort((a, b) => a.x - b.x)) {
    if (m.selected && m.end != null) {
      ctx.fillStyle = m.col; ctx.fillRect(m.x, y + 23, X(toE(m.end)) - m.x, 2);
    }
    if (m.x < G - 1 || m.x > w) continue;
    ctx.fillStyle = m.col; ctx.fillRect(m.x, y, 2, 26);
    const width = Math.max(54, Math.ceil(textW(m.label)) + 14);
    const prev = hits[hits.length - 1], left = Math.max(G, Math.min(w - width, m.x), prev ? prev.right + 3 : G);
    if (prev && (left - m.x > 95 || left + width > w)) {
      prev.items.push(m);
      continue;
    }
    hits.push({ left, right: left + width, items: [m] });
  }
  for (const {left, right, items} of hits) {
    const m = items.find(m => m.selected) || items[0], width = right - left;
    if (left > m.x + 1) {
      ctx.fillStyle = m.col; ctx.fillRect(m.x, y + 1, left - m.x + 4, 1);
    }
    ctx.fillStyle = TC.panel; rr(left, y + 3, width, 19, 4); ctx.fill();
    ctx.fillStyle = m.col; ctx.globalAlpha = m.selected ? .32 : .14; ctx.fill(); ctx.globalAlpha = 1;
    ctx.strokeStyle = m.selected ? TC.ink : m.col; ctx.stroke();
    ctx.fillStyle = TC.ink;
    ctx.fillText(items.length > 1 ? items.length + (m.n ? " notes" : " edits") : m.label, left + 7, y + 16, width - 12);
  }
  ctx.restore();
  return hits;
}
function markerHit(hits, x) {
  const group = hits.find(h => x >= h.left - 1 && x <= h.right + 1);
  if (!group) return null;
  const a = group.items;
  return a[(a.findIndex(m => m.selected) + 1) % a.length];
}

/* ---------- pointer ---------- */
function hitAt(x, y) {
  if (y < RULER) return { zone: "ruler" };
  if (y < RULER + NOTES_H + 2) return { zone: "notes" };
  if (chgH() && y < LANES_TOP() + 2) return { zone: "chg" };
  const g = (TL.geom || []).find(g => y >= g.y - 1 && y < g.y + g.h + 2); if (!g || y < LANES_TOP()) return { zone: "empty" };
  const E = T(x);
  if (g.ln.type === "prog" || g.ln.type === "wave") {
    const ss = segs(), st = segStarts(), n = ss.length;
    for (let i = 0; i < n; i++) {
      const xa = X(st[i]), xb = X(st[i] + segLen(ss[i]));
      const inBody = x >= xa && (x < xb || (i === n - 1 && x <= xb));
      if (inBody) return { zone: "seg", i, edge: x - xa < EDGE ? "L" : xb - x < EDGE ? "R" : "body", E, g };
    }
    if (n && x < X(0) && X(0) - x < EDGE) return { zone: "seg", i: 0, edge: "L", E, g };
    if (n) { const xe = X(progDur()); if (x > xe && x - xe < EDGE) return { zone: "seg", i: n - 1, edge: "R", E, g }; }
    return { zone: "empty", g };
  }
  for (const c of g.ln.clips || []) {
    const e = eff(c);
    for (const [a, b] of spansOf(c, e)) {
      const xa = X(a), xb = Math.max(xa + 2, X(b));
      if (x >= xa - 3 && x <= xb + 3) {
        const ez = Math.min(EDGE, (xb - xa) / 4);   // small clips keep a middle you can grab
        const edge = editable(c) && xb - xa > 14 ? (x - xa < ez ? "L" : xb - x < ez ? "R" : "body") : "body";
        return { zone: "clip", c, edge, E, g };
      }
    }
  }
  return { zone: "empty", g };
}
// soft snapping: within a few pixels a cut, trim or drag lands on the playhead, a cut, the ends or a clip edge.
// The playhead pulls a little harder and from a little further, so a cut made "about here" lands exactly where you are.
function snapE(E, ignore) {
  if (!TL.snap) return { E, s: null };
  const px = S.view.len / Math.max(1, tlW() - G), P = nowE(), cands = [0, progDur(), ...segStarts()];
  for (const c of allClips()) if (!ignore || c.key !== ignore) { const e = eff(c); if (!e.del) for (const [a, b] of spansOf(c, e)) cands.push(a, b); }
  let best = null, bd = Infinity, ph = false;
  const dP = Math.abs(P - E); if (dP <= 13 * px) { best = P; bd = dP * 0.55; ph = true; }   // the playhead wins unless something is clearly closer
  for (const c of cands) { const d = Math.abs(c - E); if (d <= 8 * px && d < bd) { best = c; bd = d; ph = false; } }
  return best == null ? { E, s: null } : { E: best, s: best, ph };
}
function cutNear(x) { const st = segStarts(); let best = null, bd = 10; for (let i = 1; i < st.length; i++) { const d = Math.abs(X(st[i]) - x); if (d < bd) { bd = d; best = i; } } return best; }
function iconAt(x, y) {
  if (x >= G || y < LANES_TOP()) return null;
  const g = (TL.geom || []).find(g => y >= g.y - 1 && y < g.y + g.h + 2); if (!g) return null;
  const ic = laneIcons(g.ln).find(ic => x >= ic.x - 2 && x <= ic.x + 16);
  return ic ? { g: g.ln, what: ic.what } : null;
}
cv.addEventListener("pointerdown", e => {
  if (e.button !== 0) return;
  cv.focus({ preventScroll: true });
  cv.setPointerCapture(e.pointerId);
  libUnpick();   // anything on the timeline canvas (a clip, a track switch, the ruler) takes over from a Library pick
  const x = e.offsetX, y = e.offsetY, h = hitAt(x, y);
  if (x < G) { const ic = iconAt(x, y); if (ic) { TL.swPress = laneKey(ic.g) + ic.what; laneToggle(ic.g, ic.what); draw(); } return; }
  if (INK.sel) { INK.sel = null; inkBump(); }
  FE.sel = null;   // clicking the timeline moves the selection there
  if (h.zone === "notes") {
    const hit = markerHit(noteHits, x)?.n;
    if (hit) { pickNote(hit); return; }
  }
  if (h.zone === "chg") { const i = Chg.at(x); if (i != null) { Chg.go(i); return; } }
  if (TL.tool === "razor" && y >= RULER) {
    const E = h.zone === "clip" && (h.c.type === "music" || h.c.type === "top") ? snapE(T(x), h.c.key).E : snapE(T(x)).E;
    TL.cutFlash = [{ E, t0: performance.now() }]; bladeShut(1);   // snip
    if (h.zone === "clip" && h.c.type === "music") { TL.sel = { kind: "clip", key: h.c.key }; musicSplit(h.c.sfx, E); return; }   // the blade on music cuts the music
    if (h.zone === "clip" && h.c.type === "top") { TL.sel = { kind: "clip", key: h.c.key }; topSplit(h.c.sfx, E); return; }
    tlSplitAt(E); return;
  }
  if (TL.tool === "roll" && y >= LANES_TOP()) {
    const k = cutNear(x);
    if (k == null) { toast("Roll: drag a cut between two footage pieces (split first)"); return; }
    if (!canEdit()) return;
    const ss = segs(); TL.sel = { kind: "seg", i: k };
    TL.drag = { kind: "roll", i: k, x0: x, E0: T(x), oa: clone(ss[k - 1]), ob: clone(ss[k]), moved: false, keep: holdPlaces() };
    pause(); draw(); return;
  }
  if (TL.tool === "slip" && h.zone === "seg") {
    if (!canEdit()) return;
    TL.sel = { kind: "seg", i: h.i };
    TL.drag = { kind: "slip", i: h.i, x0: x, E0: T(x), orig: clone(segs()[h.i]), moved: false, keep: holdPlaces() };
    pause(); draw(); return;
  }
  if (TL.tool === "slip" && h.zone === "clip" && h.c.sfx && !h.c.sfx.img && h.c.type !== "blur") {
    TL.sel = { kind: "clip", key: h.c.key };
    TL.drag = { kind: "sfxslip", key: h.c.key, x0: x, E0: T(x), off0: h.c.sfx.off || 0, moved: false };
    pause(); draw(); return;
  }
  if (TL.tool === "slip" && (h.zone === "clip")) { toast("Slip works on footage pieces and sound effects"); }
  if (h.zone === "seg") {
    TL.sel = { kind: "seg", i: h.i };
    const s = segs()[h.i];
    TL.drag = { kind: h.edge === "body" ? "segmove" : "segtrim", edge: h.edge, i: h.i, x0: x, E0: T(x), orig: clone(s), moved: false, wasPlaying: S.playing, keep: holdPlaces() };
    if (h.edge === "body") {   // held: the hand closes round it, and it lifts
      cv.style.cursor = "grabbing"; const now = performance.now(), st = segStarts(); TL.drag.a0 = st[h.i]; TL.drag.x = x;
      TL.slide = { d: TL.drag, i: h.i, pos: st, up: 0, t0: now, at: now };
    }
    pause(); draw(); return;
  }
  if (h.zone === "clip") {
    TL.sel = { kind: "clip", key: h.c.key };
    const ee = eff(h.c);
    TL.drag = editable(h.c) ? { kind: h.edge === "body" ? "clipmove" : "cliptrim", edge: h.edge, key: h.c.key, type: h.c.type, x0: x, y0: y, E0: T(x), orig: { start: ee.start, end: ee.end }, lane0: h.g.ln.row, lane: ee.lane, laneStored: ee.lane, moved: false, wasPlaying: S.playing,
                              sfx0: h.c.sfx ? { P: toE(h.c.sfx.start), dur: h.c.sfx.dur, off: (h.c.sfx.off || 0) / ee.sp, len: (h.c.sfx.len || h.c.sfx.dur) / ee.sp, sp: ee.sp } : null }
                            : { kind: "click", x0: x, E0: T(x) };
    if (TL.drag.kind === "clipmove") { cv.style.cursor = "grabbing"; const now = performance.now(); TL.held = { d: TL.drag, key: h.c.key, g: h.g, up: 0, t0: now, at: now }; }
    pause(); draw(); return;
  }
  TL.sel = null;
  TL.drag = { kind: "scrub", wasPlaying: S.playing }; pause(); S.follow = false; seekE(T(x));
});
// the cursor over the timeline: a pointer over any clip, its edges resize, and the blade / slip / roll tools show their own
// (an open hand over a clip you can move; press and hold and it closes: see pointerdown and the drag below)
function tlCursor(x, y, h, hc) {
  h = h || hitAt(x, y);
  if (hc === undefined) hc = TL.tool === "roll" ? cutNear(x) : null;
  return x < G ? "default" : TL.tool === "razor" && y >= RULER ? "none"   // the blade draws its own scissors on the cut line
    : h.zone === "chg" ? (Chg.at(x) != null ? "pointer" : "col-resize")
    : TL.tool === "roll" && y >= LANES_TOP() ? (hc != null ? "col-resize" : "not-allowed")
    : TL.tool === "slip" && (h.zone === "seg" || (h.zone === "clip" && h.c.sfx)) ? "ew-resize"
    : h.zone === "ruler" ? "col-resize" : h.zone === "notes" ? "pointer"
    : (h.zone === "seg" || h.zone === "clip") ? (h.edge === "L" || h.edge === "R" ? "ew-resize" : TL.drag ? "grabbing" : "default") : "default";
}
cv.addEventListener("pointermove", e => {
  if (TL.topDrop) return;   // a clip is being dragged in from the Footage sidebar
  const x = e.offsetX, y = e.offsetY, d = TL.drag;
  TL.hoverX = x; TL.hoverY = y;
  if (d && TL.maxScroll > 0) {   // dragging near the top or bottom edge brings more tracks into view
    const dn = y - (cv.clientHeight - 22), up = LANES_TOP() + 14 - y;
    const by = dn > 0 ? Math.min(14, dn) : up > 0 && y > LANES_TOP() - 6 ? -Math.min(14, up) : 0;
    if (by) { const was = TL.scrollY; TL.scrollY = Math.max(0, Math.min(TL.maxScroll, TL.scrollY + by)); if (TL.scrollY !== was) draw(); }
  }
  if (!d) {
    const h = hitAt(x, y), hv = $("#hover"), ic = iconAt(x, y);
    const hk = ic ? laneKey(ic.g) + ic.what : "", pk = TL.hoverIcon ? laneKey(TL.hoverIcon.g) + TL.hoverIcon.what : "";
    if (hk !== pk) { TL.hoverIcon = ic; draw(); }
    if (ic) {
      cv.style.cursor = "pointer"; const on = !!laneState(ic.g)[ic.what], what = PACKED.includes(ic.g.type) ? "the clips on this row" : "this track";
      hv.textContent = (ic.what === "mute" ? (on ? "Unmute " : "Mute ") : (on ? "Show " : "Hide ")) + what;
      hv.style.display = "block"; hv.style.left = (x + 12) + "px"; return;
    }
    const hc = TL.tool === "roll" ? cutNear(x) : null; if (hc !== TL.hoverCut) { TL.hoverCut = hc; draw(); }
    cv.style.cursor = tlCursor(x, y, h, hc);
    let label = x >= G ? fmt(T(x)) : "";
    if (h.zone === "clip") { const ee = eff(h.c); label += "  ·  " + h.c.id + (h.c.text ? ": " + h.c.text : "") + (h.c.sfx ? "  (" + h.c.sfx.dur.toFixed(2) + (h.c.type === "music" ? " s of music, from " + fmt(h.c.sfx.off || 0) + " in the track)" : h.c.type === "top" ? " s on top of the footage)" : h.c.type === "blur" ? " s)" : " s sound)") : "  (" + fmt(ee.start) + "–" + fmt(ee.end) + " source)") + (ee.del ? "  removed" : ""); }
    if (h.zone === "seg") { const s = segs()[h.i]; label += "  ·  " + (srcN(s.in) ? "" : "footage ") + srcRange(s.in, s.out) + " (" + segLen(s).toFixed(2) + " s" + (spOf(s) !== 1 ? " at " + spOf(s) + "×" : "") + ")"; }
    if (h.zone === "notes") {
      const n = markerHit(noteHits, x)?.n;
      if (n) label = noteT(n) + " · " + (n.status === "done" ? "Done" : n.kind || "Note") + " · " + n.text;
    }
    if (h.zone === "chg") { const i = Chg.at(x); if (i != null) label = Chg.hoverLabel(i); }
    if (TL.tool === "razor" && TL.snap && x >= G) { const sn = snapE(T(x)); if (sn.s != null) label = fmt(sn.E) + (sn.ph ? "  ·  cuts at the playhead" : "  ·  cuts on the snap line"); }
    hv.textContent = label; hv.style.display = label ? "block" : "none";
    hv.style.left = Math.min(x + 12, cv.clientWidth - hv.offsetWidth - 4) + "px";
    if (TL.tool === "razor") draw();
    return;
  }
  if (d.kind === "slip" || d.kind === "roll" || d.kind === "sfxslip") {
    if (Math.abs(x - d.x0) > 2) d.moved = true; if (!d.moved) return;
    if (!d.began) { tlBegin(); d.began = true; S.ed = S.ed || { clips: {} }; if (!S.ed.segments) S.ed.segments = clone(segs()); }
    const dE = T(x) - d.E0, ss = segs(), min = 4 / FPS;
    if (d.kind === "slip") {   // same length and place, different moment of the footage
      const o = d.orig, k = spOf(o), n = srcN(o.in), others = ss.filter((q, j) => j !== d.i && srcN(q.in) === n);
      const lo = Math.max(srcLo(n), ...others.filter(q => q.out <= o.in + 1e-6).map(q => q.out)) - o.in;
      const hi = Math.min(srcHi(n), ...others.filter(q => q.in >= o.out - 1e-6).map(q => q.in)) - o.out;
      const sh = Math.max(lo, Math.min(hi, -dE * k));
      if (hi - lo < 1e-3) { hoverMsg(x, "Slip: no spare footage either side of this piece (trim it first)"); return; }
      ss[d.i].in = +(o.in + sh).toFixed(4); ss[d.i].out = +(o.out + sh).toFixed(4);
      seekSeg(d.i, ss[d.i].in); hoverMsg(x, `Slip: ${srcRange(ss[d.i].in, ss[d.i].out)}`);
    } else if (d.kind === "roll") {   // move the cut: one piece gets longer, its neighbour shorter
      const a = ss[d.i - 1], b = ss[d.i], oa = d.oa, ob = d.ob, ka = spOf(oa), kb = spOf(ob), others = ss.filter((_, j) => j !== d.i && j !== d.i - 1);
      const na = srcN(oa.in), nb = srcN(ob.in);
      const hiA = Math.min(srcHi(na), ...others.filter(q => srcN(q.in) === na && q.in >= oa.out - 1e-6).map(q => q.in));
      const loB = Math.max(srcLo(nb), ...others.filter(q => srcN(q.in) === nb && q.out <= ob.in + 1e-6).map(q => q.out));
      let dMax = Math.min((hiA - oa.out) / ka, (ob.out - min - ob.in) / kb), dMin = Math.max((oa.in + min - oa.out) / ka, (loB - ob.in) / kb);
      // when b's footage comes after a's, a's end must never pass b's start (pieces at different speeds close that gap)
      if (na === nb && ob.in >= oa.out - 1e-6 && Math.abs(ka - kb) > 1e-9) { const lim = (ob.in - oa.out) / (ka - kb); if (ka > kb) dMax = Math.min(dMax, lim); else dMin = Math.max(dMin, lim); }
      let dd = Math.max(dMin, Math.min(dMax, dE));
      const sn = snapE(d.E0 + dd); if (sn.s != null && sn.E - d.E0 >= dMin && sn.E - d.E0 <= dMax) { dd = sn.E - d.E0; d.snapE = sn.s; } else d.snapE = null;
      a.out = +(oa.out + dd * ka).toFixed(4); b.in = +(ob.in + dd * kb).toFixed(4);
      seekSeg(d.i, b.in); hoverMsg(x, `Roll: cut at ${srcFmt(a.out)} | ${srcFmt(b.in)}`);
    } else {
      const c = clipBy(d.key); if (!c) return;
      const it = c.sfx, len = it.len || it.dur, isp = it.sp > 0 ? it.sp : 1;
      it.off = +Math.max(0, Math.min(len - it.dur * isp, d.off0 - dE * isp)).toFixed(4); hoverMsg(x, `Slip: ${c.type === "top" ? it.name : "sound"} from ${it.off.toFixed(2)} s`);
    }
    draw(); return;
  }
  if (d.kind === "scrub") { cv.style.cursor = "col-resize"; seekE(T(x)); return; }
  if (Math.abs(x - d.x0) > 3 || (d.y0 != null && Math.abs(y - d.y0) > 6)) d.moved = true;
  if (!d.moved) return;
  if (d.kind === "segmove" || d.kind === "clipmove") { cv.style.cursor = "grabbing"; $("#hover").style.display = "none"; }
  if (!d.began && d.kind !== "click" && d.kind !== "segmove") {
    tlBegin(); d.began = true;
    if (d.kind === "segtrim") { S.ed = S.ed || { clips: {} }; if (!S.ed.segments) S.ed.segments = clone(segs()); }
    if (d.kind === "clipmove") { layoutLanes(); draw(); }   // shows an empty row to drop into
  }
  if (d.kind === "click") return;
  const dE = T(x) - d.E0;
  if (d.kind === "segtrim") {
    const ss = segs(), s = ss[d.i], o = d.orig, n = srcN(o.in), others = ss.filter((q, j) => j !== d.i && srcN(q.in) === n), min = 4 / FPS;
    d.snapE = null;
    const segE0 = segStarts()[d.i];
    const sn = v => { const a = snapE(v); if (a.s != null) d.snapE = a.s; return a.E; };
    const k = spOf(o);
    if (d.edge === "L") {
      const lo = Math.max(srcLo(n), ...others.filter(q => q.out <= o.in + 1e-6).map(q => q.out));
      s.in = Math.max(lo, Math.min(o.out - min, o.in + dE * k));
    } else {
      const hi = Math.min(srcHi(n), ...others.filter(q => q.in >= o.out - 1e-6).map(q => q.in));
      const E1 = sn(segE0 + (o.out - o.in) / k + dE);       // the right edge sits in program time: snap it there
      s.out = Math.min(hi, Math.max(o.in + min, o.in + (E1 - segE0) * k));
    }
    seekSeg(d.i, d.edge === "L" ? s.in : Math.max(s.in, s.out - 1 / FPS));
  } else if (d.kind === "segmove") {
    d.x = x;   // slideStep moves the pieces on the next frame
  } else if ((d.kind === "clipmove" || d.kind === "cliptrim") && d.sfx0) {   // sound effects: worked in program time
    const c = clipBy(d.key); if (!c) return;
    const it = c.sfx, o = d.sfx0; d.snapE = null;
    if (d.kind === "clipmove") {
      let P = o.P;
      if (d.xMoved || Math.abs(x - d.x0) > 3) {
        d.xMoved = true; P = o.P + dE;
        const a = snapE(P, c.key), b = snapE(P + o.dur, c.key);
        if (a.s != null) { P = a.E; d.snapE = a.s; } else if (b.s != null) { P = b.E - o.dur; d.snapE = b.s; }
        P = Math.max(0, Math.min(Math.max(0, progDur() - 0.05), P));
      }
      it.start = +toS(P).toFixed(4);
      const rows = (TL.geom || []).filter(g => g.ln.type === c.type);
      const g = rows.find(g => y >= g.y - 2 && y < g.y + g.h + 2) || (rows.length && (y > rows[rows.length - 1].y ? rows[rows.length - 1] : y < rows[0].y ? rows[0] : null));
      if (g && g.ln.row !== (it.row || 0)) { it.row = g.ln.row; layoutLanes(); }
    } else if (d.edge === "L") {
      let P = o.P + dE; const a = snapE(P, c.key); if (a.s != null) { P = a.E; d.snapE = a.s; }
      P = Math.max(0, it.img ? 0 : o.P - o.off, Math.min(o.P + o.dur - 0.05, P));
      it.off = it.img ? 0 : +((o.off + P - o.P) * o.sp).toFixed(4); it.dur = +(o.dur - (P - o.P)).toFixed(4); it.start = +toS(P).toFixed(4);
    } else {
      let P1 = o.P + o.dur + dE; const b = snapE(P1, c.key); if (b.s != null) { P1 = b.E; d.snapE = b.s; }
      it.dur = +Math.max(0.05, Math.min(o.len - o.off, P1 - o.P)).toFixed(4);
    }
  } else if (d.kind === "clipmove" || d.kind === "cliptrim") {
    const c = S.clips.find(q => q.key === d.key); if (!c) return;
    const o = d.orig, len = o.end - o.start;
    let ns = o.start, ne = o.end; d.snapE = null;
    if (d.kind === "clipmove" && !d.xMoved && Math.abs(x - d.x0) <= 3) { ns = o.start; ne = o.end; }   // straight up/down: only the row changes
    else if (d.kind === "clipmove") {
      d.xMoved = true;
      ns = o.start + dE;
      const a = snapE(toE(ns), c.key), b = snapE(toE(ns + len), c.key);
      const own = E => { const t = toS(E); return srcN(t) ? null : t; };   // a piece of the build only moves over its own footage
      if (a.s != null && own(a.E) != null) { ns = own(a.E); d.snapE = a.s; } else if (b.s != null && own(b.E) != null) { ns = own(b.E) - len; d.snapE = b.s; }
      ns = Math.max(0, Math.min(S.dur - len, ns)); ne = ns + len;
    } else if (d.edge === "L") {
      ns = o.start + dE; const a = snapE(toE(ns), c.key); if (a.s != null && !srcN(toS(a.E))) { ns = toS(a.E); d.snapE = a.s; }
      ns = Math.max(0, Math.min(o.end - 0.05, ns));
    } else {
      ne = o.end + dE; const b = snapE(toE(ne), c.key); if (b.s != null && !srcN(toS(b.E))) { ne = toS(b.E); d.snapE = b.s; }
      ne = Math.min(S.dur, Math.max(o.start + 0.05, ne));
    }
    // dragging up or down moves it to another row of the same kind (top row = in front)
    if (d.kind === "clipmove") {
      const rows = (TL.geom || []).filter(g => g.ln.type === c.type);
      const g = rows.find(g => y >= g.y - 2 && y < g.y + g.h + 2) || (rows.length && (y < rows[0].y ? rows[0] : y > rows[rows.length - 1].y ? rows[rows.length - 1] : null));
      if (g && g.ln.row !== (d.lane != null ? d.lane : d.lane0)) { d.lane = g.ln.row; d.relayout = true; }
    }
    S.ed = S.ed || { segments: null, clips: {} }; S.ed.clips = S.ed.clips || {};
    const lane = d.lane != null && d.lane !== d.lane0 ? d.lane : d.laneStored;
    const sp0 = eff(c).sp;
    S.ed.clips[c.key] = { start: +ns.toFixed(4), dur: +(ne - ns).toFixed(4), del: false };
    if (lane != null) S.ed.clips[c.key].lane = lane;
    if (sp0 !== 1) S.ed.clips[c.key].sp = sp0;
    if (Math.abs(ns - c.start) < 1e-4 && Math.abs(ne - c.end) < 1e-4 && lane == null && sp0 === 1) delete S.ed.clips[c.key];
    if (d.relayout) { d.relayout = false; layoutLanes(); draw(); }
    clearTimeout(TL.liveT); TL.liveT = setTimeout(applyClipEdits, 60);
  }
  draw();
});
cv.addEventListener("pointerleave", () => { $("#hover").style.display = "none"; TL.hoverX = null; TL.swPress = null; TL.hoverCut = null; if (TL.hoverIcon) TL.hoverIcon = null; draw(); });
function seekSeg(i, t) { seek(t); TL.playSeg = i; }   // show this moment of that very piece
function hoverMsg(x, m) { const hv = $("#hover"); hv.textContent = m; hv.style.display = "block"; hv.style.left = Math.min(x + 12, cv.clientWidth - hv.offsetWidth - 4) + "px"; }
function endDrag(e) {
  const d = TL.drag; if (!d) return; TL.drag = null;
  if (e && e.offsetX != null) cv.style.cursor = tlCursor(e.offsetX, e.offsetY);   // the closed hand ends with the drag
  if (TL.needSync) setTimeout(tlSync, 0);
  if (d.kind === "scrub") return;   // dragging the playhead leaves the video paused where you let go
  if (!d.moved || d.kind === "click") { if (d.E0 != null) seekE(d.E0); draw(); return; }   // a click: select + move the playhead there
  if (d.kind === "segmove") {
    if (e && e.type === "pointerup" && e.offsetX != null) d.x = e.offsetX;
    const n = clone(segs()), k = e && e.type === "pointercancel" ? d.i : slidePlan(d).to, move = a => a.splice(k, 0, ...a.splice(d.i, 1));
    if (k === d.i) { draw(); return; }   // (it glides back)
    tlBegin(); move(n);
    if (TL.slide) { move(TL.slide.pos); TL.slide.i = k; }   // carry on from where everything is on screen
    if (TL.playSeg != null) { const o = n.map((_, j) => j); move(o); TL.playSeg = o.indexOf(TL.playSeg); }
    S.ed = Object.assign(S.ed || { clips: {} }, { segments: n }); restorePlaces(d.keep);
    TL.sel = { kind: "seg", i: k }; tlCommit(); toast("Moved"); return;
  }
  if (d.kind === "slip" || d.kind === "roll" || d.kind === "sfxslip") { $("#hover").style.display = "none"; if (!d.began) { draw(); return; } }
  if (d.keep && (d.kind === "segtrim" || d.kind === "roll" || d.kind === "slip")) restorePlaces(d.keep);
  d.snapE = null; tlCommit();
}
// Esc while a footage piece is in your hand: it goes back where it was
function tlPutBack() { if (!TL.drag || TL.drag.kind !== "segmove") return false; TL.drag = null; cv.style.cursor = "default"; if (TL.needSync) setTimeout(tlSync, 0); draw(); return true; }
cv.addEventListener("pointerup", endDrag);
addEventListener("pointerup", () => { if (TL.blade.to) bladeShut(0); });   // let go: the blades spring open
cv.addEventListener("pointercancel", endDrag);
cv.addEventListener("pointerup", swRelease);
cv.addEventListener("pointercancel", swRelease);
cv.addEventListener("wheel", e => {
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) zoomBy(Math.exp(e.deltaY * 0.01), e.offsetX);
  else if (TL.maxScroll > 0 && !e.shiftKey && e.offsetY >= LANES_TOP() && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {   // more tracks than fit: up and down scrolls them
    TL.scrollY = Math.max(0, Math.min(TL.maxScroll, TL.scrollY + e.deltaY));
    TL.scrollHot = true; clearTimeout(TL.scrollHotT); TL.scrollHotT = setTimeout(() => { TL.scrollHot = false; draw(); }, 700);
    draw();
  }
  else {
    const D = progDur() || 10, dd = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) / (tlW() - G) * S.view.len;
    S.view.start = Math.max(0, Math.min(D - S.view.len, S.view.start + dd)); S.follow = false; draw();
  }
}, { passive: false });
cv.addEventListener("dblclick", e => { if (e.offsetX < G || hitAt(e.offsetX, e.offsetY).zone === "ruler") fitView(); });
new ResizeObserver(draw).observe(cv);

/* ---------- toolbar + resizing the timeline ---------- */
$("#tlbar").addEventListener("mousedown", e => { if (e.target.closest("button")) e.preventDefault(); });
document.querySelectorAll("#tlbar [data-ttool]").forEach(b => b.onclick = () => tlSetTool(b.dataset.ttool));
$("#tlSplit").onclick = () => tlSplitAt(nowE());
$("#tlDel").onclick = tlDelete;
$("#tlUndo").onclick = () => undoAny(true); $("#tlRedo").onclick = () => redoAny();
$("#tlReset").onclick = tlReset;
$("#tlExport").onclick = async () => {
  const b = $("#tlExport");
  const osp = outSpeed();
  if (!S.comp || S.comp.kind !== "video" || !(edActive() || osp) || b.disabled) return;
  const comp = S.comp.id; b.disabled = true;
  try {
    clearTimeout(TL.saveT); TL.gen = (TL.gen || 0) + 1;   // save the latest cut first, after any save already on its way
    try { await TL.inflight; } catch {}
    if (edActive()) await api("/api/notes", { op: "edits", comp, label: S.comp.label, kind: "video", summary: edSummary(),
      edits: { segments: seqEdited() ? clone(segs()) : null, clips: {}, format: fmtOf() ? clone(fmtOf()) : null, sfx: clone(sfxItems()), lanes: clone((S.ed && S.ed.lanes) || {}), media: clone((S.ed && S.ed.media) || {}), frame: clone((S.ed && S.ed.frame) || {}) } });
    TL.pending = false;
    clearTimeout(outSpT); await api("/api/notes", { op: "outspeed", comp, speed: osp || 1 });   // the speed as picked, not a save still waiting
    let st = await api("/api/export", { comp });
    if (st.error) { toast(st.error); return; }
    while (st.state === "running") {
      b.innerHTML = '<svg><use href="#i-export"/></svg>Exporting ' + Math.round((st.progress || 0) * 100) + "%";
      await new Promise(r => setTimeout(r, 600));
      st = await api("/api/export?comp=" + encodeURIComponent(comp));
    }
    if (st.state === "done") { toast("Exported" + (osp ? ` at ${spText(osp)}` : "") + ": " + st.out.split("/").pop()); S.info = await api("/api/info"); fillComps(); DD.comp.set(S.comp.id); }
    else toast("Export failed" + (st.error ? ": " + st.error : ""));
  } catch { toast("Lost touch with the server during export"); }
  finally { b.disabled = false; b.innerHTML = '<svg><use href="#i-export"/></svg>Export cut'; }
};
$("#tlTrimS").onclick = () => tlTrimTo("start"); $("#tlTrimE").onclick = () => tlTrimTo("end");
/* timeline settings menu */
const TLSET = [
  { k: "snap", label: "Snapping", hint: "S", sub: "Edges snap to the playhead, cuts and clips" },
  { k: "magnet", label: "Magnetic timeline", hint: "", sub: "Overlays, captions and sounds stay stuck to the footage when you cut or move it" },
  { k: "loop", label: "Loop playback", hint: "⌘L", sub: "Loops the I–O range, or the whole video" },
  { k: "follow", label: "Follow the playhead", hint: "", sub: "The timeline scrolls while it plays" },
  { k: "strip", label: "Filmstrip thumbnails", hint: "", sub: "Frames from the footage on its track" },
  { k: "wave", label: "Audio waveform", hint: "", sub: "Show the footage's sound as its own track" },
  { k: "ink", label: "Drawings on the video", hint: "", sub: "Notes' arrows, boxes and scribbles show as you play. Off: only the note you pick shows its drawing" },
];
const tlSetGet = k => k === "loop" ? S.loop : TL[k];
function tlSetToggle(k) {
  if (k === "loop") { $("#loop").click(); }
  else { TL[k] = !TL[k]; store.set("hfr:" + k, TL[k] ? "1" : "0"); if (k === "follow") S.follow = TL.follow; if (k === "wave") layoutLanes(); if (k === "ink") { inkSig = ""; drawInk(); } }
  if (k === "snap") toast(TL.snap ? "Snapping on" : "Snapping off");
  if (k === "magnet") toast(TL.magnet ? "Magnetic: clips stick to the footage" : "Magnetic off: clips keep their place in time");
  tlSetPaint(); draw();
}
function tlSetPaint() {
  $("#tlSnap").classList.toggle("on", TL.snap);
  $("#tlSetPop").innerHTML = TLSET.map(o => `<button type="button" class="tls-o" role="menuitemcheckbox" aria-checked="${!!tlSetGet(o.k)}" data-k="${o.k}"><span class="tls-sw"></span><span class="tls-t"><b>${o.label}</b><small>${o.sub}</small></span>${o.hint ? `<kbd>${CnKeys.text(o.hint)}</kbd>` : ""}</button>`).join("");
}
$("#tlSetBtn").onclick = e => {
  e.stopPropagation(); const r = $("#tlSet"); r.classList.toggle("open");
  if (!r.classList.contains("open")) return;
  tlSetPaint();
  const b = $("#tlSetBtn").getBoundingClientRect(), pop = $("#tlSetPop");
  pop.style.left = Math.max(8, Math.min(innerWidth - 328, b.left)) + "px"; pop.style.bottom = (innerHeight - b.top + 8) + "px";
};
$("#tlSetPop").addEventListener("click", e => { const b = e.target.closest(".tls-o"); if (b) tlSetToggle(b.dataset.k); });
document.addEventListener("pointerdown", e => { if (!e.target.closest("#tlSet")) $("#tlSet").classList.remove("open"); });
$("#tlSnap").onclick = () => tlSetToggle("snap");
$("#loop").addEventListener("click", () => setTimeout(tlSetPaint, 0));
tlSetPaint();
/* speed of the selected piece, volume of the selected sound */
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4];
const DDSP = Dropdown($("#ddClipSpeed"), { prefix: "Speed", onChange: v => tlSetSpeed(v) });
DDSP.setItems(SPEEDS.map(v => ({ value: v, label: v + "×", short: v + "×", hint: { 0.25: "super slow-mo", 0.5: "slow-mo", 1: "normal", 2: "fast", 4: "very fast" }[v] || "" })), 1);
const DDVOL = Dropdown($("#ddVol"), { prefix: "Volume", onChange: v => tlSetVol(v) });
DDVOL.setItems([0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].map(v => ({ value: v, label: Math.round(v * 100) + "%", short: Math.round(v * 100) + "%", hint: v === 1 ? "as recorded" : v > 1 ? "louder in the build" : "" })), 1);
let selSig = "";
function tlSelSync() {
  const sel = TL.sel, c = sel && sel.kind === "clip" ? clipBy(sel.key) : null;
  const sp = sel && sel.kind === "seg" ? spOf(segs()[sel.i] || {}) : c && c.type === "video" && editable(c) ? eff(c).sp : null;
  const vol = c && c.sfx ? (c.sfx.vol == null ? 1 : c.sfx.vol) : null;
  const sig = sp + "|" + vol; if (sig === selSig) return; selSig = sig;
  $("#ddClipSpeed").classList.toggle("off", sp == null); $("#ddClipSpeed").title = sp == null ? "Select a footage piece or a b-roll clip to change its speed" : "Slow motion or speed up the selected clip";
  DDSP.set(sp == null ? 1 : sp);
  $("#ddVol").style.display = vol == null ? "none" : ""; if (vol != null) DDVOL.set(vol);
}
$("#tlZin").onclick = () => zoomBy(1 / 1.6); $("#tlZout").onclick = () => zoomBy(1.6); $("#tlFit").onclick = fitView;
// the timeline keeps the height you gave it, but never squeezes the video: on a short window (or at a high browser zoom)
// it gives way so the stage keeps at least ~40% of the room (the stored height comes back when there's space again)
function tlRoom() {
  if (matchMedia("(max-width: 900px)").matches) return Math.max(150, Math.round(innerHeight * 0.45));
  const fixed = ($("header") ? $("header").offsetHeight : 52) + $("#transport").offsetHeight + $("#tlbar").offsetHeight + $("#tlgrip").offsetHeight + 2;
  const free = innerHeight - fixed;
  return Math.max(150, Math.min(Math.round(innerHeight * 0.7), free - Math.max(170, Math.round(free * 0.42))));
}
function applyTlH() { const h = Math.max(150, Math.min(TL.h, tlRoom())); if ($("#tlwrap").style.height !== h + "px") { $("#tlwrap").style.height = h + "px"; draw(); } }
function setTlH(px, keep) { TL.h = Math.max(160, Math.min(Math.round(innerHeight * 0.7), px)); if (!keep) store.set("hfr:tlh", String(TL.h)); applyTlH(); draw(); }
setTlH(TL.h, true);
addEventListener("resize", applyTlH);
new ResizeObserver(() => { const b = $("#tlbar"); b.classList.toggle("compact", b.clientWidth < 980); requestAnimationFrame(applyTlH); }).observe($("#tlbar"));
$("#tlgrip").addEventListener("pointerdown", e => {
  const y0 = e.clientY, h0 = Math.min(TL.h, $("#tlwrap").offsetHeight || TL.h); e.target.setPointerCapture(e.pointerId);
  const mv = ev => setTlH(h0 - (ev.clientY - y0));
  const up = () => { e.target.removeEventListener("pointermove", mv); e.target.removeEventListener("pointerup", up); };
  e.target.addEventListener("pointermove", mv); e.target.addEventListener("pointerup", up);
});
document.querySelectorAll("#tlbar [data-ttool]").forEach(b => b.onclick = () => { tlSetTool(b.dataset.ttool); if (b.dataset.ttool !== "select") setTool("select"); });
tlSetTool("select");
