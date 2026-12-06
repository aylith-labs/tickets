import { css, html, LitElement, nothing, type PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { type ProjectMeta, TicketsClient, type TicketsMeta, type TicketWithProject } from './client';
import { icon } from './icons';
import { plainReason } from './plain-reason';
import './tooltip';
import { type AyMenu, type MenuItem, SHEET_BREAKPOINT } from './menu';
import { tokens } from './theme';
import {
	type AyTicketCard,
	lastChange,
	type NotifyDetail,
	rowColumns,
	STATUS_ORDER,
	statusColor,
	statusName,
} from './ticket-card';
import { linkedTicket, ticketProjectKey } from './ticket-selection';
import {
	preferencesOnly,
	readStoredView,
	storeView,
	type TicketOpenedState,
	urlForView,
	type ViewState,
	viewFromUrl,
	writeViewToUrl,
} from './view-state';
import './dialog';
import './menu';
import './ticket-card';
import './ticket-detail';
import type { AyTicketDetail } from './ticket-detail';
import './ticket-form';

type Show = ViewState['show'];
type Group = { key: string; label: string; tickets: TicketWithProject[] };

const SHOW_LABELS: Record<Show, string> = { open: 'Open', done: 'Done', archived: 'Archived', all: 'All' };
const GROUP_LABELS: Record<ViewState['group'], string> = { status: 'status', project: 'project', none: 'nothing' };
const SORT_LABELS: Record<ViewState['sort'], string> = {
	oldest: 'Oldest first',
	newest: 'Newest first',
	changed: 'Recently changed',
	title: 'Title A to Z',
};

const WIDE_BREAKPOINT = 1100;
const NARROW_LIST = 880;
const UNDO_KEYS = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘Z' : 'Ctrl+Z';
const TINY_LIST = 560;
const COUNT_IN_TOOLBAR_FROM = 1040;
const DEFAULT_DETAIL_WIDTH = 520;
/** Unresized, the pane takes this share of a wide screen, up to MAX_AUTO_DETAIL_WIDTH. */
const AUTO_DETAIL_SHARE = 0.3;
const MAX_AUTO_DETAIL_WIDTH = 760;
const MIN_DETAIL_WIDTH = 360;
const MIN_LIST_WIDTH = 420;
const BOARD_COLUMN_MIN = 200;
const COLLAPSED_KEY = 'ay-tickets:collapsed';
const DETAIL_WIDTH_KEY = 'ay-tickets:detail-width';

const readJson = <Value>(key: string, fallback: Value): Value => {
	try {
		const raw = localStorage.getItem(key);
		return raw ? (JSON.parse(raw) as Value) : fallback;
	} catch {
		return fallback;
	}
};

const writeStorage = (key: string, value: string): void => {
	try {
		localStorage.setItem(key, value);
	} catch {
		// storage unavailable: the setting lasts for this page only
	}
};

const projectId = (project: ProjectMeta): string => project.id ?? project.name;

const cardKey = (ticket: TicketWithProject): string => `${ticketProjectKey(ticket)}/${ticket.id}`;

const clockTime = (date: Date): string =>
	`${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

/**
 * The tickets page body: head row (lead slot, counts, New ticket, end slot), toolbar, grouped list or
 * board, and the selected ticket as a side pane (wide) or a drawer. Point it at a daemon with
 * `api-base`, scope it with `project`, and opt into URL-backed view state with `url-state`.
 */
/** The focused element, followed down through open shadow roots. */
function deepActiveElement(): Element | null {
	let active = document.activeElement;
	while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
	return active;
}

@customElement('ay-ticket-list')
export class AyTicketList extends LitElement {
	static styles = [
		tokens,
		css`
			:host {
				display: block;
				height: var(--ay-list-height, 100%);
				min-height: 0;
				font-size: 0.875rem;
				line-height: 1.45;
			}

			.tk {
				display: flex;
				/* Past the list's width cap the list and its pane sit together in the middle of the screen. */
				justify-content: center;
				height: 100%;
				min-height: 0;
				background: var(--_bg);
			}

			.main {
				flex: 1;
				min-width: 0;
				/* Past this the eye loses the row: title and Last change drift a screen apart on ultra-wide monitors. */
				max-width: var(--ay-list-max-width, 1680px);
				display: flex;
				flex-direction: column;
				min-height: 0;
			}

			.head {
				flex: none;
				display: flex;
				align-items: center;
				flex-wrap: wrap;
				gap: 8px 10px;
				padding: 14px 18px 10px;
			}

			.lead {
				display: flex;
				align-items: center;
				gap: 6px;
				min-width: 0;
			}

			h1 {
				font-family: var(--_font-head);
				font-size: 1.1875rem;
				font-weight: 600;
				line-height: 1.2;
				letter-spacing: -0.01em;
				margin: 0;
				white-space: nowrap;
			}

			.chips {
				display: flex;
				flex-wrap: wrap;
				gap: 6px;
				margin-left: 6px;
			}

			.chip {
				display: inline-flex;
				align-items: center;
				gap: 6px;
				height: 26px;
				padding: 0 9px;
				border-radius: 6px;
				background: var(--_surface);
				border: 1px solid var(--_border);
				font-size: 0.78125rem;
				white-space: nowrap;
			}

			.chip b {
				font-weight: 600;
				font-variant-numeric: tabular-nums;
			}

			.sp {
				flex: 1;
			}

			.sdot {
				width: 8px;
				height: 8px;
				border-radius: 50%;
				flex: none;
				background: var(--_s, var(--_status-todo));
			}

			.tbar {
				flex: none;
				display: flex;
				align-items: center;
				flex-wrap: wrap;
				gap: 8px;
				padding: 0 18px 10px;
			}

			.search {
				position: relative;
				flex: 1 1 220px;
				max-width: 340px;
				min-width: 140px;
				display: block;
			}

			.search input.q {
				width: 100%;
				padding: 0 30px 0 32px;
				font-size: 0.84375rem;
			}

			.tk.phone .search input.q {
				font-size: 16px;
			}

			@media (pointer: coarse) {
				.search input.q {
					font-size: 16px;
				}
			}

			.search input::-webkit-search-cancel-button {
				display: none;
			}

			.search > .ico {
				position: absolute;
				left: 10px;
				top: 50%;
				translate: 0 -50%;
				color: var(--_text-muted);
				pointer-events: none;
			}

			.search .clear {
				position: absolute;
				right: 4px;
				top: 50%;
				translate: 0 -50%;
				width: 24px;
				height: 24px;
				border-radius: 6px;
				display: grid;
				place-items: center;
				color: var(--_text-muted);
			}

			.search .clear:hover {
				background: var(--_surface-raised);
				color: var(--_text);
			}

			.search .clear.off {
				visibility: hidden;
			}

			.seg {
				display: inline-flex;
				height: var(--_ctl);
				border: 1px solid var(--_border);
				border-radius: var(--_radius);
				overflow: hidden;
				background: var(--_surface);
				flex: none;
			}

			.seg button {
				padding: 0 11px;
				font-size: 0.8125rem;
				color: var(--_text-muted);
				display: inline-flex;
				align-items: center;
				gap: 6px;
			}

			@media (pointer: coarse) {
				.grp {
					--_group-height: 44px;
				}

				.seg button {
					min-width: 44px;
					justify-content: center;
				}
			}

			.seg button + button {
				border-left: 1px solid var(--_border);
			}

			.seg button:not([aria-pressed='true']):hover {
				color: var(--_text);
				background: var(--_surface-raised);
			}

			.seg button[aria-pressed='true'] {
				background: var(--_surface-raised);
				color: var(--_text);
				box-shadow: inset 0 -2px 0 var(--_accent);
			}

			.seg .c {
				font-size: 0.75rem;
				color: var(--_text-muted);
				font-variant-numeric: tabular-nums;
			}

			.seg [aria-pressed='true'] .c {
				color: inherit;
			}

			.ssel {
				display: none;
				min-width: 9rem;
				justify-content: space-between;
			}

			.ssel .ico,
			.mbtn .ico {
				color: var(--_text-muted);
			}

			.addf {
				border-style: dashed;
			}

			.addf .num {
				font-variant-numeric: tabular-nums;
			}

			.pills {
				display: flex;
				flex-wrap: wrap;
				gap: 6px;
				align-items: center;
			}

			.pill {
				display: inline-flex;
				align-items: center;
				gap: 4px;
				height: 28px;
				padding: 0 4px 0 10px;
				border-radius: 6px;
				background: var(--_surface-raised);
				font-size: 0.78125rem;
				white-space: nowrap;
			}

			.pill button {
				width: 22px;
				height: 22px;
				border-radius: 5px;
				display: grid;
				place-items: center;
				color: var(--_text-muted);
			}

			.pill button:hover {
				background: var(--_border);
				color: var(--_text);
			}

			.btn.sm {
				height: 28px;
				padding: 0 8px;
				font-size: 0.78125rem;
			}

			.btn.sm.icon {
				width: 28px;
				padding: 0;
			}

			@media (pointer: coarse) {
				.btn.sm {
					height: 44px;
					min-width: 44px;
				}

				.btn.sm.icon {
					width: 44px;
				}
			}

			.count {
				min-width: 86px;
				text-align: right;
				font-size: 0.78125rem;
				color: var(--_text-muted);
				font-variant-numeric: tabular-nums;
				white-space: nowrap;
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

			.lhead {
				flex: none;
				display: flex;
				align-items: center;
				gap: 6px;
				padding: 6px 12px 6px 18px;
				border-top: 1px solid var(--_border);
				border-bottom: 1px solid var(--_border);
				background: var(--_surface);
				font-size: 0.78125rem;
				color: var(--_text-muted);
			}

			.mbtn {
				display: inline-flex;
				align-items: center;
				gap: 4px;
				height: 28px;
				padding: 0 8px;
				border-radius: 6px;
				font-size: 0.78125rem;
				color: var(--_text-muted);
				white-space: nowrap;
			}

			.mbtn.grp-by {
				min-width: 10.5rem;
			}

			.mbtn.sort-by {
				min-width: 13.25rem;
			}

			.mbtn b {
				color: var(--_text);
				font-weight: 600;
			}

			.mbtn:hover,
			.mbtn[aria-expanded='true'] {
				background: var(--_surface-raised);
				color: var(--_text);
			}

			@media (pointer: coarse) {
				.mbtn {
					height: 44px;
				}
			}

			.cab.off {
				visibility: hidden;
			}

			.scroll {
				flex: 1;
				min-height: 0;
				overflow: auto;
				scroll-padding-top: 40px;
				/* The last row can scroll clear of a toast. */
				scroll-padding-bottom: 72px;
				padding-bottom: 72px;
				position: relative;
			}

			.colh {
				display: grid;
				column-gap: 10px;
				padding: 0 10px 0 18px;
				height: 30px;
				align-items: center;
				font-size: 0.75rem;
				color: var(--_text-muted);
				border-bottom: 1px solid var(--_border);
			}

			.colh .r {
				text-align: right;
			}

			.grp {
				position: sticky;
				top: 0;
				z-index: 2;
				display: flex;
				align-items: center;
				gap: 8px;
				width: 100%;
				height: var(--_group-height, 38px);
				padding: 0 18px;
				background: color-mix(in srgb, var(--_bg) 92%, transparent);
				backdrop-filter: blur(6px);
				border-bottom: 1px solid var(--_border);
				font-size: inherit;
				font-weight: 600;
				color: var(--_text);
				text-align: left;
			}

			.grp:hover {
				background: var(--_surface-raised);
			}

			.grp .chev {
				color: var(--_text-muted);
			}

			.grp[aria-expanded='false'] .chev {
				transform: rotate(-90deg);
			}

			@media (prefers-reduced-motion: no-preference) {
				.grp .chev {
					transition: transform 0.12s ease;
				}
			}

			.grp .c {
				font-weight: 500;
				color: var(--_text-muted);
				font-variant-numeric: tabular-nums;
			}

			.grp .hint {
				margin-left: auto;
				font-weight: 400;
				font-size: 0.78125rem;
				color: var(--_text-muted);
			}

			.rows {
				display: block;
			}

			.empty {
				max-width: 440px;
				margin: 56px auto;
				padding: 0 20px;
				text-align: center;
			}

			.empty.left {
				max-width: 520px;
				text-align: left;
			}

			.empty h3 {
				font-family: var(--_font-head);
				font-size: 1rem;
				font-weight: 600;
				line-height: 1.3;
				margin: 0 0 6px;
				display: flex;
				align-items: center;
				gap: 8px;
				justify-content: inherit;
			}

			.empty:not(.left) h3 {
				justify-content: center;
			}

			.empty h3 .ico {
				color: var(--_warn);
			}

			.empty p {
				margin: 0 0 14px;
				color: var(--_text-muted);
			}

			.empty .acts {
				display: flex;
				flex-wrap: wrap;
				gap: 8px;
				justify-content: center;
				align-items: center;
			}

			.empty.left .acts {
				justify-content: flex-start;
			}

			code {
				font: 0.78125rem var(--_font-mono);
			}

			.kv {
				display: grid;
				grid-template-columns: max-content 1fr;
				gap: 6px 16px;
				margin: 0 0 14px;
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

			.cmd {
				display: flex;
				align-items: center;
				gap: 6px;
				margin: 0 0 14px;
			}

			.cmd code {
				flex: 1;
				min-width: 0;
				overflow: hidden;
				text-overflow: ellipsis;
				white-space: nowrap;
				background: var(--_surface-raised);
				padding: 7px 9px;
				border-radius: 6px;
			}

			.banner {
				flex: none;
				display: flex;
				flex-wrap: wrap;
				align-items: center;
				gap: 8px 10px;
				margin: 0 18px 10px;
				padding: 8px 10px 8px 12px;
				border-radius: 8px;
				border: 1px solid color-mix(in srgb, var(--_warn) 45%, var(--_border));
				background: color-mix(in srgb, var(--_warn) 9%, var(--_surface));
				font-size: 0.8125rem;
			}

			.banner > .ico {
				color: var(--_warn);
			}

			.board {
				flex: 1;
				min-height: 0;
				display: grid;
				gap: 10px;
				padding: 0 18px 14px;
				overflow-x: auto;
			}

			.col {
				display: flex;
				flex-direction: column;
				min-height: 0;
				border-radius: var(--_radius-panel);
				background: color-mix(in srgb, var(--_surface-raised) 55%, transparent);
				border: 1px dashed transparent;
			}

			.col.over {
				border-color: var(--_accent);
				background: color-mix(in srgb, var(--_accent) 8%, transparent);
			}

			.col h3 {
				flex: none;
				display: flex;
				align-items: center;
				gap: 8px;
				margin: 0;
				padding: 10px 12px 8px;
				font-size: 0.84375rem;
				font-weight: 600;
			}

			.col h3 .c {
				color: var(--_text-muted);
				font-weight: 500;
				font-variant-numeric: tabular-nums;
			}

			.cards {
				flex: 1;
				min-height: 0;
				overflow: auto;
				display: flex;
				flex-direction: column;
				gap: 6px;
				padding: 0 8px 10px;
			}

			.colempty {
				font-size: 0.78125rem;
				color: var(--_text-muted);
				padding: 0 4px;
			}

			.split-h {
				flex: none;
				width: 1px;
				background: var(--_border);
				position: relative;
				cursor: col-resize;
				touch-action: none;
				outline: none;
			}

			.split-h::after {
				content: '';
				position: absolute;
				inset: 0 -5px;
			}

			.split-h:hover,
			.split-h:focus-visible,
			.split-h.drag {
				background: var(--_accent);
				box-shadow: 0 0 0 1px var(--_accent);
			}

			.pane {
				flex: none;
				min-width: 0;
				display: flex;
				flex-direction: column;
				background: var(--_surface);
				position: sticky;
				top: 0;
				align-self: flex-start;
				height: 100dvh;
				max-height: 100%;
				overflow: auto;
			}

			.pane > ay-ticket-detail {
				flex: 1;
				min-height: 0;
			}

			.scrim {
				position: fixed;
				inset: 0;
				z-index: 900;
				background: rgb(0 0 0 / 0.32);
			}

			.drawer {
				position: fixed;
				top: 0;
				right: 0;
				bottom: 0;
				z-index: 901;
				width: min(560px, 92vw);
				display: flex;
				flex-direction: column;
				background: var(--_surface);
				border-left: 1px solid var(--_border);
				box-shadow: var(--_shadow-pop);
				overflow: auto;
			}

			.drawer.full {
				width: 100vw;
				border-left: 0;
			}

			@media (prefers-reduced-motion: no-preference) {
				.drawer {
					animation: slide 0.16s ease-out;
				}
			}

			@keyframes slide {
				from {
					transform: translateX(24px);
					opacity: 0;
				}
			}

			.toast .ks {
				margin-left: 6px;
				font: 500 0.6875rem/1 var(--_font-mono, ui-monospace, monospace);
				opacity: 0.7;
			}

			/* No keyboard on a touch screen: the shortcut hint would mean nothing. */
			@media (pointer: coarse) {
				.toast .ks {
					display: none;
				}
			}

			.toast {
				position: fixed;
				left: 50%;
				bottom: 16px;
				translate: -50% 0;
				z-index: 1100;
				display: flex;
				align-items: center;
				gap: 10px;
				padding: 6px 6px 6px 14px;
				min-height: 40px;
				border-radius: 10px;
				background: var(--_text);
				color: var(--_bg);
				font-size: 0.84375rem;
				box-shadow: var(--_shadow-pop);
				max-width: calc(100vw - 24px);
			}

			.tk.phone ~ .toast {
				bottom: 76px;
			}

			.toast:not(:has(button)) {
				padding-right: 14px;
			}

			.toast .btn {
				height: 28px;
				background: transparent;
				border-color: color-mix(in srgb, var(--_bg) 35%, transparent);
				color: var(--_bg);
			}

			.toast .btn:hover {
				background: color-mix(in srgb, var(--_bg) 15%, transparent);
			}

			.fpop {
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

			.fpop.sheet {
				inset: auto 0 0 0;
				max-width: none;
				max-height: 70vh;
				border-radius: var(--_radius-panel) var(--_radius-panel) 0 0;
				padding: 8px 8px max(16px, env(safe-area-inset-bottom));
				visibility: visible;
			}

			.fscrim {
				position: fixed;
				inset: 0;
				z-index: 999;
				background: rgb(0 0 0 / 0.4);
			}

			.fpop .ml {
				font-size: 0.75rem;
				color: var(--_text-muted);
				padding: 6px 9px 2px;
				display: flex;
				align-items: center;
				gap: 8px;
			}

			.fpop hr {
				border: 0;
				border-top: 1px solid var(--_border);
				margin: 4px 2px;
			}

			.fpop .mi {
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

			.fpop.sheet .mi {
				min-height: 48px;
				font-size: 1rem;
				padding: 0 12px;
			}

			.fpop .mi:hover:not(:disabled),
			.fpop .mi:focus-visible {
				background: var(--_surface-raised);
				outline: none;
			}

			.fpop .mi:disabled {
				opacity: 0.5;
				cursor: not-allowed;
			}

			.fpop .mi .end {
				margin-left: auto;
				display: inline-flex;
				align-items: center;
				gap: 8px;
				padding-left: 12px;
			}

			.fpop .tick {
				color: var(--_accent);
				display: inline-flex;
				width: 16px;
			}

			.fpop .warn {
				color: var(--_warn);
				display: inline-flex;
			}

			/* Phone (host under 700 px): search takes its own line, chips wrap under the title. */
			/* A phone's toast stands higher; leave room for it below the last row. */
			.tk.phone .scroll {
				padding-bottom: 136px;
				scroll-padding-bottom: 136px;
			}

			.tk.phone .head {
				padding: 12px 12px 8px;
			}

			/* On a phone the counts are in the Show menu and the list header; a row of chips would cost a line. */
			.tk.phone .chips {
				display: none;
			}

			.tk.phone .viewsw .vl {
				display: none;
			}

			.tk.phone .tbar {
				padding: 0 12px 8px;
			}

			.tk.phone .search {
				max-width: none;
				flex-basis: 100%;
			}

			.tk.phone .lhead {
				padding: 4px 8px 4px 12px;
			}

			/* On phones the spacer follows the sort button, so a sort change moves nothing and the reserve only costs room. */
			.tk.phone .main .mbtn.sort-by,
			.tk.phone .main.narrow .mbtn.sort-by {
				min-width: 0;
			}

			.tk.phone .grp {
				padding: 0 12px;
			}

			.tk.phone .board {
				padding: 0 12px 12px;
				scroll-snap-type: x mandatory;
			}

			.tk.phone .col {
				scroll-snap-align: start;
			}

			.tk.phone .banner {
				margin: 0 12px 8px;
			}

			/* Narrow list column (detail open, tablet, phone): one toolbar row, icon-only switches. */
			.main.narrow .seg.status {
				display: none;
			}

			.main.narrow .ssel {
				display: inline-flex;
			}

			.main.narrow .viewsw .vl {
				display: none;
			}

			.main.narrow .viewsw button {
				padding: 0 9px;
			}

			.main.narrow .search {
				flex-basis: 110px;
				min-width: 110px;
			}

			.main.narrow .newl {
				display: none;
			}

			.main.narrow .new {
				width: var(--_ctl);
				padding: 0;
			}

			.main.narrow .lhead .nb,
			.main.narrow .lhead .lw {
				display: none;
			}

			.main.narrow .mbtn.grp-by {
				min-width: 5.75rem;
			}

			/* Without "Grouped by", the group name stands alone and starts a phrase. */
			.main.narrow .grp-by b {
				text-transform: capitalize;
			}

			.main.narrow .mbtn.sort-by {
				min-width: 10.125rem;
			}

			/* Between the spacer and collapse-all the count sets its own width; the spacer gives way. */
			.lhead .count {
				min-width: 0;
				flex: none;
			}

			.main.narrow .colh {
				display: none;
			}

			.main.tiny .chip.x {
				display: none;
			}
		`,
	];

	@property({ attribute: 'api-base' }) apiBase = '/api';
	@property() project = '';
	@property({ attribute: 'ticket-id' }) ticketId = '';
	/** Mirror the view (search, filters, grouping, view, selected ticket) into the page URL. */
	@property({ type: Boolean, attribute: 'url-state' }) urlState = false;
	/** Host width from which the selected ticket docks as a side pane; a host beside a rail lowers it. */
	@property({ type: Number, attribute: 'wide-at' }) wideAt = WIDE_BREAKPOINT;

	@state() private client!: TicketsClient;
	@state() private meta?: TicketsMeta;
	@state() private metaError = false;
	@state() private tickets: TicketWithProject[] = [];
	@state() private view: ViewState = readStoredView();
	@state() private collapsed: Record<string, boolean> = readJson(COLLAPSED_KEY, {});
	@state() private selected?: TicketWithProject;
	@state() private toast?: NotifyDetail;
	@state() private loadError = '';
	@state() private lastLoaded?: Date;
	@state() private refreshing = false;
	@state() private hasRead = false;
	@state() private formOpen = false;
	@state() private dragStatus = '';
	/** The width the reader dragged to; 0 until they do, so the pane sizes itself to the screen. */
	@state() private detailWidth = Number(localStorage.getItem(DETAIL_WIDTH_KEY)) || 0;
	@state() private splitting = false;
	@state() private hostWidth = 0;
	@state() private viewportWidth = window.innerWidth;
	private readonly onResize = () => {
		this.viewportWidth = window.innerWidth;
	};
	@state() private mainWidth = 0;
	@state() private filterOpen = false;
	@state() private filterSheet = false;
	@state() private now = Date.now();
	@state() private linkedClosed = false;

	@query('.fpop') private filterPop?: HTMLElement;

	private unsubscribe?: () => void;
	private toastTimer?: ReturnType<typeof setTimeout>;
	private clockTimer?: ReturnType<typeof setInterval>;
	private refreshSequence = 0;
	private filterTrigger?: HTMLElement;
	private hostObserver?: ResizeObserver;
	private mainObserver?: ResizeObserver;
	private observedMain?: Element;
	private lastDock = '';

	connectedCallback(): void {
		super.connectedCallback();
		if (this.urlState) {
			// A link carries its own search; an old search kept in storage would hide its tickets.
			this.view = viewFromUrl(location.search, preferencesOnly(readStoredView()));
			// A remembered Board, grouping or sort goes into the address, so the address always says what is shown.
			writeViewToUrl(this.view, new URLSearchParams(location.search).get('ticket'));
			window.addEventListener('popstate', this.onPopState);
			if (!this.ticketId) this.ticketId = new URLSearchParams(location.search).get('ticket') ?? '';
		}
		this.client = new TicketsClient(this.apiBase);
		// The project list says which projects are missing, so their tickets are never requested.
		void this.loadMeta().finally(() => this.refresh());
		this.unsubscribe = this.client.subscribe(() => void this.refresh());
		this.hostObserver = new ResizeObserver((entries) => {
			this.hostWidth = entries[0]?.contentRect.width ?? this.hostWidth;
		});
		this.hostObserver.observe(this);
		window.addEventListener('resize', this.onResize);
		this.mainObserver = new ResizeObserver((entries) => {
			this.mainWidth = entries[0]?.contentRect.width ?? this.mainWidth;
		});
		this.clockTimer = setInterval(() => {
			this.now = Date.now();
		}, 60_000);
		this.addEventListener('keydown', this.onHostKey);
		document.addEventListener('keydown', this.onUndoKey);
	}

	disconnectedCallback(): void {
		super.disconnectedCallback();
		this.refreshSequence++;
		this.unsubscribe?.();
		this.hostObserver?.disconnect();
		window.removeEventListener('resize', this.onResize);
		window.removeEventListener('popstate', this.onPopState);
		document.removeEventListener('keydown', this.onUndoKey);
		this.mainObserver?.disconnect();
		this.observedMain = undefined;
		clearTimeout(this.toastTimer);
		clearInterval(this.clockTimer);
		this.removeEventListener('keydown', this.onHostKey);
		this.closeFilter(false);
	}

	private async loadMeta(): Promise<void> {
		try {
			this.meta = await this.client.meta();
			this.metaError = false;
		} catch {
			this.metaError = true;
		}
	}

	/** A host that sets `wide-at` docks by its own width; any other embedder docks by the viewport and widens on `split`. */
	/** The list shows a Media column only when some ticket in view has media. */
	private get showMedia(): boolean {
		return this.visible.some((ticket) => ticket.attachments.length > 0);
	}

	private get wide(): boolean {
		const roomy = this.hasAttribute('wide-at') ? this.hostWidth >= this.wideAt : this.viewportWidth >= WIDE_BREAKPOINT;
		if (!roomy || this.view.view !== 'board') return roomy;
		// A docked pane must leave every board column its minimum width; otherwise the details open as a drawer.
		const columns = this.statuses.length;
		return this.hostWidth - this.paneWidth >= columns * BOARD_COLUMN_MIN + (columns - 1) * 10 + 36;
	}

	private get phone(): boolean {
		return this.hostWidth > 0 && this.hostWidth < 700;
	}

	private get narrow(): boolean {
		return this.mainWidth > 0 && this.mainWidth <= NARROW_LIST;
	}

	// ---------- derived data ----------

	private get scopedProject(): ProjectMeta | undefined {
		if (!this.project) return undefined;
		return this.meta?.projects.find((project) => projectId(project) === this.project);
	}

	/** Problems with the `project` value itself: it matches nothing, or a name two projects share. */
	private get scopeProblem(): { kind: 'missing' } | { kind: 'ambiguous'; matches: ProjectMeta[] } | undefined {
		if (!this.project || !this.meta) return undefined;
		if (this.meta.projects.some((project) => project.id === this.project)) return undefined;
		const named = this.meta.projects.filter((project) => project.name === this.project);
		if (named.length === 1) return undefined;
		return named.length > 1 ? { kind: 'ambiguous', matches: named } : { kind: 'missing' };
	}

	/** Grouping by project means nothing inside one project, so there it falls back to status. */
	private get groupBy(): ViewState['group'] {
		return this.project && this.view.group === 'project' ? 'status' : this.view.group;
	}

	private get scoped(): TicketWithProject[] {
		return this.tickets;
	}

	private matchesShow(ticket: TicketWithProject, show: Show): boolean {
		if (show === 'open') return !ticket.archived && ticket.status !== 'done';
		if (show === 'done') return !ticket.archived && ticket.status === 'done';
		if (show === 'archived') return ticket.archived;
		return true;
	}

	private matchesFilters(ticket: TicketWithProject): boolean {
		const { projects, media, q } = this.view;
		if (!this.project && projects.length && !projects.includes(ticketProjectKey(ticket))) return false;
		if (media && ticket.attachments.length === 0) return false;
		return this.matchesQuery(ticket, q);
	}

	private matchesQuery(ticket: TicketWithProject, q: string): boolean {
		const query = q.trim().toLowerCase();
		if (!query) return true;
		return (
			ticket.title.toLowerCase().includes(query) ||
			ticket.description.toLowerCase().includes(query) ||
			`#${ticket.id}`.includes(query) ||
			ticket.id.includes(query)
		);
	}

	private get visible(): TicketWithProject[] {
		return this.scoped.filter((ticket) => this.matchesShow(ticket, this.view.show) && this.matchesFilters(ticket));
	}

	private get showCounts(): Record<Show, number> {
		const filtered = this.scoped.filter((ticket) => this.matchesFilters(ticket));
		const counts: Record<Show, number> = { open: 0, done: 0, archived: 0, all: filtered.length };
		for (const ticket of filtered) {
			if (ticket.archived) counts.archived++;
			else if (ticket.status === 'done') counts.done++;
			else counts.open++;
		}
		return counts;
	}

	private get filterCount(): number {
		return (this.project ? 0 : this.view.projects.length) + (this.view.media ? 1 : 0);
	}

	private sorted(tickets: TicketWithProject[]): TicketWithProject[] {
		const comparers: Record<ViewState['sort'], (left: TicketWithProject, right: TicketWithProject) => number> = {
			oldest: (left, right) => left.created.localeCompare(right.created) || left.id.localeCompare(right.id),
			newest: (left, right) => right.created.localeCompare(left.created) || right.id.localeCompare(left.id),
			changed: (left, right) => lastChange(right).localeCompare(lastChange(left)),
			title: (left, right) => left.title.localeCompare(right.title),
		};
		return [...tickets].sort(comparers[this.view.sort]);
	}

	private get statuses(): string[] {
		const known = this.meta?.statuses ?? STATUS_ORDER;
		const extra = [...new Set([...known, ...this.tickets.map((ticket) => ticket.status)])].filter(
			(status) => !STATUS_ORDER.includes(status),
		);
		return [...STATUS_ORDER.filter((status) => known.includes(status)), ...extra];
	}

	private groups(tickets: TicketWithProject[]): Group[] {
		if (this.groupBy === 'none') return [{ key: 'all', label: 'All tickets', tickets }];
		if (this.groupBy === 'project') {
			const keys = [...new Set(tickets.map(ticketProjectKey))];
			return keys.map((key) => {
				const inGroup = tickets.filter((ticket) => ticketProjectKey(ticket) === key);
				const name = this.meta?.projects.find((project) => projectId(project) === key)?.name ?? inGroup[0]?.project;
				return { key, label: name ?? key, tickets: inGroup };
			});
		}
		return this.statuses
			.map((status) => ({
				key: status,
				label: statusName(status),
				tickets: tickets.filter((ticket) => ticket.status === status),
			}))
			.filter((group) => group.tickets.length > 0);
	}

	// ---------- lifecycle ----------

	protected willUpdate(changed: PropertyValues): void {
		if (changed.has('project') && this.hasUpdated) {
			// Another project's rows, counts and selection must never show under this project's name.
			this.tickets = [];
			this.hasRead = false;
			this.loadError = '';
			this.selected = undefined;
			this.linkedClosed = false;
			// A search was typed for the project being left; carried over it would silently hide this one's tickets.
			if (this.view.q) {
				this.view = { ...this.view, q: '' };
				this.persist();
			}
			void this.refresh();
		}
		if (changed.has('ticketId') && changed.get('ticketId') !== undefined) {
			this.linkedClosed = false;
			this.selected = undefined;
		}
		if (changed.has('ticketId') || changed.has('tickets') || changed.has('hasRead')) this.selectLinkedTicket();
	}

	protected updated(changed: PropertyValues): void {
		const main = this.renderRoot.querySelector('.main');
		if (main !== this.observedMain) {
			if (this.observedMain) this.mainObserver?.unobserve(this.observedMain);
			if (main) this.mainObserver?.observe(main);
			this.observedMain = main ?? undefined;
		}
		const dock = `${this.wide}:${this.wide && this.selected !== undefined}`;
		if (dock !== this.lastDock) {
			this.lastDock = dock;
			this.dispatchEvent(
				new CustomEvent('ay-dock-change', {
					detail: { docked: this.wide, split: this.wide && this.selected !== undefined },
					bubbles: true,
					composed: true,
				}),
			);
		}
		if (changed.has('selected') && this.selected) {
			const before = changed.get('selected') as TicketWithProject | undefined;
			if (!before || cardKey(before) !== cardKey(this.selected)) this.revealSelected();
			if (!this.wide)
				void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>('.drawer')?.focus());
		}
	}

	/** Lands on the selected row: its group opens and the row scrolls into view. */
	private revealSelected(): void {
		const selected = this.selected;
		if (!selected) return;
		const group =
			this.groupBy === 'status' ? selected.status : this.groupBy === 'project' ? ticketProjectKey(selected) : 'all';
		if (this.collapsed[group]) this.collapsed = { ...this.collapsed, [group]: false };
		const key = cardKey(selected);
		void this.updateComplete.then(() => {
			const card = [...this.renderRoot.querySelectorAll<AyTicketCard>('ay-ticket-card')].find(
				(element) => element.dataset.key === key,
			);
			if (!card) return;
			// Opening the pane narrows the list and its rows reflow taller: scroll once that layout has settled.
			void card.updateComplete.then(() =>
				requestAnimationFrame(() => requestAnimationFrame(() => card.scrollIntoView({ block: 'nearest' }))),
			);
		});
	}

	private async refresh(): Promise<void> {
		const sequence = ++this.refreshSequence;
		this.refreshing = true;
		try {
			const project = this.scopeProblem ? undefined : this.project || undefined;
			if (this.scopeProblem) return;
			// A project whose folder is known to be missing has nothing to load; asking only logs a failed request.
			if (this.scopedProject?.unavailable) {
				this.tickets = [];
				this.hasRead = true;
				this.loadError = '';
				return;
			}
			const tickets = await this.client.list({ project, archived: true });
			if (sequence !== this.refreshSequence || !this.isConnected) return;
			this.tickets = tickets;
			this.hasRead = true;
			this.loadError = '';
			this.lastLoaded = new Date();
			// Hosts that show counts outside the list (a projects rail) refresh them from this.
			this.dispatchEvent(new CustomEvent('ay-refreshed', { bubbles: true, composed: true }));
			if (this.selected) {
				const key = ticketProjectKey(this.selected);
				const id = this.selected.id;
				this.selected = tickets.find((ticket) => ticketProjectKey(ticket) === key && ticket.id === id);
			}
			if (this.metaError) void this.loadMeta();
		} catch (error) {
			if (sequence !== this.refreshSequence || !this.isConnected) return;
			this.loadError = error instanceof Error ? error.message : 'Failed to load tickets';
		} finally {
			if (sequence === this.refreshSequence && this.isConnected) this.refreshing = false;
		}
	}

	/** A `ticket-id` link lands on its ticket once the list has loaded; unscoped links need a project. */
	private selectLinkedTicket(): void {
		if (!this.ticketId || this.linkedClosed || !this.hasRead || this.selected) return;
		const [linkProject, linkId] = this.ticketId.includes('/')
			? this.ticketId.split('/')
			: [this.project, this.ticketId];
		const found = linkedTicket(this.tickets, linkProject ?? '', linkId ?? '');
		if (found) this.selected = found;
	}

	/** Why a `ticket-id` link did not land, shown in the detail slot. */
	private get linkMiss(): { id: string; matches: TicketWithProject[] } | undefined {
		if (!this.ticketId || this.linkedClosed || !this.hasRead || this.selected) return undefined;
		const id = this.ticketId.split('/').pop() ?? '';
		return { id, matches: this.project ? [] : this.tickets.filter((ticket) => ticket.id === id) };
	}

	// ---------- view state ----------

	private setView(patch: Partial<ViewState>): void {
		this.view = { ...this.view, ...patch };
		this.persist();
	}

	private persist(push = false): void {
		storeView(this.view);
		if (!this.urlState) return;
		const selected = this.selected;
		const ticket = selected ? (this.project ? selected.id : `${ticketProjectKey(selected)}/${selected.id}`) : null;
		writeViewToUrl(this.view, ticket, push);
	}

	/** Opening a ticket from the list, or closing it, is a step Back undoes; moving between open tickets is not. */
	private select(ticket: TicketWithProject | undefined): void {
		const before = this.selected;
		this.linkedClosed = true;
		this.selected = ticket;
		// Closing a ticket that opening put in history steps back, so the phone's back gesture afterwards
		// leaves the page instead of reopening it.
		// Closing the ticket that opening put in history never adds an entry, so Back never reopens it: step back
		// when the view is still the one it was opened from, otherwise rewrite this entry so a Show, search or
		// view change made meanwhile is kept.
		const openedFrom = (history.state as TicketOpenedState | null)?.ayTicketOpenedFrom;
		if (!ticket && before && this.urlState && openedFrom) {
			if (openedFrom === urlForView(this.view, null)) {
				storeView(this.view);
				history.back();
			} else {
				storeView(this.view);
				history.replaceState(null, '', urlForView(this.view, null));
			}
			void this.updateComplete.then(() => this.focusCard(before));
			return;
		}
		this.persist(!before !== !ticket);
		if (!ticket && before) void this.updateComplete.then(() => this.focusCard(before));
	}

	/** Back and Forward restore the ticket the address names. */
	private readonly onPopState = () => {
		const params = new URLSearchParams(location.search);
		this.view = viewFromUrl(location.search, preferencesOnly(this.view));
		const before = this.selected;
		if (before && !params.get('ticket')) void this.updateComplete.then(() => this.focusCard(before));
		this.selected = undefined;
		this.linkedClosed = false;
		this.ticketId = params.get('ticket') ?? '';
		this.selectLinkedTicket();
		// An older entry may predate a remembered Board, grouping or sort; the address says what is shown.
		writeViewToUrl(this.view, this.ticketId || null);
	};

	private focusCard(ticket: TicketWithProject): void {
		const key = cardKey(ticket);
		const card = [...this.renderRoot.querySelectorAll<AyTicketCard>('ay-ticket-card')].find(
			(candidate) => candidate.ticket && cardKey(candidate.ticket) === key,
		);
		card?.focusRow();
	}

	private toggleGroup(key: string): void {
		this.collapsed = { ...this.collapsed, [key]: !this.collapsed[key] };
		writeStorage(COLLAPSED_KEY, JSON.stringify(this.collapsed));
	}

	private setAllGroups(groups: Group[], collapse: boolean): void {
		const next = { ...this.collapsed };
		for (const group of groups) next[group.key] = collapse;
		this.collapsed = next;
		writeStorage(COLLAPSED_KEY, JSON.stringify(next));
	}

	private clearFilters(): void {
		this.setView({ projects: [], media: false, q: '' });
	}

	// ---------- toast ----------

	private showToast(detail: NotifyDetail): void {
		// An empty message withdraws the toast (the change is reported elsewhere, such as the open details).
		if (!detail.message) {
			this.toast = undefined;
			return;
		}
		this.toast = detail;
		// Where keyboard focus was when the toast appeared; its action button hands focus back there.
		// A press on the previous toast's own button is not a place to return to: that button is gone.
		const active = deepActiveElement();
		if (active && active !== document.body && !active.closest('.toast')) this.toastReturn = active as HTMLElement;
		this.armToast();
	}

	private toastReturn?: HTMLElement;

	/** `fromKey`: run by its shortcut, so focus is wherever the reader put it and stays there. */
	private async runToastAction(fromKey = false): Promise<void> {
		const action = this.toast?.action;
		const active = fromKey ? deepActiveElement() : null;
		this.toast = undefined;
		try {
			await action?.run();
			await this.updateComplete;
			if (active?.isConnected && active !== document.body) return;
			this.returnFocusAfterToast();
		} catch (error) {
			this.showToast({
				message: `${action?.label ?? 'That'} failed: ${error instanceof Error ? error.message : "the tickets service didn't answer"}.`,
			});
		}
	}

	/** After a toast's action: the ticket it opened, else where focus was before; never an unrelated row. */
	private returnFocusAfterToast(): void {
		if (this.selected) {
			this.focusCard(this.selected);
			return;
		}
		if (this.toastReturn?.isConnected) this.toastReturn.focus();
	}

	/** The toast sits after the whole list, out of Tab's reach: Ctrl+Z (⌘Z) runs its Undo from anywhere outside a field. */
	private readonly onUndoKey = (event: KeyboardEvent) => {
		if (event.key.toLowerCase() !== 'z' || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
		if (this.toast?.action?.label !== 'Undo') return;
		const target = event.composedPath()[0] as HTMLElement | undefined;
		if (target?.matches?.('input, textarea, select, [contenteditable="true"]')) return;
		event.preventDefault();
		void this.runToastAction(true);
	};

	/** A toast with an action stays long enough to reach it, and never leaves while pointed at or focused. */
	private armToast(): void {
		clearTimeout(this.toastTimer);
		this.toastTimer = setTimeout(
			() => {
				this.toast = undefined;
			},
			this.toast?.action ? 10_000 : 5000,
		);
	}

	private holdToast(): void {
		clearTimeout(this.toastTimer);
	}

	private onCreated(event: CustomEvent<TicketWithProject>): void {
		const ticket = event.detail;
		this.formOpen = false;
		// The new ticket opens, so it is in view however the list is sorted (Oldest first puts it at the end).
		void this.refresh().then(() => {
			const key = ticket?.id ? cardKey(ticket) : '';
			const fresh = this.tickets.find((candidate) => cardKey(candidate) === key);
			if (!fresh) return;
			this.select(fresh);
			void this.updateComplete.then(() => this.focusCard(fresh));
		});
		if (!ticket?.id) return;
		this.showToast({
			message: `#${ticket.id} created.`,
			action: {
				label: 'Improve with AI',
				run: async () => {
					this.select(ticket);
					const project = ticketProjectKey(ticket);
					try {
						this.showToast({ message: `Improving #${ticket.id} with AI…` });
						await this.client.enrich(project, ticket.id);
						await this.refresh();
						this.announceChange();
						// The open details report the rewrite, with its Undo; a toast saying it again would offer a second Undo.
						if (this.toast?.message.startsWith('Improving')) this.toast = undefined;
					} catch (error) {
						this.showToast({ message: error instanceof Error ? error.message : 'Could not improve the ticket.' });
					}
				},
			},
		});
	}

	// ---------- menus ----------

	private openMenu(selector: string, event: Event): void {
		const menu = this.renderRoot.querySelector<AyMenu>(selector);
		void menu?.show(event.currentTarget as HTMLElement);
	}

	private get showItems(): MenuItem[] {
		const counts = this.showCounts;
		return (Object.keys(SHOW_LABELS) as Show[]).map((value) => ({
			value,
			label: SHOW_LABELS[value],
			count: counts[value],
			checked: this.view.show === value,
		}));
	}

	private get groupItems(): MenuItem[] {
		return [
			{ value: 'status', label: 'Status', checked: this.groupBy === 'status' },
			{ value: 'project', label: 'Project', checked: this.groupBy === 'project', disabled: Boolean(this.project) },
			{ value: 'none', label: 'No grouping', checked: this.groupBy === 'none' },
		];
	}

	private get sortItems(): MenuItem[] {
		return [
			...(Object.keys(SORT_LABELS) as ViewState['sort'][]).map((value) => ({
				value,
				label: SORT_LABELS[value],
				checked: this.view.sort === value,
			})),
		];
	}

	private async openFilter(event: Event): Promise<void> {
		const trigger = event.currentTarget as HTMLElement;
		if (this.filterOpen) {
			this.closeFilter(true);
			return;
		}
		this.filterTrigger = trigger;
		this.filterSheet = window.innerWidth < SHEET_BREAKPOINT;
		this.filterOpen = true;
		trigger.setAttribute('aria-expanded', 'true');
		await this.updateComplete;
		const pop = this.filterPop;
		if (!pop) return;
		if (!this.filterSheet) {
			const anchor = trigger.getBoundingClientRect();
			const width = pop.offsetWidth;
			const height = pop.offsetHeight;
			let left = anchor.left + anchor.width / 2 > window.innerWidth / 2 ? anchor.right - width : anchor.left;
			left = Math.max(8, Math.min(left, window.innerWidth - 8 - width));
			let top = anchor.bottom + 4;
			if (top + height > window.innerHeight - 8 && anchor.top - 4 - height > 8) top = anchor.top - 4 - height;
			top = Math.max(8, Math.min(top, window.innerHeight - 8 - height));
			pop.style.left = `${left}px`;
			pop.style.top = `${top}px`;
			pop.style.visibility = 'visible';
		}
		pop.querySelector<HTMLElement>('.mi:not(:disabled)')?.focus({ preventScroll: true });
		document.addEventListener('pointerdown', this.onFilterOutside, true);
		document.addEventListener('keydown', this.onFilterKey, true);
		window.addEventListener('resize', this.onFilterViewport);
		window.addEventListener('scroll', this.onFilterScroll, true);
	}

	private closeFilter(returnFocus: boolean): void {
		if (!this.filterOpen) return;
		this.filterOpen = false;
		this.filterTrigger?.setAttribute('aria-expanded', 'false');
		if (returnFocus) this.filterTrigger?.focus({ preventScroll: true });
		document.removeEventListener('pointerdown', this.onFilterOutside, true);
		document.removeEventListener('keydown', this.onFilterKey, true);
		window.removeEventListener('resize', this.onFilterViewport);
		window.removeEventListener('scroll', this.onFilterScroll, true);
	}

	private readonly onFilterOutside = (event: PointerEvent) => {
		const path = event.composedPath();
		const pop = this.filterPop;
		if (pop && path.includes(pop)) return;
		if (this.filterTrigger && path.includes(this.filterTrigger)) return;
		this.closeFilter(false);
	};

	private readonly onFilterKey = (event: KeyboardEvent) => {
		if (event.key === 'Escape') {
			event.stopPropagation();
			this.closeFilter(true);
		} else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			const rows = [...(this.filterPop?.querySelectorAll<HTMLElement>('.mi:not(:disabled)') ?? [])];
			const current = rows.indexOf(this.renderRoot.querySelector(':focus') as HTMLElement);
			rows[(current + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length]?.focus();
		}
	};

	private readonly onFilterViewport = () => this.closeFilter(false);

	private readonly onFilterScroll = (event: Event) => {
		const pop = this.filterPop;
		if (!pop || !event.composedPath().includes(pop)) this.closeFilter(false);
	};

	private toggleProjectFilter(key: string): void {
		const projects = this.view.projects.includes(key)
			? this.view.projects.filter((entry) => entry !== key)
			: [...this.view.projects, key];
		this.setView({ projects });
	}

	// ---------- keyboard ----------

	private readonly onHostKey = (event: KeyboardEvent) => {
		if (event.defaultPrevented) return;
		const path = event.composedPath();
		const target = path[0] as HTMLElement | undefined;
		const inField = target?.matches?.('input, textarea, select, [contenteditable="true"]');
		const editing = this.renderRoot.querySelector<AyTicketDetail>('ay-ticket-detail')?.isEditing ?? false;
		if (event.key === 'Escape' && this.selected && !this.formOpen && !inField && !editing) {
			this.select(undefined);
			return;
		}
		if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
		const card = path.find((node): node is AyTicketCard => (node as Element).localName === 'ay-ticket-card');
		if (!card || !target?.matches?.('.row, .card')) return;
		event.preventDefault();
		const cards = [...this.renderRoot.querySelectorAll<AyTicketCard>('ay-ticket-card')];
		const next = cards[cards.indexOf(card) + (event.key === 'ArrowDown' ? 1 : -1)];
		next?.focusRow();
	};

	// ---------- splitter ----------

	private clampWidth(width: number): number {
		const max = Math.max(MIN_DETAIL_WIDTH, this.hostWidth - MIN_LIST_WIDTH);
		return Math.min(max, Math.max(MIN_DETAIL_WIDTH, Math.round(width)));
	}

	private get paneWidth(): number {
		const auto = Math.min(MAX_AUTO_DETAIL_WIDTH, Math.max(DEFAULT_DETAIL_WIDTH, this.hostWidth * AUTO_DETAIL_SHARE));
		return this.clampWidth(this.detailWidth || auto);
	}

	private setDetailWidth(width: number): void {
		this.detailWidth = this.clampWidth(width);
		writeStorage(DETAIL_WIDTH_KEY, String(this.detailWidth));
	}

	private onSplitterDown(event: PointerEvent): void {
		event.preventDefault();
		const splitter = event.currentTarget as HTMLElement;
		try {
			splitter.setPointerCapture(event.pointerId);
		} catch {
			// synthetic pointer ids cannot be captured; dragging still works over the splitter
		}
		this.splitting = true;
		const startX = event.clientX;
		const startWidth = this.paneWidth;
		const onMove = (moveEvent: PointerEvent) => {
			this.detailWidth = this.clampWidth(startWidth + (startX - moveEvent.clientX));
		};
		const onUp = () => {
			this.splitting = false;
			splitter.removeEventListener('pointermove', onMove);
			splitter.removeEventListener('pointerup', onUp);
			splitter.removeEventListener('pointercancel', onUp);
			writeStorage(DETAIL_WIDTH_KEY, String(this.detailWidth));
		};
		splitter.addEventListener('pointermove', onMove);
		splitter.addEventListener('pointerup', onUp);
		splitter.addEventListener('pointercancel', onUp);
	}

	private onSplitterKey(event: KeyboardEvent): void {
		if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
		event.preventDefault();
		this.setDetailWidth(this.paneWidth + (event.key === 'ArrowLeft' ? 24 : -24));
	}

	// ---------- board drag ----------

	/** A change the list made itself; the host hears it the same way it hears a card's `ay-changed`. */
	private announceChange(): void {
		this.dispatchEvent(new CustomEvent('ay-changed', { bubbles: true, composed: true }));
	}

	private async onColumnDrop(event: DragEvent, status: string): Promise<void> {
		event.preventDefault();
		this.dragStatus = '';
		const raw = event.dataTransfer?.getData('application/x-ay-ticket');
		if (!raw) return;
		try {
			const { project, id } = JSON.parse(raw) as { project: string; id: string };
			const ticket = this.tickets.find((entry) => ticketProjectKey(entry) === project && entry.id === id);
			if (!ticket || ticket.status === status) return;
			const was = ticket.status;
			await this.client.patch(project, id, { status });
			await this.refresh();
			this.announceChange();
			this.showToast({
				message: `#${id} moved to ${statusName(status)}.`,
				action: {
					label: 'Undo',
					run: async () => {
						await this.client.patch(project, id, { status: was });
						await this.refresh();
						this.announceChange();
					},
				},
			});
		} catch (error) {
			this.showToast({ message: error instanceof Error ? error.message : 'Could not move the ticket.' });
		}
	}

	// ---------- render ----------

	private renderHead() {
		const scoped = this.scopedProject;
		const live = this.scoped.filter((ticket) => !ticket.archived);
		const open = live.filter((ticket) => ticket.status !== 'done').length;
		const inProgress = live.filter((ticket) => ticket.status === 'in_progress').length;
		const inReview = live.filter((ticket) => ticket.status === 'in_review').length;
		const title = scoped?.name ?? (this.project ? this.project : 'All projects');
		const chip = (count: number, label: string, status?: string) =>
			count > 0
				? html`<span class="chip ${status ? 'x' : ''}"
						>${status ? html`<span class="sdot" style="--_s: ${statusColor(status)}"></span>` : nothing}<b>${count}</b>
						${label}</span
					>`
				: nothing;
		const unavailable = Boolean(scoped?.unavailable) || Boolean(this.scopeProblem);
		return html`
			<div class="head">
				<div class="lead"><slot name="lead"><h1>${title}</h1></slot></div>
				<div class="chips" aria-label="Ticket counts">
					${this.hasRead ? html`${chip(open, 'open')}${chip(inProgress, 'in progress', 'in_progress')}${chip(inReview, 'in review', 'in_review')}` : nothing}
				</div>
				<span class="sp"></span>
				${this.phone && !unavailable ? this.renderViewSwitch() : nothing}
				<button
					class="btn btn-primary new"
					aria-label="New ticket"
					aria-haspopup="dialog"
					?disabled=${unavailable}
					data-tip=${unavailable ? "This project's ticket folder is missing, so new tickets can't be saved" : nothing}
					@click=${() => this.openForm()}
				>
					${icon('plus')}<span class="newl">New ticket</span>
				</button>
				<slot name="end"></slot>
			</div>
		`;
	}

	private openForm(): void {
		this.formOpen = true;
		void this.updateComplete.then(() => {
			const form = this.renderRoot.querySelector('ay-ticket-form') as
				| (HTMLElement & { focusTitle?: () => void })
				| null;
			form?.focusTitle?.();
		});
	}

	private renderToolbar() {
		const counts = this.showCounts;
		const shows = Object.keys(SHOW_LABELS) as Show[];
		const pills = [
			...(this.project
				? []
				: this.view.projects.map((key) => {
						const name = this.meta?.projects.find((project) => projectId(project) === key)?.name ?? key;
						return html`<span class="pill"
							>Project: ${name}<button aria-label="Remove project filter ${name}" @click=${() => this.toggleProjectFilter(key)}>
								${icon('x')}
							</button></span
						>`;
					})),
			this.view.media
				? html`<span class="pill"
						>Has media<button aria-label="Remove media filter" @click=${() => this.setView({ media: false })}>
							${icon('x')}
						</button></span
					>`
				: nothing,
		];
		return html`
			<div class="tbar">
				<label class="search">
					${icon('search')}
					<input
						class="q"
						type="search"
						placeholder=${this.narrow ? 'Search' : 'Search tickets'}
						aria-label="Search tickets"
						autocomplete="off"
						.value=${this.view.q}
						@input=${(event: Event) => this.setView({ q: (event.currentTarget as HTMLInputElement).value })}
					/>
					<button
						class="clear ${this.view.q ? '' : 'off'}"
						aria-label="Clear search"
						?disabled=${!this.view.q}
						@click=${(event: Event) => {
							event.preventDefault();
							this.setView({ q: '' });
							(event.currentTarget as HTMLElement).parentElement?.querySelector('input')?.focus();
						}}
					>
						${icon('x')}
					</button>
				</label>
				<div class="seg status" role="group" aria-label="Show">
					${shows.map(
						(show) => html`<button aria-pressed=${this.view.show === show} @click=${() => this.setView({ show })}>
							${SHOW_LABELS[show]}<span class="c">${counts[show]}</span>
						</button>`,
					)}
				</div>
				<button
					class="btn ssel"
					aria-haspopup="menu"
					aria-expanded="false"
					aria-label="Show ${SHOW_LABELS[this.view.show]}, ${counts[this.view.show]} tickets"
					@click=${(event: Event) => this.openMenu('ay-menu.show-menu', event)}
				>
					${SHOW_LABELS[this.view.show]}<span class="cb">${counts[this.view.show]}</span><span class="sp"></span>${icon('chev')}
				</button>
				<button class="btn addf" aria-haspopup="menu" aria-expanded="false" @click=${this.openFilter}>
					${icon('filter')}Filter${this.filterCount ? html` <span class="num">${this.filterCount}</span>` : nothing}
				</button>
				${
					this.filterCount
						? html`<div class="pills">
							${pills}<button class="btn sm ghost" @click=${() => this.clearFilters()}>Clear all</button>
						</div>`
						: nothing
				}
				<span class="sp"></span>
				${this.phone ? nothing : this.renderViewSwitch()}
				${
					// The board's columns carry their own counts; on a phone a total would sit alone on a line.
					this.countInListHead || (this.phone && this.view.view === 'board') ? nothing : this.renderCount()
				}
			</div>
		`;
	}

	/** On phones the toolbar has no room for it, so it sits in the header beside New ticket. */
	private renderViewSwitch() {
		return html`<div class="seg viewsw" role="group" aria-label="View">
			<button aria-label="List" aria-pressed=${this.view.view === 'list'} @click=${() => this.setView({ view: 'list' })}>
				${icon('list')}<span class="vl">List</span>
			</button>
			<button aria-label="Board" aria-pressed=${this.view.view === 'board'} @click=${() => this.setView({ view: 'board' })}>
				${icon('board')}<span class="vl">Board</span>
			</button>
		</div>`;
	}

	/** On phones the toolbar has no room for the count, so the list's own header carries it. */
	/** Below this list width the toolbar has no room left for the count, which would wrap onto a line of its own. */
	private get countInListHead(): boolean {
		return this.view.view === 'list' && (this.phone || (this.mainWidth > 0 && this.mainWidth < COUNT_IN_TOOLBAR_FROM));
	}

	private renderCount() {
		const visible = this.visible.length;
		return html`<span class="count" aria-live="polite"
			>${this.hasRead ? `${visible} ${visible === 1 ? 'ticket' : 'tickets'}` : ''}</span
		>`;
	}

	private renderListHead(groups: Group[]) {
		const anyOpen = groups.some((group) => !this.collapsed[group.key]);
		const collapsible = this.groupBy !== 'none' && groups.length >= 2;
		const label = anyOpen ? 'Collapse all groups' : 'Expand all groups';
		return html`
			<div class="lhead">
				<button
					class="mbtn grp-by"
					aria-haspopup="menu"
					aria-expanded="false"
					aria-label="Grouped by ${GROUP_LABELS[this.groupBy]}"
					@click=${(event: Event) => this.openMenu('ay-menu.group-menu', event)}
				>
					<span class="lw">Grouped by </span><b>${GROUP_LABELS[this.groupBy]}</b>${icon('chev')}
				</button>
				<button
					class="mbtn sort-by"
					aria-haspopup="menu"
					aria-expanded="false"
					aria-label="Sorted ${SORT_LABELS[this.view.sort]}"
					@click=${(event: Event) => this.openMenu('ay-menu.sort-menu', event)}
				>
					<span class="lw">Sorted </span><b>${SORT_LABELS[this.view.sort]}</b>${icon('chev')}
				</button>
				<span class="sp"></span>
				${this.countInListHead ? this.renderCount() : nothing}
				<button
					class="btn sm icon ghost cab ${collapsible ? '' : 'off'}"
					aria-label=${label}
					?disabled=${!collapsible}
					@click=${() => this.setAllGroups(groups, anyOpen)}
				>
					${icon(anyOpen ? 'collapseAll' : 'expandAll')}
				</button>
			</div>
		`;
	}

	private renderCard(ticket: TicketWithProject, board: boolean) {
		const key = cardKey(ticket);
		const selectedKey = this.selected ? cardKey(this.selected) : '';
		return html`<ay-ticket-card
			data-key=${key}
			.ticket=${ticket}
			.client=${this.client}
			.meta=${this.meta}
			.now=${this.now}
			?hideProject=${Boolean(this.project) || (!board && this.groupBy === 'project')}
			?showStatus=${!board && this.groupBy !== 'status'}
			?showMedia=${this.showMedia}
			?compact=${!board && this.narrow}
			?selected=${key === selectedKey}
			?board=${board}
		></ay-ticket-card>`;
	}

	private renderEmpty() {
		const scoped = this.scopedProject;
		if (!this.scoped.length) {
			return html`<div class="empty">
				<h3>No tickets in ${scoped?.name ?? 'any project'} yet</h3>
				<p>Capture the first one. A title is enough to start.</p>
				<div class="acts">
					<button class="btn btn-primary" @click=${() => this.openForm()}>${icon('plus')}New ticket</button>
				</div>
			</div>`;
		}
		const { q, show } = this.view;
		const showWord = show === 'all' ? '' : `${SHOW_LABELS[show].toLowerCase()} `;
		return html`<div class="empty">
			<h3>No ${showWord}tickets match${q ? ` “${q}”` : ' these filters'}</h3>
			<p>${this.scoped.length} tickets in ${scoped?.name ?? 'all projects'} are hidden by the filters above.</p>
			<div class="acts">
				${q ? html`<button class="btn sm" @click=${() => this.setView({ q: '' })}>Remove search “${q}”</button>` : nothing}
				${
					show !== 'all' && this.scoped.some((ticket) => this.matchesFilters(ticket))
						? html`<button class="btn sm" @click=${() => this.setView({ show: 'all' })}>Show all statuses</button>`
						: nothing
				}
				${this.filterCount ? html`<button class="btn sm" @click=${() => this.setView({ projects: [], media: false })}>Remove filters</button>` : nothing}
			</div>
		</div>`;
	}

	private renderList() {
		const visible = this.visible;
		const groups = this.groups(visible);
		const head = this.renderListHead(groups);
		if (!visible.length) return html`${head}<div class="scroll">${this.renderEmpty()}</div>`;
		const showStatus = this.groupBy !== 'status';
		const showMedia = this.showMedia;
		const hideProject = Boolean(this.project) || this.groupBy === 'project';
		return html`
			${head}
			<div class="scroll">
				<div class="colh" aria-hidden="true" style="grid-template-columns: ${rowColumns(showStatus, showMedia)}">
					<span>ID</span><span>Title</span>${showStatus ? html`<span>Status</span>` : nothing}
					<span>${hideProject ? '' : 'Project'}</span>${showMedia ? html`<span>Media</span>` : nothing}<span class="r">Last change</span><span></span>
				</div>
				${groups.map((group) => {
					const open = !this.collapsed[group.key];
					return html`<section>
						<button class="grp" aria-expanded=${open} @click=${() => this.toggleGroup(group.key)}>
							<span class="chev">${icon('chev')}</span>
							${this.groupBy === 'status' ? html`<span class="sdot" style="--_s: ${statusColor(group.key)}"></span>` : nothing}
							${group.label} <span class="c">${group.tickets.length}</span>
							${this.groupBy === 'status' && group.key === 'in_progress' ? html`<span class="hint">Started, not finished</span>` : nothing}
						</button>
						${open ? html`<div class="rows" role="list" aria-label=${group.label}>${repeat(this.sorted(group.tickets), cardKey, (ticket) => this.renderCard(ticket, false))}</div>` : nothing}
					</section>`;
				})}
			</div>
		`;
	}

	private renderBoard() {
		const visible = this.visible;
		const statuses = this.statuses;
		const columns = this.phone
			? `repeat(${statuses.length}, minmax(240px, 82%))`
			: `repeat(${statuses.length}, minmax(${BOARD_COLUMN_MIN}px, 1fr))`;
		return html`<div class="board" style="grid-template-columns: ${columns}">
			${statuses.map((status) => {
				const inColumn = this.sorted(visible.filter((ticket) => ticket.status === status));
				const hidden =
					this.view.show === 'open' && status === 'done'
						? this.scoped.filter(
								(ticket) => ticket.status === 'done' && !ticket.archived && this.matchesFilters(ticket),
							).length
						: 0;
				return html`<div
					class="col ${this.dragStatus === status ? 'over' : ''}"
					@dragover=${(event: DragEvent) => {
						event.preventDefault();
						if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
						this.dragStatus = status;
					}}
					@dragleave=${(event: DragEvent) => {
						const column = event.currentTarget as HTMLElement;
						if (!column.contains(event.relatedTarget as Node)) this.dragStatus = '';
					}}
					@drop=${(event: DragEvent) => void this.onColumnDrop(event, status)}
				>
					<h3>
						<span class="sdot" style="--_s: ${statusColor(status)}"></span>${statusName(status)}
						${hidden ? html`<span class="c" data-tip="Hidden by the Show filter">${hidden} hidden</span>` : html`<span class="c">${inColumn.length}</span>`}
					</h3>
					<div class="cards" role="list" aria-label=${statusName(status)}>
						${
							inColumn.length
								? repeat(inColumn, cardKey, (ticket) => this.renderCard(ticket, true))
								: html`<div class="colempty">
									${
										hidden
											? html`${hidden} done ${hidden === 1 ? 'ticket is' : 'tickets are'} hidden. Choose Done or All above.`
											: 'Nothing here.'
									}
								</div>`
						}
					</div>
				</div>`;
			})}
		</div>`;
	}

	private renderMissingStore(project: ProjectMeta) {
		return html`<div class="scroll">
			<div class="empty left">
				<h3>${icon('alert')} Can't find the ${project.name} tickets</h3>
				<p>
					The folder that holds them isn't where it used to be: ${plainReason(project.unavailable ?? '')}. The tickets
					are safe and show again once the folder is back.
				</p>
				<dl class="kv">
					<dt>It was at</dt>
					<dd><code>${project.location.dataDir}</code></dd>
				</dl>
				<p>If you moved it, run this in a terminal, with the folder's new location in place of NEW-FOLDER:</p>
				<div class="cmd">
					<code>tickets adopt NEW-FOLDER</code>
					<button class="btn sm" @click=${() => this.copyText('tickets adopt NEW-FOLDER', 'Command copied.')}>
						${icon('copy')}Copy
					</button>
				</div>
			</div>
		</div>`;
	}

	private async copyText(text: string, message: string): Promise<void> {
		try {
			await navigator.clipboard.writeText(text);
			this.showToast({ message });
		} catch {
			this.showToast({ message: 'Copying needs clipboard access. Select the text instead.' });
		}
	}

	/** Asks the host to change scope; with `url-state` and no handler, the list navigates itself. */
	private requestScope(project: string): void {
		const event = new CustomEvent('ay-scope-request', {
			detail: { project },
			bubbles: true,
			composed: true,
			cancelable: true,
		});
		if (this.dispatchEvent(event) && this.urlState) location.assign(project ? `/${encodeURIComponent(project)}` : '/');
	}

	private renderScopeProblem() {
		const problem = this.scopeProblem;
		if (!problem) return nothing;
		if (problem.kind === 'missing') {
			return html`<div class="scroll">
				<div class="empty">
					<h3>No project matches “${this.project}”</h3>
					<p>It may have been renamed. Project links use the project ID, which never changes.</p>
					<div class="acts"><button class="btn" @click=${() => this.requestScope('')}>Show all projects</button></div>
				</div>
			</div>`;
		}
		return html`<div class="scroll">
			<div class="empty">
				<h3>${problem.matches.length} projects are named “${this.project}”</h3>
				<p>Pick the one you meant. Its link uses the project ID from now on.</p>
				<div class="acts">
					${problem.matches.map(
						(project) =>
							html`<button class="btn sm" @click=${() => this.requestScope(projectId(project))}>
								${project.name} in ${project.repoPath}
							</button>`,
					)}
				</div>
			</div>
		</div>`;
	}

	private renderLoadProblem() {
		if (!this.loadError) return nothing;
		if (this.hasRead) {
			return html`<div class="banner" role="alert">
				${icon('alert')}<span
					>Can't reach the tickets service. Showing the list as of ${this.lastLoaded ? clockTime(this.lastLoaded) : 'the last load'};
					changes are paused.</span
				><span class="sp"></span
				><button class="btn sm" ?disabled=${this.refreshing} @click=${() => this.refresh()}>Retry now</button>
			</div>`;
		}
		return html`<div class="scroll">
			<div class="empty" role="alert">
				<h3>Can't reach the tickets service</h3>
				<p>Nothing answered at <code>${this.apiBase}</code>. Start it by running <code>tickets serve</code> in a terminal, then retry.</p>
				<div class="acts">
					<button class="btn" ?disabled=${this.refreshing} @click=${() => this.refresh()}>Retry</button>
				</div>
			</div>
		</div>`;
	}

	/** A selected ticket the list hides gets the one reason it is hidden and the one way back into view. */
	private renderHiddenSelection() {
		const selected = this.selected;
		// While a toast reports the change that moved it ("#0020 is back in Open."), the banner would say it twice.
		if (!selected || this.toast || this.view.view !== 'list' || this.visible.includes(selected)) return nothing;
		// The open details already say an archived ticket is archived, with Unarchive beside it.
		if (selected.archived && this.view.show !== 'archived') return nothing;
		const where: Show = selected.archived ? 'archived' : this.matchesShow(selected, 'open') ? 'open' : 'done';
		const [message, label, change] = !this.matchesShow(selected, this.view.show)
			? [
					`#${selected.id} is in ${SHOW_LABELS[where]}, not ${SHOW_LABELS[this.view.show]}.`,
					`Go to ${SHOW_LABELS[where]}`,
					{ show: where },
				]
			: !this.matchesQuery(selected, this.view.q)
				? [`#${selected.id} doesn't match the search “${this.view.q}”.`, 'Clear search', { q: '' }]
				: [`#${selected.id} is hidden by the filters.`, 'Remove filters', { q: '', projects: [], media: false }];
		return html`<div class="banner" role="status">
			${icon('alert')}<span>${message}</span><span class="sp"></span>
			<button
				class="btn sm"
				@click=${async () => {
					this.setView(change as Partial<ViewState>);
					await this.updateComplete;
					this.focusCard(selected);
				}}
			>
				${label}
			</button>
		</div>`;
	}

	private renderBody() {
		const scoped = this.scopedProject;
		if (this.scopeProblem) return this.renderScopeProblem();
		if (scoped?.unavailable) return this.renderMissingStore(scoped);
		if (this.loadError && !this.hasRead) return this.renderLoadProblem();
		if (!this.hasRead) return html`<div class="scroll" aria-busy="true"></div>`;
		return html`${this.renderLoadProblem()}${this.renderHiddenSelection()}${
			this.view.view === 'board' ? this.renderBoard() : this.renderList()
		}`;
	}

	private renderLinkMiss() {
		const miss = this.linkMiss;
		if (!miss) return nothing;
		const close = () => {
			this.linkedClosed = true;
			this.persist();
		};
		if (miss.matches.length) {
			return html`<div class="empty">
				<h3>Which #${miss.id} did you mean?</h3>
				<p>Ticket numbers repeat across projects. Pick the project.</p>
				<div class="acts">
					${miss.matches.map(
						(ticket) =>
							html`<button class="btn sm" @click=${() => this.select(ticket)}>#${ticket.id} in ${ticket.project}</button>`,
					)}
				</div>
			</div>`;
		}
		const name = this.scopedProject?.name ?? 'this project';
		return html`<div class="empty">
			<h3>Ticket #${miss.id} isn't in ${name}</h3>
			<p>It may have been deleted, or the link was made on another computer.</p>
			<div class="acts"><button class="btn sm" @click=${close}>Back to ${name}</button></div>
		</div>`;
	}

	private renderDetail() {
		const content = this.selected
			? html`<ay-ticket-detail docked .ticket=${this.selected} .client=${this.client} .meta=${this.meta}></ay-ticket-detail>`
			: this.renderLinkMiss();
		if (content === nothing) return { side: nothing, overlay: nothing };
		if (this.wide) {
			return {
				side: html`<div
						class="split-h ${this.splitting ? 'drag' : ''}"
						role="separator"
						tabindex="0"
						aria-orientation="vertical"
						aria-label="Resize the details pane"
						aria-valuenow=${this.paneWidth}
						aria-valuemin=${MIN_DETAIL_WIDTH}
						@pointerdown=${this.onSplitterDown}
						@keydown=${this.onSplitterKey}
						@dblclick=${() => {
							this.detailWidth = 0;
							writeStorage(DETAIL_WIDTH_KEY, '');
						}}
					></div>
					<aside class="pane" aria-label="Ticket details" style="width: ${this.paneWidth}px">${content}</aside>`,
				overlay: nothing,
			};
		}
		return {
			side: nothing,
			overlay: html`<div class="scrim" @click=${() => this.select(undefined)}></div>
				<aside
					class="drawer ${this.phone ? 'full' : ''}"
					role="dialog"
					aria-modal="true"
					aria-label=${this.selected ? `Ticket ${this.selected.id}` : 'Ticket details'}
					tabindex="-1"
				>
					${content}
				</aside>`,
		};
	}

	private renderFilterPop() {
		if (!this.filterOpen) return nothing;
		const projects = this.meta?.projects ?? [];
		const check = (on: boolean) => html`<span class="tick">${on ? icon('check') : nothing}</span>`;
		return html`
			${this.filterSheet ? html`<div class="fscrim" @click=${() => this.closeFilter(true)}></div>` : nothing}
			<div class="fpop ${this.filterSheet ? 'sheet' : ''}" role="menu" aria-label="Filter">
				${
					this.project
						? nothing
						: html`<div class="ml">Project</div>
							${projects.map((project) => {
								const key = projectId(project);
								const on = this.view.projects.includes(key);
								return html`<button
									class="mi"
									role="menuitemcheckbox"
									aria-checked=${on}
									@click=${() => this.toggleProjectFilter(key)}
								>
									<span>${project.name}</span>
									<span class="end"
										>${
											project.unavailable
												? html`<span class="warn" role="img" aria-label="Can't find this project's folder">${icon('alert')}</span>`
												: nothing
										}${check(on)}</span
									>
								</button>`;
							})}
							<hr />`
				}
				<button
					class="mi"
					role="menuitemcheckbox"
					aria-checked=${this.view.media}
					@click=${() => this.setView({ media: !this.view.media })}
				>
					<span>Has media</span><span class="end">${check(this.view.media)}</span>
				</button>
			</div>
		`;
	}

	render() {
		const { side, overlay } = this.renderDetail();
		return html`
			<div
				class="tk ${this.phone ? 'phone' : ''}"
				?inert=${overlay !== nothing}
				@ay-changed=${() => this.refresh()}
				@ay-notify=${(event: CustomEvent<NotifyDetail>) => this.showToast(event.detail)}
				@ay-open=${(event: CustomEvent<TicketWithProject>) => this.select(event.detail)}
				@ay-close=${() => this.select(undefined)}
			>
				<section
					class="main ${this.narrow ? 'narrow' : ''} ${this.mainWidth > 0 && this.mainWidth <= TINY_LIST ? 'tiny' : ''}"
					aria-label="Tickets"
				>
					${this.renderHead()}
					${this.scopeProblem || this.scopedProject?.unavailable || (this.loadError && !this.hasRead) ? nothing : this.renderToolbar()}
					${this.renderBody()}
				</section>
				${side}
			</div>
			<div
				@ay-changed=${() => this.refresh()}
				@ay-notify=${(event: CustomEvent<NotifyDetail>) => this.showToast(event.detail)}
				@ay-open=${(event: CustomEvent<TicketWithProject>) => this.select(event.detail)}
				@ay-close=${() => this.select(undefined)}
			>
				${overlay}
			</div>
			<ay-menu class="show-menu" heading="Show" sheet .items=${this.showItems} @ay-pick=${(event: CustomEvent<{ value: Show }>) => this.setView({ show: event.detail.value })}></ay-menu>
			<ay-menu class="group-menu" heading="Group by" .items=${this.groupItems} @ay-pick=${(event: CustomEvent<{ value: ViewState['group'] }>) => this.setView({ group: event.detail.value })}></ay-menu>
			<ay-menu class="sort-menu" heading="Sort within groups" .items=${this.sortItems} @ay-pick=${(
				event: CustomEvent<{ value: string }>,
			) => {
				if (event.detail.value in SORT_LABELS) this.setView({ sort: event.detail.value as ViewState['sort'] });
			}}></ay-menu>
			${this.renderFilterPop()}
			<ay-dialog heading="New ticket" ?open=${this.formOpen} @ay-dialog-close=${() => {
				this.formOpen = false;
			}}>
				<ay-ticket-form
					.client=${this.client}
					project=${this.project}
					@ay-created=${(event: CustomEvent<TicketWithProject>) => this.onCreated(event)}
					@ay-cancel=${() => {
						this.formOpen = false;
					}}
				></ay-ticket-form>
			</ay-dialog>
			${
				this.toast
					? html`<div
						class="toast"
						role="status"
						@mouseenter=${this.holdToast}
						@mouseleave=${this.armToast}
						@focusin=${this.holdToast}
						@focusout=${this.armToast}
					>
						<span>${this.toast.message}</span>
						${
							this.toast.action
								? html`<button
									class="btn sm"
									aria-keyshortcuts=${this.toast.action.label === 'Undo' ? 'Control+Z Meta+Z' : nothing}
									@click=${() => this.runToastAction()}
								>
									${this.toast.action.label}${this.toast.action.label === 'Undo' ? html`<kbd class="ks">${UNDO_KEYS}</kbd>` : nothing}
								</button>`
								: nothing
						}
					</div>`
					: nothing
			}
		`;
	}
}
