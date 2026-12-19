import { Screen } from '../components/Screen';

export function About() {
  return (
    <Screen title="About" back>
      <div class="panel">
        <p>
          A free, offline cheat sheet for players using the 2024 (“5.5”) fifth edition rules.
          Everything stays on this phone.
        </p>
      </div>

      <div class="panel">
        <h2>Credits &amp; licence</h2>
        <p>
          This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by
          Wizards of the Coast LLC, available at{' '}
          <a href="https://www.dndbeyond.com/srd" rel="noopener">
            https://www.dndbeyond.com/srd
          </a>
          . The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International
          License, available at{' '}
          <a href="https://creativecommons.org/licenses/by/4.0/legalcode" rel="noopener">
            https://creativecommons.org/licenses/by/4.0/legalcode
          </a>
          .
        </p>
        <p>
          This work includes material taken from the System Reference Document 5.1 (“SRD 5.1”) by
          Wizards of the Coast LLC and available at{' '}
          <a href="https://dnd.wizards.com/resources/systems-reference-document" rel="noopener">
            https://dnd.wizards.com/resources/systems-reference-document
          </a>
          . The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International
          License available at{' '}
          <a href="https://creativecommons.org/licenses/by/4.0/legalcode" rel="noopener">
            https://creativecommons.org/licenses/by/4.0/legalcode
          </a>
          . Cards taken from SRD 5.1 are tagged “2014”.
        </p>
        <p>
          Changes: the rules text has been reformatted into cards, and each card’s short
          plain-English summary is new text written for this app (it is not official rules text).
        </p>
        <p class="muted">
          Spell, class, species, background and feat data was prepared with the help of{' '}
          <a href="https://github.com/5e-bits/5e-srd-api" rel="noopener">
            5e-bits/5e-srd-api
          </a>{' '}
          (MIT License, © 2018–2020 Adrian Padua, Christopher Ward) and{' '}
          <a href="https://github.com/open5e/open5e-api" rel="noopener">
            open5e/open5e-api
          </a>{' '}
          (MIT License, © 2018 Ean Moody), each checked against the other.
        </p>
        <p class="muted">
          Compatible with fifth edition. Not affiliated with or endorsed by Wizards of the Coast.
        </p>
      </div>

      <div class="panel">
        <h2>Source code</h2>
        <p>
          <a href="https://github.com/nikibud/dnd5.5-CheatSheet" rel="noopener">
            github.com/nikibud/dnd5.5-CheatSheet
          </a>
        </p>
        <p class="muted">Version {__APP_VERSION__}</p>
      </div>
    </Screen>
  );
}
