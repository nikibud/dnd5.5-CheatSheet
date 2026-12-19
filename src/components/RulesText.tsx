// Renders a card's `fullText`: the small Markdown subset described in docs/card-schema.md
// (paragraphs, **bold**, _italic_, "- " bullet lists, pipe tables). It builds VNodes, never
// HTML strings, so player-written custom cards can't inject markup.
import type { ComponentChildren } from 'preact';

export type Block =
  | { kind: 'p'; text: string }
  | { kind: 'ul'; items: string[] }
  | { kind: 'table'; head: string[]; rows: string[][] };

const isTableLine = (l: string) => l.trimStart().startsWith('|');
const isBullet = (l: string) => /^\s*- /.test(l);
const isSeparator = (l: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);

function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

/** Splits fullText into blocks. A block of lines starts a new kind when the line style changes. */
export function parseBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
    } else if (isTableLine(line)) {
      const group: string[] = [];
      while (i < lines.length && isTableLine(lines[i])) group.push(lines[i++]);
      const hasHead = group.length > 1 && isSeparator(group[1]);
      const head = hasHead ? cells(group[0]) : [];
      const rows = group.slice(hasHead ? 2 : 0).filter((l) => !isSeparator(l)).map(cells);
      blocks.push({ kind: 'table', head, rows });
    } else if (isBullet(line)) {
      const items: string[] = [];
      while (i < lines.length && isBullet(lines[i])) items.push(lines[i++].replace(/^\s*- /, ''));
      blocks.push({ kind: 'ul', items });
    } else {
      const group: string[] = [];
      while (i < lines.length && lines[i].trim() && !isTableLine(lines[i]) && !isBullet(lines[i]))
        group.push(lines[i++].trim());
      blocks.push({ kind: 'p', text: group.join(' ') });
    }
  }
  return blocks;
}

// **bold** anywhere; _italic_ only at word edges so snake_case words stay intact.
const INLINE = /\*\*(.+?)\*\*|(?<![\p{L}\p{N}_])_(.+?)_(?![\p{L}\p{N}_])/u;

/** Inline formatting → VNodes (nesting such as `_**Multiattack.**_` is supported). */
export function renderInline(text: string): ComponentChildren[] {
  const out: ComponentChildren[] = [];
  let rest = text;
  let key = 0;
  for (let m = INLINE.exec(rest); m; m = INLINE.exec(rest)) {
    if (m.index > 0) out.push(rest.slice(0, m.index));
    out.push(
      m[1] !== undefined ? (
        <strong key={key++}>{renderInline(m[1])}</strong>
      ) : (
        <em key={key++}>{renderInline(m[2])}</em>
      ),
    );
    rest = rest.slice(m.index + m[0].length);
  }
  if (rest) out.push(rest);
  return out;
}

export function RulesText(props: { text: string; label?: string }) {
  return (
    <div class="rules-text">
      {parseBlocks(props.text).map((b, i) => {
        if (b.kind === 'p') return <p key={i}>{renderInline(b.text)}</p>;
        if (b.kind === 'ul')
          return (
            <ul key={i}>
              {b.items.map((it, j) => (
                <li key={j}>{renderInline(it)}</li>
              ))}
            </ul>
          );
        return (
          // Wide tables scroll sideways inside this box instead of stretching the card.
          // It is focusable so keyboard users can scroll it too.
          <div
            key={i}
            class="rules-table"
            role="region"
            aria-label={`Table${props.label ? ` in ${props.label}` : ''}`}
            tabIndex={0}
          >
            <table>
              {b.head.length > 0 && (
                <thead>
                  <tr>
                    {b.head.map((h, j) => (
                      <th key={j} scope="col">
                        {renderInline(h)}
                      </th>
                    ))}
                  </tr>
                </thead>
              )}
              <tbody>
                {b.rows.map((r, j) => (
                  <tr key={j}>
                    {r.map((c, k) => (
                      <td key={k}>{renderInline(c)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}
