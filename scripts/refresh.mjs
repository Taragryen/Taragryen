import { readFile, writeFile } from 'node:fs/promises';

const url = new URL('https://api.github.com/search/issues');
url.search = new URLSearchParams({
    q: 'author:Taragryen is:pr is:public',
    sort: 'created',
    order: 'desc',
    per_page: '5'
});

const headers = { Accept: 'application/vnd.github+json' };
if (process.env.GITHUB_TOKEN) headers.Authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
const response = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
if (!response.ok) throw new Error('GitHub search failed with HTTP ' + response.status);
const { items, incomplete_results } = await response.json();
if (incomplete_results || !items?.length) throw new Error('Missing or incomplete search results');

const asset = name => new URL('../assets/' + name, import.meta.url);
const themes = {
    light: { title: '#1f2328', muted: '#59636e', line: '#d1d9e0' },
    dark: { title: '#f0f6fc', muted: '#9198a1', line: '#3d444d' }
};

// No viewBox: the row keeps its text size and reflows to the README width.
function row({ icon, title, meta, state, date }, color) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="64">
<style>
.row { box-sizing: border-box; height: 64px; display: flex; align-items: center; gap: 14px; border-top: 1px solid ${color.line}; font: 12px/18px -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", "PingFang SC", "Microsoft YaHei", sans-serif; color: ${color.muted}; }
.row svg { flex: none; }
.main { flex: 1; min-width: 0; }
.main div { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.title { font-size: 15px; line-height: 22px; font-weight: 600; color: ${color.title}; }
.side { flex: none; text-align: right; line-height: 20px; font-variant-numeric: tabular-nums; }
</style>
<foreignObject width="100%" height="64"><div xmlns="http://www.w3.org/1999/xhtml" class="row">${icon}<div class="main"><div class="title">${title}</div><div>${meta}</div></div><div class="side">${state}<br/>${date}</div></div></foreignObject>
</svg>
`;
}

async function render(pr, index) {
    const match = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)$/.exec(pr.html_url);
    if (!match || pr.user.login !== 'Taragryen' || !pr.pull_request) throw new Error('Unexpected PR');
    const [, repo, number] = match;
    let state = pr.draft ? 'Draft' : 'Open';
    if (pr.state === 'closed') state = pr.pull_request.merged_at ? 'Merged' : 'Closed';
    const date = pr.created_at.slice(0, 10);
    const title = pr.title.replace(/\s+/g, ' ').trim()
        .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
    const meta = repo + ' #' + number;
    const icon = (await readFile(asset(state.toLowerCase() + '.svg'), 'utf8')).trim();
    const name = 'pr-' + (index + 1);
    for (const [theme, color] of Object.entries(themes)) {
        await writeFile(asset(name + '-' + theme + '.svg'), row({ icon, title, meta, state, date }, color));
    }
    return '<a href="' + pr.html_url + '"><picture>' +
        '<source media="(prefers-color-scheme: dark)" srcset="./assets/' + name + '-dark.svg">' +
        '<img src="./assets/' + name + '-light.svg" width="100%" alt="' +
        [title, meta, state, date].join(' · ') + '"></picture></a>';
}

const file = new URL('../README.md', import.meta.url);
const readme = await readFile(file, 'utf8');
const section = /<!-- prs:start -->[\s\S]*?<!-- prs:end -->/;
if (!section.test(readme)) throw new Error('Missing README markers');
const rows = (await Promise.all(items.map(render))).join('\n');
const updated = readme.replace(section, () => '<!-- prs:start -->\n' + rows + '\n<!-- prs:end -->');
if (updated !== readme) await writeFile(file, updated);
