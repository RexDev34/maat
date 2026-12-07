import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('copia en functions/src/shared/plans', () => {
  it('esta sincronizada con packages/plans/src', () => {
    const script = path.resolve(__dirname, '../scripts/sync-to-functions.mjs');
    expect(() => execFileSync(process.execPath, [script, '--check'], { stdio: 'pipe' })).not.toThrow();
  });
});
