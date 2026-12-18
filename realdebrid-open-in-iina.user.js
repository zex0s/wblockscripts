// ==UserScript==
// @name         Real-Debrid Open in IINA
// @namespace    http://tampermonkey.net/
// @version      1.3
// @description  Adds a small IINA button next to every download link on real-debrid.com and to Debrid Media Manager (library rows and file lists), which opens the original file in IINA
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
  const CLS = 'rdiina-btn';
  const KEY = 'rdiina'; // marks elements that already have the button
  const COLOR = '#6c4cf5';
  const playerUrl = (url) => 'iina://weblink?url=' + encodeURIComponent(url);
  // after the Infuse button when that script is installed too
  const after = (el) => {
    while (el.nextElementSibling && el.nextElementSibling.classList.contains('rdinf-btn')) el = el.nextElementSibling;
    return el;
  };

  const onDmm = location.hostname === 'debridmediamanager.com';
  const RD = 'https://app.real-debrid.com/rest/1.0';
  const VIDEO = /\.(mkv|mp4|m4v|avi|mov|ts|m2ts|webm|wmv)$/i;

  const style = document.createElement('style');
  style.textContent = `
    .${CLS} {
      display: inline-flex; align-items: center; justify-content: center;
      width: 18px; height: 18px; margin-left: 6px; vertical-align: middle; flex: none;
      border-radius: 50%; background: ${COLOR}; color: #fff !important;
      font-size: 9px; line-height: 1; text-decoration: none !important;
      cursor: pointer; opacity: .85;
    }
    .${CLS}:hover { opacity: 1; }
  `;
  document.head.appendChild(style);

  // DMM keeps your RD token in localStorage, either plain or as {value, expiry}
  function dmmToken() {
    const raw = localStorage.getItem('rd:accessToken');
    try { const p = JSON.parse(raw); return typeof p === 'string' ? p : p && p.value; } catch (e) { return raw; }
  }

  async function rd(path, body) {
    const token = dmmToken();
    if (!token) throw new Error('Not logged in to Real-Debrid in DMM');
    // DMM's own relay, which DMM uses for every RD call, as RD refuses direct calls from its page
    const proxy = 'https://' + Math.floor(Math.random() * 1000) + '.cors.debridmediamanager.com/api/anticors?url=';
    const r = await fetch(proxy + encodeURIComponent(RD + path), {
      method: body ? 'POST' : 'GET',
      headers: Object.assign({ Authorization: 'Bearer ' + token }, body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      body: body ? new URLSearchParams(body) : undefined,
    });
    if (r.status === 204) return [];
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'Real-Debrid answered ' + r.status);
    return data;
  }

  // RD file link (real-debrid.com/d/...) -> direct download link, as DMM itself does
  async function unrestrict(link) {
    const data = await rd('/unrestrict/link', { link });
    if (!data.download) throw new Error('Real-Debrid gave no download link');
    return data.download;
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

  function makeButton(getUrl) {
    const btn = document.createElement('a');
    btn.className = CLS;
    btn.textContent = '▶';
    btn.title = 'Open in ' + NAME;
    btn.href = '#';
    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      btn.textContent = '…';
      try { location.href = playerUrl(await getUrl()); }
      catch (err) { alert('Open in ' + NAME + ': ' + err.message); }
      finally { btn.textContent = '▶'; }
    });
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
      if (form.dataset[KEY]) return;
      form.dataset[KEY] = '1';
      const input = form.querySelector('input[name="links"]');
      if (input) after(form).after(makeButton(() => unrestrict(input.value)));
    });
    // DMM library: rows of RD torrents, recognised by their RD cast button
    document.querySelectorAll('tr').forEach((tr) => {
      const cast = tr.querySelector('button[title="Cast (RD)"]');
      const nameCell = tr.querySelector('td[title]');
      if (!cast || !nameCell || tr.dataset[KEY]) return;
      tr.dataset[KEY] = '1';
      const filename = nameCell.title;
      const btn = makeButton(async () => unrestrict(await biggestVideoLink((await findTorrent(filename)).id)));
      after(cast).after(btn);
    });
  }

  addButtons();
  // ponytail: rescans the whole page on any change; fine for these lists
  new MutationObserver(addButtons).observe(document.body, { childList: true, subtree: true });
})();
