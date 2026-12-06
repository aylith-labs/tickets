import {
	type MenuItem,
	missingText,
	type ProjectMeta,
	type TicketsMeta,
	type TicketWithProject,
} from '@aylith/tickets-ui';
import { el, glyph } from './dom';
import { projectHref, projectKey } from './project-route';

/** Open = neither done nor archived, per project key; '' holds the all-projects total. */
export function openCounts(tickets: Pick<TicketWithProject, 'status' | 'archived' | 'project' | 'projectId'>[]) {
	const counts = new Map<string, number>([['', 0]]);
	for (const ticket of tickets) {
		if (ticket.archived || ticket.status === 'done') continue;
		const key = ticket.projectId ?? ticket.project;
		counts.set(key, (counts.get(key) ?? 0) + 1);
		counts.set('', (counts.get('') ?? 0) + 1);
	}
	return counts;
}

export const missingLabel = (project: ProjectMeta): string => missingText(project.unavailable ?? '');

const row = (href: string, name: string, current: boolean, end: Node, label: string): HTMLLIElement => {
	const link = el(
		'a',
		{ class: `prow${current ? ' active' : ''}`, href, 'aria-label': label },
		el('span', { class: 'nm' }, name),
		end,
	);
	if (current) link.setAttribute('aria-current', 'page');
	return el('li', {}, link);
};

/** Rail rows: All projects first, then every project with its open count or a warning glyph. */
export function renderRail(
	list: HTMLElement,
	meta: TicketsMeta | null,
	counts: Map<string, number> | undefined,
	active: string | undefined,
): void {
	if (!meta) {
		list.replaceChildren(el('li', { class: 'rail-note' }, "Projects didn't load."));
		return;
	}
	const count = (key: string) => (counts ? String(counts.get(key) ?? 0) : '');
	const countNode = (key: string) =>
		el(
			'span',
			{ class: 'ct', 'aria-hidden': 'true', 'data-tip': counts ? `${count(key)} open tickets` : '' },
			count(key),
		);
	const label = (name: string, key: string) => (counts ? `${name}, ${count(key)} open` : name);
	const rows = [row('/', 'All projects', active === '', countNode(''), label('All projects', ''))];
	for (const project of meta.projects) {
		const key = projectKey(project);
		if (project.unavailable) {
			const warn = el(
				'span',
				{ class: 'warn', 'aria-hidden': 'true', 'data-tip': missingLabel(project) },
				glyph('alert'),
			);
			rows.push(
				row(projectHref(project), project.name, active === key, warn, `${project.name}, ${missingLabel(project)}`),
			);
		} else rows.push(row(projectHref(project), project.name, active === key, countNode(key), label(project.name, key)));
	}
	list.replaceChildren(...rows);
}

/** The scope picker's rows: the same choices and counts as the rail. */
export function scopeItems(
	meta: TicketsMeta | null,
	counts: Map<string, number> | undefined,
	active: string | undefined,
): MenuItem[] {
	const items: MenuItem[] = [{ value: '/', label: 'All projects', count: counts?.get(''), checked: active === '' }];
	for (const project of meta?.projects ?? []) {
		const key = projectKey(project);
		items.push({
			value: projectHref(project),
			label: project.name,
			count: project.unavailable ? undefined : (counts?.get(key) ?? (counts ? 0 : undefined)),
			warn: project.unavailable ? missingLabel(project) : undefined,
			checked: active === key,
		});
	}
	return items;
}
