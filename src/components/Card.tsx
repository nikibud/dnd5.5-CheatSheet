// The rules card (#4): parchment, ornate corners, colour + icon + label by type, and a tap to
// flip between the plain-English summary (front) and the full rules text (back).
//
// Accessibility: the card name is a real <button> inside a heading (the APG accordion /
// disclosure pattern). A pseudo-element stretches the button over the whole card, so a tap
// anywhere flips it, while screen readers hear "Fireball, button, collapsed" instead of the
// whole card text (a button's content is flattened into its name, which would be unusable for
// a 3,500-character spell). Only the visible face is rendered, so the hidden side is never read
// out or focusable.
import type { ComponentChildren, RefObject } from 'preact';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import type { Card as CardData } from '../data/cardSchema.ts';
import type { CharacterStats } from '../data/rules.ts';
import { CLASS_LABELS } from './classLabels.ts';
import { TypeIcon } from './cardIcons.tsx';
import { CardArt } from './cardArt.tsx';
import { RulesText } from './RulesText.tsx';
import { BADGE_LABELS, BADGE_TITLES, TYPE_LABELS, costText, sourceBadge, spellLine, usesText, usesTextFor } from './cardFormat.ts';
import './Card.css';

export interface CardProps {
  card: CardData;
  /** Start on the back (full rules). */
  defaultFlipped?: boolean;
  /** Heading level of the card name inside the page outline. */
  headingLevel?: 2 | 3 | 4;
  /** On a character page: show this character's number of uses, not the whole level table. */
  stats?: CharacterStats;
  /** #9: Use / Cast buttons shown under the front face (character page only). */
  action?: ComponentChildren;
  /** #61: what the player picked for this feat, e.g. "Wisdom" or "Fire" (shown on both faces). */
  choice?: string;
}

const reducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The flip turn and "keep the card top on screen" scroll, shared with the beast card (#71).
 * Skips the first render, so cards don't animate when a list appears.
 */
export function useFlipAnimation(ref: RefObject<HTMLElement | null>, flipped: boolean) {
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const el = ref.current;
    if (!el) return;
    const reduce = reducedMotion();
    // Turning back from a long rules text shrinks the card: keep its top on screen.
    if (el.getBoundingClientRect().top < 0 && typeof el.scrollIntoView === 'function')
      el.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
    if (typeof el.animate !== 'function') return;
    // Transform/opacity only: runs on the compositor, cheap on phones.
    el.animate(
      reduce
        ? [{ opacity: 0.35 }, { opacity: 1 }]
        : [
            { transform: 'perspective(1400px) rotateY(-90deg)', opacity: 0.6 },
            { transform: 'perspective(1400px) rotateY(0deg)', opacity: 1 },
          ],
      { duration: reduce ? 150 : 320, easing: 'cubic-bezier(.2,.7,.3,1)' },
    );
  }, [flipped]);
}

export function Card({ card, defaultFlipped = false, headingLevel = 3, stats, action, choice }: CardProps) {
  const [flipped, setFlipped] = useState(defaultFlipped);
  const ref = useRef<HTMLElement>(null);
  const id = useId();
  const bodyId = `${id}-body`;
  const hintId = `${id}-hint`;

  useFlipAnimation(ref, flipped);

  // A plain string tag: typing it as keyof IntrinsicElements makes tsc explode on the union.
  const Heading = `h${headingLevel}` as 'h3';
  const badge = sourceBadge(card);
  const sub = spellLine(card);

  return (
    <article
      ref={ref}
      class={`card card--${card.type}${flipped ? ' is-flipped' : ''}`}
      data-type={card.type}
      data-face={flipped ? 'back' : 'front'}
    >
      <div class="card-top">
        <span class="card-type">
          <TypeIcon type={card.type} />
          {TYPE_LABELS[card.type]}
        </span>
        {badge && (
          <span class={`card-tag card-tag--${badge.toLowerCase()}`} title={BADGE_TITLES[badge]}>
            {BADGE_LABELS[badge]}
          </span>
        )}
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
          {card.name}
        </button>
      </Heading>
      {sub && <p class="card-sub">{sub}</p>}

      {/* Front only: a small medallion with art for the school or type, set into the divider
          line. The back keeps the plain line so the rules text starts higher. */}
      {!flipped && (
        <div class="card-crest">
          <CardArt card={card} />
        </div>
      )}

      <div class="card-body" id={bodyId}>
        {flipped ? <Back card={card} /> : <Front card={card} stats={stats} />}
        {choice && (
          <p class="card-choice">
            <span class="card-choice-label">Your choice:</span> {choice}
          </p>
        )}
      </div>

      {!flipped && action}

      <p class="card-hint" id={hintId}>
        <span aria-hidden="true">↻ </span>
        {flipped ? 'Tap for summary' : 'Tap for full rules'}
      </p>
    </article>
  );
}

function Front({ card, stats }: { card: CardData; stats?: CharacterStats }) {
  return (
    <>
      <dl class="card-stats">
        <div>
          <dt>{card.category === 'spell' ? 'Cast' : 'Use'}</dt>
          <dd>{costText(card)}</dd>
        </div>
        {card.range && (
          <div>
            <dt>Range</dt>
            <dd>{card.range}</dd>
          </div>
        )}
        {card.duration && (
          <div>
            <dt>Duration</dt>
            <dd>{card.duration}</dd>
          </div>
        )}
        {card.uses && (
          <div>
            <dt>Uses</dt>
            <dd>{stats ? usesTextFor(card.uses, stats) : usesText(card.uses)}</dd>
          </div>
        )}
      </dl>
      <p class="card-summary">{card.summary}</p>
    </>
  );
}

function Back({ card }: { card: CardData }) {
  const s = card.spell;
  return (
    <>
      <RulesText text={card.fullText} label={card.name} />
      <dl class="card-facts">
        {s && (
          <div>
            <dt>Components</dt>
            <dd>
              {s.components.join(', ')}
              {s.material && ` (${s.material})`}
            </dd>
          </div>
        )}
        {card.aliases && (
          <div>
            <dt>Also called</dt>
            <dd>{card.aliases.join(', ')}</dd>
          </div>
        )}
        {card.classes.length > 0 && (
          <div>
            <dt>{card.category === 'spell' ? 'Spell lists' : 'Classes'}</dt>
            <dd>{card.classes.map((c) => CLASS_LABELS[c]).join(', ')}</dd>
          </div>
        )}
        <div>
          <dt>Source</dt>
          <dd>{card.source}</dd>
        </div>
      </dl>
    </>
  );
}
