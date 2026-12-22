import { readFile, writeFile } from 'node:fs/promises';

const url = new URL('https://api.github.com/search/issues');
url.search = new URLSearchParams({
    q: 'author:Taragryen -user:Taragryen is:public (is:pr OR is:issue)',
    advanced_search: 'true',
    sort: 'created',
    order: 'desc',
    per_page: '50'
});

const headers = { Accept: 'application/vnd.github+json' };
if (process.env.GITHUB_TOKEN) headers.Authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
const response = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
if (!response.ok) throw new Error('GitHub search failed with HTTP ' + response.status);
const { items, incomplete_results } = await response.json();
if (incomplete_results || !items?.length) throw new Error('Missing or incomplete search results');

const asset = name => new URL('../assets/' + name, import.meta.url);
const themes = {
    light: { title: '#1f2328', muted: '#59636e', card: '#f6f8fa' },
    dark: { title: '#f0f6fc', muted: '#9198a1', card: '#151b23' }
};

function card({ avatar, icon, title, meta, state, date }, color) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 196" width="420" height="196">
<style>
.card { box-sizing: border-box; height: 196px; padding: 24px; display: flex; flex-direction: column; border-radius: 10px; background: ${color.card}; font: 13px/20px -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", "PingFang SC", "Microsoft YaHei", sans-serif; color: ${color.muted}; }
.top { display: flex; align-items: center; justify-content: space-between; }
.top img { display: block; width: 40px; height: 40px; border-radius: 10px; }
.state { display: flex; align-items: center; gap: 6px; }
.title { margin: 18px 0 auto; font-size: 16px; line-height: 23px; font-weight: 600; color: ${color.title}; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; }
.meta { display: flex; justify-content: space-between; gap: 16px; white-space: nowrap; }
.meta span:first-child { overflow: hidden; text-overflow: ellipsis; }
</style>
<foreignObject width="420" height="196"><div xmlns="http://www.w3.org/1999/xhtml" class="card"><div class="top"><img src="${avatar}" alt=""/><div class="state">${icon}${state}</div></div><div class="title">${title}</div><div class="meta"><span>${meta}</span><span>${date}</span></div></div></foreignObject>
</svg>
`;
}

// SVG images cannot load remote files, so the avatar is embedded.
async function loadAvatar(owner) {
    const response = await fetch('https://github.com/' + owner + '.png?size=80', { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error('Avatar failed with HTTP ' + response.status);
    const data = Buffer.from(await response.arrayBuffer()).toString('base64');
    return 'data:' + response.headers.get('content-type') + ';base64,' + data;
}

async function render(item, index) {
    const match = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(?:pull|issues)\/(\d+)$/.exec(item.html_url);
    if (!match || item.user.login !== 'Taragryen') throw new Error('Unexpected item');
    const [, repo, number] = match;
    let state = item.draft ? 'Draft' : 'Open';
    if (item.state === 'closed') state = item.pull_request?.merged_at ? 'Merged' : 'Closed';
    const date = new Date(item.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
    const title = item.title.replace(/\s+/g, ' ').trim()
        .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
    const meta = repo + ' #' + number;
    const prefix = item.pull_request ? '' : 'issue-';
    const icon = (await readFile(asset(prefix + state.toLowerCase() + '.svg'), 'utf8')).trim();
    const avatar = await loadAvatar(repo.split('/')[0]);
    const name = 'activity-' + (index + 1);
    for (const [theme, color] of Object.entries(themes)) {
        await writeFile(asset(name + '-' + theme + '.svg'), card({ avatar, icon, title, meta, state, date }, color));
    }
    return '<a href="' + item.html_url + '"><picture>' +
        '<source media="(prefers-color-scheme: dark)" srcset="./assets/' + name + '-dark.svg">' +
        '<img src="./assets/' + name + '-light.svg" width="420" alt="' +
        [title, meta, state, date].join(' · ') + '"></picture></a>';
}

const file = new URL('../README.md', import.meta.url);
const readme = await readFile(file, 'utf8');
const section = /<!-- activity:start -->[\s\S]*?<!-- activity:end -->/;
if (!section.test(readme)) throw new Error('Missing README markers');
const latest = items.filter((item, i) => items.findIndex(other => other.repository_url === item.repository_url) === i).slice(0, 6);
const cards = (await Promise.all(latest.map(render))).join('\n');
const updated = readme.replace(section, () => '<!-- activity:start -->\n<p>\n' + cards + '\n</p>\n<!-- activity:end -->');
if (updated !== readme) await writeFile(file, updated);
