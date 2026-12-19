import { Screen } from '../components/Screen';
import { CharacterWizard } from '../character/Wizard';

export function NewCharacter() {
  return (
    <Screen title="New character" back>
      <CharacterWizard />
    </Screen>
  );
}
