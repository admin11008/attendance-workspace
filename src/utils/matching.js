/**
 * Index-independent, case-insensitive, trimmed row matching utilities.
 * In every Google Sheet, Column A (header in cell A1) is the primary key column.
 */

export const MONTH_ORDER = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];

const SHORT_MONTH_MAP = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  sept: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

export function normalizeKey(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim().toLowerCase().replace(/\s+/g, ' ');
}

export function sortMonthTabs(tabNames = []) {
  return [...tabNames].sort((a, b) => {
    const idxA = getMonthIndex(a);
    const idxB = getMonthIndex(b);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.localeCompare(b);
  });
}

export function getMonthIndex(tabName) {
  const clean = normalizeKey(tabName);
  const fullIdx = MONTH_ORDER.indexOf(clean);
  if (fullIdx !== -1) return fullIdx;
  if (clean in SHORT_MONTH_MAP) return SHORT_MONTH_MAP[clean];
  for (let i = 0; i < MONTH_ORDER.length; i++) {
    if (
      clean.startsWith(MONTH_ORDER[i]) ||
      clean.startsWith(MONTH_ORDER[i].slice(0, 3) + ' ')
    ) {
      return i;
    }
  }
  return -1;
}

/**
 * Collect all unique column headers across a set of rows while preserving A1-first order.
 */
export function extractColumns(rows = []) {
  const seen = new Set();
  const cols = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    for (const key of Object.keys(row)) {
      const trimmed = key.trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        cols.push(trimmed);
      }
    }
  }
  return cols;
}

/**
 * Cell A1 (the first column in the sheet) is ALWAYS the primary key column by default.
 */
export function detectKeyColumn(columns = []) {
  if (!columns.length) return '';
  return columns[0];
}

/**
 * Safely read a column value from a row using case-insensitive trimmed header matching.
 */
export function getRowValue(row, columnName) {
  if (!row || !columnName) return '';
  if (columnName in row) return row[columnName];
  const target = normalizeKey(columnName);
  for (const k of Object.keys(row)) {
    if (normalizeKey(k) === target) return row[k];
  }
  return '';
}

/**
 * Read the A1 (first column) value from a row even if a month tab has a slightly different A1 header name.
 */
export function getA1Value(row, preferredKeyColumn = '') {
  if (!row || typeof row !== 'object') return '';
  if (preferredKeyColumn) {
    const val = getRowValue(row, preferredKeyColumn);
    if (val !== '' && val !== null && val !== undefined) return val;
  }
  const firstKey = Object.keys(row)[0];
  return firstKey ? row[firstKey] : '';
}

/**
 * Find all records matching a given A1 key value across EVERY month tab in a year sheet,
 * strictly by normalized key value (never by row index).
 */
export function findEntityAcrossMonths(sheetData, keyColumn, rawKeyValue) {
  const targetKey = normalizeKey(rawKeyValue);
  if (!targetKey || !sheetData) return [];

  const orderedTabs = sortMonthTabs(Object.keys(sheetData));
  const timeline = [];

  for (const month of orderedTabs) {
    const rows = sheetData[month] || [];
    const matches = rows.filter(
      (row) => normalizeKey(getA1Value(row, keyColumn)) === targetKey
    );
    timeline.push({
      month,
      found: matches.length > 0,
      records: matches,
    });
  }

  return timeline;
}

/**
 * Search & filter rows by query and optional column filters.
 */
export function filterRows(
  rows,
  searchQuery,
  keyColumn,
  keyOnly = false,
  columnFilters = {}
) {
  const q = normalizeKey(searchQuery);
  const activeFilters = Object.entries(columnFilters).filter(
    ([, val]) => val && val !== 'ALL'
  );

  return rows.filter((row) => {
    for (const [col, expected] of activeFilters) {
      if (normalizeKey(getRowValue(row, col)) !== normalizeKey(expected)) {
        return false;
      }
    }
    if (!q) return true;
    if (keyOnly && keyColumn) {
      return normalizeKey(getA1Value(row, keyColumn)).includes(q);
    }
    return Object.values(row).some((val) => normalizeKey(val).includes(q));
  });
}

/**
 * Parse a numeric or percentage value from a cell (e.g. 24, "92%", "88.5 %", "1,250").
 */
export function parseNumber(val) {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const str = String(val).trim();
  if (!str) return null;
  // Avoid parsing dates like "2026-01-15" as numbers
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return null;
  const cleaned = str.replace(/,/g, '').replace(/%$/, '').trim();
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/**
 * Format cell value cleanly for display.
 */
export function formatCellValue(val) {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (
    typeof val === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(val)
  ) {
    const d = new Date(val);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    }
  }
  return String(val);
}
