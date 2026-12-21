// Level Up on the character page (#10): the "Level Up" button, the steps (only what changes at
// the new level, reusing the creation wizard's Subclass / Class choices / Spells steps), the
// review with the new cards and numbers, and "Undo last level up". Rules: levelUp.ts.
// CharacterView uses the `useLevelUp` hook so its own changes stay to a few lines.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Card } from '../components/Card.tsx';
import { findClass } from '../data/rules.ts';
import { getShow2014 } from '../data/visibility.ts';
import { asiKey, casting, findSubclass, optionGroups, type Draft, type RulesData } from './rules.ts';
import { ChoicesStep, SpellsStep, SubclassStep, WeaponMasteryStep, type Update } from './Wizard.tsx';
import {
  applyLevelUp,
  canLevelUp,
  draftFromRecord,
  lastLevelUp,
  levelFields,
  withLevelFields,
  levelUpChoiceFilter,
  levelUpDraft,
  levelUpProblems,
  levelUpSteps,
  masteryChange,
  numberChanges,
  REPLACEABLE_ON_LEVEL_UP,
  swapLimits,
  undoLevelUp,
  type LevelUpStep,
} from './levelUp.ts';
import type { CharacterRecord } from './schema.ts';
import { updateLevel } from './store.ts';
import { featChoiceLabels } from './feats.ts';
import type { RecordChange } from './useLiveRecord.ts';
import './levelUp.css';

const STEP_TITLES: Record<LevelUpStep, string> = {
  subclass: 'Pick your subclass',
  choices: 'New choices',
  weapons: 'Weapon Mastery',
  spells: 'Spells',
  review: 'Check and level up',
};

/** Level Up state for the character page: `flow` replaces the page while leveling, `bar` sits under the header. */
export function useLevelUp(opts: { record: CharacterRecord; data: RulesData; onChange: (change: RecordChange) => void }) {
  const { record, data, onChange } = opts;
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<{ level: number; names: string[] } | null>(null);
  const [confirmUndo, setConfirmUndo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const backFromFlow = useRef(false);

  useEffect(() => {
    if (open || !backFromFlow.current) return;
    backFromFlow.current = false;
    window.scrollTo?.(0, 0);
    buttonRef.current?.focus({ preventScroll: true });
  }, [open]);

  const save = async (next: CharacterRecord) => {
    const fields = levelFields(next);
    await updateLevel(record.id, fields);
    // Only the leveled fields: counters, inventory or custom cards changed meanwhile stay.
    onChange((r) => withLevelFields(r, fields));
  };

  const finish = async (next: CharacterRecord) => {
    await save(next);
    const gained = next.levelHistory[next.levelHistory.length - 1]?.gained ?? [];
    setDone({ level: next.level, names: gained.map((id) => data.cards.get(id)?.name).filter((n): n is string => !!n) });
    setConfirmUndo(false);
    setError(null);
    backFromFlow.current = true;
    setOpen(false);
  };

  const undo = async () => {
    const prev = undoLevelUp(record, new Date());
    if (!prev) return;
    try {
      await save(prev);
      setDone(null);
      setConfirmUndo(false);
      setError(null);
    } catch (err) {
      setError(`Could not undo: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const flow = open ? (
    <LevelUpFlow
      record={record}
      data={data}
      onConfirm={finish}
      onCancel={() => {
        backFromFlow.current = true;
        setOpen(false);
      }}
    />
  ) : null;

  const last = lastLevelUp(record);
  const bar = (
    <section class="level-up-bar" aria-label="Level">
      {done && done.level === record.level && (
        <div class="panel level-up-done" role="status">
          <p>
            <strong>Level {done.level} reached.</strong>{' '}
            {done.names.length ? `New: ${done.names.join(', ')}.` : 'No new cards at this level; your numbers went up.'}
          </p>
          <button type="button" class="link-button" onClick={() => setDone(null)}>
            OK
          </button>
        </div>
      )}
      <div class="level-up-row">
        {canLevelUp(record) ? (
          <button ref={buttonRef} type="button" class="btn btn-primary level-up-btn" onClick={() => { setDone(null); setOpen(true); }}>
            <span aria-hidden="true" class="level-up-icon">⬆</span>Level Up to {record.level + 1}
          </button>
        ) : (
          <p class="muted level-up-max">Level 20: the highest level.</p>
        )}
        {last && !confirmUndo && (
          <button type="button" class="link-button level-up-undo" onClick={() => setConfirmUndo(true)}>
            Undo last level up
          </button>
        )}
      </div>
      {last && confirmUndo && (
        <div class="panel level-up-confirm" role="group" aria-label="Undo last level up">
          <p>
            Go back to level {last.from}? The cards and choices from this Level Up are removed. Spent uses stay as they are.
          </p>
          <div class="wizard-nav">
            <button type="button" class="btn btn-secondary" onClick={() => setConfirmUndo(false)}>
              Keep level {record.level}
            </button>
            <button type="button" class="btn btn-primary" onClick={() => void undo()}>
              Back to level {last.from}
            </button>
          </div>
        </div>
      )}
      {error && (
        <p class="wizard-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );

  return { flow, bar };
}

export function LevelUpFlow(props: {
  record: CharacterRecord;
  data: RulesData;
  onConfirm: (next: CharacterRecord) => Promise<void>;
  onCancel: () => void;
}) {
  const { record, data } = props;
  const before = useMemo(() => draftFromRecord(record), [record]);
  const [draft, setDraft] = useState<Draft>(() => levelUpDraft(record));
  const [show2014] = useState(getShow2014);
  const [stepIndex, setStepIndex] = useState(0);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const steps = levelUpSteps(data, before, draft, show2014);
  const step = steps[Math.min(stepIndex, steps.length - 1)];
  const problems = levelUpProblems(step, data, before, draft, show2014);

  useEffect(() => {
    window.scrollTo?.(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  const update: Update = (fn) => {
    setDraft((d) => fn(d));
    setError(null);
  };
  const go = (i: number) => {
    setTried(false);
    setError(null);
    setStepIndex(i);
  };
  const next = () => {
    setTried(true);
    if (!problems.length) go(steps.indexOf(step) + 1);
  };
  const confirm = async () => {
    const bad = steps.find((s) => levelUpProblems(s, data, before, draft, show2014).length > 0);
    if (bad) {
      setStepIndex(steps.indexOf(bad));
      setTried(true);
      return;
    }
    setBusy(true);
    try {
      await props.onConfirm(applyLevelUp(data, record, draft, new Date()));
    } catch (err) {
      setError(`Could not save: ${err instanceof Error ? err.message : String(err)}`);
      setBusy(false);
    }
  };

  const position = steps.indexOf(step) + 1;
  return (
    <form
      class="wizard level-up"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void (step === 'review' ? confirm() : next());
      }}
    >
      <p class="level-up-kicker">
        Level {record.level} → <strong>{draft.level}</strong>
      </p>
      <p class="wizard-progress">
        Step {position} of {steps.length}
      </p>
      <div class="wizard-bar" aria-hidden="true">
        <span style={{ width: `${(position / steps.length) * 100}%` }} />
      </div>
      <h2 ref={headingRef} tabIndex={-1} class="wizard-title">
        {STEP_TITLES[step]}
      </h2>

      {step === 'subclass' && <SubclassStep data={data} draft={draft} update={update} />}
      {step === 'choices' && <LevelUpChoices data={data} before={before} draft={draft} update={update} show2014={show2014} />}
      {step === 'weapons' && <LevelUpWeapons data={data} before={before} draft={draft} update={update} show2014={show2014} />}
      {step === 'spells' && <LevelUpSpells data={data} before={before} draft={draft} update={update} show2014={show2014} />}
      {step === 'review' && <LevelUpReview data={data} record={record} before={before} draft={draft} />}

      {(error || (tried && problems.length > 0)) && (
        <div class="wizard-error" role="alert">
          {error && <p>{error}</p>}
          {tried && problems.length > 0 && (
            <ul>
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div class="wizard-nav">
        {position > 1 ? (
          <button type="button" class="btn btn-secondary" onClick={() => go(position - 2)}>
            Back
          </button>
        ) : (
          <button type="button" class="btn btn-secondary" onClick={props.onCancel}>
            Cancel
          </button>
        )}
        <button type="submit" class="btn btn-primary" disabled={busy}>
          {step === 'review' ? (busy ? 'Saving…' : `Level up to ${draft.level}`) : 'Next'}
        </button>
      </div>
      {position > 1 && (
        <p class="level-up-cancel">
          <button type="button" class="link-button" onClick={props.onCancel}>
            Cancel Level Up
          </button>
        </p>
      )}
    </form>
  );
}

interface StepProps {
  data: RulesData;
  before: Draft;
  draft: Draft;
  update: Update;
  show2014: boolean;
}

function LevelUpChoices({ data, before, draft, update, show2014 }: StepProps) {
  const only = levelUpChoiceFilter(data, before, draft, show2014);
  const asiCard = findClass(data.rules, draft.classId!).levels[draft.level - 1].features.find((f) => f.endsWith('-ability-score-improvement'));
  const hasAsi = !!asiCard && only(asiKey(asiCard, draft.level));
  const canReplace = optionGroups(data, draft, show2014).some((g) => only(g.feature) && REPLACEABLE_ON_LEVEL_UP.includes(g.feature));
  return (
    <>
      {hasAsi && (
        <p class="panel note">
          <strong>Ability Score Improvement:</strong> take the <em>Ability Score Improvement</em> feat (+2 to one ability or +1 to two,
          up to 20) or another feat. The app doesn’t track ability scores: write the change on your sheet.
        </p>
      )}
      <ChoicesStep data={data} draft={draft} update={update} show2014={show2014} only={only} />
      {canReplace && <p class="muted note">You may also replace one earlier pick here (Eldritch Invocations, Metamagic or Fighting Style).</p>}
    </>
  );
}

function LevelUpWeapons({ data, before, draft, update }: StepProps) {
  const m = masteryChange(data, before, draft);
  const more = m.to - m.picked;
  return (
    <WeaponMasteryStep
      data={data}
      draft={draft}
      update={update}
      intro={
        <div class="panel level-up-news">
          <p>
            <strong>New at level {draft.level}:</strong>{' '}
            {m.to > m.from ? `you master ${m.to} kinds of weapons (was ${m.from}).` : `you master ${m.to} kinds of weapons.`}
            {more > 0 && ` Pick ${more} more.`}
          </p>
          <p class="muted">You may also swap one of your earlier weapons.</p>
        </div>
      }
    />
  );
}

function LevelUpSpells({ data, before, draft, update, show2014 }: StepProps) {
  const cls = findClass(data.rules, draft.classId!);
  const was = casting(data.rules, cls.id, before.level, before.choices);
  const now = casting(data.rules, cls.id, draft.level, draft.choices);
  const limit = swapLimits(cls.id);
  const news: string[] = [];
  if (was && now) {
    if (now.cantrips > was.cantrips) news.push(`${now.cantrips - was.cantrips} more cantrip${now.cantrips - was.cantrips > 1 ? 's' : ''}`);
    if (now.prepared > was.prepared) news.push(`${now.prepared - was.prepared} more prepared spell${now.prepared - was.prepared > 1 ? 's' : ''}`);
    if (now.maxSpellLevel > was.maxSpellLevel) news.push(`level ${now.maxSpellLevel} spells`);
  }
  return (
    <>
      {now && (
        <div class="panel level-up-news">
          <p>
            <strong>New at level {draft.level}:</strong> {news.length ? news.join(', ') + '.' : 'no new spells to pick.'}
          </p>
          <p class="muted">
            {now.cantrips > 0 && 'You may swap one cantrip. '}
            {limit.prepared === Number.POSITIVE_INFINITY
              ? `A ${cls.name} can change any prepared spells after a Long Rest.`
              : 'You may swap one prepared spell.'}
            {cls.id === 'wizard' && ' Your spellbook isn’t tracked: pick spells you have in it.'}
          </p>
        </div>
      )}
      <SpellsStep data={data} draft={draft} update={update} show2014={show2014} />
    </>
  );
}

function LevelUpReview({ data, record, before, draft }: { data: RulesData; record: CharacterRecord; before: Draft; draft: Draft }) {
  const preview = useMemo(() => applyLevelUp(data, record, draft, new Date()), [data, record, draft]);
  const gained = preview.levelHistory[preview.levelHistory.length - 1].gained.map((id) => data.cards.get(id)).filter((c) => !!c);
  const lost = [...record.spells.cantrips, ...record.spells.prepared].filter(
    (id) => !preview.spells.cantrips.includes(id) && !preview.spells.prepared.includes(id),
  );
  const changes = numberChanges(data, before, draft);
  const sub = findSubclass(data.rules, preview.subclassId ?? undefined);
  const stats = { level: draft.level };
  const choices = featChoiceLabels(preview.choices.featChoices, { cards: data.cards, weapons: data.rules.weapons });
  return (
    <>
      <p>
        Level {draft.level} {findClass(data.rules, draft.classId!).name}
        {sub && ` · ${sub.name}`}
      </p>
      {changes.length > 0 && (
        <section class="panel numbers level-up-numbers" aria-labelledby="lu-numbers">
          <h3 id="lu-numbers" class="step-sub">
            Numbers that go up
          </h3>
          <dl>
            {changes.map((c) => (
              <div key={c.label}>
                <dt>{c.label}</dt>
                <dd>
                  <span class="muted">{c.from}</span> → <strong>{c.to}</strong>
                </dd>
              </div>
            ))}
          </dl>
          <p class="muted note">Spent uses stay spent; Long Rest fills everything up.</p>
        </section>
      )}
      {lost.length > 0 && (
        <p class="muted">Swapped out: {lost.map((id) => data.cards.get(id)?.name ?? id).join(', ')}.</p>
      )}
      <h3 class="step-sub">New cards ({gained.length})</h3>
      {gained.length ? (
        <div class="card-list">
          {gained.map((c) => (
            <Card key={c.id} card={c} stats={stats} headingLevel={4} choice={choices.get(c.id)} />
          ))}
        </div>
      ) : (
        <p class="panel">No new cards at this level. Your numbers above still go up.</p>
      )}
    </>
  );
}
