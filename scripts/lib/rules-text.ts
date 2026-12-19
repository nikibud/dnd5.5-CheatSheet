// Text helpers for the rules data build: turn the source Markdown into the small Markdown subset
// that cards use (paragraphs, **bold**, _italic_, "- " bullet lists, pipe tables).

/** Lowercase kebab-case slug: "Monk's Focus" → "monks-focus". */
export const slug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** Compares names ignoring case and punctuation. */
export const normName = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

/** Letters only, for checking that two sources hold the same text. */
export const letters = (s: string): string =>
  s
    .replace(/\*\*|__|[*_]/g, '')
    .toLowerCase()
    .replace(/[^a-z]+/g, '');

/**
 * How much of two texts is the same, 0–1: the share of word triples of the longer text that also
 * appear in the other. Ignores formatting, punctuation and case.
 */
export function similarity(a: string, b: string): number {
  const triples = (s: string) => {
    const words = s.replace(/\*\*|[*_]/g, '').replace(/^Table: /gm, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const out = new Set<string>();
    for (let i = 0; i + 2 < words.length; i++) out.add(`${words[i]} ${words[i + 1]} ${words[i + 2]}`);
    if (words.length < 3) out.add(words.join(' '));
    return out;
  };
  const ta = triples(a);
  const tb = triples(b);
  let common = 0;
  for (const t of ta) if (tb.has(t)) common++;
  return common / Math.max(ta.size, tb.size, 1);
}

/** The numbers in a text, sorted, e.g. "levels 8, 12, and 16" → "8,12,16". */
export const numbersIn = (s: string): string =>
  (s.match(/\d+/g) ?? []).map(Number).sort((a, b) => a - b).join(',');

const tableRow = (line: string): string => {
  const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  if (cells.every((c) => /^:?-{2,}:?$/.test(c))) return `|${' --- |'.repeat(cells.length)}`;
  return `| ${cells.join(' | ')} |`;
};

/** *italic* → _italic_ (bold ** is left alone). */
export const underscoreItalics = (s: string): string =>
  s.replace(/(?<![*\w])\*(?![*\s])([^*\n]+?)(?<![*\s])\*(?![*\w])/g, '_$1_');

/**
 * Converts source Markdown into card blocks. Headings ("### X"), blockquote sidebars and
 * "Table: X" captions become bold one-line paragraphs; every other line becomes its own paragraph
 * unless it belongs to a table or a bullet list.
 */
export function toCardBlocks(markdown: string): string[] {
  const blocks: string[] = [];
  let table: string[] = [];
  let list: string[] = [];
  const flush = () => {
    if (table.length) {
      // Tables without a header separator get one after the first row.
      if (table.length > 1 && !/^\|( --- \|)+$/.test(table[1])) {
        const cols = table[0].split('|').length - 2;
        table.splice(1, 0, `|${' --- |'.repeat(cols)}`);
      }
      blocks.push(table.join('\n'));
    }
    if (list.length) blocks.push(list.join('\n'));
    table = [];
    list = [];
  };
  for (const raw of markdown.replace(/\r/g, '').split('\n')) {
    let line = raw.replace(/^\s*>\s?/, '').trim();
    if (!line) {
      flush();
      continue;
    }
    const heading = /^#{1,6}\s+(.+)$/.exec(line) ?? /^Table:\s*(.+)$/.exec(line);
    if (heading) {
      flush();
      blocks.push(`**${heading[1].replace(/\*\*/g, '').trim()}**`);
      continue;
    }
    if (line.startsWith('|')) {
      if (list.length) flush();
      table.push(tableRow(line));
      continue;
    }
    const bullet = /^[-*•]\s+(.+)$/.exec(line);
    if (bullet && !/^\*\*/.test(line)) {
      if (table.length) flush();
      list.push(`- ${underscoreItalics(bullet[1].trim())}`);
      continue;
    }
    flush();
    line = underscoreItalics(line.replace(/\s+/g, ' '));
    blocks.push(line);
  }
  flush();
  return blocks;
}

export const toCardText = (markdown: string): string => toCardBlocks(markdown).join('\n\n');

/**
 * 5e-bits writes tables as "Land Type / Resistance" lines after a caption line. Turns them into
 * Markdown: "**Caption**" and a pipe table.
 */
export function slashTablesToMarkdown(text: string): string {
  const lines = text.split('\n').map((l) => l.trim());
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].includes(' / ')) {
      out.push(lines[i]);
      continue;
    }
    const rows: string[] = [];
    while (i < lines.length && lines[i].includes(' / ')) rows.push(`|${lines[i++].split(' / ').join('|')}|`);
    i--;
    const caption = out.length ? out[out.length - 1] : '';
    if (caption && caption.length < 60 && !/[.:!?]$/.test(caption)) out[out.length - 1] = `### ${caption}`;
    out.push('', ...rows, '');
  }
  return out.join('\n');
}

/** Splits "### Name" sections of an option list (Metamagic, Eldritch Invocations). */
export function splitHeadingSections(markdown: string): { name: string; body: string }[] {
  const out: { name: string; body: string }[] = [];
  let current: { name: string; lines: string[] } | null = null;
  for (const line of markdown.replace(/\r/g, '').split('\n')) {
    const m = /^###\s+(.+)$/.exec(line.trim());
    if (m) {
      if (current) out.push({ name: current.name, body: current.lines.join('\n').trim() });
      current = { name: m[1].replace(/\*\*/g, '').trim(), lines: [] };
    } else if (current) current.lines.push(line);
  }
  if (current) out.push({ name: current.name, body: current.lines.join('\n').trim() });
  return out;
}

/**
 * Pulls a run-in section out of card blocks: the paragraph that starts with "**Heading.**" and the
 * plain paragraphs after it, up to the next bold run-in heading.
 */
export function extractSection(blocks: string[], heading: string): string[] | undefined {
  const start = blocks.findIndex((b) => b.startsWith(`**${heading}.**`) || b.startsWith(`**${heading}:**`));
  if (start === -1) return undefined;
  const out = [blocks[start]];
  for (let i = start + 1; i < blocks.length && !/^\*\*[^*]+[.:]\*\*/.test(blocks[i]); i++) out.push(blocks[i]);
  return out;
}

/** Compresses a per-level column (index 0 = level 1) to the levels where the value changes. */
export function changePoints(values: (number | undefined)[]): Record<string, number> {
  const out: Record<string, number> = {};
  let last: number | undefined;
  values.forEach((v, i) => {
    if (v !== undefined && v !== last) out[String(i + 1)] = v;
    last = v;
  });
  return out;
}
