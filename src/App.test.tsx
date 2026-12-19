import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/preact';
import { App } from './App';

// jsdom does not implement scrolling.
window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;

function go(hash: string) {
  act(() => {
    location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

afterEach(() => {
  cleanup();
  location.hash = '';
});

describe('App shell', () => {
  it('shows Home with Library, New character and About links', async () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('D&D 5.5 Cheat Sheet');
    expect(screen.getByRole('link', { name: /Library/ }).getAttribute('href')).toBe('#/library');
    expect(screen.getByRole('link', { name: /New character/ }).getAttribute('href')).toBe('#/new');
    expect(screen.getByRole('link', { name: /About/ }).getAttribute('href')).toBe('#/about');
    expect(await screen.findByText('No characters on this phone yet.')).toBeTruthy();
  });

  it('navigates to placeholder screens and back', () => {
    render(<App />);
    go('#/library');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Library');
    go('#/new');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('New character');
    expect(screen.getByRole('link', { name: 'Back to Home' }).getAttribute('href')).toBe('#/');
  });

  it('About screen carries the CC-BY 4.0 attribution for SRD 5.2.1 and 5.1', () => {
    location.hash = '#/about';
    render(<App />);
    const text = document.body.textContent ?? '';
    expect(text).toContain('System Reference Document 5.2.1');
    expect(text).toContain('System Reference Document 5.1');
    expect(text).toContain('Creative Commons Attribution 4.0 International License');
    expect(
      screen.getAllByRole('link', { name: /creativecommons\.org\/licenses\/by\/4\.0\/legalcode/ }),
    ).toHaveLength(2);
    expect(text).toContain('Cards taken from SRD 5.1 are tagged “2014”');
    expect(text).toContain('plain-English summary is new text written for this app');
    expect(text).toContain('5e-bits/5e-srd-api');
  });
});

describe('offline status', () => {
  it('says when the browser cannot cache the app', () => {
    render(<App />);
    // jsdom has no service workers.
    expect(screen.getByRole('status').textContent).toContain('cannot save the app');
  });

  it('shows an Offline badge when the network is gone', () => {
    const spy = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(<App />);
    expect(screen.getByText('Offline')).toBeTruthy();
    spy.mockRestore();
  });
});
