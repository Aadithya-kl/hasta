import { describe, expect, it } from 'vitest';
import * as core from './index';

describe('@hasta/core scaffold', () => {
  it('loads', () => {
    expect(core).toBeDefined();
  });
});
