import { css, html, LitElement, nothing, type PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import type { ProjectMeta, TicketsClient, TicketsMeta } from './client';
import { icon } from './icons';
import type { AyMenu, MenuItem } from './menu';
import { missingText } from './plain-reason';
import './menu';
import { tokens } from './theme';

const LAST_PROJECT_KEY = 'ay-tickets:last-project';
const projectId = (project: ProjectMeta): string => project.id ?? project.name;

const readLastProject = (): string => {
	try {
		return localStorage.getItem(LAST_PROJECT_KEY) ?? '';
	} catch {
		return '';
	}
};

/** New-ticket form for `ay-dialog`; emits `ay-created` (the ticket) and `ay-cancel`; call `focusTitle()` on open. */
@customElement('ay-ticket-form')
export class AyTicketForm extends LitElement {
	static styles = [
		tokens,
		css`
			:host {
				display: block;
				min-width: 0;
			}

			form {
				display: grid;
				grid-template-columns: minmax(0, 1fr) 200px;
				gap: 8px;
			}

			form.fixed {
				grid-template-columns: minmax(0, 1fr);
			}

			input[name='title'] {
				width: 100%;
				min-width: 0;
				font-size: 0.875rem;
			}

			.csel {
				justify-content: space-between;
				width: 100%;
				min-width: 0;
				font-size: 0.875rem;
			}

			.csel .pn {
				overflow: hidden;
				text-overflow: ellipsis;
			}

			.csel .ico {
				color: var(--_text-muted);
			}

			textarea {
				grid-column: 1 / -1;
				min-height: 84px;
				font-size: 0.875rem;
				resize: vertical;
			}

			.note {
				grid-column: 1 / -1;
				display: flex;
				align-items: center;
				flex-wrap: wrap;
				gap: 8px;
				font-size: 0.8125rem;
				color: var(--_text-muted);
				overflow-wrap: anywhere;
			}

			.note.error {
				color: var(--_danger);
			}

			.foot {
				grid-column: 1 / -1;
				display: flex;
				align-items: center;
				flex-wrap: wrap;
				gap: 8px;
				padding-top: 6px;
			}

			.hint {
				flex: 1 1 12rem;
				min-width: 0;
				font-size: 0.78125rem;
				color: var(--_text-muted);
			}

			code {
				font: 0.75rem var(--_font-mono);
			}

			/* Room for the spinner is reserved, so Create keeps its width while it works. */
			.create {
				min-width: 8.75rem;
			}

			.spin {
				width: 14px;
				height: 14px;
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

			@media (prefers-reduced-motion: reduce) {
				.spin {
					animation-duration: 2.4s;
				}
			}

			@media (max-width: 699px) {
				form {
					grid-template-columns: minmax(0, 1fr);
				}

				input[name='title'],
				textarea {
					font-size: 16px;
				}

				.hint {
					flex-basis: 100%;
				}

				.foot .btn {
					flex: 1;
				}
			}
		`,
	];

	@property({ attribute: false }) client!: TicketsClient;
	/** Fixed project (embedded page): hides the project picker. */
	@property() project = '';

	@state() private meta?: TicketsMeta;
	@state() private counts = new Map<string, number>();
	@state() private chosen = '';
	@state() private busy = false;
	@state() private error = '';
	@state() private metaLoading = false;
	@state() private metaError = '';
	@query('input[name="title"]') private titleInput?: HTMLInputElement;
	@query('ay-menu') private menu?: AyMenu;
	private metaRequest = 0;

	connectedCallback(): void {
		super.connectedCallback();
		if (this.hasUpdated) void this.loadProjects();
	}

	disconnectedCallback(): void {
		super.disconnectedCallback();
		this.metaRequest += 1;
	}

	protected willUpdate(changed: PropertyValues<this>): void {
		if (changed.has('client') || changed.has('project')) void this.loadProjects();
	}

	/** Puts the caret in the title once the dialog around the form is showing; refreshes the project list. */
	async focusTitle(): Promise<void> {
		if (!this.project && !this.busy && this.client) void this.loadProjects();
		await this.updateComplete;
		requestAnimationFrame(() => this.titleInput?.focus({ preventScroll: true }));
	}

	private get available(): ProjectMeta[] {
		return (this.meta?.projects ?? []).filter((project) => !project.unavailable);
	}

	private async loadProjects(restoreFocus = false): Promise<void> {
		const request = ++this.metaRequest;
		this.metaError = '';
		if (this.project || !this.client) {
			this.metaLoading = false;
			return;
		}
		this.metaLoading = !this.meta;
		try {
			// Counts are optional: a client without `list`, or a failed read, leaves them out.
			const counted = Promise.resolve()
				.then(() => this.client.list())
				.catch(() => []);
			const [meta, tickets] = await Promise.all([this.client.meta(), counted]);
			if (request !== this.metaRequest) return;
			const counts = new Map<string, number>();
			for (const ticket of tickets) {
				if (ticket.archived || ticket.status === 'done') continue;
				const key = ticket.projectId ?? ticket.project;
				counts.set(key, (counts.get(key) ?? 0) + 1);
			}
			this.meta = meta;
			this.counts = counts;
			const usable = this.available.map(projectId);
			if (!usable.includes(this.chosen)) {
				const last = readLastProject();
				this.chosen = usable.includes(last) ? last : (usable[0] ?? '');
			}
		} catch (error) {
			if (request !== this.metaRequest) return;
			this.metaError = error instanceof Error ? error.message : "the tickets service didn't answer";
		} finally {
			if (request === this.metaRequest) this.metaLoading = false;
		}
		if (restoreFocus && request === this.metaRequest && this.meta) {
			await this.updateComplete;
			this.renderRoot.querySelector<HTMLElement>('.csel')?.focus();
		}
	}

	/** A project's name, with its ID when another project shares the name. */
	private projectLabel(project: ProjectMeta): string {
		const shared = (this.meta?.projects ?? []).filter((other) => other.name === project.name).length > 1;
		return shared ? `${project.name} (${projectId(project)})` : project.name;
	}

	private get projectItems(): MenuItem[] {
		return (this.meta?.projects ?? []).map((project) => ({
			value: projectId(project),
			label: this.projectLabel(project),
			count: project.unavailable ? undefined : (this.counts.get(projectId(project)) ?? 0),
			warn: project.unavailable ? missingText(project.unavailable) : undefined,
			disabled: Boolean(project.unavailable),
			checked: projectId(project) === this.chosen,
		}));
	}

	private cancel(): void {
		this.error = '';
		this.dispatchEvent(new CustomEvent('ay-cancel', { bubbles: true, composed: true }));
	}

	private async submit(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		if (this.busy) return;
		const form = event.currentTarget as HTMLFormElement;
		const data = new FormData(form);
		const title = String(data.get('title') ?? '').trim();
		const project = this.project || this.chosen;
		if (!title) {
			this.error = 'Enter a title with more than spaces.';
			this.titleInput?.focus();
			return;
		}
		if (!project) return;
		const client = this.client;
		const fixedProject = this.project;
		this.busy = true;
		this.error = '';
		try {
			const ticket = await client.create(project, title, String(data.get('description') ?? ''));
			if (this.isConnected && this.client === client && this.project === fixedProject) {
				for (const name of ['title', 'description']) {
					const field = form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement;
					field.value = '';
				}
				if (!fixedProject) {
					try {
						localStorage.setItem(LAST_PROJECT_KEY, project);
					} catch {
						// Storage unavailable: the next form starts on the first project again.
					}
				}
				this.dispatchEvent(new CustomEvent('ay-created', { detail: ticket, bubbles: true, composed: true }));
			}
		} catch (creationError) {
			if (this.client === client && this.project === fixedProject) {
				const reason = creationError instanceof Error ? creationError.message : 'no reason given';
				const next = fixedProject ? 'try again' : 'pick another project or try again';
				this.error = `Couldn't create the ticket. The tickets service said “${reason}”. Your draft is kept; ${next}.`;
			}
		} finally {
			this.busy = false;
			await this.updateComplete;
			if (this.error && this.isConnected) this.titleInput?.focus();
		}
	}

	private renderPicker() {
		if (this.project) return nothing;
		const current = this.meta?.projects.find((project) => projectId(project) === this.chosen);
		const label = this.metaLoading ? 'Loading projects…' : current ? this.projectLabel(current) : 'No project';
		return html`<button
				type="button"
				class="btn csel"
				aria-haspopup="menu"
				aria-label=${`Project, ${label}`}
				?disabled=${this.busy || this.metaLoading || !this.available.length}
				@click=${(event: Event) => void this.menu?.show(event.currentTarget as HTMLElement)}
			>
				<span class="pn">${label}</span>${icon('chev')}
			</button>
			<ay-menu
				heading="Project"
				sheet
				.items=${this.projectItems}
				@ay-pick=${(event: CustomEvent<{ value: string }>) => {
					this.chosen = event.detail.value;
				}}
			></ay-menu>`;
	}

	private renderNotes() {
		if (this.project) return nothing;
		if (this.metaError) {
			return html`<div class="note error" role="alert">
				Couldn't load projects: ${this.metaError}. Your draft is kept.
				<button class="btn" type="button" @click=${() => this.loadProjects(true)}>Retry projects</button>
			</div>`;
		}
		if (this.meta && !this.available.length) {
			return html`<div class="note" role="status">
				No project can take tickets right now. Point one at its folder again from a terminal with <code>tickets adopt</code>, then try again.
				<button class="btn" type="button" @click=${() => this.loadProjects(true)}>Retry projects</button>
			</div>`;
		}
		return nothing;
	}

	render() {
		const ready = Boolean(this.project) || (!this.metaLoading && Boolean(this.chosen));
		return html`
			<form
				class=${this.project ? 'fixed' : ''}
				aria-label="Create ticket"
				aria-busy=${this.busy}
				@submit=${this.submit}
				@keydown=${(event: KeyboardEvent) => {
					if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
						event.preventDefault();
						(event.currentTarget as HTMLFormElement).requestSubmit();
					}
				}}
			>
				<input
					name="title"
					aria-label="Title"
					placeholder="What needs fixing or building?"
					autocomplete="off"
					?readonly=${this.busy}
					@input=${() => {
						if (this.error) this.error = '';
					}}
				/>
				${this.renderPicker()}
				<textarea
					name="description"
					aria-label="Description"
					placeholder="Details, steps to reproduce, acceptance criteria. Markdown works."
					?readonly=${this.busy}
				></textarea>
				${this.renderNotes()}
				${this.error ? html`<div class="note error" role="alert">${this.error}</div>` : nothing}
				<div class="foot">
					<span class="hint">A title is enough. You can improve it with AI once it exists.</span>
					<button class="btn ghost" type="button" @click=${() => this.cancel()}>Cancel</button>
					<button class="btn btn-primary create" type="submit" ?disabled=${this.busy || !ready}>
						${this.busy ? html`<span class="spin" aria-hidden="true"></span>` : nothing}Create ticket
					</button>
				</div>
			</form>
		`;
	}
}
