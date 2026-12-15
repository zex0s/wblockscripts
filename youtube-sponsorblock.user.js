// ==UserScript==
// @name         YouTube SponsorBlock
// @namespace    https://github.com/zex0s
// @version      1.10.0
// @description  Skips sponsors and other segments using SponsorBlock data, automatically or with a skip button, colours them on the progress bar and shows a notice when it skips. Settings are in the player settings menu.
// @match        https://www.youtube.com/*
// @grant        none
// @run-at       document-start
// @license      MIT
// @downloadURL  https://raw.githubusercontent.com/zex0s/wblockscripts/main/youtube-sponsorblock.user.js
// @updateURL    https://raw.githubusercontent.com/zex0s/wblockscripts/main/youtube-sponsorblock.user.js
// ==/UserScript==

// Segment data comes from SponsorBlock (https://sponsor.ajay.app), CC BY-NC-SA 4.0.
// Only the first 4 hex characters of the video ID's SHA-256 are sent, not the ID.

(function () {
  "use strict";

  const API = "https://sponsor.ajay.app/api/skipSegments/";
  const VERSION = "1.10.0"; // keep in step with @version above (shown at the bottom of the menu)
  const CATEGORIES = {
    // Defaults for a new user. skip: auto skip; manual: skip button; bar/graph: where the
    // colour shows; endCountdown: off, last5 or whole. Notices are on for all of them unless
    // Notification position is Off.
    sponsor: { name: "Sponsor", color: "#00d400", skip: true, manual: false, bar: true, graph: true, endCountdown: "whole" },
    selfpromo: { name: "Self-promotion", color: "#ffff00", skip: false, manual: true, bar: true, graph: true, endCountdown: "last5" },
    interaction: { name: "Interaction reminder", color: "#cc00ff", skip: false, manual: true, bar: true, graph: false, endCountdown: "whole" },
    intro: { name: "Intro", color: "#00ffff", skip: false, manual: true, bar: true, graph: false, endCountdown: "off" },
    outro: { name: "Endcards/credits", color: "#0202ed", skip: false, manual: false, bar: true, graph: false, endCountdown: "last5" },
    preview: { name: "Preview/recap", color: "#008fd6", skip: false, manual: true, bar: true, graph: false, endCountdown: "last5" },
    hook: { name: "Hook/greetings", color: "#395699", skip: false, manual: true, bar: false, graph: false, endCountdown: "off" },
    filler: { name: "Filler tangent", color: "#7300ff", skip: false, manual: false, bar: false, graph: false, endCountdown: "off" },
    music_offtopic: { name: "Non-music section", color: "#ff9900", skip: false, manual: false, bar: false, graph: false, endCountdown: "off" },
  };
  // Labels about the whole video (SponsorBlock "full" action), not a time range.
  const VIDEO_LABELS = {
    exclusive_access: { name: "Exclusive access" }, // the creator got the product or access free or subsidised
  };
  const STORE = "ytsb-settings";
  // "off" turns skip notices off for every category.
  const POSITIONS = {
    off: "Off",
    "top-left": "Top left",
    "top-middle": "Top middle",
    "top-right": "Top right",
    "bottom-left": "Bottom left",
    "bottom-middle": "Bottom middle",
    "bottom-right": "Bottom right",
  };
  const POSITION_STORE = "ytsb-position";
  let position = POSITIONS[localStorage.getItem(POSITION_STORE)] ? localStorage.getItem(POSITION_STORE) : "top-right";
  // How segments show on the seek bar (only categories whose Show includes the bar):
  // off = none, unplayed = cleared as the red played part passes, all = also over the red part.
  const BAR_MODES = { off: "Hidden", unplayed: "Show", all: "Show over red bar" };
  const BAR_STORE = "ytsb-bar-mode";
  let barMode = BAR_MODES[localStorage.getItem(BAR_STORE)] ? localStorage.getItem(BAR_STORE) : "unplayed";
  // How strong the category colours are, for all categories: on the bar (and the
  // menu and notice dots, which match it) and in the "most replayed" graph.
  // 0% to 100% in 5% steps, set on a page like YouTube's Playback speed.
  const BAR_STRENGTH_STORE = "ytsb-bar-strength";
  const GRAPH_STRENGTH_STORE = "ytsb-graph-strength";
  const clampStrength = (v) => Math.min(1, Math.max(0, Math.round(v * 20) / 20));
  const storedStrength = (key, fallback) => {
    const v = parseFloat(localStorage.getItem(key));
    return v >= 0 && v <= 1 ? clampStrength(v) : fallback;
  };
  let barStrength = storedStrength(BAR_STRENGTH_STORE, 0.5);
  let graphStrength = storedStrength(GRAPH_STRENGTH_STORE, 0.75);
  // Played part on the graph: every section shown at all (bar or graph) is also coloured on the
  // "most replayed" graph up to where playback is, like the red bar's played part (on by default).
  const GRAPH_PLAYED_STORE = "ytsb-graph-played";
  let graphPlayed = localStorage.getItem(GRAPH_PLAYED_STORE) !== "false";
  // Skip button follows the controls: above them while they show, lower down when they hide (on
  // by default). Off: it stays where it is with the controls showing, above them, all the time.
  const SKIP_FOLLOWS_STORE = "ytsb-skip-follows";
  let skipFollows = localStorage.getItem(SKIP_FOLLOWS_STORE) !== "false";
  const percent = (v) => Math.round(v * 100) + "%";
  // How long one-off notices stay up, 1 to 10 seconds in half seconds (default 3).
  const NOTICE_STORE = "ytsb-notice-seconds";
  let noticeSeconds = (() => {
    const v = parseFloat(localStorage.getItem(NOTICE_STORE));
    return v >= 1 && v <= 10 ? Math.round(v * 2) / 2 : 4;
  })();
  const seconds = (v) => `${v}s`;
  const COUNTDOWN_STORE = "ytsb-countdown";
  let countdown = localStorage.getItem(COUNTDOWN_STORE) !== "false"; // on by default

  // ==================== SETTINGS ====================

  function loadSettings() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(STORE)) || {};
    } catch {}
    // Settings saved before the current defaults (no _v) still carry the old
    // "skip self-promotion" default: keep only their colours.
    const old = saved._v !== DEFAULTS_VERSION;
    const s = {};
    for (const [k, d] of Object.entries(CATEGORIES)) {
      const mine = saved[k];
      const { name, ...defaults } = d;
      // Nothing of this category saved (new user, or the oldest settings): the defaults above.
      if (old || !mine) {
        s[k] = { ...defaults, color: mine?.color ?? d.color };
        continue;
      }
      // Saved by an older version, before some fields existed: those follow what was saved.
      s[k] = { color: d.color, bar: d.bar, skip: d.skip, manual: false, ...mine };
      s[k].graph ??= s[k].bar; // "most replayed" graph colouring: as the bar until chosen separately
      // Countdown to end, until chosen: the whole section for sponsors, the last 5 seconds for
      // other categories that are skipped or shown, off for the rest.
      s[k].endCountdown ??= k === "sponsor" ? "whole" : s[k].skip || s[k].manual || s[k].bar || s[k].graph ? "last5" : "off";
    }
    return s;
  }
  const DEFAULTS_VERSION = 2;

  // The bar draws colours at 50% over YouTube's track; dots copy that look so they match.
  const barColor = (c) => {
    const alpha = Math.round(barStrength * 255).toString(16).padStart(2, "0");
    return `linear-gradient(${c}${alpha}, ${c}${alpha}), rgba(255, 255, 255, .2)`;
  };

  const settings = loadSettings();
  // Skipped one way or the other: automatically (skip) or with the skip button (manual).
  const skips = (cat) => !!(settings[cat]?.skip || settings[cat]?.manual);
  const SKIP_MODES = { off: "No skip", manual: "Manual skip", auto: "Auto skip" };
  const skipMode = (c) => (c.skip ? "auto" : c.manual ? "manual" : "off");
  // Where a category's colour shows: the seek bar, the "most replayed" graph above it, both or neither.
  const SHOW_MODES = { both: "Bar and graph", bar: "Bar only", graph: "Graph only", none: "Hidden" };
  const showMode = (c) => (c.bar ? (c.graph ? "both" : "bar") : c.graph ? "graph" : "none");

  function saveSettings() {
    localStorage.setItem(STORE, JSON.stringify({ ...settings, _v: DEFAULTS_VERSION }));
  }

  // ==================== HELPERS ====================

  // Elements are built with createElement: YouTube's Trusted Types policy blocks innerHTML.
  function el(tag, props = {}, ...children) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (k in e) e[k] = v;
      else e.setAttribute(k, v);
    }
    e.append(...children);
    return e;
  }

  const CSS = `
    /* Inside YouTube's track piece, above its played (34) and hover (35) layers. */
    .ytsb-strip { position: absolute; top: 0; left: 0; width: 100%; height: 100%; margin: 0; padding: 0; list-style: none;
      pointer-events: none; z-index: 36; opacity: 0.5; }
    /* Opaque inside the 50% strip, so where segments overlap the top one covers the rest instead of mixing. */
    .ytsb-strip li { position: absolute; top: 0; height: 100%; min-width: 1px; }    /* The pill itself is YouTube's hold-for-2x overlay (.ytp-speedmaster-user-edu); we only place it. */
    .ytsb-toast { position: absolute; z-index: 70; pointer-events: none; opacity: 0; transition: opacity .2s; }
    .ytsb-toast.ytsb-show { opacity: 1; }
    /* Faint edge, and a timer line tracing it clockwise until the notice ends (dark on a hovered, light bubble). */
    .ytsb-toast .ytp-speedmaster-user-edu { position: relative; overflow: hidden; isolation: isolate;
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .14); }
    .ytsb-edge { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
    .ytsb-edge path { fill: none; stroke: rgba(255, 255, 255, .35); stroke-width: 1.5; stroke-linecap: round; transition: stroke .25s; }
    .ytsb-toast.ytsb-clickable .ytsb-hover .ytsb-edge path { stroke: rgba(0, 0, 0, .3); }
    /* Skip button, like YouTube's skip-ad / Netflix's skip intro: above the controls, lower when they hide. */
    /* One pill. On hover it grows to the left, revealing a round dismiss (x) inside it, so the player stays clean.
       The wrapper's transparent left padding is where the x will be: pointing there grows the pill too, so the x
       can be reached directly, without passing over the skip text first. */
    /* --ytsb-wm: room taken by the channel watermark, when it shows there (set from the script). */
    .ytsb-skipwrap { position: absolute; right: max(12px, var(--ytsb-wm, 0px)); bottom: 80px; z-index: 71; display: flex; justify-content: flex-end;
      padding-left: 44px; opacity: 0; pointer-events: none; transition: opacity .2s, bottom .25s; }
    .ytsb-skipwrap.ytsb-show { opacity: 1; pointer-events: auto; }
    .ytsb-pill { display: flex; align-items: center; height: 40px; border-radius: 20px; overflow: hidden;
      background: rgba(0, 0, 0, .6); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .14); }
    /* Unless it stays put (Skip button follows controls off): then it keeps this place throughout. */
    .ytp-autohide:not(.ytsb-skip-fixed) .ytsb-skipwrap { bottom: 24px; }
    .ytsb-dwrap { display: flex; align-items: center; flex: none; width: 0; height: 100%; overflow: hidden; transition: width .25s ease; }
    .ytsb-skipwrap:hover .ytsb-dwrap, .ytsb-skipwrap:focus-within .ytsb-dwrap { width: 40px; }
    .ytsb-dismiss { display: flex; align-items: center; justify-content: center; flex: none; width: 32px; height: 32px;
      margin-left: 4px; padding: 0; border: none; border-radius: 50%; cursor: pointer; background: transparent; color: #fff;
      opacity: 0; transform: scale(.6); transition: opacity .2s, transform .25s ease, background-color .1s, color .1s; }
    .ytsb-skipwrap:hover .ytsb-dismiss, .ytsb-dismiss:focus-visible { opacity: 1; transform: none; }
    .ytsb-dismiss svg { width: 18px; height: 18px; fill: currentColor; }
    .ytsb-skip { display: flex; align-items: center; gap: 4px; height: 100%; padding: 0 12px 0 18px; border: none;
      border-radius: 20px; cursor: pointer; background: transparent; color: #fff;
      font: 500 14px/18.2px "YouTube Noto", Roboto, Arial, Helvetica, sans-serif; white-space: nowrap; /* as the notices */
      transition: background-color .1s, color .1s, padding-left .25s ease; }
    .ytsb-skipwrap:hover .ytsb-skip, .ytsb-skipwrap:focus-within .ytsb-skip { padding-left: 14px; }
    /* Back with the controls after being dismissed: no x, no room kept for it. */
    .ytsb-skipwrap.ytsb-nodismiss { padding-left: 0; }
    .ytsb-skipwrap.ytsb-nodismiss .ytsb-dwrap { width: 0 !important; }
    .ytsb-skipwrap.ytsb-nodismiss .ytsb-skip { padding-left: 18px !important; }
    .ytsb-skip svg { width: 24px; height: 24px; fill: currentColor; }
    /* Timer fill. Its edge is pinned to the button's right end, in a bar as wide as the unhovered skip
       part (--ytsb-sw), so the x growing in doesn't move it. Whatever lies left of that bar (the x's
       space, on hover) is behind the edge: it gets the same tint, faded in over the first 10% of the
       section so nothing is lit right at the start. */
    .ytsb-pill { position: relative; isolation: isolate; }
    .ytsb-skip { position: relative; isolation: isolate; }
    .ytsb-sbar { position: absolute; top: 0; bottom: 0; right: 0; width: var(--ytsb-sw, 0px); z-index: -1; pointer-events: none; }
    .ytsb-sbefore { position: absolute; top: 0; bottom: 0; left: 0; right: var(--ytsb-sw, 0px); z-index: -1;
      background: rgba(255, 255, 255, .08); opacity: 0; pointer-events: none; }
    .ytsb-sfill { position: absolute; inset: 0; background: rgba(255, 255, 255, .08);
      transform-origin: left; transform: scaleX(0); }
    /* Over the skip part on hover: the white rounded shape (outside its corners the pill's light fill
       carries on), and on it a dark twin of the bar clipped to that shape, its edge in the same place. */
    .ytsb-skip::before { content: ""; position: absolute; inset: 0; z-index: -2; border-radius: 20px;
      background: transparent; transition: background-color .1s; pointer-events: none; }
    .ytsb-sclip { position: absolute; inset: 0; z-index: -1; border-radius: 20px; overflow: hidden;
      opacity: 0; transition: opacity .1s; pointer-events: none; }
    .ytsb-sclip .ytsb-sbar { z-index: auto; }
    .ytsb-sclip .ytsb-sfill { background: rgba(0, 0, 0, .08); }
    .ytsb-skip:hover::before, .ytsb-skip:focus-visible::before { background: rgba(255, 255, 255, .9); }
    .ytsb-skip:hover .ytsb-sclip, .ytsb-skip:focus-visible .ytsb-sclip { opacity: 1; }
    .ytsb-skip:hover, .ytsb-skip:focus-visible { color: #0f0f0f; outline: none; }
    .ytsb-dismiss:hover, .ytsb-dismiss:focus-visible { background: rgba(255, 255, 255, .9); color: #0f0f0f; outline: none; }
    /* Both texts are our own spans in one grid cell (so the width never changes and YouTube's label styles
       can't touch their animation); on hover the countdown rolls up and out, Cancel rolls in. */
    :is(.ytsb-toast, .ytsb-videolabel) .ytsb-labels { display: grid; overflow: hidden; }
    :is(.ytsb-toast, .ytsb-videolabel) .ytsb-labels > span { grid-area: 1 / 1; white-space: nowrap; transition: transform .25s ease, opacity .25s ease, color .25s; }
    /* The rolled-in action is centred in the text's space (between the dot and the icon on a notice). */
    :is(.ytsb-toast, .ytsb-videolabel) .ytsb-cancel { justify-self: center; transform: translateY(100%); opacity: 0; }
    :is(.ytsb-toast, .ytsb-videolabel) .ytp-speedmaster-user-edu { transition: background-color .25s; }
    .ytsb-toast .ytp-speedmaster-icon { transition: color .25s; }
    /* A notice with an action (cancel auto skip, undo skip, skip this section) is a button: hover fades it
       light like the skip button and rolls in the action. Hover is the ytsb-hover class, set from pointer
       enter/leave: Safari drops CSS :hover for a moment each time the text under a still mouse changes. */
    .ytsb-toast.ytsb-show.ytsb-clickable .ytp-speedmaster-user-edu { pointer-events: auto; cursor: pointer; }
    :is(.ytsb-toast.ytsb-clickable, .ytsb-videolabel) .ytp-speedmaster-user-edu.ytsb-hover { background: rgba(255, 255, 255, .9); }
    :is(.ytsb-toast.ytsb-clickable, .ytsb-videolabel) .ytp-speedmaster-user-edu.ytsb-hover * { color: #0f0f0f; }
    :is(.ytsb-toast.ytsb-clickable, .ytsb-videolabel) .ytsb-hover .ytsb-labels > .ytsb-text { transform: translateY(-100%); opacity: 0; }
    :is(.ytsb-toast.ytsb-clickable, .ytsb-videolabel) .ytsb-hover .ytsb-labels > .ytsb-cancel { transform: none; opacity: 1; }
    .ytsb-toast[data-pos^=top] { top: 0; }
    .ytsb-toast[data-pos^=bottom] { bottom: 80px; transition: opacity .2s, bottom .25s; }
    /* A bottom-right notice moves up above the skip button while it shows (they would sit on top of each other). */
    .ytsb-has-skip:is(:not(.ytp-autohide), .ytsb-skip-fixed) .ytsb-toast[data-pos=bottom-right] { bottom: 128px; }
    .ytsb-toast[data-pos$=left] { left: 20px; }
    .ytsb-toast[data-pos$=right] { right: 20px; }
    .ytsb-toast[data-pos=bottom-right] { right: max(20px, var(--ytsb-wm, 0px)); }
    .ytsb-toast[data-pos$=middle] { left: 50%; transform: translateX(-50%); }
    .ytsb-toast .ytsb-dot { margin-right: 8px; }
    /* The x of a dismissable notice: no room until hovered, then grows in at the left. */
    .ytsb-tdwrap { display: flex; align-items: center; flex: none; width: 0; overflow: hidden; transition: width .25s ease, margin-left .25s ease; }
    /* Over the pill's 16px left padding: 3px from the edge, as from the top and bottom. */
    .ytsb-toast.ytsb-dismissable .ytsb-hover .ytsb-tdwrap { width: 32px; margin-left: -13px; }
    .ytsb-tdismiss { display: flex; align-items: center; justify-content: center; flex: none; width: 26px; height: 26px;
      padding: 0; border: none; border-radius: 50%; cursor: pointer; background: transparent; color: inherit;
      opacity: 0; transform: scale(.6); transition: opacity .2s, transform .25s ease, background-color .1s; }
    .ytsb-toast.ytsb-dismissable .ytsb-hover .ytsb-tdismiss { opacity: 1; transform: none; }
    .ytsb-tdismiss:hover { background: rgba(0, 0, 0, .12); }
    .ytsb-tdismiss svg { width: 16px; height: 16px; fill: currentColor; }
    /* Whole-video label (e.g. Exclusive access): bottom left, notice style, only while the controls show. */
    .ytsb-videolabel { position: absolute; left: 12px; bottom: 80px; z-index: 69; pointer-events: none;
      transition: opacity .25s, bottom .25s; }
    .ytp-autohide .ytsb-videolabel, .ad-showing .ytsb-videolabel { opacity: 0; }
    /* Shown for a few seconds when playback starts, even with the controls hidden. */
    .ytsb-videolabel.ytsb-flash, .ytp-autohide .ytsb-videolabel.ytsb-flash { opacity: 1; }
    /* Hidden while the video is held down for 2x, like YouTube's own controls. */
    .ytsb-holding .ytsb-videolabel, .ytsb-holding .ytsb-videolabel.ytsb-flash { opacity: 0; }
    /* Switched off in the menu: fades out (and back in) straight away. */
    .ytsb-label-off .ytsb-videolabel, .ytsb-label-off .ytsb-videolabel.ytsb-flash { opacity: 0; }
    /* Dismissed (hover rolls in "Dismiss", a click hides it): gone for this video, back when the
       menu switch is turned off and on again. */
    .ytsb-videolabel.ytsb-dismissed { opacity: 0 !important; }    .ytsb-videolabel .ytp-speedmaster-user-edu { position: relative; align-items: center; pointer-events: auto; cursor: pointer;
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .14); }
    /* Clickable only while it shows. */
    :is(.ytp-autohide, .ad-showing, .ytsb-holding, .ytsb-label-off) .ytsb-videolabel:not(.ytsb-flash) .ytp-speedmaster-user-edu,
    :is(.ad-showing, .ytsb-holding, .ytsb-label-off) .ytsb-videolabel .ytp-speedmaster-user-edu,
    .ytsb-videolabel.ytsb-dismissed .ytp-speedmaster-user-edu { pointer-events: none; }
    .ytsb-has-label:not(.ytp-autohide) .ytsb-toast[data-pos=bottom-left] { bottom: 128px; }
    /* Segment name as a badge on the thumbnail's top-left corner in YouTube's seek bar hover preview. */
    .ytsb-hoverlabel { position: absolute; left: 6px; top: 6px; display: inline-flex; align-items: center; gap: 6px;
      padding: 3px 9px; border-radius: 999px; background: rgba(0, 0, 0, .7); color: #fff;
      font: 500 12px "YouTube Sans", Roboto, Arial, sans-serif; white-space: nowrap; pointer-events: none; }
    .ytsb-hoverlabel[hidden] { display: none; }
    .ytsb-hoverlabel .ytsb-dot { width: 8px; height: 8px; }
    .ytsb-dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; }
    /* Category marker in the menu: a short bar when it shows in the seek bar, a small dot when not. Both fill a 24px icon box. */
    .ytsb-mark { display: block; width: 6px; height: 6px; border-radius: 50%; margin: 9px; }
    .ytsb-mark.ytsb-on-bar { width: 16px; height: 4px; border-radius: 2px; margin: 10px 4px; }
    .ytsb-panel .ytp-menuitem-label { white-space: nowrap; } /* so the panel's natural width fits each label */
    /* Long pages: the header stays and the rows scroll under it. */
    .ytsb-panel:has(> .ytsb-scroll) { display: flex; flex-direction: column; overflow: hidden !important; }
    .ytsb-panel > .ytp-panel-header { flex: none; }
    .ytsb-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; }
    /* Text-only rows start where the icons do in rows that have one (16px in). */
    .ytsb-panel .ytp-menuitem:not([role=menuitemradio]) > .ytp-menuitem-label:first-child { padding-left: 8px; }
    /* Hover painted on the cells, which carry YouTube's 8px end radii: a table row's own background stays square. */
    .ytsb-act.ytp-menuitem:hover { background-color: transparent; }
    .ytsb-act.ytp-menuitem:hover > * { background-color: rgba(255, 255, 255, .1); }    /* Time saved rows: plain information, looking like normal rows (YouTube greys aria-disabled ones). */
    .ytsb-stat { cursor: default; }
    .ytsb-stat > * { opacity: 1 !important; }
    .ytsb-stat .ytp-menuitem-label { color: #fff !important; }
    .ytsb-stat .ytp-menuitem-content { color: rgba(255, 255, 255, .7) !important; }
    /* Settings code: monospace in the value colour; as a text field it keeps exactly that look,
       with only a faint underline to show it can be typed in. */
    .ytsb-code { font: 500 13px "Roboto Mono", ui-monospace, Menlo, monospace; letter-spacing: .5px;
      color: rgba(255, 255, 255, .7); cursor: text; outline: none; }
    .ytsb-code-input { background: transparent; border: none; padding: 0; margin: 0; text-align: right;
      box-shadow: inset 0 -1px rgba(255, 255, 255, .4); }
    /* Settings descriptions wrap onto a few lines (YouTube's tooltips are single-line), and only
       fade in and out: YouTube's tooltip also slides (it animates its position and a transform). */
    .ytp-tooltip.ytsb-tip-wrap .ytp-tooltip-text { white-space: normal; }
    .ytp-tooltip.ytsb-tip-wrap, .ytp-tooltip.ytsb-tip-wrap:not([aria-hidden="true"]) {
      transform: none !important; transition: opacity .2s cubic-bezier(.05, 0, 0, 1) !important; }
    .ytsb-color { width: 28px; height: 18px; padding: 0; border: none; background: none; cursor: pointer; vertical-align: middle; }
    .ytsb-color::-webkit-color-swatch-wrapper { padding: 0; }
    .ytsb-color::-webkit-color-swatch { border: none; border-radius: 4px; }
  `;

  const player = () => document.getElementById("movie_player");
  const mainVideo = () => document.querySelector("#movie_player video.html5-main-video");
  const inAd = () => player()?.classList.contains("ad-showing") ?? false;

  // ==================== SEGMENTS ====================

  let videoId = null;
  let segments = [];
  let videoLabel = null; // the whole-video label, if any
  // Whether to show that label at all (a menu switch, on by default).
  const VIDEO_LABEL_STORE = "ytsb-video-label";
  let videoLabelOn = localStorage.getItem(VIDEO_LABEL_STORE) !== "false";
  let labelDismissed = null; // the video whose label was dismissed (until the menu switch is toggled)

  // Bottom left of the player, in the notice style, shown with the player's
  // controls (fades out with them). A whole-video sponsor or self-promotion
  // label reads as "Sponsored video" / "Self-promotion video".
  function showVideoLabel() {
    const p = player();
    if (!p) return;
    const info =
      videoLabel &&
      (VIDEO_LABELS[videoLabel.cat] ||
        (CATEGORIES[videoLabel.cat] && {
          name: videoLabel.cat === "sponsor" ? "Sponsored video" : `${CATEGORIES[videoLabel.cat].name} video`,
        }));
    p.classList.toggle("ytsb-has-label", !!info && videoLabelOn && labelDismissed !== videoId); // lets a bottom-left notice move up out of its way
    p.classList.toggle("ytsb-label-off", !videoLabelOn);
    let box = p.querySelector(".ytsb-videolabel");
    if (!info) {
      box?.remove();
      return;
    }
    if (!box) {
      // Like a notice with an action: hover rolls the name out and "Dismiss" in.
      box = el(
        "div",
        { className: "ytsb-videolabel" },
        el(
          "div",
          { className: "ytp-speedmaster-user-edu ytsb-act" },
          el(
            "div",
            { className: "ytp-speedmaster-label ytsb-labels" },
            el("span", { className: "ytsb-text" }, ""),
            el("span", { className: "ytsb-cancel" }, "Dismiss")
          )
        )
      );
      const pill = box.firstChild;
      pill._ytsbActivate = () => {
        labelDismissed = videoId;
        pill.classList.remove("ytsb-hover");
        showVideoLabel();
      };
      pill.addEventListener("pointerenter", () => pill.classList.add("ytsb-hover"));
      pill.addEventListener("pointerleave", () => pill.classList.remove("ytsb-hover"));
      // Keep presses away from the player: a press there pauses, a hold plays at 2x.
      for (const type of ["mousedown", "mouseup", "pointerdown", "pointerup", "touchstart", "dblclick"]) {
        pill.addEventListener(type, (e) => e.stopPropagation());
      }
      p.append(box);
    }
    box.querySelector(".ytsb-text").textContent = info.name;
    box.classList.toggle("ytsb-dismissed", labelDismissed === videoId);
    flashVideoLabel(); // the label can arrive after playback started
  }

  // Shown briefly when a video first plays (from the start, or resumed after a
  // reload), even if the controls are hidden. Once per video per page load.
  let flashedFor = null;
  let flashTimer = 0;
  function flashVideoLabel() {
    const box = player()?.querySelector(".ytsb-videolabel");
    const video = mainVideo();
    if (!box || !video || video.paused || inAd() || flashedFor === videoId) return;
    flashedFor = videoId;
    box.classList.add("ytsb-flash");
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => box.classList.remove("ytsb-flash"), 4000);
  }

  // Holding the left button on the video plays at 2x and YouTube hides its
  // controls; it marks that nowhere, so a press held over 300 ms (longer than a
  // click) counts as a hold and hides the label until release.
  let holdTimer = 0;
  document.addEventListener(
    "pointerdown",
    (e) => {
      const t = e.target;
      if (e.button !== 0 || !(t instanceof Element) || !t.closest("#movie_player")) return;
      if (t.closest(".ytp-chrome-bottom, .ytp-chrome-top, .ytp-popup, .ytsb-skipwrap, .ytsb-toast, .ytsb-videolabel")) return; // controls, not the video
      clearTimeout(holdTimer);
      holdTimer = setTimeout(() => player()?.classList.add("ytsb-holding"), 300);
    },
    true
  );
  for (const type of ["pointerup", "pointercancel"]) {
    document.addEventListener(
      type,
      () => {
        clearTimeout(holdTimer);
        player()?.classList.remove("ytsb-holding");
      },
      true
    );
  }

  function currentVideoId() {
    const u = new URL(location.href);
    return u.searchParams.get("v") || (u.pathname.match(/^\/(?:embed|live)\/([\w-]{11})/) || [])[1] || null;
  }

  async function loadSegments(id) {
    segments = [];
    videoLabel = null;
    cancelled.clear();
    landed.clear();
    dismissed.clear();
    lastTick = null;
    sectionSeg = lengthShownFor = null;
    drawBar();
    showVideoLabel();
    try {
      const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id));
      const prefix = [...new Uint8Array(hash).slice(0, 2)].map((b) => b.toString(16).padStart(2, "0")).join("");
      const query =
        "?categories=" + encodeURIComponent(JSON.stringify([...Object.keys(CATEGORIES), ...Object.keys(VIDEO_LABELS)])) +
        "&actionTypes=" + encodeURIComponent('["skip","mute","full"]');
      const res = await fetch(API + prefix + query);
      if (!res.ok) return; // 404: no segments for any video with this prefix
      const data = await res.json();
      if (id !== videoId) return; // navigated away meanwhile
      const found = (data.find((v) => v.videoID === id)?.segments || []).map((s) => ({
        cat: s.category,
        action: s.actionType,
        start: s.segment[0],
        end: s.segment[1],
      }));
      // "full" labels are about the whole video (no time range): shown as a label, never skipped or drawn.
      videoLabel = found.find((s) => s.action === "full") || null;
      segments = found
        .filter((s) => s.action !== "full" && CATEGORIES[s.cat])
        .sort((a, b) => a.start - b.start); // the first match while playing is the earliest-starting one
      drawBar();
      showVideoLabel();
    } catch (e) {
      console.warn("[YouTube SponsorBlock]", e);
    }
  }

  function checkVideo() {
    const id = currentVideoId();
    if (id && id !== videoId) {
      videoId = id;
      loadSegments(id);
    }
  }

  // ==================== PROGRESS BAR ====================

  // The colours are drawn inside YouTube's own track pieces (.ytp-progress-list,
  // one per chapter), so they get exactly YouTube's thickness in every state:
  // at rest, on hover, the taller hovered chapter, fullscreen. Positions are
  // percentages of the whole bar mapped into each chapter piece.
  let strips = [];

  // Where segments overlap, the one shown on top (on the bar and in the hover
  // label) is the one that acts there: auto skip (it fires by itself, with its
  // countdown) over manual skip (a button) over the rest, and within a rank the
  // earliest-starting, which is acted on first. Sort comparator: topmost first.
  const rank = (s) => (settings[s.cat].skip ? 2 : settings[s.cat].manual ? 1 : 0);
  const onTop = (a, b) => rank(b) - rank(a) || a.start - b.start;

  function drawBar() {
    for (const strip of strips) strip.remove();
    strips = [];
    const video = mainVideo();
    const progress = document.querySelector("#movie_player .ytp-progress-bar");
    if (!video || !progress || inAd() || !(video.duration > 0) || barMode === "off") return;
    const barRect = progress.getBoundingClientRect();
    if (!barRect.width) return;
    // Drawn bottom to top, so the topmost (see onTop) is drawn last.
    const shown = segments.filter((s) => settings[s.cat]?.bar).sort((a, b) => -onTop(a, b));
    for (const list of progress.querySelectorAll(".ytp-progress-list")) {
      const r = list.getBoundingClientRect();
      const ch = { start: ((r.left - barRect.left) / barRect.width) * 100, width: (r.width / barRect.width) * 100 };
      if (!(ch.width > 0)) continue;
      const strip = el("ul", { className: "ytsb-strip" });
      strip.style.opacity = barStrength;
      for (const s of shown) {
        const start = Math.max((s.start / video.duration) * 100, ch.start);
        const end = Math.min((s.end / video.duration) * 100, ch.start + ch.width);
        if (end <= start) continue;
        const li = el("li", { title: CATEGORIES[s.cat].name });
        li.style.backgroundColor = settings[s.cat].color;
        li._start = start;
        li._end = end;
        li._ch = ch;
        strip.append(li);
      }
      if (strip.children.length) {
        list.append(strip);
        strips.push(strip);
      }
    }
    applyClip(video);
    watchRed(progress);
    drawHeatMap(video);
  }

  // ---- "Most replayed" graph above the bar (YouTube's heat map): over each
  // segment shown in the bar, the curve is redrawn in the segment's colour with
  // a fill that fades from the colour at the top to clear at the bottom, like
  // YouTube's own white one. YouTube draws one SVG per chapter (viewBox
  // 1000 x 100, stretched), so segments are mapped into each chapter like the bar.

  const SVG_NS = "http://www.w3.org/2000/svg";
  function svgEl(tag, attrs = {}, ...children) {
    const e = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    e.append(...children);
    return e;
  }
  let heatId = 0;

  // The graph's shape in one chapter's SVG. The current player draws it as a
  // curve (path.ytp-modern-heat-map); the older player, which Safari can get,
  // only as the filled area's clip path (.ytp-heat-map-path). An area gets no
  // outline from us, as that would also draw its bottom edge.
  function heatCurve(svg) {
    const curve = svg?.querySelector("path.ytp-modern-heat-map")?.getAttribute("d");
    if (curve) return { d: curve, line: true };
    const area = svg?.querySelector(".ytp-heat-map-path")?.getAttribute("d");
    return area ? { d: area, line: false } : null;
  }

  // What the graph currently is (its shape and width, and with "Played part on graph" on, where
  // playback is, to a pixel or so): when this changes, colour it again.
  const heatKey = (map) => {
    const width = Math.round(map.getBoundingClientRect().width);
    const video = mainVideo();
    const at = graphPlayed && video?.duration > 0 ? Math.round((video.currentTime / video.duration) * width) : "";
    return [...map.querySelectorAll(".ytp-heat-map-chapter svg")].map((svg) => heatCurve(svg)?.d.length || 0).join(",") + `|${width}|${at}`;
  };

  // YouTube's own white graph: its curve (filled white, fading down, with a white line), or
  // in the older player the filled rects clipped to the shape. Hidden where we colour it.
  const NATIVE_HEAT = "path.ytp-modern-heat-map, rect.ytp-heat-map-graph, rect.ytp-heat-map-hover";

  function drawHeatMap(video) {
    const map = document.querySelector("#movie_player .ytp-heat-map-container");
    if (!map) return;
    map.querySelectorAll(".ytsb-heat").forEach((g) => g.remove());
    map.querySelectorAll("[data-ytsb-masked]").forEach((n) => {
      n.removeAttribute("mask");
      n.removeAttribute("data-ytsb-masked");
    });
    const mapRect = map.getBoundingClientRect();
    if (!mapRect.width) return; // not laid out yet (shown on hover): try again then, so don't mark it done
    map._ytsbKey = heatKey(map);
    map._ytsbDrew = false;
    if (barMode === "off" || inAd() || !(video.duration > 0)) return;
    // Sections coloured on the graph: those set to show there, all the way; and with "Played part
    // on graph" on, every other section shown on the bar, up to where playback is.
    const played = graphPlayed ? video.currentTime : -Infinity;
    const until = (s) => (settings[s.cat].graph ? s.end : Math.min(s.end, played));
    const shown = segments
      .filter((s) => settings[s.cat]?.graph || (settings[s.cat]?.bar && s.start < played))
      .sort((a, b) => -onTop(a, b)); // topmost drawn last
    for (const chapter of map.querySelectorAll(".ytp-heat-map-chapter")) {
      const svg = chapter.querySelector("svg");
      const shape = heatCurve(svg);
      if (!shape) continue;
      const { d, line } = shape;
      const r = chapter.getBoundingClientRect();
      const ch = { start: ((r.left - mapRect.left) / mapRect.width) * 100, width: (r.width / mapRect.width) * 100 };
      if (!(ch.width > 0)) continue;
      const defs = svgEl("defs");
      const group = svgEl("g", { class: "ytsb-heat" }, defs);
      // Where YouTube's white graph shows: everywhere except under our colours (soft at faded ends).
      const nativeId = "ytsb-heat-" + ++heatId + "-native";
      const nativeMask = svgEl(
        "mask",
        { id: nativeId, maskUnits: "userSpaceOnUse", x: -10, y: -10, width: 1020, height: 120 },
        svgEl("rect", { x: -10, y: -10, width: 1020, height: 120, fill: "white" })
      );
      defs.append(nativeMask);
      for (const s of shown) {
        const start = Math.max((s.start / video.duration) * 100, ch.start);
        const end = Math.min((until(s) / video.duration) * 100, ch.start + ch.width);
        if (end <= start) continue;
        const id = "ytsb-heat-" + ++heatId;
        const color = settings[s.cat].color;
        const x = ((start - ch.start) / ch.width) * 1000;
        const w = ((end - start) / ch.width) * 1000;
        // Soft ends (about 10px) where the colour really ends. Not where it runs on into
        // another graph colour (touching or overlapping), nor at a chapter split or the graph's ends.
        const fade = (10 / r.width) * 1000;
        const others = shown.filter((o) => o !== s);
        const fadeLeft =
          start > ch.start && !others.some((o) => o.start < s.start && o.end >= s.start - 0.05)
            ? Math.min(fade, w / 2)
            : 0;
        const fadeRight =
          end === (s.end / video.duration) * 100 &&
          end < ch.start + ch.width &&
          !others.some((o) => o.end > s.end && o.start <= s.end + 0.05)
            ? Math.min(fade, w / 2)
            : 0;
        // Horizontal coverage, solid in the middle and fading at soft ends: white for our
        // colour's mask, black to dim the same stretch of YouTube's white graph. The strength
        // mixes the two: YouTube's white is dimmed by as much as our colour shows, so the graph
        // stays as visible as normal at any strength (5% is nearly all white, 100% all colour).
        const ends = (tone, amount) =>
          svgEl(
            "linearGradient",
            { id: `${id}-ends-${tone}`, gradientUnits: "userSpaceOnUse", x1: x, x2: x + w, y1: 0, y2: 0 },
            ...[
              [0, fadeLeft ? 0 : 1],
              [fadeLeft / w, 1],
              [1 - fadeRight / w, 1],
              [1, fadeRight ? 0 : 1],
            ].map(([offset, opacity]) => svgEl("stop", { offset, "stop-color": tone, "stop-opacity": opacity * amount }))
          );
        defs.append(
          ends("white", 1),
          ends("black", graphStrength),
          svgEl(
            "mask",
            // By transparency, so the soft ends fade evenly rather than dimming first.
            { id: id + "-mask", maskUnits: "userSpaceOnUse", x: -10, y: -10, width: 1020, height: 120, style: "mask-type: alpha" },
            svgEl("rect", { x, y: -10, width: w, height: 120, fill: `url(#${id}-ends-white)` })
          ),
          // Like YouTube's own white fill: the colour at the top of the graph fading to clear at the bottom.
          svgEl(
            "linearGradient",
            { id: id + "-fill", gradientUnits: "userSpaceOnUse", x1: 0, x2: 0, y1: 0, y2: 100 },
            svgEl("stop", { offset: 0, "stop-color": color, "stop-opacity": graphStrength }),
            svgEl("stop", { offset: 1, "stop-color": color, "stop-opacity": 0 })
          )
        );
        nativeMask.append(svgEl("rect", { x, y: -10, width: w, height: 120, fill: `url(#${id}-ends-black)` }));
        group.append(
          svgEl("path", {
            d,
            fill: `url(#${id}-fill)`,
            stroke: line ? color : "none",
            "stroke-opacity": graphStrength, // replaces YouTube's white line at the same weight
            "stroke-width": "2px",
            mask: `url(#${id}-mask)`,
          })
        );
      }
      if (group.childNodes.length > 1) {
        svg.append(group);
        map._ytsbDrew = true;
        for (const n of svg.querySelectorAll(NATIVE_HEAT)) {
          if (n.closest(".ytsb-heat")) continue;
          n.setAttribute("mask", `url(#${nativeId})`);
          n.setAttribute("data-ytsb-masked", "");
        }
      }
    }
  }

  // The graph is built after the bar (and rebuilt by YouTube): draw again when its curve changes.
  function checkHeatMap() {
    const map = document.querySelector("#movie_player .ytp-heat-map-container");
    const video = mainVideo();
    if (!map || !video) return;
    // Also when YouTube rebuilt the graph with the same shape (as Safari's player does when it shows
    // it again): our colouring went with the old one.
    const lost = map._ytsbDrew && !map.querySelector(".ytsb-heat");
    if (lost || heatKey(map) !== map._ytsbKey) drawHeatMap(video);
  }

  // Re-clip whenever YouTube moves its red bar (playback, drag, click-to-seek).
  let redBar = null;
  const redObs = new MutationObserver((records) => {
    const video = mainVideo();
    if (video && strips.length && records.some((r) => r.target.classList?.contains("ytp-play-progress"))) applyClip(video);
  });
  function watchRed(progress) {
    if (progress === redBar) return;
    redObs.disconnect();
    redBar = progress;
    redObs.observe(progress, { attributes: true, attributeFilter: ["style"], subtree: true });
  }

  // Hide whatever the red played part covers, so colour never sits on it (unless
  // the seek bar mode says to show it over the red part). Reads each chapter's
  // own red piece, so it follows dragging and seeks the instant YouTube draws
  // them, not when currentTime catches up.
  function applyClip(video) {
    const fallback = (video.currentTime / video.duration) * 100;
    for (const strip of strips) {
      const red = strip.parentElement?.querySelector(".ytp-play-progress");
      const scale = parseFloat(red?.style.transform.match(/scaleX\(([\d.e-]+)\)/)?.[1]);
      const ch = strip.firstElementChild?._ch;
      const played = barMode === "all" ? 0 : scale >= 0 && ch ? ch.start + scale * ch.width : fallback;
      for (const li of strip.children) {
        const from = Math.max(li._start, played);
        li.style.display = from >= li._end ? "none" : "";
        li.style.left = ((from - li._ch.start) / li._ch.width) * 100 + "%";
        li.style.right = 100 - ((li._end - li._ch.start) / li._ch.width) * 100 + "%";
      }
    }
  }

  // On every time update: redraw if YouTube rebuilt its track (chapters loading,
  // a new video), otherwise just move the clip.
  function clipBar() {
    const video = mainVideo();
    if (!video || !(video.duration > 0) || barMode === "off" || inAd()) return;
    const wanted = segments.some((s) => settings[s.cat]?.bar);
    if (strips.some((s) => !s.isConnected) || (wanted && !strips.length)) return drawBar();
    applyClip(video);
    if (graphPlayed) checkHeatMap(); // the graph's played colour follows playback (and seeks)
  }

  // ==================== SKIPPING ====================

  let mutedState = null; // { wasMuted } while we're muting a segment

  // Countdown before skip: in the 5 real seconds before a segment that will be
  // auto skipped, the notice counts down. The skip itself
  // still happens when the segment starts.
  const COUNTDOWN_SECONDS = 5;
  let countdownText = ""; // what the bubble shows now; "" when no countdown
  let countdownSeg = null; // the segment being counted down to

  // Clicking the countdown bubble cancels that one auto skip, for this pass
  // only: once playback leaves it (past its end, or back before its countdown)
  // it is armed again, so coming back to it counts down as normal.
  const cancelled = new Set();
  let lastTick = null; // playback time at the last check, to tell playing into a section from landing in it
  const landed = new Set(); // auto skip sections made manual by landing in their middle

  function rearm(video, t) {
    const ahead = COUNTDOWN_SECONDS * video.playbackRate;
    // Landed in the middle (not cancelled by hand): armed again as soon as playback is back before it.
    for (const s of cancelled) {
      if (t >= s.end || t < s.start - (landed.has(s) ? 0 : ahead)) {
        cancelled.delete(s);
        landed.delete(s);
      }
    }
  }

  function cancelCountdown() {
    const s = countdownSeg;
    if (!s) return;
    cancelled.add(s);
    countdownText = "";
    countdownSeg = null;
    // Its timer fill carries on from the countdown's, to where the section starts.
    const video = mainVideo();
    const leftMs = video ? Math.max(0, ((s.start - video.currentTime) / (video.playbackRate || 1)) * 1000) : 0;
    showToast(settings[s.cat].color, "Auto skip cancelled", {
      visibleMs: Math.max(leftMs, 1500), // up until the section starts (at least long enough to read)
      remainingMs: leftMs,
      totalMs: COUNTDOWN_SECONDS * 1000,
    });
  }

  function updateCountdown(video, t) {
    let next = null;
    if (countdown && position !== "off") {
      const ahead = COUNTDOWN_SECONDS * video.playbackRate; // media seconds in 5 real seconds
      for (const s of segments) {
        const c = settings[s.cat];
        if (s.action !== "skip" || !c?.skip || cancelled.has(s)) continue; // auto skip only: a skip button skips nothing by itself
        if (s.start > t && s.start - t <= ahead && (!next || s.start < next.start)) next = s;
      }
    }
    countdownSeg = next;
    if (next) {
      const n = Math.ceil((next.start - t) / video.playbackRate);
      const text = `Skipping ${CATEGORIES[next.cat].name.toLowerCase()} in ${n}`;
      if (text !== countdownText) {
        countdownText = text;
        showToast(settings[next.cat].color, text, {
          // Up for as long as the countdown runs, paused or not: it goes when the skip happens or
          // playback moves out of its 5 seconds. While paused its line stops with it.
          visibleMs: 2 ** 31 - 1,
          remainingMs: ((next.start - t) / video.playbackRate) * 1000,
          totalMs: COUNTDOWN_SECONDS * 1000,
          action: { label: "Cancel auto skip", run: cancelCountdown },
          kind: "countdown",
        });
        if (video.paused) toastFillPause(true); // e.g. seeked to just before a skip while paused: frozen there
      }
    } else if (countdownText) {
      countdownText = ""; // seeked away or turned off: drop the countdown
      hideToast();
    }
  }

  // ---- Time saved: how many skips of each kind and how much they jumped over, kept across
  // videos and tabs (read and written fresh each time, so tabs don't overwrite each other).
  const STATS_STORE = "ytsb-stats";
  function loadStats() {
    try {
      const s = JSON.parse(localStorage.getItem(STATS_STORE));
      if (s?.auto && s?.manual) return s;
    } catch {}
    return { auto: { count: 0, seconds: 0 }, manual: { count: 0, seconds: 0 } };
  }
  // ---- Settings code: every setting packed into a short code (base 32 without I, L, O or U,
  // grouped by 4), on the Info page. Pasting one in (from another browser, say) applies it.
  // Layout (bits): format 4, then position 3, seek bar mode 2, countdown 1, length notice 3,
  // exclusive access tag 1, bar strength 5, graph strength 5 (in 5% steps), notification length 5
  // (half seconds from 1s); then per category, in order: skip 2, bar 1, graph 1, end countdown 2,
  // custom colour 1 (+24 bits of the colour when set); then the groups added later, each a 1 bit
  // and its fields: 1.9.8, played part on graph 1; 1.10.0, skip button follows controls 1.
  // The last character is a check.
  //
  // APPEND ONLY, so older versions can read codes from newer ones: anything added later (a
  // setting, a category, a per-category field) goes after everything above, and option lists
  // only grow at their end. An older version reads what it knows, ignores the rest, and leaves a
  // setting as it is when the code uses an option it doesn't have.
  //
  // Adding settings: put them in a new group at the end of both functions below, where marked.
  // A group starts with a 1 bit, so a newer version reading an older, shorter code finds only
  // the end or the 0 bits that pad out the last character, and leaves the group's settings as
  // they are. A new category is a group of its own there too, never part of the category loop
  // (its bits would land ahead of groups added before it). Field widths never change: an option
  // list that outgrows its bits gets a new field in a new group.
  const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  const CODE_FORMAT = 1; // stays 1: the layout only ever grows
  // The categories in the code, in code order: fixed, whatever order the menu shows them in.
  const CODE_CATEGORIES = ["sponsor", "selfpromo", "interaction", "intro", "outro", "preview", "hook", "filler", "music_offtopic"];
  const codeCheck = (chars) =>
    CODE_ALPHABET[[...chars].reduce((sum, ch, i) => sum + CODE_ALPHABET.indexOf(ch) * ((i % 7) + 1), 0) % 32];

  function settingsCode() {
    const bits = [];
    const put = (v, n) => {
      for (let i = n - 1; i >= 0; i--) bits.push(Math.floor(v / 2 ** i) % 2);
    };
    const index = (obj, key) => Math.max(0, Object.keys(obj).indexOf(key));
    put(CODE_FORMAT, 4);
    put(index(POSITIONS, position), 3);
    put(index(BAR_MODES, barMode), 2);
    put(countdown ? 1 : 0, 1);
    put(index(LENGTH_NOTICES, lengthNotice), 3);
    put(videoLabelOn ? 1 : 0, 1);
    put(Math.round(barStrength * 20), 5);
    put(Math.round(graphStrength * 20), 5);
    put(Math.round((noticeSeconds - 1) * 2), 5);
    for (const k of CODE_CATEGORIES) {
      const c = settings[k];
      const d = CATEGORIES[k];
      put(index(SKIP_MODES, skipMode(c)), 2);
      put(c.bar ? 1 : 0, 1);
      put(c.graph ? 1 : 0, 1);
      put(index(END_COUNTDOWNS, c.endCountdown || "off"), 2);
      const custom = c.color.toLowerCase() !== d.color.toLowerCase();
      put(custom ? 1 : 0, 1);
      if (custom) put(parseInt(c.color.slice(1), 16), 24);
    }
    // New groups go here, in order, each starting with put(1, 1).
    put(1, 1); // group 1 (1.9.8): played part on graph 1
    put(graphPlayed ? 1 : 0, 1);
    put(1, 1); // group 2 (1.10.0): skip button follows controls 1
    put(skipFollows ? 1 : 0, 1);
    while (bits.length % 5) bits.push(0);
    let out = "";
    for (let i = 0; i < bits.length; i += 5) out += CODE_ALPHABET[bits.slice(i, i + 5).reduce((a, b) => a * 2 + b, 0)];
    out += codeCheck(out);
    return out.match(/.{1,4}/g).join("-");
  }

  // Applies a code (dashes, spaces and case don't matter; O reads as 0, I and L as 1).
  // Not a code (wrong characters, failed check, too short) changes nothing and returns false.
  function applySettingsCode(text) {
    const chars = text.toUpperCase().replace(/[^0-9A-Z]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
    const data = chars.slice(0, -1);
    if (!data || [...chars].some((ch) => !CODE_ALPHABET.includes(ch)) || codeCheck(data) !== chars.at(-1)) return false;
    const bits = [];
    for (const ch of data) {
      const v = CODE_ALPHABET.indexOf(ch);
      for (let i = 4; i >= 0; i--) bits.push((v >> i) & 1);
    }
    let at = 0;
    const get = (n) => {
      if (at + n > bits.length) throw new Error("short");
      let v = 0;
      for (let i = 0; i < n; i++) v = v * 2 + bits[at++];
      return v;
    };
    // An option this version doesn't have (added in a newer one): keep the current setting.
    const pick = (obj, i, current) => Object.keys(obj)[i] ?? current;
    const within = (v, max, current) => (v <= max ? v : current);
    // Whether the code has the next group (its 1 bit), or ends before it: an older code.
    const more = () => at < bits.length && get(1) === 1;
    try {
      if (get(4) !== CODE_FORMAT) return false;
      const next = {
        position: pick(POSITIONS, get(3), position),
        barMode: pick(BAR_MODES, get(2), barMode),
        countdown: get(1) === 1,
        lengthNotice: pick(LENGTH_NOTICES, get(3), lengthNotice),
        videoLabelOn: get(1) === 1,
        barStrength: within(get(5) / 20, 1, barStrength),
        graphStrength: within(get(5) / 20, 1, graphStrength),
        noticeSeconds: within(get(5) / 2 + 1, 10, noticeSeconds),
        cats: {},
      };
      for (const k of CODE_CATEGORIES) {
        const c = settings[k];
        const d = CATEGORIES[k];
        const mode = pick(SKIP_MODES, get(2), skipMode(c));
        const bar = get(1) === 1;
        const graph = get(1) === 1;
        const endCountdown = pick(END_COUNTDOWNS, get(2), c.endCountdown);
        const color = get(1) ? "#" + get(24).toString(16).padStart(6, "0") : d.color;
        next.cats[k] = { skip: mode === "auto", manual: mode === "manual", bar, graph, endCountdown, color };
      }
      // New groups go here, in the same order, each read only if there:
      //   if (more()) next.someSetting = pick(SOME_OPTIONS, get(2), someSetting);
      // Groups after the last one this version knows (from a newer version) are ignored.
      next.graphPlayed = more() ? get(1) === 1 : graphPlayed; // group 1 (1.9.8)
      next.skipFollows = more() ? get(1) === 1 : skipFollows; // group 2 (1.10.0)
      ({ position, barMode, countdown, lengthNotice, videoLabelOn, barStrength, graphStrength, noticeSeconds, graphPlayed, skipFollows } = next);
      localStorage.setItem(GRAPH_PLAYED_STORE, String(graphPlayed));
      localStorage.setItem(SKIP_FOLLOWS_STORE, String(skipFollows));
      player()?.classList.toggle("ytsb-skip-fixed", !skipFollows);
      localStorage.setItem(POSITION_STORE, position);
      localStorage.setItem(BAR_STORE, barMode);
      localStorage.setItem(COUNTDOWN_STORE, String(countdown));
      localStorage.setItem(LENGTH_STORE, lengthNotice);
      localStorage.setItem(VIDEO_LABEL_STORE, String(videoLabelOn));
      localStorage.setItem(BAR_STRENGTH_STORE, barStrength);
      localStorage.setItem(GRAPH_STRENGTH_STORE, graphStrength);
      localStorage.setItem(NOTICE_STORE, noticeSeconds);
      for (const [k, c] of Object.entries(next.cats)) Object.assign(settings[k], c);
      saveSettings();
      drawBar();
      showVideoLabel();
      return true;
    } catch {
      return false;
    }
  }

  function addStat(kind, seconds, sign = 1) {
    const stats = loadStats();
    stats[kind].count = Math.max(0, stats[kind].count + sign);
    stats[kind].seconds = Math.max(0, stats[kind].seconds + sign * seconds);
    localStorage.setItem(STATS_STORE, JSON.stringify(stats));
  }

  // Skip from here to `to`: counted in the stats, and the "Skipped …" notice offers to undo it
  // (hover rolls in "Undo skip"). Undoing jumps back, takes it off the stats, and keeps any
  // auto skip in that stretch from firing again until playback leaves it.
  function skipTo(s, to, kind, redo = false) {
    const video = mainVideo();
    if (!video) return;
    const from = video.currentTime;
    const saved = Math.max(0, to - from);
    video.currentTime = to;
    addStat(kind, saved);
    // Wherever this lands is a fresh entry into that section, even if playback was in it just
    // before (a click into the middle of a skipped section skips before any tick sees it leave).
    sectionSeg = lengthShownFor = null;
    const color = settings[s.cat].color;
    // A redo is final: a plain notice, so skip, undo, redo is as far as it goes (no repeating
    // undo/redo to run up the time saved).
    if (redo) return showToast(color, "Skip redone");
    showToast(color, `Skipped ${CATEGORIES[s.cat].name.toLowerCase()}`, {
      action: {
        label: "Undo skip",
        run: () => {
          const v = mainVideo();
          if (!v) return;
          for (const o of segments) if (isAuto(o) && o.start < to && o.end > from) cancelled.add(o);
          v.currentTime = from;
          addStat(kind, saved, -1);
          showToast(color, "Skip undone", { action: { label: "Redo skip", run: () => skipTo(s, to, kind, true) } });
        },
      },
    });
  }

  // ---- Section notices, for sections that are played rather than auto skipped (manual skip,
  // or just shown on the bar or graph): its length when it starts (if long enough, a global
  // setting), and/or a countdown to its end (per category: the last 5 seconds or the whole
  // section). Clicking either skips the section. They give way to every other notice.
  const LENGTH_STORE = "ytsb-length-notice";
  const LENGTH_NOTICES = { off: "Off", s0: "Any length", s15: "Over 15 seconds", s30: "Over 30 seconds", s60: "Over 1 minute", s120: "Over 2 minutes", s300: "Over 5 minutes" };
  let lengthNotice = LENGTH_NOTICES[localStorage.getItem(LENGTH_STORE)] ? localStorage.getItem(LENGTH_STORE) : "s30";
  const END_COUNTDOWNS = { off: "Off", last5: "Last 5 seconds", whole: "Whole section" };
  // Countdown to end is retired: the skip button's timer fill shows the same thing. Its notice and
  // menu row are hidden; the setting stays stored and in the settings code (so codes carry over
  // between versions), with no effect. Set to true to bring it all back.
  const END_COUNTDOWN_SHOWN = false;

  // 75 -> "1:15", 3725 -> "1:02:05"
  const clock = (sec) => {
    const s = Math.max(0, Math.round(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = String(s % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
  };

  function sectionAt(t) {
    return (
      segments
        .filter((s) => {
          const c = settings[s.cat];
          if (!c || t < s.start || t >= s.end - 0.05) return false;
          return c.skip ? cancelled.has(s) : c.manual || c.bar || c.graph;
        })
        .sort(onTop)[0] || null
    );
  }

  let sectionSeg = null;
  let endsInDismissed = null; // the section whose whole-section countdown was dismissed (x)
  let sectionText = "";
  let lengthShownFor = null;
  let lengthUntil = 0; // when the length notice for lengthShownFor ends
  let sectionRetry = 0;
  function updateSectionNotice(video, t) {
    const s = sectionAt(t);
    if (s !== sectionSeg) {
      if (toastKind === "section") hideToast(); // its countdown or length belongs to the section just left
      sectionSeg = s;
      sectionText = "";
      lengthShownFor = null; // coming back into a section shows its length again
    }
    if (endsInDismissed && s !== endsInDismissed) endsInDismissed = null; // left it: back next time
    if (!s || position === "off" || countdownText) return;
    if (Date.now() < noticeBusyUntil) {
      // Another notice first. Look again when it ends: while paused nothing else would.
      clearTimeout(sectionRetry);
      sectionRetry = setTimeout(() => {
        const v = mainVideo();
        if (v && !inAd()) {
          updateSectionNotice(v, v.currentTime);
          updateSkipButton(v.currentTime);
        }
      }, noticeBusyUntil - Date.now() + 50);
      return;
    }
    const c = settings[s.cat];
    const name = CATEGORIES[s.cat].name;
    const skipAction = {
      label: `Skip ${name}`,
      run: () => skipTo(s, chainEnd(s, (o) => o === s || isSkippable(o)), "manual"),
    };
    const left = (s.end - t) / video.playbackRate; // real seconds
    const mode = END_COUNTDOWN_SHOWN ? c.endCountdown || "off" : "off";
    if (mode === "whole" || (mode === "last5" && left <= COUNTDOWN_SECONDS)) {
      if (endsInDismissed === s) return; // dismissed (x) for this pass through the section
      const text = `${name} ends in ${clock(Math.ceil(left))}`;
      if (text !== sectionText) {
        sectionText = text;
        const total = mode === "whole" ? (s.end - s.start) / video.playbackRate : COUNTDOWN_SECONDS;
        showToast(c.color, text, {
          visibleMs: 2 ** 31 - 1, // up until the section ends, paused or not (leaving it hides it)
          remainingMs: left * 1000,
          totalMs: total * 1000,
          action: skipAction,
          kind: "section",
          // Only the whole-section countdown can be dismissed, like the skip button: x on hover.
          dismiss: mode === "whole" ? () => {
            endsInDismissed = s;
            peekNote = "off"; // back only after the controls hide and return (the button keeps its own)
            hideToast();
          } : null,
        });
        if (video.paused) toastFillPause(true);
      }
      return;
    }
    // Its countdown was turned off while up: take it down (it no longer times out by itself).
    if (toastKind === "section" && sectionText.includes(" ends in ")) {
      hideToast();
      sectionText = "";
    }
    const min = lengthNotice === "off" ? Infinity : parseInt(lengthNotice.slice(1), 10);
    if (lengthShownFor !== s && s.end - s.start >= min) {
      lengthShownFor = s;
      lengthUntil = Date.now() + noticeSeconds * 1000;
      sectionText = "";
    }
    // While it's up, the length notice shows the time left in the section, ticking down as it plays.
    const showFor = lengthUntil - Date.now();
    if (lengthShownFor === s && showFor > 0) {
      const text = `${name} · ${clock(s.end - t)}`;
      if (text !== sectionText) {
        sectionText = text;
        showToast(c.color, text, { visibleMs: showFor, totalMs: noticeSeconds * 1000, action: skipAction, kind: "section" });
      }
    }
  }

  function tick() {
    const video = mainVideo();
    if (!video || inAd()) return;
    const t = video.currentTime;
    const last = lastTick;
    lastTick = t;
    rearm(video, t);
    let muting = null;
    for (const s of segments) {
      if (!settings[s.cat]?.skip || cancelled.has(s) || t < s.start || t >= s.end - 0.05) continue;
      if (s.action === "mute") {
        muting = s;
        continue;
      }
      // Auto skip only when playback runs into the section from its start. Landing in the
      // middle (a click on the bar, a key, resuming there) makes it a manual skip for this pass,
      // as if its auto skip were cancelled: skip button, and its countdown to end.
      // Landing right at its start (a skip ending there, a click on its edge) counts as entering.
      const fromStart = t - s.start < 0.5 || (last !== null && last < s.start && t - last <= 2 * video.playbackRate);
      if (!fromStart) {
        cancelled.add(s);
        landed.add(s);
        continue;
      }
      // Overlapping auto skip segments go in one jump, so one notice and no second skip right after.
      skipTo(s, chainEnd(s, isAuto, true), "auto");
      return;
    }
    updateCountdown(video, t);
    updateSectionNotice(video, t);
    updateSkipButton(t); // after the notices: it gives way to a countdown to end that's showing
    if (muting && !mutedState) {
      mutedState = { wasMuted: video.muted };
      video.muted = true;
      notify(muting, "Muted");
    } else if (!muting && mutedState) {
      video.muted = mutedState.wasMuted;
      mutedState = null;
    }
  }

  // ==================== SKIP BUTTON ====================
  // Shown for the whole of a segment whose category has "Skip button" on.

  let buttonSeg = null;

  // Segments that skip by themselves (auto skip, not cancelled this pass).
  const isAuto = (s) => s.action === "skip" && settings[s.cat]?.skip && !cancelled.has(s);
  // The sections the skip button was dismissed (x) for: all the ones with a button at that
  // point, so overlapping sections don't bring it straight back. It stays away until that
  // group changes (a section starts or ends, or playback leaves), then shows again.
  const dismissed = new Set();
  // Segments the skip button is for: manual skip, and auto skip cancelled this pass.
  const hasButton = (s) => s.action === "skip" && (settings[s.cat]?.manual || (settings[s.cat]?.skip && cancelled.has(s)));
  const buttonsAt = (t) => segments.filter((s) => hasButton(s) && t >= s.start && t < s.end - 0.05);
  // Any segment that is skipped one way or the other.
  const isSkippable = (s) => s.action === "skip" && (settings[s.cat]?.skip || settings[s.cat]?.manual);

  // Where seg overlaps other segments matching pred, the end of the whole run: a skip lands
  // past all of them at once instead of inside the next one. With touching, also through
  // segments that start right where one ends (auto skips: one jump, one notice). Without it
  // a section that merely follows (a preview right after a sponsor) is left to its own
  // setting: the skip lands at its start.
  function chainEnd(seg, pred, touching = false) {
    let end = seg.end;
    for (let grew = true; grew; ) {
      grew = false;
      for (const s of segments) {
        if (pred(s) && s.start < end + (touching ? 0.1 : -0.1) && s.end > end) {
          end = s.end;
          grew = true;
        }
      }
    }
    return end;
  }

  // The channel watermark sits in the bottom-right corner, at the skip button's height (moving
  // up and down with the controls like it does): while it shows, the button and a bottom-right
  // notice keep to its left.
  function fitWatermark(p) {
    const w = p.querySelector(".iv-branding .branding-img-container");
    const room = w?.offsetWidth ? Math.ceil(p.getBoundingClientRect().right - w.getBoundingClientRect().left) + 12 + "px" : "";
    if (p.style.getPropertyValue("--ytsb-wm") !== room) p.style.setProperty("--ytsb-wm", room);
  }

  // With a dismissed button back for a moment with the controls: if no notice is up for the
  // section (no countdown to end showing all the way), a countdown to its end comes with it,
  // its timer fill showing how far through the section it is (it lasts as long as the controls
  // do). Clicking it skips.
  // Each dismissed thing (the button, the whole-section countdown) comes back on its own:
  // "off" | "armed" (controls hid after its dismiss) | "on" (and came back).
  let peekBtn = "off";
  let peekNote = "off";
  const peekStep = (state, isDismissed, controls) =>
    !isDismissed ? "off" : !controls ? "armed" : state === "armed" ? "on" : state;
  let peekText = "";
  function peekNotice(p, seg, t, rate) {
    const showing = !!p.querySelector(".ytsb-toast.ytsb-show");
    if (!END_COUNTDOWN_SHOWN) seg = null; // a countdown to end too: hidden with it
    if (!seg) {
      if (toastKind === "peek") hideToast();
      return;
    }
    if (position === "off" || countdownText || Date.now() < noticeBusyUntil) return;
    if (showing && toastKind === "section") return; // its own countdown or length is up already
    const name = CATEGORIES[seg.cat].name;
    const text = `${name} ends in ${clock(Math.ceil((seg.end - t) / rate))}`;
    if (toastKind === "peek" && showing && peekText === text) return;
    peekText = text;
    const left = (seg.end - t) / rate;
    showToast(settings[seg.cat].color, text, {
      visibleMs: 2 ** 31 - 1, // until the controls hide
      remainingMs: left * 1000, // the timer fill: how far through the section, like the whole-section countdown
      totalMs: ((seg.end - seg.start) / rate) * 1000,
      action: { label: `Skip ${name}`, run: () => skipTo(seg, chainEnd(seg, isSkippable), "manual") },
      kind: "peek",
    });
    if (mainVideo()?.paused) toastFillPause(true);
  }

  // The skip button's timer fill sweeps across it as the section plays, like a notice's, and
  // stops while paused. Re-timed only when it drifts (a seek, a speed change), so it runs smoothly.
  function syncSkipFill(wrap, seg, t) {
    const video = mainVideo();
    const fills = [...wrap.querySelectorAll(".ytsb-sfill")]; // the light one and its dark twin, in step
    const before = wrap.querySelector(".ytsb-sbefore");
    if (!video || !fills.length) return;
    // The bar's width: the skip part as it is without hover (padding 18 + 12, gap 4, icon 24).
    const label = wrap.querySelector(".ytsb-skip > span");
    const sw = Math.ceil(label.getBoundingClientRect().width) + 58 + "px";
    if (wrap.style.getPropertyValue("--ytsb-sw") !== sw) wrap.style.setProperty("--ytsb-sw", sw);
    const len = seg.end - seg.start;
    const at = Math.min(1, Math.max(0, (t - seg.start) / len));
    const a = fills[0].getAnimations()[0];
    const now = a ? a._from + (1 - a._from) * (a.effect.getComputedTiming().progress ?? 1) : -1; // fill shown now
    const rate = video.playbackRate || 1;
    if (!a || a._seg !== seg || Math.abs(now - at) > 0.01 || a._rate !== rate) {
      const duration = Math.max(0, ((seg.end - t) / rate) * 1000);
      for (const f of fills) {
        f.getAnimations().forEach((x) => x.cancel());
        const n = f.animate([{ transform: `scaleX(${at})` }, { transform: "scaleX(1)" }], { duration, fill: "forwards" });
        Object.assign(n, { _seg: seg, _rate: rate, _from: at });
      }
      // The x's space: faded in over the first 10% of the section, then fully tinted.
      before.getAnimations().forEach((x) => x.cancel());
      const FADE = 0.1;
      if (at >= FADE || !duration) before.style.opacity = 1;
      else {
        before.style.opacity = "";
        const k = Math.min(1, ((((FADE - at) * len) / rate) * 1000) / duration);
        before.animate([{ opacity: at / FADE, offset: 0 }, { opacity: 1, offset: k }, { opacity: 1, offset: 1 }], { duration, fill: "forwards" });
      }
    }
    for (const f of [...fills, before]) {
      for (const x of f.getAnimations()) {
        if (video.paused && x.playState === "running") x.pause();
        else if (!video.paused && x.playState === "paused") x.play();
      }
    }
  }

  function updateSkipButton(t) {
    const p = player();
    if (!p) return;
    fitWatermark(p);
    p.classList.toggle("ytsb-skip-fixed", !skipFollows);
    // One button even where segments overlap: the one the bar shows on top (and the
    // section notice names), so a sponsor made manual by landing in it beats self-promotion.
    const here = buttonsAt(t);
    if (dismissed.size && (here.length !== dismissed.size || here.some((s) => !dismissed.has(s)))) dismissed.clear();
    // A dismissed button comes back while the controls do, once they've hidden and returned
    // (not straight after the dismiss, while they're still up), and goes again with them.
    // Either one dismissed is enough: the button, or the whole-section countdown.
    const controls = !p.classList.contains("ytp-autohide");
    peekBtn = peekStep(peekBtn, dismissed.size > 0, controls);
    peekNote = peekStep(peekNote, !!endsInDismissed, controls);
    let seg = here.filter((s) => peekBtn === "on" || !dismissed.has(s)).sort(onTop)[0] || null;
    // In a section's last 5 seconds its countdown to end takes the button's place (clicking it
    // still skips), but only while that countdown is actually on screen: with the countdown off,
    // notices off, or another notice up first, the button stays, so there's always one to click.
    const rate = mainVideo()?.playbackRate || 1;
    const endsInShown =
      toastKind === "section" && sectionSeg === seg && sectionText.includes(" ends in ") &&
      !!p.querySelector(".ytsb-toast.ytsb-show");
    if (seg && endsInShown && (seg.end - t) / rate <= COUNTDOWN_SECONDS) seg = null;
    // The notice comes back for a dismissed button's section, or for a dismissed countdown's.
    // A countdown dismissed by itself follows its own state; otherwise a returning button
    // brings a countdown along (when none is up).
    const peekSeg =
      endsInDismissed && endsInDismissed === sectionSeg
        ? peekNote === "on" ? endsInDismissed : null
        : peekBtn === "on" && dismissed.has(seg) ? seg : null;
    peekNotice(p, peekSeg, t, rate);
    p.classList.toggle("ytsb-has-skip", !!seg); // lets a bottom-right notice move up out of its way
    let wrap = p.querySelector(".ytsb-skipwrap");
    // Back only for the controls after a dismiss: no x this time (it goes with the controls anyway).
    wrap?.classList.toggle("ytsb-nodismiss", !!seg && dismissed.has(seg));
    if (seg && seg === buttonSeg && wrap?._skipHover) skipTip(wrap, t);
    if (seg && seg === buttonSeg && wrap) syncSkipFill(wrap, seg, t);
    if (seg === buttonSeg && (wrap || !seg)) return;
    buttonSeg = seg;
    if (!wrap) {
      const NS = "http://www.w3.org/2000/svg";
      const icon = (d) => {
        const svg = document.createElementNS(NS, "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        const path = document.createElementNS(NS, "path");
        path.setAttribute("d", d);
        svg.append(path);
        return svg;
      };
      const skip = el(
        "button",
        { className: "ytsb-skip ytsb-act", type: "button" },
        // the timer fill's dark twin, for hover
        el("div", { className: "ytsb-sclip" }, el("div", { className: "ytsb-sbar" }, el("div", { className: "ytsb-sfill" }))),
        el("span"),
        icon("M5 18l10-6L5 6v12ZM17 6v12h2V6h-2Z") // ▶| like YouTube's skip-ad button
      );
      const close = el(
        "button",
        { className: "ytsb-dismiss ytsb-act", type: "button", "aria-label": "Dismiss" },
        icon("M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12Z")
      );
      wrap = el(
        "div",
        { className: "ytsb-skipwrap" },
        el(
          "div",
          { className: "ytsb-pill" },
          el("div", { className: "ytsb-sbefore" }), // tint left of the bar (the x's space)
          el("div", { className: "ytsb-sbar" }, el("div", { className: "ytsb-sfill" })), // timer fill: how far through the section
          el("div", { className: "ytsb-dwrap" }, close),
          skip
        )
      );
      // Keep presses away from the player: a press there pauses, a hold plays at 2x.
      for (const type of ["mousedown", "mouseup", "pointerdown", "pointerup", "touchstart", "dblclick"]) {
        wrap.addEventListener(type, (e) => e.stopPropagation());
      }
      skip._ytsbActivate = () => {
        const video = mainVideo();
        const s = buttonSeg;
        skip.blur(); // so Space and the other player keys go back to the player
        if (!video || !s) return;
        // Past every skipped segment overlapping this one (manual or auto), so one press, one notice.
        const end = chainEnd(s, isSkippable);
        skipTo(s, end, "manual");
        updateSkipButton(end);
      };
      close._ytsbActivate = () => {
        close.blur();
        hideTooltip();
        if (!buttonSeg) return;
        const t = mainVideo()?.currentTime ?? 0;
        for (const s of buttonsAt(t)) dismissed.add(s);
        peekBtn = "off"; // comes back only after the controls hide and return
        updateSkipButton(t);
      };
      close.addEventListener("mouseenter", () => showTooltip(close, "Dismiss"));
      close.addEventListener("mouseleave", hideTooltip);
      // Tracked here, not with :hover, which Safari drops when the text changes.
      skip.addEventListener("mouseenter", () => {
        wrap._skipHover = true;
        skipTip(wrap, mainVideo()?.currentTime ?? 0, true);
      });
      skip.addEventListener("mouseleave", () => {
        wrap._skipHover = false;
        hideTooltip();
      });
      p.append(wrap);
    }
    if (seg) {
      wrap.querySelector(".ytsb-skip > span").textContent = `Skip ${CATEGORIES[seg.cat].name}`;
      syncSkipFill(wrap, seg, t);
      if (wrap._skipHover) skipTip(wrap, t, true); // another section's button took over: re-placed
    } else hideTooltip();
    wrap.classList.toggle("ytsb-show", !!seg);
  }

  // The skip button's tooltip: how much a press skips from here (through overlapping skipped
  // sections too), counting down while it shows.
  function skipTip(wrap, t, show = false) {
    if (!buttonSeg) return;
    // Rounded up like the countdown to end, so the two agree and it never reads 0:00.
    const text = `Skips ${clock(Math.max(1, Math.ceil(chainEnd(buttonSeg, isSkippable) - t)))}`;
    const skip = wrap.querySelector(".ytsb-skip");
    if (show) return showTooltip(skip, text);
    const span = tooltip?.querySelector(".ytp-tooltip-text");
    if (span && span.textContent !== text) span.textContent = text; // in place: no fade on each tick
  }

  // A tooltip like YouTube's own (as on the player buttons), built from its
  // classes; aria-hidden toggles it with YouTube's fade.
  let tooltip = null;

  // Above target; or, given `beside` (the settings menu), to its left at target's height,
  // wrapping to a few lines, so a row's description doesn't cover the other rows.
  function showTooltip(target, text, beside = null) {
    const p = player();
    if (!p) return;
    if (!tooltip) {
      tooltip = el(
        "div",
        { className: "ytp-tooltip ytp-bottom", "aria-hidden": "true" },
        el(
          "div",
          { className: "ytp-tooltip-text-wrapper" },
          el("div", { className: "ytp-tooltip-bottom-text" }, el("span", { className: "ytp-tooltip-text" }))
        ),
        el("div", { className: "ytp-tooltip-bg" })
      );
    }
    if (tooltip.parentElement !== p) p.append(tooltip);
    tooltip.querySelector(".ytp-tooltip-text").textContent = text;
    tooltip.classList.toggle("ytsb-tip-wrap", !!beside);
    tooltip.style.maxWidth = beside ? "220px" : "300px";
    tooltip.setAttribute("aria-hidden", "true");
    const b = target.getBoundingClientRect();
    const r = p.getBoundingClientRect();
    const w = tooltip.offsetWidth;
    const h = tooltip.offsetHeight;
    if (beside) {
      const m = beside.getBoundingClientRect();
      tooltip.style.left = Math.max(m.left - r.left - w - 12, 12) + "px";
      tooltip.style.top = Math.min(Math.max(b.top - r.top + b.height / 2 - h / 2, 12), r.height - h - 12) + "px";
    } else {
      tooltip.style.left = Math.min(Math.max(b.left - r.left + b.width / 2 - w / 2, 12), r.width - w - 12) + "px";
      const above = b.top - r.top - h - 12;
      tooltip.style.top = (above >= 8 ? above : b.bottom - r.top + 12) + "px"; // below it, at the top of the player
    }
    tooltip.removeAttribute("aria-hidden");
  }

  // A settings row's description, shown after a short rest of the pointer on it, like YouTube's tooltips.
  let tipTimer = 0;
  function describe(row, text) {
    if (!text) return row;
    row.addEventListener("mouseenter", () => {
      clearTimeout(tipTimer);
      tipTimer = setTimeout(() => {
        const menu = row.closest(".ytp-settings-menu");
        if (menu && row.isConnected) showTooltip(row, text, menu);
      }, 500);
    });
    row.addEventListener("mouseleave", () => {
      clearTimeout(tipTimer);
      hideTooltip();
    });
    return row;
  }

  function hideTooltip() {
    tooltip?.setAttribute("aria-hidden", "true");
  }

  // rAF while playing for a prompt skip; timeupdate covers background tabs, where rAF pauses.
  let raf = 0;
  function loop() {
    tick();
    raf = mainVideo()?.paused === false ? requestAnimationFrame(loop) : 0;
  }

  // ==================== NOTIFICATION ====================

  let toastTimer = 0;

  function notify(s, verb) {
    showToast(settings[s.cat].color, `${verb} ${CATEGORIES[s.cat].name.toLowerCase()}`);
  }

  // YouTube's ▶▶ icon from the hold-for-2x overlay.
  function skipIcon() {
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("fill", "currentColor");
    svg.setAttribute("viewBox", "0 0 36 36");
    const path = document.createElementNS(NS, "path");
    path.setAttribute(
      "d",
      "M10 13.37v9.24c0 1.12 1.15 1.76 1.98 1.11l6.35-5.06v3.95c0 1.12 1.15 1.77 1.98 1.11L27.5 18l-7.18-5.73c-.83-.67-1.99-.02-1.99 1.1v3.95l-6.34-5.06c-.84-.66-1.99-.01-1.99 1.11Z"
    );
    svg.append(path);
    return svg;
  }

  // What the notice on screen is: kind "countdown" (auto skip countdown), "section" (length or
  // end-of-section notice, which give way to everything else) or null (a one-off notice), and
  // the action a click runs, if any: { label shown on hover, run }.
  let toastKind = null;
  let toastAction = null;
  let toastDismiss = null; // what its x does, for a notice that has one

  // While the video is paused, a countdown's timer fill stops with it (and carries on on play).
  function toastFillPause(paused) {
    const edge = player()?.querySelector(".ytsb-toast .ytsb-edge path");
    for (const a of edge?.getAnimations() ?? []) paused ? a.pause() : a.play();
  }

  function edgeSvg() {
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "ytsb-edge");
    svg.append(document.createElementNS(NS, "path"));
    return svg;
  }

  // A rounded bubble's outline, inset by half the line so it sits on the edge, starting at the top
  // centre and running clockwise.
  function edgePath(w, h) {
    const s = 0.75;
    const r = h / 2 - s;
    const [L, T, R, B] = [s, s, w - s, h - s];
    return (
      `M${w / 2} ${T}H${R - r}A${r} ${r} 0 0 1 ${R} ${T + r}A${r} ${r} 0 0 1 ${R - r} ${B}` +
      `H${L + r}A${r} ${r} 0 0 1 ${L} ${B - r}A${r} ${r} 0 0 1 ${L + r} ${T}Z`
    );
  }

  function closeIcon() {
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", "M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12Z");
    svg.append(path);
    return svg;
  }
  let noticeBusyUntil = 0; // until then a one-off or countdown notice is showing: section notices wait

  // Shown for visibleMs (the Notification length setting). The timer fill covers what has passed
  // of totalMs and sweeps to the end over remainingMs.
  function showToast(
    color,
    text,
    { visibleMs = noticeSeconds * 1000, remainingMs = visibleMs, totalMs = remainingMs, action = null, kind = null, bar = true, dismiss = null } = {}
  ) {
    const p = player();
    if (!p) return;
    let toast = p.querySelector(".ytsb-toast");
    if (position === "off") {
      toast?.classList.remove("ytsb-show");
      return;
    }
    if (!toast) {
      toast = el(
        "div",
        { className: "ytsb-toast", role: "status" },
        el(
          "div",
          { className: "ytp-speedmaster-user-edu ytp-speedmaster-has-icon" },
          edgeSvg(),
          // Dismiss (x), for the notices that have one: grows in at the left on hover, like the skip button's.
          el(
            "div",
            { className: "ytsb-tdwrap" },
            el("button", { className: "ytsb-tdismiss ytsb-act", type: "button", "aria-label": "Dismiss" }, closeIcon())
          ),
          el("span", { className: "ytsb-dot" }),
          // Both texts share one grid cell, so swapping them on hover keeps the bubble's width.
          el(
            "div",
            { className: "ytp-speedmaster-label ytsb-labels" },
            el("span", { className: "ytsb-text" }, ""),
            el("span", { className: "ytsb-cancel" }, "Cancel auto skip")
          ),
          el("div", { className: "ytp-speedmaster-icon" }, skipIcon())
        )
      );
      const pill = toast.firstChild;
      pill.classList.add("ytsb-act");
      pill._ytsbActivate = () => toastAction?.run();
      const close = pill.querySelector(".ytsb-tdismiss");
      close._ytsbActivate = () => {
        hideTooltip();
        toastDismiss?.();
      };
      close.addEventListener("mouseenter", () => showTooltip(close, "Dismiss"));
      close.addEventListener("mouseleave", hideTooltip);
      pill.addEventListener("pointerenter", () => pill.classList.add("ytsb-hover"));
      pill.addEventListener("pointerleave", () => pill.classList.remove("ytsb-hover"));
      // Keep presses away from the player: a press there pauses, a hold plays at 2x.
      for (const type of ["mousedown", "mouseup", "pointerdown", "pointerup", "touchstart", "dblclick"]) {
        pill.addEventListener(type, (e) => e.stopPropagation());
      }
      p.append(toast);
    }
    // Set, never cleared and re-added: each countdown tick leaves the hover state alone, so it can't flash.
    toast.classList.toggle("ytsb-clickable", !!action);
    toast.classList.toggle("ytsb-dismissable", !!dismiss);
    toastAction = action;
    toastDismiss = dismiss;
    toastKind = kind;
    const actionLabel = toast.querySelector(".ytsb-cancel");
    if (action && actionLabel.textContent !== action.label) actionLabel.textContent = action.label;
    // Any other notice replaces a running countdown; otherwise the next tick, seeing the countdown
    // gone, would hide this notice (e.g. the skip button jumping past a counted-down segment).
    if (kind !== "countdown") countdownText = "";
    // (Section notices already wait for a countdown, which now stays up for as long as it runs.)
    if (kind !== "section" && kind !== "peek" && kind !== "countdown") noticeBusyUntil = Date.now() + visibleMs;
    if (!action) toast.firstChild.classList.remove("ytsb-hover"); // no pointerleave comes if it stops being clickable under a still mouse
    if (toast.dataset.pos !== position) {
      // Moving corners: hide instantly at the old spot, then fade in at the new one.
      toast.style.transition = "none";
      toast.classList.remove("ytsb-show");
      toast.dataset.pos = position;
      toast.getBoundingClientRect();
      toast.style.transition = "";
    }
    toast.querySelector(".ytsb-dot").style.background = barColor(color);
    toast.querySelector(".ytsb-text").firstChild.data = text; // edit the text in place, no node swap under the mouse
    // Timer: a line tracing the bubble's edge clockwise from the top centre, closing the loop as the
    // time runs out (the skip button has the fill, so the two read differently). Redrawn for the
    // bubble's size each time, as the text can change its width.
    const pill = toast.firstChild;
    const edge = pill.querySelector(".ytsb-edge path");
    edge.setAttribute("d", edgePath(pill.offsetWidth, pill.offsetHeight));
    const len = edge.getTotalLength();
    edge.style.strokeDasharray = `${len} ${len}`;
    edge.getAnimations().forEach((a) => a.cancel());
    edge.style.strokeDashoffset = len; // with no timer, no line
    if (bar) {
      const done = Math.min(1, Math.max(0, 1 - remainingMs / totalMs));
      edge.animate([{ strokeDashoffset: len * (1 - done) }, { strokeDashoffset: 0 }], {
        duration: Math.max(0, remainingMs),
        fill: "forwards",
      });
    }
    toast.classList.add("ytsb-show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("ytsb-show"), visibleMs);
  }

  // ==================== SETTINGS MENU ====================

  function hideToast() {
    clearTimeout(toastTimer);
    const toast = player()?.querySelector(".ytsb-toast");
    toast?.classList.remove("ytsb-show", "ytsb-clickable", "ytsb-dismissable");
    toastAction = null;
    toastDismiss = null;
    toastKind = null;
    toast?.firstChild.classList.remove("ytsb-hover");
  }

  function icon() {
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("fill", "none");
    svg.setAttribute("width", "24");
    svg.setAttribute("height", "24");
    svg.setAttribute("viewBox", "0 0 24 24");
    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", "M4 6.5v11l7.5-5.5zM12.5 6.5v11l7.5-5.5z");
    path.setAttribute("fill", "white");
    svg.append(path);
    return svg;
  }

  function skipCountText() {
    // Auto skips and skip buttons counted apart: a manual skip only skips when pressed.
    const cats = Object.values(settings);
    const auto = cats.filter((c) => c.skip).length;
    const manual = cats.filter((c) => !c.skip && c.manual).length;
    return [auto && `${auto} auto`, manual && `${manual} manual`].filter(Boolean).join(", ") || "Off";
  }

  // ---- Shared with the other zx YouTube scripts (number keys, watermark): their
  // rows carry data-zx-order and sit at the top of the settings menu in that
  // order, followed by one divider before YouTube's own rows. Every script runs
  // this same arrange(), so they agree and never move rows past each other.
  // YouTube's menu list is a CSS table (icon, label, value columns), so the
  // divider is a row of three cells, each painting its part of a 1px line
  // through its middle. (Positioning inside a table row puts the line at the top
  // of the menu in Safari.) The outer cells stop 4px short: a 12px inset overall.
  function zxDivider() {
    const d = document.createElement("div");
    d.className = "zx-divider";
    d.setAttribute("role", "separator");
    d.style.cssText = "display: table-row; height: 17px;";
    const line = "linear-gradient(rgba(255, 255, 255, .2), rgba(255, 255, 255, .2))";
    for (const bg of ["right center / calc(100% - 4px) 1px", "center / 100% 1px", "left center / calc(100% - 4px) 1px"]) {
      const cell = document.createElement("div");
      cell.style.cssText = `display: table-cell; height: 17px; padding: 0; background: ${line} ${bg} no-repeat;`;
      d.append(cell);
    }
    return d;
  }
  function zxArrange(list) {
    const ours = [...list.querySelectorAll(":scope > [data-zx-order]")].sort((a, b) => a.dataset.zxOrder - b.dataset.zxOrder);
    if (!ours.length) return;
    const dividers = list.querySelectorAll(":scope > .zx-divider");
    dividers.forEach((d, i) => i > 0 && d.remove());
    const want = [...ours, dividers[0] || zxDivider()];
    if (!want.every((node, i) => list.children[i] === node)) list.prepend(...want);
  }

  function addMenuItem() {
    const menu = document.querySelector("#movie_player .ytp-settings-menu");
    const list = menu?.querySelector(".ytp-panel-menu");
    if (!list || menu.querySelector(".ytp-panel-header")) return;
    if (list.querySelector(".ytsb-item")) return zxArrange(list);
    const item = el(
      "div",
      {
        className: "ytp-menuitem ytsb-item ytsb-act",
        role: "menuitem",
        "aria-haspopup": "true", // YouTube's › arrow, like Quality and Playback speed
        tabIndex: 0,
      },
      el("div", { className: "ytp-menuitem-icon" }, icon()),
      el("div", { className: "ytp-menuitem-label" }, "SponsorBlock"),
      el("div", { className: "ytp-menuitem-content" }, skipCountText())
    );
    item.dataset.zxOrder = "1";
    item._ytsbActivate = () => showPanel(menu, null);
    list.append(item);
    zxArrange(list);
    // YouTube re-sizes the menu every time it opens, without counting our row.
    if (!menu._ytsbObserved) {
      menu._ytsbObserved = true;
      new MutationObserver(() => {
        keepPanelSize(menu);
        fitMenu(menu);
      }).observe(menu, { attributes: true, attributeFilter: ["style"] });
    }
    fitMenu(menu);
  }

  // Grow the main menu so our row isn't cut off (capped by the player height;
  // past that, the list scrolls like YouTube's own long menus). Measures the
  // whole list, bottom padding included: measuring to the last row left the
  // menu 8px short, so it scrolled.
  function fitMenu(menu) {
    const item = menu.querySelector(".ytsb-item");
    if (!item || menu.querySelector(".ytp-panel-header")) return;
    const list = item.closest(".ytp-panel-menu");
    const over = list.getBoundingClientRect().bottom - menu.getBoundingClientRect().bottom;
    const room = (player()?.clientHeight || 0) - 70 - menu.offsetHeight;
    const grow = Math.min(over, room);
    if (grow < 1) return;
    for (const n of [menu, list.closest(".ytp-panel"), list]) {
      if (n.style.height) n.style.height = parseFloat(n.style.height) + grow + "px";
    }
  }

  // YouTube sizes the menu to its own main panel again on seeks (so on every
  // skip) and other updates, even while one of our panels is open: that cut
  // our panel off with no way to scroll. Put the open panel's size back.
  function keepPanelSize(menu) {
    const panel = menu.querySelector(".ytsb-panel");
    if (!panel || menu.classList.contains("ytp-popup-animating")) return;
    if (menu.style.width !== panel.style.width) menu.style.width = panel.style.width;
    if (menu.style.height !== panel.style.height) menu.style.height = panel.style.height;
  }

  // A plain information row (time saved, version): looks like a menu row but isn't a setting
  // (aria-disabled, so YouTube gives it no hover).
  function infoRow(label, icon, content, tip = TIPS[label]) {
    return describe(el(
      "div",
      { className: "ytp-menuitem ytsb-stat", role: "menuitem", "aria-disabled": "true" },
      el("div", { className: "ytp-menuitem-icon" }, icon),
      el("div", { className: "ytp-menuitem-label" }, label),
      el("div", { className: "ytp-menuitem-content" }, content)
    ), tip);
  }

  // The settings code row: reads like the other information rows. Clicking the code turns it
  // into a text field in place: Enter applies a pasted code (then the main page shows the new
  // settings); Esc, clicking away or an invalid code put the current code back.
  function settingsCodeRow(menu) {
    const code = el("span", { className: "ytsb-code ytsb-act", tabIndex: 0, title: "Click to paste a settings code" }, settingsCode());
    const row = infoRow("Settings code", menuIcon("M8 7 3 12l5 5 1.4-1.4L5.8 12l3.6-3.6Zm8 0-1.4 1.4 3.6 3.6-3.6 3.6L16 17l5-5Z"), code);
    code._ytsbActivate = () => {
      const input = el("input", {
        className: "ytsb-code ytsb-code-input",
        value: code.textContent,
        spellcheck: false,
        "aria-label": "Settings code",
      });
      input.style.width = code.textContent.length + 1 + "ch";
      let done = false;
      const close = () => {
        if (done) return;
        done = true;
        input.replaceWith(code);
      };
      input.addEventListener("keydown", (e) => {
        e.stopPropagation(); // typing here isn't a player shortcut
        if (e.key === "Escape") return close();
        if (e.key !== "Enter") return;
        if (applySettingsCode(input.value)) {
          done = true;
          showPanel(menu, null, false); // the main page, showing the new settings
        } else {
          close(); // not a code: back to the current one, nothing changed
        }
      });
      input.addEventListener("input", () => (input.style.width = Math.max(input.value.length + 1, 10) + "ch"));
      input.addEventListener("blur", close);
      code.replaceWith(input);
      input.focus();
      input.select();
    };
    return row;
  }

  // A row built from YouTube's own menu classes. aria-haspopup gets YouTube's ›
  // arrow; menuitemcheckbox + toggle-checkbox gets its on/off switch.
  // Rows are activated by the document-level handler at the end of the script
  // (see "Clicks"), through r._ytsbActivate.
  // What each setting row does, shown on hover (by label; not used on the choice lists, whose
  // option labels repeat). Category descriptions follow SponsorBlock's own definitions.
  const TIPS = {
    "Notification position": "Where SponsorBlock's notices appear in the player, or Off for none.",
    "Notification length": "How long notices such as Skipped stay on screen.",
    "Seek bar": "Show section colours on the seek bar, and whether over the played part too.",
    "Bar colour strength": "How strong the section colours are on the seek bar.",
    "Graph colour strength": "How much the section colours replace the white of the Most replayed graph.",
    "Played part on graph":
      "Also colour the Most replayed graph for every section shown on the bar, up to where you are in the video.",
    "Skip button follows controls":
      "Move the skip button down when the player controls hide, and back up above them when they show. Off: it stays above the controls all the time.",
    "Countdown before Auto skip": "Count down 5 seconds before an auto skip. Click the countdown to cancel that skip.",
    "Exclusive access tag": "Show a tag when the whole video is labelled, such as exclusive access or a sponsored video.",
    "Section length notice": "When a section you watch starts, show how long it lasts. Click it to skip the section.",
    Sponsor: "Paid promotion, paid referrals and direct advertisements.",
    "Self-promotion": "Unpaid or self promotion: merch, donations, shoutouts and the creator's other channels.",
    "Interaction reminder": "Reminders to like, subscribe or follow in the middle of the content.",
    Intro: "An intro animation, pause or title card with no real content.",
    "Endcards/credits": "Credits or endcards once the content is over.",
    "Preview/recap": "A recap of earlier episodes, or a preview of what's coming up.",
    "Hook/greetings": "Greetings and teasers at the start that aren't the content itself.",
    "Filler tangent": "Tangents and jokes not needed to follow the main content.",
    "Non-music section": "The parts of a music video that aren't the music.",
    "Auto skipped": "Sections skipped automatically, and the time that saved.",
    "Manually skipped": "Sections skipped with the skip button or a notice, and the time that saved.",
    "Total time saved": "All skips together, and the total time saved.",
    Skip: "No skip, a skip button while it plays, or skip it automatically.",
    Show: "Where this section's colour shows: the seek bar, the Most replayed graph, both or neither.",
    "Countdown to end": "Count down to the end of this section while it plays. Click the countdown to skip it.",
    Colour: "This section's colour on the seek bar, the graph and in notices.",
    "Settings code": "All your settings as one code. Click it to paste a code, say from another browser.",
    Version: "The version of this SponsorBlock userscript.",
  };

  function menuRow({ label, icon, content, role = "menuitem", checked, popup, onclick, tip = role === "menuitemradio" ? null : TIPS[label] }) {
    const r = el(
      "div",
      {
        className: "ytp-menuitem ytsb-act",
        role,
        tabIndex: 0,
      },
      // Icon and value cells only when used, like YouTube's own rows: an empty
      // icon cell adds a gap on the left that Quality/Subtitles rows don't have.
      ...(icon ? [el("div", { className: "ytp-menuitem-icon" }, icon)] : []),
      el("div", { className: "ytp-menuitem-label" }, label),
      ...(content ? [el("div", { className: "ytp-menuitem-content" }, content)] : [])
    );
    if (popup) r.setAttribute("aria-haspopup", "true");
    if (checked !== undefined) r.setAttribute("aria-checked", String(checked));
    r._ytsbActivate = () => {
      clearTimeout(tipTimer);
      hideTooltip(); // the row may slide away to another page
      onclick(r);
    };
    return describe(r, tip);
  }

  // Player frame with a notice box in the chosen corner (none when off),
  // drawn like YouTube's 24px menu icons.
  function cornerIcon(pos) {
    const x = pos.endsWith("left") ? 5 : pos.endsWith("middle") ? 9 : 13;
    const y = pos.startsWith("top") ? 7 : 13;
    const box = pos === "off" ? "" : `M${x} ${y}h6v4h-6Z`;
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("fill", "none");
    svg.setAttribute("width", "24");
    svg.setAttribute("height", "24");
    svg.setAttribute("viewBox", "0 0 24 24");
    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", `M3 3h18a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm0 2v14h18V5H3Z${box}`);
    path.setAttribute("fill", "white");
    path.setAttribute("fill-rule", "evenodd");
    svg.append(path);
    return svg;
  }

  // A stopwatch.
  function timerIcon() {
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("fill", "none");
    svg.setAttribute("width", "24");
    svg.setAttribute("height", "24");
    svg.setAttribute("viewBox", "0 0 24 24");
    const path = document.createElementNS(NS, "path");
    path.setAttribute(
      "d",
      "M9 1h6v2H9ZM12 5a8 8 0 1 1 0 16a8 8 0 0 1 0-16Zm0 2a6 6 0 1 0 0 12a6 6 0 0 0 0-12Zm-1 2h2v5h-2Z"
    );
    path.setAttribute("fill", "white");
    path.setAttribute("fill-rule", "evenodd");
    svg.append(path);
    return svg;
  }

  // 24px white menu icons from one path.
  const menuIcon = (d) => svgEl("svg", { width: 24, height: 24, viewBox: "0 0 24 24", fill: "none" }, svgEl("path", { d, fill: "white" }));
  // A span with end marks: a section's length.
  const lengthIcon = () => menuIcon("M3 11h18v2H3ZM3 7h2v10H3ZM19 7h2v10h-2Z");
  // ▶| like the skip button.
  const skipButtonIcon = () => menuIcon("M5 18l10-6L5 6v12ZM17 6v12h2V6h-2Z");

  // 45 -> "45s", 512 -> "8m 32s", 4000 -> "1h 6m"
  const duration = (sec) => {
    const s = Math.round(sec);
    if (s < 60) return `${s}s`;
    if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
    return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  };

  // Colour strength: a bar or a "most replayed" graph, filled faint to solid.
  const STRENGTH_SHAPES = {
    bar: "M5 9h14a3 3 0 0 1 0 6H5a3 3 0 0 1 0-6Z",
    graph: "M2 20C4.5 20 5 9 8.5 9s3 6 6.5 6 3-10 7-10v15Z",
  };
  function strengthIcon(shape) {
    const id = "ytsb-strength-" + ++heatId;
    return svgEl(
      "svg",
      { width: 24, height: 24, viewBox: "0 0 24 24" },
      svgEl(
        "defs",
        {},
        svgEl(
          "linearGradient",
          { id, x1: 0, x2: 1, y1: 0, y2: 0 },
          svgEl("stop", { offset: 0, "stop-color": "white", "stop-opacity": 0.2 }),
          svgEl("stop", { offset: 1, "stop-color": "white", "stop-opacity": 1 })
        )
      ),
      svgEl("path", { d: STRENGTH_SHAPES[shape], fill: `url(#${id})` })
    );
  }

  // A seek bar with its scrubber dot.
  function seekBarIcon() {
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("fill", "none");
    svg.setAttribute("width", "24");
    svg.setAttribute("height", "24");
    svg.setAttribute("viewBox", "0 0 24 24");
    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", "M2 11h20v2H2ZM9 8.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 0 1 0-7Z");
    path.setAttribute("fill", "white");
    svg.append(path);
    return svg;
  }

  // The category's marker in the menu, in its colour, saying where it shows: a short bar
  // (bar only), a small "most replayed" curve (graph only), the curve over the bar (both),
  // or a dot (neither).
  function marker(c) {
    if (!c.graph) {
      const d = el("span", { className: c.bar ? "ytsb-mark ytsb-on-bar" : "ytsb-mark" });
      d.style.background = barColor(c.color);
      return d;
    }
    const id = "ytsb-mark-" + ++heatId;
    const lift = c.bar ? -3 : 0; // the curve sits higher when the bar is under it
    // Narrower than the bar marker, so with its round ends the curve stays inside the bar's width.
    // A small hill, then a tall spike: unequal peaks, so it reads as a graph, not an "m".
    const curve = "M5.6 16C6.6 16 7.2 13.5 8.4 13.5S10 15 11 15 13.2 8 14.4 8 16.6 16 18.4 16";
    // Same look as the bar dots: the colour at the bar strength over a faint white base.
    const tinted = (attrs) => [
      svgEl("path", { ...attrs, opacity: 0.2, ...(attrs.stroke ? { stroke: "white" } : { fill: attrs.fill === "none" ? "none" : "white" }) }),
      svgEl("path", { ...attrs, opacity: barStrength }),
    ];
    return svgEl(
      "svg",
      { width: 24, height: 24, viewBox: "0 0 24 24" },
      svgEl(
        "defs",
        {},
        // Fill under the line: the colour at the bar strength (50% by default) fading to clear.
        svgEl(
          "linearGradient",
          { id, x1: 0, x2: 0, y1: 0, y2: 1 },
          svgEl("stop", { offset: 0, "stop-color": c.color, "stop-opacity": 1 }),
          svgEl("stop", { offset: 1, "stop-color": c.color, "stop-opacity": 0 })
        ),
        // The line's own shape cut out of the fill, so the fill never sits under the line
        // (which brightened it and read as a second line).
        svgEl(
          "mask",
          { id: id + "-cut", maskUnits: "userSpaceOnUse", x: 0, y: -4, width: 24, height: 28, style: "mask-type: luminance" },
          svgEl("rect", { x: 0, y: -4, width: 24, height: 28, fill: "white" }),
          svgEl("path", { d: curve, fill: "none", stroke: "black", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" })
        )
      ),
      svgEl(
        "g",
        { transform: `translate(0 ${lift})` },
        svgEl("path", { d: curve + "Z", fill: `url(#${id})`, opacity: barStrength, mask: `url(#${id}-cut)` }),
        ...tinted({ d: curve, fill: "none", stroke: c.color, "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" })
      ),
      ...(c.bar ? tinted({ d: "M5.75 15.5h12.5a1.75 1.75 0 0 1 0 3.5H5.75a1.75 1.75 0 0 1 0-3.5Z", fill: c.color }) : [])
    );
  }

  function summary(c) {
    if (c.skip || c.manual) return SKIP_MODES[skipMode(c)];
    return showMode(c) === "none" ? "Off" : SHOW_MODES[showMode(c)];
  }

  // ---- Panel navigation, copying what YouTube does for its own sub-menus:
  // the new panel starts off-screen (ytp-panel-animate-forward/back), then one
  // frame later the menu gets ytp-popup-animating, the old panel slides out, the
  // new one slides in and the menu animates to the new panel's size.

  const ANIM_MS = 250; // YouTube removes the old panel after the same delay
  const mainPanel = (menu) => menu.querySelector(".ytp-popup-content > .ytp-panel:not(.ytsb-panel)");

  // Natural size, like YouTube's panels: .ytp-panel-menu is a CSS table that
  // grows to fit its rows, so a fixed size would clip them. Height is capped by
  // the player; past that the panel scrolls.
  function fitPanel(panel) {
    panel.style.width = "max-content";
    panel.style.height = "auto";
    const r = panel.getBoundingClientRect();
    // At most the header and 10 rows; the rest scrolls.
    const rows = panel.querySelectorAll(".ytp-panel-menu > .ytp-menuitem");
    const tenRows = rows.length > 10 ? rows[10].getBoundingClientRect().top - r.top : Infinity;
    const size = { w: Math.ceil(r.width), h: Math.ceil(Math.min(r.height, tenRows, (player()?.clientHeight || 400) - 70)) };
    panel.style.width = size.w + "px";
    panel.style.height = size.h + "px";
    // Capped height means a scrollbar, which would otherwise eat into the rows and clip their right ends.
    const scroll = panel.querySelector(":scope > .ytsb-scroll");
    if (scroll) size.w += scroll.offsetWidth - scroll.clientWidth;
    panel.style.width = size.w + "px";
    return size;
  }

  function slide(menu, from, to, forward, size, done) {
    if (menu.classList.contains("ytp-popup-animating")) return;
    to.classList.add(forward ? "ytp-panel-animate-forward" : "ytp-panel-animate-back");
    to.getBoundingClientRect(); // commit the off-screen start position
    requestAnimationFrame(() => {
      const leave = forward ? "ytp-panel-animate-back" : "ytp-panel-animate-forward";
      menu.classList.add("ytp-popup-animating");
      from.classList.add(leave);
      to.classList.remove("ytp-panel-animate-forward", "ytp-panel-animate-back");
      menu.style.width = size.w + "px";
      menu.style.height = size.h + "px";
      setTimeout(() => {
        menu.classList.remove("ytp-popup-animating");
        from.classList.remove(leave);
        done();
      }, ANIM_MS);
    });
  }

  // The choice pages: [options, current choice, what picking one does], by view
  // (or by sub for a category's own choices, which get the category).
  const PAGE_TITLES = {
    position: "Notification position",
    seekbar: "Seek bar",
    barstrength: "Bar colour strength",
    graphstrength: "Graph colour strength",
    noticelength: "Notification length",
    length: "Section length notice",
    info: "Info",
  };
  const SUB_TITLES = { skip: "Skip", show: "Show", end: "Countdown to end" };

  const CHOICES = {
    end: (cat) => [
      END_COUNTDOWNS,
      settings[cat].endCountdown || "off",
      (k) => {
        settings[cat].endCountdown = k;
        saveSettings();
      },
    ],
    length: () => [
      LENGTH_NOTICES,
      lengthNotice,
      (k) => {
        lengthNotice = k;
        localStorage.setItem(LENGTH_STORE, k);
      },
    ],
    skip: (cat) => [
      SKIP_MODES,
      skipMode(settings[cat]),
      (k) => {
        settings[cat].skip = k === "auto";
        settings[cat].manual = k === "manual";
        saveSettings();
        drawBar();
      },
    ],
    show: (cat) => [
      SHOW_MODES,
      showMode(settings[cat]),
      (k) => {
        settings[cat].bar = k === "both" || k === "bar";
        settings[cat].graph = k === "both" || k === "graph";
        saveSettings();
        drawBar();
      },
    ],
    position: () => [
      POSITIONS,
      position,
      (k) => {
        position = k;
        localStorage.setItem(POSITION_STORE, k);
        showToast(settings.sponsor.color, "Preview");
      },
    ],
    seekbar: () => [
      BAR_MODES,
      barMode,
      (k) => {
        barMode = k;
        localStorage.setItem(BAR_STORE, k);
        drawBar();
      },
    ],
  };

  // The slider pages (built like YouTube's Playback speed): what each sets, its range and step,
  // the preset chips, the default, and how a value reads.
  const strengthPage = (current, set, fallback) => ({
    current, set, fallback, min: 0, max: 1, step: 0.05, presets: [0.25, 0.5, 0.75, 1], format: percent, name: "strength",
  });
  const SLIDER_PAGES = {
    barstrength: () =>
      strengthPage(barStrength, (v) => {
        barStrength = v;
        localStorage.setItem(BAR_STRENGTH_STORE, v);
        drawBar();
      }, 0.5),
    graphstrength: () =>
      strengthPage(graphStrength, (v) => {
        graphStrength = v;
        localStorage.setItem(GRAPH_STRENGTH_STORE, v);
        drawBar(); // redraws the graph too
      }, 0.75),
    noticelength: () => ({
      current: noticeSeconds,
      set: (v) => {
        noticeSeconds = v;
        localStorage.setItem(NOTICE_STORE, v);
      },
      fallback: 3,
      min: 1,
      max: 10,
      step: 0.5,
      presets: [2, 3, 5, 8],
      format: seconds,
      name: "notification length",
    }),
  };

  // A page built from YouTube's Playback speed parts (so it looks and behaves
  // like it): the value, a slider with - and +, and preset chips, the default
  // one labelled like YouTube's "Normal".
  function sliderPanel({ current, set, fallback, min, max, step, presets, format, name }) {
    const clamp = (v) => Math.min(max, Math.max(min, +(Math.round(v / step) * step).toFixed(2)));
    const value = el("span", {}, format(current));
    const sliderText = el("p", { className: "ytp-speedslider-text" }, format(current));
    const slider = el("input", {
      className: "ytp-input-slider ytp-speedslider ytp-varispeed-input-slider",
      type: "range",
      min: String(min),
      max: String(max),
      step: String(step),
      "aria-label": name[0].toUpperCase() + name.slice(1),
    });
    const apply = (v) => {
      v = clamp(v);
      set(v);
      slider.value = v;
      slider.style.setProperty("--yt-slider-shape-gradient-percent", ((v - min) / (max - min)) * 100 + "%");
      value.textContent = sliderText.textContent = format(v);
    };
    slider.addEventListener("input", () => apply(+slider.value));
    const stepButton = (delta) => {
      const b = el(
        "button",
        {
          className: "ytp-button ytp-variable-speed-panel-button ytp-variable-speed-panel-increment-button ytsb-act",
          "aria-label": `${delta < 0 ? "Decrease" : "Increase"} ${name} ${format(step)}`,
        },
        el("span", {}, delta < 0 ? "-" : "+")
      );
      b._ytsbActivate = () => apply(+slider.value + delta);
      return b;
    };
    const chips = presets.map((v) => {
      const b = el("button", { className: "ytp-button ytp-variable-speed-panel-preset-button ytp-variable-speed-panel-button ytsb-act" }, el("span", {}, format(v)));
      b._ytsbActivate = () => apply(v);
      return el(
        "div",
        { className: "ytp-variable-speed-panel-preset-button-wrapper" },
        b,
        ...(v === fallback ? [el("div", { className: "ytp-variable-speed-panel-preset-button-label-text" }, "Default")] : [])
      );
    });
    apply(current);
    return el(
      "div",
      { className: "ytp-variable-speed-panel-content" },
      el("div", { className: "ytp-speed-display-container" }, el("div", { className: "ytp-variable-speed-panel-display" }, value)),
      el(
        "div",
        { className: "ytp-variable-speed-panel-slider-container" },
        stepButton(-step),
        el("div", { className: "ytp-input-slider-section" }, el("div", { className: "ytp-speedslider-indicator-container" }, sliderText), slider),
        stepButton(step)
      ),
      el("div", { className: "ytp-variable-speed-panel-chips" }, ...chips)
    );
  }

  // view: null for the category list, a category key for its options,
  // "skip:<category>" / "show:<category>" for its choices, or "position" / "seekbar".
  function showPanel(menu, view, forward = true) {
    const [sub, subCat] = view?.includes(":") ? view.split(":") : [];
    if (menu.classList.contains("ytp-popup-animating")) return;
    const content = menu.querySelector(".ytp-popup-content");
    const from = menu.querySelector(".ytsb-panel") || mainPanel(menu);
    if (from === mainPanel(menu)) menu._ytsbMainSize = { w: menu.offsetWidth, h: menu.offsetHeight };

    // Like YouTube's sub-menus, the whole header (arrow and title) goes back.
    const back = el("button", { className: "ytp-button ytp-panel-back-button", "aria-label": "Back to previous menu" });
    const header = el(
      "div",
      { className: "ytp-panel-header ytsb-act" },
      el("div", { className: "ytp-panel-back-button-container" }, back),
      el(
        "span",
        { className: "ytp-panel-title", role: "heading", "aria-level": "2" },
        sub ? SUB_TITLES[sub] : PAGE_TITLES[view] || (view ? CATEGORIES[view].name : "SponsorBlock")
      )
    );
    header.style.cursor = "pointer";
    header._ytsbActivate = () => (subCat ? showPanel(menu, subCat, false) : view ? showPanel(menu, null, false) : backToMain(menu));
    if (!view) {
      // "Info" on the right of the header, like "Options" on YouTube's Subtitles/CC page.
      const info = el("button", { className: "ytp-button ytp-panel-options ytsb-act" }, "Info");
      info._ytsbActivate = () => showPanel(menu, "info");
      header.append(info);
    }
    const list = el("div", { className: "ytp-panel-menu", role: "menu" });
    let body = list; // a strength page has its own body instead of menu rows

    if (!view) {
      list.append(
        menuRow({
          label: "Notification position",
          icon: cornerIcon(position),
          content: POSITIONS[position],
          popup: true,
          onclick: () => showPanel(menu, "position"),
        }),
        menuRow({
          label: "Notification length",
          icon: timerIcon(),
          content: seconds(noticeSeconds),
          popup: true,
          onclick: () => showPanel(menu, "noticelength"),
        }),
        menuRow({ label: "Seek bar", icon: seekBarIcon(), content: BAR_MODES[barMode], popup: true, onclick: () => showPanel(menu, "seekbar") }),
        menuRow({
          label: "Bar colour strength",
          icon: strengthIcon("bar"),
          content: percent(barStrength),
          popup: true,
          onclick: () => showPanel(menu, "barstrength"),
        }),
        menuRow({
          label: "Graph colour strength",
          icon: strengthIcon("graph"),
          content: percent(graphStrength),
          popup: true,
          onclick: () => showPanel(menu, "graphstrength"),
        }),
        menuRow({
          label: "Played part on graph",
          icon: menuIcon("M3.5 18.49l6-6.01 4 4L22 6.92l-1.41-1.41-7.09 7.97-4-4L2 16.99z"),
          role: "menuitemcheckbox",
          checked: graphPlayed,
          content: el("div", { className: "ytp-menuitem-toggle-checkbox" }),
          onclick: (r) => {
            graphPlayed = !graphPlayed;
            localStorage.setItem(GRAPH_PLAYED_STORE, String(graphPlayed));
            r.setAttribute("aria-checked", String(graphPlayed));
            drawBar(); // the graph's colours change right away
          },
        }),
        menuRow({
          label: "Skip button follows controls",
          icon: menuIcon("M12 5.83 15.17 9l1.41-1.41L12 3 7.41 7.59 8.83 9 12 5.83zm0 12.34L8.83 15l-1.41 1.41L12 21l4.59-4.59L15.17 15 12 18.17z"),
          role: "menuitemcheckbox",
          checked: skipFollows,
          content: el("div", { className: "ytp-menuitem-toggle-checkbox" }),
          onclick: (r) => {
            skipFollows = !skipFollows;
            localStorage.setItem(SKIP_FOLLOWS_STORE, String(skipFollows));
            r.setAttribute("aria-checked", String(skipFollows));
            player()?.classList.toggle("ytsb-skip-fixed", !skipFollows);
          },
        }),
        menuRow({
          label: "Countdown before Auto skip",
          icon: timerIcon(),
          role: "menuitemcheckbox",
          checked: countdown,
          content: el("div", { className: "ytp-menuitem-toggle-checkbox" }),
          onclick: (r) => {
            countdown = !countdown;
            localStorage.setItem(COUNTDOWN_STORE, String(countdown));
            r.setAttribute("aria-checked", String(countdown));
          },
        }),
        menuRow({
          label: "Exclusive access tag",
          icon: menuIcon(
            "M17.63 5.84C17.27 5.33 16.67 5 16 5L5 5.01C3.9 5.01 3 5.9 3 7v10c0 1.1.9 1.99 2 1.99L16 19c.67 0 1.27-.33 1.63-.84L22 12l-4.37-6.16ZM16 17H5V7h11l3.55 5L16 17Z"
          ),
          role: "menuitemcheckbox",
          checked: videoLabelOn,
          content: el("div", { className: "ytp-menuitem-toggle-checkbox" }),
          onclick: (r) => {
            videoLabelOn = !videoLabelOn;
            localStorage.setItem(VIDEO_LABEL_STORE, String(videoLabelOn));
            r.setAttribute("aria-checked", String(videoLabelOn));
            labelDismissed = null; // a dismissed tag comes back with the switch
            showVideoLabel(); // fades the tag on this video in or out right away
          },
        }),
        menuRow({
          label: "Section length notice",
          icon: lengthIcon(),
          content: LENGTH_NOTICES[lengthNotice],
          popup: true,
          onclick: () => showPanel(menu, "length"),
        })
      );
      for (const [k, d] of Object.entries(CATEGORIES)) {
        list.append(
          menuRow({ label: d.name, icon: marker(settings[k]), content: summary(settings[k]), popup: true, onclick: () => showPanel(menu, k) })
        );
      }
    } else if (view === "info") {
      // Time saved first, then (below a divider like the one between our rows and YouTube's) the
      // settings code and version. All plain rows (aria-disabled, so YouTube gives them no hover).
      const stats = loadStats();
      const statRow = (label, icon, s) => infoRow(label, icon, `${s.count} · ${duration(s.seconds)}`);
      list.append(
        statRow("Auto skipped", icon(), stats.auto),
        statRow("Manually skipped", skipButtonIcon(), stats.manual),
        statRow("Total time saved", timerIcon(), {
          count: stats.auto.count + stats.manual.count,
          seconds: stats.auto.seconds + stats.manual.seconds,
        }),
        zxDivider(),
        settingsCodeRow(menu),
        infoRow("Version", menuIcon("M11 7h2v2h-2Zm0 4h2v6h-2Zm1-9a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16Z"), VERSION)
      );
    } else if (SLIDER_PAGES[view]) {
      body = sliderPanel(SLIDER_PAGES[view]());
    } else if (CHOICES[sub || view]) {
      // Radio rows like Quality's, but picking one stays on this page so you
      // can try the options: a corner previews the notice, the bar and graph redraw.
      const [options, current, pick] = CHOICES[sub || view](subCat);
      for (const [k, label] of Object.entries(options)) {
        list.append(
          menuRow({
            label,
            role: "menuitemradio",
            checked: k === current,
            onclick: (picked) => {
              for (const r of list.children) r.setAttribute("aria-checked", String(r === picked));
              pick(k);
            },
          })
        );
      }
    } else {
      const c = settings[view];
      const picker = el("input", {
        type: "color",
        value: c.color,
        className: "ytsb-color",
        "aria-label": `${CATEGORIES[view].name} colour`,
        oninput: () => {
          c.color = picker.value;
          saveSettings();
          drawBar();
        },
        onclick: (e) => e.stopPropagation(),
      });
      list.append(
        menuRow({ label: "Skip", content: SKIP_MODES[skipMode(c)], popup: true, onclick: () => showPanel(menu, "skip:" + view) }),
        menuRow({ label: "Show", content: SHOW_MODES[showMode(c)], popup: true, onclick: () => showPanel(menu, "show:" + view) }),
        ...(END_COUNTDOWN_SHOWN
          ? [
              menuRow({
                label: "Countdown to end",
                content: END_COUNTDOWNS[c.endCountdown || "off"],
                popup: true,
                onclick: () => showPanel(menu, "end:" + view),
              }),
            ]
          : []),
        menuRow({ label: "Colour", content: picker, onclick: () => picker.click() })
      );
    }

    // Rows go in a scroll box, so the list itself stays YouTube's full-width table (rows reach the
    // panel's right edge) while a long page scrolls under the header.
    const panel = el("div", { className: "ytp-panel ytsb-panel" }, header, body === list ? el("div", { className: "ytsb-scroll" }, list) : body);
    panel.addEventListener("click", (e) => e.stopPropagation());
    panel.classList.add(forward ? "ytp-panel-animate-forward" : "ytp-panel-animate-back"); // off-screen until the slide
    content.append(panel);
    slide(menu, from, panel, forward, fitPanel(panel), () => {
      if (from.classList.contains("ytsb-panel")) from.remove();
      else from.style.display = "none";
    });
  }

  function updateItemCount(menu) {
    const count = menu.querySelector(".ytsb-item .ytp-menuitem-content");
    if (count) count.textContent = skipCountText();
  }

  // Back arrow on the category list: slide back to YouTube's main settings panel.
  function backToMain(menu) {
    const from = menu.querySelector(".ytsb-panel");
    const main = mainPanel(menu);
    if (!from || !main) return;
    updateItemCount(menu);
    main.style.display = "";
    slide(menu, from, main, false, menu._ytsbMainSize, () => from.remove());
  }

  // Instant reset, for when the menu is reopened. Works from the DOM, so it
  // can't lose track of an open panel.
  function closePanel(menu) {
    if (!menu.querySelector(".ytsb-panel")) return;
    menu.querySelectorAll(".ytsb-panel").forEach((p) => p.remove());
    menu.classList.remove("ytp-popup-animating");
    const main = mainPanel(menu);
    if (main) {
      main.style.display = "";
      main.classList.remove("ytp-panel-animate-forward", "ytp-panel-animate-back");
    }
    if (menu._ytsbMainSize) {
      menu.style.width = menu._ytsbMainSize.w + "px";
      menu.style.height = menu._ytsbMainSize.h + "px";
    }
    updateItemCount(menu);
  }

  // ==================== SEEK BAR HOVER LABEL ====================
  // In YouTube's hover preview over the seek bar, a badge on the thumbnail's
  // top-left corner names the segment there, with its colour dot, for when the
  // colour alone doesn't say which category it is. Reads the time YouTube shows
  // in the pill under the thumbnail, so it always matches the preview.

  let hoverFrame = 0;

  function updateHoverLabel() {
    hoverFrame = 0;
    checkHeatMap(); // the graph shows while hovering the bar, so this is when it needs colouring
    const preview = document.querySelector("#movie_player .ytp-tooltip.ytp-preview");
    const pill = preview?.querySelector(".ytp-tooltip-progress-bar-pill");
    const thumb = preview?.querySelector(".ytp-tooltip-bg");
    if (!pill || !thumb) return;
    const stamp = pill.querySelector(".ytp-tooltip-progress-bar-pill-time-stamp")?.textContent.trim() || "";
    const t = stamp.split(":").reduce((sum, part) => sum * 60 + parseFloat(part), 0); // "1:02:03" -> 3723
    const seg =
      barMode === "off" || !stamp
        ? null
        : segments.filter((s) => (settings[s.cat]?.bar || settings[s.cat]?.graph) && t >= s.start && t < s.end).sort(onTop)[0];
    let label = thumb.querySelector(".ytsb-hoverlabel");
    if (!seg) {
      if (label) label.hidden = true;
      return;
    }
    if (!label) {
      label = el("span", { className: "ytsb-hoverlabel" }, el("span", { className: "ytsb-dot" }), el("span"));
      thumb.append(label);
    }
    label.hidden = false;
    label.firstChild.style.background = barColor(settings[seg.cat].color);
    label.lastChild.textContent = CATEGORIES[seg.cat].name;
  }

  // After YouTube's own handler has updated the preview for this mouse position.
  document.addEventListener(
    "mousemove",
    (e) => {
      if (!hoverFrame && e.target instanceof Element && e.target.closest(".ytp-progress-bar-container")) {
        hoverFrame = requestAnimationFrame(updateHoverLabel);
      }
    },
    true
  );

  // ==================== WIRING ====================

  const onVideo = (type, fn) =>
    document.addEventListener(type, (e) => e.target === mainVideo() && fn(), true);

  onVideo("loadedmetadata", () => {
    checkVideo();
    drawBar();
  });
  onVideo("durationchange", drawBar);
  onVideo("playing", () => {
    if (!raf) loop();
    flashVideoLabel();
    toastFillPause(false);
  });
  // The countdown to end stays, stopped.
  onVideo("pause", () => ["section", "peek", "countdown"].includes(toastKind) && toastFillPause(true));
  onVideo("timeupdate", () => {
    // Also picks up the video when this script started after it loaded:
    // wBlock (Safari) injects scripts asynchronously, so "document-start" can
    // arrive after loadedmetadata has already fired. Cheap: compares URL ids.
    checkVideo();
    tick();
    clipBar();
  });
  onVideo("seeked", () => {
    clipBar();
    // Landing anywhere (a click on the bar, a key, a skip) is a fresh entry into the section
    // there: its notice shows again, with the time left from that point. Checked now, as no
    // further ticks come while paused.
    sectionSeg = lengthShownFor = null;
    const video = mainVideo();
    if (video && !inAd()) {
      updateSectionNotice(video, video.currentTime);
      updateSkipButton(video.currentTime);
    }
  });
  // Chapter pieces move when the player resizes (window, theatre, fullscreen).
  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(drawBar, 150);
  });
  document.addEventListener("yt-navigate-finish", checkVideo);

  // Clicks: our rows (.ytsb-act) are activated here, in the capture phase at the
  // document, before any of YouTube's menu handlers. Some YouTube menu versions
  // rebuild or copy rows and swallow clicks on rows they don't know. The colour
  // picker input is left to open itself.
  for (const type of ["click", "keydown"]) {
    document.addEventListener(
      type,
      (e) => {
        if (!(e.target instanceof Element) || e.target.matches("input")) return;
        const row = e.target.closest(".ytsb-act");
        if (!row) return;
        if (type === "keydown" && e.key !== "Enter" && e.key !== " ") return;
        const activate =
          row._ytsbActivate ||
          // A copy of the main SponsorBlock row made by YouTube has no handler of its own.
          (row.classList.contains("ytsb-item") && (() => showPanel(row.closest(".ytp-settings-menu"), null)));
        if (!activate) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        activate();
      },
      true
    );
  }

  // Reopening the settings menu starts from the main panel, like YouTube's own sub-menus.
  document.addEventListener(
    "click",
    (e) => {
      if (e.target instanceof Element && e.target.closest(".ytp-settings-button")) {
        document.querySelectorAll(".ytp-settings-menu").forEach(closePanel);
        requestAnimationFrame(addMenuItem); // in case the menu was built before this script ran
      }
    },
    true
  );

  let styled = false;
  let pending = false;
  new MutationObserver(() => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      if (!styled && document.head) {
        document.head.append(el("style", {}, CSS));
        styled = true;
      }
      addMenuItem();
      if (mainVideo()?.readyState > 0) checkVideo(); // late start on a loaded, paused video
    });
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
