import { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  ReferenceLine,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  ArrowLeftRight,
  TrendingUp,
  TrendingDown,
  Search,
  ArrowUpDown,
  Loader2,
  Calendar,
  Filter,
  Download,
  Copy,
  Check,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  extractShortYear,
  getA1Value,
  getRowValue,
  hasRowNumericData,
  normalizeKey,
  sortMonthTabs,
} from '../utils/matching';
import { analyzeSchema, extractMetricValue } from '../utils/analytics';

function findLatestNonEmptyMonth(yearSheet, keyColumn) {
  const tabs = sortMonthTabs(Object.keys(yearSheet || {}));
  for (let i = tabs.length - 1; i >= 0; i--) {
    const rows = yearSheet[tabs[i]] || [];
    if (rows.some((r) => hasRowNumericData(r, keyColumn))) {
      return tabs[i];
    }
  }
  return tabs[0] || '';
}

function yearHasAnyData(yearSheet, keyColumn) {
  for (const rows of Object.values(yearSheet || {})) {
    if (Array.isArray(rows) && rows.some((r) => hasRowNumericData(r, keyColumn))) {
      return true;
    }
  }
  return false;
}

export default function PeriodCompare({
  managementName,
  years,
  allYearsData,
  loadingAllYears,
  keyColumn,
}) {
  const orderedYears = useMemo(
    () =>
      [...years].sort((a, b) =>
        extractShortYear(b.name).localeCompare(extractShortYear(a.name))
      ),
    [years]
  );

  const [yearAId, setYearAId] = useState('');
  const [monthA, setMonthA] = useState('');
  const [yearBId, setYearBId] = useState('');
  const [monthB, setMonthB] = useState('');

  const [attTypeFilter, setAttTypeFilter] = useState('1');
  const [selectedMetric, setSelectedMetric] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortState, setSortState] = useState({ col: 'valA', dir: 'desc' });
  const [chartView, setChartView] = useState('grouped'); // 'grouped' | 'delta'
  const [copiedSummary, setCopiedSummary] = useState(false);

  // Smart auto-init: pick latest year WITH real data + its latest non-empty month vs previous year same month!
  useEffect(() => {
    if (!orderedYears.length) return;
    if (yearAId && orderedYears.some((y) => y.id === yearAId)) return;

    const activeYears = orderedYears.filter((y) =>
      yearHasAnyData(allYearsData[y.id], keyColumn)
    );
    const pool = activeYears.length ? activeYears : orderedYears;
    const bestA = pool[0];
    const bestB = pool[1] || orderedYears[1] || bestA;

    if (bestA) {
      setYearAId(bestA.id);
      const latestM = findLatestNonEmptyMonth(allYearsData[bestA.id], keyColumn);
      if (latestM) setMonthA(latestM);

      if (bestB) {
        setYearBId(bestB.id);
        const monthsOfB = sortMonthTabs(Object.keys(allYearsData[bestB.id] || {}));
        if (latestM && monthsOfB.includes(latestM)) {
          setMonthB(latestM);
        } else {
          setMonthB(findLatestNonEmptyMonth(allYearsData[bestB.id], keyColumn) || 'ALL');
        }
      }
    }
  }, [orderedYears, allYearsData, yearAId, keyColumn]);

  const monthsA = useMemo(
    () => sortMonthTabs(Object.keys(allYearsData[yearAId] || {})),
    [allYearsData, yearAId]
  );
  const monthsB = useMemo(
    () => sortMonthTabs(Object.keys(allYearsData[yearBId] || {})),
    [allYearsData, yearBId]
  );

  useEffect(() => {
    if (monthsA.length && monthA !== 'ALL' && !monthsA.includes(monthA)) {
      setMonthA(findLatestNonEmptyMonth(allYearsData[yearAId], keyColumn) || monthsA[0]);
    }
  }, [monthsA, monthA, allYearsData, yearAId, keyColumn]);

  useEffect(() => {
    if (monthsB.length && monthB !== 'ALL' && !monthsB.includes(monthB)) {
      if (monthA && monthsB.includes(monthA)) {
        setMonthB(monthA);
      } else {
        setMonthB(findLatestNonEmptyMonth(allYearsData[yearBId], keyColumn) || monthsB[0]);
      }
    }
  }, [monthsB, monthB, monthA, allYearsData, yearBId, keyColumn]);

  const rowsA = useMemo(() => {
    const sheet = allYearsData[yearAId] || {};
    if (monthA === 'ALL') {
      return Object.values(sheet).flat();
    }
    return sheet[monthA] || [];
  }, [allYearsData, yearAId, monthA]);

  const rowsB = useMemo(() => {
    const sheet = allYearsData[yearBId] || {};
    if (monthB === 'ALL') {
      return Object.values(sheet).flat();
    }
    return sheet[monthB] || [];
  }, [allYearsData, yearBId, monthB]);

  const schema = useMemo(
    () => analyzeSchema([...rowsA, ...rowsB], keyColumn),
    [rowsA, rowsB, keyColumn]
  );

  const isOneFour = Boolean(schema.attType?.isOneFourPair);
  const activeMetric =
    selectedMetric && schema.numericCols.includes(selectedMetric)
      ? selectedMetric
      : schema.preferredMetric;

  const yearALabel = extractShortYear(
    orderedYears.find((y) => y.id === yearAId)?.name || ''
  );
  const yearBLabel = extractShortYear(
    orderedYears.find((y) => y.id === yearBId)?.name || ''
  );
  const labelA = `${yearALabel} ${monthA === 'ALL' ? 'Full Year' : monthA}`.trim() || 'Period A';
  const labelB = `${yearBLabel} ${monthB === 'ALL' ? 'Full Year' : monthB}`.trim() || 'Period B';

  const comparisonRows = useMemo(() => {
    const map = new Map();

    const ingest = (rows, slot) => {
      for (const row of rows) {
        if (isOneFour && attTypeFilter !== 'ALL') {
          const tv = normalizeKey(getRowValue(row, schema.attType.column));
          if (tv !== normalizeKey(attTypeFilter)) continue;
        }
        const rawKey = getA1Value(row, keyColumn);
        const norm = normalizeKey(rawKey);
        if (!norm) continue;

        if (!map.has(norm)) {
          map.set(norm, {
            key: norm,
            label: String(rawKey).trim(),
            valA: 0,
            valB: 0,
          });
        }
        const mv = extractMetricValue(row, activeMetric, schema.percentCols);
        if (mv !== null) {
          map.get(norm)[slot] += mv;
        }
      }
    };

    ingest(rowsA, 'valA');
    ingest(rowsB, 'valB');

    return Array.from(map.values()).map((item) => {
      const valA = Number(item.valA.toFixed(1));
      const valB = Number(item.valB.toFixed(1));
      const diff = Number((valA - valB).toFixed(1));
      const pctChange =
        valB > 0
          ? Number((((valA - valB) / valB) * 100).toFixed(1))
          : valA > 0
            ? 100
            : 0;
      return { ...item, valA, valB, diff, pctChange };
    });
  }, [rowsA, rowsB, isOneFour, attTypeFilter, schema, keyColumn, activeMetric]);

  const filteredRows = useMemo(() => {
    const q = normalizeKey(searchQuery);
    const list = q
      ? comparisonRows.filter((r) => normalizeKey(r.label).includes(q))
      : comparisonRows;

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortState.col === 'label') {
        cmp = a.label.localeCompare(b.label);
      } else {
        cmp = (a[sortState.col] ?? 0) - (b[sortState.col] ?? 0);
      }
      return sortState.dir === 'asc' ? cmp : -cmp;
    });
  }, [comparisonRows, searchQuery, sortState]);

  const totals = useMemo(() => {
    const sumA = Number(
      filteredRows.reduce((acc, r) => acc + r.valA, 0).toFixed(1)
    );
    const sumB = Number(
      filteredRows.reduce((acc, r) => acc + r.valB, 0).toFixed(1)
    );
    const diff = Number((sumA - sumB).toFixed(1));
    const pct =
      sumB > 0 ? Number((((sumA - sumB) / sumB) * 100).toFixed(1)) : sumA > 0 ? 100 : 0;

    let grew = 0;
    let dropped = 0;
    let flat = 0;
    let topGainer = null;
    let topDropper = null;

    for (const r of filteredRows) {
      if (r.diff > 0) {
        grew += 1;
        if (!topGainer || r.diff > topGainer.diff) topGainer = r;
      } else if (r.diff < 0) {
        dropped += 1;
        if (!topDropper || r.diff < topDropper.diff) topDropper = r;
      } else {
        flat += 1;
      }
    }

    return { sumA, sumB, diff, pct, grew, dropped, flat, topGainer, topDropper };
  }, [filteredRows]);

  function applyPreset(preset) {
    const activeYears = orderedYears.filter((y) =>
      yearHasAnyData(allYearsData[y.id], keyColumn)
    );
    const pool = activeYears.length ? activeYears : orderedYears;
    if (!pool.length) return;
    const latestY = pool[0];
    const prevY = pool[1] || latestY;

    if (preset === 'full_yoy') {
      setYearAId(latestY.id);
      setMonthA('ALL');
      setYearBId(prevY.id);
      setMonthB('ALL');
      return;
    }

    const latestM = findLatestNonEmptyMonth(allYearsData[latestY.id], keyColumn);
    if (preset === 'month_yoy') {
      setYearAId(latestY.id);
      setMonthA(latestM || 'ALL');
      setYearBId(prevY.id);
      const bTabs = sortMonthTabs(Object.keys(allYearsData[prevY.id] || {}));
      setMonthB(latestM && bTabs.includes(latestM) ? latestM : 'ALL');
      return;
    }

    if (preset === 'mom') {
      const aTabs = sortMonthTabs(Object.keys(allYearsData[latestY.id] || {}));
      const idx = aTabs.indexOf(latestM);
      setYearAId(latestY.id);
      setMonthA(latestM || aTabs[0] || '');
      if (idx > 0) {
        setYearBId(latestY.id);
        setMonthB(aTabs[idx - 1]);
      } else {
        setYearBId(prevY.id);
        setMonthB(findLatestNonEmptyMonth(allYearsData[prevY.id], keyColumn) || 'ALL');
      }
    }
  }

  function handleSwap() {
    setYearAId(yearBId);
    setMonthA(monthB);
    setYearBId(yearAId);
    setMonthB(monthA);
  }

  function toggleSort(col) {
    setSortState((prev) =>
      prev.col === col
        ? { col, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { col, dir: 'desc' }
    );
  }

  function handleExportCsv() {
    if (!filteredRows.length) return;
    const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = [keyColumn || 'Branch Church', labelA, labelB, 'Difference', 'Change %'];
    const lines = [
      headers.map(escape).join(','),
      ...filteredRows.map((r) =>
        [r.label, r.valA, r.valB, r.diff, `${r.pctChange}%`].map(escape).join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${managementName || 'compare'}_${labelA}_vs_${labelB}.csv`.replace(/\s+/g, '_');
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleCopySummary() {
    const lines = [
      `🔄 *${managementName} Comparison: ${labelA} vs ${labelB}*`,
      `• ${labelA}: *${totals.sumA.toLocaleString()}*`,
      `• ${labelB}: *${totals.sumB.toLocaleString()}*`,
      `• Net Change: *${totals.diff >= 0 ? '+' : ''}${totals.diff}* (${totals.pct >= 0 ? '+' : ''}${totals.pct}%)`,
      `• Branches: ${totals.grew} grew 📈 · ${totals.dropped} dropped 📉 · ${totals.flat} flat`,
      totals.topGainer
        ? `• Top Gainer: *${totals.topGainer.label}* (+${totals.topGainer.diff} / +${totals.topGainer.pctChange}%)`
        : '',
      totals.topDropper
        ? `• Needs Attention: *${totals.topDropper.label}* (${totals.topDropper.diff} / ${totals.topDropper.pctChange}%)`
        : '',
    ].filter(Boolean);
    const text = lines.join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      window.prompt('Copy comparison summary:', text);
    }
  }

  if (loadingAllYears) {
    return (
      <div className="empty-state chart-card">
        <Loader2 size={28} className="spin" />
        <h3>Loading All Years for Comparison...</h3>
        <p>Fetching year sheets for {managementName} so you can compare any Year &amp; Month.</p>
      </div>
    );
  }

  return (
    <div className="dashboard-container">
      {/* Quick 1-Tap Comparison Presets */}
      <div className="presets-bar">
        <span className="insights-title">
          <Zap size={14} />
          Quick Compare
        </span>
        <div className="presets-chips">
          <button
            type="button"
            className="preset-pill"
            onClick={() => applyPreset('month_yoy')}
          >
            Latest Month YoY
          </button>
          <button
            type="button"
            className="preset-pill"
            onClick={() => applyPreset('full_yoy')}
          >
            Full Year vs Last Year
          </button>
          <button
            type="button"
            className="preset-pill"
            onClick={() => applyPreset('mom')}
          >
            Latest vs Previous Month
          </button>
        </div>
      </div>

      {/* Period A vs Period B Picker */}
      <div className="compare-picker-card">
        <div className="compare-slot compare-slot-a">
          <span className="slot-badge slot-a">Period A</span>
          <div className="slot-selects">
            <select
              aria-label="Period A Year"
              value={yearAId}
              onChange={(e) => setYearAId(e.target.value)}
            >
              {orderedYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {extractShortYear(y.name)}
                </option>
              ))}
            </select>
            <select
              aria-label="Period A Month"
              value={monthA}
              onChange={(e) => {
                setMonthA(e.target.value);
                if (e.target.value === 'ALL' || monthsB.includes(e.target.value)) {
                  setMonthB(e.target.value);
                }
              }}
            >
              <option value="ALL">Full Year (All Months)</option>
              {monthsA.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="button"
          className="icon-btn swap-btn"
          onClick={handleSwap}
          title="Swap Period A and Period B"
        >
          <ArrowLeftRight size={17} />
        </button>

        <div className="compare-slot compare-slot-b">
          <span className="slot-badge slot-b">Period B</span>
          <div className="slot-selects">
            <select
              aria-label="Period B Year"
              value={yearBId}
              onChange={(e) => setYearBId(e.target.value)}
            >
              {orderedYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {extractShortYear(y.name)}
                </option>
              ))}
            </select>
            <select
              aria-label="Period B Month"
              value={monthB}
              onChange={(e) => setMonthB(e.target.value)}
            >
              <option value="ALL">Full Year (All Months)</option>
              {monthsB.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Filter & Export Toolbar */}
      <div className="dash-filter-bar">
        <div className="search-box">
          <Search size={15} className="search-icon" />
          <input
            type="text"
            placeholder={`Search ${keyColumn || 'Branch Church'}...`}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="dash-filter-controls">
          {isOneFour && (
            <div className="filter-pill">
              <Filter size={13} />
              <span>Type:</span>
              <select
                value={attTypeFilter}
                onChange={(e) => setAttTypeFilter(e.target.value)}
              >
                <option value="1">1 Attendance</option>
                <option value="4">4 Attendance</option>
                <option value="ALL">Combined (1 + 4)</option>
              </select>
            </div>
          )}

          {schema.numericCols.length > 0 && (
            <div className="filter-pill">
              <Calendar size={13} />
              <span>Metric:</span>
              <select
                value={activeMetric}
                onChange={(e) => setSelectedMetric(e.target.value)}
              >
                {schema.numericCols.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            className="btn btn-secondary btn-compact"
            onClick={handleCopySummary}
            title="Copy comparison summary for WhatsApp"
          >
            {copiedSummary ? <Check size={14} /> : <Copy size={14} />}
            <span>{copiedSummary ? 'Copied!' : 'Summary'}</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-compact"
            onClick={handleExportCsv}
            disabled={!filteredRows.length}
            title="Export comparison table to CSV"
          >
            <Download size={14} />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Win / Loss & Top Gainer Insights */}
      {filteredRows.length > 0 && (
        <div className="insights-ribbon">
          <span className="insights-title">
            <Sparkles size={14} />
            Compare Insights
          </span>
          <div className="insights-chips">
            <span className="insight-chip chip-emerald">
              📈 <strong>{totals.grew}</strong> Grew
            </span>
            <span className="insight-chip chip-amber">
              📉 <strong>{totals.dropped}</strong> Dropped
            </span>
            {totals.topGainer && (
              <span className="insight-chip chip-indigo">
                Top Gainer: <strong>{totals.topGainer.label}</strong> (+{totals.topGainer.diff})
              </span>
            )}
            {totals.topDropper && (
              <span className="insight-chip chip-pink">
                Biggest Drop: <strong>{totals.topDropper.label}</strong> ({totals.topDropper.diff})
              </span>
            )}
          </div>
        </div>
      )}

      {/* Comparison KPI Cards */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-content">
            <span className="kpi-label">{labelA} ({activeMetric || 'Total'})</span>
            <strong className="kpi-value">{totals.sumA.toLocaleString()}</strong>
            <span className="kpi-sub">Period A Total</span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-content">
            <span className="kpi-label">{labelB} ({activeMetric || 'Total'})</span>
            <strong className="kpi-value">{totals.sumB.toLocaleString()}</strong>
            <span className="kpi-sub">Period B Total</span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-content">
            <span className="kpi-label">Net Difference</span>
            <strong
              className="kpi-value"
              style={{ color: totals.diff >= 0 ? '#10b981' : '#ef4444' }}
            >
              {totals.diff >= 0 ? `+${totals.diff}` : totals.diff}
            </strong>
            <span className="kpi-sub">{labelA} vs {labelB}</span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-content">
            <span className="kpi-label">Growth %</span>
            <strong
              className="kpi-value"
              style={{
                color: totals.pct >= 0 ? '#10b981' : '#ef4444',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              {totals.pct >= 0 ? <TrendingUp size={20} /> : <TrendingDown size={20} />}
              {totals.pct >= 0 ? `+${totals.pct}%` : `${totals.pct}%`}
            </strong>
            <span className="kpi-sub">Percentage change</span>
          </div>
        </div>
      </div>

      {/* Comparison Graph with Side-by-Side vs Net Change Switcher */}
      <div className="chart-card">
        <div className="chart-card-head">
          <div>
            <h3>
              {labelA} vs {labelB} ({activeMetric || 'Total'})
            </h3>
            <p>
              {chartView === 'delta'
                ? 'Net gain (green) vs drop (red) per branch'
                : 'Branch-by-branch comparison graph'}
            </p>
          </div>
          <div className="mini-toggle-group" role="group" aria-label="Comparison Chart Mode">
            <button
              type="button"
              className={`mini-toggle-btn ${chartView === 'grouped' ? 'active' : ''}`}
              onClick={() => setChartView('grouped')}
            >
              Side-by-Side
            </button>
            <button
              type="button"
              className={`mini-toggle-btn ${chartView === 'delta' ? 'active' : ''}`}
              onClick={() => setChartView('delta')}
            >
              Net Change (+/-)
            </button>
          </div>
        </div>
        <div className="chart-body">
          {filteredRows.length === 0 ? (
            <div className="chart-empty">No matching data for selected periods.</div>
          ) : (
            <ResponsiveContainer width="100%" height={300}>
              <BarChart
                data={filteredRows}
                margin={{ top: 10, right: 16, left: -8, bottom: 24 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis
                  dataKey="label"
                  stroke="var(--text-muted)"
                  fontSize={11.5}
                  angle={-20}
                  textAnchor="end"
                  interval={0}
                  height={54}
                />
                <YAxis stroke="var(--text-muted)" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    background: 'var(--surface-solid)',
                    border: '1px solid var(--border)',
                    borderRadius: '10px',
                    fontSize: '12.5px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                {chartView === 'delta' ? (
                  <>
                    <ReferenceLine y={0} stroke="var(--border-strong)" />
                    <Bar dataKey="diff" name="Net Change" radius={[6, 6, 0, 0]}>
                      {filteredRows.map((entry) => (
                        <Cell
                          key={entry.key}
                          fill={entry.diff >= 0 ? '#10b981' : '#ef4444'}
                        />
                      ))}
                    </Bar>
                  </>
                ) : (
                  <>
                    <Bar dataKey="valA" name={labelA} fill="#6366f1" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="valB" name={labelB} fill="#06b6d4" radius={[6, 6, 0, 0]} />
                  </>
                )}
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Detailed Comparison Table */}
      <div className="table-card">
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th onClick={() => toggleSort('label')}>
                  <span className="th-inner">
                    <span>{keyColumn || 'Branch Church'}</span>
                    <ArrowUpDown size={12} className={`sort-icon ${sortState.col === 'label' ? 'sorted' : ''}`} />
                  </span>
                </th>
                <th onClick={() => toggleSort('valA')}>
                  <span className="th-inner">
                    <span>{labelA}</span>
                    <ArrowUpDown size={12} className={`sort-icon ${sortState.col === 'valA' ? 'sorted' : ''}`} />
                  </span>
                </th>
                <th onClick={() => toggleSort('valB')}>
                  <span className="th-inner">
                    <span>{labelB}</span>
                    <ArrowUpDown size={12} className={`sort-icon ${sortState.col === 'valB' ? 'sorted' : ''}`} />
                  </span>
                </th>
                <th onClick={() => toggleSort('diff')}>
                  <span className="th-inner">
                    <span>Difference</span>
                    <ArrowUpDown size={12} className={`sort-icon ${sortState.col === 'diff' ? 'sorted' : ''}`} />
                  </span>
                </th>
                <th onClick={() => toggleSort('pctChange')}>
                  <span className="th-inner">
                    <span>Change %</span>
                    <ArrowUpDown size={12} className={`sort-icon ${sortState.col === 'pctChange' ? 'sorted' : ''}`} />
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row) => (
                <tr key={row.key}>
                  <td><strong>{row.label}</strong></td>
                  <td>{row.valA}</td>
                  <td>{row.valB}</td>
                  <td style={{ fontWeight: 600, color: row.diff >= 0 ? '#10b981' : '#ef4444' }}>
                    {row.diff >= 0 ? `+${row.diff}` : row.diff}
                  </td>
                  <td>
                    <span className={`delta-badge ${row.pctChange >= 0 ? 'delta-up' : 'delta-down'}`}>
                      {row.pctChange >= 0 ? `+${row.pctChange}%` : `${row.pctChange}%`}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
            {filteredRows.length > 0 && (
              <tfoot>
                <tr className="table-summary-row">
                  <td><strong>Total ({filteredRows.length})</strong></td>
                  <td><strong>{totals.sumA.toLocaleString()}</strong></td>
                  <td><strong>{totals.sumB.toLocaleString()}</strong></td>
                  <td style={{ fontWeight: 700, color: totals.diff >= 0 ? '#10b981' : '#ef4444' }}>
                    {totals.diff >= 0 ? `+${totals.diff}` : totals.diff}
                  </td>
                  <td>
                    <span className={`delta-badge ${totals.pct >= 0 ? 'delta-up' : 'delta-down'}`}>
                      {totals.pct >= 0 ? `+${totals.pct}%` : `${totals.pct}%`}
                    </span>
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
