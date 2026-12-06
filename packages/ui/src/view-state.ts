/** What the list shows, independent of where it is persisted. */
export type ViewState = {
	/** Search text over title, description and #id. */
	q: string;
	show: 'open' | 'done' | 'archived' | 'all';
	group: 'status' | 'project' | 'none';
	sort: 'oldest' | 'newest' | 'changed' | 'title';
	view: 'list' | 'board';
	/** Project-id filter, all projects only. */
	projects: string[];
	/** Has-media filter. */
	media: boolean;
};

export const DEFAULT_VIEW: ViewState = {
	q: '',
	show: 'open',
	group: 'status',
	sort: 'oldest',
	view: 'list',
	projects: [],
	media: false,
};

const STORAGE_KEY = 'ay-tickets:view-state';

/**
 * What a link may inherit from storage: how the reader likes to look at a list. What decides WHICH tickets
 * are shown (search, the Open/Done/Archived choice, filters) comes from the address alone, so a link
 * always shows what its address says.
 */
export const preferencesOnly = (state: ViewState): ViewState => ({
	...DEFAULT_VIEW,
	view: state.view,
	group: state.group,
	sort: state.sort,
});
const LEGACY_VIEW_KEY = 'ay-tickets:view';
const SHOWS = ['open', 'done', 'archived', 'all'] as const;
const GROUPS = ['status', 'project', 'none'] as const;
const SORTS = ['oldest', 'newest', 'changed', 'title'] as const;

const oneOf = <Value extends string>(value: unknown, allowed: readonly Value[], fallback: Value): Value =>
	allowed.includes(value as Value) ? (value as Value) : fallback;

const normalise = (raw: Partial<Record<keyof ViewState, unknown>>): ViewState => ({
	q: typeof raw.q === 'string' ? raw.q : DEFAULT_VIEW.q,
	show: oneOf(raw.show, SHOWS, DEFAULT_VIEW.show),
	group: oneOf(raw.group, GROUPS, DEFAULT_VIEW.group),
	sort: oneOf(raw.sort, SORTS, DEFAULT_VIEW.sort),
	view: raw.view === 'board' ? 'board' : 'list',
	projects: Array.isArray(raw.projects) ? raw.projects.filter((id): id is string => typeof id === 'string') : [],
	media: raw.media === true,
});

/** localStorage only: every embedder's default, so a host app's URL is never rewritten. */
export const readStoredView = (): ViewState => {
	try {
		const stored = localStorage.getItem(STORAGE_KEY);
		if (stored) return normalise(JSON.parse(stored));
		return normalise({ view: localStorage.getItem(LEGACY_VIEW_KEY) ?? undefined });
	} catch {
		return { ...DEFAULT_VIEW };
	}
};

export const storeView = (state: ViewState): void => {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
	} catch {
		// Storage unavailable (sandboxed frame, private mode): the view simply does not persist.
	}
};

/** URL query keys, written only when the host opts in with `url-state`. Defaults are omitted. */
export const viewFromUrl = (search: string, fallback: ViewState): ViewState => {
	const params = new URLSearchParams(search);
	const has = (key: string) => params.has(key);
	return normalise({
		q: has('q') ? params.get('q') : fallback.q,
		show: has('show') ? params.get('show') : fallback.show,
		group: has('group') ? params.get('group') : fallback.group,
		sort: has('sort') ? params.get('sort') : fallback.sort,
		view: has('view') ? params.get('view') : fallback.view,
		projects: has('projects') ? (params.get('projects') ?? '').split(',').filter(Boolean) : fallback.projects,
		media: has('media') ? params.get('media') === '1' : fallback.media,
	});
};

/** The address that shows `state` with `ticket` open (or none). */
export const urlForView = (state: ViewState, ticket: string | null): string => {
	const url = new URL(window.location.href);
	const params = url.searchParams;
	const put = (key: string, value: string, isDefault: boolean) =>
		isDefault ? params.delete(key) : params.set(key, value);
	put('q', state.q, !state.q);
	put('show', state.show, state.show === DEFAULT_VIEW.show);
	put('group', state.group, state.group === DEFAULT_VIEW.group);
	put('sort', state.sort, state.sort === DEFAULT_VIEW.sort);
	put('view', state.view, state.view === DEFAULT_VIEW.view);
	put('projects', state.projects.join(','), state.projects.length === 0);
	put('media', '1', !state.media);
	put('ticket', ticket ?? '', !ticket);
	return url.href;
};

/** History state on the entry that opened a ticket: the list address it was opened from. */
export type TicketOpenedState = { ayTicketOpenedFrom: string };

export const writeViewToUrl = (state: ViewState, ticket: string | null, push = false): void => {
	const href = urlForView(state, ticket);
	if (href === window.location.href) return;
	// The entry that opened a ticket remembers the list it came from, so closing can step back to it.
	if (push && ticket)
		history.pushState({ ayTicketOpenedFrom: window.location.href } satisfies TicketOpenedState, '', href);
	else if (push) history.pushState(null, '', href);
	else history.replaceState(history.state, '', href);
};
