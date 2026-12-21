// The feat picker (#61), shared by creation (Versatile, class choice groups) and Level Up, and
// meant for backgrounds (#62) and editing a character (#76): feats whose prerequisite the
// character doesn't meet are hidden behind a "Show …" button (then shown greyed with the
// reason), and a picked feat that asks for something (an ability, skill, damage type, weapon
// or spell) shows those questions right under the list.
import { useState } from 'preact/hooks';
import type { Card } from '../data/cardSchema.ts';
import { sourceTag } from '../components/cardFormat.ts';
import { CheckList, RadioList, type ChoiceItem } from './ChoiceList.tsx';
import { abilityPrerequisite, choiceCount, featChoiceOptions, featKey } from './feats.ts';
import { choiceEnv, featUnmet, type Draft, type RulesData } from './rules.ts';

type Update = (fn: (d: Draft) => Draft) => void;

interface Common {
  data: RulesData;
  draft: Draft;
  update: Update;
  show2014: boolean;
}

export interface FeatPickerProps extends Common {
  legend: string;
  /** Where the picks go: a choice group key (e.g. an ASI key), a species trait id, or "background". */
  slot: string;
  options: Card[];
  values: string[];
  /** How many feats to pick (1 for every feat slot today). */
  max: number;
  onChange: (ids: string[]) => void;
  /** Radio buttons instead of check boxes (a slot that always holds exactly one feat). */
  single?: boolean;
}

const optionHint = (c: Card) => (
  <>
    {c.prerequisite && (
      <span class="spell-line">
        Needs: {c.prerequisite}
        {abilityPrerequisite(c) && ' (check your ability scores)'}
      </span>
    )}
    {c.summary}
  </>
);

export function FeatPicker(props: FeatPickerProps) {
  const { data, draft, slot, options, values } = props;
  const [showAll, setShowAll] = useState(false);
  const picked = values.map((id) => data.cards.get(id)).filter((c) => !!c);
  const why = new Map(options.map((c) => [c.id, values.includes(c.id) ? undefined : featUnmet(data, draft, c, slot, picked)]));
  const hidden = options.filter((c) => why.get(c.id)).length;
  const items: ChoiceItem[] = options
    .filter((c) => showAll || !why.get(c.id))
    .map((c) => ({ value: c.id, label: c.name, tag: sourceTag(c), hint: optionHint(c), disabledReason: why.get(c.id) }));
  return (
    <div class="feat-picker">
      {props.single ? (
        <RadioList legend={props.legend} items={items} value={values[0]} onChange={(v) => props.onChange([v])} />
      ) : (
        <CheckList legend={props.legend} noun={props.max === 1 ? 'choice' : 'choices'} max={props.max} values={values} items={items} onChange={props.onChange} />
      )}
      {hidden > 0 && (
        <button type="button" class="link-button feat-more" aria-expanded={showAll} onClick={() => setShowAll((s) => !s)}>
          {showAll ? 'Hide the feats you can’t take' : `Show ${hidden} more ${hidden === 1 ? 'feat' : 'feats'} you can’t take yet`}
        </button>
      )}
      {picked.map((feat) => (
        <FeatChoices key={feat.id} {...props} feat={feat} slot={slot} />
      ))}
    </div>
  );
}

/** The questions a feat asks (nothing when it asks none), stored in draft.choices.featChoices. */
export function FeatChoices(props: Common & { feat: Card; slot: string }) {
  const { data, draft, update, feat } = props;
  if (!feat.choices?.length) return null;
  const key = featKey(feat.id, props.slot);
  const env = choiceEnv(data, draft, props.show2014);
  const picks = draft.choices.featChoices?.[key] ?? {};
  const set = (choiceId: string, v: string[]) =>
    update((d) => {
      const all = d.choices.featChoices ?? {};
      return { ...d, choices: { ...d.choices, featChoices: { ...all, [key]: { ...all[key], [choiceId]: v } } } };
    });
  return (
    <section class="feat-choices" aria-label={`${feat.name} choices`}>
      <h4 class="step-sub">{feat.name}: your choices</h4>
      {feat.choices.map((c) => {
        const items = featChoiceOptions(c, env).map((o) => ({ value: o.value, label: o.label, hint: o.hint }));
        const n = choiceCount(c);
        return n === 1 ? (
          <RadioList key={c.id} legend={c.label} items={items} value={picks[c.id]?.[0]} onChange={(v) => set(c.id, [v])} />
        ) : (
          <CheckList key={c.id} legend={c.label} noun="picks" max={n} items={items} values={picks[c.id] ?? []} onChange={(v) => set(c.id, v)} />
        );
      })}
    </section>
  );
}
