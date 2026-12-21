// Edit on the character page (#76): change feats (and their choices), mastered weapons and
// spells after creation, with the creation pickers and their checks. The page is behind the
// character's PIN (PinGate), so the Edit button only shows once it is unlocked. Rules: edit.ts.
// CharacterView uses the `useEditCharacter` hook, like useLevelUp.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { findClass } from '../data/rules.ts';
import { getShow2014 } from '../data/visibility.ts';
import { featSlots, findBackground, speciesFeatChoices, type Draft, type RulesData } from './rules.ts';
import { ChoicesStep, SpellsStep, WeaponMasteryStep, type Update } from './Wizard.tsx';
import { FeatChoices, FeatPicker } from './FeatPicker.tsx';
import { BACKGROUND_SLOT } from './feats.ts';
import { lastLevelUp } from './levelUp.ts';
import { SECTION_TITLES, applyEdit, editChanges, editDraft, editFields, editProblems, editSections, featGroupFilter, withEditFields, type EditSection } from './edit.ts';
import type { CharacterRecord } from './schema.ts';
import { updateBuild } from './store.ts';
import type { RecordChange } from './useLiveRecord.ts';
import './edit.css';

/** Edit state for the character page: `flow` replaces the page while editing, `button` goes in the tools row, `notice` under it. */
export function useEditCharacter(opts: { record: CharacterRecord; data: RulesData; onChange: (change: RecordChange) => void }) {
  const { record, data, onChange } = opts;
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const backFromFlow = useRef(false);
  const sections = editSections(data, editDraft(record), getShow2014());

  useEffect(() => {
    if (open || !backFromFlow.current) return;
    backFromFlow.current = false;
    window.scrollTo?.(0, 0);
    buttonRef.current?.focus({ preventScroll: true });
  }, [open]);

  const close = () => {
    backFromFlow.current = true;
    setOpen(false);
  };

  const save = async (next: CharacterRecord, summary: string) => {
    const fields = editFields(next);
    await updateBuild(record.id, fields);
    // Only the edited fields (and spent uses of removed cards): counters, HP or inventory changed meanwhile stay.
    onChange((r) => withEditFields(r, fields));
    setSaved(summary);
    close();
  };

  const flow = open ? <EditFlow record={record} data={data} onSave={save} onCancel={close} /> : null;

  const button =
    sections.length > 0 ? (
      <button ref={buttonRef} type="button" class="btn btn-secondary edit-open" onClick={() => { setSaved(null); setOpen(true); }}>
        <span aria-hidden="true">✎ </span>Edit
      </button>
    ) : null;

  const notice = saved ? (
    <div class="panel level-up-done edit-done" role="status">
      <p>
        <strong>Changes saved.</strong> {saved}
      </p>
      <button type="button" class="link-button" onClick={() => setSaved(null)}>
        OK
      </button>
    </div>
  ) : null;

  return { flow, button, notice };
}

const names = (data: RulesData, ids: string[]) => ids.map((id) => data.cards.get(id)?.name ?? id);

export function EditFlow(props: {
  record: CharacterRecord;
  data: RulesData;
  onSave: (next: CharacterRecord, summary: string) => Promise<void>;
  onCancel: () => void;
}) {
  const { record, data } = props;
  const [draft, setDraft] = useState<Draft>(() => editDraft(record));
  const [show2014] = useState(getShow2014);
  const [section, setSection] = useState<EditSection | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const sections = editSections(data, draft, show2014);
  const problems = new Map(sections.map((s) => [s, editProblems(s, data, draft, show2014)]));
  const preview = useMemo(() => applyEdit(data, record, draft, new Date()), [data, record, draft]);
  const changes = editChanges(record, preview);
  const changed = changes.added.length > 0 || changes.removed.length > 0 || JSON.stringify(preview.choices) !== JSON.stringify(record.choices);

  useEffect(() => {
    window.scrollTo?.(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [section]);

  const update: Update = (fn) => {
    setDraft((d) => fn(d));
    setError(null);
  };

  const save = async () => {
    setTried(true);
    const bad = sections.find((s) => problems.get(s)!.length > 0);
    if (bad) return;
    setBusy(true);
    try {
      const parts = [
        changes.added.length > 0 && `New: ${names(data, changes.added).join(', ')}.`,
        changes.removed.length > 0 && `Removed: ${names(data, changes.removed).join(', ')}.`,
      ].filter(Boolean);
      await props.onSave(applyEdit(data, record, draft, new Date()), parts.join(' ') || 'Your choices were updated.');
    } catch (err) {
      setError(`Could not save: ${err instanceof Error ? err.message : String(err)}`);
      setBusy(false);
    }
  };

  if (section) {
    const p = problems.get(section) ?? [];
    return (
      <form
        class="wizard edit-flow"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setSection(null);
        }}
      >
        <p class="level-up-kicker">Edit {record.name}</p>
        <h2 ref={headingRef} tabIndex={-1} class="wizard-title">
          {SECTION_TITLES[section]}
        </h2>
        {section === 'feats' && <FeatsSection data={data} draft={draft} update={update} show2014={show2014} />}
        {section === 'weapons' && (
          <WeaponMasteryStep
            data={data}
            draft={draft}
            update={update}
            intro={<p class="muted">Pick the kinds of weapons you master. The mastery cards below follow your picks.</p>}
          />
        )}
        {section === 'spells' && (
          <>
            {draft.classId === 'wizard' && <p class="panel note">Your spellbook isn’t tracked: pick spells you have in it.</p>}
            <SpellsStep data={data} draft={draft} update={update} show2014={show2014} />
          </>
        )}
        {p.length > 0 && (
          <div class="wizard-error" role="alert">
            <ul>
              {p.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </div>
        )}
        <div class="wizard-nav edit-section-nav">
          <button type="submit" class="btn btn-primary">
            Done
          </button>
        </div>
      </form>
    );
  }

  const hasProblems = sections.some((s) => problems.get(s)!.length > 0);
  return (
    <form
      class="wizard edit-flow"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <p class="level-up-kicker">Edit {record.name}</p>
      <h2 ref={headingRef} tabIndex={-1} class="wizard-title">
        What do you want to change?
      </h2>
      <p class="muted">
        The same rules as when you made the character. Species, background, class, subclass and ability scores stay as they are.
      </p>
      <ul class="edit-sections">
        {sections.map((s) => {
          const p = problems.get(s)!;
          return (
            <li key={s} class={`panel edit-section${p.length ? ' edit-section-bad' : ''}`}>
              <div class="edit-section-text">
                <h3 class="step-sub">{SECTION_TITLES[s]}</h3>
                <p class="muted">{sectionSummary(s, data, draft)}</p>
                {p.length > 0 && <p class="edit-section-problem">{p.length === 1 ? p[0] : `${p.length} things to fix`}</p>}
              </div>
              <button type="button" class="btn btn-secondary edit-section-btn" onClick={() => setSection(s)} aria-label={`Change ${SECTION_TITLES[s]}`}>
                Change
              </button>
            </li>
          );
        })}
      </ul>

      <section class="panel edit-changes" aria-labelledby="edit-changes">
        <h3 id="edit-changes" class="step-sub">
          Your changes
        </h3>
        {changed ? (
          <>
            {changes.added.length > 0 && (
              <p>
                <strong>New:</strong> {names(data, changes.added).join(', ')}
              </p>
            )}
            {changes.removed.length > 0 && (
              <p>
                <strong>Removed:</strong> {names(data, changes.removed).join(', ')}
              </p>
            )}
            {changes.added.length + changes.removed.length === 0 && <p>Choices inside your feats changed.</p>}
            <p class="muted note">Spent HP, slots and uses stay as they are; uses of a removed card go with it.</p>
          </>
        ) : (
          <p class="muted">Nothing changed yet.</p>
        )}
      </section>
      {lastLevelUp(record) && <p class="muted note">“Undo last level up” goes back to the character before that Level Up, so it also undoes changes made here.</p>}

      {(error || (tried && hasProblems)) && (
        <div class="wizard-error" role="alert">
          {error && <p>{error}</p>}
          {tried && hasProblems && <p>Fix the sections marked above first.</p>}
        </div>
      )}

      <div class="wizard-nav">
        <button type="button" class="btn btn-secondary" onClick={props.onCancel}>
          Cancel
        </button>
        <button type="submit" class="btn btn-primary" disabled={busy || !changed}>
          {busy ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </form>
  );
}

function sectionSummary(section: EditSection, data: RulesData, draft: Draft): string {
  if (section === 'weapons') {
    const ids = draft.choices.weaponMasteries ?? [];
    const w = data.rules.weapons ?? [];
    return ids.length ? ids.map((id) => w.find((x) => x.id === id)?.name ?? id).join(', ') : 'No weapons picked.';
  }
  if (section === 'spells') {
    const n = draft.spells.cantrips.length + draft.spells.prepared.length + draft.spells.extra.reduce((t, e) => t + e.cantrips.length + e.spells.length, 0);
    return n ? `${draft.spells.cantrips.length} cantrips, ${draft.spells.prepared.length} prepared${draft.spells.extra.length ? ', plus spells from feats or species' : ''}.` : 'No spells picked.';
  }
  const feats = featSlots(data, draft).map((s) => s.feat.name);
  return feats.length ? feats.join(', ') : 'No feats.';
}

function FeatsSection({ data, draft, update, show2014 }: { data: RulesData; draft: Draft; update: Update; show2014: boolean }) {
  const only = featGroupFilter(data, draft, show2014);
  const bg = findBackground(data.rules, draft.backgroundId);
  const bgFeat = bg && data.cards.get(bg.feat.card);
  const cls = findClass(data.rules, draft.classId!);
  return (
    <>
      <p class="muted">Swap a feat or change what it asks for. Feats you don’t qualify for are hidden; the checks are the ones from creation.</p>
      {bgFeat?.choices?.length ? (
        <>
          <h3 class="step-sub">
            {bgFeat.name} <span class="muted">(from your background)</span>
          </h3>
          <FeatChoices data={data} draft={draft} update={update} show2014={show2014} feat={bgFeat} slot={BACKGROUND_SLOT} />
        </>
      ) : null}
      {speciesFeatChoices(data, draft.speciesId).map((c) => (
        <FeatPicker
          key={c.trait}
          data={data}
          draft={draft}
          update={update}
          show2014={show2014}
          single
          max={1}
          slot={c.trait}
          legend={`${data.cards.get(c.trait)?.name ?? 'Versatile'}: your Origin feat`}
          values={draft.choices.speciesFeats[c.trait] ? [draft.choices.speciesFeats[c.trait]] : []}
          onChange={([v]) => update((d) => ({ ...d, choices: { ...d.choices, speciesFeats: { ...d.choices.speciesFeats, [c.trait]: v } } }))}
          options={c.options}
        />
      ))}
      <ChoicesStep data={data} draft={draft} update={update} show2014={show2014} only={only} intro={null} />
      <p class="muted note">
        A feat’s cards (and spells it gives) come and go with it. The app doesn’t track ability scores: if you swap the Ability Score
        Improvement feat, fix them on your sheet. {cls.name} features that aren’t feats can’t be changed here.
      </p>
    </>
  );
}
