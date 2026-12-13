// ==UserScript==
// @name         ytpip
// @namespace    https://github.com/user/zex0s
// @version      1.6.1
// @description  Enable Picture-in-Picture mode for YouTube videos
// @match        *://*.youtube.com/*
// @match        *://*.youtube-nocookie.com/*
// @grant        none
// @run-at       document-start
// @icon         https://raw.githubusercontent.com/arnoappenzeller/PiPifier/refs/heads/main/PiPifier%20iOS/Graphic%20Ressources/Icon/Rounded/AppIcon/Icon-167.png
// @license      MIT
// @downloadURL  https://raw.githubusercontent.com/zex0s/wblockscripts/main/ytpip.user.js
// @updateURL    https://raw.githubusercontent.com/zex0s/wblockscripts/main/ytpip.user.js
// ==/UserScript==

/* jshint esversion: 8 */

// Based on PiPifier - https://github.com/arnoappenzeller/PiPifier
// MIT License
//
// Copyright (c) 2024 PiPifier Contributors

(function () {
  "use strict";

  // YouTube's own miniplayer "Expand (i)" icon, turned 180° (FLIP) so the small
  // window sits bottom-right with the arrow pointing out top-left. Same 24px
  // grid and 22x18 frame as the other player icons.
  // Off: small window outlined. On: small window filled, like subtitles fills in.
  const FRAME_AND_ARROW =
    "M21.20 3.01C21.69 3.06 22.15 3.29 22.48 3.65C22.81 4.02 23.00 4.50 23 5V11H21V5H3V19H13V21H3L2.79 20.99C2.33 20.94 1.91 20.73 1.58 20.41C1.26 20.08 1.05 19.66 1.01 19.20L1 19V5C0.99 4.50 1.18 4.02 1.51 3.65C1.84 3.29 2.30 3.06 2.79 3.01L3 3H21L21.20 3.01Z" +
    "M21 13H15V19C15 19.26 15.10 19.51 15.29 19.70C15.48 19.89 15.73 20 16 20C16.26 20 16.51 19.89 16.70 19.70C16.89 19.51 17 19.26 17 19V16.41L21.29 20.70C21.38 20.80 21.49 20.87 21.61 20.93C21.73 20.98 21.87 21.01 22.00 21.01C22.13 21.01 22.26 20.98 22.39 20.93C22.51 20.88 22.62 20.81 22.71 20.71C22.81 20.62 22.88 20.51 22.93 20.39C22.98 20.26 23.01 20.13 23.01 20.00C23.01 19.87 22.98 19.73 22.93 19.61C22.87 19.49 22.80 19.38 22.70 19.29L18.41 15H21C21.26 15 21.51 14.89 21.70 14.70C21.89 14.51 22 14.26 22 14C22 13.73 21.89 13.48 21.70 13.29C21.51 13.10 21.26 13 21 13Z";
  const SMALL_WINDOW =
    "M12.10 6.00L12 6H5L4.89 6.00C4.65 6.03 4.42 6.14 4.25 6.33C4.09 6.51 3.99 6.75 4 7V12L4.00 12.10C4.02 12.33 4.12 12.54 4.29 12.70C4.45 12.86 4.66 12.97 4.89 12.99L5 13H12L12.10 12.99C12.33 12.97 12.54 12.87 12.70 12.70C12.87 12.54 12.97 12.33 12.99 12.10L13 12V7C13.00 6.75 12.90 6.51 12.74 6.32C12.57 6.14 12.34 6.03 12.10 6.00Z";
  const SMALL_WINDOW_HOLE = "M6 11V8H11V11H6Z";
  const PATH_OFF = FRAME_AND_ARROW + SMALL_WINDOW + SMALL_WINDOW_HOLE;
  const PATH_ON = FRAME_AND_ARROW + SMALL_WINDOW;
  const FLIP = "rotate(180 12 12)";

  // Built with createElementNS: YouTube's Trusted Types policy blocks innerHTML in Chrome.
  function createIcon() {
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("fill", "none");
    svg.setAttribute("width", "24");
    svg.setAttribute("height", "24");
    svg.setAttribute("viewBox", "0 0 24 24");
    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", PATH_OFF);
    path.setAttribute("fill", "white");
    path.setAttribute("fill-rule", "evenodd");
    path.setAttribute("transform", FLIP);
    svg.appendChild(path);
    return svg;
  }

  const pipActive = (video) =>
    document.pictureInPictureElement != null ||
    (video != null && video.webkitPresentationMode === "picture-in-picture");

  function updateButton() {
    const button = document.querySelector(".PiPifierButton");
    if (!button) return;
    const on = pipActive(document.querySelector("video"));
    button.querySelector("path").setAttribute("d", on ? PATH_ON : PATH_OFF);
    button.setAttribute("aria-pressed", String(on));
  }

  // Auto picture-in-picture: a switch like YouTube's autoplay one, next to the PiP button. Each click
  // moves it on: off, then PiP when you switch tabs, when you switch apps, or both. Coming back puts
  // the video back in the page.
  const AUTO_STORE = "ytpip-auto";
  const AUTO_MODES = ["off", "tab", "window", "both"];
  const AUTO_TIPS = {
    off: "Auto picture-in-picture is off",
    tab: "Auto picture-in-picture: switching tabs",
    window: "Auto picture-in-picture: switching apps",
    both: "Auto picture-in-picture: switching tabs or apps",
  };
  const stored = localStorage.getItem(AUTO_STORE);
  let autoMode = stored === "true" ? "both" : AUTO_MODES.includes(stored) ? stored : "off"; // "true": 1.5.x's plain on
  let autoEntered = false; // we put it in PiP (so coming back takes it out; a PiP you opened yourself stays)

  // The switch borrows YouTube's own autoplay track and knob classes, so it has their size in every
  // player size and the old and new player looks. Colours and the knob's icon are ours: the new
  // player's autoplay colours (white track and dark knob when on, a faint track and white knob when
  // off). The knob shows the mode: a PiP window (off and both), the tab key, or two windows.
  const KNOB_ICONS = {
    pip: `<path fill="F" d="M2 4h20v7h-2V6H4v12h7v2H2zm11 9h10v8H13z"/>`,
    tab: `<path fill="none" stroke="F" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="M2 12h16M12 6l6 6-6 6M22 4v16"/>`,
    window: `<g fill="none" stroke="F" stroke-width="3" stroke-linejoin="round"><rect x="2" y="8" width="13" height="13" rx="1.5"/><path d="M8 8V3h14v13h-7"/></g>`,
  };
  const knobIcon = (mode) =>
    `url("data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${KNOB_ICONS[mode === "off" || mode === "both" ? "pip" : mode].replaceAll(
        "F",
        mode === "off" ? "#0f0f0f" : "#fff"
      )}</svg>`
    )}")`;
  // Higher than YouTube's own knob rules without !important, so the icon's change can animate.
  const KNOB = ".html5-video-player .ytp-right-controls .ytpip-auto .ytp-autonav-toggle-button";
  function addAutoStyle() {
    if (document.getElementById("ytpip-auto-style")) return;
    const style = document.createElement("style");
    style.id = "ytpip-auto-style";
    style.textContent = `
      .ytpip-auto .ytp-autonav-toggle-button { background-image: none !important; background-color: rgba(255,255,255,.1) !important; }
      .ytpip-auto .ytp-autonav-toggle-button[aria-checked="true"] { background-color: #fff !important; }
      ${KNOB}::after, ${KNOB}[aria-checked]::after {
        background-color: #fff; background-image: var(--ytpip-icon);
        background-size: 64% auto; background-repeat: no-repeat; background-position: 50% 50%;
        transition-property: transform, background-color; /* YouTube eases every change: not the spin's pivot */
      }
      ${KNOB}[aria-checked="true"]::after { background-color: #0f0f0f; }
      /* The old icon spins away to nothing, the new one spins in and springs back. "rotate", not
         "transform": YouTube's transform slides the knob. The knob is round, so only the icon shows it
         turn, as long as it turns about its own centre: "rotate" turns about where the knob sits
         before that slide, so the pivot moves over by the slide (--ytpip-tx, read when it starts). */
      ${KNOB}.ytpip-spin::after { animation: ytpip-spin 0.5s; transform-origin: calc(50% + var(--ytpip-tx, 0px)) 50%; }
      @keyframes ytpip-spin {
        0% { rotate: 0deg; background-size: 64% auto; background-image: var(--ytpip-old); animation-timing-function: ease-in; }
        45% { rotate: 180deg; background-size: 0% auto; background-image: var(--ytpip-old); }
        46% { rotate: 180deg; background-size: 0% auto; background-image: var(--ytpip-icon); animation-timing-function: cubic-bezier(0.2, 1.4, 0.5, 1); }
        100% { rotate: 360deg; background-size: 64% auto; background-image: var(--ytpip-icon); }
      }
    `;
    (document.head || document.documentElement).append(style);
  }

  function addAutoSwitch(pipButton) {
    if (document.querySelector(".ytpip-auto")) return;
    addAutoStyle();
    const button = document.createElement("button");
    button.className = "ytp-button ytpip-auto";
    button.setAttribute("aria-label", "Auto picture-in-picture");
    button.style.cssText = "width: 48px; height: 100%; padding: 0;";
    const container = document.createElement("div");
    container.className = "ytp-autonav-toggle-button-container";
    const track = document.createElement("div");
    track.className = "ytp-autonav-toggle-button";
    track.setAttribute("role", "switch");
    track.setAttribute("aria-checked", String(autoMode !== "off"));
    track.style.setProperty("--ytpip-icon", knobIcon(autoMode));
    container.append(track);
    button.append(container);
    button.addEventListener("click", () => {
      const was = autoMode;
      autoMode = AUTO_MODES[(AUTO_MODES.indexOf(autoMode) + 1) % AUTO_MODES.length];
      localStorage.setItem(AUTO_STORE, autoMode);
      track.setAttribute("aria-checked", String(autoMode !== "off"));
      track.style.setProperty("--ytpip-icon", knobIcon(autoMode));
      // While it stays on, the old icon spins out and the new one spins in.
      track.classList.remove("ytpip-spin");
      if (was !== "off" && autoMode !== "off") {
        track.style.setProperty("--ytpip-old", knobIcon(was));
        const slide = getComputedStyle(track, "::after").transform; // the knob's slide to the "on" side
        track.style.setProperty("--ytpip-tx", (slide === "none" ? 0 : new DOMMatrix(slide).m41) + "px");
        void track.offsetWidth; // restart the animation
        track.classList.add("ytpip-spin");
      }
      showTooltip(button, AUTO_TIPS[autoMode]);
    });
    button.addEventListener("mouseenter", () => showTooltip(button, AUTO_TIPS[autoMode]));
    button.addEventListener("mouseleave", hideTooltip);
    pipButton.before(button);
  }

  // Safari lets a page start PiP as it loses focus or its tab is hidden with webkitSetPresentationMode
  // (no click needed); the standard requestPictureInPicture is tried elsewhere, where browsers mostly
  // refuse it. Switching tabs hides the tab: PiP starts then. Switching apps only takes the window's
  // focus: PiP starts a moment later (100ms, as AutoPiP does), once it's clear the tab isn't being
  // hidden too; starting it at the same moment as a tab switch makes Safari drop it.
  const mainVideo = () => document.querySelector("#movie_player video") || document.querySelector("video");
  function autoEnter(trigger) {
    const video = mainVideo();
    if (autoMode !== trigger && autoMode !== "both") return;
    if (!video || video.paused || video.ended || pipActive(video)) return;
    try {
      if (video.webkitSupportsPresentationMode?.("picture-in-picture")) {
        video.webkitSetPresentationMode("picture-in-picture");
        autoEntered = true;
      } else if (video.requestPictureInPicture) {
        video.requestPictureInPicture().then(() => (autoEntered = true), () => {});
      }
    } catch (error) {
      console.error("PiPifier: auto PiP failed", error);
    }
  }
  function autoLeave() {
    if (!autoEntered || document.hidden || !document.hasFocus()) return;
    autoEntered = false;
    const video = mainVideo();
    if (!video || !pipActive(video)) return; // closed it while away
    if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
    else video.webkitSetPresentationMode("inline");
  }
  window.addEventListener("blur", (e) => {
    // Focus moving into a frame in the page (live chat, an embed) also blurs the window: the page still has it then.
    if (e.target !== window || document.hidden) return;
    setTimeout(() => document.hidden || document.hasFocus() || autoEnter("window"), 100);
  });
  window.addEventListener("focus", (e) => e.target === window && autoLeave());
  document.addEventListener("visibilitychange", () => (document.hidden ? autoEnter("tab") : autoLeave()));

  // YouTube only drives its tooltip for its own buttons, so build one from
  // its classes. aria-hidden toggles it, with YouTube's own fade.
  let tooltip = null;

  // YouTube's own buttons show no tooltip while a player menu (settings etc.) is open.
  // .ytp-unmute is also a "popup" (the "Tap to unmute" button) but isn't a menu.
  const menuOpen = (player) =>
    [...player.querySelectorAll(".ytp-popup:not(.ytp-unmute)")].some((p) => getComputedStyle(p).display !== "none");

  function showTooltip(button, text = "Picture-in-picture", key = "") {
    const player = button.closest(".html5-video-player");
    if (!player || menuOpen(player)) return;
    if (!tooltip) {
      const el = (tag, cls) => {
        const e = document.createElement(tag);
        e.className = cls;
        return e;
      };
      tooltip = el("div", "ytp-tooltip ytp-bottom");
      const bottom = el("div", "ytp-tooltip-bottom-text");
      bottom.append(el("span", "ytp-tooltip-text"), el("div", "ytp-tooltip-keyboard-shortcut"));
      const wrapper = el("div", "ytp-tooltip-text-wrapper");
      wrapper.append(bottom);
      tooltip.append(wrapper, el("div", "ytp-tooltip-bg"));
      tooltip.style.maxWidth = "300px";
    }
    tooltip.querySelector(".ytp-tooltip-text").textContent = text;
    const shortcut = tooltip.querySelector(".ytp-tooltip-keyboard-shortcut");
    shortcut.textContent = key;
    shortcut.style.display = key ? "" : "none";
    if (tooltip.parentElement !== player) player.append(tooltip);
    tooltip.setAttribute("aria-hidden", "true");
    const b = button.getBoundingClientRect();
    const p = player.getBoundingClientRect();
    const w = tooltip.offsetWidth;
    const left = Math.min(Math.max(b.left - p.left + b.width / 2 - w / 2, 12), p.width - w - 12);
    // ponytail: 22px gap measured from YouTube's own tooltips; re-measure if they move.
    tooltip.style.left = left + "px";
    tooltip.style.top = b.top - p.top - tooltip.offsetHeight - 22 + "px";
    tooltip.removeAttribute("aria-hidden");
  }

  function hideTooltip() {
    if (tooltip) tooltip.setAttribute("aria-hidden", "true");
  }

  async function togglePiP() {
    const video = document.querySelector("video");
    if (!video) return;

    try {
      if (document.pictureInPictureElement === video) {
        await document.exitPictureInPicture();
        return;
      }

      if (video.webkitPresentationMode === "picture-in-picture") {
        video.webkitSetPresentationMode("inline");
        return;
      }

      if (video.requestPictureInPicture) {
        await video.requestPictureInPicture();
      } else if (video.webkitSetPresentationMode) {
        video.webkitSetPresentationMode("picture-in-picture");
      }
    } catch (error) {
      console.error("PiPifier: Failed to toggle PiP mode", error);
    }
  }

  function shouldAddButton() {
    return (
      document.querySelector(".ytp-right-controls") !== null &&
      (document.querySelector(".PiPifierButton") === null || document.querySelector(".ytpip-auto") === null)
    );
  }

  function addYouTubeButton() {
    if (!shouldAddButton()) return;

    const controls = document.querySelector(".ytp-right-controls");
    if (!controls) return;
    const existing = document.querySelector(".PiPifierButton");
    if (existing) return addAutoSwitch(existing);

    const button = document.createElement("button");
    button.className = "ytp-button PiPifierButton";
    button.setAttribute("aria-label", "Picture-in-picture keyboard shortcut p");
    button.setAttribute("aria-keyshortcuts", "p");
    button.appendChild(createIcon());
    button.addEventListener("mouseenter", () => showTooltip(button, "Picture-in-picture", "P"));
    button.addEventListener("mouseleave", hideTooltip);
    button.style.cssText =
      "height: 100%; padding: 0; opacity: 1; display: flex; align-items: center; justify-content: center;";
    button.addEventListener("click", togglePiP);

    controls.insertBefore(button, controls.querySelector(".ytp-right-controls-right"));
    addAutoSwitch(button);
    updateButton();
  }

  function init() {
    addYouTubeButton();

    // Capture phase so we hear these from any video, bubbling or not.
    for (const type of ["enterpictureinpicture", "leavepictureinpicture", "webkitpresentationmodechanged"]) {
      document.addEventListener(type, updateButton, true);
    }

    // P toggles PiP, like C for subtitles. Shift+P stays YouTube's "previous video".
    document.addEventListener(
      "keydown",
      (e) => {
        if (e.key !== "p" && e.key !== "P") return;
        if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
        const t = e.target;
        if (t instanceof Element && t.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
        if (!document.querySelector(".PiPifierButton")) return;
        e.preventDefault();
        e.stopPropagation();
        togglePiP();
      },
      true
    );

    const observer = new MutationObserver(() => {
      if (shouldAddButton()) {
        addYouTubeButton();
      }
    });

    // documentElement, not body: at document-start body doesn't exist yet.
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  }

  init();
})();
