import { type HTMLElement, type Node, NodeType, parse } from 'node-html-parser';

/** A line of text, and whether it's set apart: all in italics, or indented with a tab. */
export interface TextLine {
  text: string;
  apart: boolean;
}

const BLOCKS = new Set(['DIV', 'P', 'H1', 'H2', 'H3', 'H4', 'LI', 'UL', 'OL']);
const SKIPPED = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'INS', 'NOSCRIPT']);

const TOKEN =
  /<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1\s*>|<(\/?)([a-z][a-z0-9]*)\b[^>]*>/gi;
const INLINE = new Set(['I', 'B', 'EM', 'STRONG']);

/**
 * Hand-typed pages leave italics open across blocks (`<div><i>a</div><div>b</i></div>`).
 * Closes and reopens them at each block, which is how browsers show them.
 */
function mendNesting(html: string): string {
  const open: string[] = [];
  const closeAll = () =>
    open
      .map((t) => `</${t}>`)
      .reverse()
      .join('');
  const openAll = () => open.map((t) => `<${t}>`).join('');
  return html.replace(
    TOKEN,
    (tag, _skipped, slash: string | undefined, name: string | undefined) => {
      const upper = name?.toUpperCase() ?? '';
      if (BLOCKS.has(upper))
        return open.length ? closeAll() + tag + openAll() : tag;
      if (!INLINE.has(upper)) return tag;
      if (!slash) {
        open.push(upper);
        return tag;
      }
      const at = open.lastIndexOf(upper);
      if (at < 0) return '';
      const closed = closeAll();
      open.splice(at, 1);
      return closed + openAll();
    },
  );
}

export const parseHtml = (html: string): HTMLElement =>
  parse(mendNesting(html));

/** The lines a reader sees: `<br>` and blocks break them, line breaks in the source don't. */
export function textLines(root: HTMLElement): TextLine[] {
  const lines: TextLine[] = [];
  let text = '';
  let upright = false;
  const end = () => {
    const tidy = text.replace(/\s+/g, ' ').trim();
    lines.push({
      text: tidy,
      apart: tidy !== '' && (!upright || text.startsWith('\t')),
    });
    text = '';
    upright = false;
  };
  const walk = (node: Node, italic: boolean) => {
    if (node.nodeType === NodeType.TEXT_NODE) {
      text += node.text;
      if (!italic && node.text.trim()) upright = true;
      return;
    }
    if (node.nodeType !== NodeType.ELEMENT_NODE) return;
    const { tagName } = node as HTMLElement;
    if (SKIPPED.has(tagName)) return;
    if (tagName === 'BR') return end();
    const block = BLOCKS.has(tagName);
    if (block && text.trim()) end();
    for (const child of node.childNodes)
      walk(child, italic || tagName === 'I' || tagName === 'EM');
    if (block && text.trim()) end();
    // Paragraphs stand apart without an empty line between them.
    if (tagName === 'P' && lines.at(-1)?.text) end();
  };
  walk(root, false);
  if (text.trim()) end();
  return lines;
}

/** A verse's number: `2. ` */
const NUMBER = /^\d{1,2}\s*[.)]\s*(?=\D)/;

/** Splits lines into stanzas at the empty ones, and where a numbered verse or a heading starts. */
export function stanzas(lines: TextLine[]): TextLine[][] {
  const groups: TextLine[][] = [[]];
  for (const line of lines) {
    const starts = NUMBER.test(line.text) || HEADING.test(line.text);
    if ((!line.text || starts) && groups[groups.length - 1].length)
      groups.push([]);
    if (line.text) groups[groups.length - 1].push(line);
  }
  return groups.filter((g) => g.length);
}

const HEADING =
  /^[([]?\s*(verse|chorus|thunawn|bridge)(?:\s*(\d+))?\s*[)\]]?\s*:?$/i;

/** Brackets, braces and a leading # mean something in ChordPro; in lyrics they don't. */
const plain = (text: string) =>
  text
    .replace(/[[{]/g, '(')
    .replace(/[\]}]/g, ')')
    .replace(/^#+\s*/, '');

/**
 * Lyrics as ChordPro sections. A stanza is a chorus when its heading says so,
 * or when it's set apart (see `TextLine`) among others that aren't.
 */
export function toChart(groups: TextLine[][]): string {
  const isApart = (g: TextLine[]) => g.every((l) => l.apart);
  const mixed = groups.some(isApart) && !groups.every(isApart);
  let verse = 0;
  const sections = groups.flatMap((group) => {
    const heading = HEADING.exec(group[0].text);
    const lines = (heading ? group.slice(1) : group).map((l) => plain(l.text));
    if (!lines.length) return [];
    lines[0] = lines[0].replace(NUMBER, '');
    const word = heading?.[1].toLowerCase();
    const kind =
      word === 'chorus' || word === 'thunawn'
        ? 'chorus'
        : word === 'bridge'
          ? 'bridge'
          : !word && mixed && !NUMBER.test(group[0].text) && isApart(group)
            ? 'chorus'
            : 'verse';
    const label = kind === 'verse' ? `: Verse ${++verse}` : '';
    return `{start_of_${kind}${label}}\n${lines.join('\n')}\n{end_of_${kind}}`;
  });
  return sections.length ? sections.join('\n\n') + '\n' : '';
}

/** `A, B & C (D, E)` → A, B, C (D, E). */
export function splitNames(source: string): string[] {
  return source
    .split(/\s*(?:,|&|;|\/|\bleh\b|\band\b)\s*(?![^(]*\))/i)
    .map((name) => name.trim())
    .filter(Boolean);
}
