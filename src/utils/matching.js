/**
 * Index-independent, case-insensitive, trimmed row matching utilities.
 * In every Google Sheet, Column A (header in cell A1, e.g. "Branch Church")
 * is the primary key column. Also handles vertically merged Column A cells
 * (e.g., A2:A3 merged for "1 Attendance" and "4 Attendance" rows).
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

export function extractShortYear(yearName = '') {
  const match = String(yearName).match(/(?:^|[^0-9])((?:19|20)\d{2})(?:[^0-9]|$)/);
  return match ? match[1] : String(yearName).trim();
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
 * Forward-fill vertically merged Column A cells (e.g. A2:A3 for "Nellore" across
 * row 2 "1 Attendance" and row 3 "4 Attendance") and drop completely blank rows.
 */
export function normalizeSheetData(rawSheetData = {}) {
  const normalized = {};

  for (const [tabName, rows] of Object.entries(rawSheetData || {})) {
    if (!Array.isArray(rows) || rows.length === 0) {
      normalized[tabName] = [];
      continue;
    }

    const firstColKey = Object.keys(rows[0] || {})[0];
    let lastA1 = '';
    const cleanedRows = [];

    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const values = Object.values(row);
      const hasAnyValue = values.some(
        (v) => v !== null && v !== undefined && String(v).trim() !== ''
      );
      if (!hasAnyValue) continue;

      const copy = { ...row };
      if (firstColKey) {
        const rawA1 = copy[firstColKey];
        if (rawA1 !== null && rawA1 !== undefined && String(rawA1).trim() !== '') {
          lastA1 = String(rawA1).trim();
          copy[firstColKey] = lastA1;
        } else if (lastA1) {
          // Inherit merged Column A value from row above
          copy[firstColKey] = lastA1;
        }
      }

      cleanedRows.push(copy);
    }

    normalized[tabName] = cleanedRows;
  }

  return normalized;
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
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return null;
  const cleaned = str.replace(/,/g, '').replace(/%$/, '').trim();
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/**
 * Check if a cell string is a spreadsheet formula error like #DIV/0!, #N/A, #VALUE!
 */
export function isSheetFormulaError(val) {
  if (typeof val !== 'string') return false;
  return /^#(DIV\/0!|N\/A|VALUE!|REF!|NAME\?|NUM!|NULL!|ERROR!)$/i.test(val.trim());
}

/**
 * Check if a row has any meaningful non-zero numeric data beyond its A1 key & type column.
 */
export function hasRowNumericData(row, keyColumn = '', attTypeCol = '') {
  if (!row || typeof row !== 'object') return false;
  const normKey = normalizeKey(keyColumn);
  const normType = normalizeKey(attTypeCol);
  for (const [k, v] of Object.entries(row)) {
    if (k.startsWith('_')) continue;
    const nk = normalizeKey(k);
    if (nk === normKey || (normType && nk === normType)) continue;
    const n = parseNumber(v);
    if (n !== null && n !== 0) return true;
  }
  return false;
}

/**
 * Format cell value cleanly for display.
 */
export function formatCellValue(val) {
  if (val === null || val === undefined || val === '') return '—';
  if (isSheetFormulaError(val)) return '—';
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
