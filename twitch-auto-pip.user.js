// ==UserScript==
// @name         Twitch Auto PiP
// @namespace    https://github.com/user/zex0s
// @version      1.1.0
// @description  A switch next to the Twitch picture-in-picture button that pops the stream out when you switch tabs or apps
// @match        *://*.twitch.tv/*
// @grant        none
// @run-at       document-start
// @license      MIT
// @downloadURL  https://raw.githubusercontent.com/zex0s/wblockscripts/main/twitch-auto-pip.user.js
// @updateURL    https://raw.githubusercontent.com/zex0s/wblockscripts/main/twitch-auto-pip.user.js
// ==/UserScript==

/* jshint esversion: 11 */

// The Twitch counterpart of ytpip's auto picture-in-picture switch. Twitch has its own PiP button,
// so this only adds the switch. Each click goes Off, Tab, Window, Both, then back to Off.
(function () {
  "use strict";

  const STORE = "twpip-auto";
  const MODES = ["off", "tab", "window", "both"];
  const TIPS = {
    off: "Auto picture-in-picture is off",
    tab: "Auto picture-in-picture: switching tabs",
    window: "Auto picture-in-picture: switching apps",
    both: "Auto picture-in-picture: switching tabs or apps",
  };
  const stored = localStorage.getItem(STORE);
  let mode = MODES.includes(stored) ? stored : "off";
  let autoEntered = false; // we put it in PiP (so coming back takes it out; a PiP you opened yourself stays)

  // The knob shows the mode, on the same 20px grid as Purple Crow's PiP icon: its PiP window (off and
  // both), the tab key, or two windows.
  const ICONS = {
    pip: "M2 3a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V4a1 1 0 0 0-1-1H2zm0 1.5h16v11H2v-11zm8.5 5h5.5v4.5h-5.5v-4.5z",
    tab: "M1 9h12.6L9.3 4.7l1.4-1.4L17.4 10l-6.7 6.7-1.4-1.4 4.3-4.3H1V9zm16.5-6h2v14h-2V3z",
    window: "M5 1h13a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-2v-1.5h1.5v-9h-11V5H5V2a1 1 0 0 1 1-1zM1 7a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V7zm1.5.5v10h10v-10h-10z",
  };
  const iconFor = (m) => ICONS[m === "tab" || m === "window" ? m : "pip"];

  // A switch like Twitch's own toggle (a ring, see-through in the middle) with the mode's icon in its
  // knob, like YouTube's autoplay switch. White as Twitch's player icons (#fff), as tall as they draw
  // (16px) with about their line weight (1.5px ring), in a 30px button like Purple Crow's next to it.
  // Off: knob on the left. On: knob on the right.
  const CSS = `
    .twpip-auto { all: unset; position: relative; display: inline-flex; align-items: center; justify-content: center;
      width: 38px; height: 30px; border-radius: 4px; cursor: pointer; transition: background 0.15s; }
    .twpip-auto:hover { background: rgba(255, 255, 255, 0.2); }
    .twpip-auto:focus-visible { outline: 2px solid #bf94ff; outline-offset: 2px; }
    .twpip-track { position: relative; box-sizing: border-box; width: 30px; height: 16px; border: 1.5px solid #fff; border-radius: 8px; }
    .twpip-knob { position: absolute; top: 1px; left: 1px; display: flex; align-items: center; justify-content: center;
      width: 11px; height: 11px; border-radius: 50%; background: #fff; color: #0e0e10; transition: transform 0.15s; }
    .twpip-knob svg { display: block; width: 7px; height: 7px; fill: currentColor; }
    .twpip-auto[aria-checked="true"] .twpip-knob { transform: translateX(14px); }
    /* Changing mode while on: the old icon spins away, the new one spins in and springs back. */
    .twpip-out svg { animation: twpip-out 0.2s ease-in forwards; }
    .twpip-in svg { animation: twpip-in 0.3s cubic-bezier(0.2, 1.4, 0.5, 1); }
    @keyframes twpip-out { to { transform: rotate(180deg) scale(0); } }
    @keyframes twpip-in { from { transform: rotate(-180deg) scale(0); } }
    /* Tooltip like Twitch's own: white, 14px semibold, above the button. */
    .twpip-auto::before { content: attr(data-tip); position: absolute; bottom: calc(100% + 11px); right: 0; z-index: 5000;
      padding: 5px 8px; border-radius: 6px; background: #fff; color: #0e0e10; font-size: 14px; font-weight: 600; line-height: 1.2; white-space: nowrap;
      pointer-events: none; opacity: 0; transition: opacity 0.15s; }
    .twpip-auto:hover::before { opacity: 1; }
  `;

  function addStyle() {
    if (document.getElementById("twpip-style")) return;
    const style = document.createElement("style");
    style.id = "twpip-style";
    style.textContent = CSS;
    (document.head || document.documentElement).append(style);
  }

  // Twitch keeps a hidden second player on the page (it has its own controls): every switch shows the mode.
  function show(button, spin) {
    const knob = button.querySelector(".twpip-knob");
    const path = knob.querySelector("path");
    button.setAttribute("aria-checked", String(mode !== "off"));
    button.dataset.tip = TIPS[mode];
    clearTimeout(button.twpipTimer);
    knob.classList.remove("twpip-out", "twpip-in");
    if (!spin) return path.setAttribute("d", iconFor(mode));
    void knob.offsetWidth; // restart the animation
    knob.classList.add("twpip-out");
    button.twpipTimer = setTimeout(() => {
      path.setAttribute("d", iconFor(mode));
      knob.classList.replace("twpip-out", "twpip-in");
    }, 200);
  }

  function makeSwitch() {
    const NS = "http://www.w3.org/2000/svg";
    const button = document.createElement("button");
    button.className = "twpip-auto";
    button.setAttribute("role", "switch");
    button.setAttribute("aria-label", "Auto picture-in-picture");
    const track = document.createElement("span");
    track.className = "twpip-track";
    const knob = document.createElement("span");
    knob.className = "twpip-knob";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 20 20");
    const path = document.createElementNS(NS, "path");
    path.setAttribute("fill-rule", "evenodd");
    svg.append(path);
    knob.append(svg);
    track.append(knob);
    button.append(track);
    show(button, false);
    button.addEventListener("click", (e) => {
      e.stopPropagation(); // the player would read a click as play/pause
      const was = mode;
      mode = MODES[(MODES.indexOf(mode) + 1) % MODES.length];
      localStorage.setItem(STORE, mode);
      for (const b of document.querySelectorAll(".twpip-auto")) show(b, was !== "off" && mode !== "off");
    });
    return button;
  }

  // Right before the PiP button: Purple Crow's (.tp-pip-btn, which it puts first in the group) or Twitch's.
  // With neither, first in the group. Whichever script adds its button last, the switch moves back in front.
  function addSwitches() {
    for (const group of document.querySelectorAll(".player-controls__right-control-group")) {
      addStyle();
      const sw = group.querySelector(":scope > .twpip-auto") || makeSwitch();
      const pip = group.querySelector('.tp-pip-btn, button[aria-label*="picture" i], button[title*="picture" i]');
      // Twitch wraps each control button in a few divs: go in at the group's level.
      let item = pip || group.firstElementChild;
      while (item && item.parentElement !== group) item = item.parentElement;
      if (item === sw || sw.nextElementSibling === item) continue;
      group.insertBefore(sw, item);
    }
  }

  // Safari lets a page start PiP as it loses focus or its tab is hidden with webkitSetPresentationMode
  // (no click needed). Switching apps only takes the window's focus: PiP starts 100ms later, once it's
  // clear the tab isn't being hidden too; starting it at the same moment as a tab switch makes Safari drop it.
  const pipActive = (video) =>
    document.pictureInPictureElement != null || (video != null && video.webkitPresentationMode === "picture-in-picture");
  // The playing one: the hidden spare player has a video too.
  const mainVideo = () => [...document.querySelectorAll('[data-a-target="video-player"] video')].find((v) => !v.paused);

  function autoEnter(trigger) {
    if (mode !== trigger && mode !== "both") return;
    const video = mainVideo();
    if (!video || video.paused || video.ended || pipActive(video)) return;
    try {
      if (video.webkitSupportsPresentationMode?.("picture-in-picture")) {
        video.webkitSetPresentationMode("picture-in-picture");
        autoEntered = true;
      } else if (video.requestPictureInPicture) {
        video.requestPictureInPicture().then(() => (autoEntered = true), () => {});
      }
    } catch (error) {
      console.error("Twitch Auto PiP: failed", error);
    }
  }
  // Twitch add-ons that keep the stream from dropping quality in the background (TwitchAdSolutions,
  // "Disable automatic video downscale") make the page look always visible and focused: they override
  // document.hidden and document.hasFocus on the document, and stop visibilitychange at the document.
  // The browser's own getters on Document.prototype still tell the truth, and a capturing listener on
  // window hears visibilitychange before anything on the document can stop it.
  const hiddenGetter = Object.getOwnPropertyDescriptor(Document.prototype, "hidden").get;
  const realHasFocus = Document.prototype.hasFocus;
  const isHidden = () => hiddenGetter.call(document);
  const hasFocus = () => realHasFocus.call(document);

  function autoLeave() {
    if (!autoEntered || isHidden() || !hasFocus()) return;
    autoEntered = false;
    const video = [...document.querySelectorAll("video")].find(pipActive); // paused or not
    if (!video) return; // closed it while away
    if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
    else video.webkitSetPresentationMode("inline");
  }
  window.addEventListener("blur", (e) => {
    // Focus moving into a frame in the page (an extension, an embed) also blurs the window: the page still has it then.
    if (e.target !== window || isHidden()) return;
    setTimeout(() => isHidden() || hasFocus() || autoEnter("window"), 100);
  });
  window.addEventListener("focus", (e) => e.target === window && autoLeave());
  window.addEventListener("visibilitychange", () => (isHidden() ? autoEnter("tab") : autoLeave()), true);

  // Twitch rebuilds the controls as you move between channels: put the switch back each time.
  new MutationObserver(addSwitches).observe(document.documentElement, { childList: true, subtree: true });
})();
