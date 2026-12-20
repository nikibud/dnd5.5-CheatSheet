import { useRoute, type Route } from './router';
import { Home } from './screens/Home';
import { Library } from './screens/Library';
import { NewCharacter } from './screens/NewCharacter';
import { About } from './screens/About';
import { CardsPreview } from './screens/CardsPreview';
import { CharacterView } from './character/CharacterView';
import { Settings } from './screens/Settings';
import { PartiesScreen } from './party/PartiesScreen';
import { PartyScreen } from './party/PartyScreen';
import type { JSX } from 'preact';

const screens: Record<Route, () => JSX.Element> = {
  home: Home,
  library: Library,
  new: NewCharacter,
  about: About,
  'cards-preview': CardsPreview,
  character: CharacterView,
  settings: Settings,
  parties: PartiesScreen,
  party: PartyScreen,
};

export function App() {
  const route = useRoute();
  const Screen = screens[route];
  return (
    <main class="app">
      <Screen />
    </main>
  );
}
