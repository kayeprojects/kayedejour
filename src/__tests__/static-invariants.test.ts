import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const SRC_DIR = path.join(process.cwd(), 'src');

function collectFiles(dir: string, exts: string[]): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue;
      results.push(...collectFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

describe('Static codebase invariants (enforced instead of prose)', () => {
  const sourceFiles = collectFiles(SRC_DIR, ['.ts', '.tsx']);

  it('contains no hardcoded Supabase service_role keys or JWT secrets in src/', () => {
    const forbidden = [
      /service_role/i,
      /supabase_jwt_secret/i,
      /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]{20,}/,
    ];
    for (const file of sourceFiles) {
      const content = fs.readFileSync(file, 'utf8');
      for (const pattern of forbidden) {
        expect(content, `Potential secret matched ${pattern} in ${file}`).not.toMatch(pattern);
      }
    }
  });

  it('forbids dynamic Tailwind class interpolation (e.g. text-${color}-500)', () => {
    const dynamicTw = /\b(?:text|bg|border|ring|from|to|via|fill|stroke)-\$\{/;
    for (const file of sourceFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(
        content,
        `Dynamic Tailwind class interpolation found in ${file}; use static lookup maps`,
      ).not.toMatch(dynamicTw);
    }
  });

  it('keeps all @import statements before @plugin/@variant/@theme in src/index.css', () => {
    const css = fs.readFileSync(path.join(SRC_DIR, 'index.css'), 'utf8');
    const lines = css.split(/\r?\n/).map((l) => l.trim());
    let seenNonImportDirective = false;
    for (const line of lines) {
      if (!line || line.startsWith('/*') || line.startsWith('*') || line.startsWith('@charset')) {
        continue;
      }
      if (line.startsWith('@import')) {
        expect(
          seenNonImportDirective,
          '@import must appear before @plugin, @variant, @theme, or CSS rules',
        ).toBe(false);
      } else {
        seenNonImportDirective = true;
      }
    }
  });
});
