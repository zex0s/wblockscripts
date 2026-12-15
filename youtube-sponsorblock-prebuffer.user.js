// ==UserScript==
// @name         YouTube SponsorBlock Prebuffer (test)
// @namespace    https://github.com/zex0s
// @version      0.1.0
// @description  Test for YouTube SponsorBlock: when a video starts, quickly loads the spot after each auto skip section, so an auto skip lands on video that is already loaded instead of waiting for it.
// @match        https://www.youtube.com/*
// @grant        none
// @run-at       document-start
// @license      MIT
// @downloadURL  https://raw.githubusercontent.com/zex0s/wblockscripts/main/youtube-sponsorblock-prebuffer.user.js
// @updateURL    https://raw.githubusercontent.com/zex0s/wblockscripts/main/youtube-sponsorblock-prebuffer.user.js
// ==/UserScript==

// Segment data comes from SponsorBlock (https://sponsor.ajay.app), CC BY-NC-SA 4.0.
// Only the first 4 hex characters of the video ID's SHA-256 are sent, not the ID.
//
// YouTube's player keeps every stretch of video it has loaded, not only the one being played,
// and a jump into a loaded stretch plays at once. So once the player has been to the landing
// point of an auto skip, the skip itself needs no loading. When a video starts this visits each
// landing point while the picture is held on a still frame, muted and paused, then goes back.
// A small label in the player's corner says what it did and, at each auto skip, whether the
// landing point was still loaded and how long playback waited.

(function () {
  "use strict";

  const API = "https://sponsor.ajay.app/api/skipSegments/";
  const LOAD = 5; // seconds after a landing point that must be loaded
  const VISIT_TIMEOUT = 8000;

  const player = () => document.querySelector("#movie_player");
  const mainVideo = () => document.querySelector("#movie_player video.html5-main-video");
  const inAd = () => player()?.classList.contains("ad-showing") ?? false;
  const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  const until = (ok, ms) =>
    new Promise((resolve) => {
      const t0 = Date.now();
      (function poll() {
        if (ok()) return resolve(true);
        if (Date.now() - t0 > ms) return resolve(false);
        setTimeout(poll, 100);
      })();
    });
  const isBuffered = (v, from, to) => {
    for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= from + 0.1 && v.buffered.end(i) >= to) return true;
    return false;
  };
  function currentVideoId() {
    const u = new URL(location.href);
    return u.searchParams.get("v") || (u.pathname.match(/^\/(?:embed|live)\/([\w-]{11})/) || [])[1] || null;
  }

  // The categories YouTube SponsorBlock skips automatically: from its saved settings, or its
  // default (sponsors) when nothing current is saved.
  function autoCategories() {
    try {
      const s = JSON.parse(localStorage.getItem("ytsb-settings"));
      if (s?._v === 2) return Object.keys(s).filter((k) => k !== "_v" && (s[k]?.skip ?? k === "sponsor"));
    } catch {}
    return ["sponsor"];
  }

  // Where each auto skip lands: the end of a run of auto skip sections that overlap or touch
  // (YouTube SponsorBlock skips such a run in one go).
  async function landingPoints(id) {
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id));
    const prefix = [...new Uint8Array(hash).slice(0, 2)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const cats = autoCategories();
    const res = await fetch(API + prefix + "?categories=" + encodeURIComponent(JSON.stringify(cats)));
    if (!res.ok) return [];
    const data = await res.json();
    const segs = (data.find((v) => v.videoID === id)?.segments || [])
      .filter((s) => s.actionType === "skip")
      .map((s) => ({ start: s.segment[0], end: s.segment[1] }))
      .sort((a, b) => a.start - b.start);
    const runs = [];
    for (const s of segs) {
      const last = runs[runs.length - 1];
      if (last && s.start <= last.end + 0.5) last.end = Math.max(last.end, s.end);
      else runs.push({ ...s });
    }
    return runs;
  }

  // ---- label ----
  let label = null;
  let labelTimer = 0;
  function say(text, ms = 6000) {
    const p = player();
    if (!p) return;
    if (!label) {
      label = document.createElement("div");
      label.style.cssText =
        "position:absolute;left:12px;top:12px;z-index:100;pointer-events:none;padding:4px 8px;border-radius:6px;" +
        "background:rgba(0,0,0,.65);color:#fff;font:12px/1.4 Roboto,Arial,sans-serif;white-space:pre;transition:opacity .3s";
    }
    if (label.parentElement !== p) p.append(label);
    label.textContent = "Prebuffer test: " + text;
    label.style.opacity = "1";
    clearTimeout(labelTimer);
    labelTimer = setTimeout(() => (label.style.opacity = "0"), ms);
    console.log("[Prebuffer test]", text);
  }

  // ---- the visit ----
  const style = document.createElement("style");
  style.textContent = `.ytpb-busy .ytp-chrome-bottom, .ytpb-busy .ytp-caption-window-container, .ytpb-busy .ytp-spinner { visibility: hidden !important; }`;

  // A still of the current frame over the video while it jumps about (black if it can't be drawn).
  function holdFrame(v) {
    const p = player();
    const pr = p.getBoundingClientRect();
    const vr = v.getBoundingClientRect();
    const c = document.createElement("canvas");
    c.width = v.videoWidth || 16;
    c.height = v.videoHeight || 9;
    c.style.cssText = `position:absolute;z-index:30;pointer-events:none;background:#000;left:${vr.left - pr.left}px;top:${vr.top - pr.top}px;width:${vr.width}px;height:${vr.height}px`;
    try {
      c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
    } catch {}
    p.append(c);
    return c;
  }

  async function visit(v, points) {
    if (!style.isConnected) (document.head || document.documentElement).append(style);
    const back = v.currentTime;
    const wasPaused = v.paused;
    const wasMuted = v.muted;
    const p = player();
    const still = holdFrame(v);
    p.classList.add("ytpb-busy");
    v.muted = true;
    v.pause();
    const t0 = performance.now();
    let loaded = 0;
    try {
      for (const t of points) {
        v.currentTime = t + 0.05;
        if (await until(() => isBuffered(v, t, t + LOAD), VISIT_TIMEOUT)) loaded++;
      }
    } finally {
      v.currentTime = back;
      await until(() => isBuffered(v, back, back + 1) && v.readyState >= 3, VISIT_TIMEOUT);
      v.muted = wasMuted;
      if (!wasPaused) v.play().catch(() => {});
      still.remove();
      p.classList.remove("ytpb-busy");
    }
    return { loaded, ms: Math.round(performance.now() - t0) };
  }

  // ---- per video ----
  let runFor = null;
  async function run() {
    const id = currentVideoId();
    if (!id || id === runFor) return;
    runFor = id;
    let runs;
    try {
      runs = await landingPoints(id);
    } catch (e) {
      return console.warn("[Prebuffer test]", e);
    }
    if (runFor !== id) return;
    if (!runs.length) return say("no auto skip sections on this video");
    // After any ads, once the video itself is loaded and playing.
    const ready = await until(() => {
      const v = mainVideo();
      return currentVideoId() === id && v && !inAd() && v.duration > 0 && v.readyState >= 3;
    }, 120000);
    if (!ready || runFor !== id) return;
    const v = mainVideo();
    const points = runs.map((r) => r.end).filter((t) => t < v.duration - 1);
    const todo = points.filter((t) => !isBuffered(v, t, t + LOAD));
    if (!todo.length) return say(`${points.length} landing point(s) already loaded`);
    say(`loading ${todo.length} landing point(s)…`, 20000);
    const { loaded, ms } = await visit(v, todo);
    say(`loaded ${loaded} of ${todo.length} landing point(s) (${todo.map(fmt).join(", ")}) in ${ms}ms`);
  }

  // At each auto skip (a jump to a landing point): was it still loaded, and how long did playback wait?
  document.addEventListener(
    "seeking",
    async (e) => {
      const v = e.target;
      if (v !== mainVideo() || player()?.classList.contains("ytpb-busy")) return;
      const at = v.currentTime;
      // Only jumps that land at the end of a section a moment ago (auto skips, not your own seeks).
      if (!(await isLanding(at))) return;
      const ready = isBuffered(v, at, at + 1);
      const t0 = performance.now();
      await until(() => v.readyState >= 3 && !v.seeking, 15000);
      say(`skip to ${fmt(at)}: ${ready ? "was loaded" : "NOT loaded (dropped?)"}, played after ${Math.round(performance.now() - t0)}ms`);
    },
    true
  );
  let lastRuns = { id: null, runs: [] };
  async function isLanding(t) {
    const id = currentVideoId();
    if (lastRuns.id !== id) lastRuns = { id, runs: await landingPoints(id).catch(() => []) };
    return lastRuns.runs.some((r) => Math.abs(r.end - t) < 0.5);
  }

  setInterval(run, 1000);
})();
