/** Tiny DOM builders for the page chrome, which lives outside any shadow root. */

type Child = Node | string | null | undefined | false;

export function el<Tag extends keyof HTMLElementTagNameMap>(
	tag: Tag,
	attributes: Record<string, string | undefined> = {},
	...children: Child[]
): HTMLElementTagNameMap[Tag] {
	const element = document.createElement(tag);
	for (const [name, value] of Object.entries(attributes)) if (value !== undefined) element.setAttribute(name, value);
	for (const child of children) if (child) element.append(child);
	return element;
}

/** Same glyphs as packages/ui icons.ts, as SVG nodes for light-DOM chrome. */
const PATHS = {
	alert: ['M12 3 2 20h20Z', 'M12 10v4M12 17h.01'],
	chev: ['m7 10 5 5 5-5'],
	info: ['M12 11v5.5M12 7.5h.01'],
	monitor: ['M8 20h8M12 16v4'],
	moon: ['M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z'],
	sun: ['M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'],
} as const;

export type GlyphName = keyof typeof PATHS;

const SVG = 'http://www.w3.org/2000/svg';

export function glyph(name: GlyphName): SVGSVGElement {
	const root = document.createElementNS(SVG, 'svg');
	root.setAttribute('class', 'ico');
	root.setAttribute('viewBox', '0 0 24 24');
	root.setAttribute('aria-hidden', 'true');
	const shape = (tag: string, attributes: Record<string, string>) => {
		const node = document.createElementNS(SVG, tag);
		for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
		root.append(node);
	};
	if (name === 'info') shape('circle', { cx: '12', cy: '12', r: '9' });
	if (name === 'monitor') shape('rect', { x: '3', y: '4', width: '18', height: '12', rx: '2' });
	if (name === 'sun') shape('circle', { cx: '12', cy: '12', r: '4' });
	for (const path of PATHS[name]) shape('path', { d: path });
	return root;
}
