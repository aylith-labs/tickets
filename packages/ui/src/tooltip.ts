/** One themed tooltip for every component: `data-tip` text, or an icon-only control's aria-label; `data-tip-when="cut"` only while truncated. */

const SHOW_DELAY = 450;
/** Moving from one tipped control to the next within this window shows the next tip at once. */
const WARM_WINDOW = 300;
const GAP = 6;
const EDGE = 8;

let installed = false;
let tip: HTMLDivElement | undefined;
let current: Element | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let hiddenAt = 0;
let tabbing = false;

const STYLE = `
.ay-tooltip {
	position: fixed;
	inset: auto;
	margin: 0;
	z-index: 2147483647;
	pointer-events: none;
	box-sizing: border-box;
	width: max-content;
	max-width: min(320px, calc(100vw - ${EDGE * 2}px));
	padding: 5px 9px;
	border: 1px solid var(--ay-tooltip-border, rgba(255, 255, 255, 0.12));
	border-radius: 6px;
	background: var(--ay-tooltip-bg, #2a2723);
	color: var(--ay-tooltip-fg, #f6f2ec);
	box-shadow: 0 4px 14px rgba(0, 0, 0, 0.22);
	font: 500 12px/1.4 var(--ay-font, system-ui, sans-serif);
	overflow-wrap: anywhere;
	opacity: 0;
	transition: opacity 0.12s ease;
}
.ay-tooltip.on { opacity: 1; }
@media (prefers-reduced-motion: reduce) { .ay-tooltip { transition: none; } }
`;

const iconOnly = (node: Element): boolean =>
	(node instanceof HTMLButtonElement || node instanceof HTMLAnchorElement) &&
	node.hasAttribute('aria-label') &&
	// A label kept as hidden text (an icon-only state of a labelled button) still leaves only the icon in view.
	!node.innerText.trim();

const carries = (node: Element): boolean => node.hasAttribute('data-tip') || iconOnly(node);

/** The nearest element in the event's path that carries a tip, crossing shadow roots. */
function tipTarget(event: Event): Element | undefined {
	for (const node of event.composedPath()) {
		if (!(node instanceof Element)) continue;
		if (node.hasAttribute('data-tip-off')) return undefined;
		if (carries(node)) return node;
		if (node === document.body) return undefined;
	}
	return undefined;
}

/** The same walk from a focused element up through its ancestors and shadow hosts. */
function tipFrom(start: Element | null): Element | undefined {
	let node: Element | null = start;
	while (node && node !== document.body) {
		if (node.hasAttribute('data-tip-off')) return undefined;
		if (carries(node)) return node;
		node = node.parentElement ?? ((node.getRootNode() as ShadowRoot).host || null);
	}
	return undefined;
}

/** Focus inside a shadow root shows on the host as document.activeElement; follow it down. */
function deepActive(): Element | null {
	let active = document.activeElement;
	while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
	return active;
}

function textFor(target: Element): string {
	const text = target.getAttribute('data-tip') ?? target.getAttribute('aria-label') ?? '';
	if (target.getAttribute('data-tip-when') !== 'cut') return text;
	const shown = target.querySelector<HTMLElement>('.t') ?? (target as HTMLElement);
	const cut = shown.scrollWidth > shown.clientWidth + 1 || shown.scrollHeight > shown.clientHeight + 1;
	return cut ? text : '';
}

function element(): HTMLDivElement {
	if (tip?.isConnected) return tip;
	if (!document.getElementById('ay-tooltip-style')) {
		const style = document.createElement('style');
		style.id = 'ay-tooltip-style';
		style.textContent = STYLE;
		document.head.append(style);
	}
	tip = document.createElement('div');
	tip.className = 'ay-tooltip';
	tip.setAttribute('role', 'tooltip');
	tip.setAttribute('popover', 'manual');
	document.body.append(tip);
	return tip;
}

/** Below the target, centred; above when there is no room below; always inside the viewport. */
function place(box: HTMLElement, anchor: DOMRect): void {
	const width = box.offsetWidth;
	const height = box.offsetHeight;
	const left = Math.min(Math.max(EDGE, anchor.left + anchor.width / 2 - width / 2), innerWidth - width - EDGE);
	const below = anchor.bottom + GAP;
	const top = below + height + EDGE > innerHeight ? Math.max(EDGE, anchor.top - GAP - height) : below;
	box.style.left = `${Math.round(left)}px`;
	box.style.top = `${Math.round(top)}px`;
}

function show(target: Element): void {
	const text = textFor(target);
	if (!text || !target.isConnected) return;
	const box = element();
	box.textContent = text;
	if (!box.matches(':popover-open')) box.showPopover?.();
	place(box, target.getBoundingClientRect());
	box.classList.add('on');
}

function hide(): void {
	clearTimeout(timer);
	timer = undefined;
	if (current && tip?.classList.contains('on')) hiddenAt = performance.now();
	current = undefined;
	if (!tip) return;
	tip.classList.remove('on');
	if (tip.matches(':popover-open')) tip.hidePopover?.();
}

function arm(target: Element): void {
	if (target === current) return;
	hide();
	current = target;
	const warm = performance.now() - hiddenAt < WARM_WINDOW;
	timer = setTimeout(() => current === target && show(target), warm ? 0 : SHOW_DELAY);
}

/**
 * Installs the shared listeners once per document; every component calls it on connect.
 *
 * Pointer and focus moves BETWEEN two elements of one shadow root never reach the document as
 * pointerover/focusin (the retargeted target equals the related target), so this follows
 * pointermove, which always does, and reads keyboard focus after each key.
 */
export function installTooltips(): void {
	if (installed || typeof document === 'undefined') return;
	installed = true;
	document.addEventListener(
		'pointermove',
		(event) => {
			if ((event as PointerEvent).pointerType === 'touch') return;
			const target = tipTarget(event);
			if (target) arm(target);
			else if (current) hide();
		},
		{ capture: true, passive: true },
	);
	document.addEventListener(
		'pointerdown',
		() => {
			tabbing = false;
			hide();
		},
		true,
	);
	document.addEventListener('scroll', hide, true);
	document.addEventListener(
		'keydown',
		(event) => {
			if (event.key === 'Tab') tabbing = true;
			if (event.key === 'Escape' && current) hide();
		},
		true,
	);
	// Only focus the reader moved with the keyboard shows a tip; a dialog or menu placing focus does not.
	document.addEventListener(
		'keyup',
		() => {
			if (!tabbing) return;
			const target = tipFrom(deepActive());
			if (target) arm(target);
			else if (current) hide();
		},
		true,
	);
	document.documentElement.addEventListener('pointerleave', hide);
}

installTooltips();
