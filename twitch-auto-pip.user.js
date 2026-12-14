// ==UserScript==
// @name         Twitch Auto PiP
// @namespace    https://github.com/user/zex0s
// @version      1.0.3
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

  // Shown where Twitch's toggle puts its checkmark: a PiP window (both), the tab key, or two windows.
  const ICONS = {
    pip: `<path fill="currentColor" d="M2 4h20v7h-2V6H4v12h7v2H2zm11 9h10v8H13z"/>`,
    tab: `<path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="M2 12h16M12 6l6 6-6 6M22 4v16"/>`,
    window: `<g fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"><rect x="2" y="8" width="13" height="13" rx="1.5"/><path d="M8 8V3h14v13h-7"/></g>`,
  };
  const iconFor = (m) => ICONS[m === "tab" || m === "window" ? m : "pip"];

  // Twitch's toggle (the one in the player settings, like Always Show Events), drawn from Twitch's own
  // theme variables so it follows light and dark. Its classes are hashed and change, the variables don't.
  const CSS = `
    .twpip-auto { all: unset; position: relative; display: flex; align-items: center; justify-content: center;
      height: 3.2rem; padding: 0 0.6rem; cursor: pointer; border-radius: var(--border-radius-medium, 0.4rem); }
    .twpip-auto:hover { background: var(--color-background-button-text-hover, rgba(255,255,255,.15)); }
    .twpip-auto:focus-visible { outline: 2px solid var(--color-border-toggle-focus, #a970ff); }
    .twpip-track { position: relative; box-sizing: border-box; width: var(--toggle-width, 3.6rem); height: var(--toggle-height, 2rem);
      border: var(--toggle-border-width, 0.2rem) solid var(--color-border-toggle, #dedee3); border-radius: var(--toggle-handle-size, 1.2rem);
      background: var(--color-background-toggle, transparent); color: transparent; transition: background-color var(--timing-short, 100ms) ease; }
    .twpip-track::after { content: ""; position: absolute; top: 50%; left: calc(var(--toggle-border-width, 0.2rem) * -1);
      width: var(--toggle-handle-size-unchecked, 1.2rem); height: var(--toggle-handle-size-unchecked, 1.2rem); border-radius: 9000px;
      box-shadow: var(--toggle-handle-shadow); background: var(--color-background-toggle-handle, #fff);
      transform: translate3d(calc(var(--toggle-height, 2rem) / 2 - 50%), -50%, 0); transition: transform var(--timing-short, 100ms) ease; }
    .twpip-auto:hover .twpip-track { border-color: var(--color-border-toggle-hover, #fff); }
    .twpip-auto:hover .twpip-track::after { background: var(--color-background-toggle-handle-hover, #fff); }
    .twpip-track[aria-checked="true"] { color: var(--color-text-toggle-checked-icon, #a970ff);
      border-color: var(--color-border-toggle-checked, #a970ff); background: var(--color-background-toggle-checked, #000); }
    .twpip-track[aria-checked="true"]::after { width: var(--toggle-handle-size, 1.2rem); height: var(--toggle-handle-size, 1.2rem);
      background: var(--color-background-toggle-handle-checked, #a970ff);
      transform: translate3d(calc(var(--toggle-width, 3.6rem) - var(--toggle-height, 2rem) / 2 - 50%), -50%, 0); }
    .twpip-auto:hover .twpip-track[aria-checked="true"] { color: var(--color-text-toggle-checked-hover-icon, #bf94ff);
      border-color: var(--color-border-toggle-checked-hover, #bf94ff); }
    .twpip-auto:hover .twpip-track[aria-checked="true"]::after { background: var(--color-background-toggle-handle-checked-hover, #bf94ff); }
    .twpip-track svg { position: absolute; left: 0.1rem; top: 50%; width: 1.4rem; height: 1.4rem; margin-top: -0.7rem; }
    .twpip-track.twpip-spin svg { animation: twpip-spin 0.4s cubic-bezier(0.2, 1.4, 0.5, 1); }
    @keyframes twpip-spin { from { transform: rotate(-180deg) scale(0); } to { transform: none; } }
    .twpip-auto::before { content: attr(data-tip); position: absolute; bottom: calc(100% + 0.8rem); right: 0; white-space: nowrap;
      pointer-events: none; opacity: 0; transition: opacity var(--timing-short, 100ms);
      padding: 0.3rem 0.6rem; border-radius: var(--border-radius-medium, 0.4rem); font-size: var(--font-size-6, 1.3rem); font-weight: var(--font-weight-semibold, 600);
      background: var(--color-background-tooltip, #fff); color: var(--color-text-tooltip, #0e0e10); }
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
    const track = button.firstElementChild;
    track.setAttribute("aria-checked", String(mode !== "off"));
    track.firstElementChild.innerHTML = iconFor(mode);
    button.dataset.tip = TIPS[mode];
    // While it stays on, the new icon spins in.
    track.classList.remove("twpip-spin");
    if (spin) {
      void track.offsetWidth; // restart the animation
      track.classList.add("twpip-spin");
    }
  }

  function makeSwitch() {
    const button = document.createElement("button");
    button.className = "twpip-auto";
    button.setAttribute("aria-label", "Auto picture-in-picture");
    const track = document.createElement("div");
    track.className = "twpip-track";
    track.setAttribute("role", "switch");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    track.append(svg);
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
