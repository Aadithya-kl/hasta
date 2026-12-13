// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StudioProvider } from '../state/studio-context';
import { PackScreen } from './PackScreen';

afterEach(cleanup);

function renderScreen() {
  return render(
    <StudioProvider>
      <PackScreen />
    </StudioProvider>,
  );
}

function upload(text: string, name = 'pack.hasta') {
  const input = screen.getByLabelText('Import a .hasta file') as HTMLInputElement;
  const file = new File([text], name, { type: 'application/json' });
  fireEvent.change(input, { target: { files: [file] } });
}

describe('PackScreen import', () => {
  it('shows readable errors for a broken file and keeps the current pack', async () => {
    renderScreen();
    upload('{ "schemaVersion": 1, "name": ');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/could not be imported/);
    expect(alert.textContent).toMatch(/ends too early/);
    expect((screen.getByLabelText('Pack name') as HTMLInputElement).value).toBe('My gestures');
  });

  it('lists schema problems with their location', async () => {
    renderScreen();
    upload(JSON.stringify({ schemaVersion: 1, id: 'x', name: 'X' }));
    const alert = await screen.findByRole('alert');
    expect(alert.querySelectorAll('li').length).toBeGreaterThan(0);
  });

  it('loads an example pack', async () => {
    renderScreen();
    fireEvent.click(screen.getByRole('button', { name: /One-hand presenter/i }));
    await waitFor(() =>
      expect((screen.getByLabelText('Pack name') as HTMLInputElement).value).toMatch(/presenter/i),
    );
    const statuses = screen.getAllByRole('status').map((el) => el.textContent);
    expect(statuses.some((text) => /Imported/.test(text ?? ''))).toBe(true);
  });
});
