import type { ComponentChildren } from 'preact';
import { href } from '../router';

/**
 * Shared screen frame: title bar with an optional back link, then content. `backTo` points the
 * back link somewhere other than Home (e.g. a party → the Parties list).
 */
export function Screen(props: {
  title: string;
  back?: boolean;
  backTo?: { href: string; label: string };
  children: ComponentChildren;
}) {
  return (
    <section class="screen">
      <header class="screen-header">
        {props.backTo && (
          <a class="back" href={props.backTo.href} aria-label={`Back to ${props.backTo.label}`}>
            ‹ {props.backTo.label}
          </a>
        )}
        {props.back && !props.backTo && (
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
