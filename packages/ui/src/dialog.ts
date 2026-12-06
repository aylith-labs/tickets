import { css, html, LitElement } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { icon } from './icons';
import { tokens } from './theme';

/**
 * Modal dialog on a native `<dialog>` (top layer, focus trap, Escape). A bottom sheet below 700 px.
 * Closes on ✕, the backdrop and Escape, each dispatching `ay-dialog-close`. Content goes in the
 * default slot, actions in `slot="footer"`. Focus starts on the first `[autofocus]` or field.
 */
@customElement('ay-dialog')
export class AyDialog extends LitElement {
	static styles = [
		tokens,
		css`
			dialog {
				width: min(36rem, calc(100vw - 32px));
				max-height: calc(100dvh - 48px);
				padding: 0;
				border: 1px solid var(--_border);
				border-radius: var(--_radius-panel);
				background: var(--_surface);
				color: var(--_text);
				box-shadow: var(--_shadow-pop);
				overflow: auto;
			}

			dialog::backdrop {
				background: rgb(0 0 0 / 0.4);
			}

			.head {
				display: flex;
				align-items: center;
				justify-content: space-between;
				gap: 8px;
				padding: 14px 14px 4px 18px;
			}

			h2 {
				margin: 0;
				font: 600 1rem/1.3 var(--_font-head);
			}

			.body {
				padding: 8px 18px 4px;
			}

			.foot {
				display: flex;
				align-items: center;
				justify-content: flex-end;
				flex-wrap: wrap;
				gap: 8px;
				padding: 10px 18px 16px;
			}

			@media (max-width: 699px) {
				dialog {
					width: 100vw;
					max-width: none;
					margin: auto 0 0;
					border-radius: var(--_radius-panel) var(--_radius-panel) 0 0;
					border-bottom: 0;
					padding-bottom: env(safe-area-inset-bottom);
				}
			}

			@media (prefers-reduced-motion: no-preference) {
				dialog[open] {
					animation: rise 0.16s ease-out;
				}
			}

			@keyframes rise {
				from {
					transform: translateY(12px);
					opacity: 0;
				}
			}
		`,
	];

	@property() heading = '';
	@property({ type: Boolean, reflect: true }) open = false;
	@query('dialog') private dialog?: HTMLDialogElement;
	/** No footer content, no footer band. */
	@state() private hasFooter = false;

	protected updated(changed: Map<string, unknown>): void {
		if (!changed.has('open') || !this.dialog) return;
		if (this.open && !this.dialog.open) {
			this.dialog.showModal();
			const first = this.querySelector<HTMLElement>('[autofocus], input:not([type="hidden"]), textarea, button');
			first?.focus({ preventScroll: true });
		} else if (!this.open && this.dialog.open) this.dialog.close();
	}

	private requestClose(): void {
		this.dispatchEvent(new CustomEvent('ay-dialog-close', { bubbles: true, composed: true }));
	}

	render() {
		return html`
			<dialog
				aria-label=${this.heading}
				@cancel=${(event: Event) => {
					event.preventDefault();
					this.requestClose();
				}}
				@click=${(event: MouseEvent) => {
					if (event.target === this.dialog) this.requestClose();
				}}
			>
				<div class="head">
					<h2>${this.heading}</h2>
					<button class="btn ghost icon" aria-label="Close" @click=${() => this.requestClose()}>${icon('x')}</button>
				</div>
				<div class="body"><slot></slot></div>
				<div class="foot" ?hidden=${!this.hasFooter}>
					<slot
						name="footer"
						@slotchange=${(event: Event) => {
							this.hasFooter = (event.target as HTMLSlotElement).assignedElements().length > 0;
						}}
					></slot>
				</div>
			</dialog>
		`;
	}
}
