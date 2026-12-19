// ==UserScript==
// @name         X Hide New Posts Pill
// @namespace    https://github.com/zex0s/wblockscripts
// @version      1.0
// @description  Hides the floating "posted" new posts pill on X. A switch at the top of the X settings list turns it back on.
// @match        https://x.com/*
// @match        https://twitter.com/*
// @run-at       document-start
// @grant        none
// @downloadURL  https://raw.githubusercontent.com/zex0s/wblockscripts/main/x-hide-new-posts-pill.user.js
// @updateURL    https://raw.githubusercontent.com/zex0s/wblockscripts/main/x-hide-new-posts-pill.user.js
// ==/UserScript==

(() => {
  'use strict';

  const KEY = 'xnp-show-pill'; // '1' = show the pill; hidden by default
  const shown = () => localStorage.getItem(KEY) === '1';

  // X serves two web clients: the first selector is the older one, the second the newer one.
  const HIDE = `
    button:has([data-testid="pillLabel"]),
    [role="button"]:has([data-testid="pillLabel"]),
    main button[aria-keyshortcuts="."] { display: none !important; }
  `;

  // ponytail: fixed X blue; read the accent from the page if you use another X colour
  const CSS = `
    #xnp-row {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      box-sizing: border-box; width: 100%; min-height: 48px; padding: 12px 16px;
      font-size: 15px; line-height: 20px; cursor: pointer; user-select: none; -webkit-user-select: none;
    }
    #xnp-row input {
      appearance: none; -webkit-appearance: none; flex: none; position: relative;
      width: 44px; height: 26px; margin: 0; border-radius: 13px; cursor: pointer;
      background: rgba(113, 118, 123, 0.5); transition: background-color 0.2s ease;
    }
    #xnp-row input::before {
      content: ""; position: absolute; top: 2px; left: 2px; width: 22px; height: 22px;
      border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
      transition: transform 0.2s ease;
    }
    #xnp-row input:checked { background: rgb(29, 155, 240); }
    #xnp-row input:checked::before { transform: translateX(18px); }
    #xnp-row input:focus-visible { outline: 2px solid rgb(29, 155, 240); outline-offset: 2px; }
    @media (prefers-reduced-motion: reduce) {
      #xnp-row input, #xnp-row input::before { transition: none; }
    }
  `;

  const style = document.createElement('style');
  const row = document.createElement('label');
  row.id = 'xnp-row';
  const label = document.createElement('span');
  label.textContent = 'New posts pill';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('role', 'switch');
  row.append(label, input);

  const apply = () => {
    style.textContent = CSS + (shown() ? '' : HIDE);
    input.checked = shown();
  };
  input.addEventListener('change', () => {
    localStorage.setItem(KEY, input.checked ? '1' : '0');
    apply();
  });
  addEventListener('storage', apply); // keep other open X tabs in step

  // The settings list, or the top of the account page when the window is too narrow for both.
  const findList = () => {
    if (!location.pathname.startsWith('/settings')) return null;
    const link = document.querySelector(':is([role="tablist"], ul) a[href="/settings/account"]');
    if (link) return { link, list: link.closest('[role="tablist"], ul') };
    const screen = document.querySelector('[data-testid="accountScreen"]');
    const first = screen && [...screen.children].find((el) => el !== row);
    return first ? { link: screen.querySelector('a') || first, list: first } : null;
  };

  const update = () => {
    if (!style.isConnected) (document.head || document.documentElement).append(style);
    const found = findList();
    if (!found) return row.remove();
    const { link, list } = found;
    if (row.nextSibling !== list) list.before(row);
    // Match X's own rows in whichever theme is active.
    const { color, fontFamily } = getComputedStyle(link.querySelector('span') || link);
    row.style.color = color;
    row.style.fontFamily = fontFamily;
  };

  apply();
  update();
  new MutationObserver(update).observe(document, { childList: true, subtree: true });
})();
