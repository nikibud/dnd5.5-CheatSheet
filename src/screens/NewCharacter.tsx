import { Screen } from '../components/Screen';

export function NewCharacter() {
  return (
    <Screen title="New character" back>
      <div class="panel">
        <p>Character creation is coming soon.</p>
        <p class="muted">
          You will pick a name, a 4-digit PIN, species, class, subclass, background and level, and
          the app will add your cards.
        </p>
      </div>
    </Screen>
  );
}
