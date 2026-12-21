// Developer-only preview for #4: one card of each type, front and back, including the sample
// (non-SRD) cards the real data lacks. Not linked from anywhere in the app; players use the
// Library (#5). Kept because scripts/screenshots-cards.mjs checks the card design here.
import { useEffect, useState } from 'preact/hooks';
import { Screen } from '../components/Screen';
import { Card } from '../components/Card';
import type { Card as CardData } from '../data/cardSchema';
import { loadCards } from '../data/loadCards';
import { SAMPLE_CARDS, SOURCE_SAMPLE_CARDS } from '../data/sampleCards';
import { CardArt, type ArtKey } from '../components/cardArt';

/** Real spells that show the interesting cases: action, bonus action, reaction casting time,
 *  a table, the longest text (Wish) and a PHB 2024 card we summarised (no tag). */
export const PREVIEW_SPELLS = [
  'spell-fireball',
  'spell-healing-word',
  'spell-shield',
  'spell-branding-smite',
  'spell-teleport',
  'spell-wish',
];

/** #60: a real 2014 fallback card, shown next to the "2022" and "Playtest" samples. */
export const PREVIEW_2014 = 'feature-warlock-invocation-beast-speech-2014';

/** One spell per school of magic, to show the eight school medallions. */
export const SCHOOL_SPELLS = [
  'spell-mage-armor',
  'spell-misty-step',
  'spell-detect-magic',
  'spell-charm-person',
  'spell-magic-missile',
  'spell-minor-illusion',
  'spell-chill-touch',
  'spell-enlarge-reduce',
];

/** Every non-spell medallion, with a stand-in card to pick it (type art + feature overrides). */
const FEATURE_ART: [string, CardData['type'], ArtKey][] = [
  ['Action', 'action', 'action'],
  ['Bonus Action', 'bonus-action', 'bonus-action'],
  ['Reaction', 'reaction', 'reaction'],
  ['Passive', 'passive', 'passive'],
  ['Wild Shape', 'bonus-action', 'wild-shape'],
  ['Rage', 'bonus-action', 'rage'],
  ['Channel Divinity', 'action', 'channel-divinity'],
  ['Flurry of Blows', 'bonus-action', 'focus'],
  ['Darkvision', 'passive', 'darkvision'],
];

export function CardsPreview() {
  const [spells, setSpells] = useState<CardData[] | null>(null);
  const [schools, setSchools] = useState<CardData[]>([]);
  const [old, setOld] = useState<CardData | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [backs, setBacks] = useState(false);

  useEffect(() => {
    loadCards('spells')
      .then((all) => {
        const pick = (ids: string[]) => ids.map((id) => all.find((c) => c.id === id)).filter((c) => !!c);
        setSpells(pick(PREVIEW_SPELLS));
        setSchools(pick(SCHOOL_SPELLS));
      })
      .catch((e: Error) => setError(e.message));
    loadCards('classFeatures')
      .then((all) => setOld(all.find((c) => c.id === PREVIEW_2014)))
      .catch(() => setOld(undefined));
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

      <h2>Source tags</h2>
      <div data-preview="source-tags">
        {old && <Card key={`${old.id}-${backs}`} card={old} defaultFlipped={backs} />}
        {SOURCE_SAMPLE_CARDS.map((c) => (
          <Card key={`${c.id}-${backs}`} card={c} defaultFlipped={backs} />
        ))}
      </div>

      <h2>Spells</h2>
      {error && <p role="alert">{error}</p>}
      {!spells && !error && <p class="muted">Loading spells…</p>}
      {spells?.map((c) => (
        <Card key={`${c.id}-${backs}`} card={c} defaultFlipped={backs} />
      ))}

      <h2>Art by spell school</h2>
      <div class="preview-grid" data-preview="schools">
        {schools.map((c) => (
          <Card key={`${c.id}-${backs}`} card={c} defaultFlipped={backs} />
        ))}
      </div>

      <h2>Art by card type and feature</h2>
      <ul class="preview-art" data-preview="feature-art">
        {FEATURE_ART.map(([name, type, key]) => (
          <li key={key} class={`card--${type}`}>
            <CardArt card={{ name, type }} />
            <span>{name}</span>
          </li>
        ))}
      </ul>
    </Screen>
  );
}
