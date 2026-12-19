// TEMPORARY developer preview for #4: one card of each type, front and back.
// Not linked from the menu; open #/cards-preview. Remove or replace once the Library (#5)
// shows real cards.
import { useEffect, useState } from 'preact/hooks';
import { Screen } from '../components/Screen';
import { Card } from '../components/Card';
import type { Card as CardData } from '../data/cardSchema';
import { loadCards } from '../data/loadCards';
import { SAMPLE_CARDS } from '../data/sampleCards';

/** Real spells that show the interesting cases: action, bonus action, reaction casting time,
 *  a table, the longest text (Wish) and a 2014 fallback card. */
export const PREVIEW_SPELLS = [
  'spell-fireball',
  'spell-healing-word',
  'spell-shield',
  'spell-branding-smite-2014',
  'spell-teleport',
  'spell-wish',
];

export function CardsPreview() {
  const [spells, setSpells] = useState<CardData[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [backs, setBacks] = useState(false);

  useEffect(() => {
    loadCards('spells')
      .then((all) => setSpells(PREVIEW_SPELLS.map((id) => all.find((c) => c.id === id)).filter((c) => !!c)))
      .catch((e: Error) => setError(e.message));
  }, []);

  return (
    <Screen title="Card preview" back>
      <p class="muted">
        Developer preview for the card design. Spells are real SRD data; the other cards are
        samples until class and species data arrive.
      </p>
      <div class="preview-switch" role="group" aria-label="Start cards on">
        <button type="button" aria-pressed={!backs} onClick={() => setBacks(false)}>
          Fronts
        </button>
        <button type="button" aria-pressed={backs} onClick={() => setBacks(true)}>
          Backs
        </button>
      </div>

      <h2>Sample feature cards</h2>
      {SAMPLE_CARDS.map((c) => (
        <Card key={`${c.id}-${backs}`} card={c} defaultFlipped={backs} />
      ))}

      <h2>Spells</h2>
      {error && <p role="alert">{error}</p>}
      {!spells && !error && <p class="muted">Loading spells…</p>}
      {spells?.map((c) => (
        <Card key={`${c.id}-${backs}`} card={c} defaultFlipped={backs} />
      ))}
    </Screen>
  );
}
