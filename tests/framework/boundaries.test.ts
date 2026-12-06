import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith('.ts') ? [path] : [];
  });
}

describe('Architektur', () => {
  it('das Framework importiert nichts aus einem Spiel', () => {
    const offenders = files('src/core-framework').filter((f) => /from\s+'[^']*\/games\//.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
