import { describe, expect, it } from 'vitest';
import { reportedFacing } from './camera';

function stream(facingMode?: string) {
  return {
    getVideoTracks: () => [{ getSettings: () => (facingMode ? { facingMode } : {}) }],
  } as unknown as MediaStream;
}

describe('reportedFacing', () => {
  it('trusts what the browser reports for the track', () => {
    expect(reportedFacing(stream('environment'), { facingMode: 'user' })).toBe('environment');
    expect(reportedFacing(stream('user'), { facingMode: 'environment' })).toBe('user');
  });

  it('falls back to the facing that was asked for', () => {
    expect(reportedFacing(stream(), { facingMode: 'environment' })).toBe('environment');
    expect(reportedFacing(stream('left'), { facingMode: 'environment' })).toBe('environment');
    expect(reportedFacing(stream())).toBe('user');
  });

  it('assumes a camera chosen by id faces the user when nothing is reported', () => {
    expect(reportedFacing(stream(), { deviceId: 'abc', facingMode: 'environment' })).toBe('user');
  });
});
