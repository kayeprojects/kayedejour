import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function readSqlFiles(): { file: string; content: string }[] {
  const dirs = [ROOT, path.join(ROOT, 'supabase', 'migrations')].filter((d) => fs.existsSync(d));
  return dirs.flatMap((dir) =>
    fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.sql'))
      .map((file) => ({
        file,
        content: fs.readFileSync(path.join(dir, file), 'utf8'),
      })),
  );
}

describe('Supabase SQL schema security invariants', () => {
  const sqlFiles = readSqlFiles();
  const combinedSql = sqlFiles.map((s) => s.content).join('\n');

  it('enables Row Level Security on every created table', () => {
    const createTableRegex = /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?([a-zA-Z_][a-zA-Z0-9_]*)/gi;
    const tables: string[] = [];
    let match: RegExpExecArray | null;
    while ((match = createTableRegex.exec(combinedSql)) !== null) {
      tables.push(match[1].toLowerCase());
    }
    expect(tables.length).toBeGreaterThan(0);

    for (const table of tables) {
      const rlsRegex = new RegExp(
        `alter\\s+table\\s+(?:public\\.)?${table}\\s+enable\\s+row\\s+level\\s+security`,
        'i',
      );
      expect(combinedSql, `Table "${table}" is missing ENABLE ROW LEVEL SECURITY`).toMatch(rlsRegex);
    }
  });

  it('forbids permissive USING (true) or WITH CHECK (true) policies', () => {
    const policyRegex = /create\s+policy\s+"([^"]+)"\s+on\s+([^\s]+)\s+([^;]+);/gi;
    let match: RegExpExecArray | null;
    while ((match = policyRegex.exec(combinedSql)) !== null) {
      const [, policyName, table, body] = match;
      expect(
        body,
        `Policy "${policyName}" on "${table}" uses overly permissive TRUE predicate`,
      ).not.toMatch(/(?:using|with\s+check)\s*\(\s*true\s*\)/i);
    }
  });

  it('requires explicit SET search_path on every SECURITY DEFINER function', () => {
    const fnRegex = /create\s+(?:or\s+replace\s+)?function\s+([^\s(]+)\s*\([^)]*\)[\s\S]*?\$\$[^;]*;/gi;
    let match: RegExpExecArray | null;
    while ((match = fnRegex.exec(combinedSql)) !== null) {
      const [fullFn, fnName] = match;
      if (/security\s+definer/i.test(fullFn)) {
        expect(
          fullFn,
          `SECURITY DEFINER function "${fnName}" must explicitly set search_path`,
        ).toMatch(/set\s+search_path\s*=/i);
      }
    }
  });
});
