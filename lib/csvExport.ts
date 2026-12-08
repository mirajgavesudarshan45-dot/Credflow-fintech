/**
 * Formula-injection-safe CSV serialization and browser download helpers.
 */

export type CsvCellValue = string | number | boolean | null | undefined;

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/**
 * Escapes a single CSV cell per RFC 4180 and neutralizes spreadsheet formula
 * injection prefixes (`=`, `+`, `-`, `@`, tab, CR) with a leading single quote.
 */
export function escapeCsvCell(value: CsvCellValue): string {
  const raw = String(value ?? '');
  const safe = FORMULA_PREFIX.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Builds an RFC 4180 CSV string with formula-safe escaping for every cell.
 */
export function buildCsvString(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<CsvCellValue>>,
): string {
  const lines = [
    headers.map((h) => escapeCsvCell(h)).join(','),
    ...rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(',')),
  ];
  return lines.join('\n');
}

/**
 * Triggers a client-side CSV file download with UTF-8 encoding.
 */
export function downloadCsvFile(
  filename: string,
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<CsvCellValue>>,
): void {
  const csv = buildCsvString(headers, rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
