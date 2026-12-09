// ==UserScript==
// @name         YouTube: disable 0-9 seek keys
// @version      1.3.0
// @description  Stops the number keys (0-9, incl. numpad) from jumping the video to 0%-90%. Typing in search, comments etc. still works. Turn seeking back on in the player settings menu.
// @match        *://*.youtube.com/*
// @run-at       document-start
// @grant        none
// @downloadURL  https://raw.githubusercontent.com/zex0s/wblockscripts/main/youtube-disable-number-keys.user.js
// @updateURL    https://raw.githubusercontent.com/zex0s/wblockscripts/main/youtube-disable-number-keys.user.js
// ==/UserScript==

const STORE = 'ytnk-seek-enabled';
let seekEnabled = localStorage.getItem(STORE) === 'true';

// Capture on window at document-start = runs before YouTube's own key handlers
window.addEventListener('keydown', e => {
  if (seekEnabled || !/^(Digit|Numpad)\d$/.test(e.code) || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.composedPath()[0];
  if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
  e.stopImmediatePropagation();
  showBlockedNotice();
}, true);

// ==================== BLOCKED NOTICE ====================
// Top middle of the player, as the same pill YouTube shows when you hold the
// video for 2x (its .ytp-speedmaster-* classes). Shown at most once per
// NOTICE_GAP, so holding or mashing number keys can't stack or re-trigger it.

const NOTICE_MS = 2000;
const NOTICE_GAP = 5000;
let noticeAllowedAt = 0;

function showBlockedNotice() {
  const player = document.getElementById('movie_player');
  if (!player || Date.now() < noticeAllowedAt) return;
  noticeAllowedAt = Date.now() + NOTICE_GAP;

  let notice = player.querySelector('.ytnk-notice');
  if (!notice) {
    notice = document.createElement('div');
    notice.className = 'ytnk-notice';
    notice.setAttribute('role', 'status');
    notice.style.cssText =
      'position:absolute;top:0;left:0;right:0;text-align:center;z-index:70;pointer-events:none;opacity:0;transition:opacity .2s';
    const pill = document.createElement('div');
    pill.className = 'ytp-speedmaster-user-edu ytp-speedmaster-has-icon';
    // Faint edge, and a timer fill that sweeps left to right until the notice ends.
    pill.style.cssText = 'position:relative;overflow:hidden;isolation:isolate;box-shadow:inset 0 0 0 1px rgba(255,255,255,.14)';
    const fill = document.createElement('div');
    fill.className = 'ytnk-fill';
    fill.style.cssText = 'position:absolute;inset:0;z-index:-1;background:rgba(255,255,255,.08);transform-origin:left;transform:scaleX(0)';
    pill.append(fill);
    const label = document.createElement('div');
    label.className = 'ytp-speedmaster-label';
    label.textContent = 'Number key seeking is off';
    const icon = document.createElement('div');
    icon.className = 'ytp-speedmaster-icon';
    icon.append(keyboardIcon());
    pill.append(label, icon);
    notice.append(pill);
    player.append(notice);
  }
  notice.querySelector('.ytnk-fill').animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: NOTICE_MS, fill: 'forwards' });
  notice.style.opacity = '1';
  setTimeout(() => (notice.style.opacity = '0'), NOTICE_MS);
}

// ==================== SETTINGS MENU TOGGLE ====================
// A row like "Ambient mode" in the player's settings menu. YouTube's CSS draws
// the switch from aria-checked. Elements are built without innerHTML because
// YouTube's Trusted Types policy blocks it.

function keyboardIcon() {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('width', '24');
  svg.setAttribute('height', '24');
  svg.setAttribute('viewBox', '0 0 24 24');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM4 7v10h16V7H4Zm2 2h2v2H6Zm4 0h2v2h-2Zm4 0h2v2h-2Zm2 4h2v2h-2ZM8 13h6v2H8Z');
  path.setAttribute('fill', 'white');
  path.setAttribute('fill-rule', 'evenodd');
  svg.append(path);
  return svg;
}

// ---- Shared with the other zx YouTube scripts (SponsorBlock, watermark): their
// rows carry data-zx-order and sit at the top of the settings menu in that
// order, followed by one divider before YouTube's own rows. Every script runs
// this same arrange(), so they agree and never move rows past each other.
// YouTube's menu list is a CSS table (icon, label, value columns), so the
// divider is a row of three cells, each painting its part of a 1px line through
// its middle. (Positioning inside a table row puts the line at the top of the
// menu in Safari.) The outer cells stop 4px short: a 12px inset overall.
function zxDivider() {
  const d = document.createElement('div');
  d.className = 'zx-divider';
  d.setAttribute('role', 'separator');
  d.style.cssText = 'display: table-row; height: 17px;';
  const line = 'linear-gradient(rgba(255, 255, 255, .2), rgba(255, 255, 255, .2))';
  for (const bg of ['right center / calc(100% - 4px) 1px', 'center / 100% 1px', 'left center / calc(100% - 4px) 1px']) {
    const cell = document.createElement('div');
    cell.style.cssText = `display: table-cell; height: 17px; padding: 0; background: ${line} ${bg} no-repeat;`;
    d.append(cell);
  }
  return d;
}
function zxArrange(list) {
  const ours = [...list.querySelectorAll(':scope > [data-zx-order]')].sort((a, b) => a.dataset.zxOrder - b.dataset.zxOrder);
  if (!ours.length) return;
  const dividers = list.querySelectorAll(':scope > .zx-divider');
  dividers.forEach((d, i) => i > 0 && d.remove());
  const want = [...ours, dividers[0] || zxDivider()];
  if (!want.every((node, i) => list.children[i] === node)) list.prepend(...want);
}

function addToggle() {
  const menu = document.querySelector('#movie_player .ytp-settings-menu');
  const list = menu?.querySelector('.ytp-panel-menu');
  if (!list || menu.querySelector('.ytp-panel-header')) return;
  if (list.querySelector('.ytnk-item')) return zxArrange(list);

  const item = document.createElement('div');
  item.className = 'ytp-menuitem ytnk-item';
  item.dataset.zxOrder = '2';
  item.setAttribute('role', 'menuitemcheckbox');
  item.setAttribute('aria-checked', String(seekEnabled));
  item.setAttribute('aria-label', 'Number key seeking');
  item.tabIndex = 0;
  const icon = document.createElement('div');
  icon.className = 'ytp-menuitem-icon';
  icon.append(keyboardIcon());
  const label = document.createElement('div');
  label.className = 'ytp-menuitem-label';
  label.textContent = 'Number key seeking';
  const content = document.createElement('div');
  content.className = 'ytp-menuitem-content';
  const toggle = document.createElement('div');
  toggle.className = 'ytp-menuitem-toggle-checkbox';
  content.append(toggle);
  item.append(icon, label, content);

  list.append(item);
  zxArrange(list);

  // YouTube re-sizes the menu every time it opens, without counting our row.
  if (!menu._ytnkObserved) {
    menu._ytnkObserved = true;
    new MutationObserver(() => fitMenu(menu)).observe(menu, { attributes: true, attributeFilter: ['style'] });
  }
  fitMenu(menu);
}

// Grow the main menu by one row if YouTube's size leaves the list cut off
// (capped by the player height; past that, the menu scrolls like YouTube's own).
function fitMenu(menu) {
  const list = menu.querySelector('.ytp-panel-menu');
  if (!list?.querySelector('.ytnk-item') || menu.querySelector('.ytp-panel-header')) return;
  // The whole list, bottom padding included (to the last row left it 8px short).
  const over = list.getBoundingClientRect().bottom - menu.getBoundingClientRect().bottom;
  const room = (document.getElementById('movie_player')?.clientHeight || 0) - 70 - menu.offsetHeight;
  const grow = Math.min(over, room);
  if (grow < 1) return;
  for (const n of [menu, list.closest('.ytp-panel'), list]) {
    if (n.style.height) n.style.height = parseFloat(n.style.height) + grow + 'px';
  }
}

// Clicks (and Enter/Space) on the row are handled at the top of the page, in the
// capture phase, before any of YouTube's own menu handlers. Some YouTube menu
// versions rebuild or copy rows and swallow clicks on rows they don't know;
// this way the toggle works on whatever copy of the row is on screen.
function flip() {
  seekEnabled = !seekEnabled;
  localStorage.setItem(STORE, String(seekEnabled));
  document.querySelectorAll('.ytnk-item').forEach(r => r.setAttribute('aria-checked', String(seekEnabled)));
}
for (const type of ['click', 'keydown']) {
  document.addEventListener(type, e => {
    if (!(e.target instanceof Element) || !e.target.closest('.ytnk-item')) return;
    if (type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    flip();
  }, true);
}

// Also on opening the menu, in case it was built before this script ran.
document.addEventListener('click', e => {
  if (e.target instanceof Element && e.target.closest('.ytp-settings-button')) requestAnimationFrame(addToggle);
}, true);

let pending = false;
new MutationObserver(() => {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    addToggle();
  });
}).observe(document.documentElement, { childList: true, subtree: true });
