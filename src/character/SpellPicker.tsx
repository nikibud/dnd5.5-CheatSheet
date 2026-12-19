// Pick spells from one class list. Only spells of that list and of a level the character can
// cast are offered (see spellOptions); once a count is reached the other boxes are disabled.
import { useState } from 'preact/hooks';
import type { Card } from '../data/cardSchema.ts';
import { spellLine } from '../components/cardFormat.ts';
import { CheckList, type ChoiceItem } from './ChoiceList.tsx';

function spellItem(s: Card, withGroup: boolean): ChoiceItem {
  const bits = [spellLine(s), s.concentration ? 'Concentration' : undefined].filter(Boolean).join(' · ');
  return {
    value: s.id,
    label: s.name,
    tag: s.tags.includes('2014') ? '2014 rules' : undefined,
    group: withGroup ? (s.level === 0 ? 'Cantrips' : `Level ${s.level}`) : undefined,
    hint: (
      <>
        <span class="spell-line">{bits}</span>
        {s.summary}
      </>
    ),
  };
}

export function SpellList(props: {
  legend: string;
  noun: string;
  options: Card[];
  values: string[];
  max: number;
  onChange: (ids: string[]) => void;
  search: string;
}) {
  const q = props.search.trim().toLowerCase();
  // Picked spells always stay visible, so a search never hides what you chose.
  const shown = props.options.filter((s) => !q || s.name.toLowerCase().includes(q) || props.values.includes(s.id));
  const grouped = new Set(props.options.map((s) => s.level)).size > 1;
  return (
    <CheckList
      legend={props.legend}
      noun={props.noun}
      items={shown.map((s) => spellItem(s, grouped))}
      values={props.values}
      max={props.max}
      onChange={props.onChange}
    />
  );
}

export function SpellSearch(props: { value: string; onInput: (v: string) => void }) {
  return (
    <label class="field search-field">
      <span>Find a spell</span>
      <input type="search" value={props.value} placeholder="Type a spell name" onInput={(e) => props.onInput(e.currentTarget.value)} />
    </label>
  );
}

export function useSearch() {
  return useState('');
}
