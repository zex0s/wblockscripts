// ==UserScript==
// @name         Real-Debrid Open in IINA
// @namespace    http://tampermonkey.net/
// @version      1.2
// @description  Adds a small IINA button next to every download link on real-debrid.com and every file in Debrid Media Manager, which opens the original file in IINA
// @match        https://real-debrid.com/*
// @match        https://debridmediamanager.com/*
// @run-at       document-end
// @grant        none
// @downloadURL  https://raw.githubusercontent.com/zex0s/wblockscripts/main/realdebrid-open-in-iina.user.js
// @updateURL    https://raw.githubusercontent.com/zex0s/wblockscripts/main/realdebrid-open-in-iina.user.js
// ==/UserScript==

(function () {
  'use strict';

  const playerUrl = (url) => 'iina://weblink?url=' + encodeURIComponent(url);
  const onDmm = location.hostname === 'debridmediamanager.com';
  // real-debrid.com: the direct download links. DMM: the DL button of each file, whose form holds the file's RD link.
  const TARGET = onDmm ? 'form[action*="real-debrid.com/downloader"]' : 'a[href*=".download.real-debrid.com/d/"]';

  const style = document.createElement('style');
  style.textContent = `
    .rdiina-btn {
      display: inline-flex; align-items: center; justify-content: center;
      width: 18px; height: 18px; margin-left: 6px; vertical-align: middle;
      border-radius: 50%; background: #6c4cf5; color: #fff !important;
      font-size: 9px; line-height: 1; text-decoration: none !important;
      cursor: pointer; opacity: .85;
    }
    .rdiina-btn:hover { opacity: 1; }
  `;
  document.head.appendChild(style);

  // DMM keeps your RD token in localStorage, either plain or as {value, expiry}
  function dmmToken() {
    const raw = localStorage.getItem('rd:accessToken');
    try { const p = JSON.parse(raw); return typeof p === 'string' ? p : p && p.value; } catch (e) { return raw; }
  }

  // Turns an RD file link (real-debrid.com/d/...) into the direct download link, as DMM itself does
  async function unrestrict(link) {
    const token = dmmToken();
    if (!token) throw new Error('Not logged in to Real-Debrid in DMM');
    const r = await fetch('https://app.real-debrid.com/rest/1.0/unrestrict/link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Bearer ' + token },
      body: new URLSearchParams({ link }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.download) throw new Error(data.error || 'Real-Debrid answered ' + r.status);
    return data.download;
  }

  function addButtons() {
    document.querySelectorAll(TARGET).forEach((el) => {
      if (el.dataset.rdiina) return;
      el.dataset.rdiina = '1';
      const btn = document.createElement('a');
      btn.className = 'rdiina-btn';
      btn.textContent = '▶';
      btn.title = 'Open in IINA';
      if (onDmm) {
        const input = el.querySelector('input[name="links"]');
        if (!input) return;
        btn.href = '#';
        btn.addEventListener('click', async (e) => {
          e.preventDefault();
          e.stopPropagation();
          btn.textContent = '…';
          try { location.href = playerUrl(await unrestrict(input.value)); }
          catch (err) { alert('Open in IINA: ' + err.message); }
          finally { btn.textContent = '▶'; }
        });
      } else {
        btn.href = playerUrl(el.href);
      }
      // after the Infuse button when that script is installed too
      let after = el;
      while (after.nextElementSibling && after.nextElementSibling.classList.contains('rdinf-btn')) after = after.nextElementSibling;
      after.after(btn);
      if (!onDmm) el.parentElement.style.whiteSpace = 'nowrap'; // keep the buttons on the link's line
    });
  }

  addButtons();
  // ponytail: rescans the whole page on any change; fine for these lists
  new MutationObserver(addButtons).observe(document.body, { childList: true, subtree: true });
})();
