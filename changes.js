/* ---------- AI edits: what the assistant changed in this version ----------
   When an assistant (Claude, Codex…) makes a new version, it logs each change it made under "changes" in review-notes.json:

     "changes": { "<version id>": [ { "t": 3.2, "end": 4.1, "kind": "cut", "what": "Took out the restart “and my… and my”",
                                     "note": "<id of the note it answers, optional>", "by": "Claude" } ] }

   The version id is the same `comp` the notes use (its path in the opened folder); its label (V3) works too.
   t / end are seconds on that version's own clock. kind is one of KINDS below (anything else shows as "Other").
   The server numbers each batch as a "round" (see stamp_rounds in review.py). The timeline row marks only the latest
   round, so after notes and another pass you see just what changed this time; the edits bar lists every round.
   Cutnote marks each one on its own timeline row, in a colour and shape per kind, and the edits bar at the top of the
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
    return A.sort((a, b) => a.r - b.r || a.t - b.t || a.i0 - b.i0);
  }
  const list = () => all().filter(x => !C.off.has(x.k));
  const rounds = () => new Set(all().map(x => x.r)).size;
  const has = () => all().length > 0;
  const colour = k => css("--chg-" + k) || TC.dim;

  /* ----- timeline row (called from draw() in timeline.js) ----- */
  function shape(c, k, x, y, r) {
    c.beginPath();
    switch (KINDS[k].shape) {
      case "diamond": c.moveTo(x, y - r - 1); c.lineTo(x + r + 1, y); c.lineTo(x, y + r + 1); c.lineTo(x - r - 1, y); c.closePath(); c.fill(); break;
      case "circle": c.arc(x, y, r, 0, 7); c.fill(); break;
      case "square": c.rect(x - r + .5, y - r + .5, 2 * r - 1, 2 * r - 1); c.fill(); break;
      case "triangle": c.moveTo(x, y - r - 1); c.lineTo(x + r + 1, y + r); c.lineTo(x - r - 1, y + r); c.closePath(); c.fill(); break;
      case "bar": c.roundRect ? c.roundRect(x - r - 2, y - r / 2 - .5, 2 * r + 4, r + 1, 2) : c.rect(x - r - 2, y - r / 2, 2 * r + 4, r); c.fill(); break;
      case "ring": c.lineWidth = 2.2; c.arc(x, y, r - .6, 0, 7); c.stroke(); c.lineWidth = 1; break;
      default: c.arc(x, y, r - 1.5, 0, 7); c.fill();
    }
  }
  function paint(h) {
    const L = list(), y0 = RULER + NOTES_H, cy = y0 + CHG_H / 2, act = L[C.cur];
    ctx.fillStyle = TC["tl-band"]; ctx.fillRect(G, y0 + 1, cv.clientWidth - G, CHG_H - 2);
    if (act) {   // the picked edit: a soft band down every track, so you see exactly which clips it touched
      const col = colour(act.k), a = X(toE(act.t)), b = act.end != null ? X(toE(act.end)) : a;
      ctx.fillStyle = col + "1f"; ctx.fillRect(a, y0, Math.max(2, b - a), h - y0);
      ctx.fillStyle = col; ctx.fillRect(a - .5, y0, 1.5, h - y0); if (b - a > 2) ctx.fillRect(b - 1, y0, 1.5, h - y0);
    }
    L.forEach((c, i) => {
      if (c.old) return;
      const col = colour(c.k), x = X(toE(c.t));
      if (c.end != null) { const xe = X(toE(c.end)); if (xe - x > 3) { ctx.fillStyle = col + "55"; rr(x, cy - 2, xe - x, 4, 2); ctx.fill(); } }
      ctx.fillStyle = col; ctx.strokeStyle = col; shape(ctx, c.k, x, cy, 4.5);
      if (i === C.cur) { ctx.strokeStyle = TC.playhead; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, cy, 8, 0, 7); ctx.stroke(); ctx.lineWidth = 1; }
    });
  }
  function at(x) {   // which marker is under this x (the nearest within 7 px)
    let best = null, bd = 8; list().forEach((c, i) => { if (c.old) return; const d = Math.abs(X(toE(c.t)) - x); if (d < bd) { bd = d; best = i; } }); return best;
  }
  const span = c => fmt(c.t) + (c.end != null ? "–" + fmt(c.end) : "");
  const hoverLabel = i => { const c = list()[i]; return c ? KINDS[c.k].label + " · " + span(c) + "  ·  " + (c.what || "") : ""; };
  const headLabel = () => "AI edits · " + all().filter(c => !c.old).length;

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
    const all_ = list(), L = all_.filter(c => !c.old); if (!L.length) { toast("No AI edits logged on this version"); return; }
    const base = all_.indexOf(L[0]), cur = C.cur - base;   // the latest round sits at the end of the list
    const E = toE(S.t);   // from where the playhead is, not from the last one picked
    let i = d > 0 ? L.findIndex(c => toE(c.t) > E + 0.02) : L.map(c => toE(c.t) < E - 0.02).lastIndexOf(true);
    if (i < 0) i = cur >= 0 && cur < L.length && Math.abs(toE(L[cur].t) - E) < 0.03 ? cur + d : (d > 0 ? L.length - 1 : 0);
    if (i < 0 || i >= L.length) { toast(d > 0 ? "That was the last edit" : "That was the first edit", { id: "chgEnd", ms: 1800 }); return; }
    go(base + i);
  }

  /* ----- the edits bar at the top of the player ----- */
  const bar = document.createElement("div"); bar.id = "chgBar"; bar.setAttribute("role", "region"); bar.setAttribute("aria-label", "AI edits in this version"); bar.hidden = true;
  const pill = document.createElement("button"); pill.id = "chgPill"; pill.type = "button"; pill.hidden = true;
  bar.innerHTML = `<div class="cb-top">
      <span class="cb-ttl"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5l1.6 4.2 4.4 1.3-4.4 1.3L8 12.5 6.4 8.3 2 7l4.4-1.3z" fill="currentColor"/></svg><b id="cbBy">AI edits</b><span class="cb-n mono" id="cbN"></span></span>
      <div class="cb-kinds" id="cbKinds" role="group" aria-label="Show these kinds of edit"></div>
      <div class="cb-nav"><button type="button" class="cb-ib" id="cbPrev" data-tip="Previous edit (,)" aria-label="Previous edit"><svg viewBox="0 0 16 16"><path d="M10 3.5L5.5 8l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <button type="button" class="cb-ib" id="cbNext" data-tip="Next edit (.)" aria-label="Next edit"><svg viewBox="0 0 16 16"><path d="M6 3.5L10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <button type="button" class="cb-ib" id="cbHide" data-tip="Tuck the edits bar away (E)" aria-label="Tuck the edits bar away"><svg viewBox="0 0 16 16"><path d="M3.5 10L8 5.5l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div>
    </div>
    <div class="cb-strip" id="cbStrip" role="listbox" aria-label="Edits, in order"></div>
    <div class="cb-det" id="cbDet" aria-live="polite"></div>`;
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
  function setCollapsed(v) { store.set("hfr:chgHide", v ? "1" : "0"); render(); }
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
    const many = rounds() > 1;
    $("#cbStrip").innerHTML = L.length ? L.map((c, i) =>
      (many && (i === 0 || L[i - 1].r !== c.r) ? `<span class="cb-rd${c.old ? "" : " now"}" data-tip="${c.old ? "An earlier round of edits. Only the latest round is marked on the timeline" : "The latest round: these are marked on the timeline"}" data-tip-always>${c.old ? "Round " + (c.r || 1) : "Latest"}</span>` : "") +
      `<button type="button" class="cb-chip${i === C.cur ? " on" : ""}${c.old ? " old" : ""}" role="option" aria-selected="${i === C.cur}" data-i="${i}">${svgShape(c.k)}<span class="cb-t mono">${fmt(c.t)}</span><span class="cb-w">${esc(c.what || KINDS[c.k].label)}</span></button>`).join("")
      : `<span class="cb-empty">Every kind is switched off. Turn one on above.</span>`;
    const c = L[C.cur], det = $("#cbDet");
    if (c) {
      const n = c.note && S.notes.find(x => x.id === c.note);
      det.innerHTML = `<span class="cb-dk" style="--k:var(--chg-${c.k})">${svgShape(c.k)}${esc(KINDS[c.k].label)}</span><span class="mono cb-dt">${span(c)}</span><span class="cb-dw">${esc(c.what || "")}${c.why ? `<span class="cb-why"> ${esc(c.why)}</span>` : ""}${n ? `<span class="cb-why"> For your note: “${esc((n.text || "").slice(0, 120))}${(n.text || "").length > 120 ? "…" : ""}”</span>` : ""}</span>`;
      det.hidden = false;
    } else det.hidden = true;
    $("#cbPrev").disabled = !L.length; $("#cbNext").disabled = !L.length;
    if (!scroll && C.cur < 0 && many) { const st = $("#cbStrip"), first = st.querySelector(".cb-rd.now"); if (first) st.scrollLeft = first.offsetLeft - 8; }   // open on the latest round
    if (scroll && c) { const el = $("#cbStrip").querySelector(`[data-i="${C.cur}"]`); el && el.scrollIntoView({ block: "nearest", inline: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }
    layout();
  }
  bar.addEventListener("click", e => {
    const ch = e.target.closest(".cb-chip"); if (ch) { go(+ch.dataset.i); return; }
    const k = e.target.closest(".cb-k");
    if (k) { const key = k.dataset.k; C.off.has(key) ? C.off.delete(key) : C.off.add(key); store.set("hfr:chgOff", JSON.stringify([...C.off])); C.cur = -1; render(); draw(); return; }
    if (e.target.closest("#cbPrev")) step(-1); else if (e.target.closest("#cbNext")) step(1); else if (e.target.closest("#cbHide")) setCollapsed(true);
  });
  pill.onclick = () => setCollapsed(false);
  // a mouse wheel scrolls the strip sideways
  $("#cbStrip").addEventListener("wheel", e => { const s = e.currentTarget; if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && s.scrollWidth > s.clientWidth) { e.preventDefault(); s.scrollLeft += e.deltaY; } }, { passive: false });
  const strip = $("#cbStrip");
  function fades() { const m = strip.scrollWidth - strip.clientWidth; strip.style.setProperty("--fl", strip.scrollLeft > 2 ? "26px" : "0px"); strip.style.setProperty("--fr", strip.scrollLeft < m - 2 ? "26px" : "0px"); }
  strip.addEventListener("scroll", fades, { passive: true });
  new ResizeObserver(() => { layout(); fades(); }).observe(bar);
  new MutationObserver(fades).observe(strip, { childList: true });

  // while it plays, the bar goes quiet and follows along: the edit under the playhead lights up
  let lastE = null;
  setInterval(() => {
    if (bar.hidden) { bar.classList.remove("quiet"); return; }
    bar.classList.toggle("quiet", !!S.playing && !bar.matches(":hover, :focus-within"));
    if (!S.playing) return;
    const E = toE(S.t); if (E === lastE) return; lastE = E;
    const L = list(); let i = -1;
    L.forEach((c, j) => { if (c.old) return; const a = toE(c.t), b = c.end != null ? toE(c.end) : a + 0.6; if (E >= a - 0.05 && E <= b) i = j; });
    if (i >= 0 && i !== C.cur) { C.cur = i; render(true); draw(); }
  }, 180);

  /* ----- called when notes (and so changes) reload, or the version changes ----- */
  function sync() {
    const A = all(), key = S.comp ? S.comp.id : "", sig = key + "|" + A.map(c => c.r + ":" + c.t + c.k + (c.what || "")).join("|");
    if (sig === C.sig) return; const prevKey = C.sig.split("|")[0]; C.sig = sig;
    if (prevKey !== key) C.cur = -1;
    // new edits arrived on the version you're watching: say so once and open the bar
    if (A.length && C.seen[key] != null && A.length > C.seen[key]) { setCollapsed(false); toast(`${A.length - C.seen[key]} new edit${A.length - C.seen[key] === 1 ? "" : "s"} logged on this version. Use the bar at the top to step through them.`, { kind: "ok", id: "chgNew" }); }
    C.seen[key] = A.length;
    render(); if (typeof tlLayout === "function") tlLayout(); draw();
  }
  window.Chg = { has, list, paint, at, go, step, sync, hoverLabel, headLabel, KINDS, toggleBar: () => { if (has()) setCollapsed(!collapsed()); else toast("No AI edits logged on this version"); } };
  sync();
})();
