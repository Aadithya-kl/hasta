// @vitest-environment jsdom
/**
 * "Remember on this device", tested through the real Pack screen with the in-memory
 * store (jsdom has no IndexedDB). The IndexedDB store is a thin wrapper with the same
 * interface, checked in the built app (see docs/privacy.md).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { parsePack, serializePack } from '@hasta/pack';
import presenterText from '../../../../packs/examples/one-hand-presenter.hasta?raw';
import { PackScreen } from '../screens/PackScreen';
import { SAVE_DELAY_MS } from './device-memory';
import { createMemoryStore, type MemoryStore } from './device-store';
import { StudioProvider, useStudio } from './studio-context';

const presenter = (() => {
  const parsed = parsePack(presenterText);
  if (!parsed.ok) throw new Error('example pack is invalid');
  return parsed.pack;
})();

/** Shows what App shows at the top of Studio, plus the reducer's dirty flag. */
function Probe() {
  const { state, memory } = useStudio();
  return (
    <div>
      <p data-testid="startup">{memory.startupNotice}</p>
      <p data-testid="dirty">{String(state.dirty)}</p>
    </div>
  );
}

function renderWith(store: MemoryStore) {
  return render(
    <StudioProvider store={store}>
      <Probe />
      <PackScreen />
    </StudioProvider>,
  );
}

const toggle = () =>
  screen.getByRole('checkbox', { name: /Remember on this device/ }) as HTMLInputElement;
const nameField = () => screen.getByLabelText('Pack name') as HTMLInputElement;
const waitForSaveDelay = () =>
  act(() => new Promise((resolve) => setTimeout(resolve, SAVE_DELAY_MS + 200)));

let confirmSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  confirmSpy.mockRestore();
});

describe('remember on this device', () => {
  it('is off by default and writes nothing while off', async () => {
    const store = createMemoryStore();
    renderWith(store);
    await waitFor(() => expect(toggle().disabled).toBe(false));
    expect(toggle().checked).toBe(false);
    fireEvent.change(nameField(), { target: { value: 'Edited while off' } });
    fireEvent.click(screen.getByRole('button', { name: /One-hand presenter/i }));
    await waitForSaveDelay();
    expect(store.writes).toEqual([]);
    expect(store.peek()).toBeUndefined();
  });

  it('opting in saves the pack, and later edits are saved after a short delay', async () => {
    const store = createMemoryStore();
    renderWith(store);
    await waitFor(() => expect(toggle().disabled).toBe(false));
    fireEvent.click(toggle());
    await waitFor(() => expect(store.writes).toHaveLength(1));
    expect(toggle().checked).toBe(true);

    fireEvent.change(nameField(), { target: { value: 'Kept' } });
    fireEvent.change(nameField(), { target: { value: 'Kept pack' } });
    await waitForSaveDelay();
    // Two keystrokes, one write: the save is debounced.
    expect(store.writes).toHaveLength(2);

    // Exactly the .hasta text and the exported flag, nothing else.
    const written = store.writes.at(-1)!;
    expect(Object.keys(written).sort()).toEqual(['exported', 'packText']);
    expect(written.exported).toBe(false);
    const parsed = parsePack(written.packText!);
    expect(parsed.ok && parsed.pack.name).toBe('Kept pack');
    expect(written.packText).not.toMatch(/data:|base64|image|video|token/i);
  });

  it('opting out deletes what is stored, after confirmation', async () => {
    const store = createMemoryStore({ packText: serializePack(presenter), exported: true });
    renderWith(store);
    await waitFor(() => expect(toggle().checked).toBe(true));

    confirmSpy.mockReturnValueOnce(false);
    fireEvent.click(toggle());
    expect(store.peek()).toBeDefined();
    expect(toggle().checked).toBe(true);

    fireEvent.click(toggle());
    await waitFor(() => expect(store.peek()).toBeUndefined());
    expect(toggle().checked).toBe(false);
    // Edits after opting out are not written.
    const writes = store.writes.length;
    fireEvent.change(nameField(), { target: { value: 'After opting out' } });
    await waitForSaveDelay();
    expect(store.writes).toHaveLength(writes);
    expect(store.peek()).toBeUndefined();
  });

  it('restores a stored pack on start-up and says so', async () => {
    const store = createMemoryStore({ packText: serializePack(presenter), exported: false });
    renderWith(store);
    await waitFor(() => expect(nameField().value).toBe(presenter.name));
    expect(screen.getByTestId('startup').textContent).toMatch(
      /Restored your pack from this device/,
    );
    expect(toggle().checked).toBe(true);
    // Never exported, so still "dirty" after the reload.
    expect(screen.getByTestId('dirty').textContent).toBe('true');
    // Restoring alone does not write anything back.
    await waitForSaveDelay();
    expect(store.writes).toEqual([]);
  });

  it('reports invalid stored data, does not load it, and does not overwrite it', async () => {
    const broken = { packText: '{ "schemaVersion": 1, "id": "x" }', exported: true };
    const store = createMemoryStore(broken);
    renderWith(store);
    await waitFor(() => expect(screen.getByTestId('startup').textContent).toMatch(/could not/));
    expect(screen.getByText(/stored on this device could not be loaded, so/)).toBeTruthy();
    expect(nameField().value).toBe('My gestures');
    expect(toggle().checked).toBe(true);
    await waitForSaveDelay();
    expect(store.peek()).toEqual(broken);
  });

  it('"Forget everything" deletes all stored data, after confirmation', async () => {
    const store = createMemoryStore({ packText: serializePack(presenter), exported: true });
    renderWith(store);
    await waitFor(() => expect(toggle().checked).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Forget everything on this device' }));
    await waitFor(() => expect(store.peek()).toBeUndefined());
    expect(confirmSpy).toHaveBeenCalled();
    expect(toggle().checked).toBe(false);
    expect(screen.getAllByRole('status').some((el) => /deleted/.test(el.textContent ?? ''))).toBe(
      true,
    );
    // The pack on screen stays until Studio is closed.
    expect(nameField().value).toBe(presenter.name);
  });

  it('does not keep a pack that would not load again', async () => {
    const store = createMemoryStore();
    renderWith(store);
    await waitFor(() => expect(toggle().disabled).toBe(false));
    fireEvent.click(toggle());
    await waitFor(() => expect(store.writes).toHaveLength(1));
    fireEvent.change(nameField(), { target: { value: '' } });
    await waitForSaveDelay();
    expect(store.writes).toHaveLength(1);
    expect(screen.getByText(/not kept on this device until this is fixed/)).toBeTruthy();
  });
});

describe('without browser storage', () => {
  it('explains that the setting is not available', () => {
    render(
      <StudioProvider store={null}>
        <PackScreen />
      </StudioProvider>,
    );
    expect(screen.queryByRole('checkbox', { name: /Remember/ })).toBeNull();
    expect(screen.getByText(/does not let Studio store anything/)).toBeTruthy();
  });
});
