import { expect, test } from 'bun:test';
import type { ProjectMeta, TicketsMeta } from '@aylith/tickets-ui';
import { openCounts, scopeItems } from './rail';
import { nextTheme } from './theme';

const ticket = (projectId: string, status: string, archived = false) => ({
	project: `name-${projectId}`,
	projectId,
	status,
	archived,
});
const project = (id: string, unavailable?: string): ProjectMeta => ({
	id,
	name: id,
	repoPath: `/repo/${id}`,
	adapter: 'folder',
	location: { kind: 'folder', scope: 'repo', dataDir: `/repo/${id}` },
	unavailable,
});
const meta = { projects: [project('a'), project('b'), project('gone', 'repository moved')] } as TicketsMeta;

test('open counts skip done and archived, keyed by project id, with the all-projects total', () => {
	const counts = openCounts([
		ticket('a', 'todo'),
		ticket('a', 'in_review'),
		ticket('a', 'done'),
		ticket('b', 'todo', true),
	]);
	expect(counts.get('a')).toBe(2);
	expect(counts.get('b')).toBeUndefined();
	expect(counts.get('')).toBe(2);
	expect(openCounts([]).get('')).toBe(0);
});

test('picker rows: All projects first, zero counts shown, a missing folder gets a warning instead of a count', () => {
	const items = scopeItems(meta, openCounts([ticket('a', 'todo')]), 'a');
	expect(items.map((item) => item.value)).toEqual(['/', '/a', '/b', '/gone']);
	expect(items[1]).toMatchObject({ count: 1, checked: true });
	expect(items[2]).toMatchObject({ count: 0, checked: false });
	expect(items[3]).toMatchObject({ count: undefined, warn: "Can't find this project's folder (repository moved)" });
	expect(scopeItems(meta, undefined, '')[0]).toMatchObject({ count: undefined, checked: true });
});

test('theme cycles System, Light, Dark and back', () => {
	expect([nextTheme('system'), nextTheme('light'), nextTheme('dark')]).toEqual(['light', 'dark', 'system']);
});
