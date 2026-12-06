import { type AyMenu, type ProjectMeta, TicketsClient, type TicketsMeta } from '@aylith/tickets-ui';
import { el, glyph } from './dom';
import { attachPopover } from './popover';
import { projectHref, projectKey, resolveProjectRoute } from './project-route';
import { missingLabel, openCounts, renderRail, scopeItems } from './rail';
import { mountShell } from './shell-host';
import { createThemeButton } from './theme';
import { readTicketRoute } from './ticket-route';

const API_BASE = '/api';
/** The list docks the selected ticket as a side pane from this viewport width (D2). */
const PANE_FROM = 1100;

type Scope = { title: string; active?: string; project?: ProjectMeta };

const details = (heading: string, rows: [string, string | Node | undefined][]): Node => {
	const list = el('dl');
	for (const [label, value] of rows) if (value !== undefined) list.append(el('dt', {}, label), el('dd', {}, value));
	const fragment = document.createDocumentFragment();
	fragment.append(el('h2', {}, heading), list);
	return fragment;
};

const code = (text: string) => el('code', {}, text);

/** Where one project's tickets live, as labelled rows. */
const projectAbout = (project: ProjectMeta): Node => {
	const { location } = project;
	const git = location.kind === 'git';
	return details(`${project.name} store`, [
		['Kept in', location.scope === 'central' ? 'Central store' : 'The repo itself'],
		['Format', git ? 'Git branch' : 'Folder'],
		['Branch', location.branch ? code(location.branch) : undefined],
		['Folder', code(location.dataDir)],
		[
			'Push',
			git ? `${location.pushEnabled ? 'On' : 'Off'}${location.remote ? ` to ${location.remote}` : ''}` : undefined,
		],
		['Repo', code(project.repoPath)],
		['Project ID', code(project.id ?? 'none')],
		['Problem', project.unavailable],
	]);
};

/** Where the all-projects page reads from. */
const pageAbout = (meta: TicketsMeta | null): Node =>
	meta
		? details('Where these tickets come from', [
				['Daemon', code(meta.apiBase)],
				['Central store', code(meta.storeRoots.store)],
				['Repo worktrees', code(meta.storeRoots.worktrees)],
				['Updates', 'Live, pushed by the daemon when any ticket changes'],
			])
		: details('Where these tickets come from', [['Daemon', "Didn't answer at /api"]]);

/** The list's `lead` slot: the scope name (a picker below 1,100 px) and its About button. */
function buildLead(scope: Scope, meta: TicketsMeta | null, about: (() => Node) | undefined) {
	const lead = el('div', { slot: 'lead', class: 'lead-in' });
	const picker = el(
		'button',
		{ type: 'button', class: 'picker', 'aria-haspopup': 'menu', 'aria-label': `Switch project, now ${scope.title}` },
		el('span', { class: 'pt' }, scope.title),
		scope.project?.unavailable
			? el('span', { class: 'warn-glyph', role: 'img', 'aria-label': missingLabel(scope.project) }, glyph('alert'))
			: null,
		glyph('chev'),
	);
	const menu = document.createElement('ay-menu') as AyMenu;
	menu.heading = 'Projects';
	menu.sheet = true;
	menu.items = scopeItems(meta, undefined, scope.active);
	picker.addEventListener('click', () => void menu.show(picker));
	menu.addEventListener('ay-pick', (event) => {
		const href = (event as CustomEvent<{ value: string }>).detail.value;
		if (href !== location.pathname) location.assign(href);
	});
	lead.append(picker, el('h1', {}, scope.title));
	if (about) {
		const label = scope.project ? `About the ${scope.project.name} store` : 'About this page';
		const info = el('button', { type: 'button', class: 'info', 'aria-label': label }, glyph('info'));
		attachPopover(info, about);
		lead.append(info);
	}
	lead.append(menu);
	return { lead, setCounts: (counts: Map<string, number>) => (menu.items = scopeItems(meta, counts, scope.active)) };
}

/** A link problem the list cannot show, in the page frame with a way out. */
function renderLinkProblem(
	app: HTMLElement,
	theme: HTMLButtonElement,
	lead: HTMLElement,
	problem: { heading: string; body: string; href: string; action: string },
): void {
	theme.removeAttribute('slot');
	lead.removeAttribute('slot');
	app.replaceChildren(
		el('div', { class: 'page-head' }, lead, el('span', { class: 'sp' }), theme),
		el(
			'div',
			{ class: 'empty', role: 'alert' },
			el('h3', {}, problem.heading),
			el('p', {}, problem.body),
			el('a', { class: 'btn', href: problem.href }, problem.action),
		),
	);
}

const main = async (): Promise<void> => {
	const theme = createThemeButton();
	const client = new TicketsClient(API_BASE);
	const meta = await client.meta().catch(() => null);
	const route = resolveProjectRoute(location.pathname, meta?.projects ?? []);
	const ticketRoute = readTicketRoute(location.search);
	const app = document.querySelector<HTMLElement>('#app');
	const railList = document.querySelector<HTMLElement>('#project-list');
	if (!app || !railList) return;

	if (route.kind === 'project' && location.pathname !== projectHref(route.project)) {
		history.replaceState(null, '', `${projectHref(route.project)}${location.search}${location.hash}`);
	}
	const malformed = route.kind === 'error' && route.key === undefined;
	const scope: Scope =
		route.kind === 'project'
			? { title: route.project.name, active: projectKey(route.project), project: route.project }
			: route.kind === 'all'
				? { title: 'All projects', active: '' }
				: { title: malformed ? 'Broken link' : (route.key ?? 'Project'), active: undefined };
	document.title = route.kind === 'all' ? 'tickets' : `${scope.title} – tickets`;
	const about =
		route.kind === 'project'
			? () => projectAbout(route.project)
			: route.kind === 'all'
				? () => pageAbout(meta)
				: undefined;
	const head = buildLead(scope, meta, about);
	let counts: Map<string, number> | undefined;
	const paintCounts = () => {
		renderRail(railList, meta, counts, scope.active);
		if (counts) head.setCounts(counts);
	};
	paintCounts();
	if (meta) {
		let pending: ReturnType<typeof setTimeout> | undefined;
		const refreshCounts = async () => {
			try {
				counts = openCounts(await client.list());
				paintCounts();
			} catch {
				// The list shows the daemon problem; the rail keeps its last counts.
			}
		};
		void refreshCounts();
		// No second EventSource: the list holds one, and a tab may keep only six connections per host.
		const soon = () => {
			clearTimeout(pending);
			pending = setTimeout(() => void refreshCounts(), 300);
		};
		for (const name of ['ay-created', 'ay-changed', 'ay-notify']) app.addEventListener(name, soon);
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'visible') soon();
		});
		setInterval(() => {
			if (document.visibilityState === 'visible') soon();
		}, 30_000);
	}

	if (malformed) {
		renderLinkProblem(app, theme.button, head.lead, {
			heading: "This link doesn't name a project",
			body: "Part of the address can't be read. Project links use the project ID, which never changes.",
			href: '/',
			action: 'Show all projects',
		});
	} else if (ticketRoute.error) {
		const home = route.kind === 'project' ? projectHref(route.project) : '/';
		renderLinkProblem(app, theme.button, head.lead, {
			heading: "This ticket link doesn't work",
			body: 'A ticket link ends in ?ticket= and the ticket number, like ?ticket=0012.',
			href: home,
			action: route.kind === 'project' ? `Open ${route.project.name}` : 'Show all projects',
		});
	} else {
		const list = document.createElement('ay-ticket-list');
		list.setAttribute('api-base', API_BASE);
		list.setAttribute('url-state', '');
		const project = route.kind === 'project' ? projectKey(route.project) : route.kind === 'error' ? route.key : '';
		if (project) list.setAttribute('project', project);
		if (ticketRoute.id) list.setAttribute('ticket-id', ticketRoute.id);
		const rail = document.querySelector<HTMLElement>('.rail');
		const syncPane = () => list.setAttribute('wide-at', String(PANE_FROM - (rail?.offsetWidth ?? 0)));
		syncPane();
		matchMedia(`(min-width: ${PANE_FROM}px)`).addEventListener('change', syncPane);
		list.addEventListener('ay-scope-request', (event) => {
			event.preventDefault();
			const key = (event as CustomEvent<{ project: string }>).detail.project;
			location.assign(key ? `/${encodeURIComponent(key)}` : '/');
		});
		list.append(head.lead, theme.button);
		app.replaceChildren(list);
	}
	void mountShell(meta, route.kind === 'project' ? route.project.name : 'All projects', theme.restore);
};

void main();
