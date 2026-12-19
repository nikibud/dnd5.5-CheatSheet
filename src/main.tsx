import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import './styles.css';

render(<App />, document.getElementById('app')!);

// Precache the app so it opens offline after the first visit.
// autoUpdate: a new deploy is picked up silently on the next launch.
registerSW({ immediate: true });
