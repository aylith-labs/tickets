let sequence = 0;

/** Below the trigger, aligned to its edge on the side it sits; flipped above when short of room; clamped. */
export function placeBeside(trigger: HTMLElement, pop: HTMLElement): void {
	const anchor = trigger.getBoundingClientRect();
	const width = pop.offsetWidth;
	const height = pop.offsetHeight;
	let left = anchor.left + anchor.width / 2 > innerWidth / 2 ? anchor.right - width : anchor.left;
	left = Math.max(8, Math.min(left, innerWidth - 8 - width));
	let top = anchor.bottom + 6;
	if (top + height > innerHeight - 8 && anchor.top - 6 - height > 8) top = anchor.top - 6 - height;
	top = Math.max(8, Math.min(top, innerHeight - 8 - height));
	pop.style.left = `${left}px`;
	pop.style.top = `${top}px`;
	pop.style.visibility = 'visible';
}

/** Hover/focus popover on a button (tap toggles on touch), placed before it shows; content rebuilt per open. */
export function attachPopover(trigger: HTMLElement, content: () => Node): { refresh: () => void; dispose: () => void } {
	// The hover card is this trigger's tooltip; the shared tooltip stays off it.
	trigger.setAttribute('data-tip-off', '');
	const id = `pop-${++sequence}`;
	let pop: HTMLElement | undefined;
	let hideTimer: ReturnType<typeof setTimeout> | undefined;
	const hide = () => {
		clearTimeout(hideTimer);
		pop?.remove();
		pop = undefined;
		trigger.removeAttribute('aria-describedby');
		trigger.setAttribute('aria-expanded', 'false');
		document.removeEventListener('pointerdown', onOutside, true);
	};
	const onOutside = (event: PointerEvent) => {
		const path = event.composedPath();
		if (!path.includes(trigger) && !(pop && path.includes(pop))) hide();
	};
	const show = () => {
		clearTimeout(hideTimer);
		if (pop) return;
		pop = document.createElement('div');
		pop.className = 'pop';
		pop.id = id;
		pop.setAttribute('role', 'tooltip');
		pop.append(content());
		pop.addEventListener('pointerenter', () => clearTimeout(hideTimer));
		pop.addEventListener('pointerleave', later);
		document.body.append(pop);
		placeBeside(trigger, pop);
		trigger.setAttribute('aria-describedby', id);
		trigger.setAttribute('aria-expanded', 'true');
		document.addEventListener('pointerdown', onOutside, true);
	};
	const later = () => {
		clearTimeout(hideTimer);
		hideTimer = setTimeout(hide, 120);
	};
	const onEnter = (event: PointerEvent) => {
		if (event.pointerType === 'mouse') show();
	};
	const onLeave = (event: PointerEvent) => {
		if (event.pointerType === 'mouse') later();
	};
	const onClick = () => {
		if (pop && !trigger.matches(':hover')) hide();
		else show();
	};
	const onKey = (event: KeyboardEvent) => {
		if (event.key === 'Escape' && pop) {
			event.stopPropagation();
			hide();
		}
	};
	trigger.setAttribute('aria-expanded', 'false');
	trigger.addEventListener('pointerenter', onEnter);
	trigger.addEventListener('pointerleave', onLeave);
	trigger.addEventListener('focus', show);
	trigger.addEventListener('blur', hide);
	trigger.addEventListener('click', onClick);
	trigger.addEventListener('keydown', onKey);
	addEventListener('scroll', hide, true);
	addEventListener('resize', hide);
	return {
		refresh: () => {
			if (!pop) return;
			pop.replaceChildren(content());
			placeBeside(trigger, pop);
		},
		dispose: () => {
			hide();
			removeEventListener('scroll', hide, true);
			removeEventListener('resize', hide);
		},
	};
}
