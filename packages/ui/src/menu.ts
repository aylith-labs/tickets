import { css, html, LitElement, nothing, type TemplateResult } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { icon } from './icons';
import { tokens } from './theme';

export type MenuItem = {
	value: string;
	label: string;
	/** Count badge at the row's end. */
	count?: number;
	/** Warning glyph at the row's end, with this text as its accessible label. */
	warn?: string;
	/** Small dashed tag after the label ("Sample"). */
	tag?: string;
	checked?: boolean;
	disabled?: boolean;
	danger?: boolean;
	/** Rich flyout shown beside the menu while the row is hovered or focused (wide layout only). */
	preview?: TemplateResult;
	/** Divider above this row. */
	separator?: boolean;
};

/** Narrower than this (the viewport), a menu opened with `sheet` renders as a bottom sheet. */
export const SHEET_BREAKPOINT = 700;

/**
 * HTML menu anchored to a trigger, positioned before its first paint and clamped to the viewport.
 * `show(trigger)` opens it; a pick dispatches `ay-pick` with `{ value }`. With `sheet`, phones get
 * a bottom sheet with 48 px rows instead.
 */
@customElement('ay-menu')
export class AyMenu extends LitElement {
	static styles = [
		tokens,
		css`
			:host {
				display: contents;
			}

			.pop {
				position: fixed;
				z-index: 1000;
				min-width: 13rem;
				max-width: min(22rem, calc(100vw - 16px));
				max-height: min(26rem, calc(100vh - 16px));
				overflow: auto;
				background: var(--_surface);
				border: 1px solid var(--_border);
				border-radius: var(--_radius-panel);
				box-shadow: var(--_shadow-pop);
				padding: 5px;
				visibility: hidden;
			}

			.heading {
				font-size: 0.75rem;
				color: var(--_text-muted);
				padding: 6px 9px 4px;
			}

			hr {
				border: 0;
				border-top: 1px solid var(--_border);
				margin: 4px 2px;
			}

			.item {
				display: flex;
				align-items: center;
				gap: 8px;
				width: 100%;
				min-height: 32px;
				padding: 0 9px;
				border-radius: 6px;
				font-size: 0.84375rem;
				text-align: left;
				white-space: nowrap;
			}

			.item:hover:not(:disabled),
			.item:focus-visible {
				background: var(--_surface-raised);
				outline: none;
			}

			.item.danger {
				color: var(--_danger);
			}

			.item:disabled {
				opacity: 0.5;
				cursor: not-allowed;
			}

			.label {
				overflow: hidden;
				text-overflow: ellipsis;
			}

			.tag {
				font-size: 0.6875rem;
				color: var(--_text-muted);
				border: 1px dashed var(--_border);
				border-radius: 4px;
				padding: 0 4px;
			}

			.end {
				margin-left: auto;
				display: inline-flex;
				align-items: center;
				gap: 8px;
				padding-left: 12px;
			}

			.warn {
				color: var(--_warn);
				display: inline-flex;
			}

			.tick {
				color: var(--_accent);
				display: inline-flex;
				width: 16px;
			}

			.preview {
				position: fixed;
				z-index: 1001;
				width: 19rem;
				background: var(--_surface);
				border: 1px solid var(--_border);
				border-radius: var(--_radius-panel);
				box-shadow: var(--_shadow-pop);
				padding: 0.75rem 0.85rem;
				font-size: 0.8125rem;
				white-space: normal;
			}

			.scrim {
				position: fixed;
				inset: 0;
				z-index: 999;
				background: rgb(0 0 0 / 0.4);
			}

			.pop.sheet {
				inset: auto 0 0 0;
				max-width: none;
				max-height: 70vh;
				border-radius: var(--_radius-panel) var(--_radius-panel) 0 0;
				padding: 8px 8px max(16px, env(safe-area-inset-bottom));
				visibility: visible;
			}

			.pop.sheet .item {
				min-height: 48px;
				font-size: 1rem;
				padding: 0 12px;
			}

			.pop.sheet .heading {
				font-size: 0.8125rem;
				padding: 6px 12px 8px;
			}

			@media (prefers-reduced-motion: no-preference) {
				.pop.sheet {
					animation: rise 0.16s ease-out;
				}
			}

			@keyframes rise {
				from {
					transform: translateY(16px);
					opacity: 0;
				}
			}
		`,
	];

	@property({ attribute: false }) items: MenuItem[] = [];
	@property() heading = '';
	@property({ type: Boolean }) sheet = false;
	@state() private open = false;
	@state() private asSheet = false;
	@state() private preview?: TemplateResult;
	@query('.pop') private pop?: HTMLElement;
	private trigger?: HTMLElement;

	private readonly onOutside = (event: MouseEvent) => {
		const path = event.composedPath();
		if (!path.includes(this.pop as EventTarget) && !(this.trigger && path.includes(this.trigger))) this.close(false);
	};

	private readonly onKey = (event: KeyboardEvent) => {
		if (event.key === 'Escape') {
			// preventDefault too: inside a modal <dialog>, Escape would otherwise also cancel the dialog.
			event.preventDefault();
			event.stopPropagation();
			this.close(true);
		} else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			this.moveFocus(event.key === 'ArrowDown' ? 1 : -1);
		}
	};

	private readonly onViewportChange = () => this.close(false);

	get isOpen(): boolean {
		return this.open;
	}

	async show(trigger: HTMLElement): Promise<void> {
		if (this.open && this.trigger === trigger) {
			this.close(true);
			return;
		}
		this.trigger = trigger;
		this.asSheet = this.sheet && window.innerWidth < SHEET_BREAKPOINT;
		this.open = true;
		trigger.setAttribute('aria-expanded', 'true');
		await this.updateComplete;
		if (!this.asSheet) this.place();
		const target =
			this.pop?.querySelector<HTMLElement>('.item[aria-checked="true"]:not(:disabled)') ??
			this.pop?.querySelector<HTMLElement>('.item:not(:disabled)');
		target?.focus({ preventScroll: true });
		document.addEventListener('pointerdown', this.onOutside, true);
		document.addEventListener('keydown', this.onKey, true);
		window.addEventListener('resize', this.onViewportChange);
		window.addEventListener('scroll', this.onScroll, true);
	}

	private readonly onScroll = (event: Event) => {
		if (!event.composedPath().includes(this.pop as EventTarget)) this.close(false);
	};

	close(returnFocus: boolean): void {
		if (!this.open) return;
		this.open = false;
		this.preview = undefined;
		this.trigger?.setAttribute('aria-expanded', 'false');
		if (returnFocus) this.trigger?.focus({ preventScroll: true });
		document.removeEventListener('pointerdown', this.onOutside, true);
		document.removeEventListener('keydown', this.onKey, true);
		window.removeEventListener('resize', this.onViewportChange);
		window.removeEventListener('scroll', this.onScroll, true);
	}

	disconnectedCallback(): void {
		super.disconnectedCallback();
		this.close(false);
	}

	/** Below the trigger, aligned to the trigger's edge on the side it sits; flipped above when short of room. */
	private place(): void {
		const pop = this.pop;
		const trigger = this.trigger;
		if (!pop || !trigger) return;
		const anchor = trigger.getBoundingClientRect();
		const width = pop.offsetWidth;
		const height = pop.offsetHeight;
		const viewportWidth = window.innerWidth;
		const viewportHeight = window.innerHeight;
		let left = anchor.left + anchor.width / 2 > viewportWidth / 2 ? anchor.right - width : anchor.left;
		left = Math.max(8, Math.min(left, viewportWidth - 8 - width));
		let top = anchor.bottom + 4;
		if (top + height > viewportHeight - 8 && anchor.top - 4 - height > 8) top = anchor.top - 4 - height;
		top = Math.max(8, Math.min(top, viewportHeight - 8 - height));
		pop.style.left = `${left}px`;
		pop.style.top = `${top}px`;
		pop.style.visibility = 'visible';
	}

	private moveFocus(step: number): void {
		const rows = [...(this.pop?.querySelectorAll<HTMLElement>('.item:not(:disabled)') ?? [])];
		if (!rows.length) return;
		const current = rows.indexOf(this.renderRoot.querySelector(':focus') as HTMLElement);
		rows[(current + step + rows.length) % rows.length]?.focus({ preventScroll: true });
	}

	private pick(item: MenuItem): void {
		if (item.disabled) return;
		this.close(true);
		this.dispatchEvent(new CustomEvent('ay-pick', { detail: { value: item.value }, bubbles: true, composed: true }));
	}

	private showPreview(item: MenuItem, row: HTMLElement): void {
		this.preview = this.asSheet ? undefined : item.preview;
		if (!this.preview) return;
		void this.updateComplete.then(() => {
			const flyout = this.renderRoot.querySelector<HTMLElement>('.preview');
			const pop = this.pop;
			if (!flyout || !pop) return;
			const box = pop.getBoundingClientRect();
			const rowBox = row.getBoundingClientRect();
			const roomLeft = box.left - 8;
			flyout.style.left = `${roomLeft >= flyout.offsetWidth ? box.left - 8 - flyout.offsetWidth : box.right + 8}px`;
			flyout.style.top = `${Math.max(8, Math.min(rowBox.top, window.innerHeight - 8 - flyout.offsetHeight))}px`;
		});
	}

	render() {
		if (!this.open) return nothing;
		const hasChecks = this.items.some((item) => item.checked !== undefined);
		return html`
			${this.asSheet ? html`<div class="scrim" @click=${() => this.close(true)}></div>` : nothing}
			<div class="pop ${this.asSheet ? 'sheet' : ''}" role="menu" aria-label=${this.heading || nothing}>
				${this.heading ? html`<div class="heading">${this.heading}</div>` : nothing}
				${this.items.map(
					(item) => html`
						${item.separator ? html`<hr />` : nothing}
						<button
							class="item ${item.danger ? 'danger' : ''}"
							role=${item.checked === undefined ? 'menuitem' : 'menuitemradio'}
							aria-checked=${item.checked === undefined ? nothing : String(item.checked)}
							?disabled=${item.disabled}
							@click=${() => this.pick(item)}
							@mouseenter=${(event: Event) => this.showPreview(item, event.currentTarget as HTMLElement)}
							@focus=${(event: Event) => this.showPreview(item, event.currentTarget as HTMLElement)}
						>
							<span class="label">${item.label}</span>
							${item.tag ? html`<span class="tag">${item.tag}</span>` : nothing}
							<span class="end">
								${item.count !== undefined ? html`<span class="cb">${item.count}</span>` : nothing}
								${item.warn ? html`<span class="warn" role="img" aria-label=${item.warn}>${icon('alert')}</span>` : nothing}
								${hasChecks ? html`<span class="tick">${item.checked ? icon('check') : nothing}</span>` : nothing}
							</span>
						</button>
					`,
				)}
			</div>
			${this.preview ? html`<div class="preview">${this.preview}</div>` : nothing}
		`;
	}
}
