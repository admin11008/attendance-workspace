import {
  extractColumns,
  extractShortYear,
  getA1Value,
  getRowValue,
  normalizeKey,
  parseNumber,
  sortMonthTabs,
} from './matching';

/**
 * Detect if the sheet uses the "1 Attendance / 4 Attendance" paired-row model
 * (e.g. Column B header contains "1 attendance" or "4 attendance" with values 1 and 4).
 */
export function detectAttendanceTypeColumn(columns = [], rows = []) {
  for (const col of columns) {
    const low = normalizeKey(col);
    if (
      (low.includes('1') && low.includes('4') && low.includes('attend')) ||
      low === 'attendance type' ||
      low === 'type'
    ) {
      const vals = new Set(
        rows
          .map((r) => normalizeKey(getRowValue(r, col)))
          .filter(Boolean)
      );
      if (vals.size >= 1 && vals.size <= 6) {
        return {
          column: col,
          values: Array.from(vals).sort((a, b) => a.localeCompare(b)),
          isOneFourPair: vals.has('1') && vals.has('4'),
        };
      }
    }
  }
  return null;
}

/**
 * Inspect rows to discover numeric columns, percentage columns, attendance-type column,
 * and filterable categorical columns.
 */
export function analyzeSchema(rows = [], keyColumn = '') {
  const columns = extractColumns(rows);
  const attType = detectAttendanceTypeColumn(columns, rows);
  const numericCols = [];
  const percentCols = [];
  const categoricalCols = [];

  for (const col of columns) {
    const isKey = normalizeKey(col) === normalizeKey(keyColumn);
    const isAttType = attType && normalizeKey(col) === normalizeKey(attType.column);

    if (isAttType) {
      categoricalCols.push({
        column: col,
        values: attType.values,
      });
      continue;
    }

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

  // Prefer "Total" column first for branch attendance sheets, then %, then Present/Count
  const preferredMetric =
    numericCols.find((c) => normalizeKey(c) === 'total') ||
    percentCols[0] ||
    numericCols.find((c) => /total|present|attend|score|count/i.test(c)) ||
    numericCols[0] ||
    '';

  return {
    columns,
    attType,
    numericCols,
    percentCols,
    categoricalCols,
    preferredMetric,
  };
}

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

export function extractRowPercentage(row, percentCols = [], numericCols = []) {
  for (const pc of percentCols) {
    const raw = getRowValue(row, pc);
    let n = parseNumber(raw);
    if (n !== null) {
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
  return null;
}

/**
 * Build monthly summary series (Jan-Dec).
 * When 1 Attendance / 4 Attendance column exists, splits into `att1` and `att4` series!
 */
export function buildMonthlySeries(
  sheetData,
  metricCol,
  percentCols = [],
  attType = null
) {
  const tabs = sortMonthTabs(Object.keys(sheetData || {}));
  return tabs.map((month) => {
    const rows = sheetData[month] || [];
    let sum = 0;
    let count = 0;
    let att1 = 0;
    let att4 = 0;

    for (const row of rows) {
      const mVal = extractMetricValue(row, metricCol, percentCols);
      if (mVal !== null) {
        sum += mVal;
        count += 1;
        if (attType?.isOneFourPair) {
          const tVal = normalizeKey(getRowValue(row, attType.column));
          if (tVal === '1') att1 += mVal;
          else if (tVal === '4') att4 += mVal;
        }
      }
    }

    const regularityPct =
      att1 > 0 ? Number(((att4 / att1) * 100).toFixed(1)) : null;

    return {
      month,
      shortMonth: month.slice(0, 3),
      rows: rows.length,
      sum: Number(sum.toFixed(1)),
      avg: count > 0 ? Number((sum / count).toFixed(1)) : 0,
      att1: Number(att1.toFixed(1)),
      att4: Number(att4.toFixed(1)),
      regularityPct,
    };
  });
}

/**
 * Aggregate by A1 entity (e.g. Branch Church: Nellore, Gudur, etc.).
 * Computes 1 Attendance, 4 Attendance, and 4-Week Regularity % (4 Att / 1 Att * 100)!
 */
export function buildEntityLeaderboard(
  rows = [],
  keyColumn = '',
  metricCol = '',
  percentCols = [],
  numericCols = [],
  attType = null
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
        att1Sum: 0,
        att1Count: 0,
        att4Sum: 0,
        att4Count: 0,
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

      if (attType?.isOneFourPair) {
        const tVal = normalizeKey(getRowValue(row, attType.column));
        if (tVal === '1') {
          bucket.att1Sum += mVal;
          bucket.att1Count += 1;
        } else if (tVal === '4') {
          bucket.att4Sum += mVal;
          bucket.att4Count += 1;
        }
      }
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
    const att1Avg =
      item.att1Count > 0 ? Number((item.att1Sum / item.att1Count).toFixed(1)) : 0;
    const att4Avg =
      item.att4Count > 0 ? Number((item.att4Sum / item.att4Count).toFixed(1)) : 0;

    // 4-Week Regularity % = (4 Attendance / 1 Attendance) * 100
    const regularityPct =
      attType?.isOneFourPair && item.att1Sum > 0
        ? Math.min(100, Number(((item.att4Sum / item.att1Sum) * 100).toFixed(1)))
        : null;

    const avgPct =
      regularityPct !== null
        ? regularityPct
        : item.pctCount > 0
          ? Number((item.pctSum / item.pctCount).toFixed(1))
          : null;

    return {
      ...item,
      avgMetric,
      totalMetric,
      att1Sum: Number(item.att1Sum.toFixed(1)),
      att4Sum: Number(item.att4Sum.toFixed(1)),
      att1Avg,
      att4Avg,
      displayValue: isPctMetric
        ? avgMetric
        : attType?.isOneFourPair && item.att1Sum > 0
          ? item.att1Avg
          : totalMetric,
      avgPct,
    };
  });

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
 * Build demographic or distribution data for the Circle / Donut chart.
 * Automatically detects Adult / Young Adult / Mid & High Sch / Elem & Preschool columns!
 */
export function buildDemographicOrTierDonut(rows = [], numericCols = [], entities = []) {
  const findSum = (pattern) => {
    let total = 0;
    let matched = false;
    for (const col of numericCols) {
      if (pattern.test(col)) {
        matched = true;
        for (const r of rows) {
          const n = parseNumber(getRowValue(r, col));
          if (n !== null) total += n;
        }
      }
    }
    return matched ? Math.round(total) : null;
  };

  const adult = findSum(/^adult\s*\(/i);
  const youngAdult = findSum(/young\s*adult/i);
  const midHigh = findSum(/mid\.?\s*&?\s*high/i);
  const elem = findSum(/elem\.?\s*sch/i);
  const preschool = findSum(/preschool/i);

  const demoSlices = [
    { name: 'Adults', value: adult, color: '#6366f1' },
    { name: 'Young Adults', value: youngAdult, color: '#10b981' },
    { name: 'Mid & High School', value: midHigh, color: '#f59e0b' },
    { name: 'Elem. School', value: elem, color: '#06b6d4' },
    { name: 'Preschoolers', value: preschool, color: '#ec4899' },
  ].filter((s) => s.value !== null && s.value > 0);

  if (demoSlices.length >= 2) {
    return {
      title: 'Demographic Breakdown (Circle)',
      subtitle: 'Attendance share across age groups',
      slices: demoSlices,
    };
  }

  // Fallback to performance tiers or top entities
  const hasPct = entities.some((e) => e.avgPct !== null);
  if (hasPct) {
    const tiers = [
      { name: '90% – 100%', value: 0, color: '#10b981' },
      { name: '75% – 89%', value: 0, color: '#6366f1' },
      { name: '50% – 74%', value: 0, color: '#f59e0b' },
      { name: 'Below 50%', value: 0, color: '#ef4444' },
    ];
    for (const e of entities) {
      const p = e.avgPct ?? 0;
      if (p >= 90) tiers[0].value += 1;
      else if (p >= 75) tiers[1].value += 1;
      else if (p >= 50) tiers[2].value += 1;
      else tiers[3].value += 1;
    }
    return {
      title: 'Attendance Rate Distribution (Circle)',
      subtitle: 'Breakdown by percentage tier',
      slices: tiers.filter((t) => t.value > 0),
    };
  }

  const palette = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#94a3b8'];
  const sorted = [...entities].sort((a, b) => b.displayValue - a.displayValue);
  const top = sorted.slice(0, 5).map((e, i) => ({
    name: e.label,
    value: e.displayValue || e.entries,
    color: palette[i % palette.length],
  }));
  return {
    title: 'Entity Share (Circle)',
    subtitle: 'Top entries by volume',
    slices: top.filter((t) => t.value > 0),
  };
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
 * Build full multi-year analytics for one A1 entity (e.g. "Nellore") across every year (2018-2027).
 */
export function buildMultiYearEntityReport(entityLabel, yearsList = [], allYearsData = {}) {
  const target = normalizeKey(entityLabel);
  const orderedYears = [...yearsList].sort((a, b) =>
    extractShortYear(a.name).localeCompare(extractShortYear(b.name))
  );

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
  const attType = schema.attType;

  const yearlySummaries = [];
  const allMonthNamesSet = new Set();
  const detailedRows = [];

  for (const y of orderedYears) {
    const shortYear = extractShortYear(y.name);
    const sheet = allYearsData[y.id] || {};
    const tabs = sortMonthTabs(Object.keys(sheet));
    let monthsPresent = 0;
    let metricSum = 0;
    let metricCount = 0;
    let att1Sum = 0;
    let att1Months = 0;
    let att4Sum = 0;
    let att4Months = 0;
    let pctSum = 0;
    let pctCount = 0;
    const byMonth = {};

    for (const month of tabs) {
      allMonthNamesSet.add(month);
      const rows = sheet[month] || [];
      const hits = rows.filter((r) => normalizeKey(getA1Value(r)) === target);

      if (hits.length > 0) {
        let mValSum = 0;
        let mValCnt = 0;
        let mAtt1 = 0;
        let mAtt4 = 0;
        let pSum = 0;
        let pCnt = 0;
        let hasNonZeroData = false;

        for (const r of hits) {
          const mv = extractMetricValue(r, metricCol, schema.percentCols);
          if (mv !== null) {
            if (mv > 0) hasNonZeroData = true;
            mValSum += mv;
            mValCnt += 1;
            metricSum += mv;
            metricCount += 1;

            if (attType?.isOneFourPair) {
              const tv = normalizeKey(getRowValue(r, attType.column));
              if (tv === '1') {
                mAtt1 += mv;
                if (mv > 0) {
                  att1Sum += mv;
                  att1Months += 1;
                }
              } else if (tv === '4') {
                mAtt4 += mv;
                if (mv > 0) {
                  att4Sum += mv;
                  att4Months += 1;
                }
              }
            }
          }
          const pv = extractRowPercentage(r, schema.percentCols, schema.numericCols);
          if (pv !== null) {
            pSum += pv;
            pCnt += 1;
            pctSum += pv;
            pctCount += 1;
          }
          detailedRows.push({
            _year: shortYear,
            _month: month,
            ...r,
          });
        }

        if (hasNonZeroData || !metricCol) {
          monthsPresent += 1;
        }

        const monthRegPct =
          attType?.isOneFourPair && mAtt1 > 0
            ? Number(((mAtt4 / mAtt1) * 100).toFixed(1))
            : null;

        byMonth[month] = {
          value:
            attType?.isOneFourPair && mAtt1 > 0
              ? Number(mAtt1.toFixed(1))
              : mValCnt > 0
                ? Number((isPctMetric ? mValSum / mValCnt : mValSum).toFixed(1))
                : hits.length,
          att1: Number(mAtt1.toFixed(1)),
          att4: Number(mAtt4.toFixed(1)),
          pct: monthRegPct !== null ? monthRegPct : pCnt > 0 ? Number((pSum / pCnt).toFixed(1)) : null,
          count: hits.length,
        };
      }
    }

    const att1Avg = att1Months > 0 ? Number((att1Sum / att1Months).toFixed(1)) : 0;
    const att4Avg = att4Months > 0 ? Number((att4Sum / att4Months).toFixed(1)) : 0;
    const regularityPct =
      attType?.isOneFourPair && att1Sum > 0
        ? Math.min(100, Number(((att4Sum / att1Sum) * 100).toFixed(1)))
        : null;

    yearlySummaries.push({
      yearId: y.id,
      year: shortYear,
      fullYearName: y.name,
      totalTabs: tabs.length,
      monthsPresent,
      coveragePct: tabs.length > 0 ? Math.round((monthsPresent / tabs.length) * 100) : 0,
      metricTotal: Number(metricSum.toFixed(1)),
      metricAvg: metricCount > 0 ? Number((metricSum / metricCount).toFixed(1)) : 0,
      att1Avg,
      att4Avg,
      att1Sum: Number(att1Sum.toFixed(1)),
      att4Sum: Number(att4Sum.toFixed(1)),
      avgPct:
        regularityPct !== null
          ? regularityPct
          : pctCount > 0
            ? Number((pctSum / pctCount).toFixed(1))
            : null,
      byMonth,
    });
  }

  const orderedMonths = sortMonthTabs(Array.from(allMonthNamesSet));
  const multiYearMonthlySeries = orderedMonths.map((month) => {
    const point = { month, shortMonth: month.slice(0, 3) };
    for (const ys of yearlySummaries) {
      const cell = ys.byMonth[month];
      point[ys.year] = cell
        ? attType?.isOneFourPair
          ? cell.att1 > 0
            ? cell.att1
            : null
          : cell.pct !== null
            ? cell.pct
            : cell.value
        : null;
    }
    return point;
  });

  return {
    entityLabel,
    schema,
    metricCol,
    isPctMetric,
    attType,
    yearlySummaries,
    multiYearMonthlySeries,
    detailedRows,
  };
}
