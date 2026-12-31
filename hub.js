"use strict";
/* Cutnote Hub: every project on this computer in one screen. Open, rename, remove, trash, create.
   The list lives in ~/.config/cutnote/projects.json (see review.py). Renaming only changes the name shown here:
   folders on disk keep their names. The header's "Cutnote Editor" menu switches between the editor and the Hub. */
(() => {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const css = `
  .brand { position: relative; flex: none; }
  #title { flex: 0 1 auto; min-width: 40px; }
  @media (max-width: 900px) { .brandBtn b span { display: none; } }
  .brandBtn { flex: none; display: flex; align-items: center; gap: 10px; height: 36px; padding: 0 10px 0 4px; margin-left: -4px; border: 1px solid transparent; border-radius: 10px; background: none; color: var(--ink); cursor: pointer; font: inherit; }
  .brandBtn:hover, .brand.open .brandBtn { background: var(--raise); border-color: var(--line); }
  .brandBtn b { font-size: 14px; font-weight: 700; letter-spacing: -.01em; white-space: nowrap; }
  .brandBtn b span { color: var(--dim); font-weight: 600; }
  .brandBtn > svg { width: 12px; height: 12px; color: var(--dim); transition: transform .2s; }
  .brand.open .brandBtn > svg { transform: rotate(180deg); }
  .brandPop { position: absolute; top: calc(100% + 10px); left: 0; z-index: 80; width: min(380px, calc(100vw - 24px)); padding: 8px; border-radius: 16px; background: var(--panel); border: 1px solid var(--line-2);
    box-shadow: 0 24px 60px rgba(0,0,0,.2), 0 2px 8px rgba(0,0,0,.08); opacity: 0; transform: translateY(-6px) scale(.98); transform-origin: top left; pointer-events: none;
    transition: opacity .16s ease, transform .22s cubic-bezier(.22,1,.36,1); }
  .brandPop::before { content: ""; position: absolute; left: 0; right: 0; top: -12px; height: 12px; }
  .brand.open .brandPop { opacity: 1; transform: none; pointer-events: auto; }
  .brandPop button { display: flex; align-items: center; gap: 12px; width: 100%; padding: 10px; border: 0; border-radius: 11px; background: none; color: var(--ink); text-align: left; cursor: pointer; font: inherit; }
  .brandPop button:hover { background: var(--raise); }
  .brandPop .tile { flex: none; width: 38px; height: 38px; border-radius: 10px; display: grid; place-items: center; background: var(--accent); color: var(--accent-ink); }
  .brandPop .tile.dark { background: var(--ink); color: var(--panel); }
  .brandPop .tile svg { width: 18px; height: 18px; }
  .brandPop b { display: block; font-size: 13px; } .brandPop small { display: block; color: var(--dim); font-size: 11.5px; line-height: 1.35; margin-top: 2px; }
  .brandPop .ck { margin-left: auto; width: 16px; height: 16px; color: var(--accent-text, var(--ink)); opacity: 0; }
  .brandPop button[aria-current="true"] .ck { opacity: 1; }
  #title { color: var(--dim); font-weight: 500; }

  body.hub-on { overflow: hidden; }
  #hub { position: fixed; inset: 0; z-index: 300; display: flex; flex-direction: column; background: var(--bg); color: var(--ink);
    opacity: 0; pointer-events: none; visibility: hidden; transition: opacity .16s ease, visibility 0s linear .16s; }
  body.hub-on #hub { opacity: 1; pointer-events: auto; visibility: visible; transition-delay: 0s; }
  #hub [hidden], .hb-modal [hidden] { display: none !important; }
  #hub .hb-top { flex: none; display: flex; align-items: center; gap: 10px; height: 56px; padding: 0 20px; border-bottom: 1px solid var(--line); background: var(--panel); }
  #hub .hb-brand { display: flex; align-items: center; gap: 10px; font-size: 14px; font-weight: 700; }
  #hub .hb-brand .logo { width: 30px; height: 30px; border-radius: 9px; display: grid; place-items: center; background: var(--ink); color: var(--accent); }
  #hub .hb-brand .logo svg { width: 19px; height: 19px; }
  #hub .hb-brand .logo { --mk-bg: var(--ink); }
  .mk svg { overflow: visible; }
  .brandBtn .logo { width: 28px; height: 28px; border-radius: 8px; }
  .brandBtn .logo svg { width: 19px; height: 19px; }
  .mk-ph { transition: transform .45s cubic-bezier(.22,1,.36,1); }
  .brandBtn:hover .mk-ph, .brandPop button:hover .mk-ph { transform: translateX(-4.5px); }
  /* the Hub mark: a grid of projects with one card lifting out of it. Hover (or opening the Hub) lifts the card and settles the grid */
  .mk-hub .mk-t, .mk-hub .mk-c { transform-box: fill-box; transform-origin: center; transition: transform .25s ease, opacity .25s ease; }
  .mk-hub .mk-c { transition: transform .25s ease; }
  :is(button, a, .mk-play):hover .mk-hub .mk-t, .mk-play .mk-hub .mk-t { transform: scale(.92); opacity: .8; }
  :is(button, a, .mk-play):hover .mk-hub .mk-t:nth-child(2), .mk-play .mk-hub .mk-t:nth-child(2) { transition-delay: .04s; }
  :is(button, a, .mk-play):hover .mk-hub .mk-t:nth-child(3), .mk-play .mk-hub .mk-t:nth-child(3) { transition-delay: .08s; }
  :is(button, a, .mk-play):hover .mk-hub .mk-c, .mk-play .mk-hub .mk-c { transform: translate(-.6px, -.6px) scale(1.06); }
  .brandPop .tile.mk svg { width: 22px; height: 22px; }
  .brandPop .tile.dark.mk { color: var(--accent); } .brandPop .tile.dark { --mk-bg: var(--ink); }
  #hub .hb-brand span { color: var(--dim); font-weight: 600; }
  /* the Hub's top left is the editor's, pixel for pixel: same place, same hover menu, so switching feels like one screen */
  #hub .hb-top { padding-left: 16px; }
  #hub .hb-top .brand { flex: none; }
  .brandBtn .logo.dark { background: var(--ink); color: var(--accent); }
  .brandBtn .logo.dark { --mk-bg: var(--ink); }
  /* dark theme: the Hub tile is a deep chip with a lime hairline, so the lime grid reads (a light tile washed it out) */
  [data-theme="dark"] :is(.brandBtn .logo.dark, .brandPop .tile.dark, #hbTour .tip .ic:not(.lime)) { background: #1d2126; color: var(--accent); --mk-bg: #1d2126; box-shadow: inset 0 0 0 1px rgba(198,244,50,.32); }
  .brandBtn b span { display: inline-block; transition: opacity .2s; }
  #hub .sp { flex: 1; }
  .hb-btn { display: inline-flex; align-items: center; gap: 7px; height: 34px; padding: 0 13px; border-radius: 9px; border: 1px solid var(--line); background: var(--panel); color: var(--ink); font: 600 12.5px -apple-system, system-ui, sans-serif; cursor: pointer; white-space: nowrap; }
  .hb-btn:hover { border-color: var(--line-2); background: var(--raise); }
  .hb-btn svg { width: 14px; height: 14px; }
  .hb-btn.primary { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); }
  .hb-btn.primary:hover { filter: brightness(.97); }
  .hb-btn.ghost { border-color: transparent; color: var(--dim); }
  .hb-btn.ghost:hover { color: var(--ink); background: var(--hover); }
  #hub .hb-search { position: relative; width: min(320px, 30vw); }
  #hub .hb-search svg { position: absolute; left: 11px; top: 50%; width: 14px; height: 14px; transform: translateY(-50%); color: var(--faint); pointer-events: none; }
  #hub .hb-search input { width: 100%; height: 34px; padding: 0 12px 0 33px; border-radius: 9px; border: 1px solid var(--line); background: var(--panel-2); color: var(--ink); font-size: 13px; }
  #hub .hb-search input:focus { outline: none; border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); background: var(--panel); }
  #hub .hb-top { position: relative; z-index: 3; transition: box-shadow .3s ease; } #hub .hb-top.up { box-shadow: 0 8px 24px rgba(0,0,0,.08); }
  #hub .hb-main { flex: 1; overflow: auto; padding: 28px clamp(16px, 4vw, 48px) 60px; }
  #hub .hb-head { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px 14px; max-width: 1400px; margin: 0 auto 18px; }
  #hub .hb-hl { flex: 1 1 240px; min-width: 0; }
  #hub h2 { margin: 0; font-size: 26px; font-weight: 750; letter-spacing: -.02em; }
  #hub .hb-head p { margin: 4px 0 0; color: var(--dim); font-size: 13px; }
  /* the sort switch: one pill slides to the picked option */
  #hub .hb-sort { position: relative; flex: none; display: flex; gap: 2px; padding: 3px; border-radius: 10px; background: var(--panel-2); border: 1px solid var(--line); }
  #hub .hb-sort button { position: relative; z-index: 1; height: 28px; padding: 0 11px; border: 0; border-radius: 7px; background: none; color: var(--dim); font: 600 12px -apple-system, system-ui, sans-serif; cursor: pointer; white-space: nowrap; transition: color .25s ease; }
  #hub .hb-sort button:hover { color: var(--ink); }
  #hub .hb-sort button.on { color: var(--ink); }
  #hub .hb-sort button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  #hub .hb-pill { position: absolute; z-index: 0; left: 0; top: 3px; height: 28px; width: 0; border-radius: 7px; background: var(--panel); box-shadow: 0 0 0 1px var(--line), 0 1px 3px rgba(0,0,0,.12);
    transition: transform .24s cubic-bezier(.22,1,.36,1), width .24s cubic-bezier(.22,1,.36,1); }
  #hub .hb-pill.still { transition: none; }
  #hub .hb-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 18px; max-width: 1400px; margin: 0 auto; }
  /* hover never moves a card or its picture: moving what's under the pointer makes it flicker at the edges, and tilting it blurs
     the text. Only the edge, a soft shadow and the buttons change, quickly. Cards off screen aren't laid out or painted. */
  .hb-card { position: relative; display: flex; flex-direction: column; border-radius: 16px; background: var(--panel); box-shadow: 0 0 0 1px var(--line); cursor: pointer; text-align: left;
    content-visibility: auto; contain-intrinsic-size: auto 210px auto 372px; transition: box-shadow .14s ease; }
  .hb-card:hover { box-shadow: 0 0 0 1.5px var(--accent), 0 6px 18px rgba(0,0,0,.09); }
  .hb-card:focus-visible { outline: none; box-shadow: 0 0 0 2px var(--accent), 0 6px 18px rgba(0,0,0,.09); }
  .hb-card.cur { box-shadow: 0 0 0 2px var(--accent); }
  .hb-card.cur:hover { box-shadow: 0 0 0 2px var(--accent), 0 6px 18px rgba(0,0,0,.09); }
  .hb-card.missing:hover { box-shadow: 0 0 0 1.5px var(--line-2); }
  .hb-card.missing { opacity: .6; }
  @keyframes hbIn { from { opacity: 0; translate: 0 10px; } }
  .hb-pic { position: relative; aspect-ratio: 4 / 5; border-radius: 16px 16px 0 0; overflow: hidden; background: linear-gradient(150deg, var(--panel-2), var(--raise)); }
  .hb-pic img { position: absolute; inset: 0; z-index: 1; width: 100%; height: 100%; object-fit: cover; display: block; opacity: 0; transition: opacity .25s ease; }
  .hb-pic img.in { opacity: 1; }
  .hb-pic .ph { position: absolute; inset: 0; display: grid; place-items: center; font-size: 46px; font-weight: 800; color: var(--faint); letter-spacing: -.03em; }
  .hb-pic::after { content: ""; position: absolute; z-index: 1; inset: auto 0 0; height: 40%; background: linear-gradient(transparent, rgba(0,0,0,.35)); pointer-events: none; }
  .hb-badge { position: absolute; z-index: 2; top: 10px; left: 10px; height: 22px; padding: 0 9px; border-radius: 11px; display: inline-flex; align-items: center; gap: 5px; font: 700 11px -apple-system, system-ui, sans-serif; }
  .hb-badge.cur { top: auto; bottom: 10px; background: var(--accent); color: var(--accent-ink); }   /* out of the way of the buttons along the top */
  .hb-badge.miss { background: rgba(20,20,20,.75); color: #fff; }
  /* the Open button: a lime pill in the middle of the picture */
  .hb-open { position: absolute; z-index: 2; left: 50%; top: 50%; display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-width: 112px; height: 40px; padding: 0 20px;
    border-radius: 20px; background: var(--accent); color: #141a00; font: 800 13px -apple-system, system-ui, sans-serif; letter-spacing: .01em; text-align: center; white-space: nowrap; pointer-events: none;
    box-shadow: 0 2px 10px rgba(0,0,0,.22); opacity: 0; transform: translate(-50%, -50%); transition: opacity .14s ease; }
  .hb-open svg { width: 14px; height: 14px; }
  #hub:not(.newtab) .hb-open > span:last-child, #hub.newtab .hb-open > span:first-child { display: none; }
  .hb-card:hover .hb-open, .hb-card:focus-visible .hb-open { opacity: 1; }
  .hb-card:hover .hb-pic::before { opacity: 1; }
  .hb-pic::before { content: ""; position: absolute; inset: 0; z-index: 1; background: radial-gradient(60% 50% at 50% 50%, rgba(0,0,0,.28), transparent 75%); opacity: 0; transition: opacity .14s; pointer-events: none; }
  .hb-more, .hb-cos { position: absolute; z-index: 3; top: 9px; width: 30px; height: 30px; border-radius: 9px; border: 0; display: grid; place-items: center; background: rgba(255,255,255,.94); color: #111;
    cursor: pointer; opacity: 0; transition: opacity .14s, background .12s, color .12s; box-shadow: 0 2px 8px rgba(0,0,0,.2); }
  .hb-more { right: 9px; } .hb-cos { right: 45px; text-decoration: none; }
  .hb-play { position: absolute; z-index: 3; top: 9px; left: 9px; width: 30px; height: 30px; padding: 0; border-radius: 9px; border: 0; display: grid; place-items: center; background: rgba(255,255,255,.94); color: #111;
    cursor: pointer; opacity: 0; transition: opacity .14s, background .12s, color .12s; box-shadow: 0 2px 8px rgba(0,0,0,.2); }
  .hb-play::after { content: ""; position: absolute; inset: -5px; }   /* easier to hit, without covering the picture */
  .hb-play svg { width: 14px; height: 14px; margin-left: 2px; }
  .hb-card:hover .hb-play, .hb-play:focus-visible { opacity: 1; }

  @media (hover: none) { .hb-play, .hb-more, .hb-cos { opacity: 1; } }
  .hb-dlg.pv { width: auto; min-width: min(340px, calc(100vw - 24px)); max-width: min(1080px, calc(100vw - 24px)); padding: 14px; overflow: hidden; }
  .pv .pvtop { padding: 2px 40px 12px 4px; width: 0; min-width: 100%; box-sizing: border-box; } .pv .pvtop h3 { padding: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .pv .pvtop p { margin: 0; color: var(--dim); font-size: 12.5px; font-variant-numeric: tabular-nums; }
  .pv .pvbox { position: relative; display: grid; place-items: center; min-height: 180px; border-radius: 10px; overflow: hidden; background: #000; }
  .pv video { display: block; max-width: 100%; max-height: calc(100dvh - 190px); outline: none; }
  .pv .pvno { position: absolute; inset: 0; display: grid; place-content: center; padding: 20px; text-align: center; color: #fff; font-size: 13px; line-height: 1.45; background: rgba(0,0,0,.72); }
  .pv .pvbar { display: flex; gap: 8px; align-items: center; margin-top: 12px; width: 0; min-width: 100%; } .pv .pvbar select { flex: 1; min-width: 0; height: 36px; padding: 0 10px; border-radius: 10px; border: 1px solid var(--line); background: var(--panel-2); color: var(--ink); font-family: inherit; font-size: 12.5px; font-weight: 600; }
  .pv .pvbar .hb-btn { flex: none; margin-left: auto; }
  /* the buttons on a card light up under the pointer, and stay lit while their menu is open */
  .hb-play:hover, .hb-more:hover, .hb-cos:hover, .hb-more[aria-expanded="true"], .hb-play:focus-visible, .hb-more:focus-visible, .hb-cos:focus-visible,
  #hub .hb-stack .hb-more:hover, #hub .hb-stack .hb-more[aria-expanded="true"], #hub .hb-head .hb-more:hover, #hub .hb-head .hb-more[aria-expanded="true"] { background: var(--accent); color: #141a00; outline: none; }
  .hb-card:hover .hb-more, .hb-card:hover .hb-cos, .hb-more[aria-expanded="true"], .hb-more:focus-visible, .hb-cos:focus-visible { opacity: 1; }
  .hb-more svg { width: 15px; height: 15px; } .hb-cos svg { width: 17px; height: 17px; }
  .hb-cos.linked::after { content: ""; position: absolute; top: 4px; right: 4px; width: 6px; height: 6px; border-radius: 3px; background: #2bd96b; box-shadow: 0 0 0 1.5px #fff; }
  .hb-body { padding: 12px 14px 14px; display: grid; gap: 4px; min-width: 0; }
  .hb-name { font-size: 14px; font-weight: 700; letter-spacing: -.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; outline: none; border-radius: 5px; }
  .hb-name[contenteditable="true"] { white-space: normal; box-shadow: 0 0 0 2px var(--accent); padding: 1px 4px; margin: -1px -4px; cursor: text; background: var(--panel); }
  .hb-meta { display: flex; flex-wrap: wrap; gap: 4px 10px; min-width: 0; color: var(--dim); font-size: 12px; }
  .hb-meta > * { min-width: 0; max-width: 100%; }
  .hb-meta .open { color: var(--warn, #ff9500); font-weight: 600; }
  .hb-path { color: var(--faint); font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .hb-new { display: grid; place-items: center; align-content: center; gap: 10px; min-height: 260px; border-radius: 16px; border: 1.5px dashed var(--line-2); background: none; color: var(--dim); cursor: pointer; font: 600 13px -apple-system, system-ui, sans-serif; transition: border-color .12s, color .12s, background .12s; }
  .hb-new:hover { border-color: var(--accent); color: var(--ink); background: var(--panel); }
  .hb-new i { width: 46px; height: 46px; border-radius: 50%; display: grid; place-items: center; background: var(--accent); color: var(--accent-ink); }
  .hb-new i svg { width: 20px; height: 20px; }
  .hb-new:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .hb-empty { max-width: 460px; margin: 60px auto; text-align: center; color: var(--dim); font-size: 14px; line-height: 1.5; }
  .hb-menu { position: fixed; z-index: 345; min-width: 220px; padding: 6px; border-radius: 14px; background: var(--panel); border: 1px solid var(--line-2); box-shadow: 0 18px 50px rgba(0,0,0,.22);
    opacity: 0; transform: translateY(-4px); pointer-events: none; transition: opacity .12s ease, transform .14s ease; }
  .hb-menu.up { transform: translateY(4px); }
  .hb-menu.on { opacity: 1; transform: none; pointer-events: auto; }
  .hb-menu button { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px 10px; border: 0; border-radius: 8px; background: none; color: var(--ink); font: 500 13px -apple-system, system-ui, sans-serif; text-align: left; cursor: pointer; }
  .hb-menu button:hover, .hb-menu button:focus-visible, .hb-menu button[aria-expanded="true"] { background: var(--raise); outline: none; }
  .hb-menu button > .end { margin-left: auto; width: 12px; height: 12px; transform: rotate(-90deg); }
  .hb-menu button > .ck { margin-left: auto; color: var(--ink); }
  /* More opens a second menu beside the first (or on the other side when there's no room) */
  .hb-more2 { position: relative; }
  .hb-sub { position: absolute; left: calc(100% + 2px); top: -7px; min-width: 200px; padding: 6px; border-radius: 14px; background: var(--panel); border: 1px solid var(--line-2); box-shadow: 0 18px 50px rgba(0,0,0,.22);
    opacity: 0; visibility: hidden; transition: opacity .12s ease, visibility 0s linear .12s; }
  .hb-sub.on { opacity: 1; visibility: visible; transition-delay: 0s; }
  .hb-sub.left { left: auto; right: calc(100% + 2px); }
  .hb-sub.under { position: static; min-width: 0; margin: 2px 0 2px 14px; padding: 0; border: 0; box-shadow: none; display: none; } .hb-sub.under.on { display: block; }
  .hb-menu button svg { width: 15px; height: 15px; color: var(--dim); }
  .hb-menu hr { border: 0; border-top: 1px solid var(--line); margin: 5px 4px; }
  .hb-menu .danger, .hb-menu .danger svg { color: #e5484d; }
  .hb-modal { position: fixed; inset: 0; z-index: 340; display: grid; place-items: center; padding: 12px; background: rgba(10,12,18,.45); backdrop-filter: blur(4px); animation: hbFade .2s ease both; transition: opacity .18s ease; }
  .hb-modal.out { opacity: 0; pointer-events: none; }
  @keyframes hbFade { from { opacity: 0; } }
  /* sheets: one compact card, never scrolling, with a soft lime edge like the rest of Cutnote */
  .hb-dlg { position: relative; width: min(480px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); overflow: hidden auto; overscroll-behavior: contain; border-radius: 20px; background: var(--panel); padding: 20px;
    box-shadow: 0 0 0 1px rgba(198,244,50,.55), 0 0 30px rgba(198,244,50,.18), 0 30px 80px rgba(0,0,0,.35); animation: hbPop .3s cubic-bezier(.22,1,.36,1) both; }
  .hb-dlg .hb-hd { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; padding-right: 30px; }
  .hb-dlg .hb-hd > div { min-width: 0; }
  .hb-dlg .hb-hd i { flex: none; width: 38px; height: 38px; border-radius: 11px; display: grid; place-items: center; background: var(--accent); color: var(--accent-ink); font-style: normal; box-shadow: 0 6px 16px rgba(120,160,0,.3); }
  .hb-dlg .hb-hd i svg { width: 19px; height: 19px; }
  .hb-dlg .hb-hd h3 { margin: 0; } .hb-dlg .hb-hd p { margin: 1px 0 0; color: var(--dim); font-size: 12.5px; line-height: 1.4; }
  .hb-x { position: absolute; top: 14px; right: 14px; width: 30px; height: 30px; border-radius: 9px; border: 0; background: none; color: var(--dim); cursor: pointer; font-size: 15px; }
  .hb-x:hover { background: var(--hover); color: var(--ink); }
  @keyframes hbPop { from { opacity: 0; transform: translateY(10px) scale(.98); } }
  .hb-dlg h3 { margin: 0 0 4px; padding-right: 30px; font-size: 18px; font-weight: 750; letter-spacing: -.01em; overflow-wrap: anywhere; }
  .hb-dlg .hb-hd h3 { padding-right: 0; }
  .hb-dlg > p { margin: 0 0 16px; color: var(--dim); font-size: 13px; line-height: 1.45; }
  .hb-dlg label.f { display: grid; gap: 6px; min-width: 0; margin-bottom: 12px; font-size: 12px; font-weight: 600; color: var(--dim); }
  .hb-dlg label.f small { font-weight: 500; color: var(--faint); }
  .hb-dlg input[type=text] { height: 40px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--panel-2); color: var(--ink); font-size: 14px; }
  .hb-dlg input[type=text]:focus { outline: none; border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); background: var(--panel); }
  .hb-where { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 6px 6px 6px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--panel-2); color: var(--ink); font-size: 12.5px; font-weight: 500; }
  .hb-where span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; direction: rtl; text-align: left; }
  .hb-drop { display: flex; align-items: center; justify-content: center; gap: 10px; padding: 14px; border-radius: 12px; border: 1.5px dashed var(--line-2); color: var(--dim); font-size: 12.5px; text-align: left; cursor: pointer; transition: border-color .15s, background .15s; }
  .hb-drop.over, .hb-drop:hover { border-color: var(--accent); background: var(--accent-soft); color: var(--ink); }
  .hb-drop svg { width: 22px; height: 22px; }
  .hb-files { display: grid; gap: 4px; margin-top: 6px; max-height: 92px; overflow: auto; font-size: 12px; color: var(--dim); }
  .hb-files:empty { display: none; }
  .hb-files div { display: flex; gap: 8px; align-items: center; } .hb-files b { color: var(--ink); font-weight: 500; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .hb-files i { font-style: normal; font-variant-numeric: tabular-nums; }
  .hb-acts { display: flex; gap: 8px; justify-content: flex-end; margin-top: 18px; flex-wrap: wrap; }
  .hb-btn.danger { background: #e5484d !important; border-color: #e5484d !important; color: #fff !important; }
  .hb-roots { display: grid; gap: 6px; margin: 2px 0 4px; max-height: 236px; overflow: auto; }
  .hb-root { display: flex; align-items: center; gap: 12px; padding: 10px 10px 10px 12px; border-radius: 12px; background: var(--panel-2); border: 1px solid var(--line); transition: border-color .15s; }
  .hb-root:hover { border-color: var(--line-2); }
  .hb-root .ic { flex: none; width: 32px; height: 32px; border-radius: 9px; display: grid; place-items: center; background: var(--accent-soft); color: var(--accent-text, var(--ink)); }
  .hb-root .ic svg { width: 16px; height: 16px; }
  .hb-root .tx { flex: 1; min-width: 0; display: grid; gap: 1px; }
  .hb-root .tx b { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .hb-root .tx small { font-size: 11px; color: var(--faint); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .hb-root .n { flex: none; font-size: 11.5px; font-weight: 600; color: var(--dim); padding: 3px 8px; border-radius: 10px; background: var(--panel); border: 1px solid var(--line); }
  .hb-root button { flex: none; width: 28px; height: 28px; border-radius: 8px; border: 0; background: none; color: var(--faint); cursor: pointer; font-size: 13px; }
  .hb-root button:hover { background: #e5484d18; color: #e5484d; }
  .hb-empty2 svg { width: 26px; height: 26px; color: var(--faint); }
  .hb-empty2 { display: grid; place-items: center; gap: 6px; padding: 22px; border-radius: 12px; border: 1.5px dashed var(--line-2); color: var(--dim); font-size: 12.5px; text-align: center; }
  .hb-err { color: #e5484d; font-size: 12.5px; margin-top: -6px; margin-bottom: 10px; min-height: 0; }
  /* Stacks: groups made by hand. Wide lime-edged cards above the grid; one opens into its own view with a way back */
  #hub .hb-view { max-width: 1400px; margin: 0 auto; transition: opacity .2s ease, transform .32s cubic-bezier(.22,1,.36,1); }
  #hub .hb-ghost { z-index: 2; }
  #hub .hb-ghost { position: fixed; z-index: 1; overflow: hidden; pointer-events: none; }
  /* stage filter: one chip per stage with how many videos are at it, in the colour of its Finder tag */
  #hub .hb-stw { position: relative; margin: 0 0 22px; } #hub .hb-stw:has([data-stages][hidden]) { display: none; }
  #hub .hb-stpill { position: absolute; z-index: 1; left: 0; top: 0; height: 32px; border-radius: 16px; background: var(--ink); transition: transform .26s cubic-bezier(.22,1,.36,1), width .26s cubic-bezier(.22,1,.36,1); }
  #hub .hb-stpill.still { transition: none; }
  #hub .hb-stages { display: flex; flex-wrap: wrap; gap: 8px; }
  #hub .hb-stages[hidden] { display: none; }
  .hb-st { display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 12px; border: 0; border-radius: 16px; background: var(--panel); color: var(--dim); box-shadow: 0 0 0 1px var(--line);
    font: 650 12.5px -apple-system, system-ui, sans-serif; cursor: pointer; transition: color .15s, box-shadow .12s; }
  .hb-btn { transition: background .12s, color .12s, border-color .12s; }
  .hb-st:hover { color: var(--ink); box-shadow: 0 0 0 1px var(--line-2); }
  .hb-st:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .hb-st.on { z-index: 2; background: none; color: var(--panel); box-shadow: none; position: relative; }
  .hb-st b { font-weight: 600; opacity: .65; font-variant-numeric: tabular-nums; }
  .hb-st:disabled { opacity: .45; cursor: default; }
  .hb-dot { flex: none; display: inline-block; width: 9px; height: 9px; border-radius: 50%; background: var(--faint); }
  .hb-dot[data-st="Part filmed"] { background: #ff9500; } .hb-dot[data-st="Filmed"] { background: #ffcc00; } .hb-dot[data-st="Editing"] { background: #af52de; }
  .hb-dot[data-st="Finished"] { background: #34c759; } .hb-dot[data-st="Scheduled"] { background: #ff3b30; } .hb-dot[data-st="Posted"] { background: #007aff; }
  .hb-dot.none { background: none; box-shadow: inset 0 0 0 1.5px var(--faint); }
  .hb-stg { display: inline-flex; align-items: center; gap: 5px; color: var(--ink); font-weight: 650; }
  button.hb-stg { flex: none; height: 24px; margin: -3px -6px -3px -7px; padding: 0 5px 0 7px; border: 0; border-radius: 7px; background: none; font: 650 12px -apple-system, system-ui, sans-serif; cursor: pointer; transition: background .12s; }
  button.hb-stg:hover, button.hb-stg[aria-expanded="true"] { background: var(--raise); box-shadow: inset 0 0 0 1px var(--line-2); }
  button.hb-stg:focus-visible { outline: 2px solid var(--accent); outline-offset: 0; }
  button.hb-stg svg { width: 11px; height: 11px; color: var(--dim); }
  button.hb-stg.un { color: var(--dim); }
  .hb-dot { transition: background-color .25s ease; }
  .hb-stack.dragging { opacity: .45; }
  #hub .hb-sec { display: flex; align-items: baseline; gap: 8px; margin: 0 0 12px; font-size: 12px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--dim); }
  #hub .hb-sec span { font-weight: 600; letter-spacing: 0; text-transform: none; color: var(--faint); }
  #hub .hb-stacks { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 16px; margin-bottom: 30px; }
  .hb-stack { position: relative; display: flex; align-items: center; gap: 18px; min-height: 124px; padding: 16px 18px 16px 16px; border-radius: 18px; cursor: pointer; text-align: left; color: var(--ink);
    background: linear-gradient(120deg, rgba(198,244,50,.16), rgba(198,244,50,.04) 55%, var(--panel) 100%), var(--panel);
    box-shadow: 0 0 0 1.5px rgba(198,244,50,.55), 0 8px 24px rgba(0,0,0,.08);
    transition: box-shadow .14s ease; }
  .hb-stack:hover, .hb-stack:focus-visible, .hb-stack.drop { outline: none; box-shadow: 0 0 0 2px var(--accent), 0 8px 24px rgba(0,0,0,.1); }
  .hb-stack.drop { background: linear-gradient(120deg, rgba(198,244,50,.34), rgba(198,244,50,.14)), var(--panel); }
  .hb-fan { position: relative; flex: none; width: 112px; height: 92px; }
  .hb-fan i { position: absolute; top: 4px; left: 22px; width: 66px; height: 84px; border-radius: 11px; overflow: hidden; background: linear-gradient(150deg, var(--panel-2), var(--raise));
    box-shadow: 0 0 0 1px var(--line), 0 6px 14px rgba(0,0,0,.18); transition: transform .22s ease; }
  .hb-fan i img { width: 100%; height: 100%; object-fit: cover; display: block; opacity: 0; transition: opacity .45s ease; }
  .hb-fan i img.in { opacity: 1; }
  .hb-stack.drop .hb-fan i:nth-child(1) { transform: rotate(-24deg) translateX(-36px); } .hb-stack.drop .hb-fan i:nth-child(2) { transform: rotate(22deg) translateX(36px); }
  .hb-fan i:nth-child(1) { transform: rotate(-11deg) translateX(-20px); } .hb-fan i:nth-child(2) { transform: rotate(9deg) translateX(20px); } .hb-fan i:nth-child(3) { z-index: 1; }
  .hb-fan .none { left: 22px; display: grid; place-items: center; color: var(--faint); box-shadow: 0 0 0 1.5px var(--line-2); background: none; border: 0; }
  .hb-fan .none svg { width: 22px; height: 22px; }
  .hb-stack .tx { flex: 1; min-width: 0; display: grid; gap: 4px; padding-right: 30px; }
  .hb-stack .tx b { font-size: 16px; font-weight: 750; letter-spacing: -.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .hb-stack .tx small { color: var(--dim); font-size: 12.5px; }
  .hb-stack .tx em { justify-self: start; margin-top: 6px; display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 11px; border-radius: 13px; font: 700 11.5px -apple-system, system-ui, sans-serif; font-style: normal;
    background: var(--accent); color: var(--accent-ink); }
  .hb-stack .tx em svg { width: 12px; height: 12px; transform: rotate(180deg); }
  .hb-stack .hb-more { top: 12px; right: 12px; background: var(--panel); color: var(--ink); box-shadow: 0 0 0 1px var(--line), 0 2px 8px rgba(0,0,0,.12); }
  .hb-stack:hover .hb-more { opacity: 1; }
  .hb-card.dragging { opacity: .45; }
  .hb-chip { display: inline-block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 18px; height: 18px; padding: 0 7px; border-radius: 9px; background: var(--accent-soft); color: var(--accent-text, var(--ink)); font-size: 11px; font-weight: 700; }
  #hub .hb-backto { display: inline-flex; align-items: center; gap: 6px; height: 30px; margin: 0 0 10px -6px; padding: 0 12px 0 6px; border: 0; border-radius: 15px; background: none; color: var(--dim);
    font: 650 13px -apple-system, system-ui, sans-serif; cursor: pointer; transition: background .12s, color .12s; }
  #hub .hb-backto:hover { background: var(--accent-soft); color: var(--ink); }
  #hub .hb-backto svg { width: 16px; height: 16px; }
  #hub .hb-head .ttl { display: flex; align-items: center; gap: 10px; min-width: 0; }
  #hub .hb-head .ttl .tag { flex: none; width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; background: var(--accent); color: var(--accent-ink); box-shadow: 0 0 18px rgba(198,244,50,.45); }
  #hub .hb-head .ttl .tag svg { width: 17px; height: 17px; }
  #hub .hb-head h2 { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #hub .hb-head .hb-more { position: static; opacity: 1; background: var(--panel); box-shadow: 0 0 0 1px var(--line); color: var(--ink); }
  /* the stack sheets: a live preview of the stack card, then a searchable list that scrolls inside the sheet */
  .hb-dlg.ns { width: min(600px, calc(100vw - 24px)); max-height: min(780px, calc(100dvh - 24px)); display: flex; flex-direction: column; overflow: hidden; padding: 22px 22px 18px; }
  .hb-dlg.ns > * { flex: none; }
  .hb-dlg.ns > .ns-list { flex: 0 1 auto; }
  .hb-dlg.ns.one { width: min(480px, calc(100vw - 24px)); }
  .ns-card { position: relative; display: flex; align-items: center; gap: 18px; min-width: 0; padding: 14px 16px 14px 12px; margin: 2px 0 0; border-radius: 18px;
    background: linear-gradient(120deg, rgba(198,244,50,.16), rgba(198,244,50,.04) 55%, transparent), var(--panel-2);
    box-shadow: 0 0 0 1.5px rgba(198,244,50,.55), 0 8px 24px rgba(0,0,0,.08); transition: box-shadow .35s cubic-bezier(.22,1,.36,1); }
  .ns-card:focus-within { box-shadow: 0 0 0 2px var(--accent), 0 0 24px rgba(198,244,50,.28), 0 8px 24px rgba(0,0,0,.08); }
  .ns-fan i { display: grid; place-items: center; color: var(--faint); }
  .ns-fan i img { position: absolute; inset: 0; }
  .ns-fan i.e:nth-child(1), .ns-fan i.e:nth-child(2) { opacity: .55; }
  .ns-fan i.e:nth-child(3) { background: var(--panel); box-shadow: 0 0 0 1.5px var(--line-2); }
  .ns-fan i svg { width: 22px; height: 22px; }
  .ns-card.spread .hb-fan i:nth-child(1) { transform: rotate(-16deg) translateX(-28px) translateY(-2px); }
  .ns-card.spread .hb-fan i:nth-child(2) { transform: rotate(14deg) translateX(28px) translateY(-2px); }
  .ns-card.spread .hb-fan i:nth-child(3) { transform: translateY(-4px); }
  .ns-id { flex: 1; min-width: 0; display: grid; gap: 5px; }
  .ns-lbl { font-size: 10.5px; font-weight: 800; letter-spacing: .09em; text-transform: uppercase; color: var(--accent-text, var(--dim)); }
  .hb-dlg .ns-in { width: 100%; min-width: 0; height: 46px; padding: 0 13px; border-radius: 12px; border: 1px solid var(--line-2); background: var(--panel); color: var(--ink); font: 700 18px -apple-system, system-ui, sans-serif; letter-spacing: -.01em; }
  .hb-dlg .ns-in::placeholder { color: var(--faint); font-weight: 600; }
  .hb-dlg .ns-in:focus { outline: none; border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); background: var(--panel); }
  .ns-nm { font-size: 19px; font-weight: 750; letter-spacing: -.01em; line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ns-cnt { min-height: 17px; color: var(--dim); font-size: 12.5px; line-height: 1.35; }
  .ns-cnt b { color: var(--ink); font-weight: 700; }
  .hb-dlg .ns-err { margin: 8px 2px 0; } .hb-dlg .ns-err:empty { display: none; }
  .ns-bar { display: flex; align-items: center; gap: 4px; margin: 16px 0 8px; }
  .ns-bar .ns-h { flex: none; margin-right: 6px; font-size: 12px; font-weight: 700; color: var(--dim); }
  .ns-q { position: relative; flex: 1; min-width: 0; margin-right: 4px; }
  .ns-q svg { position: absolute; left: 11px; top: 50%; width: 14px; height: 14px; transform: translateY(-50%); color: var(--faint); pointer-events: none; }
  .ns-q input { width: 100%; height: 36px; padding: 0 12px 0 33px; border-radius: 10px; border: 1px solid var(--line); background: var(--panel-2); color: var(--ink); font-size: 13px; }
  .ns-q input:focus { outline: none; border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); background: var(--panel); }
  .ns-l { flex: none; height: 32px; padding: 0 10px; border: 0; border-radius: 8px; background: none; color: var(--dim); font: 650 12px -apple-system, system-ui, sans-serif; cursor: pointer; white-space: nowrap; transition: background .15s, color .15s; }
  .ns-l:hover { background: var(--hover); color: var(--ink); }
  .ns-l:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .ns-list { min-height: 128px; overflow: auto; overscroll-behavior: contain; display: grid; align-content: start; gap: 2px; padding: 3px; margin: 0 -3px; border-radius: 14px; }
  .ns-list.ns-one { min-height: 0; }
  .ns-row { display: flex; align-items: center; gap: 12px; min-width: 0; padding: 7px 10px 7px 8px; border-radius: 12px; cursor: pointer; user-select: none; outline: none; transition: background .16s ease, box-shadow .16s ease; }
  .ns-row:hover { background: var(--raise); }
  .ns-row[aria-selected="true"] { background: var(--accent-soft); }
  .ns-row:focus-visible { box-shadow: inset 0 0 0 2px var(--accent); }
  .ns-ck { flex: none; width: 20px; height: 20px; border-radius: 6px; display: grid; place-items: center; box-shadow: inset 0 0 0 1.5px var(--line-2); color: var(--accent-ink); transition: background .18s ease, box-shadow .18s ease; }
  .ns-ck svg { width: 13px; height: 13px; opacity: 0; transform: scale(.4); transition: transform .32s cubic-bezier(.34,1.56,.64,1), opacity .15s ease; }
  [aria-selected="true"] > .ns-ck { background: var(--accent); box-shadow: none; }
  [aria-selected="true"] > .ns-ck svg { opacity: 1; transform: none; }
  .ns-th { position: relative; flex: none; width: 34px; height: 42px; border-radius: 8px; overflow: hidden; display: grid; place-items: center; background: linear-gradient(150deg, var(--panel-2), var(--raise)); box-shadow: 0 0 0 1px var(--line); }
  .ns-th img { position: absolute; inset: 0; z-index: 1; width: 100%; height: 100%; object-fit: cover; display: block; }
  .ns-th em { font-style: normal; font-size: 14px; font-weight: 800; color: var(--faint); }
  .ns-th.stk { overflow: visible; margin: 4px 4px 0 0; box-shadow: 0 0 0 1px var(--line), 4px -4px 0 -1px var(--panel-2), 4px -4px 0 0 var(--line-2); }
  .ns-th.stk img { border-radius: 8px; }
  .ns-th.lime { background: var(--accent); color: var(--accent-ink); box-shadow: none; }
  .ns-th.add { background: var(--panel-2); color: var(--ink); box-shadow: 0 0 0 1px var(--line); }
  .ns-th svg { width: 16px; height: 16px; }
  .ns-tx { flex: 1; min-width: 0; display: grid; gap: 1px; }
  .ns-tx b { font-size: 13.5px; font-weight: 650; letter-spacing: -.005em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ns-tx small { font-size: 11.5px; color: var(--faint); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ns-row.miss .ns-tx small { color: var(--warn, #d98a12); }
  .ns-chip { flex: 0 1 auto; min-width: 0; max-width: 42%; display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 9px; border-radius: 11px; background: var(--panel); box-shadow: 0 0 0 1px var(--line); color: var(--dim); font-size: 11px; font-weight: 700; }
  .ns-chip svg { flex: none; width: 12px; height: 12px; }
  .ns-chip span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ns-chip.on { background: var(--accent); color: var(--accent-ink); box-shadow: none; }
  .ns-go-ic { flex: none; width: 16px; height: 16px; color: var(--faint); transform: rotate(180deg); transition: transform .3s cubic-bezier(.22,1,.36,1), color .15s; }
  .ns-row:hover .ns-go-ic, .ns-row:focus-visible .ns-go-ic { color: var(--ink); transform: rotate(180deg) translateX(-3px); }
  .ns-none { padding: 26px 12px; text-align: center; color: var(--dim); font-size: 12.5px; }
  .hb-dlg .ns-acts { align-items: center; flex-wrap: nowrap; margin-top: 12px; padding-top: 14px; border-top: 1px solid var(--line); }
  .ns-tip { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: 4px; color: var(--faint); font-size: 11.5px; white-space: nowrap; overflow: hidden; }
  .ns-tip kbd { font-size: 10.5px; }
  .ns-acts .hb-btn { flex: none; }
  .ns-acts .primary { font-variant-numeric: tabular-nums; }
  @media (max-width: 560px) { .ns-tip { display: none; } .ns-acts { justify-content: flex-end; } .ns-card { gap: 10px; padding: 12px; } .ns-card .ns-fan { transform: scale(.8); margin: -9px -11px; } .ns-chip { max-width: 36%; }
    .hb-dlg .ns-in { height: 42px; font-size: 16px; } .ns-bar .ns-h { display: none; } .hb-dlg.ns { padding: 18px 16px 14px; } }
  @media (max-width: 720px) { #hub .hb-search { display: none; } #hub .hb-top .lbl { display: none; } #hub .hb-top .hb-btn:not(.primary) { padding: 0 10px; } #hub .hb-stacks { grid-template-columns: 1fr; } }
  @media (max-width: 520px) { #hub .hb-top .lbl2 { display: none; } #hub .hb-top .hb-btn.primary { padding: 0 10px; } #hub .hb-top { gap: 6px; padding-right: 12px; }
    #hub .hb-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; } .hb-open { min-width: 0; padding: 0 16px; } #hub .hb-stack { gap: 12px; } }
  @media (prefers-reduced-motion: reduce) { #hub, #hub *, .hb-menu, .hb-menu *, .hb-dlg, .hb-dlg *, .hb-modal, .mk-hub .mk-t, .mk-hub .mk-c { transition: none !important; animation: none !important; } }
  /* the way back from a video to the Hub */
  #hubBack { flex: none; display: inline-flex; align-items: center; gap: 4px; height: 32px; padding: 0 12px 0 7px; border: 1px solid var(--line); border-radius: 9px; background: var(--panel); color: var(--ink); font: 600 13px -apple-system, system-ui, sans-serif; cursor: pointer; transition: background .12s, border-color .12s; }
  #hubBack:hover { background: var(--hover); border-color: var(--line-2); } #hubBack:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
  #hubBack svg { width: 16px; height: 16px; } #hubBack[hidden] { display: none; }
  .hb-warn { margin: 0 0 12px; padding: 10px 12px; border-radius: 10px; background: color-mix(in srgb, #d98a12 14%, var(--panel)); color: var(--ink); font-size: 12.5px; line-height: 1.45; } .hb-warn:empty { display: none; }
  .hb-dlg .cl-hd { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; padding-right: 30px; } .hb-dlg .cl-hd > div { min-width: 0; } .hb-dlg .cl-hd h3 { padding: 0; font-size: 17px; } .hb-dlg .cl-hd p { margin: 2px 0 0; color: var(--dim); font-size: 12.5px; line-height: 1.4; overflow-wrap: anywhere; }
  .hb-dlg .cl-hd img { flex: none; width: 58px; height: 42px; border-radius: 9px; object-fit: contain; background: #0b0b0c; }
  .hb-dlg.cl .ns-q { display: block; margin: 0 0 8px; } .hb-dlg.cl .ns-list { min-height: 160px; max-height: min(430px, 52vh); } .cl-more { padding: 8px 10px; color: var(--faint); font-size: 12px; }
  @media (max-width: 900px) { #hubBack span { display: none; } #hubBack { padding: 0 7px; } }`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  /* the marks: Editor = three clips on a timeline with a playhead; Hub = a grid of projects, one opening */
  const LOGO_EDITOR = `<svg class="mk-ed" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5.4" width="10.5" height="3.7" rx="1.85" fill="currentColor"/><rect x="7.5" y="10.15" width="13.5" height="3.7" rx="1.85" fill="currentColor" opacity=".5"/><rect x="3" y="14.9" width="7.5" height="3.7" rx="1.85" fill="currentColor"/>
    <g class="mk-ph"><path d="M15.6 6V21.2" stroke="var(--accent)" stroke-width="3.8" stroke-linecap="round"/><path d="M15.6 6V21.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M12.6 2.1h6a.9.9 0 0 1 .9.9v2.2l-3.9 2.9-3.9-2.9V3a.9.9 0 0 1 .9-.9z" fill="currentColor" stroke="var(--accent)" stroke-width="1.2" stroke-linejoin="round"/></g></svg>`;
  // Hub: three project tiles and a fourth card lifting out of the grid, cut out from the tile behind it (--mk-bg) so it reads at 19px
  const LOGO_HUB = `<svg class="mk-hub" viewBox="0 0 24 24" aria-hidden="true"><rect class="mk-t" x="3" y="3" width="8" height="8" rx="2.4" fill="currentColor"/><rect class="mk-t" x="13" y="3" width="8" height="8" rx="2.4" fill="currentColor" opacity=".5"/><rect class="mk-t" x="3" y="13" width="8" height="8" rx="2.4" fill="currentColor" opacity=".5"/>
    <g class="mk-c"><rect x="12.2" y="12.2" width="9.6" height="9.6" rx="2.8" fill="currentColor" stroke="var(--mk-bg, var(--accent))" stroke-width="1.7" paint-order="stroke"/><path d="M15.7 14.8v4.4l3.6-2.2z" fill="var(--mk-bg, var(--accent))" stroke="var(--mk-bg, var(--accent))" stroke-width=".7" stroke-linejoin="round"/></g></svg>`;
  window.CutnoteMarks = { LOGO_EDITOR, LOGO_HUB };
  const I = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"><path d="M7 4.8v14.4L18.6 12z"/></svg>',
    chev: '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5 6 7.5l3-3"/></svg>',
    check: '<svg class="ck" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    cos: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M10 13.5l4 2-4 2z" fill="currentColor"/></svg>',
    link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/></svg>',
    dots: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
    folder: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/></svg>',
    open: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 01-2 2H6a2 2 0 01-2-2V8a2 2 0 012-2h4"/></svg>',
    pen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
    minus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M8 12h8"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M9 7V4h6v3"/></svg>',
    stack: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3.5l8.5 4.3L12 12 3.5 7.8z"/><path d="M3.5 12l8.5 4.3 8.5-4.3" stroke-linecap="round"/><path d="M3.5 16.2l8.5 4.3 8.5-4.3" stroke-linecap="round"/></svg>',
    upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4M7 9l5-5 5 5M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2"/></svg>',
  };
  const api = async (body) => {
    const r = await fetch("/api/hub", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.assign({ page: PAGE }, body)) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "Something went wrong"); return j;
  };
  const say = m => (typeof toast === "function" ? toast(m) : null);

  /* ---------- header: "Cutnote Editor" with a menu to the Hub ---------- */
  const brand = document.querySelector("header .brand");
  const brandHTML = (hubSide, ids) => `<button type="button" class="brandBtn"${ids ? ' id="brandBtn"' : ""} aria-haspopup="true" aria-expanded="false"><span class="logo mk${hubSide ? " dark" : ""}">${hubSide ? LOGO_HUB : LOGO_EDITOR}</span><b>Cutnote <span>${hubSide ? "Hub" : "Editor"}</span></b>${I.chev}</button>
    <div class="brandPop"${ids ? ' id="brandPop"' : ""} role="menu">
      <button type="button" role="menuitem" data-go="editor" aria-current="${!hubSide}"><span class="tile mk">${LOGO_EDITOR}</span><span><b>Cutnote Editor</b><small>Review, cut and build this project</small></span>${I.check}</button>
      <button type="button" role="menuitem" data-go="hub" aria-current="${hubSide}"><span class="tile dark mk">${LOGO_HUB}</span><span><b>Cutnote Hub</b><small>All your projects: open, rename, create</small></span>${I.check}</button>
    </div>`;
  brand.innerHTML = brandHTML(false, true);
  const title = document.createElement("h1"); title.id = "title"; title.textContent = (typeof S !== "undefined" && S.info && (S.info.name || S.info.video)) || "";
  title.title = "Open Cutnote Hub to switch project"; title.style.cursor = "pointer"; title.onclick = () => H.show(true);
  const oldTitle = document.getElementById("title"); if (oldTitle && oldTitle !== title) oldTitle.remove();
  brand.after(title);
  if (!brand.nextElementSibling || !brand.nextElementSibling.matches(".div")) { const dv = document.createElement("span"); dv.className = "div"; dv.setAttribute("aria-hidden", "true"); brand.after(dv); }   // brand | project | version, one divider between each
  // one click back to the Hub, where you left it
  const backBtn = document.createElement("button"); backBtn.type = "button"; backBtn.id = "hubBack"; backBtn.innerHTML = `${I.back}<span>Back</span>`;
  backBtn.dataset.tip = "Back to all your videos in Cutnote Hub"; backBtn.setAttribute("aria-label", "Back to Cutnote Hub"); backBtn.onclick = () => H.show(true); title.before(backBtn);
  // only when there is something to go back to: a project opened in a tab of its own (or straight from a link) never had the Hub before it
  const cameFromHub = on => { try { if (on) sessionStorage.setItem("cutnote:washub", "1"); return sessionStorage.getItem("cutnote:washub") === "1"; } catch { return true; } };
  backBtn.hidden = !cameFromHub();
  // hover reveals the Editor / Hub menu; picking one switches with the Hub's fade
  function brandMenu(el) {
    let t = 0; const btn = el.querySelector(".brandBtn"), set = on => { el.classList.toggle("open", on); btn.setAttribute("aria-expanded", String(on)); };
    el.addEventListener("mouseenter", () => { clearTimeout(t); t = setTimeout(() => set(true), 80); });
    el.addEventListener("mouseleave", () => { clearTimeout(t); t = setTimeout(() => set(false), 220); });
    btn.addEventListener("click", () => set(!el.classList.contains("open")));
    document.addEventListener("pointerdown", e => { if (!el.contains(e.target)) set(false); });
    el.querySelector(".brandPop").addEventListener("click", e => { const b = e.target.closest("[data-go]"); if (!b) return; clearTimeout(t); set(false); H.show(b.dataset.go === "hub"); });
    return set;
  }
  brandMenu(brand);

  /* ---------- the Hub screen ---------- */
  document.body.insertAdjacentHTML("beforeend", `<section id="hub" aria-label="Cutnote Hub" aria-hidden="true">
    <div class="hb-top">
      <div class="brand" data-hbrand>${brandHTML(true)}</div>
      <span class="sp"></span>
      <label class="hb-search">${I.search}<input type="search" placeholder="Search projects" aria-label="Search projects" data-q></label>
      <button type="button" class="hb-btn" data-a="roots" title="Folders the Hub watches for projects">${I.folder}<span class="lbl">Folders</span></button>
      <button type="button" class="hb-btn" data-a="newstack" title="Group projects into a stack">${I.stack}<span class="lbl">New stack</span></button>
      <button type="button" class="hb-btn primary" data-a="new" aria-label="New project" title="Make a new project">${I.plus}<span class="lbl2">New project</span></button>
    </div>
    <div class="hb-main"><div class="hb-view" data-view><div class="hb-head"><div class="hb-hl"><div data-back></div><div class="ttl" data-ttl><h2>Projects</h2></div><p><span data-sub>Loading…</span> · <a href="#" data-a="tour" style="color:inherit;text-underline-offset:3px">Take the tour</a></p></div>
      <div class="hb-sort" role="tablist" aria-label="Sort"><i class="hb-pill still" aria-hidden="true"></i><button type="button" role="tab" data-sort="opened" title="The ones you opened last come first">Recent</button><button type="button" role="tab" data-sort="changed" title="The ones you edited last come first">Last edited</button><button type="button" role="tab" data-sort="made" title="Newest videos first. Opening or editing one never moves it">Newest</button><button type="button" role="tab" data-sort="name" title="A to Z. Opening one never moves it">Name</button></div></div>
      <div class="hb-stw"><i class="hb-stpill still" aria-hidden="true"></i><div class="hb-stages" data-stages role="group" aria-label="Filter by stage" hidden></div></div>
      <div data-stacks><div class="hb-sec" data-ssec hidden>Stacks<span></span></div><div class="hb-stacks" data-sgrid hidden></div></div><div data-psec></div>
      <div class="hb-grid" data-grid></div></div></div>
  </section>`);
  brandMenu($("#hub [data-hbrand]"));
  const hub = $("#hub"), grid = hub.querySelector("[data-grid]"), view = hub.querySelector("[data-view]");
  const H = (window.CutnoteHub = { data: null, q: "", stage: "", stack: null, sort: (() => { try { return localStorage.getItem("cutnote:hubsort") || "opened"; } catch { return "opened"; } })() });
  const sortEl = hub.querySelector(".hb-sort"), pillEl = sortEl.querySelector(".hb-pill");
  const mo = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const EASE = "cubic-bezier(.22,1,.36,1)";
  // the sort pill sits under the picked option; it slides (transform + width) when the pick changes
  const pill = () => { const b = sortEl.querySelector("button.on"); if (!b || !b.offsetWidth) return; pillEl.style.width = b.offsetWidth + "px"; pillEl.style.transform = `translateX(${b.offsetLeft}px)`; };
  const setSort = () => sortEl.querySelectorAll("[data-sort]").forEach(b => { const on = b.dataset.sort === H.sort; b.classList.toggle("on", on); b.setAttribute("aria-selected", String(on)); });
  setSort(); pill(); requestAnimationFrame(() => requestAnimationFrame(() => pillEl.classList.remove("still")));
  new ResizeObserver(() => { pillEl.classList.add("still"); pill(); requestAnimationFrame(() => pillEl.classList.remove("still")); }).observe(sortEl);

  const toured = () => { try { return localStorage.getItem("cutnote:hubtour") === "done"; } catch { return true; } };
  // opening paints what's already known first, then refreshes in place: no blank frame, no repainting flash
  let showN = 0, entered = false, openings = Promise.resolve();
  const boot = window.CutnoteBoot || { show() {}, set() {}, hide() {} };
  const zzz = ms => new Promise(r => setTimeout(r, ms));
  const mainEl = hub.querySelector(".hb-main");
  // only what's on screen moves: with hundreds of videos the rest would cost frames nobody sees
  const seen = r => r.width > 0 && r.bottom > -60 && r.top < innerHeight + 60;
  const cardsIn = () => [...hub.querySelectorAll("[data-sgrid] > *, [data-grid] > *")].map(el => ({ el, r: el.getBoundingClientRect() })).filter(x => seen(x.r));
  // the first look: the heading settles, then the cards come up behind it
  const staggerIn = () => { if (mo()) return;
    hub.querySelectorAll(".hb-head, .hb-stw").forEach((el, i) => el.animate([{ opacity: 0, transform: "translateY(8px)", offset: 0 }], { duration: 260, delay: i * 30, easing: EASE, fill: "backwards" }));
    cardsIn().slice(0, 28).forEach(({ el }, i) => el.animate([{ opacity: 0, transform: "translateY(16px)", offset: 0 }], { duration: 320, delay: 50 + i * 14, easing: EASE, fill: "backwards" })); };
  // the pictures on screen, up to a limit, with the bar following how many have arrived
  async function picturesIn(ms) {
    const until = performance.now() + ms, ims = cardsIn().flatMap(({ el }) => [...el.querySelectorAll("img")]);
    const n = H.data ? H.data.projects.length : 0, text = n ? `${n} video${n === 1 ? "" : "s"}` : "";
    for (;;) {
      const left = ims.filter(i => i.isConnected && !i.complete).length;
      boot.set(ims.length ? .5 + .5 * (1 - left / ims.length) : 1, text);
      if (!left || performance.now() > until) return;
      await zzz(50);
    }
  }
  // the loading screen's mark flies to the logo in the corner while the Hub comes up behind it
  function landMark() {
    const m = document.querySelector("#boot .mark"), to = hub.querySelector("[data-hbrand] .logo"); if (!m || !to || mo()) return;
    const a = m.getBoundingClientRect(), b = to.getBoundingClientRect(); if (!a.width || !b.width) return;
    const g = m.cloneNode(true); g.className = "hb-fly"; Object.assign(g.style, { position: "fixed", zIndex: 501, left: a.left + "px", top: a.top + "px", width: a.width + "px", height: a.height + "px", borderRadius: "23px", background: "#16171a", transformOrigin: "0 0", pointerEvents: "none" });
    const css = getComputedStyle(m.firstElementChild); [...g.children].forEach((c, i) => { const s = getComputedStyle(m.children[i]); Object.assign(c.style, { position: "absolute", left: "17px", top: "17px", width: "19px", height: "19px", borderRadius: "6px", background: css.backgroundColor, opacity: s.opacity, transform: s.transform }); });
    document.body.appendChild(g); m.style.visibility = "hidden";
    g.animate([{ transform: "none", opacity: 1 }, { opacity: 1, offset: .8 }, { transform: `translate(${b.left - a.left}px, ${b.top - a.top}px) scale(${b.width / a.width})`, opacity: 0 }], { duration: 620, easing: "cubic-bezier(.6,0,.15,1)", fill: "forwards" })
      .finished.catch(() => {}).then(() => { g.remove(); m.style.visibility = ""; });
  }
  async function firstOpen(n) {
    const t0 = performance.now(), mine = boot.show("hub", {}, document.documentElement.classList.contains("booting"));
    try { await fill(n, t0, mine); } finally { boot.hide(mine); }   // whatever goes wrong, the loading screen doesn't stay
  }
  // opening a video reloads the page: the stack, stage and search you were in are kept for this tab, so Back lands there
  let placed = "";
  const keepPlace = () => { const v = JSON.stringify({ stack: H.stack, stage: H.stage, q: H.q }); if (v === placed) return; placed = v; try { sessionStorage.setItem("cutnote:hubat", v); } catch {} };
  const lastPlace = () => { try { const x = JSON.parse(sessionStorage.getItem("cutnote:hubat") || "{}"); H.stack = typeof x.stack === "string" ? x.stack : null; H.stage = typeof x.stage === "string" ? x.stage : ""; H.q = typeof x.q === "string" ? x.q : ""; hub.querySelector("[data-q]").value = H.q; } catch {} };
  lastPlace();   // before anything can draw the list: hovering Back loads it ahead of the click
  async function fill(n, t0, mine) {
    if (!H.data) {   // the last known list opens the Hub at once; the fresh one lands in place behind it
      boot.set(.2);
      try { const r = await fetch("/api/hub?last=1&page=" + PAGE, { cache: "no-store", signal: AbortSignal.timeout(8000) }); if (r.ok) H.data = await r.json(); } catch {}
      if (!H.data || H.data.stale) { const l = load(); if (!H.data) await l; }
    } else load();
    if (n !== showN) return;
    boot.set(.5);
    paint({ flip: false, enter: false }); document.body.classList.add("hub-on"); pill(); stPill(true);
    await picturesIn(1600);
    await zzz(mo() ? 0 : Math.max(0, 650 - (performance.now() - t0)));   // long enough to read as one movement, not a flicker
    if (n !== showN) return;
    entered = true; H.openedAt = performance.now() + 500;
    landMark(); boot.hide(mine); staggerIn();
  }
  // Going to the Hub closes the project: it can be deleted, and opening it again is instant because the page keeps it ready.
  // Once its folder is gone there's nothing to go back to
  const nothingOpen = () => { if (H.left) return true; if (!H.data || !entered) return false; const p = H.data.projects.find(p => p.loaded); return !p || !p.exists; };
  // ...and nothing it was playing carries on: the video, a clip in the Footage sidebar, a sound effect or a track being tried out
  const quiet = () => {
    try { if (typeof pause === "function" && S.player) pause(); } catch {}
    if (window.FootageBar && FootageBar.quiet) FootageBar.quiet();
    if (window.SfxDrawer && SfxDrawer.stop) SfxDrawer.stop();
    if (window.MusicDrawer && MusicDrawer.stop) MusicDrawer.stop();
    if (typeof SFXA !== "undefined") for (const a of SFXA.values()) a.pause();
    document.querySelectorAll("video, audio").forEach(v => { if (!v.paused && !v.closest("#hub, .hb-modal")) v.pause(); });
  };
  // one that was still loading when the Hub opened doesn't start behind it
  document.addEventListener("play", e => { if (document.body.classList.contains("hub-on") && e.target.closest && !e.target.closest("#hub, .hb-modal")) e.target.pause(); }, true);
  H.show = (on, noTour) => {
    if (!on && document.body.classList.contains("hub-on") && nothingOpen()) { if (location.hash !== "#hub") history.replaceState(null, "", "#hub"); closeMenu(); return say("No video is open: pick one"); }
    const n = ++showN; closeMenu();
    setTimeout(() => window.CutnoteAsk && CutnoteAsk(), 0);
    hub.setAttribute("aria-hidden", String(!on));
    if (!on) { if (boot.kind === "hub") boot.hide(); document.body.classList.remove("hub-on"); if (location.hash === "#hub") history.replaceState(null, "", location.pathname + location.search); if (typeof openMain === "function" && typeof S !== "undefined" && S.info) openMain(); return; }
    const hh = document.querySelector("body > header, header"); if (hh && hh.offsetHeight) hub.querySelector(".hb-top").style.height = hh.offsetHeight + "px";
    quiet(); backBtn.hidden = !cameFromHub(true);
    if (location.hash !== "#hub") history.replaceState(null, "", "#hub");
    if (!entered) { openings = firstOpen(n); if (!noTour && !toured() && !tourEl) openings.then(() => n === showN && H.tour(false)); return; }
    let shown = false;
    const reveal = () => {
      if (shown || n !== showN) return; shown = true;
      if (H.data) paint({ flip: false, enter: false });
      document.body.classList.add("hub-on"); H.openedAt = performance.now(); pill();
      const lg = hub.querySelector("[data-hbrand] .logo"); if (lg && !mo()) { lg.classList.add("mk-play"); setTimeout(() => lg.classList.remove("mk-play"), 620); }
    };
    if (H.data) { reveal(); load(); }   // what we know now, then a quiet refresh
    else { const t = setTimeout(reveal, 450); load().then(() => { clearTimeout(t); reveal(); }); }   // first time: wait (briefly) for the list so it opens full
    if (!noTour && !toured() && !tourEl) H.tour(false);   // the first visit offers the tour
  };
  // warm the list when someone heads for the Hub, so it opens already painted
  const warm = () => { if (!H.data && !loading) load(); };
  brand.addEventListener("pointerenter", warm); backBtn.addEventListener("pointerenter", warm); title.addEventListener("pointerenter", warm);
  let loading = null; const saving = new Map();
  function load(fresh) {
    if (loading) return fresh ? loading.then(() => load()) : loading;   // fresh: a change was just saved, so read again after any fetch in flight
    loading = (async () => {
      try { H.data = await fetch("/api/hub?page=" + PAGE, { cache: "no-store" }).then(r => r.json()); } catch { hub.querySelector("[data-sub]").textContent = "Couldn't load your projects. Is Cutnote still running? Reload to try again"; return; }
      for (const [id, s] of saving) { const p = proj(id); if (p) p.stage = s; }   // a stage picked a moment ago wins over a list read before it was saved
      paint();
    })().finally(() => { loading = null; });
    return loading;
  }
  const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }), DAYY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });   // made once: making one per card was the slowest part of drawing the list
  const ago = iso => {
    if (!iso) return ""; const s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 60) return "just now"; if (s < 3600) return Math.round(s / 60) + " min ago"; if (s < 86400) return Math.round(s / 3600) + " h ago";
    if (s < 86400 * 7) return Math.round(s / 86400) + (Math.round(s / 86400) === 1 ? " day ago" : " days ago");
    const d = new Date(iso); return isNaN(d) ? "" : (d.getFullYear() === new Date().getFullYear() ? DAY : DAYY).format(d);
  };
  // "in Other Videos" style: the folder it sits in, full path on hover
  const where = path => { const parts = path.split(/[\\/]/).filter(Boolean); return parts.length > 1 ? "in " + parts[parts.length - 2] : path; };
  const stackOf = id => ((H.data && H.data.stacks) || []).find(k => k.id === id);
  const kidsOf = id => ((H.data && H.data.stacks) || []).filter(k => (k.parent || null) === (id || null));
  // a stack and every stack inside it, and all the projects in them
  const deep = k => { const out = [k]; for (let i = 0; i < out.length; i++) out.push(...kidsOf(out[i].id).filter(x => !out.includes(x))); return out; };
  const deepIds = k => deep(k).flatMap(x => x.ids);
  const trail = k => { const out = []; for (let x = k; x && !out.includes(x); x = stackOf(x.parent)) out.unshift(x); return out.map(x => x.name).join(" › "); };
  const upId = () => { const k = H.stack && stackOf(H.stack); return (k && k.parent) || null; };
  const NOSTAGE = "none";
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const thumb = p => `/api/hub/thumb?id=${p.id}&v=${encodeURIComponent(p.thumb || p.changed || "")}`;
  const pic = p => `<img alt="" loading="lazy" draggable="false" src="${thumb(p)}" onload="this.classList.add('in')" data-pic="${p.id}" onerror="CutnoteHub.noPic(this)">`;   // fades in once it has loaded
  // nothing to show for this one: a stack picks another for its cover
  let repic = 0;
  H.noPic = im => { const p = H.data && proj(im.dataset.pic); im.remove(); if (!p || p.pic === false) return; p.pic = false; clearTimeout(repic); repic = setTimeout(() => paint(), 120); };
  const initial = p => esc((p.name.match(/[A-Za-z0-9]/) || ["•"])[0].toUpperCase());
  const setH = (el, html) => { if (el._h !== html) { el._h = html; el.innerHTML = html; } };
  // keyed repaint: unchanged cards stay put (no reload, no flash), changed ones are patched in place (same element, same
  // loaded pictures, same focus), and everything that moves glides from where it was (FLIP)
  const tpl = document.createElement("template");
  function morph(o, n) {
    for (const a of [...o.attributes]) if (!n.hasAttribute(a.name)) o.removeAttribute(a.name);
    for (const a of n.attributes) if (o.getAttribute(a.name) !== a.value) o.setAttribute(a.name, a.value);
    const oc = [...o.childNodes], nc = [...n.childNodes];
    if (oc.length !== nc.length) { o.replaceChildren(...nc); return; }
    oc.forEach((x, i) => {
      const y = nc[i];
      if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName) x.replaceWith(y);
      else if (x.nodeType === 3) { if (x.data !== y.data) x.data = y.data; }
      else if (x.nodeType === 1 && x.outerHTML !== y.outerHTML) { if (x.tagName === "IMG") { if (x.getAttribute("src") !== y.getAttribute("src")) x.replaceWith(y); } else morph(x, y); }
    });
  }
  function sync(box, items, how) {
    const old = new Map(), pool = box._pool || (box._pool = new Map());   // cards a filter took away are kept, pictures and all, so clearing it is instant
    for (const c of [...box.children]) { if (c.dataset.k) old.set(c.dataset.k, c); else c.remove(); }
    const before = new Map(); if (how.flip || how.exit) old.forEach((c, k) => before.set(k, c.getBoundingClientRect()));
    const act = document.activeElement;
    const next = items.map(([k, html]) => {
      const o = old.get(k) || pool.get(k); pool.delete(k);
      if (o && o._h === html) { old.delete(k); return o; }
      tpl.innerHTML = html.trim(); const n = tpl.content.firstElementChild; n.dataset.k = k;
      if (o) { morph(o, n); o._h = html; old.delete(k); return o; }
      n._h = html; return n;
    });
    const gone = []; old.forEach((c, k) => { const r = before.get(k); if (how.exit && r && seen(r) && gone.length < 24) gone.push([c.cloneNode(true), r]); c.remove(); c.style.visibility = ""; pool.set(k, c); });
    if (pool.size > 1500) pool.clear();
    if (gone.length) leave(gone);
    next.forEach((n, i) => { if (box.children[i] !== n) box.insertBefore(n, box.children[i] || null); });
    if (act && act !== document.activeElement && act.isConnected) act.focus({ preventScroll: true });
    if (!how.flip && !how.enter) return;
    let fresh = 0;
    if (how.flip) next.forEach(n => { if (n._flip) { n._flip.cancel(); n._flip = null; } });
    const far = innerHeight * .7, near = v => Math.round(Math.max(-far, Math.min(far, v)));   // something from far down the page only travels the last stretch
    next.map(n => [n, before.get(n.dataset.k), n.getBoundingClientRect()]).forEach(([n, a, b]) => {   // measure everything, then move it
      if (!seen(b) && !(a && seen(a))) return;
      if (a && how.flip) {
        const dx = Math.round(a.left - b.left), dy = near(a.top - b.top);
        if (dx || dy) { const f = n._flip = n.animate([{ transform: `translate(${dx}px, ${dy}px)`, offset: 0 }], { duration: 300, easing: EASE }); f.onfinish = () => { if (n._flip === f) n._flip = null; }; }
      } else if (!a && how.enter) n.animate([{ opacity: 0, transform: "translateY(10px)", offset: 0 }], { duration: 240, delay: how.stagger ? Math.min(fresh++, 16) * 10 : 0, easing: EASE, fill: "backwards" });
    });
  }
  // a still layer over the list, for things on their way out
  function ghostLayer() {
    const mr = mainEl.getBoundingClientRect(), w = document.createElement("div");
    w.className = "hb-ghost"; w.inert = true; w.setAttribute("aria-hidden", "true"); w._r = mr;
    Object.assign(w.style, { left: mr.left + "px", top: mr.top + "px", width: mr.width + "px", height: mr.height + "px" });
    hub.appendChild(w); return w;
  }
  const bare = el => { [el, ...el.querySelectorAll("*")].forEach(x => { for (const at of [...x.attributes]) if ((at.name.startsWith("data-") && at.name !== "data-st") || at.name === "id" || at.name === "tabindex" || at.name === "onload") x.removeAttribute(at.name); }); return el; };
  function leave(gone) {
    const w = ghostLayer();
    Promise.allSettled(gone.map(([c, r]) => {
      bare(c); Object.assign(c.style, { position: "absolute", margin: 0, left: r.left - w._r.left + "px", top: r.top - w._r.top + "px", width: r.width + "px", height: r.height + "px" }); w.appendChild(c);
      return c.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(.97)" }], { duration: 140, easing: "ease-out", fill: "forwards" }).finished;
    })).then(() => w.remove());
  }
  // a stack takes something in: its card swells and settles
  const gulp = el => { if (el && !mo()) el.animate([{ scale: 1 }, { scale: 1.02, offset: .35 }, { scale: 1 }], { duration: 260, easing: "ease-in-out" }); };
  function flyInto(from, to) {
    if (mo() || !from || !to) return;
    const a = from.getBoundingClientRect(), t = (to.querySelector(".hb-fan") || to).getBoundingClientRect(); if (!seen(a) || !seen(t)) return;
    const w = ghostLayer(), c = bare(from.cloneNode(true)); c.classList.remove("dragging"); from.style.visibility = "hidden";
    Object.assign(c.style, { position: "absolute", margin: 0, left: a.left - w._r.left + "px", top: a.top - w._r.top + "px", width: a.width + "px", height: a.height + "px" }); w.appendChild(c);
    c.animate([{ transform: "none", opacity: 1 }, { opacity: 1, offset: .7 }, { transform: `translate(${t.left + t.width / 2 - a.left - a.width / 2}px, ${t.top + t.height / 2 - a.top - a.height / 2}px) rotate(-8deg) scale(${Math.min(.4, 70 / a.width)})`, opacity: 0 }], { duration: 460, easing: "cubic-bezier(.5,0,.2,1)", fill: "forwards" })
      .finished.catch(() => {}).then(() => { w.remove(); gulp(to); });
    setTimeout(() => { from.style.visibility = ""; }, 1500);   // if the move didn't save, the card is back
  }
  // the dark pill sits under the picked stage and slides to the next one; the counts run up or down to their new number
  const stPillEl = hub.querySelector(".hb-stpill"), counts = new Map();
  function stPill(still) {
    const b = hub.querySelector(".hb-st.on"); if (!b || !b.offsetWidth) return;
    if (still) stPillEl.classList.add("still");
    stPillEl.style.width = b.offsetWidth + "px"; stPillEl.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`;
    if (still) requestAnimationFrame(() => requestAnimationFrame(() => stPillEl.classList.remove("still")));
  }
  function runCounts(move) {
    hub.querySelectorAll(".hb-st b[data-n]").forEach(b => {
      const k = b.parentNode.dataset.st, to = +b.dataset.n, from = counts.get(k); counts.set(k, to);
      if (!move || from == null || from === to) { if (from !== to || !b._run) b.textContent = to; return; }
      const t0 = performance.now(), id = (b._run = {});
      b.style.minWidth = String(Math.max(from, to)).length + "ch";
      (function step(t) { if (b._run !== id || !b.isConnected) return; const x = Math.min(1, Math.max(0, (t - t0) / 240)), e = 1 - (1 - x) ** 3; b.textContent = Math.round(from + (to - from) * e); if (x < 1) requestAnimationFrame(step); else { b._run = null; b.style.minWidth = ""; stPill(); } })(t0);
    });
  }
  new ResizeObserver(() => stPill(true)).observe(hub.querySelector("[data-stages]"));
  function paint(how) {
    const d = H.data; if (!d) return;
    const vis = document.body.classList.contains("hub-on") && !mo();
    how = Object.assign({ flip: true, enter: true }, how); how.flip = how.flip && vis; how.enter = how.enter && vis; how.exit = !!how.exit && vis;
    d.stacks = d.stacks || [];
    if (H.stack && !stackOf(H.stack)) H.stack = null;   // it was deleted
    const K = H.stack && stackOf(H.stack);
    const q = H.q.toLowerCase();
    // each level shows its stacks plus the projects loose in it; a search or a stage filter looks inside every stack below it
    const inK = K && new Set(deepIds(K)), scope = (K ? d.projects.filter(p => inK.has(p.id)) : d.projects).filter(p => !q || (p.name + " " + p.path).toLowerCase().includes(q));
    const staged = H.staged = H.staged || d.projects.some(p => p.stage); if (!staged) H.stage = "";   // once stages are in use, clearing the last one keeps the dropdown
    const flat = !!(q || H.stage);
    let ps = flat ? scope.filter(p => !H.stage || (p.stage || NOSTAGE) === H.stage) : scope.filter(p => (p.stack || null) === (K ? K.id : null));
    const stEl = hub.querySelector("[data-stages]"); stEl.hidden = !staged;
    const nAt = s => scope.filter(p => (p.stage || NOSTAGE) === s).length;
    const chip = (s, label, n) => ["st:" + s, `<button type="button" class="hb-st${H.stage === s ? " on" : ""}" data-a="stage" data-st="${esc(s)}" aria-pressed="${H.stage === s}"${n || !s || H.stage === s ? "" : " disabled"}>${s ? `<i class="hb-dot${s === NOSTAGE ? " none" : ""}" data-st="${esc(s)}"></i>` : ""}${esc(label)}<b data-n="${n}">${n}</b></button>`];
    if (staged) sync(stEl, [chip("", "All", scope.length), ...(d.stages || []).map(s => chip(s, s, nAt(s))), ...(nAt(NOSTAGE) || H.stage === NOSTAGE ? [chip(NOSTAGE, "No stage", nAt(NOSTAGE))] : [])], { flip: false, enter: false });
    if (staged) { stPill(!vis); runCounts(vis); }
    const key = p => (H.sort === "changed" ? p.changed : H.sort === "made" ? p.made : [p.opened, p.changed].filter(Boolean).sort().pop()) || "";
    // Newest goes by the day the folder was made, so it only changes when there's a new video. Only Recent puts the open one first
    const byName = (a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.id.localeCompare(b.id);
    ps.sort((a, b) => (H.sort === "opened" ? b.current - a.current : 0) || (H.sort === "name" ? 0 : String(key(b)).localeCompare(String(key(a)))) || byName(a, b));
    setH(hub.querySelector("[data-back]"), K ? `<button type="button" class="hb-backto" data-a="unstack">${I.back}${esc(K.parent && stackOf(K.parent) ? stackOf(K.parent).name : "All projects")}</button>` : "");
    setH(hub.querySelector("[data-ttl]"), K ? `<span class="tag">${I.stack}</span><h2 title="${esc(K.name)}">${esc(K.name)}</h2><button type="button" class="hb-more" data-a="smore" data-s="${esc(K.id)}" aria-label="More for this stack" aria-expanded="false">${I.dots}</button>` : `<h2>Projects</h2>`);
    hub.querySelector("[data-sub]").textContent = K ? (inK.size ? `${plural(inK.size, "project")} in this stack` : "Nothing in this stack yet") + (K.folders && K.folders.length ? ` · fills itself from ${K.folders.map(f => f.split(/[\\/]/).filter(Boolean).pop()).join(", ")}` : "")
      : d.projects.length ? `${plural(d.projects.length, "project")} on this computer` + (d.stacks.length ? ` · ${plural(d.stacks.length, "stack")}` : "") : "No projects yet";
    const ks = H.stage ? [] : q ? (K ? deep(K).slice(1) : d.stacks).filter(k => k.name.toLowerCase().includes(q)) : kidsOf(K && K.id);
    ks.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const fan = k => {
      const ids = deepIds(k).map(proj).filter(p => p && p.exists).sort((a, b) => (b.pic !== false) - (a.pic !== false)).slice(0, 3);
      if (!ids.length) return `<span class="hb-fan"><i class="none">${I.stack}</i></span>`;
      const pics = ids.map(p => `<i>${pic(p)}</i>`);
      while (pics.length < 3) pics.unshift(`<i></i>`);   // the front tile is always a real picture
      return `<span class="hb-fan">${pics.join("")}</span>`;
    };
    const ssec = hub.querySelector("[data-ssec]"), sgrid = hub.querySelector("[data-sgrid]");
    ssec.hidden = sgrid.hidden = !ks.length; ssec.querySelector("span").textContent = ks.length;
    sync(sgrid, ks.map(k => ["s:" + k.id,
      `<div class="hb-stack" data-s="${esc(k.id)}" role="button" tabindex="0" draggable="true" aria-label="Open the stack ${esc(k.name)}">${fan(k)}
        <span class="tx"><b title="${esc(k.name)}">${esc(k.name)}</b><small>${deepIds(k).length ? plural(deepIds(k).length, "project") + (kidsOf(k.id).length ? ` · ${plural(kidsOf(k.id).length, "stack")}` : "") : "Empty: drag projects onto it"}</small><em>Open stack${I.back}</em></span>
        <button type="button" class="hb-more" data-a="smore" data-s="${esc(k.id)}" aria-label="More for ${esc(k.name)}" aria-expanded="false">${I.dots}</button></div>`]), how);
    setH(hub.querySelector("[data-psec]"), ks.length && ps.length ? `<div class="hb-sec">Projects<span>${ps.length}</span></div>` : "");
    const card = p => {
      const meta = [];
      if (p.open) meta.push(`<span class="open">${p.open} open note${p.open === 1 ? "" : "s"}</span>`);
      if (p.versions) meta.push(`<span>${p.versions} version${p.versions === 1 ? "" : "s"}</span>`);
      else if (p.videos != null) meta.push(`<span>${p.videos ? `${p.videos} video${p.videos === 1 ? "" : "s"}` : "No footage yet"}</span>`);
      if (p.changed) meta.push(`<span>Edited ${ago(p.changed)}</span>`);
      if (staged && canStage() && p.exists) meta.unshift(`<button type="button" class="hb-stg${p.stage ? "" : " un"}" data-a="setstage" title="Move it to another stage" aria-label="Stage: ${esc(p.stage || "none")}. Change it" aria-haspopup="menu" aria-expanded="false"><i class="hb-dot${p.stage ? "" : " none"}" data-st="${esc(p.stage || NOSTAGE)}"></i>${esc(p.stage || "No stage")}${I.chev}</button>`);
      else if (p.stage) meta.unshift(`<span class="hb-stg"><i class="hb-dot" data-st="${esc(p.stage)}"></i>${esc(p.stage)}</span>`);
      if (flat && p.stack && p.stack !== H.stack && stackOf(p.stack)) meta.unshift(`<span class="hb-chip" title="In ${esc(trail(stackOf(p.stack)))}">${esc(stackOf(p.stack).name)}</span>`);
      return `<div class="hb-card${p.current ? " cur" : ""}${p.exists ? "" : " missing"}" data-id="${p.id}" role="button" tabindex="0" draggable="true" aria-label="Open ${esc(p.name)}">
        <div class="hb-pic"><span class="ph">${initial(p)}</span>${p.exists && p.pic !== false ? pic(p) : ""}
          ${p.current ? `<span class="hb-badge cur">Open now</span>` : p.exists ? "" : `<span class="hb-badge miss">Folder missing</span>`}
          ${p.exists ? `<button type="button" class="hb-play" data-a="play" title="Watch it here" aria-label="Watch ${esc(p.name)}">${I.play}</button>` : ""}
          <button type="button" class="hb-more" data-a="more" aria-label="More for ${esc(p.name)}" aria-expanded="false">${I.dots}</button>
          <a class="hb-cos${p.content ? " linked" : ""}" data-a="cos" href="${esc(p.content || H.data.contentHome)}" target="_blank" rel="noopener" title="${p.content ? "Open it in Content OS" : "Open Content OS (not linked yet: ⋯ › More › Link to Content OS)"}" aria-label="${p.content ? "Open in Content OS" : "Open Content OS"}">${I.cos}</a>
          ${p.exists ? `<span class="hb-open"><span>Open</span><span>New tab</span></span>` : ""}</div>
        <div class="hb-body"><div class="hb-name" data-name title="${esc(p.name)}">${esc(p.name)}</div><div class="hb-meta">${meta.join("<span>·</span>")}</div><div class="hb-path" title="${esc(p.path)}">${esc(where(p.path))}</div></div></div>`;
    };
    const items = ps.map(p => [p.id, card(p)]);
    if (!flat) items.unshift(K ? ["addto", `<button type="button" class="hb-new" data-a="addto"><i>${I.plus}</i>Add projects</button>`] : ["new", `<button type="button" class="hb-new" data-a="new"><i>${I.plus}</i>New project</button>`]);
    if (flat && !ps.length && !ks.length) items.push(["empty", `<div class="hb-empty" style="grid-column:1/-1">${H.stage ? `Nothing ${H.stage === NOSTAGE ? "without a stage" : `at ${esc(H.stage)}`}${H.q ? ` matches "${esc(H.q)}"` : " here"}` : `No projects match "${esc(H.q)}"`}</div>`]);
    sync(grid, items, how);
    keepPlace();
  }
  let typed = 0;
  hub.querySelector("[data-q]").addEventListener("input", e => { H.q = e.target.value.trim(); clearTimeout(typed); typed = setTimeout(() => paint({ exit: true }), 70); });
  sortEl.addEventListener("click", e => {
    const b = e.target.closest("[data-sort]"); if (!b || b.dataset.sort === H.sort) return;
    H.sort = b.dataset.sort; try { localStorage.setItem("cutnote:hubsort", H.sort); } catch {}
    setSort(); pill(); paint();
  });
  hub.addEventListener("click", e => {
    const a = e.target.closest("[data-a]"), c = e.target.closest(".hb-card");
    if (a && a.dataset.a === "back") return H.show(false);
    if (a && a.dataset.a === "new") return newProject();
    if (a && a.dataset.a === "roots") return roots();
    if (a && a.dataset.a === "newstack") return newStack();
    if (a && a.dataset.a === "unstack") return go(upId());
    if (a && a.dataset.a === "stage") { H.stage = a.dataset.st === H.stage ? "" : a.dataset.st; mainEl.scrollTop = 0; paint({ exit: true, stagger: true }); return; }
    if (a && a.dataset.a === "addto") return addTo(stackOf(H.stack));
    if (a && a.dataset.a === "smore") { e.stopPropagation(); return stackMenu(a, stackOf(a.dataset.s)); }
    const sc = e.target.closest(".hb-stack"); if (sc) return go(sc.dataset.s);
    if (a && a.dataset.a === "tour") { e.preventDefault(); return H.tour(false); }
    if (a && a.dataset.a === "more" && c) { e.stopPropagation(); return menu(a, proj(c.dataset.id)); }
    if (a && a.dataset.a === "setstage" && c) { e.stopPropagation(); return stageMenu(a, proj(c.dataset.id)); }
    if (a && a.dataset.a === "play" && c) { e.stopPropagation(); return preview(proj(c.dataset.id)); }
    if (a && a.dataset.a === "cos") { e.stopPropagation(); return; }   // the link opens Content OS in a new tab
    if (c && !e.target.closest("[contenteditable=true]")) (e.metaKey || e.ctrlKey ? openTab : open)(proj(c.dataset.id));
  });
  hub.addEventListener("keydown", e => {
    const c = e.target.closest && e.target.closest(".hb-card, .hb-stack"); if (!c || e.target !== c || (e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault(); c.classList.contains("hb-stack") ? go(c.dataset.s) : (e.metaKey || e.ctrlKey ? openTab : open)(proj(c.dataset.id));
  });
  // into a stack: its cards fly out of the little fan you clicked. Back out: they gather up and drop into it again.
  // The old view stays as a still copy on top while it leaves, so there is never an empty frame between them.
  function go(sid) {
    if ((sid || null) === H.stack) return;
    const leaving = H.stack, into = sid && sid !== upId(), still = mo();
    const stackEl = id => id && hub.querySelector(`[data-sgrid] > .hb-stack[data-s="${CSS.escape(id)}"]`);
    const mid = el => { const r = el && (el.querySelector(".hb-fan") || el).getBoundingClientRect(); return r && seen(r) ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; };
    hub.querySelectorAll(".hb-ghost").forEach(g => g.remove());
    const from = into ? mid(stackEl(sid)) : null;
    let w = null, parts = [];
    if (!still) {
      w = ghostLayer();
      const shown = cardsIn().slice(0, 30), flat = el => { const r = el.getBoundingClientRect(), c = bare(el.cloneNode(true));
        Object.assign(c.style, { position: "absolute", margin: 0, left: r.left - w._r.left + "px", top: r.top - w._r.top + "px", width: r.width + "px", height: r.height + "px" }); w.appendChild(c); return { c, r }; };
      const rest = [...hub.querySelectorAll(".hb-head, .hb-stw, .hb-sec")].filter(x => seen(x.getBoundingClientRect())).map(flat);
      parts = shown.map(({ el }) => flat(el));
      rest.forEach(({ c }) => c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: "ease-out", fill: "forwards" }));
    }
    H.stack = sid || null; H.q = ""; H.stage = ""; hub.querySelector("[data-q]").value = ""; paint({ flip: false, enter: false });
    mainEl.scrollTop = 0; stPill(true);
    if (!still) {
      const home = into ? null : stackEl(leaving), to = mid(home);
      Promise.allSettled(parts.map(({ c, r }, i) => c.animate(to
        ? [{ transform: "none", opacity: 1 }, { opacity: 1, offset: .6 }, { transform: `translate(${to.x - r.left - r.width / 2}px, ${to.y - r.top - r.height / 2}px) rotate(${i % 2 ? 9 : -9}deg) scale(${Math.min(.5, 66 / r.width)})`, opacity: 0 }]
        : [{ transform: "none", opacity: 1 }, { transform: "scale(.98)", opacity: 0 }],
        { duration: to ? 260 : 130, delay: to ? Math.min(i, 12) * 6 : 0, easing: to ? "cubic-bezier(.55,0,.2,1)" : "ease-out", fill: "forwards" }).finished)).then(() => { w.remove(); if (to) gulp(home); });
      hub.querySelectorAll(".hb-head, .hb-stw, .hb-sec").forEach(el => el.animate([{ opacity: 0, transform: `translateX(${into ? 12 : -12}px)`, offset: 0 }], { duration: 240, delay: 30, easing: EASE, fill: "backwards" }));
      cardsIn().slice(0, 30).forEach(({ el, r }, i) => el.animate([from
        ? { opacity: 0, transform: `translate(${from.x - r.left - r.width / 2}px, ${from.y - r.top - r.height / 2}px) rotate(${i % 2 ? 11 : -11}deg) scale(${Math.min(.5, 66 / r.width)})`, offset: 0 }
        : { opacity: 0, transform: "translateY(8px)", offset: 0 }, ...(from ? [{ opacity: 1, offset: .25 }] : [])],
        { duration: from ? 360 : 240, delay: from ? 20 + Math.min(i, 16) * 9 : 60, easing: EASE, fill: "backwards" }));
    }
    const f = stackEl(H.leftFrom) || (sid && hub.querySelector(".hb-backto")); if (f) f.focus({ preventScroll: true });
    H.leftFrom = sid;
  }
  const topEl = hub.querySelector(".hb-top"); let lifted = false;
  mainEl.addEventListener("scroll", () => { const up = mainEl.scrollTop > 6; if (up !== lifted) { lifted = up; topEl.classList.toggle("up", up); } }, { passive: true });
  H.openStack = go;
  // drag a project card or another stack onto a stack to put it in
  let dragId = null, dragStack = null;
  const dropAt = e => { const s = (dragId || dragStack) && e.target.closest(".hb-stack"); return s && !(dragStack && deep(stackOf(dragStack)).some(k => k.id === s.dataset.s)) ? s : null; };
  hub.addEventListener("dragstart", e => { const sk = e.target.closest && e.target.closest(".hb-stack"); if (sk) { dragStack = sk.dataset.s; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/x-cutnote-stack", dragStack); sk.classList.add("dragging"); return; } const c = e.target.closest && e.target.closest(".hb-card"); if (!c) return; if (c.querySelector("[contenteditable=true]")) { e.preventDefault(); return; } dragId = c.dataset.id; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/x-cutnote-project", dragId); c.classList.add("dragging"); });
  hub.addEventListener("dragend", () => { dragId = dragStack = null; hub.querySelectorAll(".dragging, .drop").forEach(x => x.classList.remove("dragging", "drop")); });
  hub.addEventListener("dragover", e => { const s = dropAt(e); hub.querySelectorAll(".hb-stack.drop").forEach(x => x !== s && x.classList.remove("drop")); if (!s) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; s.classList.add("drop"); });
  hub.addEventListener("drop", e => { const s = dropAt(e); if (!s) return; e.preventDefault(); if (dragStack) return moveStack(stackOf(dragStack), stackOf(s.dataset.s)); moveTo(proj(dragId), stackOf(s.dataset.s)); });
  async function moveTo(p, k) {
    if (!p) return;
    if (k) flyInto(grid.querySelector(`.hb-card[data-id="${CSS.escape(p.id)}"]`), hub.querySelector(`[data-sgrid] > [data-s="${CSS.escape(k.id)}"]`));
    try { await api({ action: "stack", id: p.id, stack: k ? k.id : "" }); say(k ? `"${p.name}" is in ${k.name} now` : `"${p.name}" is back in All projects`); await load(true); } catch (e) { say(e.message); }
  }
  async function moveStack(k, to) {
    if (!k) return;
    if (to) flyInto(hub.querySelector(`[data-sgrid] > [data-s="${CSS.escape(k.id)}"]`), hub.querySelector(`[data-sgrid] > [data-s="${CSS.escape(to.id)}"]`));
    try { await api({ action: "stackMove", stack: k.id, parent: to ? to.id : "" }); say(to ? `"${k.name}" is inside ${to.name} now` : `"${k.name}" is back at the top`); await load(true); } catch (e) { say(e.message); }
  }
  async function follow(k) {
    const path = await pick("roots"); if (!path) return;
    try { await api({ action: "stackFollow", stack: k.id, path }); say(`"${k.name}" fills itself from that folder now`); await load(true); } catch (e) { say(e.message); }
  }
  // stages are read from the folders, so look again whenever the person comes back to this window
  let lookedAt = 0;
  const lookAgain = () => { if (document.hidden || !document.body.classList.contains("hub-on") || Date.now() - lookedAt < 3000) return; lookedAt = Date.now(); load(); };
  window.addEventListener("focus", lookAgain); document.addEventListener("visibilitychange", lookAgain);
  document.documentElement.addEventListener("pointerenter", lookAgain);   // the pointer coming back from a Finder window beside this one
  const proj = id => H.data.projects.find(p => p.id === id);

  async function open(p) {
    if (!p) return;
    if (!p.exists) return window.CutnoteProblem("missing", { name: p.name, path: p.path, id: p.id });
    if (p.loaded && !H.left) return H.show(false);
    if (H.opening) return; H.opening = true;
    const x = { name: p.name, img: thumb(p) }, grown = growInto(p, x);   // the card grows into the loading screen while the server switches over
    try { await api({ action: "open", id: p.id }); } catch (e) { H.opening = false; boot.hide(await grown); return say(e.message); }
    try { sessionStorage.removeItem("cutnote:resume"); sessionStorage.setItem("cutnote:opening", JSON.stringify(x)); } catch {}
    await grown; boot.set(.6);
    location.replace(location.pathname);
  }
  // Cmd-click (Ctrl-click on Windows and Linux), middle click or Cmd-Enter: the project opens in a tab of its own and this one stays put
  async function openTab(p) {
    if (!p) return;
    if (!p.exists) return window.CutnoteProblem("missing", { name: p.name, path: p.path, id: p.id });
    const w = window.open("", "_blank");   // now, while the click counts, or the browser blocks it
    if (!w) return say("Your browser blocked the new tab: allow pop-ups for Cutnote and try again");
    const cs = getComputedStyle(document.documentElement), ls = k => { try { return localStorage.getItem("cutnote:" + k) || undefined; } catch {} };
    try { w.document.title = p.name; const b = w.document.body; b.style.cssText = `margin:0;height:100vh;display:grid;place-items:center;font:600 14px -apple-system,system-ui,sans-serif;background:${cs.getPropertyValue("--bg")};color:${cs.getPropertyValue("--dim")}`; b.textContent = `Opening ${p.name}…`; } catch {}
    try {
      const { port } = await api({ action: "tab", id: p.id });
      const x = { hubat: placed, theme: ls("theme"), hubsort: ls("hubsort"), hubtour: ls("hubtour"), edtour: ls("edtour"), name: p.name, img: thumb(p) };
      w.opener = null; w.location.replace(`${location.protocol}//${location.hostname}:${port}/#tab=${encodeURIComponent(JSON.stringify(x))}`);
    } catch (e) { w.close(); say(e.message); }
  }
  const newTabKey = e => hub.classList.toggle("newtab", !!(e.metaKey || e.ctrlKey));   // the button on the card says so while the key is down
  addEventListener("keydown", newTabKey); addEventListener("keyup", newTabKey); addEventListener("blur", () => hub.classList.remove("newtab"));
  hub.addEventListener("auxclick", e => { const c = e.button === 1 && e.target.closest(".hb-card"); if (!c || e.target.closest("[data-a]")) return; e.preventDefault(); openTab(proj(c.dataset.id)); });
  hub.addEventListener("mousedown", e => { if (e.button === 1 && e.target.closest(".hb-card")) e.preventDefault(); });   // no scroll wheel cursor on Windows
  async function growInto(p, x) {
    const src = grid.querySelector(`.hb-card[data-id="${CSS.escape(p.id)}"] .hb-pic`), a = src && src.getBoundingClientRect();
    const mine = boot.show("project", x); boot.set(.3);
    const shot = document.querySelector("#boot .shot"); if (!shot || !a || mo()) return mine;
    const b = shot.getBoundingClientRect(); if (!b.width) return mine;
    await shot.animate([{ transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px, ${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${a.width / b.width}, ${a.height / b.height})` }, { transform: "none" }], { duration: 480, easing: EASE }).finished.catch(() => {});
    return mine;
  }
  // on the other side: the loading screen stays until the video can play
  if (boot.kind === "project") { const t0 = Date.now(); (function wait() {
    if ((typeof S !== "undefined" && S.player && S.player.ready) || Date.now() - t0 > 6000 || document.querySelector(".hb-modal")) { boot.set(1, "Ready"); setTimeout(() => boot.kind === "project" && boot.hide(), 160); return; }
    setTimeout(wait, 60);
  })(); }
  let menuEl = null, menuBtn = null;
  function closeMenu(refocus) {
    if (!menuEl) return;
    const m = menuEl, b = menuBtn; menuEl = menuBtn = null; m.classList.remove("on"); setTimeout(() => m.remove(), 160);
    if (b) { b.setAttribute("aria-expanded", "false"); if (refocus && b.isConnected) b.focus({ preventScroll: true }); }
  }
  // a menu under a button: lined up with its right edge (or its left), above it when there's no room below. A second click closes it
  function popMenu(btn, html, onPick, left) {
    const again = menuBtn === btn; closeMenu(); if (again) return;
    const m = menuEl = document.createElement("div"); menuBtn = btn; m.className = "hb-menu"; m.setAttribute("role", "menu"); m.innerHTML = html;
    m.querySelectorAll("button").forEach(b => { b.type = "button"; if (!b.hasAttribute("role")) b.setAttribute("role", "menuitem"); });
    document.body.appendChild(m); btn.setAttribute("aria-expanded", "true");
    const r = btn.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
    m.style.left = Math.max(8, Math.min(innerWidth - w - 8, left ? r.left : r.right - w)) + "px";
    const up = r.bottom + 6 + h > innerHeight - 8;
    m.style.top = Math.max(8, Math.min(innerHeight - h - 8, up ? r.top - h - 6 : r.bottom + 6)) + "px"; m.classList.toggle("up", up);
    const wrap = m.querySelector(".hb-more2"); if (wrap) subMenu(wrap);
    requestAnimationFrame(() => m.classList.add("on"));
    if (btn.matches(":focus-visible")) m.querySelector("button").focus();   // opened with the keyboard: the arrows walk it
    m.addEventListener("click", e => { const b = e.target.closest("[data-m]"); if (!b) return; closeMenu(); onPick(b.dataset.m); });
    m.addEventListener("keydown", e => {
      const box = e.target.closest(".hb-sub") || m, bs = [...box.querySelectorAll("button")].filter(b => (b.closest(".hb-sub") || m) === box), i = bs.indexOf(e.target), k = e.key;
      const j = k === "ArrowDown" ? (i + 1) % bs.length : k === "ArrowUp" ? (i - 1 + bs.length) % bs.length : k === "Home" ? 0 : k === "End" ? bs.length - 1 : -1;
      if (j >= 0) bs[j].focus();
      else if (k === "ArrowRight" && e.target.dataset.sub != null) wrap._open(true, true);
      else if (k === "ArrowLeft" && box !== m) { wrap._open(false); wrap.firstElementChild.focus(); }
      else if (k === "Tab") { closeMenu(true); }
      else return;
      e.preventDefault(); e.stopPropagation();
    });
  }
  // More: its own little menu to the side. Hovering opens it, a click pins it open (and a second click closes it)
  function subMenu(wrap) {
    const btn = wrap.firstElementChild, sub = wrap.lastElementChild; let t = 0, pinned = false;
    wrap._open = (on, focus) => {
      clearTimeout(t); if (!on) pinned = false;
      if (on && !sub.classList.contains("on")) {
        sub.classList.remove("left", "under"); const r = wrap.getBoundingClientRect(), w = sub.offsetWidth;
        if (r.right + w + 8 > innerWidth) sub.classList.add(r.left - w - 8 > 0 ? "left" : "under");
        sub.style.top = ""; const b = sub.getBoundingClientRect(); if (!sub.classList.contains("under") && b.bottom > innerHeight - 8) sub.style.top = -7 - (b.bottom - innerHeight + 8) + "px";
      }
      sub.classList.toggle("on", on); btn.setAttribute("aria-expanded", String(on)); if (on && focus) sub.querySelector("button").focus();
    };
    btn.addEventListener("click", e => { e.stopPropagation(); if (pinned) return wrap._open(false); wrap._open(true, btn.matches(":focus-visible")); pinned = true; });
    wrap.addEventListener("pointerenter", e => { if (e.pointerType !== "mouse") return; clearTimeout(t); t = setTimeout(() => wrap._open(true), 90); });
    wrap.addEventListener("pointerleave", e => { if (e.pointerType !== "mouse") return; clearTimeout(t); if (!pinned) t = setTimeout(() => wrap._open(false), 220); });
  }
  function menu(btn, p) {
    if (!p) return;
    const where = H.data.platform === "darwin" ? "Show in Finder" : H.data.platform === "win32" ? "Show in Explorer" : "Show the folder";
    popMenu(btn, `<button data-m="rename">${I.pen}Rename</button>${p.exists ? `<button data-m="reveal">${I.folder}${where}</button>` : ""}
      <div class="hb-more2"><button data-sub aria-haspopup="menu" aria-expanded="false">${I.dots}More${I.chev.replace("<svg", '<svg class="end"')}</button>
        <div class="hb-sub" role="menu" aria-label="More"><button data-m="stack">${I.stack}Change stack</button><button data-m="cos">${I.link}${p.content ? "Change Content OS link" : "Link to Content OS"}</button></div></div><hr>
      <button data-m="trash" class="danger">${I.trash}Delete</button>`, m => {
      if (m === "rename") rename(p);
      else if (m === "reveal") api({ action: "reveal", id: p.id }).catch(err => say(err.message));
      else if (m === "trash") trash(p);
      else if (m === "cos") linkContent(p);
      else if (m === "stack") pickStack(p);
    });
  }
  // the stage on a card is a menu too: pick another and the card moves there. The server puts the matching Finder tag on its folder
  const canStage = () => H.data.platform === "darwin";
  function stageMenu(btn, p) {
    if (!p) return;
    popMenu(btn, (H.data.stages || []).map(s => `<button data-m="${esc(s)}" role="menuitemradio" aria-checked="${p.stage === s}"><i class="hb-dot" data-st="${esc(s)}"></i>${esc(s)}${p.stage === s ? I.check : ""}</button>`).join("") + `<hr><button data-m="${NOSTAGE}" role="menuitemradio" aria-checked="${!p.stage}"><i class="hb-dot none" data-st="${NOSTAGE}"></i>No stage${p.stage ? "" : I.check}</button>`, s => setStage(p.id, s === NOSTAGE ? null : s), true);
  }
  const stageLine = new Map();   // project id -> its last save and the stage its folder really has: picks are saved in the order they were made
  function setStage(id, s) {   // null: no stage, which takes the tag off
    const p = proj(id); if (!p || (p.stage || null) === s) return;
    const line = stageLine.get(id) || { real: p.stage, last: Promise.resolve() }; stageLine.set(id, line);
    p.stage = s; saving.set(id, s); paint({ exit: true });
    line.last = line.last.then(async () => {
      if (saving.get(id) !== s) return;   // another stage was picked while this one waited its turn
      try { await api({ action: "stage", id, stage: s || "" }); line.real = s; if (saving.get(id) === s) await load(true); }
      catch (e) { if (saving.get(id) === s) { saving.delete(id); const q = proj(id); if (q) q.stage = line.real; paint({ exit: true }); } say(e.message); }
      if (saving.get(id) === s) { saving.delete(id); stageLine.delete(id); }
    });
  }
  function stackMenu(btn, k) {
    if (!k) return;
    popMenu(btn, `${H.stack === k.id ? "" : `<button data-m="open">${I.open}Open</button>`}<button data-m="add">${I.plus}Add projects…</button><button data-m="rename">${I.pen}Rename</button><button data-m="move">${I.stack}Move into a stack…</button>${k.parent ? `<button data-m="top">${I.back}Take out of ${esc((stackOf(k.parent) || {}).name)}</button>` : ""}<hr>
      <button data-m="follow">${I.folder}Fill from a folder…</button>${(k.folders || []).map((f, i) => `<button data-m="un:${i}" title="${esc(f)}">${I.minus}Stop filling from ${esc(f.split(/[\\/]/).filter(Boolean).pop())}</button>`).join("")}<hr>
      <button data-m="del" class="danger">${I.trash}Delete stack…</button>`, m => {
      if (m === "open") go(k.id);
      else if (m === "add") addTo(k);
      else if (m === "rename") renameStack(k);
      else if (m === "move") pickStack(null, k);
      else if (m === "top") moveStack(k, null);
      else if (m === "follow") follow(k);
      else if (m.startsWith("un:")) api({ action: "stackUnfollow", stack: k.id, path: k.folders[+m.slice(3)] }).then(() => load(true)).catch(e => say(e.message));
      else if (m === "del") delStack(k);
    });
  }
  const byName = () => H.data.projects.slice().sort((a, b) => a.name.localeCompare(b.name));
  const TICK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  // arrow keys walk a list of rows; Space and Enter act on the focused one
  function rover(list, { space, enter, top }) {
    const rows = () => [...list.querySelectorAll(".ns-row:not([hidden])")];
    const to = r => { list.querySelectorAll(".ns-row").forEach(x => { x.tabIndex = -1; }); r.tabIndex = 0; r.focus({ preventScroll: true }); r.scrollIntoView({ block: "nearest" }); };
    const reset = () => { const rs = rows(); list.querySelectorAll(".ns-row").forEach(x => { x.tabIndex = -1; }); if (rs[0]) rs[0].tabIndex = 0; return rs[0]; };
    list.addEventListener("keydown", e => {
      const r = e.target.closest && e.target.closest(".ns-row"); if (!r) return;
      const rs = rows(), i = rs.indexOf(r), k = e.key;
      if (k === "ArrowDown" || k === "ArrowUp" || k === "Home" || k === "End") {
        const j = k === "Home" ? 0 : k === "End" ? rs.length - 1 : i + (k === "ArrowDown" ? 1 : -1);
        if (j < 0 && top) top.focus(); else if (rs[j]) to(rs[j]);
      } else if (k === " " && space) space(r);
      else if (k === "Enter") enter(r);
      else return;
      e.preventDefault(); e.stopPropagation();
    });
    list.addEventListener("focusin", e => { const r = e.target.closest(".ns-row"); if (r) { list.querySelectorAll(".ns-row").forEach(x => { x.tabIndex = x === r ? 0 : -1; }); } });
    reset();
    return { to, rows, reset };
  }
  // New stack and Add to a stack: one sheet. A live stack card on top (its fan follows the ticks), a searchable list below
  function stackSheet(k, first) {
    const isNew = !k, all = byName();
    const sel = new Set(isNew ? (first ? [first.id] : []) : all.filter(p => p.stack === k.id).map(p => p.id));
    const row = p => {
      const ks = p.stack && stackOf(p.stack), other = ks && (!k || ks.id !== k.id);
      return `<div class="ns-row${p.exists ? "" : " miss"}" role="option" tabindex="-1" data-id="${p.id}" aria-selected="${sel.has(p.id)}">
        <span class="ns-ck">${TICK}</span><span class="ns-th">${p.exists ? `<img alt="" loading="lazy" src="${thumb(p)}" onerror="this.remove()">` : ""}<em>${initial(p)}</em></span>
        <span class="ns-tx"><b title="${esc(p.name)}">${esc(p.name)}</b><small title="${esc(p.path)}">${p.exists ? esc(where(p.path)) : "Folder missing"}${p.current ? " · open now" : ""}</small></span>
        ${other ? `<span class="ns-chip" title="In the stack ${esc(ks.name)}. Ticking it moves it here.">${I.stack}<span>${esc(ks.name)}</span></span>` : ""}</div>`;
    };
    const d = modal(`<div class="hb-hd"><i>${I.stack}</i><div><h3>${isNew ? "New stack" : `Add to ${esc(k.name)}`}</h3><p>${isNew ? "Group projects for a series or a client. Their folders stay exactly where they are." : "Tick what belongs here. A project sits in one stack at a time."}</p></div></div>
      <div class="ns-card"><span class="hb-fan ns-fan" data-fan aria-hidden="true"><i></i><i></i><i></i></span>
        <div class="ns-id">${isNew ? `<span class="ns-lbl">Stack name</span><input type="text" class="ns-in" data-n placeholder="e.g. 30 Day AI Series" maxlength="80" autocomplete="off" spellcheck="false" aria-label="Stack name">`
          : `<span class="ns-lbl">Stack</span><b class="ns-nm" title="${esc(k.name)}">${esc(k.name)}</b>`}<small class="ns-cnt" data-c aria-live="polite"></small></div></div>
      <div class="hb-err ns-err" data-e role="alert"></div>
      <div class="ns-bar"><span class="ns-h">Projects</span><label class="ns-q">${I.search}<input type="search" data-q placeholder="Search ${plural(all.length, "project")}" aria-label="Search projects" autocomplete="off" spellcheck="false"></label>
        <button type="button" class="ns-l" data-all>Select all</button><button type="button" class="ns-l" data-none>Clear</button></div>
      <div class="ns-list" role="listbox" aria-multiselectable="true" aria-label="Projects">${all.map(row).join("")}<div class="ns-none" data-none-msg ${all.length ? "hidden" : ""}>${all.length ? "No projects match" : "No projects yet"}</div></div>
      <div class="hb-acts ns-acts"><span class="ns-tip"><kbd>↑</kbd><kbd>↓</kbd> move <kbd>Space</kbd> tick <kbd>↵</kbd> ${isNew ? "create" : "save"}</span><button type="button" class="hb-btn ghost" data-x>Cancel</button><button type="button" class="hb-btn primary" data-go></button></div>`, "ns");
    const $d = s => d.el.querySelector(s), nameIn = $d("[data-n]"), q = $d("[data-q]"), list = $d(".ns-list"), goBtn = $d("[data-go]"), card = $d(".ns-card");
    const fanEl = $d("[data-fan]"), slots = [...fanEl.children];
    let spreadT = 0;
    const update = (moved) => {
      const n = sel.size, mv = all.filter(p => sel.has(p.id) && p.stack && stackOf(p.stack) && (!k || p.stack !== k.id)).length;
      $d("[data-c]").innerHTML = n ? `<b>${plural(n, "project")}</b>${mv ? ` · ${mv} ${mv === 1 ? "moves" : "move"} from another stack` : ""}` : (isNew ? "Empty for now: you can drag projects onto it later" : "Nothing in it");
      goBtn.textContent = isNew ? (n ? `Create stack · ${plural(n, "project")}` : "Create stack") : `Save · ${plural(n, "project")}`;
      // the fan: front = first ticked, then right, then left
      const ps = all.filter(p => sel.has(p.id) && p.exists).slice(0, 3), want = [ps[2], ps[1], ps[0]];
      slots.forEach((sl, i) => {
        const p = want[i], src = p ? thumb(p) : "";
        if (sl.dataset.src === src && sl.childNodes.length === (p || i === 2 ? 1 : 0)) return;
        sl.dataset.src = src; sl.classList.toggle("e", !p);
        sl.innerHTML = p ? `<img alt="" src="${src}" onerror="this.remove()">` : (i === 2 ? I.stack : "");
        if (moved && !mo()) sl.animate([{ scale: ".86", opacity: .35, offset: 0 }], { duration: 420, easing: "cubic-bezier(.34,1.45,.5,1)" });
      });
      if (moved && !mo()) { card.classList.add("spread"); clearTimeout(spreadT); spreadT = setTimeout(() => card.classList.remove("spread"), 420); }
    };
    const R = rover(list, { top: q, space: r => toggle(r), enter: () => save() });
    const toggle = r => { const id = r.dataset.id; sel.has(id) ? sel.delete(id) : sel.add(id); r.setAttribute("aria-selected", String(sel.has(id))); update(true); };
    list.addEventListener("click", e => { const r = e.target.closest(".ns-row"); if (!r) return; toggle(r); R.to(r); });
    q.addEventListener("input", () => {
      const t = q.value.trim().toLowerCase(); let any = false;
      list.querySelectorAll(".ns-row").forEach(r => { const p = proj(r.dataset.id), hit = !t || (p.name + " " + p.path).toLowerCase().includes(t); r.hidden = !hit; any = any || hit; });
      $d("[data-none-msg]").hidden = any && all.length > 0; R.reset();
    });
    const pickAll = on => { R.rows().forEach(r => { on ? sel.add(r.dataset.id) : sel.delete(r.dataset.id); r.setAttribute("aria-selected", String(on)); }); update(true); };
    $d("[data-all]").onclick = () => pickAll(true); $d("[data-none]").onclick = () => pickAll(false);
    // Enter saves from anywhere but a button; ↓ walks from the name to the search to the list; nothing leaks to the editor's shortcuts
    d.el.addEventListener("keydown", e => {
      if (e.key === "Escape" || e.key === "Tab") return;
      if (e.key === "Enter" && !(e.target.closest && e.target.closest("button"))) { e.preventDefault(); save(); }
      else if (e.key === "ArrowDown" && e.target === nameIn) { e.preventDefault(); q.focus(); }
      else if (e.key === "ArrowDown" && e.target === q) { e.preventDefault(); const f = R.rows()[0]; if (f) R.to(f); }
      else if (e.key === "ArrowUp" && e.target === q && nameIn) { e.preventDefault(); nameIn.focus(); }
      else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a" && e.target.closest && e.target.closest(".ns-list")) { e.preventDefault(); pickAll(true); }
      e.stopPropagation();
    });
    $d("[data-x]").onclick = d.close;
    let busy = false;
    const save = async () => {
      if (busy) return;
      const err = $d("[data-e]");
      if (isNew) {
        const name = nameIn.value.replace(/\s+/g, " ").trim();
        if (!name) { err.textContent = "Give it a name"; nameIn.focus(); if (!mo()) card.animate([{ transform: "translateX(-5px)" }, { transform: "translateX(5px)" }, { transform: "none" }], { duration: 260, easing: "ease-out" }); return; }
        busy = true; goBtn.disabled = true; goBtn.textContent = "Creating…"; err.textContent = "";
        try { const r = await api({ action: "stackCreate", name, ids: [...sel], parent: H.stack || "" }); d.close(); say(`Made the stack "${name}"`); await load(true); if (!first) go(r.id); }
        catch (e) { busy = false; goBtn.disabled = false; update(); err.textContent = e.message; }
        return;
      }
      busy = true; goBtn.disabled = true; goBtn.textContent = "Saving…";
      try {
        for (const p of all) {   // the list the sheet showed: one that turned up since isn't "unticked"
          if (sel.has(p.id) && p.stack !== k.id) await api({ action: "stack", id: p.id, stack: k.id });
          else if (!sel.has(p.id) && p.stack === k.id) await api({ action: "stack", id: p.id, stack: "" });
        }
        d.close(); await load(true);
      } catch (e) { busy = false; goBtn.disabled = false; update(); say(e.message); load(true); }
    };
    goBtn.onclick = save;
    update(false);
    setTimeout(() => (nameIn || q).focus(), 30);
  }
  const newStack = first => stackSheet(null, first);
  const addTo = k => { if (k) stackSheet(k); };
  // one project into a stack: every stack as a row with its top picture, the one it's in marked
  // (or, given a stack instead of a project, a stack into a stack)
  function pickStack(p, sk) {
    const no = sk ? deep(sk) : [], here = sk ? sk.parent : p.stack, nm = (sk || p).name;
    const ks = (H.data.stacks || []).filter(k => !no.includes(k)).sort((a, b) => trail(a).localeCompare(trail(b), undefined, { numeric: true }));
    const face = k => { const f = deepIds(k).map(proj).find(x => x && x.exists); return f ? `<span class="ns-th stk"><img alt="" loading="lazy" src="${thumb(f)}" onerror="this.remove()"><em>${I.stack}</em></span>` : `<span class="ns-th lime">${I.stack}</span>`; };
    const d = modal(`<div class="hb-hd"><i>${I.stack}</i><div><h3>${sk ? "Move into a stack" : here ? "Change stack" : "Add to a stack"}</h3><p>“${esc(nm)}”. Only the Hub changes: folders stay where they are.</p></div></div>
      <div class="ns-list ns-one" role="listbox" aria-label="Stacks">${ks.map(k => `<div class="ns-row" role="option" tabindex="-1" data-k="${esc(k.id)}" aria-selected="${here === k.id}">${face(k)}
          <span class="ns-tx"><b title="${esc(k.name)}">${esc(k.name)}</b><small>${k.parent && stackOf(k.parent) ? `in ${esc(trail(stackOf(k.parent)))} · ` : ""}${deepIds(k).length ? plural(deepIds(k).length, "project") : "Empty"}</small></span>${here === k.id ? `<span class="ns-chip on"><span>Here now</span></span>` : `<span class="ns-go-ic">${I.back}</span>`}</div>`).join("")}
        ${!sk && here ? `<div class="ns-row" role="option" tabindex="-1" data-k="-" aria-selected="false"><span class="ns-th add">${I.minus}</span><span class="ns-tx"><b>No stack</b><small>Take it out and keep it in All projects</small></span><span class="ns-go-ic">${I.back}</span></div>` : ""}
        ${sk ? "" : `<div class="ns-row" role="option" tabindex="-1" data-k="" aria-selected="false"><span class="ns-th add">${I.plus}</span><span class="ns-tx"><b>New stack…</b><small>Name it and put this project in it</small></span><span class="ns-go-ic">${I.back}</span></div>`}</div>
      <div class="hb-acts"><button type="button" class="hb-btn ghost" data-x>Cancel</button></div>`, "ns one");
    const list = d.el.querySelector(".ns-list");
    const pick = b => { d.close(); if (sk) return moveStack(sk, stackOf(b.dataset.k)); if (b.dataset.k === "-") return moveTo(p, null); b.dataset.k ? moveTo(p, stackOf(b.dataset.k)) : newStack(p); };
    const R = rover(list, { enter: pick, space: pick });
    list.addEventListener("click", e => { const b = e.target.closest(".ns-row"); if (b) pick(b); });
    d.el.querySelector("[data-x]").onclick = d.close;
    setTimeout(() => { const f = list.querySelector('.ns-row[aria-selected="true"]') || R.rows()[0]; if (f) R.to(f); }, 30);
  }
  function renameStack(k) {
    const d = modal(`<h3>Rename stack</h3><p>Only the Hub changes: no folders are renamed.</p>
      <label class="f">Name<input type="text" data-n value="${esc(k.name)}" maxlength="80" autocomplete="off"></label><div class="hb-err" data-e></div>
      <div class="hb-acts"><button type="button" class="hb-btn ghost" data-x>Cancel</button><button type="button" class="hb-btn primary" data-go>Save</button></div>`);
    const inp = d.el.querySelector("[data-n]"); setTimeout(() => { inp.focus(); inp.select(); }, 30);
    const save = async () => { const name = inp.value.replace(/\s+/g, " ").trim(); if (!name || name === k.name) return d.close();
      try { await api({ action: "stackRename", stack: k.id, name }); d.close(); load(true); } catch (e) { d.el.querySelector("[data-e]").textContent = e.message; } };
    inp.onkeydown = e => { e.stopPropagation(); if (e.key === "Enter") save(); };
    d.el.querySelector("[data-x]").onclick = d.close; d.el.querySelector("[data-go]").onclick = save;
  }
  function delStack(k) {
    const d = modal(`<h3>Delete the stack "${esc(k.name)}"?</h3><p>${k.ids.length ? `Its ${plural(k.ids.length, "project")} ${k.parent && stackOf(k.parent) ? "leave this stack" : "go back to All projects"}.` : "It's empty."}${kidsOf(k.id).length ? " The stacks inside it move up one level." : ""} No projects or folders are deleted.</p>
      <div class="hb-acts"><button type="button" class="hb-btn ghost" data-x>Cancel</button><button type="button" class="hb-btn danger" data-go>${I.trash}Delete stack</button></div>`);
    d.el.querySelector("[data-x]").onclick = d.close;
    d.el.querySelector("[data-go]").onclick = async () => { try { await api({ action: "stackDelete", stack: k.id }); d.close(); say("Deleted the stack. Its projects are still in the Hub."); if (H.stack === k.id) go(upId()); await load(true); } catch (e) { say(e.message); } };
  }
  document.addEventListener("pointerdown", e => { if (menuEl && !menuEl.contains(e.target) && !(menuBtn && menuBtn.contains(e.target))) closeMenu(); });
  function rename(p) {
    const el = grid.querySelector(`.hb-card[data-id="${p.id}"] [data-name]`); if (!el) return;
    el.contentEditable = "true"; el.focus(); const cardEl = el.closest(".hb-card"); if (cardEl) cardEl.draggable = false;
    const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    let done = false;
    const finish = async save => {
      if (done) return; done = true; el.contentEditable = "false"; const cardEl = el.closest(".hb-card"); if (cardEl) cardEl.draggable = true;
      const v = el.textContent.replace(/\s+/g, " ").trim();
      if (!save || !v || v === p.name) { el.textContent = p.name; return; }
      try { await api({ action: "rename", id: p.id, name: v }); p.name = v; load(true); say("Renamed. The folder on disk keeps its name."); if (p.loaded && !H.left) { const t = $("#title"); if (t) t.textContent = v; document.title = v + " · Cutnote"; } }
      catch (err) { el.textContent = p.name; say(err.message); }
    };
    el.onkeydown = e => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); finish(true); } if (e.key === "Escape") { e.preventDefault(); finish(false); } };
    el.onblur = () => finish(true);
    el.onclick = e => e.stopPropagation();
  }

  /* dialogs */
  function modal(html, cls) {
    const m = document.createElement("div"); m.className = "hb-modal"; m.innerHTML = `<div class="hb-dlg${cls ? " " + cls : ""}" role="dialog" aria-modal="true"><button type="button" class="hb-x" aria-label="Close">✕</button>${html}</div>`;
    const back = document.activeElement;
    document.body.appendChild(m);
    let closed = false;
    const ret = { el: m.firstElementChild, close: () => close() };
    const close = () => {
      if (closed) return; closed = true; document.removeEventListener("keydown", key, true); if (ret.onclose) ret.onclose();
      m.classList.add("out"); setTimeout(() => m.remove(), mo() ? 0 : 190);
      if (back && back.isConnected && back.focus && !back.closest(".hb-modal")) back.focus({ preventScroll: true });
    };
    const key = e => { if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); close(); } };
    document.addEventListener("keydown", key, true);
    m.addEventListener("pointerdown", e => { if (e.target === m) close(); });
    m.querySelector(".hb-x").onclick = () => close();
    return ret;
  }
  // watch a project's video without opening it: the newest export or draft first, any other video from the list
  let previewing = 0; const loadList = load;
  async function preview(p) {
    if (!p) return;
    const n = ++previewing; closeMenu(); let vids;
    try { const r = await fetch(`/api/hub/videos?id=${encodeURIComponent(p.id)}`, { cache: "no-store" }); if (!r.ok) throw 0; vids = (await r.json()).videos; } catch { return n === previewing && say("Couldn't load its video. Is the drive connected?"); }
    if (n !== previewing || !document.body.classList.contains("hub-on") || document.querySelector(".hb-modal:not(.out)")) return;
    if (!vids.length) return say(`No video in ${p.name} yet`);
    const groups = [...new Set(vids.map(v => v.kind))];
    const d = modal(`<div class="pvtop"><h3>${esc(p.name)}</h3><p data-what></p></div><div class="pvbox"><video controls playsinline autoplay></video><div class="pvno" data-no hidden></div></div>
      <div class="pvbar">${vids.length > 1 ? `<select aria-label="Which video">${groups.map(g => `<optgroup label="${g}">${vids.map((v, i) => v.kind === g ? `<option value="${i}">${esc(v.name)}</option>` : "").join("")}</optgroup>`).join("")}</select>` : ""}<button type="button" class="hb-btn" data-file aria-haspopup="menu" aria-expanded="false" aria-label="Show in Finder, move or delete this video" title="Show in Finder, move or delete this video">${I.dots}</button><button type="button" class="hb-btn primary" data-go>${I.open}Open project</button></div>`, "pv");
    const $d = s => d.el.querySelector(s), v = $d("video"), pickEl = $d("select");
    d.el.setAttribute("aria-label", `Watch ${p.name}`);
    const load = i => {
      const x = vids[i]; $d("[data-no]").hidden = true; $d("[data-what]").textContent = `${x.kind} · ${ago(x.when)}`; $d("[data-what]").title = x.f;
      v.src = `/api/hub/video?id=${encodeURIComponent(p.id)}&f=${encodeURIComponent(x.f)}`; v.play().catch(() => {});
    };
    v.onerror = () => { if (!v.getAttribute("src")) return; const no = $d("[data-no]"); no.textContent = "Your browser can't play this file. Pick another one, or open the project."; no.hidden = false; };
    if (pickEl) { pickEl.value = "0"; pickEl.onchange = () => { load(+pickEl.value); v.focus({ preventScroll: true }); }; }
    d.el.addEventListener("keydown", e => { if (e.key === "Escape") return; e.stopPropagation(); if (e.key === " " && !e.target.closest("button, select, video")) { e.preventDefault(); v.paused ? v.play().catch(() => {}) : v.pause(); } });
    d.onclose = () => { v.pause(); v.removeAttribute("src"); v.load(); };   // lets go of its connection too
    const fileMenu = at => { const x = vids[pickEl ? +pickEl.value : 0]; v.pause(); H.clipMenu(at, { project: p.id, file: x.f, name: x.name, before: () => d.close() }, () => loadList(true)); };
    $d("[data-file]").onclick = e => fileMenu(e.currentTarget); $d(".pvbox").addEventListener("contextmenu", e => { e.preventDefault(); fileMenu(e); });
    $d("[data-go]").onclick = e => { d.close(); (e.metaKey || e.ctrlKey ? openTab : open)(p); };
    load(0); v.focus({ preventScroll: true });
  }
  /* ---------- a video or picture's own menu: right-click it in the Footage sidebar, or ⋯ in the Hub's preview ----------
     c: { project (id), file (its place in the project), name, img, open (the editor is showing it), used (times on this timeline),
     before() (let go of it: about to go) }. done: it went */
  H.clipMenu = (at, c, done) => {
    const mac = /Mac/i.test(navigator.platform), where = mac ? "Show in Finder" : /Win/i.test(navigator.platform) ? "Show in Explorer" : "Show the folder";
    const go = x => api(Object.assign({ action: "clip", id: c.project, file: c.file }, x));
    let btn = at;
    if (!at.getBoundingClientRect) {   // a right-click: the menu opens at the pointer (or under the card, from the keyboard)
      const el = at.target.closest(".fc") || at.target, r = el.getBoundingClientRect(), key = !at.clientX && !at.clientY, x = key ? r.left : at.clientX, y = key ? r.bottom : at.clientY;
      btn = { isConnected: true, contains: () => false, setAttribute() {}, matches: () => key || at.button !== 2, focus: o => el.focus && el.focus(o), getBoundingClientRect: () => ({ left: x, right: x, top: y + 4, bottom: y - 4 }) };
    }
    popMenu(btn, `<button data-m="reveal">${I.folder}${where}</button><button data-m="move">${I.stack}Move to another project…</button><hr><button data-m="trash" class="danger">${I.trash}Delete…</button>`, m => {
      if (m === "reveal") go({ do: "reveal" }).catch(e => say(e.message)); else if (m === "move") moveClip(c, go, done); else trashClip(c, go, done);
    }, true);
  };
  const clipHead = (c, h, p) => `<div class="cl-hd">${c.img ? `<img alt="" src="${esc(c.img)}" onerror="this.remove()">` : ""}<div><h3>${h}</h3><p>${p}</p></div></div><div class="hb-warn" data-w role="status"></div>`;
  // what stops working without it, said before it goes
  const clipWarn = async (c, go, d) => {
    try {
      const u = await go({ do: "uses" }), w = d.el.querySelector("[data-w]"), out = [];
      if (c.used || u.edits.length) out.push(`It's on the timeline${u.edits.length > 1 ? ` of ${u.edits.length} versions` : c.used > 1 ? ` ${c.used} times` : ""}. Those parts go blank, and you can't export until you take them off.`);
      if (u.builds.length) out.push(`${u.builds.length > 1 ? `${u.builds.length} built versions play it` : "A built version plays it"}, so ${u.builds.length > 1 ? "they" : "it"} will have a gap.`);
      if (c.open) out.push("It's the video open in the editor.");
      w.textContent = out.join(" ");
    } catch {}
  };
  const keysIn = d => d.el.addEventListener("keydown", e => { if (e.key !== "Escape") e.stopPropagation(); });   // the editor's shortcuts stay out of it
  function trashClip(c, go, done) {
    const d = modal(`${clipHead(c, `Delete "${esc(c.name)}"?`, "The file goes to the Trash, so you can still put it back from there.")}
      <div class="hb-err" data-e role="alert"></div><div class="hb-acts"><button type="button" class="hb-btn ghost" data-x>Cancel</button><button type="button" class="hb-btn danger" data-t>${I.trash}Move to Trash</button></div>`, "cl");
    keysIn(d); clipWarn(c, go, d); d.el.querySelector("[data-x]").onclick = d.close; const b = d.el.querySelector("[data-t]"); b.focus();
    b.onclick = async () => {
      if (b.disabled) return; b.disabled = true;
      try { if (c.before) c.before(); await go({ do: "trash" }); d.close(); say(`${c.name} moved to the Trash`); done && done(); } catch (e) { b.disabled = false; d.el.querySelector("[data-e]").textContent = e.message; }
    };
  }
  async function moveClip(c, go, done) {
    const d = modal(`${clipHead(c, "Move to another project", `“${esc(c.name)}” moves in ${/Mac/i.test(navigator.platform) ? "Finder" : "its folder"} too.`)}
      <label class="ns-q">${I.search}<input type="search" data-q placeholder="Search projects" aria-label="Search projects" autocomplete="off" spellcheck="false"></label>
      <div class="ns-list ns-one" role="listbox" aria-label="Projects"><div class="cl-more">Loading your projects…</div></div>
      <div class="hb-err" data-e role="alert"></div><div class="hb-acts"><button type="button" class="hb-btn ghost" data-x>Cancel</button></div>`, "ns one cl");
    const q = d.el.querySelector("[data-q]"), list = d.el.querySelector(".ns-list"), err = d.el.querySelector("[data-e]"); let busy = false;
    keysIn(d); clipWarn(c, go, d); d.el.querySelector("[data-x]").onclick = d.close; q.focus();
    if (!H.data) await load(); if (!H.data) { d.close(); return say("Couldn't load your projects"); }
    const when = p => p.opened || p.changed || "", all = H.data.projects.filter(p => p.exists && p.id !== c.project).sort((a, b) => when(b).localeCompare(when(a)));
    const row = p => `<div class="ns-row" role="option" tabindex="-1" data-id="${esc(p.id)}" aria-selected="false"><span class="ns-th">${p.pic ? `<img alt="" loading="lazy" src="${thumb(p)}" onerror="this.remove()">` : ""}<em>${initial(p)}</em></span><span class="ns-tx"><b title="${esc(p.path)}">${esc(p.name)}</b><small>${esc(where(p.path))}${p.stage ? " · " + esc(p.stage) : ""}</small></span><span class="ns-go-ic">${I.back}</span></div>`;
    const draw = () => {
      const w = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean), hit = all.filter(p => { const s = (p.name + " " + p.folder + " " + where(p.path)).toLowerCase(); return w.every(x => s.includes(x)); });
      list.innerHTML = hit.slice(0, 60).map(row).join("") + (hit.length > 60 ? `<div class="cl-more">${hit.length - 60} more: type part of a name to find them</div>` : hit.length ? "" : `<div class="cl-more">No project matches</div>`); R.reset(); list.scrollTop = 0;
    };
    const pick = async r => {
      const p = r && all.find(x => x.id === r.dataset.id); if (!p || busy) return; busy = true; err.textContent = ""; list.style.opacity = .5;
      const slow = setTimeout(() => say(`Moving ${c.name}…`), 700);   // another drive: it has to be copied across
      try { if (c.before) c.before(); await go({ do: "move", to: p.id }); d.close(); say(`Moved ${c.name} to ${p.name}`); done && done(); }
      catch (e) { busy = false; list.style.opacity = ""; err.textContent = e.message; } finally { clearTimeout(slow); }
    };
    const R = rover(list, { enter: pick, space: pick, top: q }); draw();
    q.addEventListener("input", draw);
    q.addEventListener("keydown", e => { if (e.key === "ArrowDown") { e.preventDefault(); const f = R.rows()[0]; if (f) R.to(f); } else if (e.key === "Enter") { e.preventDefault(); const rs = R.rows(); if (rs.length === 1) pick(rs[0]); else if (rs[0]) R.to(rs[0]); } });
    list.addEventListener("click", e => pick(e.target.closest(".ns-row")));
  }
  function linkContent(p) {
    const d = modal(`<h3>Link to Content OS</h3><p>Paste the link to this video's page in Content OS. The Content OS button on its card then opens that page.</p>
      <label class="f">Link<input type="text" data-u placeholder="${esc(H.data.contentHome)}/content/…" value="${esc(p.content || "")}" autocomplete="off"></label><div class="hb-err" data-e></div>
      <div class="hb-acts">${p.content ? `<button type="button" class="hb-btn ghost" data-rm>Remove link</button>` : ""}<span style="flex:1"></span><button type="button" class="hb-btn ghost" data-x>Cancel</button><button type="button" class="hb-btn primary" data-ok>Save</button></div>`);
    const inp = d.el.querySelector("[data-u]"); setTimeout(() => inp.focus(), 30);
    const save = async url => { try { await api({ action: "content", id: p.id, url }); d.close(); say(url ? "Linked to Content OS" : "Link removed"); load(true); } catch (e) { d.el.querySelector("[data-e]").textContent = e.message; } };
    inp.onkeydown = e => { e.stopPropagation(); if (e.key === "Enter") save(inp.value.trim()); };
    d.el.querySelector("[data-x]").onclick = d.close;
    d.el.querySelector("[data-ok]").onclick = () => save(inp.value.trim());
    const rm = d.el.querySelector("[data-rm]"); if (rm) rm.onclick = () => save("");
  }
  async function trash(p) {
    if (p.current) { await load(true); p = proj(p.id); if (!p) return; }   // the other tab may have closed it since the list was read
    const d = modal(`<h3>Delete "${esc(p.name)}"?</h3><p>${!p.exists ? "Its folder is missing, so this only takes it off the list." : p.current ? "It's open in another tab, so it can only be taken off this list. To move its folder to the Trash, go back to the Hub in that tab, or close it." : "Move its folder to the Trash, or just take it off this list. Trashed folders can be put back from the Trash."}</p>
      <div class="hb-where"><span title="${esc(p.path)}">${esc(p.path)}</span></div>
      <div class="hb-acts"><button type="button" class="hb-btn ghost" data-x>Cancel</button><button type="button" class="hb-btn" data-r>Remove from Hub only</button>${p.exists && !p.current ? `<button type="button" class="hb-btn danger" data-t>${I.trash}Move folder to Trash</button>` : ""}</div>`);
    d.el.querySelector("[data-x]").onclick = d.close;
    d.el.querySelector("[data-r]").onclick = async () => { try { await api({ action: "remove", id: p.id }); d.close(); say("Removed from the Hub. Its folder is untouched."); load(true); } catch (e) { say(e.message); } };
    const tb = d.el.querySelector("[data-t]"); if (tb) tb.onclick = async ev => { ev.target.disabled = true; H.trashing = true; try { const r = await api({ action: "trash", id: p.id }); if (r.boot) H.left = r.boot; d.close(); say(`"${p.name}" moved to the Trash`); load(true); } catch (e) { ev.target.disabled = false; say(e.message); } finally { H.trashing = false; } };
  }
  async function pick(prompt) { try { return (await api({ action: "pick", prompt })).path; } catch { return null; } }
  function newProject() {
    let where = (H.data && H.data.newIn) || "", files = [];
    const short = p => { const xs = p.split(/[\\/]/).filter(Boolean); return xs.length > 2 ? "…/" + xs.slice(-2).join("/") : p; };
    const d = modal(`<div class="hb-hd"><i>${I.plus}</i><div><h3>New project</h3><p>A folder with Footage and Exports, added to your Hub.</p></div></div>
      <label class="f">Name<input type="text" data-n placeholder="e.g. Product launch video" maxlength="80" autocomplete="off"></label>
      <div class="hb-err" data-e></div>
      <label class="f">Save in<div class="hb-where"><span data-w title="${esc(where)}" style="direction:ltr">${esc(short(where))}</span><button type="button" class="hb-btn" data-c>Change…</button></div></label>
      <label class="f">Footage <small>optional · copied in, your originals stay put</small>
        <div class="hb-drop" data-d tabindex="0">${I.upload}<span>Drop videos, sounds or pictures, or click to choose</span></div><input type="file" multiple accept="video/*,audio/*,image/*" hidden data-f>
        <div class="hb-files" data-l></div></label>
      <div class="hb-acts"><button type="button" class="hb-btn ghost" data-x>Cancel</button><button type="button" class="hb-btn primary" data-go>Create project</button></div>`);
    const $d = s => d.el.querySelector(s), nameIn = $d("[data-n]"), err = $d("[data-e]");
    setTimeout(() => nameIn.focus(), 30);
    nameIn.onkeydown = e => { e.stopPropagation(); if (e.key === "Enter") $d("[data-go]").click(); };
    $d("[data-x]").onclick = d.close;
    $d("[data-c]").onclick = async () => { const p = await pick("new"); if (p) { where = p; $d("[data-w]").textContent = short(p); $d("[data-w]").title = p; } };
    const list = () => { $d("[data-l]").innerHTML = files.map((f, i) => `<div><b>${esc(f.name)}</b><i data-p="${i}">${(f.size / 1048576).toFixed(f.size > 1048576 * 100 ? 0 : 1)} MB</i></div>`).join(""); };
    const add = fl => { for (const f of fl) if (/^(video|audio|image)\//.test(f.type) || /\.(mp4|mov|m4v|webm|mkv|avi|mp3|wav|m4a|aac|png|jpe?g|heic|webp|gif)$/i.test(f.name)) files.push(f); list(); };
    const drop = $d("[data-d]");
    drop.onclick = () => $d("[data-f]").click(); $d("[data-f]").onchange = e => add(e.target.files);
    drop.ondragover = e => { e.preventDefault(); drop.classList.add("over"); }; drop.ondragleave = () => drop.classList.remove("over");
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove("over"); add(e.dataTransfer.files); };
    $d("[data-go]").onclick = async ev => {
      const name = nameIn.value.replace(/\s+/g, " ").trim(); if (!name) { err.textContent = "Give it a name"; nameIn.focus(); return; }
      const b = ev.target; b.disabled = true; b.textContent = "Creating…"; err.textContent = "";
      let made;
      try { made = await api({ action: "create", name, where }); } catch (e) { err.textContent = e.message; b.disabled = false; b.textContent = "Create project"; return; }
      for (let i = 0; i < files.length; i++) {
        const f = files[i], tag = d.el.querySelector(`[data-p="${i}"]`);
        try { await upload(made.id, f, pct => { if (tag) tag.textContent = Math.round(pct * 100) + "%"; b.textContent = `Copying ${i + 1} of ${files.length}…`; }); if (tag) tag.textContent = "✓"; }
        catch { if (tag) tag.textContent = "failed"; }
      }
      try { await api({ action: "open", id: made.id }); } catch (e) { d.close(); say(e.message); load(true); return; }
      try { sessionStorage.removeItem("cutnote:resume"); } catch {}
      location.replace(location.pathname);
    };
  }
  function upload(id, f, onp) {
    return new Promise((res, rej) => {
      const x = new XMLHttpRequest();
      x.open("POST", `/api/hub/upload?id=${encodeURIComponent(id)}&name=${encodeURIComponent(f.name)}`);
      x.setRequestHeader("X-Cutnote", "1"); x.setRequestHeader("Content-Type", "application/octet-stream");
      x.upload.onprogress = e => e.lengthComputable && onp(e.loaded / e.total);
      x.onload = () => x.status < 300 ? res() : rej(new Error(x.responseText)); x.onerror = () => rej(new Error("upload failed"));
      x.send(f);
    });
  }
  function roots() {
    const d = modal(`<div class="hb-hd"><i>${I.folder}</i><div><h3>Watched folders</h3><p>New projects in these folders show up in your Hub by themselves.</p></div></div>
      <div class="hb-roots" data-r></div>
      <div class="hb-acts" style="justify-content:space-between;margin-top:14px"><button type="button" class="hb-btn" data-add>${I.plus}Add a folder…</button><button type="button" class="hb-btn primary" data-x>Done</button></div>`);
    const count = r => ((H.data && H.data.projects) || []).filter(p => p.path === r || p.path.startsWith(r.replace(/\/$/, "") + "/")).length;
    const paintR = () => {
      const rs = (H.data && H.data.roots) || [];
      d.el.querySelector("[data-r]").innerHTML = rs.length ? rs.map((r, i) => { const parts = r.split(/[\\/]/).filter(Boolean), n = count(r);
        return `<div class="hb-root"><span class="ic">${I.folder}</span><span class="tx"><b>${esc(parts[parts.length - 1] || r)}</b><small title="${esc(r)}">${esc(parts.slice(0, -1).join(" › ") || "/")}</small></span>
          <span class="n">${n} project${n === 1 ? "" : "s"}</span><button type="button" data-rm="${i}" title="Stop watching this folder" aria-label="Stop watching">✕</button></div>`; }).join("")
        : `<div class="hb-empty2">${I.folder}<span>No folders yet. Add the folder you keep your videos in.</span></div>`;
    };
    paintR();
    d.el.querySelector("[data-x]").onclick = () => { d.close(); load(); };
    d.el.querySelector("[data-add]").onclick = async () => { const p = await pick("roots"); if (!p) return; try { await api({ action: "addRoot", path: p }); await load(true); paintR(); } catch (e) { say(e.message); } };
    d.el.querySelector("[data-r]").onclick = async e => { const b = e.target.closest("[data-rm]"); if (!b) return; try { await api({ action: "removeRoot", path: H.data.roots[+b.dataset.rm] }); await load(true); paintR(); } catch (err) { say(err.message); } };
  }

  /* ---------- when a project can't load: what happened, steps to fix it, and a prompt to paste into Claude ---------- */
  const pcss = `
  .hb-dlg.hb-prob { width: min(492px, calc(100vw - 24px)); padding: 16px; border-radius: 18px; }
  .hb-prob .hb-hd { gap: 11px; margin-bottom: 12px; }
  .hb-prob .hb-hd i { width: 34px; height: 34px; border-radius: 10px; background: #ffb340; color: #2a1500; box-shadow: 0 4px 12px rgba(255,170,40,.3); }
  .hb-prob .hb-hd i svg { width: 17px; height: 17px; }
  .hb-prob .hb-hd h3 { font-size: 15.5px; line-height: 1.25; }
  .hb-prob .hb-hd p code { font-size: 11.5px; padding: 0 4px; border-radius: 4px; background: var(--panel-2); }
  .hb-prob .hb-x { top: 10px; right: 10px; width: 28px; height: 28px; font-size: 13px; }
  .hb-prob .ask { border-radius: 12px; border: 1px solid var(--line); background: var(--panel-2); overflow: hidden; }
  .hb-prob .ask .t { display: flex; align-items: center; gap: 7px; padding: 7px 7px 7px 11px; font-size: 12.5px; font-weight: 700; }
  .hb-prob .ask pre { margin: 0; padding: 2px 12px 16px; max-height: 124px; overflow: hidden auto; overscroll-behavior: contain; scrollbar-width: thin; font: 500 11px/1.5 ui-monospace, SF Mono, Menlo, monospace; color: var(--dim); white-space: pre-wrap; overflow-wrap: anywhere; user-select: text;
    -webkit-mask: linear-gradient(#000 calc(100% - 26px), transparent); mask: linear-gradient(#000 calc(100% - 26px), transparent); }
  .hb-prob .ask pre:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; border-radius: 8px; }
  .hb-prob .hb-acts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 12px; }
  .hb-prob .hb-acts .hb-btn { justify-content: center; min-width: 0; height: 36px; padding: 0 6px; gap: 6px; font-size: 12px; border-radius: 10px; transition: background .15s, border-color .15s, transform .15s; }
  .hb-prob .hb-acts .hb-btn:active { transform: scale(.97); }
  .hb-prob .hb-acts .hb-btn svg { flex: none; }
  /* copy: the label rolls up and "Copied" rolls in, drawing its tick, then it rolls back */
  .hb-cp { position: relative; display: grid; align-items: center; margin-left: auto; height: 28px; padding: 0 11px; border: 0; border-radius: 8px; overflow: hidden; cursor: pointer; background: var(--ink); color: var(--panel); font: 600 12px -apple-system, system-ui, sans-serif; white-space: nowrap; transition: background .2s ease, color .2s ease, transform .15s ease; }
  .hb-cp:hover { background: color-mix(in srgb, var(--ink) 86%, var(--panel)); } .hb-cp:active { transform: scale(.96); }
  .hb-cp:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .hb-cp > span { grid-area: 1 / 1; display: flex; align-items: center; justify-content: center; gap: 6px; transition: transform .42s cubic-bezier(.22,1,.36,1), opacity .26s ease, filter .3s ease; }
  .hb-cp svg { width: 13px; height: 13px; flex: none; }
  .hb-cp .b { transform: translateY(24px); opacity: 0; filter: blur(3px); }
  .hb-cp .b path { stroke-dasharray: 22; stroke-dashoffset: 22; transition: stroke-dashoffset .12s ease; }
  .hb-cp.done, .hb-cp.done:hover { background: var(--accent); color: var(--accent-ink); }
  .hb-cp.done .a { transform: translateY(-24px); opacity: 0; filter: blur(3px); }
  .hb-cp.done .b { transform: none; opacity: 1; filter: none; }
  .hb-cp.done .b path { stroke-dashoffset: 0; transition: stroke-dashoffset .34s cubic-bezier(.4,0,.2,1) .14s; }
  @media (max-width: 420px) { .hb-prob .hb-acts .hb-btn svg { display: none; } }
  @media (prefers-reduced-motion: reduce) { .hb-cp > span, .hb-cp .b path { transition: opacity .12s; } .hb-cp .a, .hb-cp .b { transform: none !important; filter: none !important; } }
  `;
  const pst = document.createElement("style"); pst.textContent = pcss; document.head.appendChild(pst);
  // Each prompt gives Claude what Cutnote already knows, the steps, the limits and how to check it worked, so it doesn't have to go looking
  const here = () => (typeof S !== "undefined" && S.info) || {};
  const NOTHING_LOST = "Don't delete, rename, move or overwrite anything.", SHORT = "Then tell me in two lines: the cause, and what you changed.";
  const lists = () => `curl -s ${location.origin}/api/info`;
  const PROBLEMS = {
    empty: (x) => { const i = here(), studio = i.layout === "studio"; return { t: "Nothing to play in this project",
      what: i.inside ? `No video or edit in here yet, only ${esc(i.inside)}.` : "This folder is empty. If it's on an external drive, check it's plugged in.",
      prompt: `Cutnote can't open this project because it has no video or edit to play. Find out why and get it opening.

Folder: ${x.path}
In it now: ${i.inside || "nothing"}
Cutnote looks for: ${studio ? 'edits in "Project/<name> Edit" (.html with data-composition-id) and videos in Exports' : "videos (.mp4 .mov .m4v .webm) or edits (.html with data-composition-id) anywhere in the folder"}

1. Read the notes in the folder, if any, to see what should be there.
2. Search my drives and the Trash for its videos, by the project's name.
3. If you find them, copy them into ${studio ? "Exports" : "the folder"}. If there's only raw footage, set the edit up. If it was never made, say so and stop.

Only copy. ${NOTHING_LOST}
Done when ${lists()} has something in "comps". ${SHORT}` }; },
    play: (x) => { const c = (typeof S !== "undefined" && S.comp) || {}, code = c.kind === "code"; return { t: "This video won't play",
      what: code ? "Something in this edit is broken. Try another version from the menu at the top." : "It may still be saving, or be a format browsers can't play. Try another version from the menu at the top.",
      prompt: `Cutnote can't play this ${code ? "edit" : "video"}. Find out why and fix it.

File: ${x.path}/${c.id || x.comp || ""}${x.detail ? `
Error: ${x.detail}` : ""}

${code ? `1. Check the HTML: missing files, script errors, a missing data-composition-id or duration.
2. Copy the file beside itself first, then fix only what stops it playing.` : `1. Run ffprobe on it: is it complete, and which codecs does it use?
2. If browsers can't play it, make a copy beside it with " (web)" on the end of its name: MP4, H.264, yuv420p, AAC, faststart.
3. If it's damaged or cut short, say so and stop.`}

${code ? "Change only that file. Don't delete, rename or move anything." : NOTHING_LOST}
Done when ${code ? "it plays in Cutnote with no console errors" : `the copy is listed by ${lists()}`}. ${SHORT}` }; },
    player: (x) => ({ t: "The video player isn't installed", what: "Run <code>npx hyperframes --version</code> once in a terminal, then try again.",
      prompt: `Cutnote can't play my edits because the HyperFrames player isn't installed. Install it.

1. Check node --version and npx --version work. If Node is missing, ask me before installing it.
2. Run npx --yes hyperframes --version (this downloads the player).
3. Run python3 "${here().app || "review.py"}" --doctor and fix what it says is missing.

Done when the doctor finishes with nothing missing. ${SHORT}` }),
    slow: (x) => { const c = (typeof S !== "undefined" && S.comp) || {}; return { t: "This is taking a while to load", what: "Big videos and sleeping drives can need a few more seconds. If it's still stuck, try again.",
      prompt: `A video in Cutnote opens but never finishes loading. Find out why and fix it.

File: ${x.path}/${c.id || ""}
Server: ${location.origin}

1. Check the drive responds and the file reads right to the end (ffprobe for a video; for an .html edit, check every file it points to exists).
2. Check the server answers: ${lists()}
3. If the video is too heavy to play, make a lighter copy beside it with " (web)" on the end of its name: MP4, H.264, 1080p, faststart.

${NOTHING_LOST}
${SHORT}` }; },
    missing: (x) => ({ t: "That project's folder is missing", what: `“${esc(x.name || "This project")}” isn't where it was. If it's on an external drive, plug it in and try again.`,
      prompt: `Cutnote can't find a project's folder. Find it and add it back.

Name: ${x.name || ""}
It was at: ${x.path}

1. Check the drive in that path is connected. If it isn't, tell me and stop.
2. Search my drives and the Trash for the folder: it may have been moved or renamed.
3. If you find it, run: python3 "${here().app || "review.py"}" --add "<the folder>" "${x.name || ""}"
4. If it's in the Trash, ask me before putting it back.

${NOTHING_LOST}
${SHORT}` }),
  };
  let probOpen = false;
  window.CutnoteProblem = (kind, x = {}) => {
    if (probOpen || !PROBLEMS[kind]) return;
    probOpen = true; boot.hide();
    const X = Object.assign({ path: (typeof S !== "undefined" && S.info && S.info.root) || "" }, x), P = PROBLEMS[kind](X);
    const d = modal(`<div class="hb-hd"><i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 8v5M12 16.5v.5"/><path d="M10.3 3.9L2.6 17.5A2 2 0 004.3 20.5h15.4a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" stroke-linejoin="round"/></svg></i><div><h3>${esc(P.t)}</h3><p>${P.what}</p></div></div>
      <div class="ask"><div class="t">${LOGO_EDITOR.replace('class="mk-ed"', 'class="mk-ed" style="width:15px;height:15px"')}Ask Claude to fix it<button type="button" class="hb-cp" data-cp aria-label="Copy the prompt"><span class="a"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/></svg>Copy prompt</span><span class="b" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>Copied</span></button></div><pre tabindex="0" aria-label="The prompt">${esc(P.prompt)}</pre></div>
      <div class="hb-acts"><button type="button" class="hb-btn" data-reload><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 10-2.3 6.3M20 5v6h-6"/></svg>Try again</button><button type="button" class="hb-btn" data-reveal>${I.folder}Show the folder</button><button type="button" class="hb-btn primary" data-hub>${LOGO_HUB.replace('class="mk-hub"', 'class="mk-hub" style="width:14px;height:14px"')}Open Cutnote Hub</button></div>`, "hb-prob");
    d.onclose = () => { probOpen = false; };   // however it closes: ✕, Esc, outside or a button
    const cp = d.el.querySelector("[data-cp]"), pre = d.el.querySelector("pre");
    cp.onclick = async () => {
      try { await navigator.clipboard.writeText(P.prompt); }
      catch { getSelection().selectAllChildren(pre); return say("Couldn't copy it: the prompt is selected, so press ⌘C"); }
      clearTimeout(cp._t); cp.classList.add("done"); cp.setAttribute("aria-label", "Copied");
      cp._t = setTimeout(() => { cp.classList.remove("done"); cp.setAttribute("aria-label", "Copy the prompt"); }, 2200);
    };
    d.el.querySelector("[data-reload]").onclick = () => location.reload();
    d.el.querySelector("[data-reveal]").onclick = () => { const id = x.id || (typeof S !== "undefined" && S.info && S.info.project); if (id) api({ action: "reveal", id }).catch(err => say(err.message)); };
    d.el.querySelector("[data-hub]").onclick = () => { d.close(); H.show(true); };
  };
  // an error raised before this file loaded still gets its card
  { if (typeof err === "function" && err.last) { const m = err.last; setTimeout(() => { if (err.last === m) err(m); }, 0); } }
  // nothing playable, or the video never loads: say so instead of leaving a blank editor
  setTimeout(function watchLoad() {
    if (typeof S === "undefined" || !S.info) return setTimeout(watchLoad, 500);
    if (!S.info.comps || !S.info.comps.length) return;   // the "nothing to play" case is reported as it happens
    const t0 = Date.now();
    (function wait() {
      if (S.player && S.player.ready) return;
      if (Date.now() - t0 > 25000) { if (!document.querySelector("#hub.on, .hb-modal") && !document.body.classList.contains("hub-on")) window.CutnoteProblem("slow"); return; }
      setTimeout(wait, 1000);
    })();
  }, 1500);

  /* ---------- the guided tour: a spotlight walks round the Hub; Skip at every step; ends on the way back ---------- */
  const tcss = `
  #hbTour { position: fixed; inset: 0; z-index: 360; pointer-events: none; opacity: 0; transition: opacity .32s ease; }
  #hbTour.on { opacity: 1; }
  /* one even ring: 2px lime, a soft glow outside it, then the dim. Whole-pixel rects, kept inside the window */
  #hbTour .hole { position: fixed; left: 50%; top: 50%; width: 0; height: 0; border-radius: 14px;
    box-shadow: 0 0 0 2px var(--accent), 0 0 20px 3px rgba(198,244,50,.32), 0 0 0 9999px rgba(8,10,16,.58);
    transition: left .5s cubic-bezier(.22,1,.36,1), top .5s cubic-bezier(.22,1,.36,1), width .5s cubic-bezier(.22,1,.36,1), height .5s cubic-bezier(.22,1,.36,1), border-radius .5s cubic-bezier(.22,1,.36,1), box-shadow .35s ease; }
  #hbTour .hole.none { box-shadow: 0 0 0 2px rgba(198,244,50,0), 0 0 20px 3px rgba(198,244,50,0), 0 0 0 9999px rgba(8,10,16,.58); }
  #hbTour .still { transition: none !important; }
  #hbTour .tip { position: fixed; left: 0; top: 0; width: min(370px, calc(100vw - 32px)); max-height: calc(100dvh - 32px); overflow: auto; overscroll-behavior: contain; padding: 18px 18px 14px; border-radius: 18px;
    background: var(--panel); color: var(--ink); pointer-events: auto; box-shadow: 0 30px 80px rgba(0,0,0,.35), 0 0 0 1px var(--line);
    transition: opacity .28s ease, transform .42s cubic-bezier(.22,1,.36,1); }
  #hbTour .tip.out { opacity: 0; transform: translateY(6px) scale(.985); transition: opacity .14s ease, transform .2s ease; }
  #hbTour .tip .ic { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; background: var(--ink); color: var(--accent); margin-bottom: 12px; --mk-bg: var(--ink); }
  #hbTour .tip .ic svg { width: 24px; height: 24px; overflow: visible; }
  #hbTour .tip .ic.lime { background: var(--accent); color: var(--accent-ink); --mk-bg: var(--accent); }
  #hbTour .tip small { display: block; font-size: 11px; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; color: var(--accent-text, var(--dim)); margin-bottom: 4px; }
  #hbTour .tip h4 { margin: 0 0 6px; font-size: 17px; letter-spacing: -.01em; overflow-wrap: anywhere; }
  #hbTour .tip p { margin: 0; color: var(--dim); font-size: 13px; line-height: 1.5; }
  #hbTour .tip p kbd { font-size: 11px; }
  #hbTour .row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 8px; margin-top: 16px; }
  #hbTour .dots { display: flex; gap: 5px; margin-right: auto; padding: 4px 0; }
  #hbTour .dots i { width: 6px; height: 6px; border-radius: 3px; background: var(--line-2); transition: width .35s cubic-bezier(.22,1,.36,1), background .3s; }
  #hbTour .dots i.on { width: 18px; background: var(--accent); }
  #hbTour .btns { display: flex; gap: 8px; margin-left: auto; }
  #hbTour .row button { flex: none; white-space: nowrap; height: 34px; padding: 0 14px; border-radius: 9px; border: 0; font: 700 12.5px -apple-system, system-ui, sans-serif; cursor: pointer; }
  #hbTour .row button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  #hbTour .skip { background: none; color: var(--dim); } #hbTour .skip:hover { color: var(--ink); background: var(--hover); }
  #hbTour .next { background: var(--ink); color: var(--panel); }
  #hbTour .next.lime { background: var(--accent); color: var(--accent-ink); }
  @media (prefers-reduced-motion: reduce) { #hbTour, #hbTour .hole, #hbTour .tip, #hbTour .dots i { transition: none !important; } }
  #hub.touring .hb-card.cur .hb-more, #hub.touring .hb-card:nth-child(2) .hb-more { opacity: 1; }`;
  const tst = document.createElement("style"); tst.textContent = tcss; document.head.appendChild(tst);
  const firstCard = () => grid.querySelector(".hb-card.cur") || grid.querySelector(".hb-card");
  const STEPS = [
    { ic: LOGO_HUB, k: "Cutnote Hub", t: "All your projects in one place", p: "Every video project on this computer lives here. Take a 20-second look round, or skip and explore.", next: "Show me round", lime: true },
    { el: firstCard, r: 22, k: "Projects", t: "Open any project", p: "Each card shows a frame from the footage, its open notes and when you last edited it. Click one and the editor switches to it." },
    { el: () => { const c = firstCard(); return c && c.querySelector(".hb-more"); }, pad: 6, k: "More", t: "Rename, find or tidy up", p: "Rename it (only the name here changes, never the folder), show it in your file manager, change its stack under More, or delete it: off this list, or into the Trash." },
    { el: () => hub.querySelector('.hb-top [data-a="new"]'), pad: 6, k: "New project", t: "Start a new video", p: "Name it and drop in your footage. Cutnote makes the folder, copies the footage in and opens it." },
    { el: () => hub.querySelector('[data-a="roots"]'), pad: 6, k: "Folders", t: "Projects find their own way here", p: "Point the Hub at the folders you keep videos in and new projects show up by themselves, including ones your AI assistant makes." },
    { el: () => hub.querySelector('[data-a="newstack"]'), pad: 6, k: "Stacks", t: "Group projects into stacks", p: "Make a stack for a series or a client and drag projects onto it, or let it fill itself from a folder. Stacks can go inside stacks. Folders on disk never move." },
    { el: () => { const s = hub.querySelector("[data-stages]"); return s && !s.hidden ? s : sortEl; }, pad: 6, k: "Stages", t: "See what's where", p: "On a Mac, tag a video's folder in Finder (Part filmed, Filmed, Editing, Finished, Scheduled or Posted) and filter by it here." },
    { el: () => { const q = hub.querySelector(".hb-search"); return q && q.offsetWidth ? q : sortEl; }, pad: 6, k: "Search", t: "Find anything fast", p: "Search by name or folder, and sort by recent, last edited, newest or name. <kbd>⌘F</kbd> jumps here." },
    { el: () => hub.querySelector("[data-hbrand] .brandBtn"), pad: 6, k: "Back to editing", t: "Getting back to the editor", p: "Hover <b>Cutnote Hub</b> at the top left and pick <b>Cutnote Editor</b>, or press <kbd>Esc</kbd>. It's the same menu in both places.", next: "Got it", lime: true },
  ];
  // the editor's walk-round: new people see this first, and it hands over to the Hub tour at the end
  const side = name => { if (window.SidePane) { if (!SidePane.isOpen()) SidePane.setOpen(true, true); if (name) SidePane.show(name); } };
  const EDITOR_STEPS = [
    { ic: LOGO_EDITOR, icLime: true, k: "Cutnote Editor", t: "Welcome to Cutnote", p: "Review a video, leave notes and cut it, then your AI assistant builds the changes. Here's a one-minute look round, or skip and explore.", next: "Show me round", lime: true },
    { el: () => $("#frame"), pad: 4, r: 16, k: "The video", t: "It plays live, right here", p: "Your edit plays as it really is. With the select tool, click anything on it to move it, resize it from a corner, or double-click to change its words." },
    { el: () => $("#tools"), pad: 6, k: "Drawing", t: "Point at things", p: "Scribble <kbd>P</kbd> or draw a box <kbd>R</kbd> on any frame, in any colour. Drawings are saved with your note." },
    { el: () => $("#transport"), fit: true, pad: 6, k: "Playback", t: "Play and step", p: "<kbd>Space</kbd> plays, <kbd>←</kbd> <kbd>→</kbd> step a frame, <kbd>J</kbd> <kbd>K</kbd> <kbd>L</kbd> work too. The readout shows the time and the frame; zoom the timeline on the right." },
    { el: () => $("#tlbar"), fit: true, pad: 6, k: "Editing tools", t: "Cut like a real editor", p: "Select, Slip, Roll and Blade; split at the playhead, trim the start or end, change a clip's speed for slow motion. Snap, Loop and the playback speed sit here too, and the gear sets the magnetic timeline." },
    { el: () => [$("#tlgrip"), $("#tlwrap")], pad: 0, r: 10, k: "Timeline", t: "Everything on its own track", p: "Drag clips to move them, pull their edges to trim, drag up or down to layer. The eye hides a track and the speaker mutes it." },
    { el: () => $("#sideTabs"), pad: 4, before: () => side(), k: "Sidebar", t: "Notes, Library, Captions, Sounds", p: "Animated overlays, caption styles and 50 sound effects: drag any of them onto the video or the timeline." },
    { el: () => $("#compose"), pad: 6, before: () => side("notes"), k: "Notes", t: "Tell your AI what to change", p: "Press <kbd>N</kbd> at any moment, type what should change and press <kbd>Enter</kbd>. Your AI assistant reads the notes and makes the changes." },
    { el: () => $("#approve"), pad: 6, k: "Approve", t: "Sign off when it's right", p: "Approve the exact version you're happy with. Nothing gets rendered until you do." },
    { el: () => $("#brandBtn"), pad: 6, k: "Your projects", t: "Every project lives in the Hub", p: "Hover <b>Cutnote Editor</b> any time to switch to <b>Cutnote Hub</b>, your project manager. Want a quick look at it now?", next: "Show me the Hub", lime: true, last: "Finish" },
  ];
  let tourEl = null, tourK = 0, tourKind = "hub", tourSteps = STEPS, tourSwap = 0, tourBusy = false, tourR = null;
  function tourDone(skipped, keep) {
    if (!tourEl) return;
    hub.classList.remove("touring");
    try { localStorage.setItem(tourKind === "editor" ? "cutnote:edtour" : "cutnote:hubtour", "done"); } catch {}
    if (skipped) say(tourKind === "editor" ? "Tour skipped. Replay it from the Cutnote menu: Take the tour" : "Tour skipped. To get back to the editor: hover Cutnote Hub at the top left, or press Esc");
    tourSwap++;
    if (keep) {   // handing over to the Hub tour: the dim stays, the card fades and the spotlight lets go
      tourBusy = true; tourEl.querySelector(".tip").classList.add("out"); tourR = null; placeHole(false); return;
    }
    const el = tourEl; tourEl = null; tourBusy = false;
    el.classList.remove("on"); setTimeout(() => el.remove(), mo() ? 0 : 340);
  }
  // the spotlight's rect: the target (or its children's extent when its own box has uneven padding), padded,
  // rounded to whole pixels and kept inside the window so the ring is never cut off
  function tourRect(st) {
    const got = st.el && st.el(); if (!got) return null;
    const els = (Array.isArray(got) ? got : [got]).filter(Boolean); if (!els.length) return null;
    els[0].scrollIntoView({ block: "nearest", inline: "nearest" });
    let L = Infinity, T = Infinity, R = -Infinity, B = -Infinity;
    const add = r => { if (r.width < 1 || r.height < 1) return; L = Math.min(L, r.left); T = Math.min(T, r.top); R = Math.max(R, r.right); B = Math.max(B, r.bottom); };
    for (const el of els) {
      if (st.fit) { for (const c of el.children) if (getComputedStyle(c).position !== "fixed") add(c.getBoundingClientRect()); }
      else add(el.getBoundingClientRect());
    }
    if (!isFinite(L)) return null;
    // m keeps the 2px ring on screen; near an edge the padding shrinks on every side alike, so the ring stays even
    const m = 4, room = Math.min(L - m, T - m, innerWidth - m - R, innerHeight - m - B), pad = Math.max(Math.min(st.pad != null ? st.pad : 8, room), Math.min(2, st.pad != null ? st.pad : 8));
    L = Math.max(m, Math.round(L - pad)); T = Math.max(m, Math.round(T - pad)); R = Math.min(innerWidth - m, Math.round(R + pad)); B = Math.min(innerHeight - m, Math.round(B + pad));
    if (R - L < 12 || B - T < 12) return null;
    return { left: L, top: T, right: R, bottom: B, width: R - L, height: B - T };
  }
  function placeHole(instant) {
    const hole = tourEl.querySelector(".hole"), r = tourR, st = tourSteps[tourK];
    if (instant) hole.classList.add("still");
    if (r) Object.assign(hole.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px", borderRadius: (st && st.r != null ? st.r : 14) + "px" });
    else Object.assign(hole.style, { left: Math.round(innerWidth / 2) + "px", top: Math.round(innerHeight / 2) + "px", width: "0px", height: "0px", borderRadius: "14px" });
    hole.classList.toggle("none", !r);
    if (instant) { void hole.offsetWidth; hole.classList.remove("still"); }
  }
  // the card sits beside the spotlight, wherever it fits
  function placeTip() {
    const tip = tourEl.querySelector(".tip"), r = tourR, tw = tip.offsetWidth, th = tip.offsetHeight, m = 16;
    let x, y;
    if (!r) { x = (innerWidth - tw) / 2; y = (innerHeight - th) / 2; }
    else if (r.right + m + tw <= innerWidth - m) { x = r.right + m; y = r.top; }
    else if (r.left - m - tw >= m) { x = r.left - m - tw; y = r.top; }
    else { x = r.left + r.width / 2 - tw / 2; y = r.bottom + m; if (y + th > innerHeight - m) y = r.top - m - th; }
    tip.style.left = Math.round(Math.max(m, Math.min(innerWidth - tw - m, x))) + "px"; tip.style.top = Math.round(Math.max(m, Math.min(innerHeight - th - m, y))) + "px";
  }
  function tourPlace() { if (!tourEl || tourBusy) return; tourR = tourRect(tourSteps[tourK]); placeHole(true); placeTip(); }
  // a step: the spotlight glides from where it was while the card fades out, swaps its words and fades back in beside it
  function tourStep(first) {
    const STEPS = tourSteps, st = STEPS[tourK], tip = tourEl.querySelector(".tip"), n = ++tourSwap;
    if (st.before) st.before();
    if (tourKind === "editor" && tourK === STEPS.length - 1) warm();   // it offers the Hub next
    tourR = tourRect(st); placeHole(first);
    const fill = () => {
      if (n !== tourSwap || !tourEl) return;
      tip.innerHTML = `${st.ic ? `<div class="ic${st.icLime ? " lime" : ""}">${st.ic}</div>` : ""}<small>${st.k}</small><h4>${st.t}</h4><p>${st.p}</p>
        <div class="row"><div class="dots" aria-label="Step ${tourK + 1} of ${STEPS.length}">${STEPS.map((_, i) => `<i class="${i === tourK ? "on" : ""}"></i>`).join("")}</div><div class="btns">
        ${tourK < STEPS.length - 1 ? `<button type="button" class="skip" data-t="skip">Skip tour</button>` : st.last ? `<button type="button" class="skip" data-t="finish">${st.last}</button>` : `<button type="button" class="skip" data-t="prev">Back</button>`}
        <button type="button" class="next${st.lime ? " lime" : ""}" data-t="next">${st.next || "Next"}</button></div></div>`;
      placeTip();
      requestAnimationFrame(() => requestAnimationFrame(() => { if (n !== tourSwap || !tourEl) return; tip.classList.remove("out"); const b = tip.querySelector(".next"); if (b) b.focus({ preventScroll: true }); }));
      if (st.before) setTimeout(() => { if (n === tourSwap) tourPlace(); }, 380);   // the sidebar slides open: measure again once it has
    };
    if (first || mo() || tip.classList.contains("out")) { tip.classList.add("out"); fill(); }
    else { tip.classList.add("out"); setTimeout(fill, 150); }
  }
  function startTour(kind) {
    tourBusy = false;
    tourKind = kind; tourSteps = kind === "editor" ? EDITOR_STEPS : STEPS; tourK = 0;
    hub.classList.toggle("touring", kind === "hub");
    const fresh = !tourEl;
    if (fresh) {
      tourEl = document.createElement("div"); tourEl.id = "hbTour";
      tourEl.innerHTML = `<div class="hole none"></div><div class="tip out" role="dialog" aria-modal="true"></div>`;
      document.body.appendChild(tourEl);
      tourEl.addEventListener("click", e => {
        const b = e.target.closest("[data-t]"); if (!b || tourBusy) return;
        if (b.dataset.t === "skip") return tourDone(true);
        if (b.dataset.t === "finish") return tourDone(false);
        if (b.dataset.t === "prev") { tourK = Math.max(0, tourK - 1); return tourStep(false); }
        if (tourK >= tourSteps.length - 1) {
          if (tourKind === "editor") { tourDone(false, true); H.tour(true); }   // the editor tour ends by walking into the Hub
          else tourDone(false);
          return;
        }
        tourK++; tourStep(false);
      });
    }
    tourEl.querySelector(".tip").setAttribute("aria-label", (kind === "editor" ? "Cutnote Editor" : "Cutnote Hub") + " tour");
    tourStep(fresh);
    if (fresh) requestAnimationFrame(() => requestAnimationFrame(() => tourEl && tourEl.classList.add("on")));
  }
  H.tour = async (open) => {
    try { if (open && !document.body.classList.contains("hub-on")) H.show(true, true); await openings; await load(); }
    catch (e) { if (tourBusy) tourDone(false); throw e; }   // never leave the dim layer stuck
    // let the Hub finish opening before the spotlight comes in: one movement at a time
    const wait = mo() ? 0 : 320 - (performance.now() - (H.openedAt || 0));
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    if (!document.body.classList.contains("hub-on")) { if (tourBusy) tourDone(false); return; }
    startTour("hub");
  };
  H.editorTour = () => { if (document.body.classList.contains("hub-on")) H.show(false); if (typeof S !== "undefined" && S.playing && typeof pause === "function") pause(); startTour("editor"); };
  // someone new: the editor tour first (the Hub tour follows from its last step). It waits until What's new has been
  // closed, and never runs after an update: someone updating already knows Cutnote (Take the tour is in the menu).
  (async () => {
    for (let i = 0; i < 50 && !window.CutnoteIntro; i++) await new Promise(r => setTimeout(r, 100));
    let intro = { updated: false, firstRun: false };
    try { if (window.CutnoteIntro) intro = await window.CutnoteIntro; } catch {}
    if (intro.updated) { try { localStorage.setItem("cutnote:edtour", "done"); } catch {} return; }
    let fresh = false; try { fresh = intro.firstRun && localStorage.getItem("cutnote:edtour") !== "done"; } catch {}
    if (!fresh || location.hash === "#hub") return;
    const until = Date.now() + 20000;
    const go = () => {
      if (typeof S !== "undefined" && S.player && S.player.ready && !document.querySelector("#wnew")) setTimeout(() => !tourEl && H.editorTour(), 700);
      else if (Date.now() < until) setTimeout(go, 400);
    };
    go();
  })();
  addEventListener("resize", () => tourPlace());
  document.addEventListener("click", e => { const a = e.target.closest("[data-tour]"); if (!a) return; e.preventDefault(); document.querySelectorAll(".open").forEach(x => x.classList.remove("open")); H.editorTour(); });
  document.addEventListener("keydown", e => {
    if (!tourEl) return;
    if (tourBusy) { if (["Escape", "Enter", "ArrowRight", "ArrowLeft", " "].includes(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); } return; }
    if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); tourDone(true); }
    else if (e.key === "ArrowRight" || e.key === "Enter") { e.preventDefault(); e.stopImmediatePropagation(); const b = tourEl.querySelector(".next"); if (b) b.click(); }
    else if (e.key === "ArrowLeft" && tourK > 0) { e.preventDefault(); e.stopImmediatePropagation(); tourK--; tourStep(false); }
  }, true);

  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && boot.kind === "hub") { e.preventDefault(); e.stopImmediatePropagation(); H.show(false); return; }   // changed your mind while it loads
    if (e.key === "Escape" && menuEl) { e.preventDefault(); e.stopImmediatePropagation(); closeMenu(true); return; }
    if (!document.body.classList.contains("hub-on")) return;
    if (document.querySelector(".hb-modal:not(.out)")) return;   // a sheet is open: it has the keys
    if (e.key === "Escape" && !menuEl && !(e.target.closest && e.target.closest("[contenteditable=true]"))) { e.preventDefault(); if (H.stage) { H.stage = ""; mainEl.scrollTop = 0; paint({ exit: true, stagger: true }); } else if (H.stack) go(upId()); else H.show(false); }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") { e.preventDefault(); hub.querySelector("[data-q]").focus(); }
  }, true);
  addEventListener("hashchange", () => H.show(location.hash === "#hub"));
  if (location.hash === "#hub") H.show(true);
  // the title follows the project's Hub name once the page knows it
  let tries = 0; const naming = setInterval(() => { if (++tries > 300) clearInterval(naming); if (typeof S !== "undefined" && S.info) { clearInterval(naming); const n = S.info.name || S.info.video; title.textContent = n; document.title = n + " · Cutnote"; } }, 200);
})();
