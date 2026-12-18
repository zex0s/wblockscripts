// ==UserScript==
// @name         Real-Debrid Open in IINA
// @namespace    http://tampermonkey.net/
// @version      1.1
// @description  Adds a small IINA button next to every download link on real-debrid.com, which opens the original file in IINA
// @match        https://real-debrid.com/*
// @run-at       document-end
// @grant        none
// @downloadURL  https://raw.githubusercontent.com/zex0s/wblockscripts/main/realdebrid-open-in-iina.user.js
// @updateURL    https://raw.githubusercontent.com/zex0s/wblockscripts/main/realdebrid-open-in-iina.user.js
// ==/UserScript==

(function () {
  'use strict';

  const LINK = 'a[href*=".download.real-debrid.com/d/"]';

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

  function addButtons() {
    document.querySelectorAll(LINK).forEach((a) => {
      if (a.dataset.rdiina) return;
      a.dataset.rdiina = '1';
      const btn = document.createElement('a');
      btn.className = 'rdiina-btn';
      btn.textContent = '▶';
      btn.title = 'Open in IINA';
      btn.href = 'iina://weblink?url=' + encodeURIComponent(a.href);
      // after the Infuse button when that script is installed too
      let after = a;
      while (after.nextElementSibling && after.nextElementSibling.classList.contains('rdinf-btn')) after = after.nextElementSibling;
      after.after(btn);
      a.parentElement.style.whiteSpace = 'nowrap'; // keep the buttons on the link's line
    });
  }

  addButtons();
  // ponytail: rescans the whole page on any change; fine for a downloads list
  new MutationObserver(addButtons).observe(document.body, { childList: true, subtree: true });
})();
