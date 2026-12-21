// Can this element animate, and does the phone ask for less motion? (#50)

/** The phone's "reduce motion" setting (prefers-reduced-motion). */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Element.animate() exists (not in jsdom or very old browsers: the effect is then skipped). */
export function canAnimate(el: Element | null | undefined): el is HTMLElement {
  return !!el && typeof (el as HTMLElement).animate === 'function';
}
