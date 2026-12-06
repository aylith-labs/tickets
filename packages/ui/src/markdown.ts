/** A small markdown subset parsed to a plain tree; the component maps it to templates, so raw HTML is only ever text. */

export type Inline =
	| { kind: 'text'; text: string }
	| { kind: 'strong'; children: Inline[] }
	| { kind: 'em'; children: Inline[] }
	| { kind: 'code'; text: string }
	| { kind: 'link'; href: string; children: Inline[] };

export type ListItem = { children: Inline[]; sublist?: Block };

export type Block =
	| { kind: 'heading'; level: number; children: Inline[] }
	| { kind: 'paragraph'; children: Inline[] }
	| { kind: 'list'; ordered: boolean; items: ListItem[] }
	| { kind: 'code'; text: string }
	| { kind: 'quote'; children: Block[] }
	| { kind: 'rule' };

const SAFE_HREF = /^(https?:|mailto:)/i;

/** Only http, https and mailto survive; anything else (javascript:, data:, relative) is not a link. */
export const safeHref = (href: string): string | undefined => (SAFE_HREF.test(href.trim()) ? href.trim() : undefined);

/** Media lives at http(s) or on this daemon (a root path); javascript:, data: and protocol-relative URLs are refused. */
export const safeMediaUrl = (url: string): string | undefined => {
	const trimmed = url.trim();
	if (/^https?:\/\//i.test(trimmed)) return trimmed;
	return trimmed.startsWith('/') && !trimmed.startsWith('//') ? trimmed : undefined;
};

export function parseInline(source: string): Inline[] {
	const out: Inline[] = [];
	let text = '';
	const flush = () => {
		if (text) out.push({ kind: 'text', text });
		text = '';
	};
	let index = 0;
	while (index < source.length) {
		const rest = source.slice(index);
		const code = /^`([^`]+)`/.exec(rest);
		if (code) {
			flush();
			out.push({ kind: 'code', text: code[1] ?? '' });
			index += code[0].length;
			continue;
		}
		const strong = /^(\*\*|__)(.+?)\1/.exec(rest);
		if (strong) {
			flush();
			out.push({ kind: 'strong', children: parseInline(strong[2] ?? '') });
			index += strong[0].length;
			continue;
		}
		const em = /^(\*|_)([^*_\s](?:[^*_]*[^*_\s])?)\1/.exec(rest);
		if (em && (index === 0 || !/\w/.test(source[index - 1] ?? ''))) {
			flush();
			out.push({ kind: 'em', children: parseInline(em[2] ?? '') });
			index += em[0].length;
			continue;
		}
		const link = /^\[([^\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/.exec(rest);
		if (link) {
			const href = safeHref(link[2] ?? '');
			flush();
			if (href) out.push({ kind: 'link', href, children: parseInline(link[1] ?? '') });
			else out.push(...parseInline(link[1] ?? ''));
			index += link[0].length;
			continue;
		}
		const bare = /^https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"]/.exec(rest);
		if (bare && (index === 0 || /\s|\(/.test(source[index - 1] ?? ''))) {
			flush();
			out.push({ kind: 'link', href: bare[0], children: [{ kind: 'text', text: bare[0] }] });
			index += bare[0].length;
			continue;
		}
		text += source[index];
		index += 1;
	}
	flush();
	return out;
}

const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;

type RawItem = { indent: number; ordered: boolean; text: string };

function buildList(items: RawItem[], start: number, indent: number): { block: Block; next: number } {
	const first = items[start];
	const list: { kind: 'list'; ordered: boolean; items: ListItem[] } = {
		kind: 'list',
		ordered: first?.ordered ?? false,
		items: [],
	};
	let position = start;
	while (position < items.length) {
		const item = items[position];
		if (!item || item.indent < indent) break;
		if (item.indent > indent) {
			const last = list.items[list.items.length - 1];
			const nested = buildList(items, position, item.indent);
			if (last && !last.sublist) last.sublist = nested.block;
			else list.items.push({ children: [], sublist: nested.block });
			position = nested.next;
			continue;
		}
		list.items.push({ children: parseInline(item.text) });
		position += 1;
	}
	return { block: list, next: position };
}

export function parseMarkdown(source: string): Block[] {
	const lines = source.replace(/\r\n?/g, '\n').split('\n');
	const blocks: Block[] = [];
	let paragraph: string[] = [];
	const flush = () => {
		if (paragraph.length) blocks.push({ kind: 'paragraph', children: parseInline(paragraph.join(' ')) });
		paragraph = [];
	};
	let index = 0;
	while (index < lines.length) {
		const line = lines[index] ?? '';
		const fence = /^\s*(```|~~~)/.exec(line);
		if (fence) {
			flush();
			const body: string[] = [];
			index += 1;
			while (index < lines.length && !(lines[index] ?? '').trimStart().startsWith(fence[1] ?? '```')) {
				body.push(lines[index] ?? '');
				index += 1;
			}
			blocks.push({ kind: 'code', text: body.join('\n') });
			index += 1;
			continue;
		}
		const heading = /^(#{1,6})\s+(.*?)\s*#*$/.exec(line);
		if (heading) {
			flush();
			blocks.push({ kind: 'heading', level: heading[1]?.length ?? 1, children: parseInline(heading[2] ?? '') });
			index += 1;
			continue;
		}
		if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
			flush();
			blocks.push({ kind: 'rule' });
			index += 1;
			continue;
		}
		if (/^\s*>/.test(line)) {
			flush();
			const quoted: string[] = [];
			while (index < lines.length && /^\s*>/.test(lines[index] ?? '')) {
				quoted.push((lines[index] ?? '').replace(/^\s*>\s?/, ''));
				index += 1;
			}
			blocks.push({ kind: 'quote', children: parseMarkdown(quoted.join('\n')) });
			continue;
		}
		if (LIST_ITEM.test(line)) {
			flush();
			const raw: RawItem[] = [];
			while (index < lines.length) {
				const match = LIST_ITEM.exec(lines[index] ?? '');
				if (!match) break;
				raw.push({ indent: match[1]?.length ?? 0, ordered: /\d/.test(match[2] ?? ''), text: match[3] ?? '' });
				index += 1;
			}
			let position = 0;
			while (position < raw.length) {
				const built = buildList(raw, position, raw[position]?.indent ?? 0);
				blocks.push(built.block);
				position = built.next;
			}
			continue;
		}
		if (!line.trim()) flush();
		else paragraph.push(line.trim());
		index += 1;
	}
	flush();
	return blocks;
}
