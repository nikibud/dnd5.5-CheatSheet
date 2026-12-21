// HP, death saves and conditions on the character page (#30).
//
// Entering damage / healing on a phone: two common designs were compared.
//  A) −1 / +1 (and −5 / +5) steppers on the HP number. Good for 1–2 points, but a 23-point
//     Fireball needs many taps, and "−" can't tell damage (temporary HP first) from a correction.
//  B) One number box + "Damage", "Heal" and "Temp HP" buttons (the pattern of most digital
//     character sheets). One tap opens the phone's number pad, any amount is one action, and each
//     button applies its own 2024 rule (temporary HP first, cap at max, temp HP don't stack).
// We use B. The box is `type="text" inputmode="numeric"` (not type="number": no scroll-wheel or
// spinner surprises, and screen readers announce it plainly), the GOV.UK Design System advice.
// Every change goes to the page toast with Undo, so a wrong tap is one tap away from fixed.
import { useRef, useState } from 'preact/hooks';
import {
  CONDITIONS,
  EXHAUSTION_INFO,
  MAX_EXHAUSTION,
  MAX_HP_LIMIT,
  baseMaxHp,
  conditionInfo,
  exhaustionEffects,
  healthState,
  isLowHp,
  showsDeathSaves,
  type DeathSaves,
  type Health,
} from './hp.ts';
import type { HealthControls } from './useHealth.ts';
import { useHpFeedback } from '../feedback/useHpFeedback.ts';
import './health.css';

/** "12" → 12; anything else (empty, "abc", "-3") → undefined. */
export function parseAmount(text: string, max = 9999): number | undefined {
  const t = text.trim();
  if (!/^\d{1,4}$/.test(t)) return undefined;
  const n = Number(t);
  return n >= 1 && n <= max ? n : undefined;
}

function NumberBox(props: { id: string; label?: string; value: string; onInput: (v: string) => void; onEnter?: () => void; describedBy?: string }) {
  return (
    <input
      id={props.id}
      class="hp-input"
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      enterKeyHint="done"
      maxLength={4}
      aria-label={props.label}
      aria-describedby={props.describedBy}
      value={props.value}
      onInput={(e) => props.onInput((e.currentTarget as HTMLInputElement).value)}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.key === 'Enter' && props.onEnter) {
          e.preventDefault();
          props.onEnter();
        }
      }}
    />
  );
}

/** "Set max HP" form: shown until the player types it, and from "Change max HP". */
function MaxHpForm({ health, controls, onDone }: { health: Health; controls: HealthControls; onDone?: () => void }) {
  const base = baseMaxHp(health);
  const [text, setText] = useState(base ? String(base) : '');
  const bonus = controls.featHp.reduce((n, p) => n + p.hp, 0);
  const typed = parseAmount(text, MAX_HP_LIMIT);
  const [error, setError] = useState<string | null>(null);
  const save = () => {
    const n = parseAmount(text, MAX_HP_LIMIT);
    if (n === undefined) {
      setError(`Type a whole number from 1 to ${MAX_HP_LIMIT}.`);
      return;
    }
    setError(null);
    controls.setMaxHp(n);
    onDone?.();
  };
  return (
    <div class="hp-maxform">
      <label for="hp-max-input" class="hp-maxlabel">
        Max HP{health.maxHp === null && <span class="hp-unset"> · not set yet</span>}
      </label>
      <p id="hp-max-help" class="muted hp-help">
        Your Hit Point maximum, from your paper sheet. The app doesn’t know your Constitution score, so type it here and change it after a Level Up.
        {bonus > 0 && (
          <>
            {' '}Type it without {controls.featHp.map((p) => p.name).join(' and ')}: the app adds {controls.featHp.map((p) => `+${p.hp} from ${p.name}`).join(' and ')}
            {controls.featHp.some((p) => p.name === 'Tough') && ' (+2 per level, also after each Level Up)'}.
          </>
        )}
      </p>
      <div class="hp-row">
        <NumberBox id="hp-max-input" value={text} onInput={setText} onEnter={save} describedBy={error ? 'hp-max-help hp-max-error' : 'hp-max-help'} />
        <button type="button" class="res-btn res-use hp-save" onClick={save}>
          {health.maxHp === null ? 'Set max HP' : 'Save'}
        </button>
        {onDone && (
          <button type="button" class="res-btn" onClick={onDone}>
            Cancel
          </button>
        )}
      </div>
      {bonus > 0 && typed !== undefined && (
        <p class="hp-feat-total" aria-live="polite">
          {typed} + {bonus} = <strong>{Math.min(MAX_HP_LIMIT, typed + bonus)} max HP</strong>
        </p>
      )}
      {error && (
        <p id="hp-max-error" class="res-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

const STATE_TEXT: Record<string, string> = {
  bloodied: 'Bloodied (half HP or less)',
  dying: 'At 0 HP: Unconscious, make Death Saving Throws',
  stable: 'Stable at 0 HP: no more Death Saving Throws. You regain 1 HP after 1d4 hours.',
  dead: 'Dead',
};

const RING_R = 52;
const RING_C = 2 * Math.PI * RING_R;

/**
 * HP as a ring (user request on PR 39): the arc shows HP / max, the numbers sit in the middle.
 * At LOW_HP or less the ring flickers red (steady red with reduced motion).
 */
function HpRing({ health }: { health: Health }) {
  const max = health.maxHp ?? 1;
  const frac = Math.max(0, Math.min(1, health.hp / max));
  const state = healthState(health);
  const low = isLowHp(health);
  // #50: shake + red flash + vibration on damage, green glow on healing, wherever it came from.
  const ref = useRef<HTMLDivElement>(null);
  useHpFeedback(ref, health);
  return (
    <div ref={ref} class={`hp-ring hp-ring--${state}${low ? ' hp-ring--low' : ''}`}>
      <svg class="hp-ring-svg" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
        <circle class="hp-ring-track" cx="60" cy="60" r={RING_R} />
        <circle
          class="hp-ring-fill"
          cx="60"
          cy="60"
          r={RING_R}
          stroke-dasharray={RING_C}
          stroke-dashoffset={RING_C * (1 - frac)}
          transform="rotate(-90 60 60)"
        />
      </svg>
      <p class="hp-numbers">
        <span class="visually-hidden">{`${health.hp} of ${health.maxHp} HP${low ? ', low' : ''}`}</span>
        <span class="hp-current" aria-hidden="true">
          {health.hp}
        </span>
        <span class="hp-max" aria-hidden="true">
          / {health.maxHp}
        </span>
      </p>
    </div>
  );
}

/** Three pips per row; tapping pip n sets the count to n (or n−1 when it is the last filled one). */
function SaveRow({ kind, count, onSet }: { kind: keyof DeathSaves; count: number; onSet: (n: number) => void }) {
  const label = kind === 'successes' ? 'Successes' : 'Failures';
  const one = kind === 'successes' ? 'Success' : 'Failure';
  return (
    <div class={`ds-row ds-row--${kind}`} role="group" aria-label={`Death save ${label.toLowerCase()}: ${count} of 3`}>
      <span class="ds-label" aria-hidden="true">
        {label}
      </span>
      <span class="ds-pips">
        {[0, 1, 2].map((i) => (
          <button
            key={i}
            type="button"
            class={`ds-pip${i < count ? ' is-on' : ''}`}
            aria-pressed={i < count}
            aria-label={`${one} ${i + 1}`}
            onClick={() => onSet(i < count ? i : i + 1)}
          >
            <span aria-hidden="true">{i < count ? (kind === 'successes' ? '✓' : '✕') : ''}</span>
          </button>
        ))}
      </span>
    </div>
  );
}

function DeathSavesBlock({ health, controls }: { health: Health; controls: HealthControls }) {
  return (
    <div class="ds" role="group" aria-labelledby="ds-heading">
      <h3 id="ds-heading" class="ds-heading">
        Death Saving Throws
      </h3>
      <SaveRow kind="successes" count={health.deathSaves.successes} onSet={(n) => controls.setDeathSaves('successes', n)} />
      <SaveRow kind="failures" count={health.deathSaves.failures} onSet={(n) => controls.setDeathSaves('failures', n)} />
      <p class="muted hp-help">
        Roll a d20 at the start of each turn: 10 or more is a success. A 1 counts as two failures; a 20 gives you 1 HP (use Heal 1). Damage at 0 HP is a failure (a
        Critical Hit, two).
      </p>
    </div>
  );
}

export function HealthPanel({ controls }: { controls: HealthControls }) {
  const { health } = controls;
  const [amount, setAmount] = useState('');
  const [editMax, setEditMax] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const state = healthState(health);

  const run = (fn: (n: number) => void, what: string) => {
    const n = parseAmount(amount);
    if (n === undefined) {
      setError(`Type ${what} as a whole number first.`);
      return;
    }
    setError(null);
    fn(n);
    setAmount('');
  };

  return (
    <section class={`panel hp-panel hp-panel--${state}`} aria-labelledby="hp-heading">
      <h2 id="hp-heading" class="res-heading">
        Hit Points
      </h2>
      {health.maxHp === null ? (
        <MaxHpForm health={health} controls={controls} />
      ) : (
        <>
          <div class="hp-top">
            <HpRing health={health} />
            {health.tempHp > 0 && (
              <span class="hp-temp">
                <span aria-hidden="true">🛡️ </span>+{health.tempHp} temp
                <button type="button" class="hp-temp-clear" aria-label={`Remove ${health.tempHp} temporary HP`} onClick={() => controls.clearTempHp()}>
                  ×
                </button>
              </span>
            )}
          </div>
          {STATE_TEXT[state] && <p class={`hp-state hp-state--${state}`}>{STATE_TEXT[state]}</p>}

          <label for="hp-amount" class="hp-entry-label">
            Amount of HP
          </label>
          <div class="hp-entry" role="group" aria-label="Change HP">
            <NumberBox id="hp-amount" value={amount} onInput={setAmount} describedBy={error ? 'hp-amount-error' : undefined} />
            <button type="button" class="res-btn hp-act hp-damage" onClick={() => run(controls.damage, 'the damage')}>
              Damage
            </button>
            <button type="button" class="res-btn hp-act hp-heal" onClick={() => run(controls.heal, 'the healing')}>
              Heal
            </button>
            <button type="button" class="res-btn hp-act hp-tempbtn" onClick={() => run(controls.addTempHp, 'the temporary HP')}>
              Temp HP
            </button>
          </div>
          {error && (
            <p id="hp-amount-error" class="res-error" role="alert">
              {error}
            </p>
          )}

          {showsDeathSaves(health) && <DeathSavesBlock health={health} controls={controls} />}

          {editMax ? (
            <MaxHpForm health={health} controls={controls} onDone={() => setEditMax(false)} />
          ) : (
            <button type="button" class="link-button hp-editmax" onClick={() => setEditMax(true)}>
              Change max HP
            </button>
          )}
        </>
      )}
      {controls.saveError && (
        <p class="res-error" role="alert">
          {controls.saveError}
        </p>
      )}
      <Conditions controls={controls} />
    </section>
  );
}

/** Active conditions with their effect, and a picker to add / remove them (and set Exhaustion). */
function Conditions({ controls }: { controls: HealthControls }) {
  const { health } = controls;
  const [open, setOpen] = useState(false);
  const ex = exhaustionEffects(health.exhaustion);
  const active = health.conditions.map(conditionInfo);
  return (
    <div class="cond" role="group" aria-labelledby="cond-heading">
      <div class="cond-head">
        <h3 id="cond-heading" class="ds-heading">
          Conditions
        </h3>
        <button type="button" class="res-btn cond-toggle" aria-expanded={open} aria-controls="cond-picker" onClick={() => setOpen(!open)}>
          {open ? 'Done' : active.length || health.exhaustion ? 'Change' : 'Add'}
        </button>
      </div>
      {active.length === 0 && health.exhaustion === 0 ? (
        <p class="muted cond-none">None.</p>
      ) : (
        <ul class="cond-list">
          {active.map((c) => (
            <li key={c.id} class="cond-item">
              <span class="cond-icon" aria-hidden="true">
                {c.icon}
              </span>
              <span>
                <strong>{c.name}</strong> <span class="cond-summary">{c.summary}</span>
              </span>
            </li>
          ))}
          {health.exhaustion > 0 && (
            <li class="cond-item">
              <span class="cond-icon" aria-hidden="true">
                {EXHAUSTION_INFO.icon}
              </span>
              <span>
                <strong>Exhaustion {health.exhaustion}</strong>{' '}
                <span class="cond-summary">
                  {ex.dead ? 'Level 6: your character dies.' : `−${-ex.d20} to D20 Tests, −${-ex.speedFt} ft Speed. A Long Rest removes 1 level.`}
                </span>
              </span>
            </li>
          )}
        </ul>
      )}
      {open && (
        <div id="cond-picker" class="cond-picker">
          <div class="cond-grid">
            {CONDITIONS.map((c) => {
              const on = health.conditions.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  class={`cond-chip${on ? ' is-on' : ''}`}
                  aria-pressed={on}
                  onClick={() => controls.toggleCondition(c.id)}
                >
                  <span class="cond-icon" aria-hidden="true">
                    {c.icon}
                  </span>
                  {c.name}
                </button>
              );
            })}
          </div>
          <div class="cond-ex" role="group" aria-labelledby="cond-ex-label">
            <span id="cond-ex-label" class="cond-ex-label">
              <span class="cond-icon" aria-hidden="true">
                {EXHAUSTION_INFO.icon}
              </span>
              Exhaustion
            </span>
            <span class="res-ask-step">
              <button
                type="button"
                class="res-btn res-small"
                aria-label="Exhaustion: one level less"
                disabled={health.exhaustion <= 0}
                onClick={() => controls.setExhaustion(health.exhaustion - 1)}
              >
                −
              </button>
              <span class="cond-ex-level" aria-live="polite">
                <span class="visually-hidden">Exhaustion level </span>
                {health.exhaustion}
                <span aria-hidden="true">/{MAX_EXHAUSTION}</span>
              </span>
              <button
                type="button"
                class="res-btn res-small"
                aria-label="Exhaustion: one level more"
                disabled={health.exhaustion >= MAX_EXHAUSTION}
                onClick={() => controls.setExhaustion(health.exhaustion + 1)}
              >
                +
              </button>
            </span>
          </div>
          <p class="muted hp-help">{EXHAUSTION_INFO.summary}</p>
        </div>
      )}
    </div>
  );
}
