import type { ComponentChildren } from 'preact';
import { href } from '../router';

/** Shared screen frame: title bar with an optional back link, then content. */
export function Screen(props: { title: string; back?: boolean; children: ComponentChildren }) {
  return (
    <section class="screen">
      <header class="screen-header">
        {props.back && (
          <a class="back" href={href('home')} aria-label="Back to Home">
            ‹ Home
          </a>
        )}
        <h1>{props.title}</h1>
      </header>
      {props.children}
    </section>
  );
}
