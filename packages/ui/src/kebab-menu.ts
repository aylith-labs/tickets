import { css, html, LitElement, type TemplateResult } from 'lit';
import { customElement, property, query } from 'lit/decorators.js';
import { icon } from './icons';
import type { AyMenu, MenuItem } from './menu';
import './menu';
import { tokens } from './theme';

export type KebabItem = {
	label: string;
	action: () => void | Promise<void>;
	danger?: boolean;
	disabled?: boolean;
	/** Rich flyout shown beside the menu while the item is hovered/focused. */
	preview?: TemplateResult;
};

/** A ⋮ button opening an `ay-menu`, so the menu is placed before paint and clamped to the viewport. */
@customElement('ay-kebab-menu')
export class AyKebabMenu extends LitElement {
	static styles = [
		tokens,
		css`
			:host {
				display: inline-block;
			}

			.trigger {
				color: var(--_text-muted);
			}

			.trigger:hover {
				color: var(--_text);
			}
		`,
	];

	@property({ attribute: false }) items: KebabItem[] = [];
	@query('ay-menu') private menu?: AyMenu;

	private get menuItems(): MenuItem[] {
		return this.items.map((item, index) => ({
			value: String(index),
			label: item.label,
			danger: item.danger,
			disabled: item.disabled,
			preview: item.preview,
		}));
	}

	private open(trigger: HTMLElement): void {
		const wasOpen = this.menu?.isOpen;
		void this.menu?.show(trigger);
		if (!wasOpen) this.dispatchEvent(new CustomEvent('ay-menu-open', { bubbles: true, composed: true }));
	}

	render() {
		return html`
			<button
				class="btn icon ghost trigger"
				aria-label="Ticket actions"
				aria-haspopup="menu"
				aria-expanded="false"
				@click=${(event: Event) => {
					event.stopPropagation();
					this.open(event.currentTarget as HTMLElement);
				}}
			>
				${icon('more')}
			</button>
			<ay-menu
				.items=${this.menuItems}
				@ay-pick=${(event: CustomEvent<{ value: string }>) => void this.items[Number(event.detail.value)]?.action()}
			></ay-menu>
		`;
	}
}
