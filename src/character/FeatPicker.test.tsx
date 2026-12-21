import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import { data } from './testData.ts';
import { asiKey, emptyDraft, optionGroups, type Draft } from './rules.ts';
import { FeatPicker } from './FeatPicker.tsx';
import { Card } from '../components/Card.tsx';

afterEach(cleanup);

const SLOT = asiKey('feature-wizard-ability-score-improvement', 4);

function Harness({ onDraft }: { onDraft?: (d: Draft) => void }) {
  const [draft, setDraft] = useState<Draft>({ ...emptyDraft(), name: 'T', classId: 'wizard', level: 4, speciesId: 'dwarf', backgroundId: 'sage' });
  const group = optionGroups(data, draft, false).find((g) => g.feature === SLOT)!;
  const update = (fn: (d: Draft) => Draft) =>
    setDraft((d) => {
      const next = fn(d);
      onDraft?.(next);
      return next;
    });
  return (
    <FeatPicker
      data={data}
      draft={draft}
      update={update}
      show2014={false}
      legend={group.name}
      slot={SLOT}
      options={group.options}
      values={draft.choices.classOptions[SLOT] ?? []}
      max={1}
      onChange={(ids) => update((d) => ({ ...d, choices: { ...d.choices, classOptions: { ...d.choices.classOptions, [SLOT]: ids } } }))}
    />
  );
}

describe('FeatPicker (#61)', () => {
  it('hides feats the character can’t take, and shows them greyed on request', () => {
    render(<Harness />);
    expect(screen.queryByRole('checkbox', { name: /Heavily Armored/ })).toBeNull();
    expect(screen.getByRole('checkbox', { name: /War Caster/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /more feats you can’t take yet/ }));
    const heavy = screen.getByRole('checkbox', { name: /Heavily Armored/ }) as HTMLInputElement;
    expect(heavy.disabled).toBe(true);
    expect(screen.getAllByText('Needs Medium armor training').length).toBeGreaterThan(0);
  });

  it('asks a picked feat’s choices and stores them', () => {
    let last: Draft | undefined;
    render(<Harness onDraft={(d) => (last = d)} />);
    fireEvent.click(screen.getByRole('checkbox', { name: /^Fey-Touched/ }));
    expect(screen.getByRole('group', { name: /Level 1 Divination or Enchantment spell/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Wisdom' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Bless' }));
    expect(last?.choices.featChoices?.[`feat-fey-touched@${SLOT}`]).toEqual({ ability: ['wis'], spell: ['spell-bless'] });
  });
});

describe('Card choice line (#61)', () => {
  it('shows the player’s pick on the card', () => {
    render(<Card card={data.cards.get('feat-resilient')!} choice="Wisdom" />);
    expect(screen.getByText('Your choice:')).toBeTruthy();
    expect(screen.getByText('Wisdom', { exact: false })).toBeTruthy();
  });
});
