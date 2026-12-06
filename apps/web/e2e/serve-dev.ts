import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DEFAULT_STATUSES, type Ticket } from '../../../packages/core/src/index';
import { createApp } from '../../../packages/server/src/app';
import { createContext } from '../../../packages/server/src/context';

// Real API over throwaway git + folder stores, one unavailable project, stubbed launch/enrich/media.
// bun apps/web/e2e/serve-dev.ts [port]; TICKETS_DEV_SEED=<tickets.json> seeds the git store.
const port = Number(process.argv[2] ?? process.env.PORT ?? 5186);
const root = await mkdtemp(join(tmpdir(), 'aylith-tickets-dev-'));
const gitDir = join(root, 'git');
const folderDir = join(root, 'folder');
execFileSync('git', ['init', '-q', '-b', 'main', gitDir]);
execFileSync('git', ['-C', gitDir, 'config', 'user.email', 'dev@example.invalid']);
execFileSync('git', ['-C', gitDir, 'config', 'user.name', 'Tickets dev']);
execFileSync('git', ['-C', gitDir, 'commit', '-q', '--allow-empty', '-m', 'init']);

const launches: string[] = [];
const context = createContext(
	{
		port,
		apiBase: `http://127.0.0.1:${port}/api`,
		statuses: [...DEFAULT_STATUSES],
		storeRoot: root,
		worktreesRoot: root,
		projects: [
			{
				id: 'dev-git-01',
				name: 'atlas',
				repoPath: gitDir,
				location: { kind: 'git', scope: 'central', dataDir: gitDir, branch: 'main', pushEnabled: false },
			},
			{
				id: 'dev-folder-01',
				name: 'harbor',
				repoPath: folderDir,
				location: { kind: 'folder', scope: 'repo', dataDir: folderDir },
			},
			{
				id: 'dev-missing-01',
				name: 'lantern',
				repoPath: join(root, 'missing'),
				location: { kind: 'folder', scope: 'repo', dataDir: join(root, 'missing') },
				unavailable: 'repository moved or deleted',
			},
		],
		terminals: [
			{ id: 'stub-a', label: 'Terminal A', command: 'true' },
			{ id: 'stub-b', label: 'Terminal B', command: 'true' },
		],
		enrich: { defaultProvider: 'stub', providers: [{ id: 'stub', kind: 'claude-cli' }] },
	},
	{
		runCommand(command) {
			launches.push(command);
			console.log(`[launch stub] ${launches.length}`);
		},
		async enrich(ticket: Ticket) {
			await Bun.sleep(600);
			return {
				title: ticket.title.startsWith('Clarified: ') ? ticket.title : `Clarified: ${ticket.title}`,
				description: `## What\n${ticket.description || ticket.title}\n\n## Done when\n- The behaviour above is visible in the UI\n- A test covers it`,
			};
		},
		async publishMedia() {
			throw new Error('Media publishing is stubbed off in the dev daemon');
		},
	},
);

const git = context.adapters.get('dev-git-01');
const folder = context.adapters.get('dev-folder-01');
if (!git || !folder) throw new Error('dev adapters missing');
const seedPath = process.env.TICKETS_DEV_SEED;
const seed: { title: string; description?: string }[] = seedPath
	? (JSON.parse(await readFile(seedPath, 'utf8')).tickets ?? [])
	: Array.from({ length: 30 }, (_unused, index) => ({
			title: `Synthetic ticket ${index + 1}: a representative title that is long enough to wrap on a phone`,
			description: `Context for ticket ${index + 1}.\n\n- one point\n- another point`,
		}));
for (const entry of seed) await git.create({ title: entry.title, description: entry.description ?? '' });
const ip = await git.create({
	title: 'Board view: the Done column wraps out of sight',
	description: 'Repro: open Board at 1600 px.',
});
await git.update(ip.id, { status: 'in_progress' });
const rv = await git.create({ title: 'Toast covers the detail footer on phones', description: 'Seen at 390 px.' });
await git.update(rv.id, { status: 'in_review' });
const dn = await git.create({ title: 'Theme toggle cycles System, Light, Dark', description: '' });
await git.update(dn.id, { status: 'done' });
const ar = await git.create({ title: 'Old idea that was archived', description: '' });
await git.archive(ar.id);
await folder.create({
	title: 'Folder store ticket: history is not kept here',
	description: 'Folder stores have no revisions.',
});
await folder.create({ title: 'Second folder ticket', description: '' });

const app = createApp(context);
// TICKETS_DEV_DIST serves another build (e.g. main's) against the same stores, for before/after measurements.
const webDist = process.env.TICKETS_DEV_DIST ?? resolve(import.meta.dirname, '../dist');
app.get('*', async (request) => {
	const name = new URL(request.req.url).pathname;
	if (name.startsWith('/api/')) return request.json({ error: 'Unknown API endpoint' }, 404);
	const file = name === '/main.js' ? 'main.js' : name === '/components.js' ? 'components.js' : 'index.html';
	const body = await readFile(join(webDist, file));
	return new Response(body, { headers: { 'content-type': file.endsWith('.js') ? 'text/javascript' : 'text/html' } });
});
const server = Bun.serve({ hostname: '127.0.0.1', port, fetch: app.fetch, idleTimeout: 0 });
const close = () => {
	server.stop(true);
	process.exit(0);
};
process.on('SIGTERM', close);
process.on('SIGINT', close);
console.log(`Tickets dev daemon on http://127.0.0.1:${port} (stores under ${root})`);
