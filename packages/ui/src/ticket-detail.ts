import type { TicketRevision } from '@aylith/tickets-core';
import { css, html, LitElement, nothing, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { ProjectMeta, TicketsClient, TicketsMeta, TicketWithProject } from './client';
import { icon } from './icons';
import { plainReason } from './plain-reason';
import './tooltip';
import { incidentSource } from './incident-source';
import { type Block, type Inline, parseMarkdown, safeMediaUrl } from './markdown';
import type { AyMenu, MenuItem } from './menu';
import { tokens } from './theme';
import { ticketProjectKey } from './ticket-selection';
import './menu';

type Tab = 'details' | 'prompt' | 'media' | 'history';

/** `ay-notify` detail; the host's toast renders the message and the optional action button. */
export type NotifyDetail = { message: string; action?: { label: string; run: () => void | Promise<void> } };

const TABS: { id: Tab; label: string }[] = [
	{ id: 'details', label: 'Details' },
	{ id: 'prompt', label: 'Prompt' },
	{ id: 'media', label: 'Media' },
	{ id: 'history', label: 'History' },
];

type Draft = { title: string; description: string };
const DRAFTS_KEY = 'ay-tickets:drafts';
/** Unsaved edits per ticket, kept for this browser tab so a reload does not lose them. */
const drafts = {
	all(): Record<string, Draft> {
		try {
			return JSON.parse(sessionStorage.getItem(DRAFTS_KEY) ?? '{}') as Record<string, Draft>;
		} catch {
			return {};
		}
	},
	save(all: Record<string, Draft>): void {
		try {
			sessionStorage.setItem(DRAFTS_KEY, JSON.stringify(all));
		} catch {
			// Storage unavailable: drafts last only until the ticket is switched.
		}
	},
	get(key: string): Draft | undefined {
		return this.all()[key];
	},
	set(key: string, draft: Draft): void {
		this.save({ ...this.all(), [key]: draft });
	},
	delete(key: string): void {
		const { [key]: _gone, ...rest } = this.all();
		this.save(rest);
	},
};
export const TERMINAL_KEY = 'ay-tickets:last-terminal';

const STATUS_NAMES: Record<string, string> = {
	todo: 'To do',
	in_progress: 'In progress',
	in_review: 'In review',
	done: 'Done',
};

export const statusName = (status: string): string =>
	STATUS_NAMES[status] ?? status.replace(/_/g, ' ').replace(/^./, (first) => first.toUpperCase());

const statusDot = (status: string): string =>
	`--dot: var(--_status-${status.replace(/[^a-z_]/gi, '')}, var(--_status-todo))`;

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function absoluteTime(iso: string): string {
	const date = new Date(iso);
	const pad = (value: number) => String(value).padStart(2, '0');
	return `${WEEKDAYS[date.getDay()]} ${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function relativeTime(iso: string, now = Date.now()): string {
	const seconds = (now - new Date(iso).getTime()) / 1000;
	if (seconds < 60) return 'just now';
	const minutes = seconds / 60;
	if (minutes < 60) return `${Math.round(minutes)} min ago`;
	const hours = minutes / 60;
	if (hours < 24) return `${Math.round(hours)} h ago`;
	const days = hours / 24;
	if (days < 2) return 'yesterday';
	if (days < 14) return `${Math.round(days)} days ago`;
	return `${Math.round(days / 7)} weeks ago`;
}

/** Readable text for the adapters' commit messages. */
export function revisionText(message: string): string {
	if (/^Create ticket /.test(message)) return 'Created';
	if (/^Enrich ticket /.test(message)) return 'Rewritten by AI';
	if (/^Archive ticket /.test(message)) return 'Archived';
	if (/^Restore ticket /.test(message)) return 'Restored an earlier version';
	const moved = /^Transition ticket \S+ to (\S+)$/.exec(message);
	if (moved?.[1]) return `Moved to ${statusName(moved[1])}`;
	if (/^Update ticket /.test(message)) return 'Edited';
	return message;
}

const isEnrich = (revision: TicketRevision | undefined, id: string): boolean =>
	revision?.message === `Enrich ticket ${id}`;

/** Every label stacked in one cell so the box is as wide as the longest and never moves when the value changes. */
const stacked = (labels: string[], current: string) =>
	html`<span class="stack">${[...new Set([...labels, current])].map(
		(label) =>
			html`<span aria-hidden=${label === current ? 'false' : 'true'} class=${label === current ? '' : 'ghost'}>${label}</span>`,
	)}</span>`;

@customElement('ay-ticket-detail')
export class AyTicketDetail extends LitElement {
	static styles = [
		tokens,
		css`
			:host {
				display: block;
				min-width: 0;
			}

			.panel {
				container: detail / inline-size;
			}

			/* A narrow pane keeps the actions on one line: the secondary ones become icons with a tooltip. */
			@container detail (max-width: 600px) {
				.dact > .btn.handoff {
					flex: none;
					width: var(--_ctl);
					padding: 0;
				}

				.dact > .btn.handoff .lbl {
					display: none;
				}
			}

			:host([docked]) {
				display: flex;
				flex-direction: column;
				height: 100%;
				min-height: 0;
			}

			.backdrop {
				position: fixed;
				inset: 0;
				z-index: 40;
				background: rgb(0 0 0 / 0.32);
			}

			.panel {
				position: relative;
				display: flex;
				flex-direction: column;
				min-height: 0;
				min-width: 0;
				background: var(--_surface);
				color: var(--_text);
				font-size: 0.875rem;
				line-height: 1.45;
			}

			:host([docked]) .panel {
				flex: 1;
				height: 100%;
			}

			.panel.drawer {
				position: fixed;
				inset: 0 0 0 auto;
				z-index: 41;
				width: min(560px, 92vw);
				border-left: 1px solid var(--_border);
				box-shadow: var(--_shadow-pop);
			}

			.dh {
				flex: none;
				display: flex;
				align-items: center;
				gap: 6px;
				padding: 10px 10px 6px 18px;
			}

			.crumb {
				display: flex;
				align-items: center;
				gap: 6px;
				min-width: 0;
				font-size: 0.8125rem;
				color: var(--_text-muted);
			}

			.crumb .name {
				overflow: hidden;
				text-overflow: ellipsis;
				white-space: nowrap;
			}

			.crumb b {
				color: var(--_text);
				font-weight: 600;
				font-variant-numeric: tabular-nums;
			}

			.tag {
				font-size: 0.6875rem;
				color: var(--_text-muted);
				border: 1px dashed var(--_border);
				border-radius: 4px;
				padding: 0 4px;
			}

			.sp {
				flex: 1;
			}

			.back {
				display: none;
			}

			.btn.ghost:not(:disabled):hover {
				background: var(--_surface-raised);
			}

			.btn.danger {
				color: var(--_danger);
			}

			.sdot {
				width: 8px;
				height: 8px;
				border-radius: 50%;
				flex: none;
				background: var(--dot, var(--_status-todo));
			}

			.stack {
				display: inline-grid;
				text-align: left;
			}

			.stack > span {
				grid-area: 1 / 1;
			}

			.stack > .ghost {
				visibility: hidden;
			}

			.dt {
				flex: none;
				padding: 2px 18px 10px;
			}

			h2 {
				margin: 0;
				font-weight: 600;
				font-size: 1.125rem;
				line-height: 1.3;
				font-family: var(--_font-head);
				letter-spacing: -0.01em;
				overflow-wrap: anywhere;
			}

			.edit-t {
				width: 100%;
				font-weight: 600;
				font-size: 1.125rem;
				line-height: 1.3;
				font-family: var(--_font-head);
			}

			.dact {
				flex: none;
				display: flex;
				flex-wrap: wrap;
				align-items: center;
				gap: 8px;
				padding: 0 18px 12px;
			}

			.split {
				display: inline-flex;
			}

			.why {
				flex: none;
				margin: -4px 18px 10px;
				font-size: 0.8125rem;
				color: var(--_text-muted);
			}

			.split > .btn:first-child {
				border-radius: var(--_radius) 0 0 var(--_radius);
			}

			.split > .btn:last-child {
				width: 30px;
				padding: 0;
				border-radius: 0 var(--_radius) var(--_radius) 0;
				border-left: 1px solid color-mix(in srgb, var(--_accent-contrast) 35%, transparent);
			}

			.spin {
				width: 16px;
				height: 16px;
				flex: none;
				border-radius: 50%;
				border: 2px solid currentColor;
				border-right-color: transparent;
				animation: spin 0.8s linear infinite;
			}

			@keyframes spin {
				to {
					transform: rotate(1turn);
				}
			}

			.dtabs {
				flex: none;
				display: flex;
				gap: 2px;
				padding: 0 12px;
				border-bottom: 1px solid var(--_border);
				overflow-x: auto;
			}

			.dtabs button {
				display: inline-flex;
				align-items: center;
				gap: 6px;
				height: 36px;
				padding: 0 10px;
				font-size: 0.84375rem;
				color: var(--_text-muted);
				border-bottom: 2px solid transparent;
				white-space: nowrap;
			}

			.dtabs button:hover {
				color: var(--_text);
			}

			.dtabs button[aria-selected='true'] {
				color: var(--_text);
				border-bottom-color: var(--_accent);
				font-weight: 600;
			}

			.tl {
				display: inline-grid;
			}

			.tl::after {
				content: attr(data-label);
				font-weight: 600;
				visibility: hidden;
				height: 0;
				overflow: hidden;
			}

			.dtabs .c {
				min-width: 1ch;
				font-weight: 400;
				color: var(--_text-muted);
				font-variant-numeric: tabular-nums;
			}

			.dbody {
				flex: 1;
				min-height: 0;
				overflow: auto;
				padding: 14px 18px 18px;
			}

			.banner {
				display: flex;
				flex-wrap: wrap;
				align-items: center;
				gap: 8px 10px;
				margin: 0 0 12px;
				padding: 8px 10px 8px 12px;
				border-radius: 8px;
				border: 1px solid color-mix(in srgb, var(--_warn) 45%, var(--_border));
				background: color-mix(in srgb, var(--_warn) 9%, var(--_surface));
				font-size: 0.8125rem;
			}

			.banner .msg {
				flex: 1 1 12rem;
				min-width: 0;
			}

			.banner.ok {
				border-color: color-mix(in srgb, var(--_accent) 45%, var(--_border));
				background: color-mix(in srgb, var(--_accent) 8%, var(--_surface));
			}

			.banner.error {
				border-color: color-mix(in srgb, var(--_danger) 45%, var(--_border));
				background: color-mix(in srgb, var(--_danger) 8%, var(--_surface));
			}

			.nb {
				display: inline-flex;
				align-items: center;
				height: 20px;
				padding: 0 6px;
				border: 1px dashed var(--_warn);
				color: var(--_warn);
				border-radius: 5px;
				font-size: 0.71875rem;
				font-weight: 500;
				white-space: nowrap;
				flex: none;
			}

			.md-body {
				font-size: 0.875rem;
				line-height: 1.6;
				overflow-wrap: anywhere;
			}

			.md-body h3,
			.md-body h4 {
				font-weight: 600;
				font-size: 0.90625rem;
				line-height: 1.3;
				font-family: var(--_font-head);
				margin: 14px 0 4px;
			}

			.md-body > :first-child {
				margin-top: 0;
			}

			.md-body p,
			.md-body ul,
			.md-body ol,
			.md-body blockquote {
				margin: 0 0 8px;
			}

			.md-body ul,
			.md-body ol {
				padding-left: 20px;
			}

			.md-body li {
				margin: 2px 0;
			}

			.md-body li > ul,
			.md-body li > ol {
				margin: 2px 0 0;
			}

			.md-body code {
				font: 0.78125rem var(--_font-mono);
				background: var(--_surface-raised);
				padding: 1px 4px;
				border-radius: 4px;
			}

			.md-body pre {
				font: 0.78125rem / 1.5 var(--_font-mono);
				background: var(--_surface-raised);
				border-radius: 8px;
				padding: 10px 12px;
				margin: 0 0 8px;
				overflow-x: auto;
			}

			.md-body pre code {
				background: none;
				padding: 0;
			}

			.md-body blockquote {
				border-left: 3px solid var(--_border);
				padding-left: 10px;
				color: var(--_text-muted);
			}

			.md-body hr {
				border: 0;
				border-top: 1px solid var(--_border);
				margin: 12px 0;
			}

			.md-body a,
			.kv a {
				color: var(--_accent);
				text-underline-offset: 0.15em;
			}

			.muted {
				color: var(--_text-muted);
			}

			.kv {
				display: grid;
				grid-template-columns: max-content 1fr;
				gap: 6px 16px;
				margin: 16px 0 0;
				padding-top: 14px;
				border-top: 1px solid var(--_border);
				font-size: 0.8125rem;
			}

			.kv dt {
				color: var(--_text-muted);
			}

			.kv dd {
				margin: 0;
				min-width: 0;
				overflow-wrap: anywhere;
			}

			.edit-d {
				width: 100%;
				min-height: 260px;
				padding: 10px;
				font: 0.8125rem / 1.55 var(--_font-mono);
				resize: vertical;
			}

			.ptools {
				display: flex;
				align-items: center;
				gap: 8px;
				margin: 0 0 10px;
				font-size: 0.78125rem;
				color: var(--_text-muted);
			}

			.prompt {
				white-space: pre-wrap;
				font: 0.78125rem / 1.55 var(--_font-mono);
				background: var(--_surface-raised);
				border-radius: 8px;
				padding: 12px;
				margin: 0;
				overflow-wrap: anywhere;
				min-height: 8rem;
			}

			.media {
				display: grid;
				grid-template-columns: 1fr 1fr;
				gap: 12px;
			}

			.mcol h4 {
				display: flex;
				align-items: center;
				gap: 6px;
				margin: 0 0 8px;
				font-size: 0.8125rem;
				font-weight: 600;
			}

			.mcol h4 .muted {
				font-weight: 400;
				font-variant-numeric: tabular-nums;
			}

			.other {
				margin-top: 12px;
			}

			.other .figs {
				display: grid;
				grid-template-columns: 1fr 1fr;
				gap: 0 12px;
			}

			figure {
				margin: 0 0 8px;
				border: 1px solid var(--_border);
				border-radius: 8px;
				overflow: hidden;
				background: var(--_surface-raised);
			}

			figure img,
			figure video {
				display: block;
				width: 100%;
				aspect-ratio: 16 / 10;
				object-fit: contain;
				background: var(--_surface-raised);
			}

			figcaption {
				font-size: 0.75rem;
				color: var(--_text-muted);
				padding: 5px 8px;
				background: var(--_surface);
			}

			.none {
				font-size: 0.8125rem;
				color: var(--_text-muted);
				padding: 18px 10px;
				text-align: center;
				border: 1px dashed var(--_border);
				border-radius: 8px;
			}

			.upl {
				display: flex;
				flex-wrap: wrap;
				align-items: center;
				gap: 8px;
				margin-top: 12px;
				font-size: 0.8125rem;
				color: var(--_text-muted);
			}

			.media-note {
				margin: 0;
			}

			.upload-error {
				flex-basis: 100%;
				color: var(--_danger);
			}

			.hist {
				list-style: none;
				margin: 0;
				padding: 0;
			}

			.hist li {
				display: grid;
				grid-template-columns: 18px minmax(0, 1fr) auto;
				gap: 4px 10px;
				padding: 10px 0;
				border-bottom: 1px solid var(--_border);
				font-size: 0.84375rem;
				align-items: start;
			}

			.hist .dot {
				width: 9px;
				height: 9px;
				margin-top: 5px;
				border-radius: 50%;
				background: var(--_text-muted);
			}

			.hist .ai .dot {
				background: var(--_accent);
			}

			.hist .when {
				font-size: 0.78125rem;
				color: var(--_text-muted);
			}

			.hist .acts {
				display: flex;
				gap: 6px;
			}

			.diff {
				grid-column: 2 / -1;
				font-size: 0.78125rem;
				line-height: 1.5;
				border: 1px solid var(--_border);
				border-radius: 8px;
				overflow: hidden;
			}

			.diff div {
				padding: 6px 10px;
				white-space: pre-wrap;
				overflow-wrap: anywhere;
			}

			.diff .del {
				background: color-mix(in srgb, var(--_danger) 10%, transparent);
			}

			.diff .add {
				background: color-mix(in srgb, var(--_status-done) 12%, transparent);
			}

			.diff .lbl {
				padding-bottom: 0;
				font-weight: 600;
				font-size: 0.71875rem;
				color: var(--_text-muted);
			}

			.empty {
				max-width: 440px;
				margin: 40px auto;
				text-align: center;
			}

			.empty h3 {
				margin: 0 0 6px;
				font-weight: 600;
				font-size: 1rem;
				line-height: 1.3;
				font-family: var(--_font-head);
			}

			.empty p {
				margin: 0 0 14px;
				color: var(--_text-muted);
			}


			@media (pointer: coarse) {
				.split > .btn:last-child {
					width: var(--_ctl);
				}

				.dtabs button {
					height: var(--_ctl);
				}
			}

			@media (max-width: 699px) {
				.panel.drawer {
					width: 100%;
					border-left: 0;
				}

				.back {
					display: inline-flex;
				}

				.closex,
				.crumb .tag,
				.dact .lbl {
					display: none;
				}

				.dh {
					gap: 2px;
					padding: 8px 8px 4px 6px;
				}

				.dact > .btn.handoff {
					flex: none;
					width: var(--_ctl);
					padding: 0;
				}

				.dt {
					padding: 2px 14px 8px;
				}

				.dbody {
					padding: 12px 14px 16px;
				}

				.dact {
					order: 10;
					margin: 0;
					padding: 10px 12px max(10px, env(safe-area-inset-bottom));
					border-top: 1px solid var(--_border);
					background: var(--_surface);
				}

				.dact .split {
					flex: 1;
					min-width: 0;
				}

				.dact .split > .btn:first-child {
					flex: 1;
					min-width: 0;
				}


				.media {
					grid-template-columns: 1fr;
				}
			}

			@media (max-width: 699px) and (pointer: coarse) {
				.copylink,
				.status .chev {
					display: none;
				}
			}

			@media (prefers-reduced-motion: reduce) {
				.spin {
					animation-duration: 2.4s;
				}
			}
		`,
	];

	@property({ attribute: false }) ticket!: TicketWithProject;
	@property({ attribute: false }) client!: TicketsClient;
	@property({ attribute: false }) meta?: TicketsMeta;

	/** The parent lays the pane out and sizes it; without it the element is its own drawer over the page. */
	@property({ type: Boolean, reflect: true }) docked = false;

	@state() private tab: Tab = 'details';
	@state() private editing = false;
	@state() private revisions?: TicketRevision[];
	@state() private prompt?: string;
	@state() private promptError = '';
	@state() private enrichingKey = '';
	@state() private enrichError = '';
	@state() private folderRewritten = false;
	@state() private dismissedRewrite = '';
	@state() private terminalId = localStorage.getItem(TERMINAL_KEY) ?? '';
	@state() private uploading = '';
	@state() private uploadError = '';
	@state() private diffOpen = '';
	@state() private diff?: { from: TicketWithProject; to: TicketWithProject };
	@state() private launching = false;
	private revisionsRequest = 0;

	/** The host's Escape handling leaves an open edit alone. */
	get isEditing(): boolean {
		return this.editing;
	}

	private readonly onKeydown = (event: KeyboardEvent) => {
		if (event.key !== 'Escape' || event.defaultPrevented) return;
		const path = event.composedPath();
		if (path.some((node) => node instanceof HTMLDialogElement && node.open)) return;
		if (this.editing) {
			this.stashDraft();
			this.editing = false;
			return;
		}
		// Escape in a field elsewhere (the list's search) belongs to that field.
		if (path.some((node) => node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement)) return;
		this.close();
	};

	connectedCallback(): void {
		super.connectedCallback();
		document.addEventListener('keydown', this.onKeydown);
		if (!TABS.some((tab) => tab.id === this.tab)) this.tab = 'details';
	}

	disconnectedCallback(): void {
		super.disconnectedCallback();
		document.removeEventListener('keydown', this.onKeydown);
	}

	/** Docked, the element stays mounted across ticket switches: reset per-ticket state and reload. */
	willUpdate(changed: Map<string, unknown>): void {
		if (!changed.has('ticket')) return;
		const previous = changed.get('ticket') as TicketWithProject | undefined;
		const switched = !previous || this.keyOf(previous) !== this.keyOf(this.ticket);
		if (switched) {
			if (previous) this.stashDraft(previous);
			this.editing = false;
			this.tab = 'details';
			this.revisions = undefined;
			this.prompt = undefined;
			this.promptError = '';
			this.enrichError = '';
			this.folderRewritten = false;
			this.uploadError = '';
			this.diffOpen = '';
			this.diff = undefined;
			void this.loadRevisions();
		} else if (previous && previous.updated !== this.ticket.updated) {
			void this.loadRevisions();
			if (this.tab === 'prompt') void this.loadPrompt();
		}
	}

	private keyOf(ticket: TicketWithProject): string {
		return `${ticketProjectKey(ticket)}/${ticket.id}`;
	}

	private get enriching(): boolean {
		return this.enrichingKey === this.key;
	}

	private get key(): string {
		return this.keyOf(this.ticket);
	}

	private get project(): ProjectMeta | undefined {
		const key = ticketProjectKey(this.ticket);
		return this.meta?.projects.find((project) => (project.id ?? project.name) === key);
	}

	/** Git stores keep revisions; folder stores keep none, so history, restore and undo do not exist there. */
	private get keepsHistory(): boolean {
		return this.project?.location.kind === 'git';
	}

	private get terminals(): { id: string; label: string }[] {
		return this.meta?.terminals ?? [];
	}

	/** Read on every render and launch: a row's launch button writes the same key while this pane stays mounted. */
	private get terminal(): { id: string; label: string } | undefined {
		const id = localStorage.getItem(TERMINAL_KEY) ?? this.terminalId;
		return this.terminals.find((terminal) => terminal.id === id) ?? this.terminals[0];
	}

	private async loadRevisions(): Promise<void> {
		const key = this.key;
		const request = ++this.revisionsRequest;
		const revisions = await this.client.revisions(ticketProjectKey(this.ticket), this.ticket.id).catch(() => []);
		if (key === this.key && request === this.revisionsRequest) this.revisions = revisions;
	}

	private async loadPrompt(): Promise<void> {
		const key = this.key;
		this.promptError = '';
		try {
			const prompt = await this.client.prompt(ticketProjectKey(this.ticket), this.ticket.id);
			if (key === this.key) this.prompt = prompt;
		} catch (error) {
			if (key === this.key) this.promptError = error instanceof Error ? error.message : 'Could not load the prompt';
		}
	}

	private close(): void {
		this.dispatchEvent(new CustomEvent('ay-close', { bubbles: true, composed: true }));
	}

	private changed(ticket: TicketWithProject): void {
		if (this.keyOf(ticket) === this.key) this.ticket = ticket;
		this.dispatchEvent(new CustomEvent('ay-changed', { detail: { ticket }, bubbles: true, composed: true }));
	}

	private notify(message: string, action?: NotifyDetail['action']): void {
		const detail: NotifyDetail = action ? { message, action } : { message };
		this.dispatchEvent(new CustomEvent<NotifyDetail>('ay-notify', { detail, bubbles: true, composed: true }));
	}

	private async attempt(work: () => Promise<void>): Promise<void> {
		try {
			await work();
		} catch (error) {
			this.notify(error instanceof Error ? error.message : 'That did not work. Try again.');
		}
	}

	private selectTab(tab: Tab): void {
		this.tab = tab;
		if (tab === 'prompt' && this.prompt === undefined) void this.loadPrompt();
	}

	private onTabKey(event: KeyboardEvent): void {
		if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
		const index = TABS.findIndex((tab) => tab.id === this.tab);
		const next = TABS[(index + (event.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
		if (!next) return;
		this.selectTab(next.id);
		void this.updateComplete.then(() =>
			this.renderRoot.querySelector<HTMLElement>(`[role=tab][data-tab=${next.id}]`)?.focus(),
		);
	}

	private openMenu(event: Event, selector: string): void {
		const menu = this.renderRoot.querySelector<AyMenu>(selector);
		void menu?.show(event.currentTarget as HTMLElement);
	}

	private get ticketUrl(): string | undefined {
		if (!this.ticket.projectId || !this.meta) return undefined;
		return new URL(
			`/${encodeURIComponent(this.ticket.projectId)}?ticket=${encodeURIComponent(this.ticket.id)}`,
			new URL(this.meta.apiBase, location.href),
		).href;
	}

	/** A blocked clipboard says so in words instead of the browser's DOMException text. */
	private async writeClipboard(text: string): Promise<void> {
		try {
			await navigator.clipboard.writeText(text);
		} catch {
			throw new Error('Could not copy: the browser blocked clipboard access. Focus the page and try again.');
		}
	}

	private async copyLink(): Promise<void> {
		const url = this.ticketUrl;
		if (!url) return;
		await this.attempt(async () => {
			await this.writeClipboard(url);
			this.notify(`Link to #${this.ticket.id} copied.`);
		});
	}

	private async copyPrompt(): Promise<void> {
		const { id, status } = this.ticket;
		await this.attempt(async () => {
			const prompt = this.prompt ?? (await this.client.prompt(ticketProjectKey(this.ticket), id));
			await this.writeClipboard(prompt);
			this.notify(`Prompt for #${id} copied. The ticket stays in ${statusName(status)}.`);
		});
	}

	private async launch(): Promise<void> {
		const terminal = this.terminal;
		if (!terminal || this.launching) return;
		const ticket = this.ticket;
		this.launching = true;
		await this.attempt(async () => {
			await this.client.launch(ticketProjectKey(ticket), ticket.id, terminal.id);
			const moved = ticket.status !== 'in_progress' && (this.meta?.statuses.includes('in_progress') ?? false);
			this.changed(moved ? { ...ticket, status: 'in_progress' } : ticket);
			this.notify(`Launched #${ticket.id} in ${terminal.label}${moved ? '. It moved to In progress' : ''}.`);
		});
		this.launching = false;
	}

	private chooseTerminal(id: string): void {
		this.terminalId = id;
		localStorage.setItem(TERMINAL_KEY, id);
	}

	private async enrich(): Promise<void> {
		if (this.enriching) return;
		const ticket = this.ticket;
		const key = this.key;
		this.enrichingKey = key;
		this.enrichError = '';
		try {
			const updated = await this.client.enrich(ticketProjectKey(ticket), ticket.id);
			this.changed(updated);
			if (key === this.key) {
				this.folderRewritten = !this.keepsHistory;
				this.dismissedRewrite = '';
				await this.loadRevisions();
			}
		} catch (error) {
			if (key === this.key) this.enrichError = error instanceof Error ? error.message : 'The AI rewrite failed';
		} finally {
			if (this.enrichingKey === key) this.enrichingKey = '';
		}
	}

	private async undoRewrite(before: TicketRevision): Promise<void> {
		const ticket = this.ticket;
		await this.attempt(async () => {
			const restored = await this.client.restore(ticketProjectKey(ticket), ticket.id, before.ref);
			this.changed(restored);
			this.notify('AI rewrite undone. The previous title and description are back.');
		});
	}

	private async setStatus(status: string): Promise<void> {
		const ticket = this.ticket;
		const previous = ticket.status;
		if (status === previous) return;
		const project = ticketProjectKey(ticket);
		const { client } = this;
		await this.attempt(async () => {
			this.changed(await client.patch(project, ticket.id, { status }));
			this.notify(`#${ticket.id} moved to ${statusName(status)}.`, {
				label: 'Undo',
				run: () => client.patch(project, ticket.id, { status: previous }).then((back) => this.changed(back)),
			});
		});
	}

	private async setArchived(archived: boolean): Promise<void> {
		const ticket = this.ticket;
		const project = ticketProjectKey(ticket);
		const { client } = this;
		await this.attempt(async () => {
			this.changed(await client.patch(project, ticket.id, { archived }));
			// The Unarchive button just pressed is gone; focus moves to the menu that holds the opposite action.
			void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>('.more-btn')?.focus());
			if (archived) {
				this.notify(`#${ticket.id} archived.`, {
					label: 'Undo',
					run: () => client.patch(project, ticket.id, { archived: false }).then((back) => this.changed(back)),
				});
			} else {
				this.notify(`#${ticket.id} is back in ${ticket.status === 'done' ? 'Done' : 'Open'}.`);
			}
		});
	}

	private async restore(revision: TicketRevision): Promise<void> {
		const ticket = this.ticket;
		const head = this.revisions?.[0];
		const project = ticketProjectKey(ticket);
		const { client } = this;
		await this.attempt(async () => {
			this.changed(await client.restore(project, ticket.id, revision.ref));
			this.notify(
				`#${ticket.id} restored to ${absoluteTime(revision.at)}.`,
				head
					? {
							label: 'Undo',
							run: () => client.restore(project, ticket.id, head.ref).then((back) => this.changed(back)),
						}
					: undefined,
			);
		});
	}

	private async toggleDiff(index: number): Promise<void> {
		const revision = this.revisions?.[index];
		const before = this.revisions?.[index + 1];
		if (!revision || !before) return;
		if (this.diffOpen === revision.ref) {
			this.diffOpen = '';
			return;
		}
		const key = this.key;
		const project = ticketProjectKey(this.ticket);
		await this.attempt(async () => {
			const [from, to] = await Promise.all([
				this.client.revision(project, this.ticket.id, before.ref),
				this.client.revision(project, this.ticket.id, revision.ref),
			]);
			if (key !== this.key) return;
			this.diff = { from, to };
			this.diffOpen = revision.ref;
		});
	}

	/** Unsaved title and description edits survive Escape and switching tickets; Cancel discards them. */
	private stashDraft(ticket: TicketWithProject = this.ticket): void {
		if (!this.editing) return;
		const title = this.renderRoot.querySelector<HTMLInputElement>('.edit-t')?.value ?? ticket.title;
		const description = this.renderRoot.querySelector<HTMLTextAreaElement>('.edit-d')?.value ?? ticket.description;
		if (title === ticket.title && description === ticket.description) return;
		drafts.set(this.keyOf(ticket), { title, description });
		this.notify(`Your unsaved changes to #${ticket.id} are kept. Choose Edit to carry on.`);
	}

	private get draft(): Draft | undefined {
		return drafts.get(this.keyOf(this.ticket));
	}

	private startEdit(): void {
		this.selectTab('details');
		this.editing = true;
		void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLInputElement>('.edit-t')?.focus());
	}

	private async saveEdit(): Promise<void> {
		const title = this.renderRoot.querySelector<HTMLInputElement>('.edit-t')?.value.trim() ?? '';
		const description = this.renderRoot.querySelector<HTMLTextAreaElement>('.edit-d')?.value ?? '';
		if (!title) {
			this.renderRoot.querySelector<HTMLInputElement>('.edit-t')?.focus();
			return;
		}
		const ticket = this.ticket;
		await this.attempt(async () => {
			this.changed(await this.client.patch(ticketProjectKey(ticket), ticket.id, { title, description }));
			drafts.delete(this.keyOf(ticket));
			this.editing = false;
			this.notify('Changes saved.');
		});
	}

	private get mediaUploadAvailable(): boolean {
		return this.meta?.capabilities?.mediaUpload?.available === true;
	}

	private get mediaUploadReason(): string {
		const capability = this.meta?.capabilities?.mediaUpload;
		if (capability?.available === false) {
			if (capability.reason === 'local-mode')
				return 'Adding pictures and videos is off while the tickets app runs only on this computer.';
			if (capability.reason === 'not-configured') return "Adding pictures and videos isn't set up yet.";
		}
		return "Couldn't tell whether adding pictures and videos works here.";
	}

	private chooseMedia(kind: 'before' | 'after'): void {
		if (!this.mediaUploadAvailable || this.uploading) return;
		this.renderRoot.querySelector<HTMLInputElement>(`#media-${kind}`)?.click();
	}

	private async upload(event: Event, kind: 'before' | 'after'): Promise<void> {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file || !this.mediaUploadAvailable || this.uploading) return;
		this.uploading = kind;
		this.uploadError = '';
		try {
			this.changed(await this.client.attach(ticketProjectKey(this.ticket), this.ticket.id, file, kind));
		} catch (error) {
			this.uploadError = error instanceof Error ? error.message : 'Upload failed';
		} finally {
			this.uploading = '';
		}
	}

	render() {
		const panel = html`<div
			class="panel ${this.docked ? '' : 'drawer'}"
			role=${this.docked ? 'region' : 'dialog'}
			aria-modal=${this.docked ? nothing : 'true'}
			aria-label="Ticket ${this.ticket.id}"
		>
			${this.renderHead()} ${this.renderTitle()} ${this.renderActions()} ${this.renderTabs()}
			<div class="dbody" role="tabpanel" aria-label=${TABS.find((tab) => tab.id === this.tab)?.label ?? ''}>
				${this.renderBody()}
			</div>
		</div>`;
		if (this.docked) return panel;
		return html`<div class="backdrop" @click=${this.close}></div>
			${panel}`;
	}

	private renderHead() {
		const { ticket } = this;
		const statuses = this.meta?.statuses ?? [ticket.status];
		const statusItems: MenuItem[] = statuses.map((status) => ({
			value: status,
			label: statusName(status),
			checked: status === ticket.status,
		}));
		// Copy link and Copy prompt are buttons in view; the menu keeps what is easy to press by mistake.
		const moreItems: MenuItem[] = [
			ticket.archived
				? { value: 'unarchive', label: 'Unarchive' }
				: { value: 'archive', label: 'Archive', danger: true },
		];
		return html`<div class="dh">
			<button class="btn icon ghost back" aria-label="Back to the list" @click=${this.close}>${icon('chevLeft')}</button>
			<div class="crumb">
				<span class="name">${ticket.project}</span><b>#${ticket.id}</b>
				${ticket.archived ? html`<span class="tag">Archived</span>` : nothing}
			</div>
			<button class="btn icon ghost copylink" aria-label="Copy link to this ticket" ?disabled=${!this.ticketUrl} @click=${this.copyLink}>
				${icon('link')}
			</button>
			<span class="sp"></span>
			${
				this.editing
					? nothing
					: html`<button class="btn icon ghost" aria-label="Edit title and description" @click=${this.startEdit}>
						${icon('edit')}
					</button>`
			}
			<button
				class="btn status"
				aria-label="Status"
				aria-haspopup="menu"
				aria-expanded="false"
				@click=${(event: Event) => this.openMenu(event, '#status-menu')}
			>
				<span class="sdot" style=${statusDot(ticket.status)}></span>
				${stacked(statuses.map(statusName), statusName(ticket.status))} <span class="chev">${icon('chev')}</span>
			</button>
			<ay-menu
				id="status-menu"
				heading="Status"
				sheet
				.items=${statusItems}
				@ay-pick=${(event: CustomEvent<{ value: string }>) => void this.setStatus(event.detail.value)}
			></ay-menu>
			<button
				class="btn icon ghost more-btn"
				aria-label="More actions"
				aria-haspopup="menu"
				aria-expanded="false"
				@click=${(event: Event) => this.openMenu(event, '#more-menu')}
			>
				${icon('more')}
			</button>
			<ay-menu
				id="more-menu"
				sheet
				.items=${moreItems}
				@ay-pick=${(event: CustomEvent<{ value: string }>) => {
					const { value } = event.detail;
					if (value === 'archive') void this.setArchived(true);
					else if (value === 'unarchive') void this.setArchived(false);
				}}
			></ay-menu>
			<button class="btn icon ghost closex" aria-label="Close details" @click=${this.close}>${icon('x')}</button>
		</div>`;
	}

	private renderTitle() {
		return html`<div class="dt">
			${
				this.editing
					? html`<input
						class="edit-t"
						name="title"
						aria-label="Title"
						required
						.value=${this.draft?.title ?? this.ticket.title}
						@keydown=${(event: KeyboardEvent) => {
							if (event.key === 'Enter') void this.saveEdit();
						}}
					/>`
					: html`<h2>${this.ticket.title}</h2>`
			}
		</div>`;
	}

	private renderActions() {
		if (this.editing) {
			return html`<div class="dact">
				<button class="btn btn-primary" @click=${this.saveEdit}>Save changes</button>
				<button class="btn" @click=${() => {
					drafts.delete(this.keyOf(this.ticket));
					this.editing = false;
				}}>Cancel</button>
			</div>`;
		}
		const unavailable = !!this.project?.unavailable;
		// Busy states are aria-busy, not disabled: disabling the focused button would drop keyboard focus to the page.
		const launchBlocked = unavailable || this.ticket.archived || !this.terminal;
		const terminalLabels = this.terminals.map((terminal) => `Launch in ${terminal.label}`);
		const terminalItems: MenuItem[] = this.terminals.map((terminal) => ({
			value: terminal.id,
			label: terminal.label,
			checked: terminal.id === this.terminal?.id,
		}));
		const noProvider = (this.meta?.enrichProviders.length ?? 1) === 0;
		const reasons = [
			unavailable
				? `Can't find the ${this.ticket.project} tickets (${plainReason(this.project?.unavailable ?? '')}), so Launch, Copy prompt and Improve with AI are off.`
				: '',
			!unavailable && this.terminals.length === 0 && this.meta ? 'No terminal is set up, so Launch is off.' : '',
			!unavailable && noProvider ? 'No AI service is set up, so Improve with AI is off.' : '',
		].filter(Boolean);
		return html`${reasons.length ? html`<p class="why">${reasons.join(' ')}</p>` : nothing}<div class="dact">
			<span class="split">
				<button
					class="btn btn-primary"
					?disabled=${launchBlocked}
					aria-busy=${this.launching ? 'true' : 'false'}
					@click=${this.launch}
				>
					${icon('play')} ${stacked(terminalLabels, `Launch in ${this.terminal?.label ?? 'a terminal'}`)}
				</button>
				<button
					class="btn btn-primary"
					aria-label="Choose terminal"
					aria-haspopup="menu"
					aria-expanded="false"
					?disabled=${launchBlocked}
					@click=${(event: Event) => this.openMenu(event, '#terminal-menu')}
				>
					${icon('chev')}
				</button>
			</span>
			<ay-menu
				id="terminal-menu"
				heading="Launch in (remembered)"
				sheet
				.items=${terminalItems}
				@ay-pick=${(event: CustomEvent<{ value: string }>) => this.chooseTerminal(event.detail.value)}
			></ay-menu>
			<button class="btn handoff" aria-label="Copy prompt" ?disabled=${unavailable} @click=${this.copyPrompt}>
				${icon('copy')}<span class="lbl">Copy prompt</span>
			</button>
			<button
				class="btn handoff"
				?disabled=${unavailable || noProvider || this.ticket.archived}
				aria-label="Improve with AI"
				aria-busy=${this.enriching ? 'true' : 'false'}
				@click=${this.enrich}
			>
				${this.enriching ? html`<span class="spin" aria-hidden="true"></span>` : icon('sparkle')}<span class="lbl">Improve with AI</span>
			</button>
		</div>`;
	}

	private renderTabs() {
		const counts: Record<Tab, number | undefined> = {
			details: undefined,
			prompt: undefined,
			media: this.ticket.attachments.length,
			history: this.keepsHistory ? this.revisions?.length : 0,
		};
		return html`<div class="dtabs" role="tablist" aria-label="Ticket sections" @keydown=${this.onTabKey}>
			${TABS.map(
				(tab) => html`<button
					role="tab"
					data-tab=${tab.id}
					aria-selected=${tab.id === this.tab ? 'true' : 'false'}
					tabindex=${tab.id === this.tab ? '0' : '-1'}
					@click=${() => this.selectTab(tab.id)}
				>
					<span class="tl" data-label=${tab.label}>${tab.label}</span>
					${tab.id === 'media' || tab.id === 'history' ? html`<span class="c">${counts[tab.id] ?? ''}</span>` : nothing}
				</button>`,
			)}
		</div>`;
	}

	private renderBody() {
		if (this.editing) {
			return html`<textarea
				class="edit-d"
				name="description"
				aria-label="Description (markdown)"
				.value=${this.draft?.description ?? this.ticket.description}
				@keydown=${(event: KeyboardEvent) => {
					if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) void this.saveEdit();
				}}
			></textarea>`;
		}
		if (this.tab === 'prompt') return this.renderPrompt();
		if (this.tab === 'media') return this.renderMedia();
		if (this.tab === 'history') return this.renderHistory();
		return this.renderDetails();
	}

	private renderRewriteBanner() {
		if (this.enrichError) {
			return html`<div class="banner error" role="alert">
				${icon('alert')}<span class="msg">The AI rewrite failed: ${this.enrichError}</span>
				<button class="btn" @click=${this.enrich}>Try again</button>
				<button class="btn icon ghost" aria-label="Dismiss" @click=${() => {
					this.enrichError = '';
				}}>${icon('x')}</button>
			</div>`;
		}
		if (this.folderRewritten) {
			return html`<div class="banner ok">
				${icon('sparkle')}<span class="msg">AI rewrote the title and description. This project doesn't keep earlier versions, so the rewrite can't be undone.</span>
				<button class="btn icon ghost" aria-label="Dismiss" @click=${() => {
					this.folderRewritten = false;
				}}>${icon('x')}</button>
			</div>`;
		}
		const [head, before] = this.revisions ?? [];
		if (
			!this.keepsHistory ||
			!head ||
			!before ||
			!isEnrich(head, this.ticket.id) ||
			this.dismissedRewrite === head.ref
		) {
			return nothing;
		}
		return html`<div class="banner ok">
			${icon('sparkle')}<span class="msg">AI rewrote the title and description ${relativeTime(head.at)}.</span>
			<button class="btn" @click=${() => {
				this.selectTab('history');
				void this.toggleDiff(0);
			}}>Show changes</button>
			<button class="btn" @click=${() => this.undoRewrite(before)}>${icon('undo')}Undo rewrite</button>
			<button class="btn icon ghost" aria-label="Dismiss" @click=${() => {
				this.dismissedRewrite = head.ref;
			}}>${icon('x')}</button>
		</div>`;
	}

	private renderDetails() {
		const { ticket } = this;
		const source = incidentSource(ticket.incidentProvenance, ticket.projectId);
		const changedAt = ticket.updated ?? ticket.created;
		const blocks = parseMarkdown(ticket.description);
		return html`
			${
				ticket.archived
					? html`<div class="banner">
						${icon('archive')}<span class="msg">Archived: hidden from Open and Done. Launch and Improve with AI are off until you unarchive it.</span>
						<button class="btn" @click=${() => this.setArchived(false)}>Unarchive</button>
					</div>`
					: nothing
			}
			${this.renderRewriteBanner()}
			<div class="md-body">${blocks.length ? blocks.map((block) => this.renderBlock(block)) : html`<p class="muted">No description yet.</p>`}</div>
			<dl class="kv">
				<dt>Project</dt>
				<dd>${ticket.project}</dd>
				<dt>Saved in</dt>
				<dd>${this.keepsHistory ? 'A folder that keeps every earlier version' : this.project ? 'A folder that keeps only the latest version' : 'Unknown'}</dd>
				<dt>Created</dt>
				<dd>${absoluteTime(ticket.created)}, ${relativeTime(ticket.created)}</dd>
				<dt>Last change</dt>
				<dd>${absoluteTime(changedAt)}, ${relativeTime(changedAt)}</dd>
				${
					source.state === 'linked'
						? html`<dt>Source incident</dt>
							<dd><a href=${source.href} target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">Open in the incident hub</a></dd>`
						: source.state === 'unsupported'
							? html`<dt>Source incident</dt>
								<dd>Reference in an unsupported format</dd>`
							: nothing
				}
			</dl>
		`;
	}

	private renderInline(nodes: Inline[]): (TemplateResult | string)[] {
		return nodes.map((node) => {
			if (node.kind === 'text') return node.text;
			if (node.kind === 'code') return html`<code>${node.text}</code>`;
			if (node.kind === 'strong') return html`<strong>${this.renderInline(node.children)}</strong>`;
			if (node.kind === 'em') return html`<em>${this.renderInline(node.children)}</em>`;
			return html`<a href=${node.href} target="_blank" rel="noopener noreferrer">${this.renderInline(node.children)}</a>`;
		});
	}

	private renderBlock(block: Block): TemplateResult {
		switch (block.kind) {
			case 'heading':
				return block.level <= 2
					? html`<h3>${this.renderInline(block.children)}</h3>`
					: html`<h4>${this.renderInline(block.children)}</h4>`;
			case 'paragraph':
				return html`<p>${this.renderInline(block.children)}</p>`;
			case 'code':
				return html`<pre><code>${block.text}</code></pre>`;
			case 'quote':
				return html`<blockquote>${block.children.map((child) => this.renderBlock(child))}</blockquote>`;
			case 'rule':
				return html`<hr />`;
			case 'list': {
				const items = block.items.map(
					(item) =>
						html`<li>${this.renderInline(item.children)}${item.sublist ? this.renderBlock(item.sublist) : nothing}</li>`,
				);
				return block.ordered ? html`<ol>${items}</ol>` : html`<ul>${items}</ul>`;
			}
		}
	}

	private renderPrompt() {
		return html`<div class="ptools">
				<span>What the agent receives. Launch and Copy prompt both send exactly this.</span><span class="sp"></span>
				<button class="btn" ?disabled=${this.prompt === undefined} @click=${this.copyPrompt}>${icon('copy')}Copy</button>
			</div>
			${
				this.promptError
					? html`<div class="banner error" role="alert">
						${icon('alert')}<span class="msg">Could not load the prompt: ${this.promptError}</span>
						<button class="btn" @click=${this.loadPrompt}>Retry</button>
					</div>`
					: html`<pre class="prompt" aria-busy=${this.prompt === undefined ? 'true' : 'false'}>${this.prompt ?? ''}</pre>`
			}`;
	}

	private renderMedia() {
		const attachments = this.ticket.attachments;
		const column = (kind: 'before' | 'after' | 'other', label: string) => {
			const items = attachments.filter((attachment) => attachment.kind === kind);
			return html`<div class="mcol ${kind === 'other' ? 'other' : ''}">
				<h4>${label}<span class="muted">${items.length}</span></h4>
				${
					items.length
						? html`<div class="figs">${items.map(
								(attachment) => html`<figure>
									${
										!safeMediaUrl(attachment.url)
											? html`<span class="muted">This file's address isn't a web link, so it isn't shown.</span>`
											: attachment.type === 'video'
												? html`<video src=${safeMediaUrl(attachment.url)} controls preload="metadata"></video>`
												: html`<a href=${safeMediaUrl(attachment.url)} target="_blank" rel="noreferrer"
													><img src=${safeMediaUrl(attachment.url)} alt=${attachment.label ?? label} loading="lazy"
												/></a>`
									}
									<figcaption>${attachment.label ?? label}</figcaption>
								</figure>`,
							)}</div>`
						: html`<div class="none">No ${label.toLowerCase()} capture yet</div>`
				}
			</div>`;
		};
		const available = this.mediaUploadAvailable;
		return html`<div class="media">${column('before', 'Before')}${column('after', 'After')}</div>
			${attachments.some((attachment) => attachment.kind === 'other') ? column('other', 'Media') : nothing}
			<div class="upl">
				${(['before', 'after'] as const).map(
					(kind) => html`<button
							class="btn"
							type="button"
							aria-label="Add ${kind} media"
							aria-busy=${this.uploading === kind ? 'true' : 'false'}
							?disabled=${!available || this.uploading.length > 0}
							@click=${() => this.chooseMedia(kind)}
						>
							${this.uploading === kind ? html`<span class="spin" aria-hidden="true"></span>` : icon('upload')}Add ${kind}
						</button>
						${
							available
								? html`<input
									id=${`media-${kind}`}
									type="file"
									accept="image/*,video/*"
									hidden
									@change=${(event: Event) => this.upload(event, kind)}
								/>`
								: nothing
						}`,
				)}
				${available ? nothing : html`<p class="media-note">${this.mediaUploadReason}</p>`}
				${this.uploadError ? html`<div class="upload-error" role="status">${this.uploadError}</div>` : nothing}
			</div>`;
	}

	private renderHistory() {
		if (!this.keepsHistory) {
			return html`<div class="empty">
				<h3>No history for this project</h3>
				<p>This project saves tickets as plain files, which keep no earlier versions, so there is nothing to restore.</p>
			</div>`;
		}
		if (!this.revisions) return html`<p class="muted" aria-busy="true">Reading history…</p>`;
		if (!this.revisions.length) {
			return html`<div class="empty"><h3>No earlier versions yet</h3><p>Changes to this ticket will be listed here.</p></div>`;
		}
		return html`<ul class="hist">
			${this.revisions.map((revision, index) => {
				const ai = isEnrich(revision, this.ticket.id);
				const open = this.diffOpen === revision.ref && this.diff;
				return html`<li class=${ai ? 'ai' : ''}>
					<span class="dot"></span>
					<div>
						<div>${revisionText(revision.message)}</div>
						<div class="when">${absoluteTime(revision.at)}, ${relativeTime(revision.at)}</div>
					</div>
					<div class="acts">
						${
							ai && this.revisions?.[index + 1]
								? html`<button class="btn" aria-expanded=${open ? 'true' : 'false'} @click=${() => this.toggleDiff(index)}>
									${open ? 'Hide changes' : 'Show changes'}
								</button>`
								: nothing
						}
						${
							index === 0
								? html`<span class="when">Current</span>`
								: html`<button class="btn" @click=${() => this.restore(revision)}>Restore</button>`
						}
					</div>
					${
						open && this.diff
							? html`<div class="diff">
								<div class="lbl">Before</div>
								<div class="del">${this.diff.from.title}\n\n${this.diff.from.description}</div>
								<div class="lbl">After</div>
								<div class="add">${this.diff.to.title}\n\n${this.diff.to.description}</div>
							</div>`
							: nothing
					}
				</li>`;
			})}
		</ul>`;
	}
}
