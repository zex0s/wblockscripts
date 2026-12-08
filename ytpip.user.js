// ==UserScript==
// @name         ytpip
// @namespace    https://github.com/user/zex0s
// @version      1.3.0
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

  // Outer frame copied from YouTube's subtitles button. Off: hollowed to a 2px
  // edge with a filled mini-player. On: solid with the mini-player cut out,
  // the same inversion the subtitles button does.
  const FRAME =
    "M21 3H3C2.46 3 1.96 3.21 1.58 3.58C1.21 3.96 1 4.46 1 5V19C1 19.53 1.21 20.03 1.58 20.41C1.96 20.78 2.46 21 3 21H21C21.53 21 22.03 20.78 22.41 20.41C22.78 20.03 23 19.53 23 19V5C23 4.46 22.78 3.96 22.41 3.58C22.03 3.21 21.53 3 21 3Z";
  const HOLE = "M3 5V19H21V5H3Z";
  const MINI =
    "M12 11H18C18.55 11 19 11.45 19 12V16C19 16.55 18.55 17 18 17H12C11.45 17 11 16.55 11 16V12C11 11.45 11.45 11 12 11Z";
  // A hole looks smaller than the same shape filled, so the cut-out is 0.5px
  // bigger per side to match the filled mini-player.
  const MINI_HOLE =
    "M11.75 10.5H18.25A1.25 1.25 0 0 1 19.5 11.75V16.25A1.25 1.25 0 0 1 18.25 17.5H11.75A1.25 1.25 0 0 1 10.5 16.25V11.75A1.25 1.25 0 0 1 11.75 10.5Z";
  const PATH_OFF = FRAME + HOLE + MINI;
  const PATH_ON = FRAME + MINI_HOLE;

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
    svg.appendChild(path);
    return svg;
  }

  function updateButton() {
    const button = document.querySelector(".PiPifierButton");
    if (!button) return;
    const video = document.querySelector("video");
    const on =
      document.pictureInPictureElement != null ||
      (video != null && video.webkitPresentationMode === "picture-in-picture");
    button.querySelector("path").setAttribute("d", on ? PATH_ON : PATH_OFF);
    button.setAttribute("aria-pressed", String(on));
  }

  // YouTube only drives its tooltip for its own buttons, so build one from
  // its classes. aria-hidden toggles it, with YouTube's own fade.
  let tooltip = null;

  function showTooltip(button) {
    const player = button.closest(".html5-video-player");
    if (!player) return;
    if (!tooltip) {
      const el = (tag, cls, text) => {
        const e = document.createElement(tag);
        e.className = cls;
        if (text) e.textContent = text;
        return e;
      };
      tooltip = el("div", "ytp-tooltip ytp-bottom");
      const bottom = el("div", "ytp-tooltip-bottom-text");
      bottom.append(el("span", "ytp-tooltip-text", "Picture-in-picture"), el("div", "ytp-tooltip-keyboard-shortcut", "P"));
      const wrapper = el("div", "ytp-tooltip-text-wrapper");
      wrapper.append(bottom);
      tooltip.append(wrapper, el("div", "ytp-tooltip-bg"));
      tooltip.style.maxWidth = "300px";
    }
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
      document.querySelector(".PiPifierButton") === null
    );
  }

  function addYouTubeButton() {
    if (!shouldAddButton()) return;

    const controls = document.querySelector(".ytp-right-controls");
    if (!controls) return;

    const button = document.createElement("button");
    button.className = "ytp-button PiPifierButton";
    button.setAttribute("aria-label", "Picture-in-picture keyboard shortcut p");
    button.setAttribute("aria-keyshortcuts", "p");
    button.appendChild(createIcon());
    button.addEventListener("mouseenter", () => showTooltip(button));
    button.addEventListener("mouseleave", hideTooltip);
    button.style.cssText =
      "height: 100%; padding: 0; opacity: 1; display: flex; align-items: center; justify-content: center;";
    button.addEventListener("click", togglePiP);

    controls.insertBefore(button, controls.querySelector(".ytp-right-controls-right"));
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
