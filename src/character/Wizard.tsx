// New character wizard (#6): name → species → class & level → subclass → background →
// class choices → spells → review → save. Steps that don't apply are skipped (see stepsFor).
// Everything is decided by rules.json and the card files; this file is only the UI.
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Ability, ClassId } from '../data/cardSchema.ts';
import { ABILITIES } from '../data/cardSchema.ts';
import { Card } from '../components/Card.tsx';
import { CLASS_LABELS } from '../components/classLabels.ts';
import { sourceTag } from '../components/cardFormat.ts';
import { findClass } from '../data/rules.ts';
import { getShow2014, isVisible, setShow2014 } from '../data/visibility.ts';
import { RadioList, CheckList } from './ChoiceList.tsx';
import { SpellList, SpellSearch } from './SpellPicker.tsx';
import { WeaponPicker } from './WeaponPicker.tsx';
import { FeatChoices, FeatPicker } from './FeatPicker.tsx';
import { BACKGROUND_SLOT, featChoiceLabels } from './feats.ts';
import {
  MAGIC_INITIATE_LISTS,
  allSpellIds,
  assembleFeatures,
  buildRecord,
  casting,
  emptyDraft,
  extraFor,
  extraSpellSources,
  featSpells,
  findBackground,
  findSpecies,
  masteryCardIds,
  masteryCount,
  masteryWeapons,
  optionGroups,
  orderChoices,
  speciesFeatChoices,
  spellOptions,
  stepProblems,
  stepsFor,
  tableNumbers,
  unmetPrerequisite,
  type Draft,
  type RulesData,
  type StepId,
} from './rules.ts';
import { cleanName, nameProblem, MAX_NAME_LENGTH, type CharacterRecord } from './schema.ts';
import { addCharacter, DuplicateNameError, existingName, requestPersistentStorage } from './store.ts';
import { characterHref } from './links.ts';
import { hashPin } from './pin.ts';
import { markUnlocked } from './lock.ts';
import { NewPinFields, emptyNewPin, newPinProblems, type NewPin } from './PinField.tsx';
import { NOT_SECURITY_TEXT } from './PinGate.tsx';
import { useRulesData } from './useRulesData.ts';
import { ExportButton } from './Backup.tsx';
import './character.css';

export const ABILITY_NAMES: Record<Ability, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};

const STEP_TITLES: Record<StepId, string> = {
  name: 'Name',
  pin: 'Lock with a PIN',
  species: 'Species',
  class: 'Class and level',
  subclass: 'Subclass',
  background: 'Background',
  choices: 'Class choices',
  weapons: 'Weapon Mastery',
  spells: 'Spells',
  review: 'Check and save',
};

export type Update = (fn: (d: Draft) => Draft) => void;

export interface WizardProps {
  /** For tests: make ids and dates predictable. */
  newId?: () => string;
}

export function CharacterWizard({ newId = () => crypto.randomUUID() }: WizardProps) {
  const loaded = useRulesData();
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  // #7: kept out of the draft so the plain PIN is never saved; only its hash goes in the record.
  const [pin, setPin] = useState<NewPin>(emptyNewPin);
  const [show2014, setShow] = useState(getShow2014);
  const [stepIndex, setStepIndex] = useState(0);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<CharacterRecord | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  const data = loaded.status === 'ready' ? loaded.value : undefined;
  const steps = stepsFor(data, draft, show2014);
  const step = steps[Math.min(stepIndex, steps.length - 1)];

  // Move focus and scroll to the new step's heading (screen readers hear the new step).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
    window.scrollTo?.(0, 0);
  }, [step, saved]);

  if (loaded.status === 'loading') return <p class="panel" role="status">Loading the rules…</p>;
  if (loaded.status === 'error')
    return (
      <div class="panel" role="alert">
        <p>Could not load the rules data: {loaded.message}</p>
        <p class="muted">Open the app once while online so it can save everything for offline use.</p>
      </div>
    );
  if (saved) return <SavedScreen record={saved} headingRef={headingRef} />;
  const rules = loaded.value;

  const update: Update = (fn) => {
    setDraft((d) => fn(d));
    setError(null);
  };
  const toggle2014 = (on: boolean) => {
    setShow(on);
    setShow2014(on);
  };
  const problemsFor = (s: StepId) =>
    s === 'name' ? (nameProblem(draft.name) ? [nameProblem(draft.name)!] : []) : s === 'pin' ? newPinProblems(pin) : stepProblems(s, rules, draft, show2014);
  const problems = problemsFor(step);

  const goNext = async () => {
    setTried(true);
    if (problems.length) return;
    if (step === 'name') {
      try {
        const existing = await existingName(draft.name);
        if (existing) {
          setError(nameTakenText(existing));
          return;
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return;
      }
    }
    setTried(false);
    setError(null);
    setStepIndex(steps.indexOf(step) + 1);
  };
  const goBack = () => {
    setTried(false);
    setError(null);
    setStepIndex(Math.max(0, steps.indexOf(step) - 1));
  };

  const save = async () => {
    const firstBad = steps.find((s) => s !== 'review' && problemsFor(s).length > 0);
    if (firstBad) {
      setStepIndex(steps.indexOf(firstBad));
      setTried(true);
      return;
    }
    setBusy(true);
    try {
      const record = { ...buildRecord(rules, draft, { id: newId(), now: new Date() }), pin: await hashPin(pin.pin) };
      await addCharacter(record);
      // Just created on this phone: open it without asking for the PIN in this session.
      markUnlocked(record.id);
      // Ask the browser to keep our data (helps against iOS/low-space eviction). Silent.
      void requestPersistentStorage();
      setSaved(record);
    } catch (e) {
      setError(e instanceof DuplicateNameError ? e.message : `Could not save: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const position = steps.indexOf(step) + 1;
  return (
    <form
      class="wizard"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void (step === 'review' ? save() : goNext());
      }}
    >
      <p class="wizard-progress">
        Step {position}
        {/* The total depends on the class, so only show it once a class is picked. */}
        {draft.classId && ` of ${steps.length}`}
      </p>
      <div class="wizard-bar" aria-hidden="true">
        <span style={{ width: `${(position / steps.length) * 100}%` }} />
      </div>
      <h2 ref={headingRef} tabIndex={-1} class="wizard-title">
        {STEP_TITLES[step]}
      </h2>

      {step === 'name' && <NameStep draft={draft} update={update} />}
      {step === 'pin' && <PinStep name={cleanName(draft.name)} value={pin} onChange={(v) => { setPin(v); setError(null); }} />}
      {step === 'species' && <SpeciesStep data={rules} draft={draft} update={update} show2014={show2014} onShow2014={toggle2014} />}
      {step === 'class' && <ClassStep data={rules} draft={draft} update={update} />}
      {step === 'subclass' && <SubclassStep data={rules} draft={draft} update={update} />}
      {step === 'background' && <BackgroundStep data={rules} draft={draft} update={update} show2014={show2014} />}
      {step === 'choices' && <ChoicesStep data={rules} draft={draft} update={update} show2014={show2014} />}
      {step === 'weapons' && <WeaponMasteryStep data={rules} draft={draft} update={update} />}
      {step === 'spells' && <SpellsStep data={rules} draft={draft} update={update} show2014={show2014} />}
      {step === 'review' && <ReviewStep data={rules} draft={draft} />}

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
        {position > 1 && (
          <button type="button" class="btn btn-secondary" onClick={goBack}>
            Back
          </button>
        )}
        <button type="submit" class="btn btn-primary" disabled={busy}>
          {step === 'review' ? (busy ? 'Saving…' : 'Save character') : 'Next'}
        </button>
      </div>
    </form>
  );
}

export const nameTakenText = (name: string) =>
  `There is already a character called “${cleanName(name)}” on this phone. Pick another name.`;

// ---------- Steps ----------

function NameStep({ draft, update }: { draft: Draft; update: Update }) {
  return (
    <>
      <label class="field">
        <span>Character name</span>
        <input
          type="text"
          value={draft.name}
          maxLength={MAX_NAME_LENGTH + 10}
          autoComplete="off"
          autoCapitalize="words"
          spellcheck={false}
          onInput={(e) => {
            const name = e.currentTarget.value;
            update((d) => ({ ...d, name }));
          }}
        />
      </label>
      <p class="muted">Each name can be used once on this phone.</p>
    </>
  );
}

function PinStep({ name, value, onChange }: { name: string; value: NewPin; onChange: (v: NewPin) => void }) {
  return (
    <>
      <p>
        Home lists every character on this phone. Opening <strong>{name}</strong> will ask for this PIN.
      </p>
      <NewPinFields value={value} onChange={onChange} />
      <p class="muted note">
        {NOT_SECURITY_TEXT} If you forget it, your DM’s master PIN can open the character, or you can delete it and start
        again.
      </p>
    </>
  );
}

function SpeciesStep(props: { data: RulesData; draft: Draft; update: Update; show2014: boolean; onShow2014: (on: boolean) => void }) {
  const { data, draft, update, show2014 } = props;
  const list = data.rules.species.filter((s) => isVisible(s, show2014) || s.id === draft.speciesId);
  const species = findSpecies(data.rules, draft.speciesId);
  return (
    <>
      <p class="muted">Your species gives you a few traits, like Darkvision or extra speed.</p>
      <label class="switch">
        <input type="checkbox" checked={show2014} onChange={(e) => props.onShow2014(e.currentTarget.checked)} />
        <span>Show 2014 options (Half-Elf, Half-Orc and older rules)</span>
      </label>
      <RadioList
        legend="Species"
        hideLegend
        value={draft.speciesId}
        onChange={(speciesId) => update((d) => ({ ...d, speciesId, choices: { ...d.choices, species: {}, speciesFeats: {} } }))}
        items={list.map((s) => ({
          value: s.id,
          label: s.name,
          tag: sourceTag(s),
          hint: `${s.size.replace(/ \(.*\)$/, '')} · Speed ${s.speed} ft · ${s.traits.map((t) => data.cards.get(t)?.name).filter(Boolean).join(', ')}`,
        }))}
      />
      {species?.notes && <p class="note panel">{species.notes}</p>}
      {species?.choices.map((c) => (
        <RadioList
          key={c.card}
          legend={`Choose your ${c.name}`}
          value={draft.choices.species[c.card]}
          onChange={(v) => update((d) => ({ ...d, choices: { ...d.choices, species: { ...d.choices.species, [c.card]: v } } }))}
          items={c.options.map((o) => ({ value: o, label: o }))}
        />
      ))}
      {speciesFeatChoices(data, species?.id).map((c) => (
        <FeatPicker
          key={c.trait}
          data={data}
          draft={draft}
          update={update}
          show2014={props.show2014}
          single
          max={1}
          slot={c.trait}
          legend={`${data.cards.get(c.trait)?.name ?? 'Versatile'}: choose an Origin feat`}
          values={draft.choices.speciesFeats[c.trait] ? [draft.choices.speciesFeats[c.trait]] : []}
          onChange={([v]) => update((d) => ({ ...d, choices: { ...d.choices, speciesFeats: { ...d.choices.speciesFeats, [c.trait]: v } } }))}
          options={c.options}
        />
      ))}
    </>
  );
}

function ClassStep({ data, draft, update }: { data: RulesData; draft: Draft; update: Update }) {
  const setLevel = (level: number) => update((d) => ({ ...d, level: Math.min(20, Math.max(1, Math.round(level) || 1)) }));
  return (
    <>
      <div class="field">
        <span id="level-label">Level</span>
        <div class="stepper" role="group" aria-labelledby="level-label">
          <button type="button" class="btn btn-secondary" aria-label="Lower level" disabled={draft.level <= 1} onClick={() => setLevel(draft.level - 1)}>
            −
          </button>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={20}
            aria-labelledby="level-label"
            value={draft.level}
            onChange={(e) => setLevel(Number(e.currentTarget.value))}
          />
          <button type="button" class="btn btn-secondary" aria-label="Raise level" disabled={draft.level >= 20} onClick={() => setLevel(draft.level + 1)}>
            +
          </button>
        </div>
        <p class="muted">New characters usually start at level 1. Ask your DM.</p>
      </div>
      <RadioList
        legend="Class"
        value={draft.classId}
        onChange={(v) =>
          update((d) =>
            d.classId === v
              ? d
              : {
                  ...d,
                  classId: v as ClassId,
                  subclassId: undefined,
                  choices: { ...d.choices, classOrders: {}, classOptions: {}, weaponMasteries: undefined },
                  spells: { ...d.spells, cantrips: [], prepared: [] },
                },
          )
        }
        items={data.rules.classes.map((c) => ({
          value: c.id,
          label: c.name,
          tag: sourceTag(c),
          hint: `Main ability: ${c.primaryAbility} · d${c.hitDie} hit die${c.spellcasting ? ' · Casts spells' : ''}`,
        }))}
      />
    </>
  );
}

export function SubclassStep({ data, draft, update }: { data: RulesData; draft: Draft; update: Update }) {
  const cls = findClass(data.rules, draft.classId!);
  const subs = data.rules.subclasses.filter((s) => s.classId === cls.id);
  return (
    <>
      <p class="muted">
        At level {cls.subclassLevel} every {cls.name} picks a subclass. The free rules include one per class; others from the books can
        be added as custom cards later.
      </p>
      <RadioList
        legend={`${cls.name} subclass`}
        hideLegend
        value={draft.subclassId}
        onChange={(subclassId) => update((d) => ({ ...d, subclassId }))}
        items={subs.map((s) => ({ value: s.id, label: s.name, tag: sourceTag(s), hint: s.tagline }))}
      />
    </>
  );
}

function BackgroundStep({ data, draft, update, show2014 }: { data: RulesData; draft: Draft; update: Update; show2014: boolean }) {
  const bg = findBackground(data.rules, draft.backgroundId);
  const boosts = draft.choices.abilityBoosts ?? { mode: 'two-one' as const, bonuses: {} };
  const setBoosts = (b: typeof boosts) => update((d) => ({ ...d, choices: { ...d.choices, abilityBoosts: b } }));
  const plus2 = ABILITIES.find((a) => boosts.bonuses[a] === 2);
  const plus1 = ABILITIES.find((a) => boosts.bonuses[a] === 1);
  const feat = bg && data.cards.get(bg.feat.card);
  return (
    <>
      <p class="muted">Your background is what you did before adventuring. It raises ability scores and gives you a feat.</p>
      <RadioList
        legend="Background"
        hideLegend
        value={draft.backgroundId}
        onChange={(backgroundId) =>
          update((d) => ({ ...d, backgroundId, choices: { ...d.choices, abilityBoosts: undefined }, spells: { ...d.spells, extra: d.spells.extra.filter((e) => e.source.includes('@')) } }))
        }
        items={data.rules.backgrounds.map((b) => ({
          value: b.id,
          label: b.name,
          tag: sourceTag(b),
          hint: `${b.abilityScores.map((a) => ABILITY_NAMES[a]).join(', ')} · ${data.cards.get(b.feat.card)?.name ?? ''}${b.feat.note ? ` (${b.feat.note})` : ''} · ${b.skills.join(', ')}`,
        }))}
      />
      {bg && (
        <>
          <RadioList
            legend="Ability score increases"
            value={boosts.mode}
            onChange={(mode) =>
              setBoosts(
                mode === 'one-one-one'
                  ? { mode, bonuses: Object.fromEntries(bg.abilityScores.map((a) => [a, 1])) }
                  : { mode: 'two-one', bonuses: {} },
              )
            }
            items={[
              { value: 'two-one', label: '+2 to one, +1 to another' },
              { value: 'one-one-one', label: `+1 to all three (${bg.abilityScores.map((a) => ABILITY_NAMES[a]).join(', ')})` },
            ]}
          />
          {boosts.mode === 'two-one' && (
            <div class="boost-pickers">
              <div class="field">
                <label for="boost-2">+2 to</label>
                <select
                  id="boost-2"
                  value={plus2 ?? ''}
                  onChange={(e) => {
                    const a = e.currentTarget.value as Ability;
                    setBoosts({ mode: 'two-one', bonuses: { ...(plus1 && plus1 !== a ? { [plus1]: 1 } : {}), ...(a ? { [a]: 2 } : {}) } });
                  }}
                >
                  <option value="">Choose…</option>
                  {bg.abilityScores.map((a) => (
                    <option key={a} value={a}>
                      {ABILITY_NAMES[a]}
                    </option>
                  ))}
                </select>
              </div>
              <div class="field">
                <label for="boost-1">+1 to</label>
                <select
                  id="boost-1"
                  value={plus1 ?? ''}
                  onChange={(e) => {
                    const a = e.currentTarget.value as Ability;
                    setBoosts({ mode: 'two-one', bonuses: { ...(plus2 && plus2 !== a ? { [plus2]: 2 } : {}), ...(a ? { [a]: 1 } : {}) } });
                  }}
                >
                  <option value="">Choose…</option>
                  {bg.abilityScores
                    .filter((a) => a !== plus2)
                    .map((a) => (
                      <option key={a} value={a}>
                        {ABILITY_NAMES[a]}
                      </option>
                    ))}
                </select>
              </div>
            </div>
          )}
          <p class="muted">The app doesn’t track ability scores yet: note these on your sheet.</p>
          {feat && (
            <>
              <h3 class="step-sub">
                Your Origin feat: {feat.name}
                {bg.feat.note ? ` (${bg.feat.note})` : ''}
              </h3>
              <Card card={feat} headingLevel={4} />
              <FeatChoices data={data} draft={draft} update={update} show2014={show2014} feat={feat} slot={BACKGROUND_SLOT} />
            </>
          )}
        </>
      )}
    </>
  );
}

export function ChoicesStep(props: {
  data: RulesData;
  draft: Draft;
  update: Update;
  show2014: boolean;
  /** #10 Level Up: show only these groups (feature card ids / ASI keys). */
  only?: (feature: string) => boolean;
  /** #76 Edit: replaces the opening line (null for none). */
  intro?: ComponentChildren;
}) {
  const { data, draft, update, show2014, only = () => true } = props;
  const groups = optionGroups(data, draft, show2014).filter((g) => only(g.feature));
  return (
    <>
      {props.intro !== undefined ? props.intro : <p class="muted">Some {CLASS_LABELS[draft.classId!]} features let you choose. Tap a choice; the last screen shows the full cards.</p>}
      {orderChoices(data, draft).filter((o) => only(o.card)).map((o) => (
        <RadioList
          key={o.card}
          legend={o.name}
          value={draft.choices.classOrders[o.card]}
          onChange={(v) => update((d) => ({ ...d, choices: { ...d.choices, classOrders: { ...d.choices.classOrders, [o.card]: v } } }))}
          items={o.options.map((x) => ({ value: x.name, label: x.name, hint: x.hint }))}
        />
      ))}
      {groups.map((g) => {
        const values = draft.choices.classOptions[g.feature] ?? [];
        const picked = values.map((id) => data.cards.get(id)).filter((c) => !!c);
        const setValues = (ids: string[]) => update((d) => ({ ...d, choices: { ...d.choices, classOptions: { ...d.choices.classOptions, [g.feature]: ids } } }));
        // #61: Fighting Style, Epic Boon and Ability Score Improvement groups hold feats.
        if (g.options.every((c) => c.category === 'feat'))
          return (
            <FeatPicker key={g.feature} data={data} draft={draft} update={update} show2014={show2014} legend={g.name} slot={g.feature} options={g.options} values={values} max={g.count} onChange={setValues} />
          );
        return (
          <CheckList
            key={g.feature}
            legend={g.name}
            noun={g.count === 1 ? 'choice' : 'choices'}
            max={g.count}
            values={values}
            onChange={(ids) => update((d) => ({ ...d, choices: { ...d.choices, classOptions: { ...d.choices.classOptions, [g.feature]: ids } } }))}
            items={g.options.map((c) => ({
              value: c.id,
              label: c.name,
              tag: sourceTag(c),
              hint: (
                <>
                  {c.prerequisite && <span class="spell-line">Needs: {c.prerequisite}</span>}
                  {c.summary}
                </>
              ),
              disabledReason: values.includes(c.id) ? undefined : unmetPrerequisite(c, draft.level, picked),
            }))}
          />
        );
      })}
    </>
  );
}

/**
 * #70: pick the kinds of weapons whose mastery property you can use; below, the property cards
 * those picks give (one card per property). Level Up passes `intro` to say what's new.
 */
export function WeaponMasteryStep(props: { data: RulesData; draft: Draft; update: Update; intro?: ComponentChildren }) {
  const { data, draft, update } = props;
  const cls = findClass(data.rules, draft.classId!);
  const count = masteryCount(data.rules, cls.id, draft.level);
  const cards = masteryCardIds(data, draft).map((id) => data.cards.get(id)!);
  return (
    <>
      {props.intro ?? (
        <p class="muted">
          Pick {count} kinds of weapons. When you attack with one of them, you can use its mastery property, like Graze or Topple.
          {' '}You can change one pick after a Long Rest.
        </p>
      )}
      {cls.id === 'barbarian' && <p class="muted note">A Barbarian masters melee weapons only.</p>}
      {cls.id === 'rogue' && <p class="muted note">A Rogue masters Simple weapons and Martial weapons with Finesse or Light.</p>}
      <WeaponPicker
        weapons={masteryWeapons(data.rules, cls.id)}
        values={draft.choices.weaponMasteries ?? []}
        max={count}
        onChange={(ids) => update((d) => ({ ...d, choices: { ...d.choices, weaponMasteries: ids } }))}
      />
      <h3 class="step-sub">Your mastery cards ({cards.length})</h3>
      {cards.length ? (
        <div class="card-list">
          {cards.map((c) => (
            <Card key={c.id} card={c} headingLevel={4} />
          ))}
        </div>
      ) : (
        <p class="muted">Pick a weapon to see the card it gives you. Two weapons with the same property give one card.</p>
      )}
    </>
  );
}

export function SpellsStep({ data, draft, update, show2014 }: { data: RulesData; draft: Draft; update: Update; show2014: boolean }) {
  const [search, setSearch] = useState('');
  const cls = findClass(data.rules, draft.classId!);
  const cast = casting(data.rules, cls.id, draft.level, draft.choices);
  const opts = cast && spellOptions(data.spells, cls.id, cast.maxSpellLevel, show2014);
  const setSpells = (key: 'cantrips' | 'prepared', ids: string[]) => update((d) => ({ ...d, spells: { ...d.spells, [key]: ids } }));
  const setExtra = (source: string, patch: Partial<{ list: ClassId; cantrips: string[]; spells: string[] }>, fixedList?: ClassId) =>
    update((d) => {
      const prev = extraFor(d, source) ?? { source, list: fixedList ?? ('' as ClassId), cantrips: [], spells: [] };
      const next = { ...prev, ...patch };
      if (patch.list && patch.list !== prev.list) Object.assign(next, { cantrips: [], spells: [] });
      return { ...d, spells: { ...d.spells, extra: [...d.spells.extra.filter((e) => e.source !== source), next] } };
    });
  return (
    <>
      {cast && opts && (
        <>
          <p class="muted">
            You can cast {cls.name} spells up to level {cast.maxSpellLevel}. {cast.cantrips > 0 && 'Cantrips can be cast any time; '}
            prepared spells use spell slots. You can change your prepared spells after a Long Rest.
          </p>
          <SpellSearch value={search} onInput={setSearch} />
          {cast.cantrips > 0 && (
            <SpellList legend={`${cls.name} cantrips`} noun="cantrips" options={opts.cantrips} values={draft.spells.cantrips} max={cast.cantrips} search={search} onChange={(ids) => setSpells('cantrips', ids)} />
          )}
          <SpellList
            legend={`Prepared spells (level 1–${cast.maxSpellLevel})`}
            noun="spells"
            options={opts.spells}
            values={draft.spells.prepared}
            max={cast.prepared}
            search={search}
            onChange={(ids) => setSpells('prepared', ids)}
          />
        </>
      )}
      {extraSpellSources(data, draft).map((src) => {
        const e = extraFor(draft, src.source);
        const list = src.list ?? (e?.list || undefined);
        const o = list && spellOptions(data.spells, list, src.spellLevel, show2014);
        return (
          <section key={src.source} class="extra-spells">
            <h3 class="step-sub">{src.label}</h3>
            <p class="muted">Two cantrips and one level 1 spell you can cast once per Long Rest for free.</p>
            {!src.list && (
              <RadioList
                legend="Spell list"
                value={e?.list || undefined}
                onChange={(v) => setExtra(src.source, { list: v as ClassId })}
                items={MAGIC_INITIATE_LISTS.map((l) => ({ value: l, label: CLASS_LABELS[l] }))}
              />
            )}
            {o && (
              <>
                <SpellList legend={`${CLASS_LABELS[list]} cantrips`} noun="cantrips" options={o.cantrips} values={e?.cantrips ?? []} max={src.cantrips} search={search} onChange={(ids) => setExtra(src.source, { cantrips: ids }, src.list)} />
                <SpellList legend={`${CLASS_LABELS[list]} level 1 spell`} noun="spells" options={o.spells} values={e?.spells ?? []} max={src.spells} search={search} onChange={(ids) => setExtra(src.source, { spells: ids }, src.list)} />
              </>
            )}
          </section>
        );
      })}
    </>
  );
}

function ReviewStep({ data, draft }: { data: RulesData; draft: Draft }) {
  const cls = findClass(data.rules, draft.classId!);
  const features = assembleFeatures(data, draft).map((id) => data.cards.get(id)!);
  const spells = [...new Set([...allSpellIds(draft), ...featSpells(data, draft).flatMap((e) => [...e.cantrips, ...e.spells])])]
    .map((id) => data.cards.get(id)!)
    .filter(Boolean)
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  const cast = casting(data.rules, cls.id, draft.level, draft.choices);
  const choices = featChoiceLabels(buildRecord(data, draft, { id: '', now: new Date(0) }).choices.featChoices, { cards: data.cards, weapons: data.rules.weapons });
  return (
    <>
      <CharacterSummary data={data} draft={draft} />
      <NumbersPanel data={data} classId={cls.id} level={draft.level} slots={cast?.slots} pact={cast?.kind === 'pact'} />
      <h3 class="step-sub">Your features ({features.length})</h3>
      <p class="muted">Tap a card to read the full rules.</p>
      <div class="card-list">
        {features.map((c) => (
          <Card key={c.id} card={c} headingLevel={4} choice={choices.get(c.id)} />
        ))}
      </div>
      {spells.length > 0 && (
        <>
          <h3 class="step-sub">Your spells ({spells.length})</h3>
          <div class="card-list">
            {spells.map((c) => (
              <Card key={c.id} card={c} headingLevel={4} />
            ))}
          </div>
        </>
      )}
    </>
  );
}

export function CharacterSummary({ data, draft }: { data: RulesData; draft: Pick<Draft, 'name' | 'classId' | 'level' | 'subclassId' | 'speciesId' | 'backgroundId' | 'choices'> }) {
  const cls = findClass(data.rules, draft.classId!);
  const species = findSpecies(data.rules, draft.speciesId);
  const speciesChoice = Object.values(draft.choices.species).join(', ');
  const sub = draft.subclassId ? data.rules.subclasses.find((s) => s.id === draft.subclassId) : undefined;
  const boosts = Object.entries(draft.choices.abilityBoosts?.bonuses ?? {})
    .filter(([, v]) => v)
    .map(([a, v]) => `${ABILITY_NAMES[a as Ability]} +${v}`)
    .join(', ');
  const orders = Object.values(draft.choices.classOrders).join(', ');
  return (
    <dl class="summary panel">
      <div>
        <dt>Name</dt>
        <dd>{cleanName(draft.name)}</dd>
      </div>
      <div>
        <dt>Class</dt>
        <dd>
          Level {draft.level} {cls.name}
          {sub && ` · ${sub.name}`}
          {orders && ` · ${orders}`}
        </dd>
      </div>
      <div>
        <dt>Species</dt>
        <dd>
          {species?.name}
          {speciesChoice && ` (${speciesChoice})`}
        </dd>
      </div>
      <div>
        <dt>Background</dt>
        <dd>
          {findBackground(data.rules, draft.backgroundId)?.name}
          {boosts && ` · ${boosts}`}
        </dd>
      </div>
    </dl>
  );
}

export function NumbersPanel(props: { data: RulesData; classId: ClassId; level: number; slots?: { level: number; count: number }[]; pact?: boolean }) {
  const nums = tableNumbers(props.data.rules, props.classId, props.level);
  const slots = props.slots ?? [];
  if (!nums.length && !slots.length) return null;
  return (
    <section class="panel numbers" aria-labelledby="numbers-heading">
      <h3 id="numbers-heading" class="step-sub">
        At level {props.level}
      </h3>
      <dl>
        {nums.map((n) => (
          <div key={n.label}>
            <dt>{n.label}</dt>
            <dd>{n.value}</dd>
          </div>
        ))}
        {slots.map((s) => (
          <div key={s.level}>
            <dt>{props.pact ? `Pact slots (level ${s.level})` : `Level ${s.level} slots`}</dt>
            <dd>{s.count}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function SavedScreen({ record, headingRef }: { record: CharacterRecord; headingRef: { current: HTMLHeadingElement | null } }) {
  return (
    <div class="saved">
      <h2 ref={headingRef} tabIndex={-1} class="wizard-title">
        {record.name} is saved
      </h2>
      <p>Your character is stored on this phone and works without internet.</p>
      <section class="panel backup" aria-labelledby="backup-heading">
        <h3 id="backup-heading" class="step-sub">
          💾 Keep a backup
        </h3>
        <p>
          Phones can clear a web app’s data, for example when storage runs low or the app isn’t opened for a long time. Export a
          backup file after creating a character and every few sessions.
        </p>
        <ExportButton record={record} />
      </section>
      <div class="wizard-nav">
        <a class="btn btn-secondary" href="#/">
          Home
        </a>
        <a class="btn btn-primary" href={characterHref(record.id)}>
          Open {record.name}
        </a>
      </div>
    </div>
  );
}
