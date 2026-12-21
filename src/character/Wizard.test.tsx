import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { CharacterWizard } from './Wizard.tsx';
import { CharacterList } from './CharacterList.tsx';
import { addCharacter, closeCharacterDb, getCharacter, listCharacters } from './store.ts';
import { clearCardCache } from '../data/loadCards.ts';
import { clearRulesDataCache } from './useRulesData.ts';
import { buildRecord, emptyDraft } from './rules.ts';
import { data, dataFetch } from './testData.ts';

window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;

beforeEach(() => {
  vi.stubGlobal('fetch', dataFetch());
  localStorage.clear();
});

afterEach(async () => {
  cleanup();
  clearCardCache();
  clearRulesDataCache();
  vi.unstubAllGlobals();
  await closeCharacterDb();
  globalThis.indexedDB = new IDBFactory();
});

const heading = (name: string | RegExp) => screen.findByRole('heading', { level: 2, name });
const next = () => fireEvent.click(screen.getByRole('button', { name: 'Next' }));
const pick = (name: RegExp) => fireEvent.click(screen.getByRole('radio', { name }));
const tick = (name: RegExp) => fireEvent.click(screen.getByRole('checkbox', { name }));

async function nameStep(name: string) {
  await heading('Name');
  fireEvent.input(screen.getByLabelText('Character name'), { target: { value: name } });
  next();
}

async function pinStep(pin = '2468') {
  await heading('Lock with a PIN');
  fireEvent.input(screen.getByLabelText('Choose a 4-digit PIN'), { target: { value: pin } });
  fireEvent.input(screen.getByLabelText('Type the PIN again'), { target: { value: pin } });
  next();
}

async function speciesStep() {
  await heading('Species');
  pick(/^Elf\b/);
  pick(/^Wood Elf$/);
  next();
}

async function weaponStep(names: string[]) {
  await heading('Weapon Mastery');
  for (const n of names) tick(new RegExp(`^${n}`));
  next();
}

async function classStep(cls: RegExp, level: number) {
  await heading('Class and level');
  for (let i = 1; i < level; i++) fireEvent.click(screen.getByRole('button', { name: 'Raise level' }));
  pick(cls);
  next();
}

async function backgroundStep() {
  await heading('Background');
  pick(/^Soldier/);
  pick(/^\+1 to all three/);
  next();
}

describe('New character wizard', () => {
  it('creates a level 3 Druid with Wild Shape, Wild Companion and subclass cards, saved across restarts', async () => {
    render(<CharacterWizard newId={() => 'druid-1'} />);
    await nameStep('Mira Thornbloom');
    await pinStep();
    await speciesStep();
    await classStep(/^Druid/, 3);
    await heading('Subclass');
    pick(/^Circle of the Land/);
    next();
    await backgroundStep();
    await heading('Class choices');
    pick(/^Warden/);
    next();

    await heading('Spells');
    // Only Druid spells of level 0–2 are offered.
    expect(screen.queryByRole('checkbox', { name: /^Fireball/ })).toBeNull(); // not Druid
    expect(screen.queryByRole('checkbox', { name: /^Call Lightning/ })).toBeNull(); // Druid, level 3
    expect(screen.getByRole('checkbox', { name: /^Moonbeam/ })).toBeTruthy(); // Druid, level 2
    tick(/^Druidcraft/);
    tick(/^Produce Flame/);
    for (const s of [/^Cure Wounds/, /^Faerie Fire/, /^Thunderwave/, /^Goodberry/, /^Moonbeam/, /^Barkskin/]) tick(s);
    next();

    await heading('Check and save');
    for (const name of ['Wild Shape', 'Wild Companion', 'Druid Subclass', 'Circle of the Land Spells', "Land's Aid"])
      expect(screen.getByRole('button', { name }), name).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Moonbeam' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save character' }));
    await heading('Mira Thornbloom is saved');
    expect(screen.getByText(/Keep a backup/)).toBeTruthy();
    expect((screen.getByRole('button', { name: /Export backup/ }) as HTMLButtonElement).disabled).toBe(false);

    // "Restart": close the database connection and read again from scratch.
    await closeCharacterDb();
    const saved = await getCharacter('druid-1');
    expect(saved).toMatchObject({ name: 'Mira Thornbloom', classId: 'druid', level: 3, subclassId: 'circle-of-the-land', schemaVersion: 1 });
    expect(saved!.features).toEqual(expect.arrayContaining(['feature-druid-wild-shape', 'feature-druid-wild-companion', 'feature-circle-of-the-land-lands-aid']));
    expect(saved!.spells.prepared).toHaveLength(6);
    // #7: the PIN is saved only as a salted hash.
    expect(saved!.pin).toMatchObject({ algorithm: 'PBKDF2-SHA-256', iterations: 100_000 });
    expect(JSON.stringify(saved)).not.toContain('2468');
    cleanup();
    render(<CharacterList />);
    expect(await screen.findByRole('link', { name: /Mira Thornbloom.*Level 3 Druid/ })).toBeTruthy();
  });

  it('level 2 Monk: no subclass or spell steps, Focus Points 2 and the Focus features', async () => {
    render(<CharacterWizard newId={() => 'monk-1'} />);
    await nameStep('Kai');
    await pinStep();
    await speciesStep();
    await classStep(/^Monk/, 2);
    await backgroundStep();
    await heading('Check and save');
    expect(screen.getByText(/Step 6\s*of 6/)).toBeTruthy();
    const numbers = screen.getByRole('region', { name: 'At level 2' });
    expect(within(numbers).getByText('Focus Points').nextElementSibling?.textContent).toBe('2');
    for (const name of ["Monk's Focus", 'Flurry of Blows', 'Patient Defense', 'Step of the Wind'])
      expect(screen.getByRole('button', { name }), name).toBeTruthy();
  });

  it('spell picker enforces counts: limit reached disables the rest and Next explains what is missing', async () => {
    render(<CharacterWizard />);
    await nameStep('Zed');
    await pinStep();
    await speciesStep();
    await classStep(/^Wizard/, 1);
    await backgroundStep();
    await heading('Spells');
    // Level 1 Wizard: no level 2 spells.
    expect(screen.queryByRole('checkbox', { name: /^Misty Step/ })).toBeNull();
    next();
    expect((await screen.findByRole('alert')).textContent).toContain('Pick 3 more cantrips.');
    for (const s of [/^Fire Bolt/, /^Light/, /^Mage Hand/]) tick(s);
    expect(screen.getByText(/3 of 3 cantrips picked/).textContent).toContain('Limit reached');
    const other = screen.getByRole('checkbox', { name: /^Prestidigitation/ }) as HTMLInputElement;
    expect(other.disabled).toBe(true);
    // Unticking one frees a slot.
    tick(/^Light/);
    expect(other.disabled).toBe(false);
    tick(/^Light/);
    for (const s of [/^Magic Missile/, /^Shield/, /^Sleep/, /^Mage Armor/]) tick(s);
    expect((screen.getByRole('checkbox', { name: /^Detect Magic/ }) as HTMLInputElement).disabled).toBe(true);
    next();
    await heading('Check and save');
  });

  it('refuses a duplicate name on this phone with a message', async () => {
    await addCharacter(buildRecord(data, { ...emptyDraft(), name: 'Bree', classId: 'monk', level: 1, speciesId: 'human', backgroundId: 'soldier' }, { id: 'x', now: new Date() }));
    render(<CharacterWizard />);
    await nameStep('  bree ');
    expect((await screen.findByRole('alert')).textContent).toContain('There is already a character called “Bree” on this phone');
    expect(screen.getByRole('heading', { level: 2, name: 'Name' })).toBeTruthy();
    expect(await listCharacters()).toHaveLength(1);
  });

  it('refuses a duplicate created meanwhile (e.g. in another tab) when saving', async () => {
    render(<CharacterWizard newId={() => 'late'} />);
    await nameStep('Ash');
    await pinStep();
    await speciesStep();
    await classStep(/^Fighter/, 1);
    await backgroundStep();
    await heading('Class choices');
    tick(/^Defense/);
    next();
    await weaponStep(['Greatsword', 'Longsword', 'Handaxe']);
    await heading('Check and save');
    await addCharacter(buildRecord(data, { ...emptyDraft(), name: 'ASH', classId: 'monk', level: 1, speciesId: 'human', backgroundId: 'soldier' }, { id: 'x', now: new Date() }));
    fireEvent.click(screen.getByRole('button', { name: 'Save character' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('There is already a character called'));
    expect(await listCharacters()).toHaveLength(1);
  });

  it('#70 Fighter level 1 masters 3 weapons; Greatsword shows Graze; one card per property; saved on the record', async () => {
    render(<CharacterWizard newId={() => 'king'} />);
    await nameStep('King');
    await pinStep();
    await speciesStep();
    await classStep(/^Fighter/, 1);
    await backgroundStep();
    await heading('Class choices');
    tick(/^Defense/);
    next();
    await heading('Weapon Mastery');
    expect(screen.getByText(/Step 7\s*of 8/)).toBeTruthy();
    expect(screen.getByText('0 of 3 weapons picked')).toBeTruthy();
    next();
    expect((await screen.findByRole('alert')).textContent).toContain('Pick 3 more weapons.');
    tick(/^Greatsword/);
    expect(screen.getByRole('heading', { level: 3, name: 'Your mastery cards (1)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Graze' })).toBeTruthy();
    // Glaive also has Graze: still one Graze card.
    tick(/^Glaive/);
    expect(screen.getAllByRole('button', { name: 'Graze' })).toHaveLength(1);
    tick(/^Handaxe/);
    expect(screen.getByRole('heading', { level: 3, name: 'Your mastery cards (2)' })).toBeTruthy();
    expect((screen.getByRole('checkbox', { name: /^Longsword/ }) as HTMLInputElement).disabled).toBe(true);
    next();
    await heading('Check and save');
    expect(screen.getByRole('button', { name: 'Graze' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Vex' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save character' }));
    await heading('King is saved');
    const saved = await getCharacter('king');
    expect(saved?.choices.weaponMasteries).toEqual(['greatsword', 'glaive', 'handaxe']);
    expect(saved?.features).toContain('weapon-mastery-graze');
    expect(saved?.features.filter((id) => id === 'weapon-mastery-graze')).toHaveLength(1);
  });

  it('PIN step: needs 4 digits typed twice the same', async () => {
    render(<CharacterWizard />);
    await nameStep('Pip');
    await heading('Lock with a PIN');
    fireEvent.input(screen.getByLabelText('Choose a 4-digit PIN'), { target: { value: '12a' } });
    expect((screen.getByLabelText('Choose a 4-digit PIN') as HTMLInputElement).value).toBe('12');
    next();
    expect((await screen.findByRole('alert')).textContent).toContain('exactly 4 digits');
    fireEvent.input(screen.getByLabelText('Choose a 4-digit PIN'), { target: { value: '1234' } });
    fireEvent.input(screen.getByLabelText('Type the PIN again'), { target: { value: '1243' } });
    next();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('don’t match'));
    fireEvent.input(screen.getByLabelText('Type the PIN again'), { target: { value: '1234' } });
    next();
    await heading('Species');
  });

  it('hides Half-Elf and Half-Orc until "Show 2014 options" is on', async () => {
    render(<CharacterWizard />);
    await nameStep('Tess');
    await pinStep();
    await heading('Species');
    expect(screen.queryByRole('radio', { name: /^Half-Elf/ })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: /Show 2014 options/ }));
    expect(screen.getByRole('radio', { name: /^Half-Elf/ })).toBeTruthy();
    expect(localStorage.getItem('dnd55.show2014')).toBe('true');
  });
});
