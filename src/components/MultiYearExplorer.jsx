import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Search,
  CalendarRange,
  Loader2,
  ArrowUpDown,
  TrendingUp,
  TrendingDown,
  Filter,
  Award,
  Percent,
  BarChart3,
  Layers,
  Download,
  Copy,
  Check,
  X,
} from 'lucide-react';
import {
  collectAllEntitiesAcrossYears,
  buildMultiYearEntityReport,
} from '../utils/analytics';
import {
  extractColumns,
  formatCellValue,
  getRowValue,
  hasRowNumericData,
  normalizeKey,
} from '../utils/matching';
import CircularProgress from './CircularProgress';

const YEAR_COLORS = [
  '#6366f1',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#06b6d4',
  '#8b5cf6',
  '#ef4444',
  '#14b8a6',
  '#f97316',
  '#3b82f6',
];

export default function MultiYearExplorer({
  managementName,
  years,
  allYearsData,
  loadingAllYears,
  selectedEntity,
  onSelectEntity,
  keyColumn,
}) {
  const allEntities = useMemo(
    () => collectAllEntitiesAcrossYears(allYearsData),
    [allYearsData]
  );

  const activeEntity =
    selectedEntity &&
    allEntities.some((e) => normalizeKey(e) === normalizeKey(selectedEntity))
      ? selectedEntity
      : allEntities[0] || '';

  const [entitySearch, setEntitySearch] = useState('');
  const [yearRange, setYearRange] = useState('ALL'); // 'ALL' | '5' | '3'
  const [hideEmptyYears, setHideEmptyYears] = useState(true);
  const [yoyChartMode, setYoyChartMode] = useState('bar'); // 'bar' | 'area' | 'pct'

  const [yearFilter, setYearFilter] = useState('ALL');
  const [monthFilter, setMonthFilter] = useState('ALL');
  const [attTypeFilter, setAttTypeFilter] = useState('ALL');
  const [tableSearch, setTableSearch] = useState('');
  const [hideEmptyRows, setHideEmptyRows] = useState(true);
  const [tableSort, setTableSort] = useState({ col: '_year', dir: 'desc' });
  const [copiedSummary, setCopiedSummary] = useState(false);

  const filteredEntityOptions = useMemo(() => {
    const q = normalizeKey(entitySearch);
    if (!q) return allEntities;
    return allEntities.filter((e) => normalizeKey(e).includes(q));
  }, [allEntities, entitySearch]);

  const report = useMemo(() => {
    if (!activeEntity) return null;
    return buildMultiYearEntityReport(activeEntity, years, allYearsData);
  }, [activeEntity, years, allYearsData]);

  const isOneFour = Boolean(report?.attType?.isOneFourPair);

  // Filtered yearly summaries based on hideEmptyYears + yearRange
  const visibleYearlySummaries = useMemo(() => {
    if (!report) return [];
    let list = report.yearlySummaries;
    if (hideEmptyYears) {
      const nonEmpty = list.filter((y) => y.monthsPresent > 0);
      if (nonEmpty.length > 0) list = nonEmpty;
    }
    if (yearRange === '5' && list.length > 5) {
      return list.slice(list.length - 5);
    }
    if (yearRange === '3' && list.length > 3) {
      return list.slice(list.length - 3);
    }
    return list;
  }, [report, hideEmptyYears, yearRange]);

  // All-Time Highlights KPIs for this Branch Church
  const highlights = useMemo(() => {
    if (!report) return null;
    const active = report.yearlySummaries.filter((y) => y.monthsPresent > 0);
    if (!active.length) return null;

    const bestAttYear = [...active].sort((a, b) =>
      isOneFour ? b.att1Avg - a.att1Avg : b.metricAvg - a.metricAvg
    )[0];

    const withPct = active.filter((y) => y.avgPct !== null && y.avgPct > 0);
    const bestPctYear = withPct.length
      ? [...withPct].sort((a, b) => b.avgPct - a.avgPct)[0]
      : null;

    const overallAtt1Avg = isOneFour
      ? Number(
          (active.reduce((acc, y) => acc + y.att1Avg, 0) / active.length).toFixed(1)
        )
      : Number(
          (active.reduce((acc, y) => acc + y.metricAvg, 0) / active.length).toFixed(1)
        );
    const overallAtt4Avg = isOneFour
      ? Number(
          (active.reduce((acc, y) => acc + y.att4Avg, 0) / active.length).toFixed(1)
        )
      : 0;
    const overallPctAvg = withPct.length
      ? Number(
          (withPct.reduce((acc, y) => acc + y.avgPct, 0) / withPct.length).toFixed(1)
        )
      : null;

    return {
      activeCount: active.length,
      bestAttYear,
      bestPctYear,
      overallAtt1Avg,
      overallAtt4Avg,
      overallPctAvg,
    };
  }, [report, isOneFour]);

  const tableColumns = useMemo(() => {
    if (!report) return [];
    const base = extractColumns(report.detailedRows).filter(
      (c) => !c.startsWith('_')
    );
    return ['_year', '_month', ...base];
  }, [report]);

  const filteredDetailedRows = useMemo(() => {
    if (!report) return [];
    const q = normalizeKey(tableSearch);
    let rows = report.detailedRows.filter((r) => {
      if (yearFilter !== 'ALL' && r._year !== yearFilter) return false;
      if (monthFilter !== 'ALL' && r._month !== monthFilter) return false;
      if (attTypeFilter !== 'ALL' && report.attType) {
        if (normalizeKey(getRowValue(r, report.attType.column)) !== normalizeKey(attTypeFilter)) {
          return false;
        }
      }
      if (hideEmptyRows && !hasRowNumericData(r, keyColumn, report.attType?.column)) {
        return false;
      }
      if (q) {
        const hit = Object.values(r).some((v) => normalizeKey(v).includes(q));
        if (!hit) return false;
      }
      return true;
    });

    if (tableSort.col) {
      rows = [...rows].sort((a, b) => {
        const va = getRowValue(a, tableSort.col);
        const vb = getRowValue(b, tableSort.col);
        const na = parseFloat(String(va).replace(/[^0-9.-]/g, ''));
        const nb = parseFloat(String(vb).replace(/[^0-9.-]/g, ''));
        let cmp = 0;
        if (
          !Number.isNaN(na) &&
          !Number.isNaN(nb) &&
          String(va).match(/^\s*-?\d/) &&
          String(vb).match(/^\s*-?\d/)
        ) {
          cmp = na - nb;
        } else {
          cmp = normalizeKey(va).localeCompare(normalizeKey(vb));
        }
        return tableSort.dir === 'asc' ? cmp : -cmp;
      });
    }
    return rows;
  }, [
    report,
    yearFilter,
    monthFilter,
    attTypeFilter,
    hideEmptyRows,
    keyColumn,
    tableSearch,
    tableSort,
  ]);

  function toggleSort(col) {
    setTableSort((prev) =>
      prev.col === col
        ? { col, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { col, dir: 'asc' }
    );
  }

  function handleExportCsv() {
    if (!tableColumns.length || !filteredDetailedRows.length) return;
    const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = tableColumns.map((c) =>
      c === '_year' ? 'Year' : c === '_month' ? 'Month' : c
    );
    const lines = [
      headers.map(escape).join(','),
      ...filteredDetailedRows.map((row) =>
        tableColumns.map((c) => escape(formatCellValue(getRowValue(row, c)))).join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeEntity || 'branch'}_multi_year_history.csv`.replace(/\s+/g, '_');
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleCopySummary() {
    if (!highlights) return;
    const yrLines = visibleYearlySummaries
      .map((y) =>
        isOneFour
          ? `• ${y.year}: 1Att Avg ${y.att1Avg} | 4Att Avg ${y.att4Avg} (${y.avgPct ?? 0}%)`
          : `• ${y.year}: ${y.avgPct !== null ? `${y.avgPct}%` : y.metricTotal}`
      )
      .join('\n');

    const text = [
      `📈 *${activeEntity} — Multi-Year Attendance (${managementName})*`,
      `• Active Years: ${highlights.activeCount}`,
      highlights.bestAttYear
        ? `• Peak Year: *${highlights.bestAttYear.year}* (Avg ${isOneFour ? highlights.bestAttYear.att1Avg : highlights.bestAttYear.metricAvg})`
        : '',
      highlights.bestPctYear
        ? `• Best Regularity: *${highlights.bestPctYear.year}* (${highlights.bestPctYear.avgPct}%)`
        : '',
      '',
      yrLines,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      window.prompt('Copy multi-year summary:', text);
    }
  }

  if (loadingAllYears) {
    return (
      <div className="empty-state chart-card">
        <Loader2 size={28} className="spin" />
        <h3>Loading All {years.length} Years for {managementName}...</h3>
        <p>Fetching every year sheet so you can compare attendance year by year.</p>
      </div>
    );
  }

  if (!allEntities.length) {
    return (
      <div className="empty-state chart-card">
        <CalendarRange size={30} />
        <h3>No Multi-Year Data Available</h3>
        <p>No records were found in Column A (A1) across the year sheets.</p>
      </div>
    );
  }

  const allMonths = Array.from(
    new Set((report?.detailedRows || []).map((r) => r._month))
  );

  const activeYearsForLine = visibleYearlySummaries.filter(
    (ys) => ys.monthsPresent > 0
  );

  return (
    <div className="dashboard-container">
      {/* Entity (A1) Picker Header + Range & Export Controls */}
      <div className="multiyear-picker-card">
        <div className="multiyear-picker-left">
          <span className="drawer-eyebrow">
            Every-Year Attendance Analysis &middot; Key (A1): {keyColumn || 'Branch Church'}
          </span>
          <h2>{activeEntity}</h2>
          <p className="workspace-sub">
            Comparing <strong>{activeEntity}</strong> across{' '}
            <strong>{visibleYearlySummaries.length}</strong> of {years.length} year
            {years.length === 1 ? '' : 's'} in {managementName}
          </p>
        </div>

        <div className="multiyear-picker-right">
          <div className="search-box compact-search">
            <Search size={14} className="search-icon" />
            <input
              type="text"
              placeholder={`Search ${keyColumn || 'Branch'}...`}
              value={entitySearch}
              onChange={(e) => setEntitySearch(e.target.value)}
            />
          </div>
          <select
            className="entity-select"
            aria-label="Select Entity"
            value={activeEntity}
            onChange={(e) => {
              onSelectEntity(e.target.value);
              setYearFilter('ALL');
              setMonthFilter('ALL');
              setAttTypeFilter('ALL');
            }}
          >
            {filteredEntityOptions.map((ent) => (
              <option key={ent} value={ent}>
                {ent}
              </option>
            ))}
          </select>

          <div className="mini-toggle-group" role="group" aria-label="Year Range">
            <button
              type="button"
              className={`mini-toggle-btn ${yearRange === 'ALL' ? 'active' : ''}`}
              onClick={() => setYearRange('ALL')}
            >
              All
            </button>
            <button
              type="button"
              className={`mini-toggle-btn ${yearRange === '5' ? 'active' : ''}`}
              onClick={() => setYearRange('5')}
            >
              Last 5Y
            </button>
            <button
              type="button"
              className={`mini-toggle-btn ${yearRange === '3' ? 'active' : ''}`}
              onClick={() => setYearRange('3')}
            >
              Last 3Y
            </button>
          </div>

          <label className="checkbox-pill">
            <input
              type="checkbox"
              checked={hideEmptyYears}
              onChange={(e) => setHideEmptyYears(e.target.checked)}
            />
            <span>Hide 0% yrs</span>
          </label>

          <button
            type="button"
            className="btn btn-secondary btn-compact"
            onClick={handleCopySummary}
            title="Copy multi-year WhatsApp summary"
          >
            {copiedSummary ? <Check size={14} /> : <Copy size={14} />}
            <span>{copiedSummary ? 'Copied!' : 'Summary'}</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-compact"
            onClick={handleExportCsv}
            disabled={!filteredDetailedRows.length}
            title="Export branch history to CSV"
          >
            <Download size={14} />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* All-Time Branch Highlights KPI Strip */}
      {highlights && (
        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-icon kpi-indigo">
              <Award size={18} />
            </div>
            <div className="kpi-content">
              <span className="kpi-label">All-Time Peak Year</span>
              <strong className="kpi-value">{highlights.bestAttYear?.year || '—'}</strong>
              <span className="kpi-sub">
                {isOneFour
                  ? `1Att Avg: ${highlights.bestAttYear?.att1Avg} • 4Att: ${highlights.bestAttYear?.att4Avg}`
                  : `Avg: ${highlights.bestAttYear?.metricAvg}`}
              </span>
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-icon kpi-emerald">
              <Percent size={18} />
            </div>
            <div className="kpi-content">
              <span className="kpi-label">Best Regularity Year</span>
              <strong className="kpi-value">
                {highlights.bestPctYear ? `${highlights.bestPctYear.avgPct}%` : '—'}
              </strong>
              <span className="kpi-sub">
                {highlights.bestPctYear
                  ? `Achieved in ${highlights.bestPctYear.year}`
                  : 'No percentage data'}
              </span>
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-icon kpi-amber">
              <BarChart3 size={18} />
            </div>
            <div className="kpi-content">
              <span className="kpi-label">Multi-Year Monthly Avg</span>
              <strong className="kpi-value">
                {isOneFour
                  ? `${highlights.overallAtt1Avg} / ${highlights.overallAtt4Avg}`
                  : highlights.overallAtt1Avg}
              </strong>
              <span className="kpi-sub">
                {isOneFour ? '1 Attendance / 4 Attendance' : 'Average across active years'}
              </span>
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-icon kpi-pink">
              <Layers size={18} />
            </div>
            <div className="kpi-content">
              <span className="kpi-label">Active Years Tracked</span>
              <strong className="kpi-value">
                {highlights.activeCount} / {years.length}
              </strong>
              <span className="kpi-sub">
                {highlights.overallPctAvg !== null
                  ? `Overall Regularity: ${highlights.overallPctAvg}%`
                  : `${report?.detailedRows.length || 0} total rows`}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Year-by-Year Percentage Circles */}
      {report && (
        <>
          <div className="year-circles-grid">
            {visibleYearlySummaries.map((ys, idx) => {
              const prev = idx > 0 ? visibleYearlySummaries[idx - 1] : null;
              const currentScore = ys.avgPct !== null ? ys.avgPct : ys.coveragePct;
              const prevScore =
                prev !== null
                  ? prev.avgPct !== null
                    ? prev.avgPct
                    : prev.coveragePct
                  : null;
              const delta =
                prevScore !== null && ys.monthsPresent > 0 && prev.monthsPresent > 0
                  ? Number((currentScore - prevScore).toFixed(1))
                  : null;

              const isPeak = highlights?.bestPctYear?.yearId === ys.yearId;

              return (
                <div
                  key={ys.yearId}
                  className={`year-summary-card ${isPeak ? 'year-card-peak' : ''}`}
                >
                  {isPeak && <span className="rank-ribbon rank-1">🏆 Best</span>}
                  <CircularProgress
                    percentage={ys.monthsPresent > 0 ? currentScore : 0}
                    size={88}
                    strokeWidth={8}
                    label={ys.year}
                    sublabel={`${ys.monthsPresent}/${ys.totalTabs} mo`}
                  />
                  <div className="year-card-stats">
                    {isOneFour ? (
                      <div className="stat-line">
                        <span>1 Att Avg:</span>
                        <strong>{ys.att1Avg}</strong>
                        <span>&middot;</span>
                        <span>4 Att Avg:</span>
                        <strong>{ys.att4Avg}</strong>
                      </div>
                    ) : (
                      report.metricCol && (
                        <div className="stat-line">
                          <span>{report.isPctMetric ? 'Avg' : 'Total'} {report.metricCol}:</span>
                          <strong>
                            {report.isPctMetric
                              ? `${ys.metricAvg}%`
                              : ys.metricTotal.toLocaleString()}
                          </strong>
                        </div>
                      )
                    )}
                    {delta !== null && (
                      <div
                        className={`delta-badge ${delta >= 0 ? 'delta-up' : 'delta-down'}`}
                      >
                        {delta >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                        <span>
                          {delta >= 0 ? `+${delta}%` : `${delta}%`} vs {prev.year}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Multi-Year Charts: YoY Chart (Bar/Area/Reg%) + Monthly Overlay Line */}
          <div className="charts-grid-2">
            <div className="chart-card">
              <div className="chart-card-head">
                <div>
                  <h3>Year-over-Year Attendance ({activeEntity})</h3>
                  <p>
                    {yoyChartMode === 'pct'
                      ? '4-Week Regularity % progression across years'
                      : isOneFour
                        ? 'Monthly average 1 Attendance vs 4 Attendance per year'
                        : 'Comparing every year side-by-side'}
                  </p>
                </div>
                <div className="mini-toggle-group" role="group" aria-label="YoY Chart Type">
                  <button
                    type="button"
                    className={`mini-toggle-btn ${yoyChartMode === 'bar' ? 'active' : ''}`}
                    onClick={() => setYoyChartMode('bar')}
                  >
                    Bar
                  </button>
                  <button
                    type="button"
                    className={`mini-toggle-btn ${yoyChartMode === 'area' ? 'active' : ''}`}
                    onClick={() => setYoyChartMode('area')}
                  >
                    Area
                  </button>
                  <button
                    type="button"
                    className={`mini-toggle-btn ${yoyChartMode === 'pct' ? 'active' : ''}`}
                    onClick={() => setYoyChartMode('pct')}
                  >
                    Reg %
                  </button>
                </div>
              </div>
              <div className="chart-body">
                <ResponsiveContainer width="100%" height={270}>
                  {yoyChartMode === 'area' ? (
                    <AreaChart
                      data={visibleYearlySummaries}
                      margin={{ top: 10, right: 16, left: -8, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="yoyFill1" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#6366f1" stopOpacity={0.32} />
                          <stop offset="95%" stopColor="#6366f1" stopOpacity={0.02} />
                        </linearGradient>
                        <linearGradient id="yoyFill4" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10b981" stopOpacity={0.32} />
                          <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="year" stroke="var(--text-muted)" fontSize={12} />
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
                      {isOneFour ? (
                        <>
                          <Area
                            type="monotone"
                            dataKey="att1Avg"
                            name="1 Attendance (Avg)"
                            stroke="#6366f1"
                            strokeWidth={2.4}
                            fill="url(#yoyFill1)"
                          />
                          <Area
                            type="monotone"
                            dataKey="att4Avg"
                            name="4 Attendance (Avg)"
                            stroke="#10b981"
                            strokeWidth={2.4}
                            fill="url(#yoyFill4)"
                          />
                        </>
                      ) : (
                        <Area
                          type="monotone"
                          dataKey={report.metricCol ? 'metricTotal' : 'monthsPresent'}
                          name={report.metricCol || 'Attendance'}
                          stroke="#6366f1"
                          strokeWidth={2.4}
                          fill="url(#yoyFill1)"
                        />
                      )}
                    </AreaChart>
                  ) : yoyChartMode === 'pct' ? (
                    <LineChart
                      data={visibleYearlySummaries}
                      margin={{ top: 10, right: 16, left: -8, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="year" stroke="var(--text-muted)" fontSize={12} />
                      <YAxis stroke="var(--text-muted)" fontSize={12} domain={[0, 100]} unit="%" />
                      <Tooltip
                        contentStyle={{
                          background: 'var(--surface-solid)',
                          border: '1px solid var(--border)',
                          borderRadius: '10px',
                          fontSize: '12.5px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Line
                        type="monotone"
                        dataKey="avgPct"
                        name="Regularity %"
                        stroke="#ec4899"
                        strokeWidth={2.8}
                        dot={{ r: 4, fill: '#ec4899' }}
                        connectNulls
                      />
                    </LineChart>
                  ) : (
                    <BarChart
                      data={visibleYearlySummaries}
                      margin={{ top: 10, right: 16, left: -8, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="year" stroke="var(--text-muted)" fontSize={12} />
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
                      {isOneFour ? (
                        <>
                          <Bar
                            dataKey="att1Avg"
                            name="1 Attendance (Avg)"
                            fill="#6366f1"
                            radius={[6, 6, 0, 0]}
                          />
                          <Bar
                            dataKey="att4Avg"
                            name="4 Attendance (Avg)"
                            fill="#10b981"
                            radius={[6, 6, 0, 0]}
                          />
                        </>
                      ) : (
                        <Bar
                          dataKey={
                            visibleYearlySummaries.some((y) => y.avgPct !== null)
                              ? 'avgPct'
                              : report.metricCol
                                ? 'metricTotal'
                                : 'monthsPresent'
                          }
                          name={report.metricCol || 'Attendance'}
                          fill="#6366f1"
                          radius={[6, 6, 0, 0]}
                        />
                      )}
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </div>
            </div>

            <div className="chart-card">
              <div className="chart-card-head">
                <div>
                  <h3>Monthly Trend Across Every Year</h3>
                  <p>
                    {isOneFour
                      ? '1 Attendance (Total) Jan–Dec overlaid across years'
                      : 'Jan–Dec performance overlaid per year'}
                  </p>
                </div>
              </div>
              <div className="chart-body">
                <ResponsiveContainer width="100%" height={270}>
                  <LineChart
                    data={report.multiYearMonthlySeries}
                    margin={{ top: 10, right: 16, left: -8, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="shortMonth" stroke="var(--text-muted)" fontSize={12} />
                    <YAxis stroke="var(--text-muted)" fontSize={12} />
                    <Tooltip
                      contentStyle={{
                        background: 'var(--surface-solid)',
                        border: '1px solid var(--border)',
                        borderRadius: '10px',
                        fontSize: '12.5px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11.5px' }} />
                    {activeYearsForLine.map((ys, idx) => (
                      <Line
                        key={ys.yearId}
                        type="monotone"
                        dataKey={ys.year}
                        name={ys.year}
                        stroke={YEAR_COLORS[idx % YEAR_COLORS.length]}
                        strokeWidth={2.2}
                        dot={{ r: 3 }}
                        connectNulls
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Filterable & Sortable Multi-Year Detailed Table */}
          <div className="chart-card">
            <div className="chart-card-head">
              <div>
                <h3>All Records for {activeEntity} ({filteredDetailedRows.length})</h3>
                <p>Filter by year, month, or attendance type — click any header to sort</p>
              </div>
              <div className="dash-filter-controls">
                <div className="search-box compact-search">
                  <Search size={13} className="search-icon" />
                  <input
                    type="text"
                    placeholder="Filter rows..."
                    value={tableSearch}
                    onChange={(e) => setTableSearch(e.target.value)}
                  />
                  {tableSearch && (
                    <button
                      type="button"
                      className="search-clear"
                      onClick={() => setTableSearch('')}
                      aria-label="Clear filter"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                <div className="filter-pill">
                  <Filter size={13} />
                  <span>Year:</span>
                  <select
                    value={yearFilter}
                    onChange={(e) => setYearFilter(e.target.value)}
                  >
                    <option value="ALL">All Years</option>
                    {report.yearlySummaries.map((ys) => (
                      <option key={ys.yearId} value={ys.year}>
                        {ys.year}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="filter-pill">
                  <span>Month:</span>
                  <select
                    value={monthFilter}
                    onChange={(e) => setMonthFilter(e.target.value)}
                  >
                    <option value="ALL">All Months</option>
                    {allMonths.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                {isOneFour && (
                  <div className="filter-pill">
                    <span>Type:</span>
                    <select
                      value={attTypeFilter}
                      onChange={(e) => setAttTypeFilter(e.target.value)}
                    >
                      <option value="ALL">All (1 &amp; 4)</option>
                      <option value="1">1 Attendance</option>
                      <option value="4">4 Attendance</option>
                    </select>
                  </div>
                )}

                <label className="checkbox-pill">
                  <input
                    type="checkbox"
                    checked={hideEmptyRows}
                    onChange={(e) => setHideEmptyRows(e.target.checked)}
                  />
                  <span>Hide empty</span>
                </label>
              </div>
            </div>

            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    {tableColumns.map((col) => (
                      <th key={col} onClick={() => toggleSort(col)}>
                        <span className="th-inner">
                          <span>
                            {col === '_year'
                              ? 'Year'
                              : col === '_month'
                                ? 'Month'
                                : col}
                          </span>
                          <ArrowUpDown
                            size={12}
                            className={`sort-icon ${tableSort.col === col ? 'sorted' : ''}`}
                          />
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredDetailedRows.map((row, idx) => (
                    <tr key={`${row._year}-${row._month}-${idx}`}>
                      {tableColumns.map((col) => (
                        <td key={col}>{formatCellValue(getRowValue(row, col))}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
