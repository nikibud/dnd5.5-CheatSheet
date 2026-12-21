// #50: the feedback logic — settings, vibration feature check, what an HP change means, the card
// colour, and what the card / HP effects add and animate (element.animate is stubbed: jsdom has none).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FEEDBACK_PREF_KEYS, getFeedbackPref, setFeedbackPref } from './prefs.ts';
import { VIBRATION, vibrate } from './vibrate.ts';
import { hpFeedbackFor, playHpFeedback } from './hpFeedback.ts';
import { BURST_MS, EFFECT_MS, STARS, TYPE_COLOURS, cardColour, playCardUse, sparkPaths, starPaths } from './cardFeedback.ts';

type Call = { el: Element; keyframes: Keyframe[]; options: KeyframeAnimationOptions };
let calls: Call[] = [];

function stubAnimate() {
  calls = [];
  (Element.prototype as unknown as { animate: unknown }).animate = function (this: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    calls.push({ el: this, keyframes, options });
    let done: () => void = () => {};
    const finished = new Promise<void>((r) => (done = r));
    return { finished, cancel: vi.fn(), finish: () => done() } as unknown as Animation;
  };
}

function reduceMotion(on: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: on && q.includes('reduce'), media: q }));
}

const health = (hp: number, tempHp = 0, failures = 0, maxHp: number | null = 30) => ({ hp, tempHp, maxHp, deathSaves: { successes: 0, failures } });

beforeEach(() => {
  localStorage.clear();
  stubAnimate();
  reduceMotion(false);
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete (Element.prototype as unknown as { animate?: unknown }).animate;
  document.body.innerHTML = '';
});

describe('feedback settings (for #51)', () => {
  it('both are on by default and remember "off" on this phone', () => {
    expect(getFeedbackPref('vibration')).toBe(true);
    expect(getFeedbackPref('animations')).toBe(true);
    setFeedbackPref('vibration', false);
    expect(localStorage.getItem(FEEDBACK_PREF_KEYS.vibration)).toBe('false');
    expect(getFeedbackPref('vibration')).toBe(false);
    expect(getFeedbackPref('animations')).toBe(true);
    setFeedbackPref('vibration', true);
    expect(getFeedbackPref('vibration')).toBe(true);
  });

  it('storage that throws (private mode) means on, and saving does not crash', () => {
    const broken = {
      getItem: () => {
        throw new Error('no');
      },
      setItem: () => {
        throw new Error('no');
      },
    };
    expect(getFeedbackPref('animations', broken)).toBe(true);
    expect(() => setFeedbackPref('animations', false, broken)).not.toThrow();
  });
});

describe('vibrate', () => {
  it('is skipped without the Vibration API (iPhone / iPad Safari)', () => {
    expect(vibrate(VIBRATION.hit, {})).toBe(false);
    expect(vibrate(VIBRATION.hit, undefined)).toBe(false);
  });

  it('vibrates with the pattern where supported', () => {
    const nav = { vibrate: vi.fn(() => true) };
    expect(vibrate(VIBRATION.hit, nav)).toBe(true);
    expect(nav.vibrate).toHaveBeenCalledWith([70, 50, 70]);
    vibrate(VIBRATION.use, nav);
    expect(nav.vibrate).toHaveBeenLastCalledWith(35);
  });

  it('is skipped with the Vibration setting off, or before the page was ever tapped', () => {
    const nav = { vibrate: vi.fn(() => true), userActivation: { hasBeenActive: false } };
    expect(vibrate(VIBRATION.use, nav)).toBe(false);
    nav.userActivation.hasBeenActive = true;
    setFeedbackPref('vibration', false);
    expect(vibrate(VIBRATION.use, nav)).toBe(false);
    expect(nav.vibrate).not.toHaveBeenCalled();
  });

  it('a browser that throws is ignored', () => {
    const nav = {
      vibrate: () => {
        throw new Error('blocked');
      },
    };
    expect(vibrate(VIBRATION.use, nav)).toBe(false);
  });
});

describe('hpFeedbackFor', () => {
  it('HP down is a hit, HP up is a heal', () => {
    expect(hpFeedbackFor(health(30), health(22))).toBe('hit');
    expect(hpFeedbackFor(health(10), health(18))).toBe('heal');
  });
  it('temporary HP: gaining them is a heal, damage that only takes them is a hit', () => {
    expect(hpFeedbackFor(health(30), health(30, 5))).toBe('heal');
    expect(hpFeedbackFor(health(30, 5), health(30, 2))).toBe('hit');
    expect(hpFeedbackFor(health(30, 5), health(28, 0))).toBe('hit');
  });
  it('damage at 0 HP (a death save failure) is a hit; a success is nothing', () => {
    expect(hpFeedbackFor(health(0, 0, 0), health(0, 0, 1))).toBe('hit');
    expect(hpFeedbackFor({ ...health(0), deathSaves: { successes: 0, failures: 0 } }, { ...health(0), deathSaves: { successes: 1, failures: 0 } })).toBeNull();
  });
  it('nothing on the first value, when max HP is set or changed, or with no change', () => {
    expect(hpFeedbackFor(null, health(30))).toBeNull();
    expect(hpFeedbackFor(health(0, 0, 0, null), health(31, 0, 0, 31))).toBeNull();
    expect(hpFeedbackFor(health(30, 0, 0, 30), health(25, 0, 0, 25))).toBeNull();
    expect(hpFeedbackFor(health(20), health(20))).toBeNull();
  });
});

describe('cardColour', () => {
  it('every card glows in its own border (type) colour: spells purple, features by type', () => {
    expect(cardColour({ type: 'spell' })).toBe(TYPE_COLOURS.spell);
    expect(cardColour({ type: 'bonus-action' })).toBe(TYPE_COLOURS['bonus-action']);
    expect(cardColour({ type: 'passive' })).toBe(TYPE_COLOURS.passive);
  });
});

describe('sparkPaths', () => {
  it('12 sparks flying out in every direction, 30–110 px', () => {
    const p = sparkPaths();
    expect(p).toHaveLength(12);
    for (const s of p) expect(Math.hypot(s.x, s.y / 0.8)).toBeGreaterThan(30);
    for (const s of p) expect(Math.hypot(s.x, s.y)).toBeLessThan(110);
    expect(p.some((s) => s.x > 0 && s.y > 0) && p.some((s) => s.x < 0 && s.y < 0)).toBe(true);
    expect(sparkPaths()).toEqual(p);
  });
});

describe('starPaths', () => {
  it('10 stars that leave the card (150–300 px), in every direction, all done within the ~2 s effect', () => {
    const p = starPaths();
    expect(p).toHaveLength(STARS);
    expect(STARS).toBe(10);
    for (const s of p) {
      expect(Math.hypot(s.x, s.y)).toBeGreaterThan(150);
      expect(Math.hypot(s.x, s.y)).toBeLessThan(300);
      expect(s.delay + s.duration).toBeLessThanOrEqual(EFFECT_MS);
      expect(s.delay + s.duration).toBeGreaterThan(EFFECT_MS * 0.6);
    }
    expect(p.some((s) => s.x > 0) && p.some((s) => s.x < 0) && p.some((s) => s.y < 0) && p.some((s) => s.y > 0)).toBe(true);
    expect(starPaths()).toEqual(p);
  });
});

function cardWithButton() {
  document.body.innerHTML = '<article class="card"><div><button type="button">Use</button></div></article>';
  return { card: document.querySelector('article')!, button: document.querySelector('button')! };
}

describe('playCardUse', () => {
  it('glows the card, bursts 12 sparks from the button (~0.5 s) and shoots 10 stars out of the card (~2 s in all); vibrates where supported', () => {
    const nav = { vibrate: vi.fn(() => true) };
    vi.stubGlobal('navigator', nav);
    const { card, button } = cardWithButton();
    const res = playCardUse(button, { type: 'spell' });
    expect(res).toEqual({ vibrated: true, animated: true, sparks: true, stars: true });
    expect(nav.vibrate).toHaveBeenCalledWith(35);
    const glow = card.querySelector<HTMLElement>('.fx-card-glow')!;
    expect(glow.style.getPropertyValue('--fx-colour')).toBe(TYPE_COLOURS.spell);
    expect(card.querySelectorAll('.fx-spark')).toHaveLength(12);
    for (const c of calls.filter((c) => c.el.classList.contains('fx-spark') || c.el.classList.contains('fx-flare')))
      expect((c.options.duration as number) + ((c.options.delay as number) ?? 0)).toBeLessThanOrEqual(BURST_MS);
    // The stars: on a layer over the screen (they fly past the card's edges), five-point SVG stars in the card's border colour.
    const layer = document.body.querySelector<HTMLElement>(':scope > .fx-stars')!;
    expect(layer.getAttribute('aria-hidden')).toBe('true');
    const stars = layer.querySelectorAll('svg.fx-star');
    expect(stars).toHaveLength(10);
    for (const s of stars) expect(s.querySelector('path')!.getAttribute('fill')).toBe('#5b3a8c');
    const starCalls = calls.filter((c) => c.el.classList.contains('fx-star'));
    expect(starCalls).toHaveLength(10);
    for (const c of starCalls) expect((c.options.delay as number) + (c.options.duration as number)).toBeLessThanOrEqual(EFFECT_MS);
    for (const c of calls) expect(((c.options.delay as number) ?? 0) + (c.options.duration as number)).toBeLessThanOrEqual(EFFECT_MS);
    expect(calls.find((c) => c.el === glow)!.options.duration as number).toBeGreaterThan(EFFECT_MS * 0.9);
    expect(calls.some((c) => JSON.stringify(c.keyframes).includes('translate('))).toBe(true);
  });

  it("stars take the card's own border colour: red for an action, blue for a reaction", () => {
    const { button } = cardWithButton();
    playCardUse(button, { type: 'action' });
    let fills = [...document.querySelectorAll('.fx-stars path')].map((p) => p.getAttribute('fill'));
    expect(new Set(fills)).toEqual(new Set([TYPE_COLOURS.action]));
    // A second Use replaces the layer instead of stacking it.
    playCardUse(button, { type: 'reaction' });
    expect(document.querySelectorAll('.fx-stars')).toHaveLength(1);
    fills = [...document.querySelectorAll('.fx-stars path')].map((p) => p.getAttribute('fill'));
    expect(new Set(fills)).toEqual(new Set([TYPE_COLOURS.reaction]));
  });

  it('in the Tactics card sheet the stars sit in the dialog (the top layer would hide them otherwise)', () => {
    document.body.innerHTML = '<dialog open><article class="card"><button type="button">Use</button></article></dialog>';
    playCardUse(document.querySelector('button'), { type: 'spell' });
    expect(document.querySelector('dialog > .fx-stars')).toBeTruthy();
    expect(document.body.querySelector(':scope > .fx-stars')).toBeNull();
  });

  it('a second tap replaces the glow instead of stacking it', () => {
    const { card, button } = cardWithButton();
    playCardUse(button, { type: 'action' });
    playCardUse(button, { type: 'action' });
    expect(card.querySelectorAll('.fx-card-glow')).toHaveLength(1);
  });

  it('reduce motion: only the glow fades in and out, no moving sparks', () => {
    reduceMotion(true);
    const { card, button } = cardWithButton();
    expect(playCardUse(button, { type: 'reaction' })).toMatchObject({ sparks: false, stars: false });
    expect(card.querySelector('.fx-spark')).toBeNull();
    expect(document.querySelector('.fx-stars, .fx-star')).toBeNull();
    expect(calls).toHaveLength(1);
    expect(JSON.stringify(calls[0].keyframes)).not.toMatch(/transform|translate/);
  });

  it('the Animations setting off: nothing on screen, but it still vibrates; iPhone: animates, no vibration', () => {
    const nav = { vibrate: vi.fn(() => true) };
    vi.stubGlobal('navigator', nav);
    setFeedbackPref('animations', false);
    const { card, button } = cardWithButton();
    expect(playCardUse(button, { type: 'action' })).toEqual({ vibrated: true, animated: false, sparks: false, stars: false });
    expect(card.children).toHaveLength(1);
    expect(document.querySelector('.fx-stars')).toBeNull();
    setFeedbackPref('animations', true);
    vi.stubGlobal('navigator', {});
    expect(playCardUse(button, { type: 'action' })).toEqual({ vibrated: false, animated: true, sparks: true, stars: true });
  });

  it('no animate() (old browser): no error', () => {
    delete (Element.prototype as unknown as { animate?: unknown }).animate;
    const { button } = cardWithButton();
    expect(() => playCardUse(button, { type: 'action' })).not.toThrow();
  });
});

describe('playHpFeedback', () => {
  const ring = () => {
    document.body.innerHTML = '<div class="hp-ring"></div>';
    return document.querySelector('.hp-ring')!;
  };

  it('a hit: red flash, a shake that uses `translate` (keeps a card tilt) and two vibration pulses', () => {
    const nav = { vibrate: vi.fn(() => true) };
    vi.stubGlobal('navigator', nav);
    const el = ring();
    expect(playHpFeedback(el, 'hit')).toEqual({ vibrated: true, animated: true, shook: true });
    expect(nav.vibrate).toHaveBeenCalledWith([70, 50, 70]);
    expect(el.querySelector('.fx-hp--hit.fx-hp--ring')).toBeTruthy();
    const shake = calls.find((c) => c.el === el)!;
    expect(shake.keyframes.every((k) => 'translate' in k && !('transform' in k))).toBe(true);
  });

  it('a heal: green glow, no vibration, no shake', () => {
    const nav = { vibrate: vi.fn(() => true) };
    vi.stubGlobal('navigator', nav);
    const el = ring();
    expect(playHpFeedback(el, 'heal', 'box')).toEqual({ vibrated: false, animated: true, shook: false });
    expect(nav.vibrate).not.toHaveBeenCalled();
    expect(el.querySelector('.fx-hp--heal.fx-hp--box')).toBeTruthy();
  });

  it('reduce motion: a hit is only a short red colour flash (still vibrates)', () => {
    reduceMotion(true);
    vi.stubGlobal('navigator', { vibrate: () => true });
    const el = ring();
    expect(playHpFeedback(el, 'hit')).toEqual({ vibrated: true, animated: true, shook: false });
    expect(calls.filter((c) => c.el === el)).toHaveLength(0);
    expect(calls[0].options.duration).toBeLessThanOrEqual(400);
  });

  it('quick hits replace the flash instead of stacking', () => {
    const el = ring();
    playHpFeedback(el, 'hit');
    playHpFeedback(el, 'hit');
    expect(el.querySelectorAll('.fx-hp')).toHaveLength(1);
  });
});
