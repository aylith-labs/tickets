import { el, glyph } from './dom';
import { attachPopover } from './popover';

export const THEME_KEY = 'ay-theme';
export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

const NAMES: Record<Theme, string> = { system: 'System', light: 'Light', dark: 'Dark' };
const GLYPHS = { system: 'monitor', light: 'sun', dark: 'moon' } as const;

export const nextTheme = (theme: Theme): Theme => THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length] ?? 'system';

export const readTheme = (): Theme => {
	try {
		const stored = localStorage.getItem(THEME_KEY);
		return THEMES.includes(stored as Theme) ? (stored as Theme) : 'system';
	} catch {
		return 'system';
	}
};

/** System leaves data-theme unset so the stylesheet follows prefers-color-scheme; the same rule as the pre-paint script. */
export const applyTheme = (theme: Theme): void => {
	if (theme === 'system') delete document.documentElement.dataset.theme;
	else document.documentElement.dataset.theme = theme;
};

/** One icon button cycling System, Light and Dark; `restore` re-applies the choice after the optional shell. */
export function createThemeButton(): { button: HTMLButtonElement; restore: () => void } {
	let theme = readTheme();
	const button = el('button', { type: 'button', class: 'btn icon ghost theme', slot: 'end' });
	const paint = () => {
		button.replaceChildren(glyph(GLYPHS[theme]));
		button.setAttribute('aria-label', `Color theme: ${NAMES[theme]}`);
	};
	applyTheme(theme);
	paint();
	const tip = attachPopover(button, () =>
		el('span', {}, `Theme: ${NAMES[theme]}. Click for ${NAMES[nextTheme(theme)]}.`),
	);
	button.addEventListener('click', () => {
		theme = nextTheme(theme);
		try {
			localStorage.setItem(THEME_KEY, theme);
		} catch {
			// Storage unavailable: the choice lasts for this page only.
		}
		applyTheme(theme);
		paint();
		tip.refresh();
	});
	return { button, restore: () => applyTheme(theme) };
}
