import {
  extractColumns,
  getA1Value,
  getRowValue,
  normalizeKey,
  parseNumber,
  sortMonthTabs,
} from './matching';

/**
 * Inspect rows to discover numeric columns, percentage columns, and filterable categorical columns.
 */
export function analyzeSchema(rows = [], keyColumn = '') {
  const columns = extractColumns(rows);
  const numericCols = [];
  const percentCols = [];
  const categoricalCols = [];

  for (const col of columns) {
    let numCount = 0;
    let pctHintCount = 0;
    let nonEmpty = 0;
    const distinct = new Map();

    for (const row of rows) {
      const raw = getRowValue(row, col);
      if (raw === '' || raw === null || raw === undefined) continue;
      nonEmpty += 1;
      const str = String(raw).trim();
      if (str.endsWith('%')) pctHintCount += 1;
      const parsed = parseNumber(raw);
      if (parsed !== null) {
        numCount += 1;
      } else {
        const norm = normalizeKey(str);
        if (norm && !distinct.has(norm)) distinct.set(norm, str);
      }
    }

    if (nonEmpty === 0) continue;
    const colLower = normalizeKey(col);
    const isKey = normalizeKey(col) === normalizeKey(keyColumn);

    if (numCount / nonEmpty >= 0.6 && !isKey) {
      numericCols.push(col);
      if (
        pctHintCount / nonEmpty >= 0.4 ||
        colLower.includes('%') ||
        colLower.includes('percent') ||
        colLower.includes('pct') ||
        colLower.includes('rate')
      ) {
        percentCols.push(col);
      }
    } else if (!isKey && distinct.size >= 2 && distinct.size <= 25) {
      categoricalCols.push({
        column: col,
        values: Array.from(distinct.values()).sort((a, b) => a.localeCompare(b)),
      });
    }
  }

  // Pick the best default metric: prefer a percentage column, else "Present" / "Attendance" / "Total", else first numeric
  const preferredMetric =
    percentCols[0] ||
    numericCols.find((c) => /present|attend|total|score|count/i.test(c)) ||
    numericCols[0] ||
    '';

  return {
    columns,
    numericCols,
    percentCols,
    categoricalCols,
    preferredMetric,
  };
}

/**
 * Compute a row's attendance percentage if possible:
 * 1) Direct percentage column (e.g. "Attendance %")
 * 2) Computed from Present / Working Days (or Present / Total)
 * 3) Otherwise null
 */
export function extractRowPercentage(row, percentCols = [], numericCols = []) {
  for (const pc of percentCols) {
    const raw = getRowValue(row, pc);
    let n = parseNumber(raw);
    if (n !== null) {
      // Handle Google Sheets decimal percentages like 0.92 -> 92
      if (typeof raw === 'number' && n > 0 && n <= 1) n = n * 100;
      return Math.max(0, Math.min(100, Number(n.toFixed(1))));
    }
  }

  const presentCol = numericCols.find((c) => /^present|attended/i.test(c.trim()));
  const totalCol = numericCols.find((c) =>
    /working|total\s*days|days|max|target/i.test(c.trim())
  );
  if (presentCol && totalCol) {
    const p = parseNumber(getRowValue(row, presentCol));
    const t = parseNumber(getRowValue(row, totalCol));
    if (p !== null && t !== null && t > 0) {
      return Math.max(0, Math.min(100, Number(((p / t) * 100).toFixed(1))));
    }
  }

  // Check if row has Present + Absent (+ Leave)
  const absentCol = numericCols.find((c) => /^absent/i.test(c.trim()));
  if (presentCol && absentCol) {
    const p = parseNumber(getRowValue(row, presentCol)) || 0;
    const a = parseNumber(getRowValue(row, absentCol)) || 0;
    const leaveCol = numericCols.find((c) => /^leave/i.test(c.trim()));
    const l = leaveCol ? parseNumber(getRowValue(row, leaveCol)) || 0 : 0;
    const denom = p + a + l;
    if (denom > 0) {
      return Math.max(0, Math.min(100, Number(((p / denom) * 100).toFixed(1))));
    }
  }

  return null;
}

/**
 * Extract a normalized numeric metric from a row (handling 0..1 decimal percentages).
 */
export function extractMetricValue(row, metricCol, percentCols = []) {
  if (!metricCol) return null;
  const raw = getRowValue(row, metricCol);
  let n = parseNumber(raw);
  if (n === null) return null;
  if (
    percentCols.includes(metricCol) &&
    typeof raw === 'number' &&
    n > 0 &&
    n <= 1
  ) {
    n = n * 100;
  }
  return Number(n.toFixed(2));
}

/**
 * Build monthly summary points (Jan-Dec) for charts.
 */
export function buildMonthlySeries(sheetData, metricCol, percentCols = [], numericCols = []) {
  const tabs = sortMonthTabs(Object.keys(sheetData || {}));
  return tabs.map((month) => {
    const rows = sheetData[month] || [];
    let sum = 0;
    let count = 0;
    let pctSum = 0;
    let pctCount = 0;

    for (const row of rows) {
      const mVal = extractMetricValue(row, metricCol, percentCols);
      if (mVal !== null) {
        sum += mVal;
        count += 1;
      }
      const pVal = extractRowPercentage(row, percentCols, numericCols);
      if (pVal !== null) {
        pctSum += pVal;
        pctCount += 1;
      }
    }

    return {
      month,
      shortMonth: month.slice(0, 3),
      rows: rows.length,
      sum: Number(sum.toFixed(1)),
      avg: count > 0 ? Number((sum / count).toFixed(1)) : 0,
      avgPct: pctCount > 0 ? Number((pctSum / pctCount).toFixed(1)) : null,
    };
  });
}

/**
 * Aggregate by A1 entity across a list of rows (single month or all months in a year).
 */
export function buildEntityLeaderboard(
  rows = [],
  keyColumn = '',
  metricCol = '',
  percentCols = [],
  numericCols = []
) {
  const map = new Map();

  for (const row of rows) {
    const rawKey = getA1Value(row, keyColumn);
    const norm = normalizeKey(rawKey);
    if (!norm) continue;

    if (!map.has(norm)) {
      map.set(norm, {
        key: norm,
        label: String(rawKey).trim(),
        entries: 0,
        metricSum: 0,
        metricCount: 0,
        pctSum: 0,
        pctCount: 0,
      });
    }

    const bucket = map.get(norm);
    bucket.entries += 1;

    const mVal = extractMetricValue(row, metricCol, percentCols);
    if (mVal !== null) {
      bucket.metricSum += mVal;
      bucket.metricCount += 1;
    }

    const pVal = extractRowPercentage(row, percentCols, numericCols);
    if (pVal !== null) {
      bucket.pctSum += pVal;
      bucket.pctCount += 1;
    }
  }

  const isPctMetric = percentCols.includes(metricCol);
  const list = Array.from(map.values()).map((item) => {
    const avgMetric =
      item.metricCount > 0
        ? Number((item.metricSum / item.metricCount).toFixed(1))
        : 0;
    const totalMetric = Number(item.metricSum.toFixed(1));
    const avgPct =
      item.pctCount > 0 ? Number((item.pctSum / item.pctCount).toFixed(1)) : null;

    return {
      ...item,
      avgMetric,
      totalMetric,
      displayValue: isPctMetric ? avgMetric : totalMetric,
      avgPct,
    };
  });

  // Compute share percentage if no direct attendance % exists
  const grandTotal = list.reduce((acc, x) => acc + Math.max(0, x.displayValue), 0);
  return list.map((item) => ({
    ...item,
    sharePct:
      grandTotal > 0
        ? Number(((Math.max(0, item.displayValue) / grandTotal) * 100).toFixed(1))
        : 0,
  }));
}

/**
 * Build performance tier buckets for the Circle / Donut chart.
 */
export function buildDistributionBuckets(entities = []) {
  const hasPct = entities.some((e) => e.avgPct !== null);
  if (hasPct) {
    const tiers = [
      { name: '90% – 100% (Excellent)', value: 0, color: '#10b981' },
      { name: '75% – 89% (Good)', value: 0, color: '#6366f1' },
      { name: '50% – 74% (Average)', value: 0, color: '#f59e0b' },
      { name: 'Below 50% (Attention)', value: 0, color: '#ef4444' },
    ];
    for (const e of entities) {
      const p = e.avgPct ?? 0;
      if (p >= 90) tiers[0].value += 1;
      else if (p >= 75) tiers[1].value += 1;
      else if (p >= 50) tiers[2].value += 1;
      else tiers[3].value += 1;
    }
    return tiers.filter((t) => t.value > 0);
  }

  // Fallback: top 5 entities + Others by numeric value
  const palette = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#94a3b8'];
  const sorted = [...entities].sort((a, b) => b.displayValue - a.displayValue);
  const top = sorted.slice(0, 5).map((e, i) => ({
    name: e.label,
    value: e.displayValue || e.entries,
    color: palette[i % palette.length],
  }));
  const rest = sorted.slice(5);
  if (rest.length > 0) {
    const restSum = rest.reduce((acc, e) => acc + (e.displayValue || e.entries), 0);
    top.push({ name: `Others (${rest.length})`, value: Number(restSum.toFixed(1)), color: palette[5] });
  }
  return top.filter((t) => t.value > 0);
}

/**
 * Collect every unique A1 entity name across ALL loaded years of a management.
 */
export function collectAllEntitiesAcrossYears(allYearsData = {}) {
  const map = new Map();
  for (const yearSheet of Object.values(allYearsData)) {
    if (!yearSheet) continue;
    for (const rows of Object.values(yearSheet)) {
      for (const row of rows || []) {
        const raw = getA1Value(row);
        const norm = normalizeKey(raw);
        if (norm && !map.has(norm)) {
          map.set(norm, String(raw).trim());
        }
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
}

/**
 * Build full multi-year analytics for one A1 entity (e.g. "Nellore") across every year.
 */
export function buildMultiYearEntityReport(entityLabel, yearsList = [], allYearsData = {}) {
  const target = normalizeKey(entityLabel);
  const orderedYears = [...yearsList].sort((a, b) => a.name.localeCompare(b.name));

  // Gather all rows for this entity to inspect schema
  const allMatchedRows = [];
  for (const y of orderedYears) {
    const sheet = allYearsData[y.id];
    if (!sheet) continue;
    for (const rows of Object.values(sheet)) {
      for (const row of rows || []) {
        if (normalizeKey(getA1Value(row)) === target) {
          allMatchedRows.push(row);
        }
      }
    }
  }

  const schema = analyzeSchema(allMatchedRows, extractColumns(allMatchedRows)[0] || '');
  const metricCol = schema.preferredMetric;
  const isPctMetric = schema.percentCols.includes(metricCol);

  const yearlySummaries = [];
  const allMonthNamesSet = new Set();
  const detailedRows = [];

  for (const y of orderedYears) {
    const sheet = allYearsData[y.id] || {};
    const tabs = sortMonthTabs(Object.keys(sheet));
    let monthsPresent = 0;
    let metricSum = 0;
    let metricCount = 0;
    let pctSum = 0;
    let pctCount = 0;
    const byMonth = {};

    for (const month of tabs) {
      allMonthNamesSet.add(month);
      const rows = sheet[month] || [];
      const hits = rows.filter((r) => normalizeKey(getA1Value(r)) === target);

      if (hits.length > 0) {
        monthsPresent += 1;
        let mValSum = 0;
        let mValCnt = 0;
        let pSum = 0;
        let pCnt = 0;

        for (const r of hits) {
          const mv = extractMetricValue(r, metricCol, schema.percentCols);
          if (mv !== null) {
            mValSum += mv;
            mValCnt += 1;
            metricSum += mv;
            metricCount += 1;
          }
          const pv = extractRowPercentage(r, schema.percentCols, schema.numericCols);
          if (pv !== null) {
            pSum += pv;
            pCnt += 1;
            pctSum += pv;
            pctCount += 1;
          }
          detailedRows.push({
            _year: y.name,
            _month: month,
            _pct: pv,
            ...r,
          });
        }

        byMonth[month] = {
          value: mValCnt > 0 ? Number((isPctMetric ? mValSum / mValCnt : mValSum).toFixed(1)) : hits.length,
          pct: pCnt > 0 ? Number((pSum / pCnt).toFixed(1)) : null,
          count: hits.length,
        };
      }
    }

    yearlySummaries.push({
      yearId: y.id,
      year: y.name,
      totalTabs: tabs.length,
      monthsPresent,
      coveragePct: tabs.length > 0 ? Math.round((monthsPresent / tabs.length) * 100) : 0,
      metricTotal: Number(metricSum.toFixed(1)),
      metricAvg: metricCount > 0 ? Number((metricSum / metricCount).toFixed(1)) : 0,
      avgPct: pctCount > 0 ? Number((pctSum / pctCount).toFixed(1)) : null,
      byMonth,
    });
  }

  // Build Month × Year series for Multi-Year Line Graph
  const orderedMonths = sortMonthTabs(Array.from(allMonthNamesSet));
  const multiYearMonthlySeries = orderedMonths.map((month) => {
    const point = { month, shortMonth: month.slice(0, 3) };
    for (const ys of yearlySummaries) {
      const cell = ys.byMonth[month];
      point[ys.year] = cell ? (cell.pct !== null ? cell.pct : cell.value) : null;
    }
    return point;
  });

  return {
    entityLabel,
    schema,
    metricCol,
    isPctMetric,
    yearlySummaries,
    multiYearMonthlySeries,
    detailedRows,
  };
}
