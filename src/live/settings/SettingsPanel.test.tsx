// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsPanel } from './SettingsPanel';
import { FEATURES } from './registry';
import { SETTINGS_STORAGE_KEY, getParam, isEnabled, reloadSettingsFromStorage, setEnabled } from './store';

const teams = [
  { rosterId: 1, teamName: 'Knights', ownerName: 'Lisa', avatarUrl: null },
  { rosterId: 2, teamName: 'Bears', ownerName: 'Tom', avatarUrl: 'https://example.com/a.png' },
];

beforeEach(() => {
  localStorage.clear();
  reloadSettingsFromStorage();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function card(title: string): HTMLElement {
  return screen.getByRole('article', { name: title });
}

describe('SettingsPanel', () => {
  it('shows every registered feature', () => {
    render(<SettingsPanel teams={teams} />);
    for (const feature of FEATURES) {
      expect(screen.getByRole('heading', { name: feature.title, level: 3 })).toBeTruthy();
    }
  });

  it('toggling a switch updates and persists the setting', () => {
    render(<SettingsPanel teams={teams} />);
    const toggle = within(card('Touchdown-Alarm')).getByRole('switch', { name: 'Touchdown-Alarm' });
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(isEnabled('touchdown')).toBe(false);
    expect(localStorage.getItem(SETTINGS_STORAGE_KEY)).toContain('"touchdown":{"enabled":false}');
  });

  it('commits number input on blur, clamped to the allowed range', () => {
    render(<SettingsPanel teams={teams} />);
    const input = within(card('Touchdown-Alarm')).getByLabelText('Dauer') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '50' } });
    fireEvent.blur(input);
    expect(getParam('touchdown', 'durationSec')).toBe(12);
    expect(input.value).toBe('12');
    fireEvent.change(input, { target: { value: '99' } });
    fireEvent.blur(input);
    expect(input.value).toBe('12');
  });

  it('edits number lists as chips', () => {
    render(<SettingsPanel teams={teams} />);
    const milestone = card('Spieler-Meilensteine');
    fireEvent.click(within(milestone).getByRole('button', { name: /^30 aus .* entfernen$/ }));
    expect(getParam('playerMilestone', 'thresholds')).toEqual([20, 40]);
    const addInput = within(milestone).getByLabelText(/hinzufügen$/);
    fireEvent.change(addInput, { target: { value: '25' } });
    fireEvent.keyDown(addInput, { key: 'Enter' });
    expect(getParam('playerMilestone', 'thresholds')).toEqual([20, 25, 40]);
  });

  it('disables preview without handler and calls it otherwise', () => {
    const { unmount } = render(<SettingsPanel teams={teams} />);
    const disabled = within(card('Touchdown-Alarm')).getByRole('button', { name: /Vorschau/ }) as HTMLButtonElement;
    expect(disabled.disabled).toBe(true);
    expect(within(card('Touchdown-Alarm')).getByText(/Vorschau in der Show-Ansicht/)).toBeTruthy();
    unmount();

    const onPreview = vi.fn();
    render(<SettingsPanel teams={teams} onPreview={onPreview} />);
    fireEvent.click(within(card('Touchdown-Alarm')).getByRole('button', { name: /Vorschau/ }));
    expect(onPreview).toHaveBeenCalledWith('touchdown');
  });

  it('resets a single feature', () => {
    setEnabled('bigPlay', false);
    render(<SettingsPanel teams={teams} />);
    fireEvent.click(within(card('Big Plays')).getByRole('button', { name: 'Zurücksetzen' }));
    expect(isEnabled('bigPlay')).toBe(true);
  });

  it('resets everything only after confirmation', () => {
    setEnabled('bigPlay', false);
    render(<SettingsPanel teams={teams} />);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    const button = screen.getByRole('button', { name: 'Alles zurücksetzen' });
    fireEvent.click(button);
    expect(isEnabled('bigPlay')).toBe(false);
    fireEvent.click(button);
    expect(isEnabled('bigPlay')).toBe(true);
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it('shows a German error for an invalid image upload', async () => {
    render(<SettingsPanel teams={teams} />);
    const input = screen.getByLabelText('Bild für Knights hochladen');
    fireEvent.change(input, { target: { files: [new File(['x'], 'notes.txt', { type: 'text/plain' })] } });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/Bildformat wird nicht unterstützt/);
  });

  it('renders one media row per team with avatar fallback', () => {
    render(<SettingsPanel teams={teams} />);
    const list = screen.getByRole('list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getByText('K')).toBeTruthy();
  });
});
