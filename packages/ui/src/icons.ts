import { html, svg, type TemplateResult } from 'lit';

/** Stroke icons on a 24-unit grid, drawn with the shared `.ico` class (round caps, so dots render). */
const paths = {
	alert: svg`<path d="M12 3 2 20h20Z"/><path d="M12 10v4M12 17h.01"/>`,
	board: svg`<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="10" rx="1"/><rect x="17" y="4" width="4" height="13" rx="1"/>`,
	check: svg`<path d="m5 12 5 5L20 7"/>`,
	chev: svg`<path d="m7 10 5 5 5-5"/>`,
	chevLeft: svg`<path d="m15 6-6 6 6 6"/>`,
	collapseAll: svg`<path d="M7 20l5-5 5 5"/><path d="M7 4l5 5 5-5"/>`,
	copy: svg`<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>`,
	edit: svg`<path d="M4 20h4L19 9l-4-4L4 16Z"/><path d="m13 7 4 4"/>`,
	expandAll: svg`<path d="M7 15l5 5 5-5"/><path d="M7 9l5-5 5 5"/>`,
	filter: svg`<path d="M4 5h16l-6 8v5l-4 2v-7Z"/>`,
	image: svg`<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="m21 16-5-5-9 8"/>`,
	info: svg`<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5h.01"/>`,
	link: svg`<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>`,
	list: svg`<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>`,
	menu: svg`<path d="M4 6h16M4 12h16M4 18h16"/>`,
	monitor: svg`<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>`,
	moon: svg`<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/>`,
	more: svg`<circle cx="12" cy="5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="19" r="1.2"/>`,
	play: svg`<path d="M4 17l6-5-6-5M12 19h8"/>`,
	plus: svg`<path d="M12 5v14M5 12h14"/>`,
	search: svg`<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>`,
	sparkle: svg`<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>`,
	sun: svg`<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>`,
	undo: svg`<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>`,
	x: svg`<path d="M6 6l12 12M18 6 6 18"/>`,
	upload: svg`<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>`,
	archive: svg`<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9M10 13h4"/>`,
};

export type IconName = keyof typeof paths;

export const icon = (name: IconName): TemplateResult =>
	html`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${paths[name]}</svg>`;
