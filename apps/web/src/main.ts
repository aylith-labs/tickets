import { type AyMenu, type ProjectMeta, plainReason, TicketsClient, type TicketsMeta } from '@aylith/tickets-ui';
import { el, glyph } from './dom';
import { attachPopover } from './popover';
import { type ProjectRoute, projectHref, projectKey, resolveProjectRoute } from './project-route';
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
	return details(`Where ${project.name} tickets are saved`, [
		['Saved in', location.scope === 'central' ? 'The shared tickets folder' : "The project's own folder"],
		['Keeps history', git ? 'Yes, every change can be undone' : 'No, only the latest version is kept'],
		[
			'Backed up online',
			git
				? location.pushEnabled
					? `Yes${location.remote ? `, to ${location.remote}` : ''}`
					: 'No, only on this computer'
				: undefined,
		],
		['Folder', code(location.dataDir)],
		['Problem', project.unavailable ? `Can't find it: ${plainReason(project.unavailable)}` : undefined],
	]);
};

/** Where the all-projects page reads from. */
const pageAbout = (meta: TicketsMeta | null): Node =>
	meta
		? details('Where these tickets come from', [
				['Shared tickets folder', code(meta.storeRoots.store)],
				[
					'Projects that keep their own tickets',
					meta.storeRoots.worktrees !== meta.storeRoots.store ? code(meta.storeRoots.worktrees) : undefined,
				],
				['Updates', 'Live: the list changes as soon as any ticket does'],
			])
		: details('Where these tickets come from', [['Tickets service', "Didn't answer"]]);

/** The list's `lead` slot: the scope name (a picker below 1,100 px) and its About button. */
function buildLead(
	scope: Scope,
	meta: TicketsMeta | null,
	about: (() => Node) | undefined,
	navigate: (href: string) => void,
) {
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
		if (href !== location.pathname) navigate(href);
	});
	lead.append(picker, el('h1', {}, scope.title));
	if (about) {
		const label = scope.project ? `About ${scope.project.name}` : 'About this page';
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

/** The scope a project route shows: its title, rail key and project. */
const scopeFor = (route: ProjectRoute): Scope =>
	route.kind === 'project'
		? { title: route.project.name, active: projectKey(route.project), project: route.project }
		: route.kind === 'all'
			? { title: 'All projects', active: '' }
			: { title: route.key === undefined ? 'Broken link' : route.key, active: undefined };

/** A plain left click with no modifier: the page may handle it in place; anything else is the browser's. */
const isPlainClick = (event: MouseEvent): boolean =>
	!event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

const main = async (): Promise<void> => {
	const theme = createThemeButton();
	const client = new TicketsClient(API_BASE);
	const meta = await client.meta().catch(() => null);
	const projects = meta?.projects ?? [];
	let route = resolveProjectRoute(location.pathname, projects);
	const ticketRoute = readTicketRoute(location.search);
	const app = document.querySelector<HTMLElement>('#app');
	const railList = document.querySelector<HTMLElement>('#project-list');
	if (!app || !railList) return;

	if (route.kind === 'project' && location.pathname !== projectHref(route.project)) {
		history.replaceState(null, '', `${projectHref(route.project)}${location.search}${location.hash}`);
	}
	const malformed = route.kind === 'error' && route.key === undefined;
	let list: HTMLElement | undefined;
	let scope = scopeFor(route);
	let shownPath = location.pathname;
	let counts: Map<string, number> | undefined;

	// Switching project swaps the scope in place: the page, its rail, fonts and the list's live stream stay loaded.
	const navigate = (href: string, push = true): void => {
		const url = new URL(href, location.origin);
		// Back or Forward within one project only moves the open ticket, which the list follows itself.
		if (!push && url.pathname === shownPath) return;
		const next = resolveProjectRoute(url.pathname, projects);
		if (!list || url.origin !== location.origin || next.kind === 'error') {
			location.assign(url.href);
			return;
		}
		const params = new URLSearchParams(location.search);
		params.delete('ticket');
		const search = params.size ? `?${params}` : '';
		if (push) history.pushState(null, '', `${url.pathname}${search}`);
		shownPath = url.pathname;
		route = next;
		scope = scopeFor(route);
		const fresh = buildLead(scope, meta, aboutFor(route), navigate);
		const focusWasInLead = head.lead.contains(document.activeElement) || document.activeElement === document.body;
		head.lead.replaceWith(fresh.lead);
		// The picker that was used is rebuilt; keyboard focus moves to the new one instead of the page.
		if (focusWasInLead) {
			requestAnimationFrame(() => {
				const picker = fresh.lead.querySelector<HTMLElement>('.picker');
				if (picker?.offsetParent) picker.focus({ preventScroll: true });
			});
		}
		head = fresh;
		document.title = titleFor(route, scope);
		list.removeAttribute('ticket-id');
		if (route.kind === 'project') list.setAttribute('project', projectKey(route.project));
		else list.removeAttribute('project');
		paintCounts();
	};
	const aboutFor = (shown: ProjectRoute) =>
		shown.kind === 'project'
			? () => projectAbout(shown.project)
			: shown.kind === 'all'
				? () => pageAbout(meta)
				: undefined;
	const titleFor = (shown: ProjectRoute, named: Scope) =>
		shown.kind === 'all' ? 'tickets' : `${named.title} – tickets`;
	document.title = titleFor(route, scope);
	let head = buildLead(scope, meta, aboutFor(route), navigate);
	const paintCounts = () => {
		renderRail(railList, meta, counts, scope.active);
		if (counts) head.setCounts(counts);
	};
	paintCounts();
	railList.addEventListener('click', (event) => {
		const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a.prow');
		if (!link || !isPlainClick(event)) return;
		event.preventDefault();
		if (link.getAttribute('aria-current') !== 'page') navigate(link.href);
	});
	addEventListener('popstate', () => navigate(location.href, false));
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
		for (const name of ['ay-created', 'ay-changed', 'ay-notify', 'ay-refreshed']) app.addEventListener(name, soon);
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
		const created = document.createElement('ay-ticket-list');
		created.setAttribute('api-base', API_BASE);
		created.setAttribute('url-state', '');
		const project = route.kind === 'project' ? projectKey(route.project) : route.kind === 'error' ? route.key : '';
		if (project) created.setAttribute('project', project);
		if (ticketRoute.id) created.setAttribute('ticket-id', ticketRoute.id);
		const rail = document.querySelector<HTMLElement>('.rail');
		const syncPane = () => created.setAttribute('wide-at', String(PANE_FROM - (rail?.offsetWidth ?? 0)));
		syncPane();
		matchMedia(`(min-width: ${PANE_FROM}px)`).addEventListener('change', syncPane);
		created.addEventListener('ay-scope-request', (event) => {
			event.preventDefault();
			const key = (event as CustomEvent<{ project: string }>).detail.project;
			navigate(key ? `/${encodeURIComponent(key)}` : '/');
		});
		created.append(head.lead, theme.button);
		app.replaceChildren(created);
		list = created;
	}
	void mountShell(meta, route.kind === 'project' ? route.project.name : 'All projects', theme.restore);
};

void main();
