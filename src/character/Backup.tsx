// Export button (character page, after-save screen) and "Import character" (Home) — #13.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { CharacterRecord } from './schema.ts';
import { nameProblem, normalizeName } from './schema.ts';
import { DuplicateNameError, listCharacters, saveImportedCharacter } from './store.ts';
import {
  exportFileName,
  ImportError,
  parseExport,
  readImportFile,
  saveExport,
  suggestRename,
  unknownIds,
  type ExportEnv,
  type ExportResult,
} from './exportImport.ts';
import { loadRulesData } from './useRulesData.ts';
import { characterHref } from './links.ts';
import './character.css';

export function ExportButton({ record, label = 'Export backup', env }: { record: CharacterRecord; label?: string; env?: ExportEnv }) {
  const [result, setResult] = useState<ExportResult | 'error' | null>(null);
  const file = exportFileName(record.name);
  const onClick = () => {
    // No await before saveExport: the share sheet needs this tap.
    saveExport(record, env).then(setResult, () => setResult('error'));
  };
  return (
    <>
      <button type="button" class="btn btn-secondary" onClick={onClick}>
        💾 {label}
      </button>
      <p class="muted export-result" role="status">
        {result === 'shared' && `Sent ${file}. Keep it somewhere safe, like Files, Drive or an email to yourself.`}
        {result === 'downloaded' && `Saved ${file} to your downloads. Keep it somewhere safe, like Files, Drive or an email to yourself.`}
        {result === 'error' && 'Could not export the file. Try again.'}
      </p>
    </>
  );
}

type ImportState =
  | { kind: 'idle' }
  | { kind: 'working' }
  | { kind: 'error'; message: string; details: string[] }
  | { kind: 'clash'; record: CharacterRecord; existing: string; rename: string; confirmReplace: boolean; problem?: string }
  | { kind: 'done'; record: CharacterRecord; replaced: boolean; warnings: string[] };

/** Home: pick a backup file and add the character to this phone. */
export function ImportCharacter({ onImported }: { onImported?: (record: CharacterRecord) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const focusRef = useRef<HTMLElement | null>(null);
  const [state, setState] = useState<ImportState>({ kind: 'idle' });

  useEffect(() => {
    if (state.kind !== 'idle' && state.kind !== 'working') focusRef.current?.focus();
  }, [state.kind]);

  const fail = (err: unknown) =>
    setState(
      err instanceof ImportError
        ? { kind: 'error', message: err.message, details: err.details }
        : { kind: 'error', message: `Could not import: ${err instanceof Error ? err.message : String(err)}. Nothing was changed.`, details: [] },
    );

  const save = async (record: CharacterRecord, replace: boolean) => {
    const saved = await saveImportedCharacter(record, { replace });
    let warnings: string[] = [];
    try {
      warnings = unknownIds(saved, await loadRulesData());
    } catch {
      // Rules data not available: skip the check, the character is saved anyway.
    }
    setState({ kind: 'done', record: saved, replaced: replace, warnings });
    onImported?.(saved);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setState({ kind: 'working' });
    try {
      const record = parseExport(await readImportFile(file));
      const taken = new Map((await listCharacters()).map((c) => [c.nameKey, c.name]));
      const existing = taken.get(normalizeName(record.name));
      if (existing) {
        const rename = suggestRename(record.name, (n) => taken.has(normalizeName(n)));
        setState({ kind: 'clash', record, existing, rename, confirmReplace: false });
        return;
      }
      await save(record, false);
    } catch (err) {
      fail(err);
    }
  };

  const doRename = async (s: Extract<ImportState, { kind: 'clash' }>) => {
    const problem = nameProblem(s.rename);
    if (problem) return setState({ ...s, problem });
    try {
      await save({ ...s.record, name: s.rename }, false);
    } catch (err) {
      if (err instanceof DuplicateNameError) setState({ ...s, problem: err.message });
      else fail(err);
    }
  };

  const doReplace = async (s: Extract<ImportState, { kind: 'clash' }>) => {
    try {
      await save(s.record, true);
    } catch (err) {
      fail(err);
    }
  };

  const setFocus = (el: HTMLElement | null) => {
    focusRef.current = el;
  };

  return (
    <div class="import">
      <button type="button" class="menu-button import-button" onClick={() => input.current?.click()} disabled={state.kind === 'working'}>
        <span class="menu-icon" aria-hidden="true">📥</span>
        <span>
          <strong>Import character</strong>
          <small>From a backup file</small>
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        class="visually-hidden"
        tabIndex={-1}
        aria-label="Character backup file"
        onChange={(e) => {
          const el = e.currentTarget;
          void onFile(el.files?.[0]);
          el.value = ''; // picking the same file again fires change again
        }}
      />

      {state.kind === 'working' && <p role="status">Reading the file…</p>}

      {state.kind === 'error' && (
        <section class="panel import-error" role="alert" aria-labelledby="import-error-h">
          <h2 id="import-error-h" class="step-sub" tabIndex={-1} ref={setFocus}>
            ⚠️ Can’t import this file
          </h2>
          <p>{state.message}</p>
          {state.details.length > 0 && (
            <ul class="muted import-details">
              {state.details.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          )}
          <button type="button" class="btn btn-secondary" onClick={() => setState({ kind: 'idle' })}>
            OK
          </button>
        </section>
      )}

      {state.kind === 'clash' && (
        <section class="panel import-clash" role="dialog" aria-labelledby="import-clash-h">
          <h2 id="import-clash-h" class="step-sub" tabIndex={-1} ref={setFocus}>
            “{state.existing}” is already on this phone
          </h2>
          {!state.confirmReplace ? (
            <>
              <p>Keep both by giving the imported character a new name, or replace the one on this phone.</p>
              <label class="field">
                <span>New name for the imported character</span>
                <input
                  type="text"
                  value={state.rename}
                  autoComplete="off"
                  spellcheck={false}
                  aria-invalid={state.problem ? true : undefined}
                  aria-describedby={state.problem ? 'import-rename-problem' : undefined}
                  onInput={(e) => setState({ ...state, rename: e.currentTarget.value, problem: undefined })}
                />
              </label>
              {state.problem && (
                <p id="import-rename-problem" class="wizard-error" role="alert">
                  {state.problem}
                </p>
              )}
              <div class="import-actions">
                <button type="button" class="btn btn-primary" onClick={() => void doRename(state)}>
                  Import as new name
                </button>
                <button type="button" class="btn btn-secondary" onClick={() => setState({ ...state, confirmReplace: true })}>
                  Replace…
                </button>
                <button type="button" class="btn btn-secondary" onClick={() => setState({ kind: 'idle' })}>
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <>
              <p>
                <strong>Replace “{state.existing}”?</strong> The character on this phone, with its uses, inventory and level history,
                is deleted and the one from the file takes its place. This can’t be undone.
              </p>
              <div class="import-actions">
                <button type="button" class="btn btn-primary" onClick={() => void doReplace(state)}>
                  Yes, replace
                </button>
                <button type="button" class="btn btn-secondary" onClick={() => setState({ ...state, confirmReplace: false })}>
                  Back
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {state.kind === 'done' && (
        <section class="panel import-done" aria-labelledby="import-done-h">
          <h2 id="import-done-h" class="step-sub" tabIndex={-1} ref={setFocus}>
            ✅ {state.record.name} {state.replaced ? 'replaced' : 'imported'}
          </h2>
          <p role="status">
            Level {state.record.level} character added to this phone{state.record.pin ? ', with its PIN lock' : ''}.
          </p>
          {state.warnings.length > 0 && (
            <p class="muted">
              {state.warnings.length} card{state.warnings.length > 1 ? 's' : ''} from the file {state.warnings.length > 1 ? 'are' : 'is'} not in
              this version of the app ({state.warnings.slice(0, 3).join(', ')}
              {state.warnings.length > 3 ? '…' : ''}). They are kept and show up after an app update.
            </p>
          )}
          <div class="import-actions">
            <a class="btn btn-primary" href={characterHref(state.record.id)}>
              Open {state.record.name}
            </a>
            <button type="button" class="btn btn-secondary" onClick={() => setState({ kind: 'idle' })}>
              Close
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
