import { useRoute, type Route } from './router';
import { Home } from './screens/Home';
import { Library } from './screens/Library';
import { NewCharacter } from './screens/NewCharacter';
import { About } from './screens/About';
import type { JSX } from 'preact';

const screens: Record<Route, () => JSX.Element> = {
  home: Home,
  library: Library,
  new: NewCharacter,
  about: About,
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
