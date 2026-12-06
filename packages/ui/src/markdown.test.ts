import { describe, expect, test } from 'bun:test';
import { type Block, type Inline, parseInline, parseMarkdown, safeHref } from './markdown';

const texts = (nodes: Inline[]): string =>
	nodes.map((node) => (node.kind === 'text' || node.kind === 'code' ? node.text : texts(node.children))).join('');

describe('parseMarkdown', () => {
	test('raw HTML stays text, never an element', () => {
		const blocks = parseMarkdown('<script>alert(1)</script>\n\n<img src=x onerror="alert(1)">');
		expect(blocks).toEqual([
			{ kind: 'paragraph', children: [{ kind: 'text', text: '<script>alert(1)</script>' }] },
			{ kind: 'paragraph', children: [{ kind: 'text', text: '<img src=x onerror="alert(1)">' }] },
		]);
	});

	test('a javascript: link keeps its label as text and drops the href', () => {
		const [paragraph] = parseMarkdown('[click](javascript:alert(1)) and [ok](https://example.com)');
		expect(paragraph?.kind).toBe('paragraph');
		const children = paragraph?.kind === 'paragraph' ? paragraph.children : [];
		expect(children.filter((node) => node.kind === 'link')).toEqual([
			{ kind: 'link', href: 'https://example.com', children: [{ kind: 'text', text: 'ok' }] },
		]);
		expect(texts(children)).toContain('click');
		expect(JSON.stringify(children)).not.toContain('javascript');
		expect(texts(children)).toBe('click and ok');
	});

	test('safeHref allows only http, https and mailto', () => {
		expect(safeHref('https://a.test')).toBe('https://a.test');
		expect(safeHref('mailto:a@b.test')).toBe('mailto:a@b.test');
		expect(safeHref(' JavaScript:alert(1)')).toBeUndefined();
		expect(safeHref('data:text/html,x')).toBeUndefined();
		expect(safeHref('/relative')).toBeUndefined();
	});

	test('headings, paragraphs and nested lists', () => {
		const blocks = parseMarkdown('## What\nOne\nline\n\n- a\n  - a1\n  - a2\n- b\n\n1. first\n2. second');
		expect(blocks[0]).toEqual({ kind: 'heading', level: 2, children: [{ kind: 'text', text: 'What' }] });
		expect(blocks[1]).toEqual({ kind: 'paragraph', children: [{ kind: 'text', text: 'One line' }] });
		const list = blocks[2] as Extract<Block, { kind: 'list' }>;
		expect(list.ordered).toBe(false);
		expect(list.items.map((item) => texts(item.children))).toEqual(['a', 'b']);
		const sublist = list.items[0]?.sublist as Extract<Block, { kind: 'list' }>;
		expect(sublist.items.map((item) => texts(item.children))).toEqual(['a1', 'a2']);
		expect((blocks[3] as Extract<Block, { kind: 'list' }>).ordered).toBe(true);
	});

	test('fenced code keeps its content verbatim, markup included', () => {
		const blocks = parseMarkdown('```ts\nconst a = "<b>**x**</b>";\n```\nafter');
		expect(blocks[0]).toEqual({ kind: 'code', text: 'const a = "<b>**x**</b>";' });
		expect(blocks[1]).toEqual({ kind: 'paragraph', children: [{ kind: 'text', text: 'after' }] });
	});

	test('inline strong, emphasis and code; snake_case is not emphasis', () => {
		expect(parseInline('**bold** and `x<y>` and *it*')).toEqual([
			{ kind: 'strong', children: [{ kind: 'text', text: 'bold' }] },
			{ kind: 'text', text: ' and ' },
			{ kind: 'code', text: 'x<y>' },
			{ kind: 'text', text: ' and ' },
			{ kind: 'em', children: [{ kind: 'text', text: 'it' }] },
		]);
		expect(parseInline('in_progress_state')).toEqual([{ kind: 'text', text: 'in_progress_state' }]);
	});

	test('quotes, rules and bare urls', () => {
		const blocks = parseMarkdown('> quoted\n\n---\n\nsee https://example.com/x.');
		expect(blocks[0]?.kind).toBe('quote');
		expect(blocks[1]).toEqual({ kind: 'rule' });
		const paragraph = blocks[2] as Extract<Block, { kind: 'paragraph' }>;
		expect(paragraph.children[1]).toEqual({
			kind: 'link',
			href: 'https://example.com/x',
			children: [{ kind: 'text', text: 'https://example.com/x' }],
		});
	});

	test('empty source gives no blocks', () => {
		expect(parseMarkdown('')).toEqual([]);
		expect(parseMarkdown('\n\n')).toEqual([]);
	});
});
