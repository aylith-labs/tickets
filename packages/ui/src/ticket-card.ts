import type { TicketRevision } from '@aylith/tickets-core';
import { css, html, LitElement, nothing } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import type { TicketsClient, TicketsMeta, TicketWithProject } from './client';
import { icon } from './icons';
import './tooltip';
import type { AyMenu, MenuItem } from './menu';
import { tokens } from './theme';
import { ticketProjectKey } from './ticket-selection';
import './menu';

/** D1 "next" order: what to resume first, then what waits on review, then the backlog. */
export const STATUS_ORDER = ['in_progress', 'in_review', 'todo', 'done'];

const STATUS_NAMES: Record<string, string> = {
	todo: 'To do',
	in_progress: 'In progress',
	in_review: 'In review',
	done: 'Done',
};

export const statusName = (status: string): string => {
	const known = STATUS_NAMES[status];
	if (known) return known;
	const words = status.replace(/_/g, ' ');
	return words.charAt(0).toUpperCase() + words.slice(1);
};

/** Status colour as a CSS value; unknown statuses read as To do. */
export const statusColor = (status: string): string =>
	STATUS_NAMES[status] ? `var(--_status-${status})` : 'var(--_status-todo)';

export const lastChange = (ticket: TicketWithProject): string => ticket.updated ?? ticket.created;

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Local date and time, led by the weekday. */
export const absoluteTime = (iso: string): string => {
	const date = new Date(iso);
	const pad = (value: number) => String(value).padStart(2, '0');
	return `${WEEKDAYS[date.getDay()]} ${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

export const relativeTime = (iso: string, now = Date.now()): string => {
	const seconds = (now - new Date(iso).getTime()) / 1000;
	if (seconds < 60) return 'just now';
	const minutes = seconds / 60;
	const hours = minutes / 60;
	const days = hours / 24;
	if (minutes < 60) return `${Math.round(minutes)} min ago`;
	if (hours < 24) return `${Math.round(hours)} h ago`;
	if (days < 2) return 'yesterday';
	if (days < 14) return `${Math.round(days)} days ago`;
	return `${Math.round(days / 7)} weeks ago`;
};

/** Shared by the list's column header and every row, so both grids line up. */
export const rowColumns = (showStatus: boolean, showMedia = true): string =>
	['52px minmax(0, 1fr)', showStatus ? '108px' : '', '100px', showMedia ? '78px' : '', '92px 72px']
		.filter(Boolean)
		.join(' ');

export const LAST_TERMINAL_KEY = 'ay-tickets:last-terminal';

export type Terminal = { id: string; label: string };

/** The terminal Launch uses: the last one picked anywhere, else the daemon's first. */
export const lastTerminal = (meta?: TicketsMeta): Terminal | undefined => {
	const terminals = meta?.terminals ?? [];
	let stored: string | null = null;
	try {
		stored = localStorage.getItem(LAST_TERMINAL_KEY);
	} catch {
		// storage unavailable: fall back to the first terminal
	}
	return terminals.find((terminal) => terminal.id === stored) ?? terminals[0];
};

export const rememberTerminal = (id: string): void => {
	try {
		localStorage.setItem(LAST_TERMINAL_KEY, id);
	} catch {
		// storage unavailable: the choice lasts for this action only
	}
};

/** Clipboard write with a reason a person can act on when the browser refuses it. */
const writeClipboard = async (text: string): Promise<void> => {
	try {
		await navigator.clipboard.writeText(text);
	} catch {
		throw new Error('The browser blocked the clipboard. Allow clipboard access for this page, then try again.');
	}
};

/** A toast with an optional action button (Undo, Improve with AI). */
export type NotifyDetail = { message: string; action?: { label: string; run: () => void | Promise<void> } };

/** Why an AI rewrite has no Undo: folder stores keep no revisions; anything else is a failed history read. */
export const noUndoReason = (meta: TicketsMeta | undefined, projectKey: string): string => {
	const project = meta?.projects.find((entry) => (entry.id ?? entry.name) === projectKey);
	return project?.location.kind === 'folder'
		? "This project doesn't keep earlier versions, so the rewrite can't be undone."
		: "Its history couldn't be read, so Undo isn't offered.";
};

/** The revision an AI-rewrite undo restores, present only while the latest revision is an enrich. */
export const enrichUndoTarget = async (
	client: TicketsClient,
	project: string,
	id: string,
): Promise<TicketRevision | undefined> => {
	try {
		const [latest, previous] = await client.revisions(project, id);
		if (!latest || !previous || !latest.message.startsWith('Enrich ')) return undefined;
		return previous;
	} catch {
		return undefined;
	}
};

@customElement('ay-ticket-card')
export class AyTicketCard extends LitElement {
	static styles = [
		tokens,
		css`
			:host {
				display: block;
			}

			.row {
				position: relative;
				display: grid;
				align-items: center;
				column-gap: 10px;
				min-height: 42px;
				padding: 0 10px 0 18px;
				border-bottom: 1px solid color-mix(in srgb, var(--_border) 60%, transparent);
				cursor: pointer;
				font-size: 0.875rem;
				outline-offset: -2px;
			}

			.row:hover {
				background: color-mix(in srgb, var(--_surface-raised) 60%, transparent);
			}

			.row[aria-current='true'] {
				background: color-mix(in srgb, var(--_accent) 10%, var(--_surface));
				box-shadow: inset 3px 0 0 var(--_accent);
			}

			.row:focus-visible,
			.card:focus-visible {
				outline: 2px solid var(--_accent);
			}

			.id {
				font-size: 0.78125rem;
				color: var(--_text-muted);
				font-variant-numeric: tabular-nums;
			}

			.tt {
				display: flex;
				align-items: center;
				gap: 6px;
				min-width: 0;
			}

			.t {
				min-width: 0;
				overflow: hidden;
				text-overflow: ellipsis;
				white-space: nowrap;
				font-weight: 500;
			}

			.pj,
			.md,
			.ch,
			.st {
				font-size: 0.78125rem;
				color: var(--_text-muted);
				white-space: nowrap;
				overflow: hidden;
				text-overflow: ellipsis;
			}

			.pj.off {
				visibility: hidden;
			}

			.md,
			.st {
				display: inline-flex;
				align-items: center;
				gap: 5px;
			}

			.md .ico {
				width: 14px;
				height: 14px;
			}

			.ch {
				text-align: right;
			}

			.sdot {
				width: 8px;
				height: 8px;
				border-radius: 50%;
				flex: none;
				background: var(--_s, var(--_status-todo));
			}

			.tag {
				display: inline-flex;
				align-items: center;
				height: 18px;
				padding: 0 5px;
				border: 1px dashed var(--_text-muted);
				color: var(--_text-muted);
				border-radius: 4px;
				font-size: 0.6875rem;
				white-space: nowrap;
				flex: none;
			}

			.acts {
				display: flex;
				justify-content: flex-end;
				gap: 2px;
				opacity: 0;
			}

			.row:hover .acts,
			.row:focus-within .acts,
			.row[aria-current='true'] .acts,
			.acts:has([aria-expanded='true']) {
				opacity: 1;
			}

			@media (hover: none) {
				.acts {
					opacity: 1;
				}
			}

			.btn.sm {
				height: 28px;
				width: 28px;
				color: var(--_text-muted);
			}

			.btn.sm:not(:disabled):hover {
				color: var(--_text);
			}

			@media (pointer: coarse) {
				.btn.sm {
					height: 44px;
					width: 44px;
				}
			}

			.meta {
				display: none;
			}

			/* Narrow list: title on up to two lines, the columns become one muted line under it. */
			.row.compact {
				grid-template-columns: minmax(0, 1fr) auto;
				grid-template-areas: 'tt acts' 'meta acts';
				row-gap: 2px;
				padding: 7px 8px 7px 18px;
			}

			.row.compact .tt {
				grid-area: tt;
			}

			.row.compact .t {
				white-space: normal;
				display: -webkit-box;
				-webkit-line-clamp: 2;
				-webkit-box-orient: vertical;
			}

			.row.compact .meta {
				grid-area: meta;
				display: flex;
				gap: 12px;
				font-size: 0.78125rem;
				color: var(--_text-muted);
				min-width: 0;
				overflow: hidden;
				white-space: nowrap;
			}

			.row.compact .meta .num {
				font-variant-numeric: tabular-nums;
			}

			.row.compact .acts {
				grid-area: acts;
				align-self: center;
			}

			.card {
				display: flex;
				flex-direction: column;
				gap: 6px;
				padding: 9px 10px;
				background: var(--_surface);
				border: 1px solid var(--_border);
				border-radius: 8px;
				cursor: pointer;
				font-size: 0.84375rem;
			}

			.card:hover {
				border-color: color-mix(in srgb, var(--_accent) 45%, var(--_border));
			}

			.card[aria-current='true'] {
				box-shadow: 0 0 0 2px var(--_accent);
			}

			.card .top {
				display: flex;
				align-items: center;
				gap: 6px;
				font-size: 0.75rem;
				color: var(--_text-muted);
				min-height: 28px;
			}

			.card .top .num {
				font-variant-numeric: tabular-nums;
			}

			.card .sp {
				flex: 1;
			}

			.card .title {
				overflow-wrap: anywhere;
			}

			.archived .t,
			.archived .title {
				opacity: 0.65;
			}
		`,
	];

	@property({ attribute: false }) ticket!: TicketWithProject;
	@property({ attribute: false }) client!: TicketsClient;
	@property({ attribute: false }) meta?: TicketsMeta;
	/** Keep the project column but blank it (one project in view, or grouped by project). */
	@property({ type: Boolean }) hideProject = false;
	/** Show the status column (the list isn't grouped by status). */
	@property({ type: Boolean }) showStatus = false;
	/** The Media column, off when no ticket in the list has any. */
	@property({ type: Boolean }) showMedia = true;
	/** Narrow list: two-line row. */
	@property({ type: Boolean }) compact = false;
	@property({ type: Boolean }) selected = false;
	/** Board card: a drag source in a status column. */
	@property({ type: Boolean, reflect: true }) board = false;
	/** The list's clock, so every row's relative time agrees. */
	@property({ type: Number }) now = Date.now();

	@state() private menuItems: MenuItem[] = [];
	@state() private undoTarget?: TicketRevision;
	@query('ay-menu') private menu?: AyMenu;
	/** The menu element exists only once its ⋮ was opened: 41 rows switching view would otherwise build 41 menus. */
	@state() private menuWanted = false;

	connectedCallback(): void {
		super.connectedCallback();
		this.setAttribute('role', 'listitem');
	}

	/** Moves keyboard focus to the row itself (list arrow-key navigation). */
	focusRow(): void {
		this.renderRoot.querySelector<HTMLElement>('.row, .card')?.focus();
	}

	private get projectKey(): string {
		return ticketProjectKey(this.ticket);
	}

	private get unavailable(): boolean {
		return Boolean(
			this.meta?.projects.find((project) => (project.id ?? project.name) === this.projectKey)?.unavailable,
		);
	}

	private notify(detail: NotifyDetail): void {
		this.dispatchEvent(new CustomEvent('ay-notify', { detail, bubbles: true, composed: true }));
	}

	private changed(): void {
		this.dispatchEvent(new CustomEvent('ay-changed', { bubbles: true, composed: true }));
	}

	private open(): void {
		this.dispatchEvent(new CustomEvent('ay-open', { detail: this.ticket, bubbles: true, composed: true }));
	}

	private async guard(action: () => Promise<void>): Promise<void> {
		try {
			await action();
		} catch (error) {
			this.notify({ message: error instanceof Error ? error.message : 'That action failed. Try again.' });
		}
	}

	@state() private launching = false;

	private async launch(terminal: Terminal | undefined): Promise<void> {
		if (this.launching) return;
		this.launching = true;
		await this.guard(async () => {
			if (!terminal) throw new Error('No terminal is set up for the tickets service.');
			rememberTerminal(terminal.id);
			const was = this.ticket.status;
			await this.client.launch(this.projectKey, this.ticket.id, terminal.id);
			const moved = was !== 'in_progress' ? ` It moved to ${statusName('in_progress')}.` : '';
			this.notify({ message: `Launched #${this.ticket.id} in ${terminal.label}.${moved}` });
			this.changed();
		});
		this.launching = false;
	}

	private copyPrompt(): Promise<void> {
		return this.guard(async () => {
			await writeClipboard(await this.client.prompt(this.projectKey, this.ticket.id));
			this.notify({ message: `Prompt for #${this.ticket.id} copied. It stays in ${statusName(this.ticket.status)}.` });
		});
	}

	private enrich(): Promise<void> {
		const { id } = this.ticket;
		const project = this.projectKey;
		return this.guard(async () => {
			this.notify({ message: `Improving #${id} with AI…` });
			await this.client.enrich(project, id);
			this.changed();
			const target = await enrichUndoTarget(this.client, project, id);
			// The open ticket's details report an undoable rewrite with their own Undo; withdraw the "Improving…" toast.
			// A rewrite that can't be undone is reported here, since the details only say so for their own button.
			if (this.selected && target) {
				this.notify({ message: '' });
				return;
			}
			this.notify(
				target
					? {
							message: `AI rewrote #${id}.`,
							action: { label: 'Undo', run: () => this.restore(target) },
						}
					: { message: `AI rewrote #${id}. ${noUndoReason(this.meta, project)}` },
			);
		});
	}

	private restore(target: TicketRevision): Promise<void> {
		return this.guard(async () => {
			await this.client.restore(this.projectKey, this.ticket.id, target.ref);
			this.undoTarget = undefined;
			this.notify({ message: 'AI rewrite undone. The previous title and description are back.' });
			this.changed();
		});
	}

	private move(status: string): Promise<void> {
		const { id } = this.ticket;
		const project = this.projectKey;
		const was = this.ticket.status;
		return this.guard(async () => {
			await this.client.patch(project, id, { status });
			this.notify({
				message: `#${id} moved to ${statusName(status)}.`,
				action: {
					label: 'Undo',
					run: async () => {
						await this.client.patch(project, id, { status: was });
						this.changed();
					},
				},
			});
			this.changed();
		});
	}

	private setArchived(archived: boolean): Promise<void> {
		const { id } = this.ticket;
		const project = this.projectKey;
		// The row leaves the view, so keyboard focus moves to its neighbour instead of falling to the page.
		const root = this.getRootNode() as Document | ShadowRoot;
		const cards = [...root.querySelectorAll<AyTicketCard>('ay-ticket-card')];
		const index = cards.indexOf(this);
		const neighbour = cards[index + 1] ?? cards[index - 1];
		return this.guard(async () => {
			if (archived) await this.client.archive(project, id);
			else await this.client.patch(project, id, { archived: false });
			neighbour?.focusRow();
			this.notify(
				archived
					? {
							message: `#${id} archived.`,
							action: {
								label: 'Undo',
								run: async () => {
									await this.client.patch(project, id, { archived: false });
									this.changed();
								},
							},
						}
					: { message: `#${id} is back in ${this.ticket.status === 'done' ? 'Done' : 'Open'}.` },
			);
			this.changed();
		});
	}

	private copyLink(): Promise<void> {
		return this.guard(async () => {
			const projectId = this.ticket.projectId;
			if (!projectId) throw new Error('This ticket has no stable project ID to link to.');
			const base = new URL(this.meta?.apiBase ?? '/', location.href);
			const link = new URL(`/${encodeURIComponent(projectId)}?ticket=${encodeURIComponent(this.ticket.id)}`, base);
			await writeClipboard(link.href);
			this.notify({ message: `Link to #${this.ticket.id} copied.` });
		});
	}

	private buildItems(): MenuItem[] {
		const last = lastTerminal(this.meta);
		const others = (this.meta?.terminals ?? []).filter((terminal) => terminal.id !== last?.id);
		const known = this.meta?.statuses ?? STATUS_ORDER;
		const statuses = [...STATUS_ORDER, ...known.filter((status) => !STATUS_ORDER.includes(status))].filter(
			(status) => status !== this.ticket.status && known.includes(status),
		);
		const items: MenuItem[] = [
			...(this.selected ? [] : [{ value: 'open', label: 'Open details' }]),
			// An archived ticket is put away: unarchive it before launching or rewriting it.
			...(this.ticket.archived
				? []
				: [
						{
							value: 'launch',
							label: last ? `Launch in ${last.label}` : 'Launch',
							disabled: !last || this.unavailable,
						},
						...others.map((terminal) => ({
							value: `term:${terminal.id}`,
							label: `Launch in ${terminal.label}`,
							disabled: this.unavailable,
						})),
					]),
			{ value: 'prompt', label: 'Copy prompt' },
			...(this.ticket.archived ? [] : [{ value: 'enrich', label: 'Improve with AI', disabled: this.unavailable }]),
		];
		if (this.undoTarget) items.push({ value: 'undoai', label: 'Undo AI rewrite' });
		statuses.forEach((status, index) => {
			items.push({ value: `mv:${status}`, label: `Move to ${statusName(status)}`, separator: index === 0 });
		});
		items.push({ value: 'link', label: 'Copy link', separator: true, disabled: !this.ticket.projectId });
		items.push(
			this.ticket.archived
				? { value: 'unarchive', label: 'Unarchive' }
				: { value: 'archive', label: 'Archive', danger: true },
		);
		return items;
	}

	/** Items are final before the menu is placed, so a late Undo row never moves an open menu. */
	private async openMenu(event: Event): Promise<void> {
		event.stopPropagation();
		const trigger = event.currentTarget as HTMLElement;
		if (this.menu?.isOpen) {
			this.menu.close(true);
			return;
		}
		const lookup = enrichUndoTarget(this.client, this.projectKey, this.ticket.id);
		const timeout = new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 400));
		this.undoTarget = await Promise.race([lookup, timeout]);
		this.menuItems = this.buildItems();
		this.menuWanted = true;
		await this.updateComplete;
		await this.menu?.show(trigger);
	}

	private onPick(event: CustomEvent<{ value: string }>): void {
		event.stopPropagation();
		const { value } = event.detail;
		if (value === 'open') this.open();
		else if (value === 'launch') void this.launch(lastTerminal(this.meta));
		else if (value.startsWith('term:'))
			void this.launch(this.meta?.terminals.find((terminal) => terminal.id === value.slice(5)));
		else if (value === 'prompt') void this.copyPrompt();
		else if (value === 'enrich') void this.enrich();
		else if (value === 'undoai' && this.undoTarget) void this.restore(this.undoTarget);
		else if (value.startsWith('mv:')) void this.move(value.slice(3));
		else if (value === 'link') void this.copyLink();
		else if (value === 'archive') void this.setArchived(true);
		else if (value === 'unarchive') void this.setArchived(false);
	}

	private onDragStart(event: DragEvent): void {
		if (!event.dataTransfer) return;
		event.dataTransfer.setData(
			'application/x-ay-ticket',
			JSON.stringify({ project: this.projectKey, id: this.ticket.id }),
		);
		event.dataTransfer.effectAllowed = 'move';
	}

	private onKey(event: KeyboardEvent): void {
		if (event.target !== event.currentTarget) return;
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			this.open();
		}
	}

	private renderMenu() {
		if (!this.menuWanted) return nothing;
		return html`<ay-menu
			.items=${this.menuItems}
			heading="Actions for #${this.ticket.id}"
			sheet
			@ay-pick=${this.onPick}
			@click=${(event: Event) => event.stopPropagation()}
		></ay-menu>`;
	}

	private moreButton() {
		return html`<button
			class="btn sm icon ghost"
			aria-label="More actions for #${this.ticket.id}"
			aria-haspopup="menu"
			aria-expanded="false"
			@click=${this.openMenu}
		>
			${icon('more')}
		</button>`;
	}

	private renderBoard() {
		const { ticket } = this;
		return html`
			<div
				class="card ${ticket.archived ? 'archived' : ''}"
				tabindex="0"
				draggable="true"
				aria-current=${this.selected ? 'true' : 'false'}
				@dragstart=${this.onDragStart}
				@click=${() => this.open()}
				@keydown=${this.onKey}
			>
				<div class="top">
					<span class="num">#${ticket.id}</span>
					${this.hideProject ? nothing : html`<span>${ticket.project}</span>`}
					${ticket.archived ? html`<span class="tag">Archived</span>` : nothing}
					<span class="sp"></span>
					${this.moreButton()}
				</div>
				<div class="title">${ticket.title}</div>
			</div>
			${this.renderMenu()}
		`;
	}

	render() {
		if (this.board) return this.renderBoard();
		const { ticket } = this;
		const media = ticket.attachments.length;
		const changedAt = lastChange(ticket);
		const changedLabel = relativeTime(changedAt, this.now);
		const changedTitle = `Last change ${absoluteTime(changedAt)}`;
		const last = lastTerminal(this.meta);
		const launchLabel = last ? `Launch #${ticket.id} in ${last.label}` : 'No terminal configured';
		const status = html`<span class="sdot" style="--_s: ${statusColor(ticket.status)}"></span>${statusName(ticket.status)}`;
		const columns = this.compact
			? nothing
			: html`
				${this.showStatus ? html`<span class="st">${status}</span>` : nothing}
				<span class="pj ${this.hideProject ? 'off' : ''}">${ticket.project}</span>
				${this.showMedia ? html`<span class="md">${media ? html`${icon('image')}${media} media` : nothing}</span>` : nothing}
				<span class="ch" data-tip=${changedTitle}>${changedLabel}</span>
			`;
		const metaLine = this.compact
			? html`<span class="meta">
				<span class="num">#${ticket.id}</span>
				${this.showStatus ? html`<span>${statusName(ticket.status)}</span>` : nothing}
				${this.hideProject ? nothing : html`<span>${ticket.project}</span>`}
				<span data-tip=${changedTitle}>${changedLabel}</span>
				${media ? html`<span>${media} media</span>` : nothing}
			</span>`
			: nothing;
		return html`
			<div
				class="row ${this.compact ? 'compact' : ''} ${ticket.archived ? 'archived' : ''}"
				style=${this.compact ? '' : `grid-template-columns: ${rowColumns(this.showStatus, this.showMedia)}`}
				tabindex="0"
				aria-current=${this.selected ? 'true' : 'false'}
				@click=${() => this.open()}
				@keydown=${this.onKey}
			>
				${this.compact ? nothing : html`<span class="id">#${ticket.id}</span>`}
				<span class="tt" data-tip=${ticket.title} data-tip-when="cut">
					<span class="t">${ticket.title}</span>
					${ticket.archived ? html`<span class="tag">Archived</span>` : nothing}
				</span>
				${columns}${metaLine}
				<span class="acts">
					<button
						class="btn sm icon ghost"
						aria-label=${launchLabel}
						?disabled=${!last || this.unavailable || ticket.archived}
						aria-busy=${this.launching ? 'true' : 'false'}
						@click=${(event: Event) => {
							event.stopPropagation();
							void this.launch(last);
						}}
					>
						${icon('play')}
					</button>
					${this.moreButton()}
				</span>
			</div>
			${this.renderMenu()}
		`;
	}
}
