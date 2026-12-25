import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Users,
  TrendingUp,
  Percent,
  Hash,
  Award,
  Search,
  Filter,
  ArrowUpDown,
  X,
} from 'lucide-react';
import {
  analyzeSchema,
  buildMonthlySeries,
  buildEntityLeaderboard,
  buildDistributionBuckets,
} from '../utils/analytics';
import { filterRows, sortMonthTabs, normalizeKey } from '../utils/matching';
import CircularProgress from './CircularProgress';

export default function AnalyticsDashboard({
  sheetData,
  keyColumn,
  yearName,
  managementName,
  onSelectEntityMultiYear,
}) {
  const monthTabs = useMemo(() => sortMonthTabs(Object.keys(sheetData || {})), [sheetData]);

  // Dashboard-level filters & controls
  const [scopeMonth, setScopeMonth] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMetric, setSelectedMetric] = useState('');
  const [columnFilters, setColumnFilters] = useState({});
  const [sortBy, setSortBy] = useState('value_desc'); // value_desc | value_asc | name_asc | name_desc

  // Flatten rows for selected scope (All Months vs Specific Month)
  const rawScopedRows = useMemo(() => {
    if (scopeMonth !== 'ALL') return sheetData[scopeMonth] || [];
    const all = [];
    for (const tab of monthTabs) {
      const rows = sheetData[tab] || [];
      for (const r of rows) all.push(r);
    }
    return all;
  }, [sheetData, monthTabs, scopeMonth]);

  const schema = useMemo(
    () => analyzeSchema(rawScopedRows, keyColumn),
    [rawScopedRows, keyColumn]
  );

  const activeMetric =
    selectedMetric && schema.numericCols.includes(selectedMetric)
      ? selectedMetric
      : schema.preferredMetric;

  const isPctMetric = schema.percentCols.includes(activeMetric);

  // Apply search & column filters
  const filteredRows = useMemo(
    () => filterRows(rawScopedRows, searchQuery, keyColumn, false, columnFilters),
    [rawScopedRows, searchQuery, keyColumn, columnFilters]
  );

  // Build filtered sheetData for monthly trend chart
  const filteredSheetData = useMemo(() => {
    const out = {};
    for (const tab of monthTabs) {
      out[tab] = filterRows(
        sheetData[tab] || [],
        searchQuery,
        keyColumn,
        false,
        columnFilters
      );
    }
    return out;
  }, [sheetData, monthTabs, searchQuery, keyColumn, columnFilters]);

  const monthlySeries = useMemo(
    () =>
      buildMonthlySeries(
        filteredSheetData,
        activeMetric,
        schema.percentCols,
        schema.numericCols
      ),
    [filteredSheetData, activeMetric, schema.percentCols, schema.numericCols]
  );

  const leaderboardRaw = useMemo(
    () =>
      buildEntityLeaderboard(
        filteredRows,
        keyColumn,
        activeMetric,
        schema.percentCols,
        schema.numericCols
      ),
    [filteredRows, keyColumn, activeMetric, schema.percentCols, schema.numericCols]
  );

  const leaderboard = useMemo(() => {
    const list = [...leaderboardRaw];
    list.sort((a, b) => {
      const valA = a.avgPct !== null ? a.avgPct : a.displayValue;
      const valB = b.avgPct !== null ? b.avgPct : b.displayValue;
      if (sortBy === 'value_desc') return valB - valA;
      if (sortBy === 'value_asc') return valA - valB;
      if (sortBy === 'name_asc') return a.label.localeCompare(b.label);
      if (sortBy === 'name_desc') return b.label.localeCompare(a.label);
      return 0;
    });
    return list;
  }, [leaderboardRaw, sortBy]);

  const donutData = useMemo(() => buildDistributionBuckets(leaderboard), [leaderboard]);

  // Overall KPIs
  const kpis = useMemo(() => {
    const entityCount = leaderboard.length;
    const totalRows = filteredRows.length;
    const pctItems = leaderboard.filter((e) => e.avgPct !== null);
    const overallPct =
      pctItems.length > 0
        ? Number(
            (
              pctItems.reduce((acc, x) => acc + x.avgPct, 0) / pctItems.length
            ).toFixed(1)
          )
        : null;
    const totalMetricSum = Number(
      leaderboard.reduce((acc, x) => acc + x.totalMetric, 0).toFixed(1)
    );
    const sortedByBest = [...leaderboard].sort(
      (a, b) => (b.avgPct ?? b.displayValue) - (a.avgPct ?? a.displayValue)
    );
    const topEntity = sortedByBest[0] || null;
    return { entityCount, totalRows, overallPct, totalMetricSum, topEntity };
  }, [leaderboard, filteredRows]);

  const activeFilterCount =
    (scopeMonth !== 'ALL' ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0) +
    Object.values(columnFilters).filter((v) => v && v !== 'ALL').length;

  function clearAllFilters() {
    setScopeMonth('ALL');
    setSearchQuery('');
    setColumnFilters({});
  }

  return (
    <div className="dashboard-container">
      {/* Dashboard Filter & Sort Toolbar */}
      <div className="dash-filter-bar">
        <div className="search-box">
          <Search size={15} className="search-icon" />
          <input
            type="text"
            placeholder={`Search ${keyColumn || 'A1'} or any value...`}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="search-clear"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="dash-filter-controls">
          <div className="filter-pill">
            <Filter size={13} />
            <span>Month:</span>
            <select
              value={scopeMonth}
              onChange={(e) => setScopeMonth(e.target.value)}
            >
              <option value="ALL">All Months ({monthTabs.length})</option>
              {monthTabs.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          {schema.numericCols.length > 0 && (
            <div className="filter-pill">
              <TrendingUp size={13} />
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

          {schema.categoricalCols.slice(0, 2).map((cat) => (
            <div key={cat.column} className="filter-pill">
              <span>{cat.column}:</span>
              <select
                value={columnFilters[cat.column] || 'ALL'}
                onChange={(e) =>
                  setColumnFilters((prev) => ({
                    ...prev,
                    [cat.column]: e.target.value,
                  }))
                }
              >
                <option value="ALL">All</option>
                {cat.values.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          ))}

          <div className="filter-pill">
            <ArrowUpDown size={13} />
            <span>Sort:</span>
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              <option value="value_desc">Highest First</option>
              <option value="value_asc">Lowest First</option>
              <option value="name_asc">Name (A → Z)</option>
              <option value="name_desc">Name (Z → A)</option>
            </select>
          </div>

          {activeFilterCount > 0 && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={clearAllFilters}
            >
              Reset ({activeFilterCount})
            </button>
          )}
        </div>
      </div>

      {/* KPI Numbering & Percentage Cards */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-icon kpi-indigo">
            <Users size={18} />
          </div>
          <div className="kpi-content">
            <span className="kpi-label">Unique {keyColumn || 'Items'} (A1)</span>
            <strong className="kpi-value">{kpis.entityCount}</strong>
            <span className="kpi-sub">
              {managementName} &middot; {yearName}
            </span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-icon kpi-emerald">
            <Percent size={18} />
          </div>
          <div className="kpi-content">
            <span className="kpi-label">Overall Attendance %</span>
            <strong className="kpi-value">
              {kpis.overallPct !== null ? `${kpis.overallPct}%` : 'N/A'}
            </strong>
            <span className="kpi-sub">
              {scopeMonth === 'ALL' ? 'Across all months' : scopeMonth}
            </span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-icon kpi-amber">
            <Hash size={18} />
          </div>
          <div className="kpi-content">
            <span className="kpi-label">
              {activeMetric ? `Total ${activeMetric}` : 'Total Records'}
            </span>
            <strong className="kpi-value">
              {activeMetric && !isPctMetric
                ? kpis.totalMetricSum.toLocaleString()
                : kpis.totalRows.toLocaleString()}
            </strong>
            <span className="kpi-sub">{kpis.totalRows} matched rows</span>
          </div>
        </div>

        <div
          className="kpi-card kpi-clickable"
          onClick={() =>
            kpis.topEntity && onSelectEntityMultiYear(kpis.topEntity.label)
          }
          title="Click to inspect multi-year history"
        >
          <div className="kpi-icon kpi-pink">
            <Award size={18} />
          </div>
          <div className="kpi-content">
            <span className="kpi-label">Top Performer</span>
            <strong className="kpi-value kpi-truncate">
              {kpis.topEntity ? kpis.topEntity.label : '—'}
            </strong>
            <span className="kpi-sub">
              {kpis.topEntity
                ? kpis.topEntity.avgPct !== null
                  ? `${kpis.topEntity.avgPct}% • Click for multi-year`
                  : `${kpis.topEntity.displayValue} • Click for multi-year`
                : 'No data'}
            </span>
          </div>
        </div>
      </div>

      {/* Charts Row 1: Monthly Trend Graph + Donut/Circle Chart */}
      <div className="charts-grid-2">
        <div className="chart-card">
          <div className="chart-card-head">
            <div>
              <h3>Monthly Trend ({yearName})</h3>
              <p>
                {activeMetric
                  ? `${activeMetric} (${isPctMetric ? 'Average %' : 'Monthly Total'}) across Jan–Dec`
                  : 'Monthly entry counts across Jan–Dec'}
              </p>
            </div>
          </div>
          <div className="chart-body">
            <ResponsiveContainer width="100%" height={270}>
              <AreaChart data={monthlySeries} margin={{ top: 10, right: 16, left: -8, bottom: 0 }}>
                <defs>
                  <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="shortMonth" stroke="var(--text-muted)" fontSize={12} />
                <YAxis stroke="var(--text-muted)" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    borderRadius: '8px',
                    fontSize: '12.5px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey={
                    isPctMetric
                      ? 'avg'
                      : activeMetric
                        ? 'sum'
                        : 'rows'
                  }
                  name={activeMetric || 'Rows'}
                  stroke="#6366f1"
                  strokeWidth={2.5}
                  fill="url(#trendFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="chart-card">
          <div className="chart-card-head">
            <div>
              <h3>Performance Distribution (Circle)</h3>
              <p>Breakdown of {keyColumn || 'A1'} records by tier / share</p>
            </div>
          </div>
          <div className="chart-body">
            {donutData.length === 0 ? (
              <div className="chart-empty">No chart data for current filter.</div>
            ) : (
              <ResponsiveContainer width="100%" height={270}>
                <PieChart>
                  <Pie
                    data={donutData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={62}
                    outerRadius={95}
                    paddingAngle={3}
                  >
                    {donutData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      background: 'var(--surface)',
                      border: '1px solid var(--border)',
                      borderRadius: '8px',
                      fontSize: '12.5px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Charts Row 2: Entity Comparison Bar Chart */}
      <div className="chart-card">
        <div className="chart-card-head">
          <div>
            <h3>
              {keyColumn || 'Entity'} Comparison Bar Graph (Top {Math.min(15, leaderboard.length)})
            </h3>
            <p>
              Click any bar or circle below to open its <strong>Every-Year Attendance Dashboard</strong>
            </p>
          </div>
        </div>
        <div className="chart-body">
          {leaderboard.length === 0 ? (
            <div className="chart-empty">No matching records.</div>
          ) : (
            <ResponsiveContainer width="100%" height={290}>
              <BarChart
                data={leaderboard.slice(0, 15)}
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
                <Bar
                  dataKey={leaderboard.some((e) => e.avgPct !== null) ? 'avgPct' : 'displayValue'}
                  name={leaderboard.some((e) => e.avgPct !== null) ? 'Attendance %' : activeMetric || 'Entries'}
                  fill="#6366f1"
                  radius={[6, 6, 0, 0]}
                  cursor="pointer"
                  onClick={(data) => {
                    if (data?.label) onSelectEntityMultiYear(data.label);
                  }}
                />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Percentage Circles Grid (Numbering + Circle + Percentage per A1 entity) */}
      <div className="chart-card">
        <div className="chart-card-head">
          <div>
            <h3>
              {keyColumn || 'A1'} Percentage Circles ({leaderboard.length})
            </h3>
            <p>
              Select any card (e.g. Nellore) to compare its attendance across <strong>every year</strong>
            </p>
          </div>
        </div>
        {leaderboard.length === 0 ? (
          <div className="chart-empty">No entities match your filter.</div>
        ) : (
          <div className="circles-grid">
            {leaderboard.map((item, idx) => {
              const pctVal = item.avgPct !== null ? item.avgPct : item.sharePct;
              const sub =
                item.avgPct !== null
                  ? `#${idx + 1} • ${item.entries} mo`
                  : `#${idx + 1} • ${item.displayValue} (${item.sharePct}%)`;
              return (
                <button
                  key={normalizeKey(item.label) + idx}
                  type="button"
                  className="circle-card"
                  onClick={() => onSelectEntityMultiYear(item.label)}
                >
                  <CircularProgress
                    percentage={pctVal}
                    size={82}
                    strokeWidth={7}
                    label={item.label}
                    sublabel={sub}
                  />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
