/* ---------- AI edits: what the assistant changed in this version ----------
   When an assistant (Claude, Codex…) makes a new version, it logs each change it made under "changes" in review-notes.json:

     "changes": { "<version id>": [ { "t": 3.2, "end": 4.1, "kind": "cut", "what": "Took out the restart “and my… and my”",
                                     "note": "<id of the note it answers, optional>", "by": "Claude" } ] }

   The version id is the same `comp` the notes use (its path in the opened folder); its label (V3) works too.
   t / end are seconds on that version's own clock. kind is one of KINDS below (anything else shows as "Other").
   The server numbers each batch as a "round" (see stamp_rounds in review.py). The timeline row marks only the latest
   round, so after notes and another pass you see just what changed this time; the edits bar lists every round.
   Cutnote marks each one on its own timeline row, in a label and colour per kind, and the edits bar at the top of the
   player lists them: scroll it, click one (or press , and .) and the video and timeline jump straight to that change. */
(() => {
  const KINDS = {
    cut:    { label: "Cut",    hint: "footage cut, trimmed or taken out",          shape: "diamond" },
    add:    { label: "Added",  hint: "a new overlay, b-roll, graphic or clip",     shape: "circle" },
    text:   { label: "Text",   hint: "captions, titles or words on screen",        shape: "square" },
    audio:  { label: "Sound",  hint: "music, sound effects, levels or fades",      shape: "triangle" },
    timing: { label: "Timing", hint: "speed, pacing, or something moved in time",  shape: "bar" },
    look:   { label: "Look",   hint: "position, size, colour, crop or zoom",       shape: "ring" },
    other:  { label: "Other",  hint: "anything else",                              shape: "dot" },
  };
  const ALIAS = { remove: "cut", removed: "cut", trim: "cut", delete: "cut", added: "add", insert: "add", broll: "add", overlay: "add",
    caption: "text", captions: "text", title: "text", sound: "audio", music: "audio", sfx: "audio", speed: "timing", retime: "timing",
    move: "timing", pace: "timing", visual: "look", colour: "look", color: "look", position: "look", size: "look", crop: "look", zoom: "look" };
  const kindOf = k => { k = String(k || "").toLowerCase(); return KINDS[k] ? k : ALIAS[k] || "other"; };
  const C = { cur: -1, off: new Set(JSON.parse(store.get("hfr:chgOff") || "[]")), sig: "", seen: {} };

  /* ----- data ----- */
  function all() {   // this version's logged changes, sorted by time
    const ch = S.changes, c = S.comp; if (!ch || !c) return [];
    let arr = null;
    if (Array.isArray(ch)) arr = ch.filter(x => x && (x.comp === c.id || x.comp === c.label));
    else arr = ch[c.id] || (c.label && ch[c.label]) || null;
    if (!Array.isArray(arr)) return [];
    const A = arr.filter(x => x && isFinite(+x.t)).map((x, i) => ({ ...x, t: +x.t, end: x.end != null && +x.end > +x.t ? +x.end : null, k: kindOf(x.kind), i0: i, r: +x.round > 0 ? +x.round : 0 }));
    const top = A.reduce((m, x) => Math.max(m, x.r), 0);
    A.forEach(x => { x.old = x.r < top; });   // an earlier round: listed in the bar, not marked on the timeline
    return A.sort((a, b) => b.r - a.r || a.t - b.t || a.i0 - b.i0).map((c, i) => ({ ...c, num: i + 1 }));
  }
  const list = () => all().filter(x => !C.off.has(x.k));
  const has = () => all().length > 0;
  const colour = k => css("--chg-" + k) || TC.dim;

  /* ----- timeline row (called from draw() in timeline.js) ----- */
  let hits = [];
  function paint() {
    const L = list(), y = RULER + NOTES_H;
    const marks = L.map((c, i) => ({ c, i, t: c.t, end: c.end, col: colour(c.k),
      label: KINDS[c.k].label + " #" + c.num, selected: C.cur === i })).filter(m => !m.c.old);
    hits = paintMarkers(marks, y);
  }
  function at(x) {
    return markerHit(hits, x)?.i;
  }
  const span = c => fmt(c.t) + (c.end != null ? "–" + fmt(c.end) : "");
  const hoverLabel = i => { const c = list()[i]; return c ? KINDS[c.k].label + " · " + span(c) + "  ·  " + (c.what || "") : ""; };
  const headLabel = () => "Latest edits · " + list().filter(c => !c.old).length;

  /* ----- jump to one ----- */
  function go(i, opts = {}) {
    const L = list(); if (!L.length) return;
    i = Math.max(0, Math.min(L.length - 1, i)); C.cur = i; const c = L[i];
    if (!opts.keepPlaying) pause();
    if (!opts.noSeek) {
      seek(c.t);
      const a = toE(c.t), b = c.end != null ? toE(c.end) : a, v = S.view;   // bring it into view, with room round it
      if (b - a > v.len * 0.8) S.view = { start: Math.max(0, a - (b - a) * 0.15), len: (b - a) * 1.3 };
      else if (a < v.start + v.len * 0.06 || b > v.start + v.len * 0.94) S.view = { start: Math.max(0, (a + b) / 2 - v.len / 2), len: v.len };
      if (c.note && S.notes.some(n => n.id === c.note)) { S.sel = c.note; renderNotes(); }
    }
    draw(); render(true);
  }
  function step(d) {
    const L = list();
    if (!L.length) { toast("No visible edits on this version"); return; }
    go(C.cur < 0 ? (d > 0 ? 0 : L.length - 1) : (C.cur + d + L.length) % L.length);
  }

  /* ----- the edits bar at the top of the player ----- */
  const bar = document.createElement("div"); bar.id = "chgBar"; bar.setAttribute("role", "region"); bar.setAttribute("aria-label", "AI edits in this version"); bar.hidden = true;
  const pill = document.createElement("button"); pill.id = "chgPill"; pill.type = "button"; pill.hidden = true;
  bar.innerHTML = `<div class="cb-top">
      <span class="cb-ttl"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5l1.6 4.2 4.4 1.3-4.4 1.3L8 12.5 6.4 8.3 2 7l4.4-1.3z" fill="currentColor"/></svg><b id="cbBy">AI edits</b><span class="cb-n mono" id="cbN"></span></span>
      <div class="cb-kinds" id="cbKinds" role="group" aria-label="Show these kinds of edit"></div>
      <div class="cb-nav"><button type="button" class="cb-ib" id="cbPrev" data-tip="Previous edit (,)" aria-label="Previous edit"><svg viewBox="0 0 16 16"><path d="M10 3.5L5.5 8l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <button type="button" class="cb-ib" id="cbNext" data-tip="Next edit (.)" aria-label="Next edit"><svg viewBox="0 0 16 16"><path d="M6 3.5L10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <button type="button" class="cb-ib" id="cbHide" data-tip="Hide edits (E)" aria-label="Hide edits"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 3l18 18M10 5q7-1 12 7l-3 4M6 6l-4 6q7 10 15 6"/><path d="M9 9a4 4 0 0 0 6 6"/></svg>Hide</button></div>
    </div>
    <div class="cb-strip" id="cbStrip" role="group" aria-label="Edits, newest round first"></div>`;
  const stage = $("#stage"); stage.appendChild(bar); stage.appendChild(pill);
  const svgShape = k => {
    const s = KINDS[k].shape, p = {
      diamond: '<path d="M6 1.2L10.8 6 6 10.8 1.2 6z" fill="currentColor"/>', circle: '<circle cx="6" cy="6" r="4.4" fill="currentColor"/>',
      square: '<rect x="1.8" y="1.8" width="8.4" height="8.4" rx="1" fill="currentColor"/>', triangle: '<path d="M6 1.4l4.8 8.6H1.2z" fill="currentColor"/>',
      bar: '<rect x="1" y="4" width="10" height="4" rx="1.6" fill="currentColor"/>', ring: '<circle cx="6" cy="6" r="3.7" fill="none" stroke="currentColor" stroke-width="2"/>',
      dot: '<circle cx="6" cy="6" r="3" fill="currentColor"/>' }[s];
    return `<svg class="cb-sh" viewBox="0 0 12 12" style="color:var(--chg-${k})" aria-hidden="true">${p}</svg>`;
  };
  const collapsed = () => store.get("hfr:chgHide") === "1";
  function setCollapsed(v) {
    const from = v ? bar : pill, to = v ? pill : bar;
    const rect = from.getBoundingClientRect(), focus = from.contains(document.activeElement);
    for (const el of [bar, pill]) el.getAnimations({ subtree: true }).forEach(a => a.cancel());
    store.set("hfr:chgHide", v ? "1" : "0");
    render(true);
    if (focus) (v ? pill : $("#cbHide")).focus({ preventScroll: true });
    if (!rect.width || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const target = to.getBoundingClientRect();
    // Hold the list at its final width while the surrounding panel opens.
    if (!v) for (const child of bar.children) {
      const width = child.offsetWidth + "px";
      child.animate([{ width, flexShrink: 0 }, { width, flexShrink: 0 }], 310);
    }
    const box = (r, radius) => ({ width: r.width + "px", height: r.height + "px", borderRadius: radius + "px", minWidth: "0" });
    const opts = { duration: 310, easing: "cubic-bezier(.22,.8,.25,1)" };
    to.animate([box(rect, v ? 14 : 16), box(target, v ? 16 : 14)], opts);
    for (const child of to.children) child.animate([{ opacity: 0 }, { opacity: 0, offset: .45 }, { opacity: 1 }], opts);
  }
  function layout() {   // keep the toast banners below the edits bar
    const shown = !bar.hidden ? bar.offsetHeight + 8 : !pill.hidden ? pill.offsetHeight + 8 : 0;
    stage.style.setProperty("--chg-h", shown + "px");
  }
  function render(scroll) {
    const A = all(), L = list(), show = A.length > 0;
    if (C.cur >= L.length) C.cur = L.length - 1;
    bar.hidden = !show || collapsed(); pill.hidden = !show || !collapsed();
    if (!show) { layout(); return; }
    const by = [...new Set(A.map(c => c.by).filter(Boolean))];
    const who = by.length === 1 ? by[0] : "AI";
    pill.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5l1.6 4.2 4.4 1.3-4.4 1.3L8 12.5 6.4 8.3 2 7l4.4-1.3z" fill="currentColor"/></svg><span>${A.length} edit${A.length === 1 ? "" : "s"} by ${esc(who)}</span>`;
    pill.setAttribute("aria-label", `Show the ${A.length} edits ${who} made (E)`);
    $("#cbBy").textContent = who === "AI" ? "AI edits" : who + "'s edits";
    $("#cbN").textContent = L.length ? (C.cur >= 0 ? (C.cur + 1) + " of " + L.length : L.length + (L.length === A.length ? "" : " of " + A.length)) : "0 shown";
    // kind toggles: only the kinds this version has, each with its count; click to hide or show that kind
    const counts = {}; A.forEach(c => counts[c.k] = (counts[c.k] || 0) + 1);
    $("#cbKinds").innerHTML = Object.keys(KINDS).filter(k => counts[k]).map(k =>
      `<button type="button" class="cb-k${C.off.has(k) ? "" : " on"}" data-k="${k}" aria-pressed="${!C.off.has(k)}" data-tip="${esc(KINDS[k].label)}: ${esc(KINDS[k].hint)}. Click to ${C.off.has(k) ? "show" : "hide"} them" data-tip-always>${svgShape(k)}<span>${esc(KINDS[k].label)}</span><span class="cb-c mono">${counts[k]}</span></button>`).join("");
    const strip = $("#cbStrip"), top = strip.scrollTop;
    const focused = document.activeElement.closest(".cb-chip")?.dataset.i;
    strip.innerHTML = L.length ? L.map((c, i) => {
      const active = i === C.cur, n = c.note && S.notes.find(x => x.id === c.note);
      const extra = active ? [c.why, n && n.text && "Your note · “" + n.text + "”"].filter(Boolean) : [];
      return `<button type="button" class="cb-chip${active ? " on" : ""}" aria-current="${active}" data-i="${i}">
        <span class="cb-rd${c.old ? "" : " now"}">${c.old ? "Round " + (c.r || 1) : "Latest"}</span>
        <span class="cb-kind">${svgShape(c.k)}${KINDS[c.k].label} #${c.num}</span><span class="cb-t mono">${span(c)}</span>
        <span class="cb-w">${esc(c.what || KINDS[c.k].hint)}${extra.map(t => `<span class="cb-why">${esc(t)}</span>`).join("")}</span></button>`;
    }).join("") : `<span class="cb-empty">Choose an edit type above to show its changes.</span>`;
    $("#cbPrev").disabled = $("#cbNext").disabled = !L.length;
    strip.scrollTop = top;
    if (focused != null) strip.children[+focused]?.focus({ preventScroll: true });
    if (scroll && !bar.hidden) strip.children[C.cur]?.scrollIntoView({ block: "nearest" });
    layout();
  }
  bar.addEventListener("click", e => {
    const ch = e.target.closest(".cb-chip"); if (ch) { go(+ch.dataset.i); return; }
    const k = e.target.closest(".cb-k");
    if (k) { const key = k.dataset.k; C.off.has(key) ? C.off.delete(key) : C.off.add(key); store.set("hfr:chgOff", JSON.stringify([...C.off])); C.cur = -1; render(); draw(); return; }
    if (e.target.closest("#cbPrev")) step(-1); else if (e.target.closest("#cbNext")) step(1); else if (e.target.closest("#cbHide")) setCollapsed(true);
  });
  pill.onclick = () => setCollapsed(false);
  new ResizeObserver(layout).observe(bar);

  // while it plays, the bar goes quiet and follows along: the edit under the playhead lights up
  let lastE = null;
  setInterval(() => {
    if (CLOCK.away()) return;
    if (bar.hidden) { bar.classList.remove("quiet"); return; }
    bar.classList.toggle("quiet", !!S.playing && !bar.matches(":hover, :focus-within"));
    if (!S.playing) return;
    const E = nowE(); if (E === lastE) return; lastE = E;
    const L = list(); let i = -1;
    L.forEach((c, j) => { if (c.old) return; const a = toE(c.t), b = c.end != null ? toE(c.end) : a + 0.6; if (E >= a - 0.05 && E <= b) i = j; });
    if (i >= 0 && i !== C.cur && !bar.matches(":hover, :focus-within")) { C.cur = i; render(true); draw(); }
  }, 180);

  /* ----- called when notes (and so changes) reload, or the version changes ----- */
  function sync() {
    const A = all(), key = S.comp ? S.comp.id : "", sig = key + "|" + A.map(c => c.r + ":" + c.t + c.k + (c.what || "")).join("|");
    if (sig === C.sig) return; C.sig = sig;
    C.cur = -1; $("#cbStrip").scrollTop = 0;
    // new edits arrived on the version you're watching: say so once and open the bar
    if (A.length && C.seen[key] != null && A.length > C.seen[key]) { setCollapsed(false); toast(`${A.length - C.seen[key]} new edit${A.length - C.seen[key] === 1 ? "" : "s"} logged on this version. Use the bar at the top to step through them.`, { kind: "ok", id: "chgNew" }); }
    C.seen[key] = A.length;
    render(); if (typeof tlLayout === "function") tlLayout(); draw();
  }
  window.Chg = { has, list, paint, at, go, step, sync, hoverLabel, headLabel, KINDS, toggleBar: () => { if (has()) setCollapsed(!collapsed()); else toast("No AI edits logged on this version"); } };
  sync();
})();
