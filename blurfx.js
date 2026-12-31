"use strict";
/* ---------- Blur: hide private things (a face, a name, an email) under a blur ----------
   The Blur tool in the left toolbar: drag over something on the frame and it is blurred from the playhead for a few
   seconds (or over the I–O range when one is marked). Each blur is a timeline edit, a block on the Blur track:
   S.ed.sfx item {kind: "blur", start (source time), dur, row, x, y, w, h (fractions of the frame), shape, amt}.
   It shares the sound items' list so it moves, trims, copies and undoes like them, but it never plays a sound.
   It shows live over the player, Export cut blurs it into a plain video, and review-notes.md tells the assistant to
   blur it in the build. Right-click the Box or Blur tool (or a blur on the frame) to switch between square and round.
   The same menu styles the other tools: the Select pointer's look, Arrow or plain line, solid or dashed scribble. */
(() => {
  const BLUR_SIGMA = 24;   // canvas px at 1080 wide for strength 1 (the export uses the same)
  const items = () => sfxItems().filter(it => it.kind === "blur");
  const keyOf = it => "sfx:" + it.u;
  const selItem = () => { const s = TL.sel; if (!s || s.kind !== "clip" || !s.key.startsWith("sfx:")) return null; return items().find(it => keyOf(it) === s.key) || null; };
  const visible = (it, E) => { const P = toE(it.start); return E >= P - 1e-3 && E < P + it.dur - 1e-3 && !swOf(keyOf(it)).hide; };

  const st = document.createElement("style");
  st.textContent = `
  #blurLayer { position: absolute; z-index: 2; pointer-events: none; overflow: hidden; }
  #blurLayer .bz { position: absolute; border-radius: 4px; transition: opacity .18s; }
  #blurLayer .bz.round { border-radius: 50%; }
  #blurLayer .bz.draft { transition: none; }
  #blurLayer .bz.sel { outline: 1.5px dashed var(--accent); outline-offset: 1px; }
  #blurLayer .bz.round.sel { outline: 0; box-shadow: 0 0 0 1.5px var(--accent); }
  #blurLayer .bz.off { opacity: .55; backdrop-filter: none !important; -webkit-backdrop-filter: none !important; background: repeating-linear-gradient(135deg, rgba(139,156,255,.16) 0 6px, transparent 6px 12px); }
  #blurLayer .bz i { position: absolute; width: 9px; height: 9px; background: #fff; border-radius: 2px; box-shadow: 0 0 0 1px rgba(0,0,0,.35); }
  #blurLayer .bz i:nth-of-type(1) { left: -5px; top: -5px; } #blurLayer .bz i:nth-of-type(2) { right: -5px; top: -5px; }
  #blurLayer .bz i:nth-of-type(3) { right: -5px; bottom: -5px; } #blurLayer .bz i:nth-of-type(4) { left: -5px; bottom: -5px; }
  #blurLayer .bz b { position: absolute; left: 0; top: -24px; padding: 3px 8px; border-radius: 999px; background: var(--accent); color: var(--accent-ink); font: 700 10.5px/1.2 -apple-system, system-ui, sans-serif; white-space: nowrap; }
  #blurLayer .bz.in b { top: 6px; left: 6px; }
  #shapeMenu { position: fixed; z-index: 450; padding: 6px; border-radius: 14px; background: var(--panel); border: 1px solid var(--line-2); color: var(--ink);
    box-shadow: 0 14px 36px -10px rgba(0,0,0,.4), 0 2px 8px rgba(0,0,0,.12); opacity: 0; transform: translateX(-6px) scale(.96); transform-origin: left center;
    transition: opacity .16s ease, transform .22s cubic-bezier(.2,.9,.25,1.15); pointer-events: none; }
  #shapeMenu[style*="top left"]:not(.on) { transform: translateY(-6px) scale(.96); }
  #shapeMenu.on { opacity: 1; transform: none; pointer-events: auto; }
  #shapeMenu .h { padding: 5px 8px 7px; font: 700 10.5px/1 -apple-system, system-ui, sans-serif; letter-spacing: .06em; text-transform: uppercase; color: var(--faint); white-space: nowrap; }
  #shapeMenu .opts { position: relative; display: flex; gap: 4px; }
  #shapeMenu .opts button { position: relative; z-index: 1; display: flex; flex-direction: column; align-items: center; gap: 5px; width: 74px; padding: 9px 6px 8px; border: 0; border-radius: 10px;
    background: transparent; color: var(--dim); font: 600 12px -apple-system, system-ui, sans-serif; cursor: pointer; transition: color .15s; }
  #shapeMenu .opts button:hover:not(.on) { color: var(--ink); }
  #shapeMenu .opts button.on { color: var(--accent-ink); }
  #shapeMenu .opts > .cn-pill { background: var(--accent); border-radius: 10px; }
  #shapeMenu svg { width: 22px; height: 22px; }
  @media (prefers-reduced-motion: reduce) { #shapeMenu { transition: opacity .12s; transform: none; } }`;
  document.head.appendChild(st);

  /* ----- the tool icons follow the chosen style ----- */
  const RND = (d, x) => `<path d="${d}" stroke-linecap="round" stroke-linejoin="round"${x || ""}/>`;
  const ICON = {
    box: { square: '<rect x="4" y="5" width="16" height="14" rx="2"/>', circle: '<ellipse cx="12" cy="12" rx="8.5" ry="7.5"/>' },
    arrow: { arrow: RND("M5 19L19 5M10 5h9v9"), line: RND("M5 19L19 5") },
    pen: { solid: RND("M3 17c3-1 4-6 7-6s2 5 5 5 4-6 6-8"), dashed: RND("M3 17c3-1 4-6 7-6s2 5 5 5 4-6 6-8", ' stroke-dasharray="3.2 3.4"') },
    select: { arrow: RND("M6 3.5l12.5 7.2-5.6 1.7-2.7 5.3z"), cross: RND("M12 3v6M12 15v6M3 12h6M15 12h6"), dot: '<circle cx="12" cy="12" r="8" opacity=".35"/><circle cx="12" cy="12" r="4" fill="currentColor" stroke="none"/>' },
    blur: {
      square: '<rect x="4" y="5" width="16" height="14" rx="2" stroke-dasharray="3 2.4"/><g fill="currentColor" stroke="none"><circle cx="9" cy="10" r="1.3"/><circle cx="15" cy="10" r="1.3" opacity=".6"/><circle cx="12" cy="14" r="1.3" opacity=".8"/></g>',
      circle: '<ellipse cx="12" cy="12" rx="8.5" ry="7.5" stroke-dasharray="3 2.4"/><g fill="currentColor" stroke="none"><circle cx="9" cy="10.5" r="1.3"/><circle cx="15" cy="10.5" r="1.3" opacity=".6"/><circle cx="12" cy="14.5" r="1.3" opacity=".8"/></g>',
    },
  };
  // what each style is called: the menu's heading, its options, and the tool's name once picked
  const NAMES = {
    box: { h: "Box shape", square: "Square", circle: "Circle", tool: { square: "Box", circle: "Circle" } },
    blur: { h: "Blur shape", square: "Square", circle: "Circle", tool: { square: "Blur", circle: "Round blur" } },
    arrow: { h: "Arrow or line", arrow: "Arrow", line: "Line", tool: { arrow: "Arrow", line: "Line" } },
    pen: { h: "Scribble line", solid: "Solid", dashed: "Dashed", tool: { solid: "Scribble", dashed: "Dashed scribble" } },
    select: { h: "Pointer", arrow: "Arrow", cross: "Crosshair", dot: "Dot", tool: { arrow: "Select", cross: "Select (crosshair)", dot: "Select (dot)" } },
  };
  const SAID = {
    box: { square: "Boxes: drag one round something", circle: "Circles: drag one round something" },
    blur: { square: "Blur: drag over what to hide", circle: "Round blur: drag over what to hide" },
    arrow: { arrow: "Arrows: drag from where it starts to what it points at", line: "Lines: drag a straight line, no arrowhead" },
    pen: { solid: "Scribble: draw freehand", dashed: "Dashed scribble: draw freehand in dashes" },
    select: { arrow: "Pointer: arrow", cross: "Pointer: crosshair", dot: "Pointer: dot" },
  };
  function paintIcons() {
    for (const b of document.querySelectorAll("#tools [data-shape-of]")) {
      const k = b.dataset.shapeOf, v = ToolShape.get(k), svg = b.querySelector("svg");
      if (svg && svg.dataset.v !== v) {
        for (const [a, x] of [["viewBox", "0 0 24 24"], ["fill", "none"], ["stroke", "currentColor"], ["stroke-width", "2"]]) svg.setAttribute(a, x);
        svg.innerHTML = ICON[k][v]; svg.dataset.v = v;
      }
      b.setAttribute("aria-label", NAMES[k].tool[v]);
    }
  }
  paintIcons();

  /* ----- the style menu: right-click a tool (Select, Arrow, Scribble, Box, Blur) or a blur on the frame ----- */
  const menu = document.createElement("div"); menu.id = "shapeMenu"; menu.setAttribute("role", "menu"); document.body.appendChild(menu);
  let menuFor = null;   // { tool: "select" | "arrow" | "pen" | "box" | "blur" } or { item }
  function openMenu(x, y, target, below) {
    menuFor = target;
    const k = target.item ? "blur" : target.tool, cur = target.item ? (target.item.shape === "circle" ? "circle" : "square") : ToolShape.get(k);
    const ic = v => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${ICON[k][v]}</svg>`;
    menu.innerHTML = `<div class="h">${target.item ? "This blur" : NAMES[k].h}</div><div class="opts">${(TOOL_OPTS[k] || []).map(v =>
      `<button type="button" role="menuitemradio" data-v="${v}" class="${cur === v ? "on" : ""}" aria-checked="${cur === v}">${ic(v)}${NAMES[k][v]}</button>`).join("")}</div>`;
    menu.style.left = "0px"; menu.style.top = "0px"; menu.classList.remove("on");
    const r = menu.getBoundingClientRect(), vw = innerWidth, vh = innerHeight;
    menu.style.transformOrigin = below ? "top left" : "left center";
    menu.style.left = Math.max(8, Math.min(vw - r.width - 8, x)) + "px"; menu.style.top = Math.max(8, Math.min(vh - r.height - 8, below ? y : y - r.height / 2)) + "px";
    CNSlider.attach(menu.querySelector(".opts"), "button[data-v]");
    requestAnimationFrame(() => menu.classList.add("on"));
  }
  function closeMenu() { if (!menu.classList.contains("on")) return; menu.classList.remove("on"); menuFor = null; }
  menu.addEventListener("click", e => {
    const b = e.target.closest("button[data-v]"); if (!b || !menuFor) return;
    const v = b.dataset.v, t = menuFor;
    menu.querySelectorAll("button[data-v]").forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-checked", x === b); });
    if (t.item) BZ.setShape(t.item, v);
    else {
      ToolShape.set(t.tool, v); paintIcons();
      if (!restyleMark(t.tool, v)) { setTool(t.tool); tlSetTool("select"); toast(SAID[t.tool][v]); }
    }
    setTimeout(closeMenu, 160);   // let the pill land first
  });
  // a selected arrow or scribble takes the style picked for its tool straight away (one undo step), like a colour does
  function restyleMark(tool, v) {
    if (tool !== "arrow" && tool !== "pen") return false;
    const sh = selShape(); if (!sh || sh.type !== tool) return false;
    const was = JSON.parse(JSON.stringify(sh));
    if (tool === "arrow") { if (v === "line") sh.head = false; else delete sh.head; }
    else { if (v === "dashed") sh.dash = true; else delete sh.dash; }
    if (JSON.stringify(sh) === JSON.stringify(was)) return true;
    inkHistory(INK.sel.owner, INK.sel.i, was); inkCommit(INK.sel.owner); inkBump();
    toast(tool === "arrow" ? (v === "line" ? "Made it a line" : "Made it an arrow") : (v === "dashed" ? "Made it dashed" : "Made it solid"));
    return true;
  }
  document.addEventListener("pointerdown", e => { if (!menu.contains(e.target)) closeMenu(); }, true);
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeMenu(); }, true);
  addEventListener("blur", closeMenu);
  $("#tools").addEventListener("contextmenu", e => {
    const b = e.target.closest("[data-shape-of]"); if (!b) return;
    e.preventDefault(); const r = b.getBoundingClientRect(), row = getComputedStyle($("#tools")).flexDirection.startsWith("row");   // short windows lay the tools out in a row
    if (row) openMenu(r.left - 6, r.bottom + 10, { tool: b.dataset.shapeOf }, true); else openMenu(r.right + 10, r.top + r.height / 2, { tool: b.dataset.shapeOf });
  });

  /* ----- the live blur over the player ----- */
  const layer = document.createElement("div"); layer.id = "blurLayer";
  const placeLayer = () => {
    const fr = $("#frame"); if (layer.parentNode !== fr) fr.insertBefore(layer, ink);
    const L = ink.offsetLeft + "px", T = ink.offsetTop + "px", W = ink.offsetWidth + "px", H = ink.offsetHeight + "px";
    if (layer.style.left !== L || layer.style.top !== T || layer.style.width !== W || layer.style.height !== H) Object.assign(layer.style, { left: L, top: T, width: W, height: H });
  };
  let sig = "";
  function render() {
    if (!S.comp) { if (sig) { layer.innerHTML = ""; sig = ""; } return; }
    placeLayer();
    const E = nowE(), sel = selItem(), W = ink.offsetWidth, editing = INK.tool === "select";
    const show = items().filter(it => visible(it, E) || it === sel);
    const px = v => (v * 100).toFixed(3) + "%";
    const out = show.map(it => {
      const on = visible(it, E), isSel = it === sel && editing, r = BLUR_SIGMA * (it.amt || 1) * W / 1080;
      return `<div class="bz${it.shape === "circle" ? " round" : ""}${isSel ? " sel" : ""}${on ? "" : " off"}${it.y < 0.05 ? " in" : ""}" style="left:${px(it.x)};top:${px(it.y)};width:${px(it.w)};height:${px(it.h)};backdrop-filter:blur(${r.toFixed(1)}px);-webkit-backdrop-filter:blur(${r.toFixed(1)}px)">${isSel ? `<b>Blur${on ? "" : " · not at this moment"}</b><i></i><i></i><i></i><i></i>` : ""}</div>`;
    }).join("") + draft(W, px);
    if (out !== sig) { layer.innerHTML = out; sig = out; }
  }
  // the blur being dragged out right now: really blurred as you drag, so you see what it will hide
  function draft(W, px) {
    const d = INK.cur; if (!d || !d.blur) return "";
    const x = Math.min(d.x, d.x + d.w), y = Math.min(d.y, d.y + d.h), w = Math.abs(d.w), h = Math.abs(d.h);
    if (w < 0.002 || h < 0.002) return "";
    const r = (BLUR_SIGMA * W / 1080).toFixed(1);
    return `<div class="bz draft${d.shape === "circle" ? " round" : ""}" style="left:${px(x)};top:${px(y)};width:${px(w)};height:${px(h)};backdrop-filter:blur(${r}px);-webkit-backdrop-filter:blur(${r}px)"></div>`;
  }
  (function loop() { try { render(); } catch {} requestAnimationFrame(loop); })();

  /* ----- making one ----- */
  function freeRow(P, dur) {
    for (let r = 0; r < 4; r++) if (!items().some(it => (it.row || 0) === r && P < toE(it.start) + it.dur - 1e-3 && P + dur > toE(it.start) + 1e-3)) return r;
    return 3;
  }
  const r4 = v => Math.round(v * 10000) / 10000;
  const BZ = window.BlurFx = {};
  BZ.create = b => {
    if (!S.comp) return;
    let start = S.t, dur;
    if (S.inT != null && S.outT != null && toE(S.outT) > toE(S.inT) && nowE() >= toE(S.inT) - 0.05 && nowE() <= toE(S.outT)) { start = S.inT; dur = toE(S.outT) - toE(S.inT); }   // a marked I–O range: blur all of it
    else dur = Math.max(0.5, Math.min(3, progDur() - nowE()));
    const P = toE(start);
    const it = { u: Math.random().toString(36).slice(2, 10), kind: "blur", id: "blur", name: "Blur", file: "", start: +start.toFixed(4), dur: +dur.toFixed(3), len: 36000, off: 0, vol: 1,
      row: freeRow(P, dur), x: r4(Math.max(0, b.x)), y: r4(Math.max(0, b.y)), w: r4(Math.min(1 - Math.max(0, b.x), b.w)), h: r4(Math.min(1 - Math.max(0, b.y), b.h)), shape: b.shape === "circle" ? "circle" : "square", amt: 1 };
    tlBegin(); S.ed = S.ed || { segments: null, clips: {} }; S.ed.sfx = S.ed.sfx || []; S.ed.sfx.push(it);
    TL.sel = { kind: "clip", key: keyOf(it) }; tlCommit();
    setTool("select");
    toast(`Blurred for ${dur.toFixed(1)} s: stretch its block on the Blur track to cover longer`, { kind: "ok" });
  };
  BZ.setShape = (it, v) => { const cur = items().find(x => x.u === it.u); if (!cur || (cur.shape || "square") === v) return; tlBegin(); cur.shape = v === "circle" ? "circle" : "square"; tlCommit(); };
  BZ.setAmt = (it, v) => { const cur = items().find(x => x.u === it.u); if (cur) cur.amt = Math.round(Math.max(0.3, Math.min(2.5, v)) * 100) / 100; };   // the caller wraps it in tlBegin / tlCommit

  /* ----- moving and resizing one on the frame (the Select tool) ----- */
  const HANDLE = [[0, 0], [1, 0], [1, 1], [0, 1]];
  function handleAt(it, p) {
    const W = ink.clientWidth, H = ink.clientHeight;
    for (let k = 0; k < 4; k++) { const hx = (it.x + it.w * HANDLE[k][0]) * W, hy = (it.y + it.h * HANDLE[k][1]) * H; if (Math.abs(p[0] * W - hx) <= 9 && Math.abs(p[1] * H - hy) <= 9) return k; }
    return -1;
  }
  const inside = (it, p) => {
    if (it.shape === "circle") { const dx = (p[0] - (it.x + it.w / 2)) / (it.w / 2), dy = (p[1] - (it.y + it.h / 2)) / (it.h / 2); return dx * dx + dy * dy <= 1.05; }
    return p[0] >= it.x && p[0] <= it.x + it.w && p[1] >= it.y && p[1] <= it.y + it.h;
  };
  function hitItem(p) {
    const E = nowE(), sel = selItem();
    if (sel && handleAt(sel, p) >= 0) return { it: sel, k: handleAt(sel, p) };
    if (sel && inside(sel, p)) return { it: sel, k: -1 };
    const vis = items().filter(it => visible(it, E));
    for (let i = vis.length - 1; i >= 0; i--) if (inside(vis[i], p)) return { it: vis[i], k: -1 };
    return null;
  }
  let drag = null;
  BZ.down = (e, p) => {
    const h = hitItem(p); if (!h) return false;
    TL.sel = { kind: "clip", key: keyOf(h.it) }; if (typeof FE !== "undefined") FE.sel = null; INK.sel = null; draw();
    if (S.playing) pause();
    drag = { u: h.it.u, k: h.k, from: p, o: { x: h.it.x, y: h.it.y, w: h.it.w, h: h.it.h }, begun: false };
    return true;
  };
  BZ.move = (e, p) => {
    if (!drag) return false;
    const it = items().find(x => x.u === drag.u); if (!it) { drag = null; return false; }
    const dx = p[0] - drag.from[0], dy = p[1] - drag.from[1], o = drag.o;
    if (!drag.begun) { if (Math.abs(dx) < 0.002 && Math.abs(dy) < 0.002) return true; tlBegin(); drag.begun = true; }
    if (drag.k < 0) { it.x = r4(Math.max(0, Math.min(1 - o.w, o.x + dx))); it.y = r4(Math.max(0, Math.min(1 - o.h, o.y + dy))); }
    else {
      const [hx, hy] = HANDLE[drag.k]; let x0 = o.x, y0 = o.y, x1 = o.x + o.w, y1 = o.y + o.h;
      if (hx === 0) x0 += dx; else x1 += dx; if (hy === 0) y0 += dy; else y1 += dy;
      x0 = Math.max(0, Math.min(1, x0)); x1 = Math.max(0, Math.min(1, x1)); y0 = Math.max(0, Math.min(1, y0)); y1 = Math.max(0, Math.min(1, y1));
      it.x = r4(Math.min(x0, x1)); it.y = r4(Math.min(y0, y1)); it.w = r4(Math.max(0.01, Math.abs(x1 - x0))); it.h = r4(Math.max(0.006, Math.abs(y1 - y0)));
    }
    return true;
  };
  BZ.up = () => { if (!drag) return false; const d = drag; drag = null; if (d.begun) tlCommit(); return true; };
  BZ.cursor = p => { const h = hitItem(p); return !h ? null : h.k < 0 ? "move" : h.k % 2 ? "nesw-resize" : "nwse-resize"; };

  // right-click a blur on the frame: square or round
  ink.addEventListener("contextmenu", e => {
    const r = ink.getBoundingClientRect(), p = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
    const h = hitItem(p); if (!h) return;
    e.preventDefault(); TL.sel = { kind: "clip", key: keyOf(h.it) }; draw();
    openMenu(e.clientX + 6, e.clientY, { item: h.it });
  });
  BZ.menuFor = (it, x, y) => openMenu(x, y, { item: it });
})();
