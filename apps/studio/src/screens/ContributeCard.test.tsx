// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CONSENT_STATEMENTS, parseContribution } from '@hasta/pack';
import { StudioProvider } from '../state/studio-context';
import { PackScreen } from './PackScreen';

let saved: Blob[] = [];

beforeEach(() => {
  saved = [];
  URL.createObjectURL = vi.fn((blob: Blob) => {
    saved.push(blob);
    return 'blob:test';
  });
  URL.revokeObjectURL = vi.fn();
  HTMLAnchorElement.prototype.click = vi.fn();
});
afterEach(cleanup);

function setup() {
  render(
    <StudioProvider>
      <PackScreen />
    </StudioProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: /One-hand presenter/i }));
  fireEvent.click(screen.getByRole('button', { name: 'Prepare a contribution…' }));
}

describe('ContributeCard', () => {
  it('saves nothing until a gesture is chosen and every statement is ticked', () => {
    setup();
    const save = screen.getByRole('button', { name: 'Save contribution file' });
    expect(save).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('checkbox', { name: /^Fist/ }));
    expect(save).toHaveProperty('disabled', true);
    for (const s of CONSENT_STATEMENTS.slice(1)) {
      fireEvent.click(screen.getByRole('checkbox', { name: s.text }));
    }
    expect(save).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('checkbox', { name: CONSENT_STATEMENTS[0].text }));
    expect(save).toHaveProperty('disabled', false);
  });

  it('writes a valid bundle with only the chosen gesture and no names', async () => {
    setup();
    fireEvent.click(screen.getByRole('checkbox', { name: /^Fist/ }));
    for (const s of CONSENT_STATEMENTS) {
      fireEvent.click(screen.getByRole('checkbox', { name: s.text }));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Save contribution file' }));
    expect(saved).toHaveLength(1);
    const text = await saved[0]!.text();
    const parsed = parseContribution(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(new Set(parsed.bundle.samples.map((s) => s.concept))).toEqual(new Set(['fist']));
    expect(text).not.toMatch(/One-hand presenter|Fist|Hasta examples/);
    expect(screen.getByText(/Your contribution id is/).textContent).toContain(
      parsed.bundle.contributionId,
    );
    // Consent is asked again for the next bundle.
    expect(screen.getByRole('checkbox', { name: CONSENT_STATEMENTS[0].text })).toHaveProperty(
      'checked',
      false,
    );
  });
});
