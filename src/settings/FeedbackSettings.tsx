// Settings › Vibration and Animations (#51, F3). Two switches, both on by default and kept on
// this phone (feedback/prefs.ts, one localStorage key each). Every effect reads the setting when
// it plays (vibrate.ts, cardFeedback.ts, hpFeedback.ts, returnToPage.ts), so a change here
// applies to the next Use, damage or heal without a reload.
//
// Markup: a native checkbox with role="switch" inside its <label>. The checkbox gives keyboard
// (Space), touch and form behaviour for free; role="switch" makes screen readers say "switch,
// on / off" instead of "checkbox, checked" (WAI-ARIA 1.2 switch role, allowed on
// <input type="checkbox"> by ARIA in HTML). The checked state is the native `checked`, so no
// aria-checked is needed (ARIA in HTML: don't set aria-checked on a native checkbox).
import { useState } from 'preact/hooks';
import { type FeedbackPref, getFeedbackPref, setFeedbackPref } from '../feedback/prefs.ts';
import { prefersReducedMotion } from '../feedback/motion.ts';
import './feedbackSettings.css';

const SWITCHES: { pref: FeedbackPref; label: string; hint: string }[] = [
  {
    pref: 'vibration',
    label: 'Vibration',
    hint: 'A short buzz when you use a card or take damage. Android phones only: iPhones cannot vibrate from a web app.',
  },
  {
    pref: 'animations',
    label: 'Animations',
    hint: 'Card glow and stars on Use, the HP shake and heal glow, and the slide back up to your stats. Off: everything happens at once.',
  },
];

function Switch({ pref, label, hint }: (typeof SWITCHES)[number]) {
  const [on, setOn] = useState(() => getFeedbackPref(pref));
  const id = `fx-switch-${pref}`;
  return (
    <div class="fx-setting">
      <label class="fx-switch" for={id}>
        <span class="fx-switch-text">
          <span class="fx-switch-label">{label}</span>
          <span class="fx-switch-hint muted" id={`${id}-hint`}>
            {hint}
          </span>
        </span>
        <input
          id={id}
          type="checkbox"
          role="switch"
          class="fx-switch-input"
          checked={on}
          aria-describedby={`${id}-hint`}
          onChange={(e) => {
            const next = (e.currentTarget as HTMLInputElement).checked;
            setFeedbackPref(pref, next);
            setOn(next);
          }}
        />
        <span class="fx-switch-track" aria-hidden="true">
          <span class="fx-switch-thumb" />
        </span>
      </label>
    </div>
  );
}

export function FeedbackSettings() {
  const reduce = prefersReducedMotion();
  return (
    <section class="panel fx-settings" aria-labelledby="fx-settings-title">
      <h2 id="fx-settings-title" class="fx-settings-title">
        Vibration and animations
      </h2>
      <p class="muted fx-settings-note">Kept on this phone only.</p>
      {SWITCHES.map((s) => (
        <Switch key={s.pref} {...s} />
      ))}
      <p class="muted fx-settings-note fx-reduce-note">
        The app also follows your phone&rsquo;s &ldquo;reduce motion&rdquo; setting: when it is on, there are no stars, shakes or
        smooth scrolling, only short colour fades.
        {reduce && <strong> Your phone has it on right now.</strong>}
      </p>
    </section>
  );
}
