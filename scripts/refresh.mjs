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

function render(pr) {
    const match = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)$/.exec(pr.html_url);
    if (!match || pr.user.login !== 'Taragryen' || !pr.pull_request) throw new Error('Unexpected PR');
    const [, repo, number] = match;
    let state = pr.draft ? 'Draft' : 'Open';
    if (pr.state === 'closed') state = pr.pull_request.merged_at ? 'Merged' : 'Closed';
    const date = pr.created_at.slice(0, 10);
    const title = pr.title.replace(/\s+/g, ' ').trim()
        .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    return [
        '<p>\n<img src="./assets/' + state.toLowerCase() + '.svg" width="16" alt=""> ' +
            '<a href="' + pr.html_url + '">' + title + '</a><br>',
        '<sub>' + repo + ' #' + number + ' · ' + date + ' · ' + state + '</sub>\n</p>'
    ].join('\n');
}

const file = new URL('../README.md', import.meta.url);
const readme = await readFile(file, 'utf8');
const section = /<!-- prs:start -->[\s\S]*?<!-- prs:end -->/;
if (!section.test(readme)) throw new Error('Missing README markers');
const rows = items.map(render).join('\n\n');
const updated = readme.replace(section, () => '<!-- prs:start -->\n' + rows + '\n<!-- prs:end -->');
if (updated !== readme) await writeFile(file, updated);
