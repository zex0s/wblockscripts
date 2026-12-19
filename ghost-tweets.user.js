// ==UserScript==
// @name         Ghost Tweets
// @namespace    ghost-tweets
// @version      0.3.0
// @description  Shows archived tweets that are no longer on X in their original place on a profile. Two switches at the top of the X settings list control automatic searching and showing.
// @match        https://x.com/*
// @downloadURL  https://raw.githubusercontent.com/zex0s/wblockscripts/main/ghost-tweets.user.js
// @updateURL    https://raw.githubusercontent.com/zex0s/wblockscripts/main/ghost-tweets.user.js
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addStyle
// @connect      web.archive.org
// @connect      publish.twitter.com
// @connect      publish.x.com
// @connect      pbs.twimg.com
// @run-at       document-idle
// @noframes
// ==/UserScript==

(() => {
  'use strict';

  // ---------- Parsing (no browser needed, see ghost-tweets.test.mjs) ----------

  const EPOCH = 1288834974657n;
  const idToDate = id => new Date(Number((BigInt(id) >> 22n) + EPOCH));
  const dateToId = ms => String((BigInt(ms) - EPOCH) << 22n);
  const stampToDate = ts => new Date(ts.replace(/(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)/, '$1-$2-$3T$4:$5:$6Z'));
  const decode = s => s.replace(/&(amp|lt|gt|quot|#39|#x27);/g, (_, e) =>
    ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#x27': "'" })[e]);

  function toTweet(o) {
    const user = o.core?.user_results?.result;
    let text = o.note_tweet?.note_tweet_results?.result?.text || o.details.full_text;
    for (const u of o.url_entities || []) {
      if (u.url && u.expanded_url) text = text.replaceAll(u.url, u.expanded_url);
    }
    const media = (o.media_entities2 || []).filter(m => m.media_url_https)
      .map(m => ({ type: m.type, url: m.media_url_https }));
    if (media.length) text = text.replace(/\s*https:\/\/t\.co\/\w+\s*$/, '');
    const c = o.counts || {};
    return {
      id: o.rest_id,
      name: user?.core?.name || '',
      user: user?.core?.screen_name || '',
      avatar: user?.avatar?.image_url || '',
      text: decode(text),
      media,
      replyCount: c.reply_count, reposts: c.retweet_count, likes: c.favorite_count,
      bookmarks: c.bookmark_count, views: o.views?.count,
    };
  }

  // Returns the tweet only if the page really is that tweet by that user: anyone
  // can archive a made-up x.com/USER/status/ID address.
  function parseSnapshot(html, id, username) {
    const t = readPage(html, id, username);
    return t && !t.text.startsWith('RT @') ? t : null; // an undone repost is not a deleted tweet
  }

  function readPage(html, id, username) {
    const found = new Map();
    const walk = o => {
      if (!o || typeof o !== 'object') return;
      if (o.rest_id && typeof o.details?.full_text === 'string' && !found.has(o.rest_id)) found.set(o.rest_id, toTweet(o));
      for (const k in o) walk(o[k]);
    };
    for (const [lit] of html.matchAll(/"(?:[^"\\]|\\.)*"/g)) {
      if (!lit.includes('full_text')) continue;
      try { walk(JSON.parse(JSON.parse(lit))); } catch { /* not a data blob */ }
    }
    const same = u => u.toLowerCase() === username.toLowerCase();
    const main = found.get(id);
    if (main) {
      if (!same(main.user)) return null;
      found.delete(id);
      main.replies = [...found.values()].filter(t => BigInt(t.id) > BigInt(id)).slice(0, 5)
        .map(({ name, user, text }) => ({ name, user, text }));
      return main;
    }
    // Older page layouts: text only.
    const meta = p => {
      const tag = html.match(new RegExp(`<meta[^>]*property="${p}"[^>]*>`))?.[0];
      return tag && decode(tag.match(/content="([^"]*)"/)?.[1] || '');
    };
    const url = meta('og:url')?.match(/(?:twitter|x)\.com\/(\w+)\/status\/(\d+)/);
    const text = meta('og:description');
    if (!url || !same(url[1]) || url[2] !== id || !text) return null;
    const name = (meta('og:title') || '').replace(/ \(@\w+\) on X$| on (X|Twitter).*$/, '');
    return { id, name: name || username, user: url[1], avatar: '', text: text.replace(/^“([\s\S]*)”$/, '$1'), media: [], replies: [] };
  }

  if (typeof GM_xmlhttpRequest === 'undefined') {
    globalThis.ghostTweets = { parseSnapshot, idToDate, dateToId, stampToDate };
    return;
  }

  // ---------- Network ----------

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const request = (url, responseType = 'text', timeout = 90000) => new Promise(resolve => {
    const fail = () => resolve({ status: 0 });
    GM_xmlhttpRequest({
      url, responseType, timeout, anonymous: true,
      onload: r => resolve({ status: r.status, body: r.response }),
      onerror: fail, ontimeout: fail, onabort: fail,
    });
  });
  async function archive(url, wanted) {
    for (let i = 0; ; i++) {
      const r = await request(url);
      if (r.status === 200 || r.status === 404 || i === 4 || !wanted()) return r;
      console.info(`[Ghost Tweets] archive answered ${r.status || 'nothing'}, retrying`);
      await sleep(5000 * (i + 1));
    }
  }

  const INDEX_TTL = 6 * 3600e3;

  // One 3-digit ID prefix covers about four weeks of tweets.
  async function loadIndex(user, prefix, wanted) {
    const key = `index:${user}:${prefix}`;
    const hit = GM_getValue(key);
    if (hit && Date.now() - hit.at < INDEX_TTL) return hit.rows;
    // ponytail: x.com links only after the May 2024 domain move, twitter.com only before it.
    const host = Number(prefix) >= 179 ? 'x.com' : 'twitter.com';
    const r = await archive(`https://web.archive.org/cdx/search/cdx?url=${host}/${user}/status/${prefix}&matchType=prefix` +
      '&output=json&collapse=urlkey&filter=statuscode:200&fl=timestamp,original&limit=10000', wanted);
    if (r.status !== 200) return null;
    const rows = {};
    try {
      for (const [ts, url] of JSON.parse(r.body || '[]').slice(1)) {
        const id = url.match(/\/status\/(\d{18,19})(?!\d)/)?.[1];
        if (id?.startsWith(prefix) && !rows[id]) rows[id] = { ts, url };
      }
    } catch { return null; }
    GM_setValue(key, { at: Date.now(), rows });
    return rows;
  }

  async function loadSnapshot(id, user, { ts, url }, wanted) {
    const r = await archive(`https://web.archive.org/web/${ts}id_/${url}`, wanted);
    if (r.status !== 200 && r.status !== 404) return 'busy';
    const t = r.status === 200 ? parseSnapshot(r.body, id, user) : null;
    return t && { ...t, ts, link: `https://web.archive.org/web/${ts}/${url}` };
  }

  // ---------- Per-profile state ----------

  const RESERVED = new Set(['home', 'explore', 'notifications', 'messages', 'settings', 'search', 'compose', 'i', 'jobs', 'tos', 'privacy', 'login', 'signup']);
  const profiles = new Map();
  const goneByUser = new Map();
  // Both on by default; '0' = wait for the button.
  const SETTINGS = { 'gt-auto-search': 'Search for deleted tweets automatically', 'gt-auto-show': 'Show deleted tweets automatically' };
  const isOn = key => localStorage.getItem(key) !== '0';

  function current() {
    // Profiles, plus searches such as "from:USER since:2026-10-04 until:2026-10-06" for jumping to a date.
    const query = location.pathname === '/search' ? new URLSearchParams(location.search).get('q') || '' : null;
    const user = (query === null ? location.pathname.match(/^\/(\w{1,15})\/?$/) : query.match(/(?:^|[\s(])from:@?(\w{1,15})/i))?.[1].toLowerCase();
    if (!user || (query === null && RESERVED.has(user))) return null;
    const key = query === null ? user : location.search;
    if (!profiles.has(key)) {
      if (!goneByUser.has(user)) goneByUser.set(user, GM_getValue(`gone:${user}`, {}));
      profiles.set(key, {
        user, search: query !== null, hunt: isOn('gt-auto-search'), show: isOn('gt-auto-show'), note: '', prefixes: new Set(), index: {}, checked: new Set(),
        seen: new Set(), gone: goneByUser.get(user),
      });
    }
    return profiles.get(key);
  }

  const desc = (a, b) => (BigInt(a) < BigInt(b) ? 1 : -1);

  function setNote(p, note) { p.note = note; update(); }

  async function checkOne(p, id) {
    const r = await request(`https://publish.twitter.com/oembed?omit_script=1&url=https://twitter.com/i/status/${id}`, 'text', 20000);
    if (r.status === 429) return 'limited';
    const tweet = r.status === 404 && !p.gone[id] ? await loadSnapshot(id, p.user, p.index[id], () => p.hunt && current() === p) : null;
    if (tweet === 'busy') return 'busy';
    p.checked.add(id);
    if (!tweet) return;
    p.gone[id] = tweet;
    GM_setValue(`gone:${p.user}`, p.gone);
    update();
  }

  // Only looks at the stretch of time the feed has loaded, and goes further back as you scroll.
  async function work(p) {
    if (p.running) return;
    p.running = true;
    const wanted = () => p.hunt && current() === p;
    let failed = false;
    try {
      while (wanted() && p.seen.size) {
        const order = [...p.seen].sort(desc);
        const floor = order.at(-1);
        // A search starts at its own newest tweet, a profile at today.
        const top = p.search ? order[0] : dateToId(Date.now());
        if (floor.length < 19) break; // ponytail: tweets before 2018 have shorter IDs and are skipped
        const oldest = Number(floor.slice(0, 3));
        let prefix = Number(top.slice(0, 3));
        while (prefix >= oldest && p.prefixes.has(prefix)) prefix--;
        if (prefix >= oldest) {
          setNote(p, 'Searching archive…');
          const rows = await loadIndex(p.user, String(prefix), wanted);
          if (!rows && !wanted()) break;
          if (!rows) { failed = true; setNote(p, 'Archive is busy. Click to retry'); break; }
          p.prefixes.add(prefix);
          Object.assign(p.index, rows);
        }
        const todo = Object.keys(p.index).filter(id =>
          BigInt(id) >= BigInt(floor) && BigInt(id) <= BigInt(top) && !p.checked.has(id) && !p.seen.has(id)).sort(desc);
        if (!todo.length) { if (prefix > oldest) continue; break; }
        const total = todo.length;
        let done = 0, problem = '';
        await Promise.all([1, 2, 3].map(async () => {
          while (todo.length && !problem && wanted()) {
            problem = await checkOne(p, todo.shift()) || problem;
            setNote(p, `Checking archived tweets… ${++done}/${total}`);
            await sleep(120);
          }
        }));
        if (problem && wanted()) {
          failed = true;
          setNote(p, problem === 'busy' ? 'Archive is busy. Click to retry' : 'X is limiting checks. Click to retry later');
          break;
        }
      }
    } finally {
      p.running = false;
      p.failed = failed;
      if (!wanted()) p.started = false; // left early: pick up again on return
      if (!failed) setNote(p, '');
    }
  }

  // ---------- Page ----------

  GM_addStyle(`
    .gt-btn{align-self:flex-start;margin:0 0 12px;padding:6px 14px;border:1px solid rgba(128,140,150,.5);border-radius:99px;
      background:none;color:inherit;font:600 13px/18px TwitterChirp,-apple-system,sans-serif;cursor:pointer}
    section>.gt-btn{margin:12px 16px}
    .gt-btn:hover{background:rgba(128,140,150,.15)}
    /* --dim is half of the already faded text, so icons and links end up at 33% */
    .gt{--dim:color-mix(in srgb,currentColor 50%,transparent);display:flex;gap:8px;padding:12px 16px;
      border-bottom:1px solid rgba(128,140,150,.25);background:rgba(128,140,150,.1);
      color:color-mix(in srgb,currentColor 66%,transparent);font:15px/20px TwitterChirp,-apple-system,sans-serif}
    .gt *{box-sizing:border-box}
    .gt-av{width:40px;height:40px;border-radius:50%;flex:none;background:rgba(128,140,150,.3)}
    .gt-av,.gt-media img{filter:grayscale(.1);opacity:.65;transition:filter .2s,opacity .2s}
    .gt-media:hover img{filter:none;opacity:1}
    .gt-main{flex:1;min-width:0}
    .gt-head{display:flex;gap:4px;align-items:center;white-space:nowrap}
    .gt-name{font-weight:700;overflow:hidden;text-overflow:ellipsis}
    .gt-dim{color:var(--dim)}
    .gt-tag{margin-left:auto;padding:0 8px;border:1px dashed currentColor;border-radius:99px;font-size:12px;color:var(--dim)}
    .gt-text{white-space:pre-wrap;overflow-wrap:anywhere}
    .gt a{color:inherit;text-decoration:underline;text-decoration-color:rgba(128,140,150,.6);text-underline-offset:2px}
    .gt a:hover{text-decoration-color:currentColor}
    .gt-media{display:grid;gap:2px;margin-top:12px;border:1px solid rgba(128,140,150,.3);border-radius:16px;overflow:hidden}
    .gt-media.many{grid-template-columns:1fr 1fr}
    .gt-media figure{margin:0;position:relative;min-height:80px;display:flex;align-items:center;justify-content:center}
    .gt-media img{display:block;width:100%;max-height:510px;object-fit:cover}
    .gt-media figcaption{font-size:13px;color:var(--dim)}
    .gt-media img+figcaption{position:absolute;left:8px;bottom:8px;padding:2px 8px;border-radius:4px;background:rgba(0,0,0,.75);color:#fff}
    .gt-row{display:flex;justify-content:space-between;gap:8px;margin-top:12px;font-size:13px;color:var(--dim)}
    .gt-row svg{width:18px;height:18px;fill:currentColor;vertical-align:-4px;margin-right:4px}
    .gt details{margin-top:8px;font-size:14px}
    .gt summary{cursor:pointer;color:var(--dim);font-size:13px}
    .gt-reply{margin-top:8px;padding-left:12px;border-left:2px solid rgba(128,140,150,.4)}
    #gt-settings{width:100%}
    #gt-settings label{display:flex;align-items:center;justify-content:space-between;gap:12px;box-sizing:border-box;width:100%;
      min-height:48px;padding:12px 16px;font-size:15px;line-height:20px;cursor:pointer;user-select:none;-webkit-user-select:none}
    #gt-settings input{appearance:none;-webkit-appearance:none;flex:none;position:relative;width:44px;height:26px;margin:0;
      border-radius:13px;cursor:pointer;background:rgba(113,118,123,.5);transition:background-color .2s ease}
    #gt-settings input::before{content:"";position:absolute;top:2px;left:2px;width:22px;height:22px;border-radius:50%;
      background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.3);transition:transform .2s ease}
    #gt-settings input:checked{background:rgb(29,155,240)}
    #gt-settings input:checked::before{transform:translateX(18px)}
    #gt-settings input:focus-visible{outline:2px solid rgb(29,155,240);outline-offset:2px}
    @media (prefers-reduced-motion:reduce){#gt-settings input,#gt-settings input::before,.gt img{transition:none}}
  `);

  const el = (tag, cls, ...kids) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    n.append(...kids);
    return n;
  };
  const link = (href, text) => Object.assign(el('a', '', text), { href, target: '_blank', rel: 'noopener noreferrer' });
  const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
  const count = n => (n == null || n === '' ? '–' : compact.format(Number(n)));
  const when = d => {
    const h = (Date.now() - d) / 3600e3;
    if (h < 1) return `${Math.max(1, Math.round(h * 60))}m`;
    if (h < 24) return `${Math.round(h)}h`;
    return d.toLocaleDateString('en', { month: 'short', day: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
  };
  const ICONS = { // the same shapes X uses
    Replies: 'M1.751 10c0-4.42 3.584-8 8.005-8h4.366c4.49 0 8.129 3.64 8.129 8.13 0 2.96-1.607 5.68-4.196 7.11l-8.054 4.46v-3.69h-.067c-4.49.1-8.183-3.51-8.183-8.01zm8.005-6c-3.317 0-6.005 2.69-6.005 6 0 3.37 2.77 6.08 6.138 6.01l.351-.01h1.761v2.3l5.087-2.81c1.951-1.08 3.163-3.13 3.163-5.36 0-3.39-2.744-6.13-6.129-6.13H9.756z',
    Reposts: 'M4.5 3.88l4.432 4.14-1.364 1.46L5.5 7.55V16c0 1.1.896 2 2 2H13v2H7.5c-2.209 0-4-1.79-4-4V7.55L1.432 9.48.068 8.02 4.5 3.88zM16.5 6H11V4h5.5c2.209 0 4 1.79 4 4v8.45l2.068-1.93 1.364 1.46-4.432 4.14-4.432-4.14 1.364-1.46 2.068 1.93V8c0-1.1-.896-2-2-2z',
    Likes: 'M16.697 5.5c-1.222-.06-2.679.51-3.89 2.16l-.805 1.09-.806-1.09C9.984 6.01 8.526 5.44 7.304 5.5c-1.243.07-2.349.78-2.91 1.91-.552 1.12-.633 2.78.479 4.82 1.074 1.97 3.257 4.27 7.129 6.61 3.87-2.34 6.052-4.64 7.126-6.61 1.111-2.04 1.03-3.7.477-4.82-.561-1.13-1.666-1.84-2.908-1.91zm4.187 7.69c-1.351 2.48-4.001 5.12-8.379 7.67l-.503.3-.504-.3c-4.379-2.55-7.029-5.19-8.382-7.67-1.36-2.5-1.41-4.86-.514-6.67.887-1.79 2.647-2.91 4.601-3.01 1.651-.09 3.368.56 4.798 2.01 1.429-1.45 3.146-2.1 4.796-2.01 1.954.1 3.714 1.22 4.601 3.01.896 1.81.846 4.17-.514 6.67z',
    Views: 'M8.75 21V3h2v18h-2zM18 21V8.5h2V21h-2zM4 21l.004-10h2L6 21H4zm9.248 0v-7h2v7h-2z',
    Bookmarks: 'M4 4.5C4 3.12 5.119 2 6.5 2h11C18.881 2 20 3.12 20 4.5v18.44l-8-5.71-8 5.71V4.5zM6.5 4c-.276 0-.5.22-.5.5v14.56l6-4.29 6 4.29V4.5c0-.28-.224-.5-.5-.5h-11z',
  };
  function stat(label, n) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', ICONS[label]);
    svg.append(path);
    const s = el('span', '', svg, count(n));
    s.title = n == null ? `${label}: not archived` : `${label}: ${Number(n).toLocaleString('en')}`;
    return s;
  }

  // X blocks images from archive.org on its pages, so they are fetched and shown as local blobs.
  const blobs = new Map();
  function image(url, ts) {
    if (!blobs.has(url)) {
      blobs.set(url, (async () => {
        for (const src of [url, `https://web.archive.org/web/${ts}im_/${url}`]) {
          const r = await request(src, 'blob', 45000);
          if (r.status === 200 && r.body?.type.startsWith('image/')) return URL.createObjectURL(r.body);
        }
        return null;
      })());
    }
    return blobs.get(url);
  }

  function mediaBox(m, ts) {
    const video = m.type !== 'photo';
    const cap = el('figcaption', '', 'Loading image…');
    const fig = el('figure', '', cap);
    image(m.url, ts).then(src => {
      if (!src) { cap.textContent = video ? 'Video not available' : 'Image not archived'; return; }
      fig.prepend(Object.assign(el('img'), { src, alt: 'Archived media' }));
      if (video) cap.textContent = 'Video preview only'; else cap.remove();
    });
    return fig;
  }

  function textNode(text) {
    const box = el('div', 'gt-text');
    for (const part of text.split(/(https?:\/\/[^\s]+)/)) box.append(/^https?:\/\//.test(part) ? link(part, part) : part);
    return box;
  }

  function ghost(t) {
    const made = idToDate(t.id);
    const time = el('span', 'gt-dim', `@${t.user} · ${when(made)}`);
    time.title = made.toLocaleString();
    const tag = el('span', 'gt-tag', 'Deleted');
    tag.title = 'X no longer shows this tweet. It may be deleted, or hidden for another reason';
    const main = el('div', 'gt-main', el('div', 'gt-head', el('span', 'gt-name', t.name), time, tag), textNode(t.text));
    if (t.media.length) main.append(el('div', t.media.length > 1 ? 'gt-media many' : 'gt-media', ...t.media.map(m => mediaBox(m, t.ts))));
    main.append(el('div', 'gt-row', stat('Replies', t.replyCount), stat('Reposts', t.reposts), stat('Likes', t.likes), stat('Views', t.views), stat('Bookmarks', t.bookmarks)));
    main.append(el('div', 'gt-row', `Archived ${stampToDate(t.ts).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })}`, link(t.link, 'View archived copy')));
    if (t.replies.length) {
      main.append(el('details', '', el('summary', '', `Archived replies (${t.replies.length})`),
        ...t.replies.map(r => el('div', 'gt-reply', el('b', '', r.name), el('span', 'gt-dim', ` @${r.user}`), textNode(r.text)))));
    }
    const avatar = el('img', 'gt-av');
    avatar.alt = '';
    if (t.avatar) avatar.src = t.avatar;
    return el('div', 'gt', avatar, main);
  }

  function ownTweet(cell, user) {
    const a = cell.querySelector('article a[href*="/status/"] time')?.closest('a');
    const m = a?.getAttribute('href').match(/^\/(\w+)\/status\/(\d+)/);
    if (!m || m[1].toLowerCase() !== user) return null; // a repost
    if (/^Pinned/.test(cell.querySelector('[data-testid="socialContext"]')?.textContent || '')) return null;
    return m[2];
  }

  function placeButton(p) {
    const host = document.querySelector(p.search ? '[data-testid="primaryColumn"] section > h1' : '[data-testid="UserName"]');
    if (!host) return;
    let b = document.querySelector('.gt-btn');
    if (!b) {
      b = el('button', 'gt-btn');
      b.type = 'button';
      b.setAttribute('aria-live', 'polite');
      b.onclick = () => {
        const q = current();
        if (!q) return;
        // Hide only when everything is already running; otherwise start whatever is not.
        const hide = q.show && q.hunt && !q.failed;
        q.show = q.hunt = !hide;
        q.failed = false;
        q.note = '';
        q.started = false;
        update();
      };
    }
    if (b.previousElementSibling !== host) host.after(b);
    // Count only the stretch of feed that is loaded, not ghosts remembered from further back.
    const order = [...p.seen].sort(desc);
    const n = order.length ? Object.keys(p.gone).filter(id => !p.seen.has(id) && BigInt(id) > BigInt(order.at(-1)) &&
      (!p.search || BigInt(id) < BigInt(order[0]))).length : 0;
    const label = !p.show ? `Show deleted tweets${n ? ` (${n})` : ''}` : !p.hunt ? 'Search for deleted tweets' :
      p.note || `Hide deleted tweets (${n || 'none so far'})`;
    const full = p.show && p.note && n && !p.failed ? `${label} · ${n} found` : label;
    if (b.textContent !== full) b.textContent = full;
    b.setAttribute('aria-pressed', String(p.show));
  }

  // ---------- Switches at the top of the X settings list (same place and look as X Hide New Posts Pill) ----------

  const rows = Object.assign(el('div'), { id: 'gt-settings' });
  for (const [key, text] of Object.entries(SETTINGS)) {
    const input = Object.assign(el('input'), { type: 'checkbox', name: key, checked: isOn(key) });
    input.setAttribute('role', 'switch');
    input.addEventListener('change', () => {
      localStorage.setItem(key, input.checked ? '1' : '0');
      settingChanged();
    });
    rows.append(el('label', '', el('span', '', text), input));
  }
  const settingChanged = () => {
    for (const input of rows.querySelectorAll('input')) input.checked = isOn(input.name);
    profiles.clear();
    update();
  };
  addEventListener('storage', e => { if (e.key in SETTINGS) settingChanged(); });

  function placeSetting() {
    const spot = () => {
      if (!location.pathname.startsWith('/settings')) return null;
      const a = document.querySelector(':is([role="tablist"], ul) a[href="/settings/account"]');
      // X Hide New Posts Pill insists on touching the list, so this row goes above it...
      if (a) {
        const list = a.closest('[role="tablist"], ul');
        return { a, next: list.previousElementSibling?.id === 'xnp-row' ? list.previousElementSibling : list };
      }
      // ...and on being first on a narrow account page, so this row goes below it.
      const screen = document.querySelector('[data-testid="accountScreen"]');
      const next = screen && [...screen.children].find(n => n !== rows && n.id !== 'xnp-row');
      return next ? { a: screen.querySelector('a') || next, next } : null;
    };
    const found = spot();
    if (!found) return rows.remove();
    if (rows.nextSibling !== found.next) found.next.before(rows);
    const { color, fontFamily } = getComputedStyle(found.a.querySelector('span') || found.a);
    rows.style.color = color;
    rows.style.fontFamily = fontFamily;
  }

  function update() {
    placeSetting();
    const p = current();
    if (!p) { document.querySelectorAll('.gt-btn,.gt-box').forEach(n => n.remove()); return; }
    placeButton(p);
    const cells = [...document.querySelectorAll('[data-testid="cellInnerDiv"]')].map(cell => ({ cell, id: ownTweet(cell, p.user) }));
    const before = p.seen.size;
    for (const { id } of cells) if (id) p.seen.add(id);
    const order = [...p.seen].sort(desc);
    const ghosts = p.show ? Object.keys(p.gone).filter(id => !p.seen.has(id)).sort(desc) : [];
    for (const { cell, id } of cells) {
      const i = id ? order.indexOf(id) : -1;
      const older = order[i + 1];
      const above = i === 0 && !p.search ? ghosts.filter(g => BigInt(g) > BigInt(id)) : [];
      const below = i >= 0 && older ? ghosts.filter(g => BigInt(g) < BigInt(id) && BigInt(g) > BigInt(older)) : [];
      for (const [where, ids] of [['above', above], ['below', below]]) {
        const key = ids.join();
        const box = cell.querySelector(`:scope > .gt-${where}`);
        if ((box?.dataset.key || '') === key) continue;
        box?.remove();
        if (!key) continue;
        const fresh = el('div', `gt-box gt-${where}`, ...ids.map(g => ghost(p.gone[g])));
        fresh.dataset.key = key;
        fresh.style.color = getComputedStyle(cell.querySelector('[data-testid="tweetText"],[data-testid="User-Name"]') || cell).color;
        if (where === 'above') cell.prepend(fresh); else cell.append(fresh);
      }
    }
    if (p.hunt && !p.running && !p.failed && (p.seen.size !== before || !p.started)) {
      p.started = p.seen.size > 0;
      work(p);
    }
  }

  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    setTimeout(() => { queued = false; update(); }, 150);
  }).observe(document.body, { childList: true, subtree: true });
  update();
})();
