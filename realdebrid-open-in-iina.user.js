// ==UserScript==
// @name         Real-Debrid Open in IINA
// @namespace    http://tampermonkey.net/
// @version      1.5
// @description  Adds IINA buttons to real-debrid.com download links and to Debrid Media Manager (library rows, file lists, movie and show pages), which open the original file in IINA
// @match        https://real-debrid.com/*
// @match        https://debridmediamanager.com/*
// @run-at       document-end
// @grant        none
// @downloadURL  https://raw.githubusercontent.com/zex0s/wblockscripts/main/realdebrid-open-in-iina.user.js
// @updateURL    https://raw.githubusercontent.com/zex0s/wblockscripts/main/realdebrid-open-in-iina.user.js
// ==/UserScript==

(function () {
  'use strict';

  const NAME = 'IINA';
  const CLS = 'rdiina-btn'; // on every button this script adds
  const KEY = 'rdiina'; // marks elements that already have the button
  const DMM_PLAYER = 'mac2/iina'; // DMM own name for this player
  const COLORS = { dot: '#6c4cf5', icon: '#a78bfa', border: '#8b5cf6', bg: 'rgba(76, 29, 149, .3)', text: '#ede9fe' };
  const playerUrl = (url) => 'iina://weblink?url=' + encodeURIComponent(url);
  // after the Infuse button when that script is installed too
  const after = (el) => {
    while (el.nextElementSibling && el.nextElementSibling.classList.contains('rdinf-btn')) el = el.nextElementSibling;
    return el;
  };

  const onDmm = location.hostname === 'debridmediamanager.com';
  const RD = 'https://app.real-debrid.com/rest/1.0';
  const VIDEO = /\.(mkv|mp4|m4v|avi|mov|ts|m2ts|webm|wmv)$/i;
  const PLAY_ICON = (cls) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="${cls}"><polygon points="6 3 20 12 6 21 6 3"></polygon></svg>`;

  if (!onDmm) {
    const style = document.createElement('style');
    style.textContent = `
      .${CLS} {
        display: inline-flex; align-items: center; justify-content: center;
        width: 18px; height: 18px; margin-left: 6px; vertical-align: middle;
        border-radius: 50%; background: ${COLORS.dot}; color: #fff !important;
        font-size: 9px; line-height: 1; text-decoration: none !important;
        cursor: pointer; opacity: .85;
      }
      .${CLS}:hover { opacity: 1; }
    `;
    document.head.appendChild(style);
  }

  // DMM keeps your RD token in localStorage, either plain or as {value, expiry}
  function dmmToken() {
    const raw = localStorage.getItem('rd:accessToken');
    let token;
    try { const p = JSON.parse(raw); token = typeof p === 'string' ? p : p && p.value; } catch (e) { token = raw; }
    if (!token) throw new Error('Not logged in to Real-Debrid in DMM');
    return token;
  }

  async function rd(path, body) {
    // DMM's own relay, which DMM uses for every RD call, as RD refuses direct calls from its page
    const proxy = 'https://' + Math.floor(Math.random() * 1000) + '.cors.debridmediamanager.com/api/anticors?url=';
    const r = await fetch(proxy + encodeURIComponent(RD + path), {
      method: body ? 'POST' : 'GET',
      headers: Object.assign({ Authorization: 'Bearer ' + dmmToken() }, body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      body: body ? new URLSearchParams(body) : undefined,
    });
    if (r.status === 204) return [];
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'Real-Debrid answered ' + r.status);
    return data;
  }

  // RD file link (real-debrid.com/d/...) -> player link for the direct download link, as DMM itself does
  async function unrestrict(link) {
    const data = await rd('/unrestrict/link', { link });
    if (!data.download) throw new Error('Real-Debrid gave no download link');
    return playerUrl(data.download);
  }

  // ponytail: library rows only show the torrent name, so the torrent is found by name in your RD list
  let torrents = null;
  async function findTorrent(filename) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!torrents || attempt) {
        torrents = [];
        for (let page = 1; page <= 20; page++) {
          const batch = await rd('/torrents?limit=2500&page=' + page);
          torrents.push(...batch);
          if (batch.length < 2500) break;
        }
      }
      const t = torrents.find((x) => x.filename === filename && x.status === 'downloaded');
      if (t) return t;
    }
    throw new Error('Not found as a finished torrent in your Real-Debrid list');
  }

  // The biggest video file of the torrent; RD links follow the selected files in id order
  async function biggestVideoLink(id) {
    const info = await rd('/torrents/info/' + id);
    const files = info.files.filter((f) => f.selected).sort((a, b) => a.id - b.id);
    const pick = (list) => list.reduce((best, f) => (!best || f.bytes > best.bytes ? f : best), null);
    const file = pick(files.filter((f) => VIDEO.test(f.path))) || pick(files);
    const link = file && info.links[files.indexOf(file)];
    if (!link) throw new Error('No playable file in this torrent');
    return link;
  }

  // ponytail: movie and show results keep their torrent only in React, so it is read from there (the card key is its hash)
  function resultFor(el) {
    const fk = Object.keys(el).find((k) => k.startsWith('__reactFiber$'));
    let hash = null;
    for (let f = fk && el[fk]; f; f = f.return) {
      if (!hash && typeof f.key === 'string' && /^[a-f0-9]{40}$/i.test(f.key)) hash = f.key;
      if (!hash) continue;
      const vals = [];
      if (f.memoizedProps && typeof f.memoizedProps === 'object') vals.push(...Object.values(f.memoizedProps));
      for (let s = f.memoizedState, i = 0; s && typeof s === 'object' && 'next' in s && i < 100; s = s.next, i++) vals.push(s.memoizedState);
      for (const v of vals) if (Array.isArray(v)) { const r = v.find((x) => x && x.hash === hash && Array.isArray(x.files)); if (r) return r; }
    }
    return null;
  }

  // Same request as DMM's own Watch button, with this player instead of the one picked in DMM settings
  // (the given file, or the biggest video of the torrent)
  async function watchIntent(result, file) {
    const big = file || result.files.filter((f) => VIDEO.test(f.filename)).sort((a, b) => b.filesize - a.filesize)[0];
    const r = await fetch('/api/watch/resolve/' + DMM_PLAYER, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ service: 'rd', token: dmmToken(), hash: result.hash, fileName: big && big.filename, fileId: big && String(big.fileId) }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.intent) throw new Error(data.error || 'DMM answered ' + r.status);
    return data.intent;
  }

  function onPress(btn, getPlayerLink, busy) {
    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const html = btn.innerHTML;
      busy();
      try { location.href = await getPlayerLink(); }
      catch (err) { alert('Open in ' + NAME + ': ' + err.message); }
      finally { btn.innerHTML = html; btn.style.opacity = ''; }
    });
  }

  // A text button dressed like the DMM button next to it, in this player's colours
  function textButton(template, getPlayerLink) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = template.className + ' ' + CLS;
    btn.title = 'Open in ' + NAME;
    Object.assign(btn.style, { borderColor: COLORS.border, backgroundColor: COLORS.bg, color: COLORS.text });
    btn.innerHTML = `<span class="inline-flex items-center">${PLAY_ICON('mr-1 h-3 w-3')}${NAME}</span>`;
    onPress(btn, getPlayerLink, () => { btn.querySelector('span').lastChild.textContent = NAME + '…'; });
    return btn;
  }

  // An icon button dressed like DMM's cast icon in the library row
  function iconButton(template, getPlayerLink) {
    const btn = document.createElement('button');
    btn.className = template.className.replace(/\btext-\S+/g, '') + ' ' + CLS;
    btn.title = 'Open in ' + NAME;
    btn.style.color = COLORS.icon;
    btn.innerHTML = PLAY_ICON('h-4 w-4');
    onPress(btn, getPlayerLink, () => { btn.style.opacity = '.5'; });
    return btn;
  }

  function addButtons() {
    if (!onDmm) {
      // real-debrid.com: the direct download links
      document.querySelectorAll('a[href*=".download.real-debrid.com/d/"]').forEach((a) => {
        if (a.dataset[KEY]) return;
        a.dataset[KEY] = '1';
        const btn = Object.assign(document.createElement('a'), { className: CLS, textContent: '▶', title: 'Open in ' + NAME, href: playerUrl(a.href) });
        after(a).after(btn);
        a.parentElement.style.whiteSpace = 'nowrap'; // keep the buttons on the link's line
      });
      return;
    }
    // DMM file list: the DL button of each file, whose form holds the file's RD link
    document.querySelectorAll('form[action*="real-debrid.com/downloader"]').forEach((form) => {
      const input = form.querySelector('input[name="links"]');
      const dl = form.querySelector('button');
      if (form.dataset[KEY] || !input || !dl || dl.textContent.trim() !== 'DL') return; // not Download All
      form.dataset[KEY] = '1';
      after(form).after(textButton(dl, () => unrestrict(input.value))); // butted up like DMM's own DL and Watch
    });
    // DMM library: rows of RD torrents, recognised by their RD cast button
    document.querySelectorAll('tr').forEach((tr) => {
      const cast = tr.querySelector('button[title="Cast (RD)"]');
      const nameCell = tr.querySelector('td[title]');
      if (!cast || !nameCell || tr.dataset[KEY]) return;
      tr.dataset[KEY] = '1';
      const filename = nameCell.title;
      after(cast).after(iconButton(cast, async () => unrestrict(await biggestVideoLink((await findTorrent(filename)).id))));
    });
    // DMM movie and show pages: each result Real-Debrid can play gets a text button after Watch
    document.querySelectorAll('button[title="Watch via Real-Debrid"]').forEach((watch) => {
      if (watch.dataset[KEY]) return;
      watch.dataset[KEY] = '1';
      const result = resultFor(watch);
      if (result) after(watch).after(textButton(watch, () => watchIntent(result)));
    });
    // Folder popup of such a result: its Real-Debrid rows have a file id but no link, and do not name the torrent
    document.querySelectorAll('button[data-watch-file-id]:not([data-watch-link])').forEach((watch) => {
      if (watch.dataset[KEY]) return;
      const result = opened; // the popup's own torrent, even if another is opened later
      const file = result && result.files.find((f) => f.filename === watch.dataset.watchFileName);
      if (!file) return;
      watch.dataset[KEY] = '1';
      after(watch).after(textButton(watch, () => watchIntent(result, file)));
    });
  }

  // The result last clicked on a movie or show page, which is the one its folder popup belongs to
  let opened = null;
  if (onDmm) document.addEventListener('click', (e) => { opened = resultFor(e.target) || opened; }, true);

  addButtons();
  // ponytail: rescans the whole page on any change; fine for these lists
  new MutationObserver(addButtons).observe(document.body, { childList: true, subtree: true });
})();
