// Refreshes the list between the blog-posts markers in README.md from the blog's RSS feed.
// It lists the newest posts as `- [title](link) - yyyy-MM-dd` (UTC date), newest first.
// The file is written only when its text changed; a fetch failure or an empty feed exits non-zero, so the list is never emptied.

import { readFile, writeFile } from 'node:fs/promises';

const README_PATH = new URL('../../README.md', import.meta.url);
const FEED_URL = 'https://mnaoumov.dev/rss.xml';
const START_MARKER = '<!-- blog-posts:start -->';
const END_MARKER = '<!-- blog-posts:end -->';
const POST_COUNT = 5;

const text = await readFile(README_PATH, 'utf8');
const startIndex = text.indexOf(START_MARKER);
const endIndex = text.indexOf(END_MARKER);
if (startIndex < 0 || endIndex < startIndex) {
  throw new Error(`README.md has no ${START_MARKER} ... ${END_MARKER} block`);
}

const response = await fetch(FEED_URL);
if (!response.ok) {
  throw new Error(`GET ${FEED_URL} failed: ${response.status} ${response.statusText}`);
}
const posts = parseItems(await response.text())
  .sort((a, b) => b.date - a.date)
  .slice(0, POST_COUNT);
if (posts.length === 0) {
  throw new Error(`${FEED_URL} holds no item with a title, link and pubDate`);
}

const list = posts.map((post) => `- [${escapeLinkText(post.title)}](${post.link}) - ${post.date.toISOString().slice(0, 10)}`).join('\n');
const blockStart = startIndex + START_MARKER.length;
const updated = `${text.slice(0, blockStart)}\n\n${list}\n\n${text.slice(endIndex)}`;
if (updated === text) {
  console.log('Blog posts unchanged.');
} else {
  await writeFile(README_PATH, updated);
  console.log('Blog posts updated.');
}

function parseItems(xml) {
  const items = [];
  for (const [, body] of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/g)) {
    const title = readElement(body, 'title');
    const link = readElement(body, 'link');
    const pubDate = readElement(body, 'pubDate');
    const date = pubDate ? new Date(pubDate) : null;
    if (!title || !link || !date || Number.isNaN(date.getTime())) {
      console.warn(`Skipping an item without a usable title, link or pubDate: ${title ?? '(no title)'}`);
      continue;
    }
    if (!/^https?:\/\/\S+$/.test(link)) {
      throw new Error(`Item "${title}" has a link that is not an http(s) URL: ${link}`);
    }
    items.push({ title, link, date });
  }
  return items;
}

function readElement(body, name) {
  const match = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`).exec(body);
  if (!match) {
    return null;
  }
  const raw = match[1].trim();
  const cdata = /^<!\[CDATA\[([\s\S]*)\]\]>$/.exec(raw);
  const value = (cdata ? cdata[1] : decodeEntities(raw)).replace(/\s+/g, ' ').trim();
  return value || null;
}

function decodeEntities(value) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  return value.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (entity, code) => {
    if (code[0] === '#') {
      return String.fromCodePoint(code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10));
    }
    return named[code] ?? entity;
  });
}

function escapeLinkText(title) {
  return title.replace(/[\\[\]]/g, '\\$&');
}
