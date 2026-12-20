// A code (join code / DM code) shown large, with a Copy button (#32).
import { useEffect, useRef, useState } from 'preact/hooks';
import { formatCode } from './codes';

type CopyState = 'idle' | 'copied' | 'failed';

/** Copies text; falls back to selecting it so the person can copy by hand. */
async function copyText(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function selectNode(node: Node | null) {
  const sel = typeof window !== 'undefined' ? window.getSelection() : null;
  if (!node || !sel) return;
  const range = document.createRange();
  range.selectNodeContents(node);
  sel.removeAllRanges();
  sel.addRange(range);
}

export function CopyCode({ label, code, hint }: { label: string; code: string; hint?: string }) {
  const [state, setState] = useState<CopyState>('idle');
  const codeRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (state !== 'copied') return;
    const t = setTimeout(() => setState('idle'), 2500);
    return () => clearTimeout(t);
  }, [state]);

  const copy = async () => {
    if (await copyText(code)) setState('copied');
    else {
      selectNode(codeRef.current);
      setState('failed');
    }
  };

  // Spaced letters for screen readers, so "ABCDEF" isn't read as a word.
  const spoken = code.split('').join(' ');
  return (
    <div class="party-code">
      <span class="party-code-label">{label}</span>
      <div class="party-code-row">
        <code ref={codeRef} class={`party-code-value${code.length > 6 ? ' party-code-long' : ''}`} aria-label={`${label}: ${spoken}`}>
          {formatCode(code)}
        </code>
        <button type="button" class="btn btn-secondary party-copy" onClick={() => void copy()} aria-label={`Copy ${label.toLowerCase()}`}>
          {state === 'copied' ? 'Copied ✓' : 'Copy'}
        </button>
      </div>
      <p class="party-code-status" role="status">
        {state === 'copied' && `${label} copied.`}
        {state === 'failed' && "Couldn't copy here. The code is selected: copy it by hand."}
      </p>
      {hint && <p class="muted party-code-hint">{hint}</p>}
    </div>
  );
}
