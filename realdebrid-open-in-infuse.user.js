// ==UserScript==
// @name         Real-Debrid Open in Infuse
// @namespace    http://tampermonkey.net/
// @version      1.1
// @description  Adds a small Infuse button next to every download link on real-debrid.com, which opens the original file in Infuse
// @match        https://real-debrid.com/*
// @run-at       document-end
// @grant        none
// @downloadURL  https://raw.githubusercontent.com/zex0s/wblockscripts/main/realdebrid-open-in-infuse.user.js
// @updateURL    https://raw.githubusercontent.com/zex0s/wblockscripts/main/realdebrid-open-in-infuse.user.js
// ==/UserScript==

(function () {
  'use strict';

  const LINK = 'a[href*=".download.real-debrid.com/d/"]';

  const style = document.createElement('style');
  style.textContent = `
    .rdinf-btn {
      display: inline-flex; align-items: center; justify-content: center;
      width: 18px; height: 18px; margin-left: 6px; vertical-align: middle;
      border-radius: 50%; background: #f60; color: #fff !important;
      font-size: 9px; line-height: 1; text-decoration: none !important;
      cursor: pointer; opacity: .85;
    }
    .rdinf-btn:hover { opacity: 1; }
  `;
  document.head.appendChild(style);

  function addButtons() {
    document.querySelectorAll(LINK).forEach((a) => {
      if (a.dataset.rdinf) return;
      a.dataset.rdinf = '1';
      const btn = document.createElement('a');
      btn.className = 'rdinf-btn';
      btn.textContent = '▶';
      btn.title = 'Open in Infuse';
      btn.href = 'infuse://x-callback-url/play?url=' + encodeURIComponent(a.href);
      a.after(btn);
      a.parentElement.style.whiteSpace = 'nowrap'; // keep the buttons on the link's line
    });
  }

  addButtons();
  // ponytail: rescans the whole page on any change; fine for a downloads list
  new MutationObserver(addButtons).observe(document.body, { childList: true, subtree: true });
})();
