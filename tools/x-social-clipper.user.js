// ==UserScript==
// @name         X Social Clipper
// @namespace    https://github.com/Cognitic-Labs/content-production-kit
// @version      0.1.0
// @description  Collect visible X/Twitter posts, expanded long posts, and thread pages into Markdown/JSON for content clipping.
// @match        https://x.com/*
// @match        https://twitter.com/*
// @grant        GM_setClipboard
// @grant        GM_addStyle
// ==/UserScript==

(function () {
  'use strict';

  const state = {
    clips: [],
    lastToastTimer: null,
  };

  function nowBeijing() {
    return new Date().toLocaleString('sv-SE', {
      timeZone: 'Asia/Shanghai',
      hour12: false,
    }).replace(' ', ' ');
  }

  function normalizeSpace(text) {
    return (text || '')
      .replace(/\u00a0/g, ' ')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function unique(values) {
    return [...new Set(values.filter(Boolean))];
  }

  function isStatusPage() {
    return /\/status\/(\d+)/.test(location.pathname);
  }

  function statusIdFromURL(url) {
    const m = String(url || '').match(/\/status\/(\d+)/);
    return m ? m[1] : '';
  }

  function canonicalTweetURL(id, handle) {
    if (!id) return '';
    const user = (handle || 'i').replace(/^@/, '') || 'i';
    return `https://x.com/${user}/status/${id}`;
  }

  function getTweetArticles() {
    return [...document.querySelectorAll('article[data-testid="tweet"]')];
  }

  function clickShowMoreInArticle(article) {
    let clicked = 0;
    const candidates = [...article.querySelectorAll('div[role="button"], button, a')];
    for (const el of candidates) {
      const text = normalizeSpace(el.textContent).toLowerCase();
      if (!text) continue;
      if (
        text === 'show more' ||
        text === '显示更多' ||
        text.includes('show more') ||
        text.includes('显示更多') ||
        text.includes('查看更多')
      ) {
        try {
          el.click();
          clicked++;
        } catch (_) {}
      }
    }
    return clicked;
  }

  async function expandVisibleLongPosts() {
    const articles = getTweetArticles();
    let clicked = 0;
    for (const article of articles) clicked += clickShowMoreInArticle(article);
    if (clicked > 0) await sleep(1200);
    showToast(clicked > 0 ? `Expanded ${clicked} long-post button(s)` : 'No visible Show more buttons');
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function extractAuthor(article) {
    const userNameBlock = article.querySelector('[data-testid="User-Name"]');
    const text = normalizeSpace(userNameBlock ? userNameBlock.innerText : '');
    const handleMatch = text.match(/@([A-Za-z0-9_]+)/);
    const handle = handleMatch ? `@${handleMatch[1]}` : '';

    let displayName = '';
    if (userNameBlock) {
      const spans = [...userNameBlock.querySelectorAll('span')]
        .map((s) => normalizeSpace(s.textContent))
        .filter(Boolean);
      displayName = spans.find((s) => !s.startsWith('@') && !/^\d+[smhd]$/.test(s) && s !== '·') || '';
    }

    return { displayName, handle };
  }

  function extractTime(article) {
    const time = article.querySelector('time');
    return {
      datetime: time ? time.getAttribute('datetime') || '' : '',
      label: time ? normalizeSpace(time.textContent) : '',
    };
  }

  function extractTweetURL(article, handle) {
    const time = article.querySelector('time');
    const link = time ? time.closest('a[href*="/status/"]') : article.querySelector('a[href*="/status/"]');
    if (link) {
      const href = link.getAttribute('href') || '';
      const absolute = new URL(href, location.origin).toString();
      return absolute.replace('twitter.com', 'x.com');
    }
    const id = statusIdFromURL(location.href);
    return canonicalTweetURL(id, handle);
  }

  function extractText(article) {
    const tweetTextEls = [...article.querySelectorAll('[data-testid="tweetText"]')];
    const parts = tweetTextEls.map((el) => normalizeSpace(el.innerText || el.textContent));
    return normalizeSpace(parts.join('\n\n'));
  }

  function extractMedia(article) {
    const images = unique([...article.querySelectorAll('img[src]')]
      .map((img) => img.getAttribute('src') || '')
      .filter((src) => src.includes('twimg.com/media') || src.includes('pbs.twimg.com/media')));

    const links = unique([...article.querySelectorAll('a[href]')]
      .map((a) => new URL(a.getAttribute('href'), location.origin).toString())
      .filter((href) => !href.includes('/photo/') && !href.includes('/analytics')));

    const hasVideo = !!article.querySelector('[data-testid="videoPlayer"], video');
    return { images, links, hasVideo };
  }

  function extractMetrics(article) {
    const metrics = {};
    const groups = [...article.querySelectorAll('[role="group"][aria-label]')];
    for (const group of groups) {
      const label = group.getAttribute('aria-label') || '';
      // Examples vary by locale. Keep raw label; parsing is intentionally best-effort.
      if (label) metrics.raw = label;
    }
    return metrics;
  }

  function classifyPost(article) {
    const text = extractText(article);
    const links = [...article.querySelectorAll('a[href]')].map((a) => a.getAttribute('href') || '');
    const hasStatusLink = links.some((h) => h.includes('/status/'));
    const isLong = text.length > 280 || /Show more|显示更多|查看更多/i.test(article.textContent || '');
    if (isStatusPage() && hasStatusLink) return isLong ? 'thread-or-long-post' : 'thread-post';
    return isLong ? 'long-post' : 'post';
  }

  function extractPost(article, index = 0) {
    const author = extractAuthor(article);
    const time = extractTime(article);
    const url = extractTweetURL(article, author.handle);
    const id = statusIdFromURL(url);
    const text = extractText(article);
    const media = extractMedia(article);
    const metrics = extractMetrics(article);
    if (!text && !media.images.length && !media.hasVideo) return null;

    return {
      id,
      type: classifyPost(article),
      order: index + 1,
      author: author.displayName,
      handle: author.handle,
      text,
      datetime: time.datetime,
      timeLabel: time.label,
      url,
      media,
      metrics,
      capturedAt: nowBeijing(),
      pageURL: location.href,
    };
  }

  async function collectVisible() {
    await expandVisibleLongPostsQuietly();
    const posts = [];
    const seen = new Set();
    getTweetArticles().forEach((article, index) => {
      try {
        const post = extractPost(article, index);
        if (!post) return;
        const key = post.id || `${post.handle}:${post.text.slice(0, 80)}`;
        if (seen.has(key)) return;
        seen.add(key);
        posts.push(post);
      } catch (e) {
        console.warn('X Social Clipper: failed to extract post', e);
      }
    });

    state.clips = mergeClips(state.clips, posts);
    updateUI();
    showToast(`Collected ${posts.length} visible post(s); total ${state.clips.length}`);
    return posts;
  }

  async function expandVisibleLongPostsQuietly() {
    const articles = getTweetArticles();
    let clicked = 0;
    for (const article of articles) clicked += clickShowMoreInArticle(article);
    if (clicked > 0) await sleep(1200);
  }

  function mergeClips(existing, incoming) {
    const map = new Map();
    for (const item of existing.concat(incoming)) {
      const key = item.id || `${item.handle}:${item.text.slice(0, 80)}`;
      if (!map.has(key)) map.set(key, item);
    }
    return [...map.values()];
  }

  function pageTitle() {
    const path = location.pathname.replace(/^\//, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/-+/g, '-');
    return path || 'x-page';
  }

  function toMarkdown(items) {
    const lines = [];
    lines.push(`# X Clips: ${pageTitle()}`);
    lines.push('');
    lines.push(`Captured: ${nowBeijing()}`);
    lines.push(`Page: ${location.href}`);
    lines.push(`Count: ${items.length}`);
    lines.push('');
    lines.push('---');
    lines.push('');

    items.forEach((item, i) => {
      lines.push(`## ${i + 1}. ${item.author || item.handle || 'Unknown'} ${item.handle || ''}`.trim());
      lines.push('');
      lines.push(`- Type: ${item.type}`);
      if (item.datetime || item.timeLabel) lines.push(`- Time: ${item.datetime || item.timeLabel}`);
      if (item.url) lines.push(`- URL: ${item.url}`);
      if (item.metrics && item.metrics.raw) lines.push(`- Metrics: ${item.metrics.raw}`);
      lines.push('');
      if (item.text) {
        lines.push(item.text);
        lines.push('');
      }
      if (item.media.images.length || item.media.hasVideo) {
        lines.push('Media:');
        item.media.images.forEach((src) => lines.push(`- image: ${src}`));
        if (item.media.hasVideo) lines.push('- video: visible on page');
        lines.push('');
      }
      lines.push('---');
      lines.push('');
    });

    return lines.join('\n');
  }

  function toJSON(items) {
    return JSON.stringify({
      source: 'x-social-clipper',
      capturedAt: nowBeijing(),
      pageURL: location.href,
      count: items.length,
      items,
    }, null, 2);
  }

  function copyText(text) {
    if (typeof GM_setClipboard === 'function') {
      GM_setClipboard(text, 'text');
      return;
    }
    navigator.clipboard.writeText(text);
  }

  async function copyMarkdown() {
    if (state.clips.length === 0) await collectVisible();
    copyText(toMarkdown(state.clips));
    showToast(`Copied Markdown (${state.clips.length} post(s))`);
  }

  async function copyJSON() {
    if (state.clips.length === 0) await collectVisible();
    copyText(toJSON(state.clips));
    showToast(`Copied JSON (${state.clips.length} post(s))`);
  }

  async function downloadJSON() {
    if (state.clips.length === 0) await collectVisible();
    const blob = new Blob([toJSON(state.clips)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `x-clips-${pageTitle()}-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast(`Downloaded JSON (${state.clips.length} post(s))`);
  }

  function clearClips() {
    state.clips = [];
    updateUI();
    showToast('Cleared clips');
  }

  function updateUI() {
    const status = document.getElementById('xsc-status');
    if (status) status.textContent = `Clips: ${state.clips.length} | Visible: ${getTweetArticles().length}`;
  }

  function showToast(message) {
    let toast = document.getElementById('xsc-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'xsc-toast';
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.style.display = 'block';
    clearTimeout(state.lastToastTimer);
    state.lastToastTimer = setTimeout(() => {
      toast.style.display = 'none';
    }, 2400);
  }

  function injectUI() {
    if (document.getElementById('xsc-panel')) return;

    GM_addStyle(`
      #xsc-panel {
        position: fixed;
        right: 18px;
        bottom: 18px;
        z-index: 2147483647;
        width: 245px;
        background: rgba(0, 0, 0, 0.88);
        color: #fff;
        border: 1px solid #333;
        border-radius: 14px;
        padding: 12px;
        font: 12px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        box-shadow: 0 10px 30px rgba(0,0,0,.35);
      }
      #xsc-panel .xsc-title { font-weight: 700; font-size: 13px; margin-bottom: 6px; }
      #xsc-panel .xsc-muted { color: #aaa; font-size: 11px; }
      #xsc-panel .xsc-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-top: 8px; }
      #xsc-panel button {
        border: 0;
        border-radius: 8px;
        padding: 6px 7px;
        cursor: pointer;
        color: #fff;
        background: #333;
        font: inherit;
      }
      #xsc-panel button.primary { background: #1d9bf0; }
      #xsc-panel button.warn { background: #7f1d1d; }
      #xsc-toast {
        position: fixed;
        right: 18px;
        bottom: 170px;
        z-index: 2147483647;
        display: none;
        max-width: 320px;
        background: #111;
        color: #fff;
        border: 1px solid #333;
        border-radius: 10px;
        padding: 9px 11px;
        font: 12px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        box-shadow: 0 8px 24px rgba(0,0,0,.35);
      }
    `);

    const panel = document.createElement('div');
    panel.id = 'xsc-panel';
    panel.innerHTML = `
      <div class="xsc-title">X Social Clipper</div>
      <div id="xsc-status">Clips: 0 | Visible: 0</div>
      <div class="xsc-muted">Collects visible posts. Open thread page + expand long posts for best results.</div>
      <div class="xsc-grid">
        <button id="xsc-collect" class="primary">Collect</button>
        <button id="xsc-expand">Expand</button>
        <button id="xsc-md">Copy MD</button>
        <button id="xsc-json">Copy JSON</button>
        <button id="xsc-download">Download</button>
        <button id="xsc-clear" class="warn">Clear</button>
      </div>
    `;
    document.body.appendChild(panel);

    document.getElementById('xsc-collect').addEventListener('click', collectVisible);
    document.getElementById('xsc-expand').addEventListener('click', expandVisibleLongPosts);
    document.getElementById('xsc-md').addEventListener('click', copyMarkdown);
    document.getElementById('xsc-json').addEventListener('click', copyJSON);
    document.getElementById('xsc-download').addEventListener('click', downloadJSON);
    document.getElementById('xsc-clear').addEventListener('click', clearClips);

    setInterval(updateUI, 2500);
    updateUI();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectUI);
  } else {
    injectUI();
  }
})();
