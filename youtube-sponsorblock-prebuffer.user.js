// ==UserScript==
// @name         YouTube SponsorBlock Prebuffer (test)
// @namespace    https://github.com/zex0s
// @version      0.7.0
// @description  Test for YouTube SponsorBlock: when a video starts, quickly loads the spot after each auto skip section, so an auto skip lands on video that is already loaded instead of waiting for it. Shows a debug panel with a copyable report.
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
//
// A debug panel in the player's top-left corner shows each landing point, whether it is still
// loaded (checked every second, so a dropped one shows when it happens), what happened at each
// auto skip, every stall, and a log. "Copy report" copies all of it as text.

(function () {
  "use strict";

  const VERSION = "0.7.0";
  const API = "https://sponsor.ajay.app/api/skipSegments/";
  const LOAD = 5; // seconds after a landing point that must be loaded
  const VISIT_TIMEOUT = 8000;

  const player = () => document.querySelector("#movie_player");
  const mainVideo = () => document.querySelector("#movie_player video.html5-main-video");
  const inAd = () => player()?.classList.contains("ad-showing") ?? false;
  const fmt = (t) => {
    if (!isFinite(t)) return "?";
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = String(Math.floor(t % 60)).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
  };
  const until = (ok, ms) =>
    new Promise((resolve) => {
      const t0 = Date.now();
      (function poll() {
        if (ok()) return resolve(true);
        if (Date.now() - t0 > ms) return resolve(false);
        setTimeout(poll, 100);
      })();
    });
  // A stretch from about "from" to "to". About: Safari's loaded stretch after a jump starts where
  // the jump landed (or a moment after), not before it as Chrome's does.
  const isBuffered = (v, from, to) => {
    for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= from + 1 && v.buffered.end(i) >= to) return true;
    return false;
  };
  const rangeText = (b) => [...Array(b?.length || 0)].map((_, i) => `${fmt(b.start(i))}-${fmt(b.end(i))}`).join(", ") || "none";
  const ranges = (v) => rangeText(v?.buffered);

  // The video's own buffer is only where sound AND picture are both loaded. To see them apart,
  // keep each buffer YouTube's player makes (MediaSource, or Safari's ManagedMediaSource): their
  // type says audio or video. Only those made after this script starts (document-start: usually all).
  const sourceBuffers = [];
  for (const MS of [window.MediaSource, window.ManagedMediaSource]) {
    const add = MS?.prototype?.addSourceBuffer;
    if (!add) continue;
    MS.prototype.addSourceBuffer = function (type) {
      const sb = add.call(this, type);
      sourceBuffers.push({ sb, ms: this, kind: /^audio/.test(type) ? "audio" : "video", type });
      if (sourceBuffers.length > 20) sourceBuffers.shift();
      return sb;
    };
  }
  // The newest open source's buffers: "audio 0:00-0:06 | video 0:00-0:19".
  function trackRanges() {
    const open = sourceBuffers.filter((s) => s.ms.readyState === "open");
    const latest = open.length ? open[open.length - 1].ms : null;
    const mine = open.filter((s) => s.ms === latest);
    if (!mine.length) return sourceBuffers.length ? "no open source" : "not seen (hooked too late)";
    return mine
      .map((s) => {
        try {
          return `${s.kind} ${rangeText(s.sb.buffered)}`;
        } catch {
          return `${s.kind} (removed)`;
        }
      })
      .join(" | ");
  }
  function currentVideoId() {
    const u = new URL(location.href);
    return u.searchParams.get("v") || (u.pathname.match(/^\/(?:embed|live)\/([\w-]{11})/) || [])[1] || null;
  }
  const browser = () => {
    const ua = navigator.userAgent;
    const safari = ua.match(/Version\/([\d.]+).*Safari/);
    const chrome = ua.match(/(?:Chrome|CriOS)\/([\d.]+)/);
    return safari && !chrome ? `Safari ${safari[1]}` : chrome ? `Chrome ${chrome[1]}` : "other";
  };

  // The categories YouTube SponsorBlock skips automatically: from its saved settings, or its
  // default (sponsors) when nothing current is saved.
  function autoCategories() {
    try {
      const s = JSON.parse(localStorage.getItem("ytsb-settings"));
      if (s?._v === 2) return Object.keys(s).filter((k) => k !== "_v" && (s[k]?.skip ?? k === "sponsor"));
    } catch {}
    return ["sponsor"];
  }

  // Each auto skip: a run of auto skip sections that overlap or touch (YouTube SponsorBlock skips
  // such a run in one go), landing at its end.
  async function autoSkips(id, cats) {
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id));
    const prefix = [...new Uint8Array(hash).slice(0, 2)].map((b) => b.toString(16).padStart(2, "0")).join("");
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
    return runs.map((r) => ({ start: r.start, land: r.end, visit: "waiting", loadMs: null, loadedNow: null, dropped: 0, skips: [] }));
  }

  // ==================== STATE ====================

  // Everything the panel shows and the report copies, for the current video.
  let state = null;
  const fresh = (id) => ({ id, cats: autoCategories(), runs: null, visit: null, stalls: [], log: [], started: Date.now() });
  function log(msg) {
    if (!state) return;
    const v = mainVideo();
    const line = `${new Date().toLocaleTimeString()} @${fmt(v?.currentTime)}  ${msg}`;
    state.log.push(line);
    if (state.log.length > 60) state.log.shift();
    console.log("[Prebuffer test]", line);
    render();
  }

  // ==================== PANEL ====================

  let panel = null;
  let body = null;
  let collapsed = localStorage.getItem("ytpb-debug-collapsed") === "true";
  function buildPanel() {
    panel = document.createElement("div");
    panel.className = "ytpb-panel";
    panel.style.cssText =
      "position:fixed;left:12px;top:12px;z-index:2147483647;max-width:min(460px,60vw);max-height:60vh;overflow:auto;" +
      "padding:6px 8px;border-radius:8px;background:rgba(0,0,0,.78);color:#fff;font:11px/1.45 ui-monospace,Menlo,monospace;" +
      "white-space:pre-wrap;user-select:text;cursor:auto";
    // Keep clicks and keys in the panel from reaching the player (pause, seek and so on).
    for (const type of ["click", "mousedown", "mouseup", "dblclick", "keydown", "wheel"]) panel.addEventListener(type, (e) => e.stopPropagation());
    const head = document.createElement("div");
    head.style.cssText = "display:flex;gap:6px;align-items:center;font-weight:bold";
    const title = document.createElement("span");
    title.textContent = `Prebuffer test ${VERSION}`;
    title.style.flex = "1";
    const button = (text, onClick) => {
      const b = document.createElement("button");
      b.textContent = text;
      b.style.cssText = "font:11px Roboto,Arial,sans-serif;padding:1px 6px;border:1px solid #888;border-radius:4px;background:#222;color:#fff;cursor:pointer";
      b.addEventListener("click", onClick);
      return b;
    };
    const copy = button("Copy report", async () => {
      const text = report();
      panel.querySelector("textarea")?.remove();
      try {
        await navigator.clipboard.writeText(text);
        copy.textContent = "Copied";
      } catch {
        // No clipboard access: copy from a selected text box, or leave it there to copy by hand
        // (outside the part that refreshes every second; the next Copy report removes it).
        const area = document.createElement("textarea");
        area.value = text;
        area.readOnly = true;
        area.style.cssText = "display:block;width:100%;height:160px;margin:4px 0;font:10px monospace";
        head.after(area);
        area.select();
        let copied = false;
        try {
          copied = document.execCommand("copy");
        } catch {}
        if (copied) area.remove();
        copy.textContent = copied ? "Copied" : "Select all and copy";
      }
      setTimeout(() => (copy.textContent = "Copy report"), 2500);
    });
    const fold = button(collapsed ? "+" : "-", () => {
      collapsed = !collapsed;
      localStorage.setItem("ytpb-debug-collapsed", String(collapsed));
      fold.textContent = collapsed ? "+" : "-";
      render();
    });
    head.append(title, copy, fold);
    body = document.createElement("div");
    panel.append(head, body);
  }

  const visitText = (r) =>
    r.visit === "loaded" ? `loaded in ${r.loadMs}ms` : r.visit === "already" ? "was already loaded" : r.visit === "failed" ? `NOT loaded (gave up after ${VISIT_TIMEOUT}ms)` : r.visit;

  // The panel and the report share these lines.
  function lines(full) {
    if (!state) return ["waiting for a video"];
    const v = mainVideo();
    const out = [];
    out.push(`Video ${state.id} · ${fmt(v?.duration)} · ${browser()} · auto skip: ${state.cats.join(", ") || "none"}`);
    out.push(`Now ${fmt(v?.currentTime)} · ${v?.paused ? "paused" : "playing"} · ready ${v?.readyState} · ${inAd() ? "AD · " : ""}loaded: ${ranges(v)}`);
    out.push(`Tracks: ${trackRanges()}`);
    out.push(`Sound: ${soundText()}`);
    if (!state.runs) out.push("Auto skips: fetching…");
    else if (!state.runs.length) out.push("Auto skips: none on this video");
    else {
      out.push("Auto skips (section -> landing point):");
      for (const r of state.runs) {
        const now = r.loadedNow == null ? "" : r.loadedNow ? "  | loaded now: yes" : "  | loaded now: NO";
        const dropped = r.dropped ? ` (dropped ${r.dropped}x)` : "";
        out.push(`  ${fmt(r.start)}-${fmt(r.land)} -> ${fmt(r.land)}  | start: ${visitText(r)}${now}${dropped}`);
        for (const s of r.skips) out.push(`     skip at ${s.clock}: landing ${s.loaded ? "was loaded" : "was NOT loaded"}, played after ${s.waitMs}ms`);
      }
    }
    if (state.visit) out.push(`Visit: ${state.visit.ms}ms at ${fmt(state.visit.at)}, ${state.visit.loaded}/${state.visit.count} loaded`);
    out.push(`Stalls: ${state.stalls.length ? state.stalls.map((s) => `${fmt(s.at)} ${s.ms == null ? "…" : s.ms + "ms"}`).join(", ") : "none"}`);
    if (full) {
      out.push("", "Log:", ...state.log, "", `User agent: ${navigator.userAgent}`, `Page: ${location.href}`, `Report taken: ${new Date().toString()}`);
    } else if (state.log.length) {
      out.push("Log (latest):", ...state.log.slice(-6));
    }
    return out;
  }
  const report = () => [`Prebuffer test ${VERSION} report`, ...lines(true)].join("\n");

  // On the page itself (Safari didn't show it inside the player), over the player's top-left
  // corner; in fullscreen inside the fullscreen element, as nothing else shows then.
  function render() {
    try {
      if (!panel) buildPanel();
      const home = document.fullscreenElement || document.webkitFullscreenElement || document.body;
      if (!home) return;
      if (panel.parentElement !== home) home.append(panel);
      const r = player()?.getBoundingClientRect();
      const visible = r && r.width > 0;
      panel.style.display = visible || state ? "" : "none"; // not on pages without a video
      panel.style.left = (visible ? Math.max(r.left, 0) : 0) + 12 + "px";
      panel.style.top = (visible ? Math.max(r.top, 0) : 0) + 12 + "px";
      body.textContent = collapsed ? "" : lines(false).join("\n");
    } catch (e) {
      console.warn("[Prebuffer test] panel", e);
    }
  }

  // ==================== THE VISIT ====================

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
    } catch (e) {
      log(`still frame failed (${e.name}), black instead`);
    }
    p.append(c);
    return c;
  }

  // Everything goes through YouTube's own player (seekTo, mute, playVideo...), and any look at
  // the video takes the element there is now (vid()): in Safari YouTube swaps the <video> element
  // during a jump, so one held from before is a dead copy (muting it left the real one playing
  // aloud, and unmuting it left the real one silent). The video plays (muted, under the still
  // frame) while a landing point loads: a paused player may not load anything.
  const vid = () => mainVideo();
  const api = (name, ...args) => {
    const p = player();
    return typeof p?.[name] === "function" ? p[name](...args) : undefined;
  };
  function seek(t) {
    if (typeof player()?.seekTo === "function") player().seekTo(t, true);
    else vid().currentTime = t;
  }
  const near = (t) => Math.abs((vid()?.currentTime ?? -99) - t) < 1.5;
  const isMuted = () => api("isMuted") ?? vid().muted;
  // Silenced by the element's volume going to 0, not by muting: a test of whether Safari stops
  // the sound of a video that YouTube's swapped-in element started muted once you switch apps
  // (0.5.0: sound cut out a few seconds after alt-tabbing, only then). The volume is put back
  // on whichever element is there at the end. Already muted by you: left alone.
  let savedVolume = null;
  function quiet(on) {
    const v = vid();
    if (!v) return;
    if (on) {
      if (savedVolume == null) savedVolume = v.volume;
      if (v.volume !== 0) v.volume = 0;
    } else if (savedVolume != null) {
      v.volume = savedVolume;
      savedVolume = null;
    }
  }

  // A notice in the middle of the player while it works, as YouTube SponsorBlock's notices are
  // made: YouTube's own hold-for-2x pill (.ytp-speedmaster-user-edu), placed by us.
  // Its progress is a line tracing the pill's edge clockwise from the top centre, like the timer
  // on YouTube SponsorBlock's notices, but filling up: it eases along to each new amount.
  function notice(p) {
    const NS = "http://www.w3.org/2000/svg";
    const box = document.createElement("div");
    box.setAttribute("role", "status");
    box.style.cssText = "position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:40;pointer-events:none";
    const pill = document.createElement("div");
    pill.className = "ytp-speedmaster-user-edu";
    pill.style.cssText = "position:relative;display:flex;align-items:center;opacity:1";
    const label = document.createElement("div");
    label.className = "ytp-speedmaster-label";
    const svg = document.createElementNS(NS, "svg");
    svg.style.cssText = "position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none";
    const edge = document.createElementNS(NS, "path");
    edge.style.cssText = "fill:none;stroke:rgba(255,255,255,.6);stroke-width:1.5;stroke-linecap:round;transition:stroke-dashoffset .35s linear";
    svg.append(edge);
    pill.append(svg, label);
    box.append(pill);
    p.append(box);
    let progress = 0;
    let length = 0;
    // A rounded pill's outline, inset by half the line, starting at the top centre (as SponsorBlock's).
    function shape() {
      const w = pill.offsetWidth;
      const h = pill.offsetHeight;
      if (!w || !h) return;
      const s = 0.75;
      const r = h / 2 - s;
      const [L, T, R, B] = [s, s, w - s, h - s];
      edge.setAttribute(
        "d",
        `M${w / 2} ${T}H${R - r}A${r} ${r} 0 0 1 ${R} ${T + r}A${r} ${r} 0 0 1 ${R - r} ${B}` +
          `H${L + r}A${r} ${r} 0 0 1 ${L} ${B - r}A${r} ${r} 0 0 1 ${L + r} ${T}Z`
      );
      length = edge.getTotalLength();
      edge.style.transition = "none"; // a new size: no easing from the old one
      edge.style.strokeDasharray = `${length} ${length}`;
      edge.style.strokeDashoffset = String(length * (1 - progress));
      void edge.getBoundingClientRect();
      edge.style.transition = "stroke-dashoffset .35s linear";
    }
    return {
      set(text) {
        label.textContent = text;
        shape();
      },
      // 0 to 1; never goes back.
      progress(v) {
        progress = Math.max(progress, Math.min(1, v));
        if (length) edge.style.strokeDashoffset = String(length * (1 - progress));
      },
      remove: () => box.remove(),
    };
  }
  // How far past t the loaded stretch holding t reaches (0 when t isn't loaded).
  const loadedPast = (v, t) => {
    for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= t + 1 && v.buffered.end(i) > t) return v.buffered.end(i) - t;
    return 0;
  };

  async function visit(todo) {
    if (!style.isConnected) (document.head || document.documentElement).append(style);
    const back = api("getCurrentTime") ?? vid().currentTime;
    const wasPaused = vid().paused;
    const wasMuted = isMuted();
    const p = player();
    const still = holdFrame(vid());
    const note = notice(p);
    note.set("Preloading sponsor skips…");
    p.classList.add("ytpb-busy");
    if (!wasMuted) quiet(true);
    log(`visit start: from ${fmt(back)}, ${wasPaused ? "paused" : "playing"}, ${wasMuted ? "muted" : "sound on"}, seekTo ${typeof p.seekTo === "function" ? "available" : "MISSING"}, loaded: ${ranges(vid())}`);
    const t0 = performance.now();
    let loaded = 0;
    try {
      for (const [i, r] of todo.entries()) {
        r.visit = "loading…";
        if (todo.length > 1) note.set(`Preloading sponsor skips… (${i + 1} of ${todo.length})`);
        render();
        const t1 = performance.now();
        seek(r.land + 0.05);
        api("playVideo");
        // Kept at volume 0 throughout, on a swapped-in element too. The notice's line: each landing
        // point an equal share of 90%, filled as its 5 seconds load; the jump back is the last 10%.
        const ok = await until(() => {
          if (!wasMuted) quiet(true);
          const v = vid();
          if (v) note.progress((0.9 * (i + Math.min(1, loadedPast(v, r.land) / LOAD))) / todo.length);
          return v && isBuffered(v, r.land, r.land + LOAD);
        }, VISIT_TIMEOUT);
        r.loadMs = Math.round(performance.now() - t1);
        r.visit = ok ? "loaded" : "failed";
        if (ok) loaded++;
        const v = vid();
        log(`visit ${fmt(r.land)}: ${visitText(r)} (now at ${fmt(v?.currentTime)}, ${v?.paused ? "paused" : "playing"}, loaded: ${ranges(v)})`);
      }
    } finally {
      // Back where it was, checked: tried twice, the second time on the video itself.
      seek(back);
      let backOk = await until(() => near(back) && vid().readyState >= 3, VISIT_TIMEOUT);
      if (!backOk) {
        log(`back: still at ${fmt(vid()?.currentTime)} after seekTo(${fmt(back)}), trying currentTime`);
        vid().currentTime = back;
        backOk = await until(() => near(back) && vid().readyState >= 3, VISIT_TIMEOUT);
      }
      note.progress(1);
      await new Promise((r) => setTimeout(r, 350)); // the line finishes before the notice goes
      api(wasPaused ? "pauseVideo" : "playVideo");
      quiet(false);
      still.remove();
      note.remove();
      p.classList.remove("ytpb-busy");
      log(
        (backOk ? `back at ${fmt(vid()?.currentTime)}` : `could NOT get back to ${fmt(back)}: at ${fmt(vid()?.currentTime)}`) +
          `, ${isMuted() ? "muted" : "sound on"}, loaded: ${ranges(vid())} (tracks: ${trackRanges()})`
      );
    }
    // Whether the landing points (and the sound) survive being back: logged for 10 seconds.
    for (const s of [2, 5, 10]) setTimeout(() => log(`${s}s after the visit: loaded ${ranges(vid())} (tracks: ${trackRanges()}); sound: ${soundText()}`), s * 1000);
    state.visit = { ms: Math.round(performance.now() - t0), at: back, loaded, count: todo.length };
    log(`visit done: ${loaded}/${todo.length} loaded in ${state.visit.ms}ms`);
  }

  // ==================== PER VIDEO ====================

  async function run() {
    const id = currentVideoId();
    if (!id || id === state?.id) return;
    state = fresh(id);
    render();
    log(`new video ${id}, auto skip categories: ${state.cats.join(", ") || "none"}`);
    try {
      state.runs = await autoSkips(id, state.cats);
    } catch (e) {
      state.runs = [];
      return log(`fetching sections failed: ${e.message}`);
    }
    if (state?.id !== id) return;
    log(`${state.runs.length} auto skip(s): ${state.runs.map((r) => `${fmt(r.start)}-${fmt(r.land)}`).join(", ") || "none"}`);
    if (!state.runs.length) return;
    // After any ads, once the video itself is loaded and playing.
    const ready = await until(() => {
      const v = mainVideo();
      return currentVideoId() === id && v && !inAd() && v.duration > 0 && v.readyState >= 3;
    }, 120000);
    if (!ready || state?.id !== id) return log("video never became ready (2 min), no visit");
    // And settled: about 3 seconds played and 10 seconds ahead loaded. Jumping away straight at the
    // start (a second loaded) went with Safari's YouTube swapping in a new video element, whose sound
    // Safari then cut once you switched apps. Paused at the start: it waits for you to play.
    log("waiting for playback to settle (3s played, 10s ahead loaded)");
    const settled = await until(() => {
      const v = mainVideo();
      return currentVideoId() === id && v && !inAd() && !v.paused && v.currentTime >= 3 && loadedPast(v, v.currentTime) >= 10;
    }, 600000);
    if (!settled || state?.id !== id) return log("playback never settled, no visit");
    const v = mainVideo();
    for (const r of state.runs) if (r.land >= v.duration - 1) r.visit = "skipped (ends the video)";
    const todo = state.runs.filter((r) => r.visit === "waiting");
    for (const r of todo) if (isBuffered(v, r.land, r.land + LOAD)) r.visit = "already";
    const need = todo.filter((r) => r.visit === "waiting");
    if (!need.length) return log("all landing points already loaded, no visit needed");
    log(`visiting ${need.length} landing point(s)`);
    await visit(need);
  }

  // Every second: is each landing point still loaded? A loaded one turning unloaded was dropped.
  // ---- sound ----
  // Whether sound is actually being played, not just switched on: Safari counts the audio it
  // decodes (webkitAudioDecodedByteCount); while playing, that count stopping means silence.
  // Plus the mute and volume of the element and of YouTube's player.
  let audioBytes = null;
  let audioFlowing = null; // true / false / null (unknown: paused, or not Safari)
  let lastSoundKey = "";
  function soundText() {
    const v = mainVideo();
    if (!v) return "no video";
    const flow = audioFlowing == null ? "?" : audioFlowing ? "yes" : "NO";
    const tracks = v.audioTracks ? ` · audio tracks on ${[...v.audioTracks].filter((t) => t.enabled).length}/${v.audioTracks.length}` : "";
    const pip = document.pictureInPictureElement || v.webkitPresentationMode === "picture-in-picture" ? " · PiP" : "";
    // What macOS shows as now playing (YouTube sets it): background sound may depend on it.
    const ms = navigator.mediaSession;
    const nowPlaying = ms ? ` · now playing: ${ms.playbackState}${ms.metadata?.title ? "" : ", no title"}` : "";
    return (
      `element #${videoNumbers.get(v) ?? "?"} ${v.paused ? "paused" : "playing"} ${v.muted ? "muted" : "on"} ${Math.round(v.volume * 100)}%` +
      ` · YouTube ${api("isMuted") ? "muted" : "on"} ${api("getVolume") ?? "?"}%` +
      tracks +
      pip +
      nowPlaying +
      ` · audio decoding: ${flow === "?" && typeof v.webkitAudioDecodedByteCount !== "number" ? "n/a" : flow}`
    );
  }
  function checkSound(v) {
    const bytes = v.webkitAudioDecodedByteCount;
    if (typeof bytes !== "number" || v.paused || v.seeking || v.readyState < 3) {
      audioBytes = typeof bytes === "number" ? bytes : null;
      audioFlowing = null;
    } else {
      const flowing = audioBytes != null && bytes > audioBytes;
      if (audioBytes != null && audioFlowing !== null && flowing !== audioFlowing)
        log(flowing ? `audio decoding again` : `AUDIO STOPPED while playing (tracks: ${trackRanges()})`);
      audioFlowing = audioBytes == null ? null : flowing;
      audioBytes = bytes;
    }
    // Any change of mute or volume, by anyone.
    const key = `${v.muted}|${Math.round(v.volume * 100)}|${api("isMuted")}|${api("getVolume")}`;
    if (key !== lastSoundKey) {
      if (lastSoundKey) log(`sound changed: ${soundText()}`);
      lastSoundKey = key;
    }
  }

  // Each <video> element YouTube uses gets a number, so a swap (Safari, during jumps) shows in the log.
  const videoNumbers = new WeakMap();
  let videoCount = 0;
  let lastVideo = null;
  let awayTicks = 0;
  function tick() {
    run();
    const v = mainVideo();
    if (v && v !== lastVideo) {
      if (!videoNumbers.has(v)) videoNumbers.set(v, ++videoCount);
      if (lastVideo) log(`video element replaced: now #${videoNumbers.get(v)} (at ${fmt(v.currentTime)}, ${v.muted ? "muted" : "sound on"}, loaded: ${ranges(v)})`);
      lastVideo = v;
      audioBytes = null; // a new element counts from its own start
    }
    if (v && state) checkSound(v);
    // While you're away (another app or tab), the state every 2 seconds: when the sound goes, this shows it.
    if (v && state && (document.hidden || !document.hasFocus()) && ++awayTicks % 2 === 0) log(`away: ${soundText()}`);
    if (!state?.runs || !v) return render();
    if (player()?.classList.contains("ytpb-busy")) return render();
    for (const r of state.runs) {
      const now = isBuffered(v, r.land, r.land + 1);
      if (r.loadedNow === true && !now) {
        r.dropped++;
        log(`landing point ${fmt(r.land)} was DROPPED from the buffer (loaded now: ${ranges(v)})`);
      } else if (r.loadedNow === false && now && r.dropped) log(`landing point ${fmt(r.land)} is loaded again`);
      r.loadedNow = now;
    }
    render();
  }
  setInterval(tick, 1000);

  // ==================== SKIPS AND STALLS ====================

  // At each auto skip (a jump to a landing point): was it still loaded, and how long did playback wait?
  document.addEventListener(
    "seeking",
    async (e) => {
      const v = e.target;
      if (v !== mainVideo() || player()?.classList.contains("ytpb-busy") || !state?.runs) return;
      const at = v.currentTime;
      const r = state.runs.find((x) => Math.abs(x.land - at) < 0.5);
      if (!r) return log(`seek to ${fmt(at)} (${isBuffered(v, at, at + 1) ? "loaded" : "not loaded"})`);
      const loaded = isBuffered(v, at, at + 1);
      const t0 = performance.now();
      const clock = new Date().toLocaleTimeString();
      await until(() => v.readyState >= 3 && !v.seeking, 15000);
      const skip = { clock, loaded, waitMs: Math.round(performance.now() - t0) };
      r.skips.push(skip);
      log(`AUTO SKIP to ${fmt(at)}: landing ${loaded ? "was loaded" : "was NOT loaded"}, played after ${skip.waitMs}ms`);
    },
    true
  );

  // Every time playback waits for data, and for how long.
  document.addEventListener(
    "waiting",
    (e) => {
      const v = e.target;
      if (v !== mainVideo() || !state || player()?.classList.contains("ytpb-busy")) return;
      const stall = { at: v.currentTime, ms: null };
      state.stalls.push(stall);
      if (state.stalls.length > 30) state.stalls.shift();
      const t0 = performance.now();
      const done = () => {
        stall.ms = Math.round(performance.now() - t0);
        log(`stall at ${fmt(stall.at)} for ${stall.ms}ms`);
      };
      v.addEventListener("playing", done, { once: true });
    },
    true
  );

  // Everything around the sound cutting out: focus, tab visibility, picture-in-picture, and the
  // video's own play, pause, volume and source events (whichever element is current).
  const busy = () => (player()?.classList.contains("ytpb-busy") ? " (during preload)" : "");
  for (const type of ["play", "pause", "volumechange", "emptied", "abort", "ended", "enterpictureinpicture", "leavepictureinpicture", "webkitpresentationmodechanged"]) {
    document.addEventListener(
      type,
      (e) => {
        if (e.target !== mainVideo() || !state) return;
        log(`video ${type}${busy()}: ${soundText()}`);
      },
      true
    );
  }
  window.addEventListener("blur", (e) => e.target === window && state && log(`window lost focus${busy()}: ${soundText()}`));
  window.addEventListener("focus", (e) => e.target === window && state && log(`window got focus${busy()}: ${soundText()}`));
  document.addEventListener("visibilitychange", () => state && log(`tab ${document.hidden ? "hidden" : "visible"}${busy()}: ${soundText()}`));
})();
