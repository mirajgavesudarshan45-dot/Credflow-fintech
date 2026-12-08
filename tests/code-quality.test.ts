import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildCsvString, escapeCsvCell } from '../lib/csvExport';
import { buildInitialDemoSandbox } from '../lib/demoSandbox';
import { fnv1aHex, toInvoiceDocId, toSafeDocId } from '../lib/firestoreIds';
import { invoiceSchema } from '../lib/validation';

const ROOT = path.resolve(import.meta.dirname, '..');

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'coverage') {
        continue;
      }
      results.push(...collectTsFiles(full));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

const APP_SOURCE_FILES = [
  ...collectTsFiles(path.join(ROOT, 'src')),
  ...collectTsFiles(path.join(ROOT, 'lib')),
  path.join(ROOT, 'server.ts'),
];

const ENGINE_FILES = collectTsFiles(path.join(ROOT, 'lib', 'engine'));

describe('Static Code-Quality & Security Hygiene Gates', () => {
  it('contains zero explicit TypeScript any escapes across src, lib, and server.ts', () => {
    const violations: string[] = [];
    const anyPattern = /(:\s*any\b|\bas\s+any\b|<any>)/;
    for (const file of APP_SOURCE_FILES) {
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, idx) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
        if (anyPattern.test(line)) {
          violations.push(`${path.relative(ROOT, file)}:${idx + 1}: ${trimmed}`);
        }
      });
    }
    expect(violations).toEqual([]);
  });

  it('contains zero TypeScript suppression directives (@ts-ignore / @ts-expect-error)', () => {
    const violations: string[] = [];
    for (const file of APP_SOURCE_FILES) {
      const content = fs.readFileSync(file, 'utf8');
      if (/@ts-ignore|@ts-expect-error/.test(content)) {
        violations.push(path.relative(ROOT, file));
      }
    }
    expect(violations).toEqual([]);
  });

  it('forbids unsafe DOM injection, blocking browser dialogs, popups, and signInWithRedirect', () => {
    const forbidden = [
      'dangerouslySetInnerHTML',
      '.innerHTML',
      'document.write(',
      'window.alert(',
      'window.confirm(',
      'window.prompt(',
      'window.open(',
      'signInWithRedirect',
    ];
    const violations: string[] = [];
    for (const file of APP_SOURCE_FILES) {
      const content = fs.readFileSync(file, 'utf8');
      for (const token of forbidden) {
        if (content.includes(token)) {
          violations.push(`${path.relative(ROOT, file)} contains "${token}"`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('keeps /lib/engine/* pure with zero React, Firebase, or browser DOM imports', () => {
    const violations: string[] = [];
    const impureImport = /from\s+['"](react|firebase|.*\/firebase)['"]/;
    const browserGlobal = /\b(window|document|localStorage|sessionStorage)\s*\./;
    expect(ENGINE_FILES.length).toBeGreaterThan(0);

    for (const file of ENGINE_FILES) {
      const content = fs.readFileSync(file, 'utf8');
      if (impureImport.test(content)) {
        violations.push(`${path.relative(ROOT, file)} imports React/Firebase`);
      }
      if (browserGlobal.test(content)) {
        violations.push(`${path.relative(ROOT, file)} references browser global`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('contains zero hardcoded third-party secret token patterns in source code', () => {
    const secretPattern = /(AIza[0-9A-Za-z\-_]{35}|sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{30,})/;
    const violations: string[] = [];
    for (const file of APP_SOURCE_FILES) {
      const content = fs.readFileSync(file, 'utf8');
      if (secretPattern.test(content)) {
        violations.push(path.relative(ROOT, file));
      }
    }
    expect(violations).toEqual([]);
  });
});

describe('Pure Firestore Document ID Helpers (lib/firestoreIds.ts)', () => {
  it('produces deterministic 8-char lowercase hex hashes via fnv1aHex', () => {
    const h1 = fnv1aHex('INV/2026/01');
    const h2 = fnv1aHex('INV/2026/01');
    const h3 = fnv1aHex('INV-2026-01');
    expect(h1).toMatch(/^[0-9a-f]{8}$/);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });

  it('maps invoice numbers with slashes, spaces, and Unicode to valid Firestore IDs without collisions', () => {
    const idSlash = toInvoiceDocId('INV/2026/01');
    const idSpace = toInvoiceDocId('INV 2026 01');
    const idUnicode = toInvoiceDocId('बिल/२०२६/००१');
    const idLong = toInvoiceDocId('A'.repeat(250));

    for (const id of [idSlash, idSpace, idUnicode, idLong]) {
      expect(id).toMatch(/^[a-zA-Z0-9_-]{1,120}$/);
    }
    expect(idSlash).not.toBe(idSpace);
    expect(idSlash).toBe(toInvoiceDocId('  INV/2026/01  '));
    expect(idSlash.slice(-8)).toBe(toInvoiceDocId('inv/2026/01').slice(-8));
  });

  it('preserves already-safe IDs and hashes unsafe ones in toSafeDocId', () => {
    expect(toSafeDocId('rem_2026_abc-123', 'rem')).toBe('rem_2026_abc-123');
    const hashed = toSafeDocId('bad/id with spaces', 'ev');
    expect(hashed).toMatch(/^ev_[a-zA-Z0-9_-]+_[0-9a-f]{8}$/);
    expect(hashed.length).toBeLessThanOrEqual(120);
  });
});

describe('Formula-Safe CSV Export Helpers (lib/csvExport.ts)', () => {
  it('neutralizes spreadsheet formula injection prefixes and escapes quotes', () => {
    expect(escapeCsvCell('=CMD|"/C calc"!A0')).toBe('"\'=CMD|""/C calc""!A0"');
    expect(escapeCsvCell('+1+2')).toBe('"\'+1+2"');
    expect(escapeCsvCell('-100')).toBe('"\'-100"');
    expect(escapeCsvCell('@SUM(A1:A5)')).toBe('"\'@SUM(A1:A5)"');
    expect(escapeCsvCell('\t=1')).toBe('"\'\t=1"');
    expect(escapeCsvCell('\r=1')).toBe('"\'\r=1"');
    expect(escapeCsvCell('Apex "Auto", Pvt Ltd')).toBe('"Apex ""Auto"", Pvt Ltd"');
    expect(escapeCsvCell(null)).toBe('""');
    expect(escapeCsvCell(undefined)).toBe('""');
    expect(escapeCsvCell(42000)).toBe('"42000"');
  });

  it('serializes headers and rows into valid RFC 4180 CSV', () => {
    const csv = buildCsvString(
      ['Buyer', 'Amount', 'Note'],
      [
        ['Apex Auto', 50000, 'On time'],
        ['=EVIL()', 1200, 'Quoted "note"'],
      ],
    );
    expect(csv.split('\n')).toEqual([
      '"Buyer","Amount","Note"',
      '"Apex Auto","50000","On time"',
      '"\'=EVIL()","1200","Quoted ""note"""',
    ]);
  });
});

describe('Demo Mode Sandbox Builder (lib/demoSandbox.ts)', () => {
  it('produces schema-valid sample invoices, evidence, and follow-up records', () => {
    const sandbox = buildInitialDemoSandbox('2026-12-07');
    expect(sandbox.invoices.length).toBeGreaterThan(0);
    expect(sandbox.evidence.length).toBeGreaterThan(0);
    expect(sandbox.followUps.length).toBeGreaterThan(0);

    for (const inv of sandbox.invoices) {
      const parsed = invoiceSchema.safeParse(inv);
      expect(parsed.success).toBe(true);
    }
  });
});
