import { href } from '../router';
import { useOfflineReady, useOnline } from '../offline';
import { useState } from 'preact/hooks';
import { CharacterList } from '../character/CharacterList';
import { ImportCharacter } from '../character/Backup';
import { partyEnabled } from '../party/index';

export function Home() {
  const offline = useOfflineReady();
  const online = useOnline();
  // Bumped after an import so the list reloads.
  const [listVersion, setListVersion] = useState(0);
  return (
    <section class="screen home">
      <header class="home-header">
        <img class="home-logo" src={`${import.meta.env.BASE_URL}pwa-192x192.png`} alt="" width="96" height="96" />
        <h1>D&amp;D 5.5 Cheat Sheet</h1>
        <p class="tagline">Every ability as an easy-to-read card.</p>
      </header>

      <nav class="menu" aria-label="Main">
        <a class="menu-button" href={href('library')}>
          <span class="menu-icon" aria-hidden="true">📖</span>
          <span>
            <strong>Library</strong>
            <small>Browse spells and abilities</small>
          </span>
        </a>
        <a class="menu-button" href={href('new')}>
          <span class="menu-icon" aria-hidden="true">⚔️</span>
          <span>
            <strong>New character</strong>
            <small>Create and lock with a PIN</small>
          </span>
        </a>
        {partyEnabled && (
          <a class="menu-button" href={href('parties')}>
            <span class="menu-icon" aria-hidden="true">🎲</span>
            <span>
              <strong>Parties</strong>
              <small>DM: run a live party table</small>
            </span>
          </a>
        )}
      </nav>
      <ImportCharacter onImported={() => setListVersion((v) => v + 1)} />

      <section class="panel" aria-labelledby="chars-heading">
        <h2 id="chars-heading">Your characters</h2>
        <CharacterList key={listVersion} />
      </section>

      <footer class="home-footer">
        <p class="status" role="status">
          {!online && <span class="badge">Offline</span>}
          {offline === 'ready' && 'Ready to use without internet'}
          {offline === 'checking' && 'Saving app for offline use…'}
          {offline === 'unsupported' && 'This browser cannot save the app for offline use'}
        </p>
        <a href={href('settings')}>DM master PIN</a>
        <a href={href('about')}>About &amp; credits</a>
      </footer>
    </section>
  );
}
