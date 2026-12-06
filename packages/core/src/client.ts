import type { Attachment } from './types/Attachment';
import type { StoreLocation } from './types/StoreLocation';
import type { Ticket } from './types/Ticket';
import type { TicketRevision } from './types/TicketRevision';

export type TicketWithProject = Ticket & { project: string; projectId?: string };

export type ProjectMeta = {
	id?: string;
	name: string;
	repoPath: string;
	adapter: string;
	location: StoreLocation;
	/** Set when the store can't be found; the UI surfaces it instead of dropping the project. */
	unavailable?: string;
};

export type TicketsMeta = {
	projects: ProjectMeta[];
	statuses: string[];
	terminals: Array<{ id: string; label: string }>;
	enrichProviders: string[];
	apiBase: string;
	storeRoots: { store: string; worktrees: string };
	/** Older servers omit capabilities; absence does not establish upload availability. */
	capabilities?: {
		mediaUpload: { available: true } | { available: false; reason: 'local-mode' | 'not-configured' };
	};
};

const jsonInit = (method: string, body: unknown): RequestInit => ({
	method,
	headers: { 'content-type': 'application/json' },
	body: JSON.stringify(body),
});

const ensureOk = async (response: Response): Promise<Response> => {
	if (response.ok) return response;
	let message = `${response.status} ${response.statusText}`;
	try {
		const payload = (await response.json()) as { error?: string };
		if (payload.error) message = payload.error;
	} catch {
		// keep the status text
	}
	throw new Error(message);
};

/** Isomorphic REST client for the tickets daemon — shared by the web UI and the TUI. */
export class TicketsClient {
	private readonly apiBase: string;
	private metaCache?: Promise<TicketsMeta>;

	constructor(apiBase: string) {
		this.apiBase = apiBase.replace(/\/$/, '');
	}

	/** Cached across calls, but only once it resolves — a failure must stay retryable. */
	meta(): Promise<TicketsMeta> {
		this.metaCache ??= fetch(`${this.apiBase}/projects`)
			.then(ensureOk)
			.then((response) => response.json() as Promise<TicketsMeta>)
			.catch((error) => {
				this.metaCache = undefined;
				throw error;
			});
		return this.metaCache;
	}

	async list(options: { project?: string; archived?: boolean } = {}): Promise<TicketWithProject[]> {
		const params = new URLSearchParams();
		if (options.project) params.set('project', options.project);
		if (options.archived) params.set('archived', 'true');
		const query = params.size > 0 ? `?${params}` : '';
		const response = await ensureOk(await fetch(`${this.apiBase}/tickets${query}`));
		return ((await response.json()) as { tickets: TicketWithProject[] }).tickets;
	}

	async create(project: string, title: string, description: string): Promise<TicketWithProject> {
		const response = await ensureOk(
			await fetch(`${this.apiBase}/tickets`, jsonInit('POST', { project, title, description })),
		);
		return (await response.json()) as TicketWithProject;
	}

	async patch(
		project: string,
		id: string,
		patch: { title?: string; description?: string; status?: string; archived?: boolean },
	): Promise<TicketWithProject> {
		const response = await ensureOk(
			await fetch(
				`${this.apiBase}/tickets/${encodeURIComponent(project)}/${encodeURIComponent(id)}`,
				jsonInit('PATCH', patch),
			),
		);
		return (await response.json()) as TicketWithProject;
	}

	async archive(project: string, id: string): Promise<void> {
		await ensureOk(
			await fetch(`${this.apiBase}/tickets/${encodeURIComponent(project)}/${encodeURIComponent(id)}/archive`, {
				method: 'POST',
			}),
		);
	}

	async prompt(project: string, id: string): Promise<string> {
		const response = await ensureOk(
			await fetch(`${this.apiBase}/tickets/${encodeURIComponent(project)}/${encodeURIComponent(id)}/prompt`),
		);
		return response.text();
	}

	async launch(project: string, id: string, terminal: string): Promise<void> {
		await ensureOk(
			await fetch(
				`${this.apiBase}/tickets/${encodeURIComponent(project)}/${encodeURIComponent(id)}/launch`,
				jsonInit('POST', { terminal }),
			),
		);
	}

	async enrich(project: string, id: string, provider?: string): Promise<TicketWithProject> {
		const response = await ensureOk(
			await fetch(
				`${this.apiBase}/tickets/${encodeURIComponent(project)}/${encodeURIComponent(id)}/enrich`,
				jsonInit('POST', provider ? { provider } : {}),
			),
		);
		return (await response.json()) as TicketWithProject;
	}

	async revisions(project: string, id: string): Promise<TicketRevision[]> {
		const response = await ensureOk(
			await fetch(`${this.apiBase}/tickets/${encodeURIComponent(project)}/${encodeURIComponent(id)}/revisions`),
		);
		return ((await response.json()) as { revisions: TicketRevision[] }).revisions;
	}

	/** The ticket's content as of a specific revision (without restoring it). */
	async revision(project: string, id: string, ref: string): Promise<TicketWithProject> {
		const response = await ensureOk(
			await fetch(
				`${this.apiBase}/tickets/${encodeURIComponent(project)}/${encodeURIComponent(id)}/revisions/${encodeURIComponent(ref)}`,
			),
		);
		return (await response.json()) as TicketWithProject;
	}

	async restore(project: string, id: string, ref: string): Promise<TicketWithProject> {
		const response = await ensureOk(
			await fetch(
				`${this.apiBase}/tickets/${encodeURIComponent(project)}/${encodeURIComponent(id)}/revisions/${encodeURIComponent(ref)}/restore`,
				{ method: 'POST' },
			),
		);
		return (await response.json()) as TicketWithProject;
	}

	async attach(
		project: string,
		id: string,
		file: File,
		kind: Attachment['kind'],
		label?: string,
	): Promise<TicketWithProject> {
		const form = new FormData();
		form.append('file', file);
		form.append('kind', kind);
		if (label) form.append('label', label);
		const response = await ensureOk(
			await fetch(`${this.apiBase}/tickets/${encodeURIComponent(project)}/${encodeURIComponent(id)}/attachments`, {
				method: 'POST',
				body: form,
			}),
		);
		return (await response.json()) as TicketWithProject;
	}

	/** SSE change feed; returns a dispose function. Requires an `EventSource` global. */
	subscribe(onChange: () => void): () => void {
		const url = `${this.apiBase}/events`;
		let source: EventSource | undefined;
		let retry: ReturnType<typeof setTimeout> | undefined;
		// Changes made while the feed was down arrive as one reload once it is back.
		let missed = false;
		const open = () => {
			const current = new EventSource(url);
			source = current;
			current.addEventListener('change', onChange);
			current.addEventListener('open', () => {
				if (missed) onChange();
				missed = false;
			});
			current.addEventListener('error', () => {
				missed = true;
				// The browser retries a dropped feed itself, but gives up for good on a non-200 answer (a proxy's
				// 502 while the daemon restarts): start a new feed then.
				if (current.readyState === EventSource.CLOSED && source === current) {
					source = undefined;
					retry = setTimeout(open, 5000);
				}
			});
		};
		const close = () => {
			clearTimeout(retry);
			source?.close();
			source = undefined;
		};
		// A page kept for Back/Forward must not hold its feed open: a browser allows six connections per server,
		// and a few cached pages holding theirs leave the page in view waiting forever for its tickets.
		const onHide = () => {
			const live = source !== undefined || retry !== undefined;
			close();
			retry = undefined;
			if (live) missed = true;
		};
		const onShow = () => {
			if (!source) open();
		};
		open();
		const page = typeof window === 'undefined' ? undefined : window;
		page?.addEventListener('pagehide', onHide);
		page?.addEventListener('pageshow', onShow);
		return () => {
			page?.removeEventListener('pagehide', onHide);
			page?.removeEventListener('pageshow', onShow);
			close();
		};
	}
}
