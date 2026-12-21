// Beast stat block as a card (#71), for the Library's Beasts section. Same parchment card,
// corners and tap-to-flip as the rules card (Card.tsx), in its own "beast" colour:
//   front: AC / HP / CR, speed, senses, ability scores and the Druid levels that can Wild Shape it;
//   back: traits, actions, bonus actions and reactions, then skills, resistances and source.
// Browse-only: no Transform button, nothing is tracked.
import { useId, useRef, useState } from 'preact/hooks';
import type { Beast, StatEntry } from '../data/beastSchema.ts';
import { SENSE_KINDS, SPEED_MODES, crLabel } from '../data/beastSchema.ts';
import { ABILITIES } from '../data/cardSchema.ts';
import { canWildShape, wildShapeTempHp } from '../library/filterBeasts.ts';
import { ArtMedallion } from './cardArt.tsx';
import { useFlipAnimation } from './Card.tsx';
import './Card.css';

export interface BeastCardProps {
  beast: Beast;
  defaultFlipped?: boolean;
  headingLevel?: 2 | 3 | 4;
  /** Druid level (and Circle of the Moon) to show the Wild Shape Temporary HP for. */
  wildShape?: { level: number; moon: boolean };
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** "40 ft., Climb 30 ft." */
export function speedText(b: Beast): string {
  return SPEED_MODES.filter((m) => b.speed[m] !== undefined && (m === 'walk' || b.speed[m]! > 0))
    .map((m) => (m === 'walk' ? `${b.speed.walk} ft.` : `${cap(m)} ${b.speed[m]} ft.`))
    .join(', ');
}

/** "Darkvision 60 ft., Passive Perception 13" */
export function sensesText(b: Beast): string {
  const special = SENSE_KINDS.filter((k) => b.senses[k]).map((k) => `${cap(k)} ${b.senses[k]} ft.`);
  return [...special, `Passive Perception ${b.senses.passivePerception}`].join(', ');
}

export const modifier = (score: number) => {
  const m = Math.floor((score - 10) / 2);
  return m >= 0 ? `+${m}` : `−${-m}`;
};

/** Lowest Druid level that can take this form, without and with Circle of the Moon. */
export function wildShapeLevels(b: Beast): { druid?: number; moon?: number } {
  const first = (moon: boolean) => {
    for (let lvl = 2; lvl <= 20; lvl++) if (canWildShape(b, lvl, moon)) return lvl;
    return undefined;
  };
  return { druid: first(false), moon: first(true) };
}

/** "Druid 8+ · Moon Druid 3+", or "Moon Druid 18+ only". */
export function wildShapeText(b: Beast): string {
  const { druid, moon } = wildShapeLevels(b);
  if (!druid && !moon) return 'Too strong for Wild Shape';
  if (!druid) return `Moon Druid ${moon}+ only`;
  return moon && moon < druid ? `Druid ${druid}+ · Moon Druid ${moon}+` : `Druid ${druid}+`;
}

function PawIcon() {
  return (
    <svg class="type-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <g fill="currentColor">
        <path d="M12 11.5c-3.2 0-6 3.4-6 6.3 0 2 1.5 2.9 3 2.6 1.2-.2 1.9-.8 3-.8s1.8.6 3 .8c1.5.3 3-.6 3-2.6 0-2.9-2.8-6.3-6-6.3z" />
        <ellipse cx="4.8" cy="10.6" rx="1.9" ry="2.5" transform="rotate(-25 4.8 10.6)" />
        <ellipse cx="9" cy="6" rx="2" ry="2.8" transform="rotate(-8 9 6)" />
        <ellipse cx="15" cy="6" rx="2" ry="2.8" transform="rotate(8 15 6)" />
        <ellipse cx="19.2" cy="10.6" rx="1.9" ry="2.5" transform="rotate(25 19.2 10.6)" />
      </g>
    </svg>
  );
}

function Entries({ title, list }: { title: string; list?: StatEntry[] }) {
  if (!list?.length) return null;
  return (
    <section class="beast-section" aria-label={title}>
      <p class="beast-section-title">{title}</p>
      {list.map((e) => (
        <p key={e.name} class="beast-entry">
          <strong>{e.name}.</strong> {e.text}
        </p>
      ))}
    </section>
  );
}

export function BeastCard({ beast, defaultFlipped = false, headingLevel = 3, wildShape }: BeastCardProps) {
  const [flipped, setFlipped] = useState(defaultFlipped);
  const ref = useRef<HTMLElement>(null);
  const id = useId();
  const bodyId = `${id}-body`;
  const hintId = `${id}-hint`;
  useFlipAnimation(ref, flipped);

  const Heading = `h${headingLevel}` as 'h3';
  const extra = beast.source !== 'SRD 5.2';

  return (
    <article
      ref={ref}
      class={`card card--beast${flipped ? ' is-flipped' : ''}`}
      data-type="beast"
      data-face={flipped ? 'back' : 'front'}
    >
      <div class="card-top">
        <span class="card-type">
          <PawIcon />
          Beast
        </span>
        {extra && <span class="card-tag card-tag--custom">{beast.source}</span>}
      </div>

      <Heading class="card-name">
        <button
          type="button"
          class="card-flip"
          aria-expanded={flipped}
          aria-controls={bodyId}
          aria-describedby={hintId}
          onClick={() => setFlipped((f) => !f)}
        >
          {beast.name}
        </button>
      </Heading>
      <p class="card-sub">
        {beast.size} {beast.creatureType}
      </p>

      {!flipped && (
        <div class="card-crest">
          <ArtMedallion art="wild-shape" />
        </div>
      )}

      <div class="card-body" id={bodyId}>
        {flipped ? <Back beast={beast} /> : <Front beast={beast} wildShape={wildShape} />}
      </div>

      <p class="card-hint" id={hintId}>
        <span aria-hidden="true">↻ </span>
        {flipped ? 'Tap for stats' : 'Tap for attacks and traits'}
      </p>
    </article>
  );
}

/** "+15 temp HP (Moon Druid 5)", or the rule when no Druid level is picked. */
export function tempHpText(b: Beast, ws?: { level: number; moon: boolean }): string {
  if (!ws) return 'Druid level (Moon: 3 × Druid level)';
  const moon = ws.moon && ws.level >= 3;
  const who = `${moon ? 'Moon Druid' : 'Druid'} ${ws.level}`;
  if (!canWildShape(b, ws.level, moon)) return `Not a form for ${who}`;
  return `+${wildShapeTempHp(ws.level, moon)} (${who})`;
}

/** Temp HP for the picked Druid, when this beast is one of their forms; else undefined. */
export function beastTempHp(b: Beast, ws?: { level: number; moon: boolean }): number | undefined {
  if (!ws) return undefined;
  const moon = ws.moon && ws.level >= 3;
  return canWildShape(b, ws.level, moon) ? wildShapeTempHp(ws.level, moon) : undefined;
}

function Front({ beast, wildShape }: { beast: Beast; wildShape?: BeastCardProps['wildShape'] }) {
  const temp = beastTempHp(beast, wildShape);
  const tempWho = wildShape && `${wildShape.moon && wildShape.level >= 3 ? 'Moon ' : ''}Lv ${wildShape.level}`;
  return (
    <>
      <dl class="beast-vitals">
        <div>
          <dt>AC</dt>
          <dd>{beast.ac}</dd>
        </div>
        {temp !== undefined ? (
          <div class="beast-vitals-temp" title={`Wild Shape gives ${temp} Temporary Hit Points`}>
            <dt>Temp HP</dt>
            <dd>
              +{temp}
              <small>{tempWho}</small>
            </dd>
          </div>
        ) : (
          <div>
            <dt>HP</dt>
            <dd>
              {beast.hp}
              <small>{beast.hitDice}</small>
            </dd>
          </div>
        )}
        <div>
          <dt>CR</dt>
          <dd>{crLabel(beast.cr)}</dd>
        </div>
      </dl>
      <dl class="card-stats">
        <div>
          <dt>Speed</dt>
          <dd>{speedText(beast)}</dd>
        </div>
        <div>
          <dt>Senses</dt>
          <dd>{sensesText(beast)}</dd>
        </div>
        <div>
          <dt>Wild Shape</dt>
          <dd>{wildShapeText(beast)}</dd>
        </div>
        {temp === undefined && (
          <div class="beast-temp-hp">
            <dt>Wild Shape temp HP</dt>
            <dd>{tempHpText(beast, wildShape)}</dd>
          </div>
        )}
        {temp !== undefined && (
          <div>
            <dt>Beast HP</dt>
            <dd>
              {beast.hp} ({beast.hitDice}) · you keep your own HP
            </dd>
          </div>
        )}
      </dl>
      <dl class="beast-abilities" aria-label="Ability scores">
        {ABILITIES.map((a) => (
          <div key={a}>
            <dt>{a.toUpperCase()}</dt>
            <dd>
              {beast.abilities[a]}
              <small>{modifier(beast.abilities[a])}</small>
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function Back({ beast }: { beast: Beast }) {
  const facts: [string, string[] | undefined][] = [
    ['Skills', beast.skills],
    ['Saves', beast.savingThrows],
    ['Resistances', beast.resistances],
    ['Immunities', beast.immunities],
    ['Condition immunities', beast.conditionImmunities],
  ];
  return (
    <>
      <Entries title="Traits" list={beast.traits} />
      <Entries title="Actions" list={beast.actions} />
      <Entries title="Bonus Actions" list={beast.bonusActions} />
      <Entries title="Reactions" list={beast.reactions} />
      <dl class="card-facts">
        {facts
          .filter(([, v]) => v?.length)
          .map(([label, v]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{v!.join(', ')}</dd>
            </div>
          ))}
        <div>
          <dt>Source</dt>
          <dd>
            {beast.source}
            {beast.tags.includes('extra') && ' (our own summary)'}
          </dd>
        </div>
      </dl>
    </>
  );
}
