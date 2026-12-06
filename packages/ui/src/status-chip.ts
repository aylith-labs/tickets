import { css, html, LitElement } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { tokens } from './theme';

const NAMES: Record<string, string> = {
	todo: 'To do',
	in_progress: 'In progress',
	in_review: 'In review',
	done: 'Done',
};

/** A status as a dot and its readable name, in the shared `--_status-*` hues. */
@customElement('ay-status-chip')
export class AyStatusChip extends LitElement {
	static styles = [
		tokens,
		css`
			.chip {
				display: inline-flex;
				align-items: center;
				gap: 6px;
				font-size: 0.78125rem;
				white-space: nowrap;
			}

			.dot {
				width: 8px;
				height: 8px;
				border-radius: 50%;
				flex: none;
				background: var(--_s);
			}

			.todo {
				--_s: var(--_status-todo);
			}

			.in_progress {
				--_s: var(--_status-in_progress);
			}

			.in_review {
				--_s: var(--_status-in_review);
			}

			.done {
				--_s: var(--_status-done);
			}
		`,
	];

	@property() status = 'todo';

	render() {
		const known = this.status in NAMES;
		const name = NAMES[this.status] ?? this.status.replace(/_/g, ' ');
		return html`<span class="chip ${known ? this.status : 'todo'}"><span class="dot"></span>${name}</span>`;
	}
}
