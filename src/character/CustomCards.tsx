// Custom cards on the character page (#12): the "Add custom card" button, the form (a screen of
// its own on the phone, with a live preview made by the real Card component), and the Edit /
// Delete buttons under each custom card. CharacterView uses the `useCustomCards` hook so its
// own changes stay to a few lines.
import type { ComponentChildren, VNode } from 'preact';
import { useEffect, useId, useMemo, useRef, useState } from 'preact/hooks';
import { Card } from '../components/Card.tsx';
import { SPELL_SCHOOLS, type Card as CardData, type CardType, type SpellComponent } from '../data/cardSchema.ts';
import { MAX_SUMMARY_LENGTH } from '../data/validateCards.ts';
import type { CharacterRecord } from './schema.ts';
import { updateCustomCards } from './store.ts';
import type { RecordChange } from './useLiveRecord.ts';
import {
  CUSTOM_KINDS,
  MAX_CUSTOM_NAME,
  MAX_CUSTOM_USES,
  cardFromDraft,
  draftFromCard,
  emptyCustomDraft,
  isCustomCard,
  newCustomId,
  withCustomCard,
  withoutCustomCard,
  type CustomCardDraft,
  type DraftField,
  type SpellCost,
} from './customCards.ts';
import './customCards.css';

const TYPE_CHOICES: Record<CardType, string> = {
  action: 'Action',
  'bonus-action': 'Bonus Action',
  reaction: 'Reaction',
  passive: 'Passive (always on)',
  spell: 'Spell',
};

const TYPE_ORDER: CardType[] = ['action', 'bonus-action', 'reaction', 'passive', 'spell'];

const TYPE_HINTS: Record<CardType, string> = {
  action: 'Goes in the Actions tab.',
  'bonus-action': 'Goes in the Bonus Actions tab.',
  reaction: 'Goes in the Reactions tab.',
  passive: 'Goes in the Features tab.',
  spell: 'Goes in the Spells tab, under its level.',
};

const SPELL_COSTS: Record<SpellCost, string> = {
  action: 'Action',
  'bonus-action': 'Bonus Action',
  reaction: 'Reaction',
  longer: 'Longer (minutes or hours)',
};

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** The domId of a custom card's wrapper on the character page. */
export const customCardDomId = (id: string) => `card-${id}`;

/**
 * Everything custom cards add to the character page. `editor` is set while the form is open
 * (show it instead of the page); `addButton` goes in the page tools; `wrap` adds Edit/Delete
 * under a custom card and leaves other cards alone.
 */
export function useCustomCards(opts: {
  record: CharacterRecord;
  /**
   * Called after a save with the change itself (not the saved record), so the page applies it to
   * its live record (useLiveRecord) and keeps counters spent meanwhile that are still being saved.
   */
  onChange: (change: RecordChange) => void;
  /** After a save: e.g. show the tab the card is in. */
  onSaved?: (card: CardData) => void;
}) {
  const { record, onChange } = opts;
  const [editing, setEditing] = useState<CardData | 'new' | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [focusCard, setFocusCard] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Back on the page after Save / Cancel: bring the card into view and focus its Edit button.
  useEffect(() => {
    if (!focusCard || editing) return;
    const el = document.getElementById(customCardDomId(focusCard));
    if (el) {
      if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center' });
      el.querySelector<HTMLButtonElement>('.custom-card-edit')?.focus({ preventScroll: true });
    }
    setFocusCard(null);
  }, [focusCard, editing]);

  const save = async (card: CardData) => {
    const change: RecordChange = (r) => withCustomCard(r, card);
    await updateCustomCards(record.id, change);
    onChange(change);
    setEditing(null);
    setFocusCard(card.id);
    opts.onSaved?.(card);
  };

  const remove = async (id: string) => {
    try {
      const change: RecordChange = (r) => withoutCustomCard(r, id);
      await updateCustomCards(record.id, change);
      setConfirmDelete(null);
      setError(null);
      onChange(change);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const editor = editing ? (
    <CustomCardEditor
      card={editing === 'new' ? undefined : editing}
      level={record.level}
      onSave={save}
      onCancel={() => {
        if (editing !== 'new') setFocusCard(editing.id);
        setEditing(null);
      }}
    />
  ) : null;

  const addButton = (
    <button type="button" class="btn btn-secondary custom-add" onClick={() => setEditing('new')}>
      <span aria-hidden="true">✚ </span>Add custom card
    </button>
  );

  const wrap = (card: CardData, node: VNode): ComponentChildren => {
    if (!isCustomCard(card)) return node;
    const asking = confirmDelete === card.id;
    const confirmId = `${customCardDomId(card.id)}-confirm`;
    return (
      <div key={card.id} id={customCardDomId(card.id)} class="custom-card">
        {node}
        {!asking ? (
          <div class="custom-card-tools">
            <button type="button" class="btn btn-secondary custom-card-edit" aria-label={`Edit ${card.name}`} onClick={() => setEditing(card)}>
              Edit
            </button>
            <button type="button" class="btn btn-secondary custom-card-delete" aria-label={`Delete ${card.name}`} onClick={() => setConfirmDelete(card.id)}>
              Delete
            </button>
          </div>
        ) : (
          <div class="panel custom-confirm" role="alertdialog" aria-labelledby={confirmId}>
            <p id={confirmId}>
              <strong>Delete “{card.name}”?</strong> It is removed from this character. This can’t be undone.
            </p>
            {error && (
              <p class="wizard-error" role="alert">
                {error}
              </p>
            )}
            <div class="custom-card-tools">
              <button type="button" class="btn btn-primary" onClick={() => void remove(card.id)}>
                Yes, delete
              </button>
              <AutoFocusButton
                onClick={() => {
                  setConfirmDelete(null);
                  setError(null);
                }}
              >
                Cancel
              </AutoFocusButton>
            </div>
          </div>
        )}
      </div>
    );
  };

  return { editor, addButton, wrap };
}

function AutoFocusButton(props: { onClick: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <button ref={ref} type="button" class="btn btn-secondary" onClick={props.onClick}>
      {props.children}
    </button>
  );
}

/** The form for a new or edited custom card, with a live preview. */
export function CustomCardEditor(props: {
  card?: CardData;
  level: number;
  onSave: (card: CardData) => Promise<void>;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<CustomCardDraft>(() => (props.card ? draftFromCard(props.card) : emptyCustomDraft()));
  const [id] = useState(() => props.card?.id ?? newCustomId());
  const [tried, setTried] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const uid = useId();

  const { card, problems } = useMemo(() => cardFromDraft(draft, { id, level: props.level, previous: props.card }), [draft, id, props.level, props.card]);
  const shown = tried ? problems : {};
  const isSpell = draft.type === 'spell';

  useEffect(() => {
    window.scrollTo(0, 0);
    headingRef.current?.focus();
  }, []);

  const set = <K extends keyof CustomCardDraft>(key: K, value: CustomCardDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const fid = (f: string) => `${uid}-${f}`;
  const errorFor = (f: DraftField) =>
    shown[f] ? (
      <span id={fid(`${f}-error`)} class="custom-field-error">
        {shown[f]}
      </span>
    ) : null;
  const describe = (f: DraftField, hint = false) =>
    [hint ? fid(`${f}-hint`) : '', shown[f] ? fid(`${f}-error`) : ''].filter(Boolean).join(' ') || undefined;

  const submit = async (e: Event) => {
    e.preventDefault();
    setTried(true);
    const first = Object.keys(problems)[0];
    if (first) {
      formRef.current?.querySelector<HTMLElement>(`[data-field="${first}"]`)?.focus();
      return;
    }
    setBusy(true);
    setSaveError(null);
    try {
      await props.onSave(card);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  const toggleComponent = (c: SpellComponent, on: boolean) =>
    set('components', on ? [...draft.components.filter((x) => x !== c), c] : draft.components.filter((x) => x !== c));

  return (
    <div class="custom-editor">
      <h2 class="wizard-title" tabIndex={-1} ref={headingRef}>
        {props.card ? 'Edit custom card' : 'New custom card'}
      </h2>
      <p class="muted note">
        For anything the free rules (SRD) don’t have, like a subclass feature from a book. It looks like the other cards and is
        marked “Custom”.
      </p>

      <form ref={formRef} onSubmit={(e) => void submit(e)} noValidate>
        <div class="field">
          <label for={fid('f1')}>Name</label>
          <input id={fid('f1')}
            type="text"
            data-field="name"
            value={draft.name}
            maxLength={MAX_CUSTOM_NAME + 20}
            autoComplete="off"
            required
            aria-invalid={shown.name ? true : undefined}
            aria-describedby={describe('name')}
            onInput={(e) => set('name', e.currentTarget.value)}
          />
          {errorFor('name')}
        </div>

        <div class="field">
          <label for={fid('f2')}>Type</label>
          <select id={fid('f2')}
            value={draft.type}
            aria-describedby={fid('type-hint')}
            onChange={(e) => set('type', e.currentTarget.value as CardType)}
          >
            {TYPE_ORDER.map((t) => (
              <option key={t} value={t}>
                {TYPE_CHOICES[t]}
              </option>
            ))}
          </select>
          <small id={fid('type-hint')} class="custom-hint">
            {TYPE_HINTS[draft.type]}
          </small>
        </div>

        {isSpell ? (
          <fieldset class="custom-group">
            <legend>Spell</legend>
            <div class="custom-row">
              <div class="field">
                <label for={fid('f3')}>Level</label>
                <select id={fid('f3')} value={draft.spellLevel} onChange={(e) => set('spellLevel', Number(e.currentTarget.value))}>
                  {Array.from({ length: 10 }, (_, l) => (
                    <option key={l} value={l}>
                      {l === 0 ? 'Cantrip' : `Level ${l}`}
                    </option>
                  ))}
                </select>
              </div>
              <div class="field">
                <label for={fid('f4')}>School</label>
                <select id={fid('f4')} value={draft.school} onChange={(e) => set('school', e.currentTarget.value as CustomCardDraft['school'])}>
                  {SPELL_SCHOOLS.map((s) => (
                    <option key={s} value={s}>
                      {cap(s)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div class="field">
              <label for={fid('f5')}>Casting time</label>
              <select id={fid('f5')} value={draft.spellCost} onChange={(e) => set('spellCost', e.currentTarget.value as SpellCost)}>
                {(Object.keys(SPELL_COSTS) as SpellCost[]).map((c) => (
                  <option key={c} value={c}>
                    {SPELL_COSTS[c]}
                  </option>
                ))}
              </select>
            </div>
            {draft.spellCost === 'longer' && (
              <div class="field">
                <label for={fid('f6')}>How long?</label>
                <input id={fid('f6')}
                  type="text"
                  data-field="longerTime"
                  value={draft.longerTime}
                  placeholder="e.g. 1 minute"
                  autoComplete="off"
                  aria-invalid={shown.longerTime ? true : undefined}
                  aria-describedby={describe('longerTime')}
                  onInput={(e) => set('longerTime', e.currentTarget.value)}
                />
                {errorFor('longerTime')}
              </div>
            )}
            <fieldset class="custom-components" data-field="components" tabIndex={-1} aria-describedby={describe('components')}>
              <legend>Components</legend>
              {(['V', 'S', 'M'] as const).map((c) => (
                <label key={c} class="switch">
                  <input type="checkbox" checked={draft.components.includes(c)} onChange={(e) => toggleComponent(c, e.currentTarget.checked)} />
                  {c === 'V' ? 'V (Verbal)' : c === 'S' ? 'S (Somatic)' : 'M (Material)'}
                </label>
              ))}
              {errorFor('components')}
            </fieldset>
            {draft.components.includes('M') && (
              <div class="field">
                <label for={fid('f7')}>Material</label>
                <input id={fid('f7')}
                  type="text"
                  data-field="material"
                  value={draft.material}
                  placeholder="e.g. a pinch of salt"
                  autoComplete="off"
                  aria-invalid={shown.material ? true : undefined}
                  aria-describedby={describe('material')}
                  onInput={(e) => set('material', e.currentTarget.value)}
                />
                {errorFor('material')}
              </div>
            )}
            <label class="switch">
              <input type="checkbox" checked={draft.concentration} onChange={(e) => set('concentration', e.currentTarget.checked)} />
              Concentration
            </label>
            <label class="switch">
              <input type="checkbox" checked={draft.ritual} onChange={(e) => set('ritual', e.currentTarget.checked)} />
              Ritual
            </label>
          </fieldset>
        ) : (
          <div class="field">
            <label for={fid('f8')}>What is it?</label>
            <select id={fid('f8')} value={draft.kind} onChange={(e) => set('kind', e.currentTarget.value as CustomCardDraft['kind'])}>
              {CUSTOM_KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <div class="custom-row">
          <div class="field">
            <label for={fid('f9')}>Range{!isSpell && <span class="custom-optional"> (optional)</span>}</label>
            <input id={fid('f9')}
              type="text"
              data-field="range"
              value={draft.range}
              placeholder={isSpell ? 'e.g. 60 feet' : 'e.g. 30 feet'}
              autoComplete="off"
              aria-invalid={shown.range ? true : undefined}
              aria-describedby={describe('range')}
              onInput={(e) => set('range', e.currentTarget.value)}
            />
            {errorFor('range')}
          </div>
          <div class="field">
            <label for={fid('f10')}>Duration{!isSpell && <span class="custom-optional"> (optional)</span>}</label>
            <input id={fid('f10')}
              type="text"
              data-field="duration"
              value={draft.duration}
              placeholder={isSpell ? 'e.g. Instantaneous' : 'e.g. 1 minute'}
              autoComplete="off"
              aria-invalid={shown.duration ? true : undefined}
              aria-describedby={describe('duration')}
              onInput={(e) => set('duration', e.currentTarget.value)}
            />
            {errorFor('duration')}
          </div>
        </div>

        <div class="custom-row">
          <div class="field">
            <label for={fid('f11')}>
              Uses <span class="custom-optional">(optional)</span>
            </label>
            <input id={fid('f11')}
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_CUSTOM_USES}
              data-field="usesMax"
              value={draft.usesMax}
              placeholder="No limit"
              aria-invalid={shown.usesMax ? true : undefined}
              aria-describedby={describe('usesMax', true)}
              onInput={(e) => set('usesMax', e.currentTarget.value)}
            />
            <small id={fid('usesMax-hint')} class="custom-hint">
              How many times before a rest.
            </small>
            {errorFor('usesMax')}
          </div>
          <div class="field">
            <label for={fid('f12')}>Comes back after</label>
            <select id={fid('f12')}
              value={draft.recharge}
              disabled={!draft.usesMax.trim()}
              onChange={(e) => set('recharge', e.currentTarget.value as CustomCardDraft['recharge'])}
            >
              <option value="short-rest">Short or Long Rest</option>
              <option value="long-rest">Long Rest</option>
            </select>
          </div>
        </div>

        <div class="field">
          <label for={fid('f13')}>Summary</label>
          <textarea id={fid('f13')}
            data-field="summary"
            rows={3}
            value={draft.summary}
            aria-invalid={shown.summary ? true : undefined}
            aria-describedby={describe('summary', true)}
            onInput={(e) => set('summary', e.currentTarget.value)}
          />
          <small id={fid('summary-hint')} class={`custom-hint${draft.summary.trim().length > MAX_SUMMARY_LENGTH ? ' is-over' : ''}`}>
            One or two short sentences in your own words, shown on the front. {draft.summary.trim().length}/{MAX_SUMMARY_LENGTH}
          </small>
          {errorFor('summary')}
        </div>

        <div class="field">
          <label for={fid('f14')}>
            Full rules text <span class="custom-optional">(optional)</span>
          </label>
          <textarea id={fid('f14')}
            data-field="fullText"
            rows={6}
            value={draft.fullText}
            aria-invalid={shown.fullText ? true : undefined}
            aria-describedby={describe('fullText', true)}
            onInput={(e) => set('fullText', e.currentTarget.value)}
          />
          <small id={fid('fullText-hint')} class="custom-hint">
            Shown on the back. Leave a blank line between paragraphs. **bold**, _italic_ and lines that start with a dash (a list) work too.
          </small>
          {errorFor('fullText')}
        </div>

        <section class="custom-preview" aria-labelledby={fid('preview')}>
          <h3 id={fid('preview')} class="step-sub">
            Preview
          </h3>
          <p class="muted custom-hint">Tap the card to see the back.</p>
          <div class="card-list">
            <Card card={card} stats={{ level: props.level }} headingLevel={4} />
          </div>
        </section>

        {tried && Object.keys(problems).length > 0 && (
          <p class="wizard-error" role="alert">
            Fix the marked fields to save the card.
          </p>
        )}
        {saveError && (
          <p class="wizard-error" role="alert">
            {saveError}
          </p>
        )}
        <div class="wizard-nav">
          <button type="button" class="btn btn-secondary" onClick={props.onCancel}>
            Cancel
          </button>
          <button type="submit" class="btn btn-primary" disabled={busy}>
            {props.card ? 'Save changes' : 'Add card'}
          </button>
        </div>
      </form>
    </div>
  );
}
