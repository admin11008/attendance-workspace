import { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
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
} from 'lucide-react';
import {
  extractShortYear,
  getA1Value,
  getRowValue,
  normalizeKey,
  sortMonthTabs,
} from '../utils/matching';
import { analyzeSchema, extractMetricValue } from '../utils/analytics';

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

  // Period A (e.g. 2026) and Period B (e.g. 2025)
  const [yearAId, setYearAId] = useState('');
  const [monthA, setMonthA] = useState('');
  const [yearBId, setYearBId] = useState('');
  const [monthB, setMonthB] = useState('');

  const [attTypeFilter, setAttTypeFilter] = useState('1');
  const [selectedMetric, setSelectedMetric] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortState, setSortState] = useState({ col: 'valA', dir: 'desc' });

  // Initialize default Year A (latest with data) & Year B (previous year)
  useEffect(() => {
    if (!orderedYears.length) return;
    if (!yearAId || !orderedYears.some((y) => y.id === yearAId)) {
      // Pick first year that has > 1 tabs or latest
      const preferredA =
        orderedYears.find((y) => Object.keys(allYearsData[y.id] || {}).length >= 2) ||
        orderedYears[0];
      setYearAId(preferredA.id);
    }
    if (!yearBId || !orderedYears.some((y) => y.id === yearBId)) {
      const idxA = orderedYears.findIndex((y) => y.id === yearAId);
      const fallbackB =
        orderedYears[idxA >= 0 && idxA + 1 < orderedYears.length ? idxA + 1 : Math.min(1, orderedYears.length - 1)];
      if (fallbackB) setYearBId(fallbackB.id);
    }
  }, [orderedYears, allYearsData, yearAId, yearBId]);

  const monthsA = useMemo(
    () => sortMonthTabs(Object.keys(allYearsData[yearAId] || {})),
    [allYearsData, yearAId]
  );
  const monthsB = useMemo(
    () => sortMonthTabs(Object.keys(allYearsData[yearBId] || {})),
    [allYearsData, yearBId]
  );

  useEffect(() => {
    if (monthsA.length && !monthsA.includes(monthA)) {
      setMonthA(monthsA[0]);
    }
  }, [monthsA, monthA]);

  useEffect(() => {
    if (monthsB.length && !monthsB.includes(monthB)) {
      // Match the same month as Period A by default (e.g. Dec vs Dec!)
      if (monthA && monthsB.includes(monthA)) {
        setMonthB(monthA);
      } else {
        setMonthB(monthsB[0]);
      }
    }
  }, [monthsB, monthB, monthA]);

  const rowsA = useMemo(
    () => (allYearsData[yearAId]?.[monthA] || []),
    [allYearsData, yearAId, monthA]
  );
  const rowsB = useMemo(
    () => (allYearsData[yearBId]?.[monthB] || []),
    [allYearsData, yearBId, monthB]
  );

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
  const labelA = `${yearALabel} ${monthA}`.trim() || 'Period A';
  const labelB = `${yearBLabel} ${monthB}`.trim() || 'Period B';

  // Aggregate Period A and Period B by normalized A1 key (Branch Church)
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
    return { sumA, sumB, diff, pct };
  }, [filteredRows]);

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
                  {extractShortYear(y.name)} ({y.name})
                </option>
              ))}
            </select>
            <select
              aria-label="Period A Month"
              value={monthA}
              onChange={(e) => {
                setMonthA(e.target.value);
                if (monthsB.includes(e.target.value)) setMonthB(e.target.value);
              }}
            >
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
                  {extractShortYear(y.name)} ({y.name})
                </option>
              ))}
            </select>
            <select
              aria-label="Period B Month"
              value={monthB}
              onChange={(e) => setMonthB(e.target.value)}
            >
              {monthsB.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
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
        </div>
      </div>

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

      {/* Side-by-Side Comparison Bar Graph */}
      <div className="chart-card">
        <div className="chart-card-head">
          <div>
            <h3>
              {labelA} vs {labelB} ({activeMetric || 'Total'})
            </h3>
            <p>Branch-by-branch comparison graph</p>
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
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    borderRadius: '8px',
                    fontSize: '12.5px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="valA" name={labelA} fill="#6366f1" radius={[6, 6, 0, 0]} />
                <Bar dataKey="valB" name={labelB} fill="#94a3b8" radius={[6, 6, 0, 0]} />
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
          </table>
        </div>
      </div>
    </div>
  );
}
