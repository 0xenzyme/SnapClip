# social-clipper

[中文文档](README.zh.md)

Browser userscripts for clipping social posts into reusable writing/research material.

## X Social Clipper

File: `tools/x-social-clipper.user.js`

Tampermonkey script for X/Twitter pages. It collects posts that are visible in the current page DOM and exports them as Markdown or JSON.

### What it collects

- normal posts visible on the current page;
- long posts after clicking/expanding visible “Show more” buttons;
- thread pages when opened on a `/status/...` URL;
- basic metadata: author, handle, time, URL, media image URLs, raw metric label when available.

### Usage

1. Install Tampermonkey.
2. Open the Tampermonkey dashboard → click **Create a new script** → paste the contents of `tools/x-social-clipper.user.js` → save.
3. Open `x.com` or `twitter.com`.
4. Scroll until the posts/thread you need are visible.
5. Click **Expand** to open visible long-post text when possible.
6. Click **Collect**.
7. Export with **Copy MD**, **Copy JSON**, or **Download**.

### Boundaries

- This script does not auto-scroll or bulk scrape.
- It does not call X private APIs.
- It only extracts content visible in the browser DOM.
- Long posts and threads work best after you manually open the post/thread page and expand visible content.
- Respect X terms, copyright, and privacy; use clipped content for personal research/writing notes unless you have permission to republish.
