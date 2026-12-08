// ==UserScript==
// @name         YouTube: hide channel watermark
// @version      1.1.1
// @description  Hides the channel watermark (branding button) in the bottom right of the YouTube player. Show it again with the Channel watermark toggle in the player settings menu.
// @match        *://*.youtube.com/*
// @run-at       document-start
// @grant        none
// @downloadURL  https://raw.githubusercontent.com/zex0s/wblockscripts/main/youtube-hide-watermark.user.js
// @updateURL    https://raw.githubusercontent.com/zex0s/wblockscripts/main/youtube-hide-watermark.user.js
// ==/UserScript==

// Note for wBlock (Safari): keep apostrophes out of @name/@description (it pastes
// them into a single-quoted string unescaped, and one apostrophe stops the
// script), and do not ask for content-context injection (scripts injected that
// way did not run; the default page injection does, as with ytpip).

const STORE = 'ytwm-show';
let showWatermark = localStorage.getItem(STORE) === 'true';

// CSS does the hiding, so the watermark never flashes in. The attribute on
// <html> switches it; documentElement exists even at document-start.
const style = document.createElement('style');
style.textContent =
  'html[data-ytwm-hide] .iv-branding, html[data-ytwm-hide] .ytp-watermark { display: none !important; }';
document.documentElement.append(style);

function apply() {
  document.documentElement.toggleAttribute('data-ytwm-hide', !showWatermark);
}
apply();

// ==================== SETTINGS MENU TOGGLE ====================
// A row like "Ambient mode" in the player settings menu. YouTube's CSS draws
// the switch from aria-checked. Built without innerHTML: YouTube's Trusted
// Types policy blocks it.

function watermarkIcon() {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('width', '24');
  svg.setAttribute('height', '24');
  svg.setAttribute('viewBox', '0 0 24 24');
  const path = document.createElementNS(NS, 'path');
  // Player frame (same 22x18 outline as the subtitles icon) with a small solid
  // square badge in the bottom right: 5x5, corner radius 1, 2px in from the frame.
  path.setAttribute(
    'd',
    'M3 3h18a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm0 2v14h18V5H3Zm12 7h3a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1Z'
  );
  path.setAttribute('fill', 'white');
  path.setAttribute('fill-rule', 'evenodd');
  svg.append(path);
  return svg;
}

// ---- Shared with the other zx YouTube scripts (SponsorBlock, number keys):
// their rows carry data-zx-order and sit at the top of the settings menu in
// that order, followed by one divider before YouTube's own rows. Every script
// runs this same arrange(), so they agree and never move rows past each other.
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
  if (list.querySelector('.ytwm-item')) return zxArrange(list);

  const item = document.createElement('div');
  item.className = 'ytp-menuitem ytwm-item';
  item.dataset.zxOrder = '3';
  item.setAttribute('role', 'menuitemcheckbox');
  item.setAttribute('aria-checked', String(showWatermark));
  item.setAttribute('aria-label', 'Channel watermark');
  item.tabIndex = 0;
  const icon = document.createElement('div');
  icon.className = 'ytp-menuitem-icon';
  icon.append(watermarkIcon());
  const label = document.createElement('div');
  label.className = 'ytp-menuitem-label';
  label.textContent = 'Channel watermark';
  const content = document.createElement('div');
  content.className = 'ytp-menuitem-content';
  const toggle = document.createElement('div');
  toggle.className = 'ytp-menuitem-toggle-checkbox';
  content.append(toggle);
  item.append(icon, label, content);

  list.append(item);
  zxArrange(list);

  // YouTube re-sizes the menu every time it opens, without counting our row.
  if (!menu._ytwmObserved) {
    menu._ytwmObserved = true;
    new MutationObserver(() => fitMenu(menu)).observe(menu, { attributes: true, attributeFilter: ['style'] });
  }
  fitMenu(menu);
}

// Grow the main menu if YouTube's size leaves the list cut off (capped by the
// player height; past that, the menu scrolls like YouTube's own).
function fitMenu(menu) {
  const list = menu.querySelector('.ytp-panel-menu');
  if (!list?.querySelector('.ytwm-item') || menu.querySelector('.ytp-panel-header')) return;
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
  showWatermark = !showWatermark;
  localStorage.setItem(STORE, String(showWatermark));
  document.querySelectorAll('.ytwm-item').forEach(r => r.setAttribute('aria-checked', String(showWatermark)));
  apply();
}
for (const type of ['click', 'keydown']) {
  document.addEventListener(type, e => {
    if (!(e.target instanceof Element) || !e.target.closest('.ytwm-item')) return;
    if (type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    flip();
  }, true);
}

// Also on opening the menu, in case it was built before this script ran
// (wBlock starts scripts asynchronously).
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
