// Refreshes the Stars column of the README table between the plugin-stars markers.
// Each row's first GitHub repository link names the repository to read.
// The file is written only when its text changed; any API failure exits non-zero, so a count is never zeroed.

import { readFile, writeFile } from 'node:fs/promises';

const README_PATH = new URL('../../README.md', import.meta.url);
const START_MARKER = '<!-- plugin-stars:start -->';
const END_MARKER = '<!-- plugin-stars:end -->';
const STARS_HEADER = 'Stars';
const REPO_LINK_PATTERN = /https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\)/;

const text = await readFile(README_PATH, 'utf8');
const startIndex = text.indexOf(START_MARKER);
const endIndex = text.indexOf(END_MARKER);
if (startIndex < 0 || endIndex < startIndex) {
  throw new Error(`README.md has no ${START_MARKER} ... ${END_MARKER} block`);
}

const blockStart = startIndex + START_MARKER.length;
const lines = text.slice(blockStart, endIndex).split('\n').filter((line) => line.trim().startsWith('|'));
if (lines.length < 3) {
  throw new Error('The plugin-stars block holds no table rows');
}

const rows = lines.map(splitRow);
const starsColumn = rows[0].indexOf(STARS_HEADER);
if (starsColumn < 0) {
  throw new Error(`The table has no ${STARS_HEADER} column`);
}

const alignments = rows[1].map((cell) => (cell.endsWith(':') ? 'right' : 'left'));
const bodyRows = rows.slice(2);
for (const row of bodyRows) {
  const match = REPO_LINK_PATTERN.exec(row.join('|'));
  if (!match) {
    throw new Error(`No GitHub repository link in row: ${row.join(' | ')}`);
  }
  row[starsColumn] = String(await fetchStars(match[1]));
}

const table = renderTable(rows[0], alignments, bodyRows);
const updated = `${text.slice(0, blockStart)}\n\n${table}\n\n${text.slice(endIndex)}`;
if (updated === text) {
  console.log('Star counts unchanged.');
} else {
  await writeFile(README_PATH, updated);
  console.log('Star counts updated.');
}

async function fetchStars(repo) {
  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  const response = await fetch(`https://api.github.com/repos/${repo}`, { headers });
  if (!response.ok) {
    throw new Error(`GET repos/${repo} failed: ${response.status} ${response.statusText}`);
  }
  const { stargazers_count: stars } = await response.json();
  if (!Number.isInteger(stars)) {
    throw new Error(`repos/${repo} returned no stargazers_count`);
  }
  console.log(`${repo}: ${stars}`);
  return stars;
}

function splitRow(line) {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());
}

function renderTable(header, columnAlignments, body) {
  const widths = header.map((cell, column) => Math.max(cell.length, ...body.map((row) => row[column].length)));
  const pad = (cell, column) =>
    columnAlignments[column] === 'right' ? cell.padStart(widths[column]) : cell.padEnd(widths[column]);
  const renderRow = (row) => `| ${row.map(pad).join(' | ')} |`;
  const separator = `|${
    widths.map((width, column) => (columnAlignments[column] === 'right' ? `${'-'.repeat(width + 1)}:` : '-'.repeat(width + 2))).join('|')
  }|`;
  return [renderRow(header), separator, ...body.map(renderRow)].join('\n');
}
