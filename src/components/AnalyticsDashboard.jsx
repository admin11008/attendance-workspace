import { useEffect, useMemo, useState } from 'react';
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
  buildDemographicOrTierDonut,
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

  const [scopeMonth, setScopeMonth] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMetric, setSelectedMetric] = useState('');
  const [columnFilters, setColumnFilters] = useState({});
  const [sortBy, setSortBy] = useState('value_desc');

  // If switching years and the previously selected month doesn't exist in this year, reset to ALL
  useEffect(() => {
    if (scopeMonth !== 'ALL' && monthTabs.length > 0 && !monthTabs.includes(scopeMonth)) {
      setScopeMonth('ALL');
    }
  }, [monthTabs, scopeMonth]);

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
  const isOneFour = Boolean(schema.attType?.isOneFourPair);

  const filteredRows = useMemo(
    () => filterRows(rawScopedRows, searchQuery, keyColumn, false, columnFilters),
    [rawScopedRows, searchQuery, keyColumn, columnFilters]
  );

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
        schema.attType
      ),
    [filteredSheetData, activeMetric, schema.percentCols, schema.attType]
  );

  const leaderboardRaw = useMemo(
    () =>
      buildEntityLeaderboard(
        filteredRows,
        keyColumn,
        activeMetric,
        schema.percentCols,
        schema.numericCols,
        schema.attType
      ),
    [
      filteredRows,
      keyColumn,
      activeMetric,
      schema.percentCols,
      schema.numericCols,
      schema.attType,
    ]
  );

  const leaderboard = useMemo(() => {
    const list = [...leaderboardRaw];
    list.sort((a, b) => {
      const valA = isOneFour ? a.att1Avg || a.displayValue : a.avgPct ?? a.displayValue;
      const valB = isOneFour ? b.att1Avg || b.displayValue : b.avgPct ?? b.displayValue;
      if (sortBy === 'value_desc') return valB - valA;
      if (sortBy === 'value_asc') return valA - valB;
      if (sortBy === 'pct_desc') return (b.avgPct ?? 0) - (a.avgPct ?? 0);
      if (sortBy === 'name_asc') return a.label.localeCompare(b.label);
      if (sortBy === 'name_desc') return b.label.localeCompare(a.label);
      return 0;
    });
    return list;
  }, [leaderboardRaw, sortBy, isOneFour]);

  const donutInfo = useMemo(
    () => buildDemographicOrTierDonut(filteredRows, schema.numericCols, leaderboard),
    [filteredRows, schema.numericCols, leaderboard]
  );

  const kpis = useMemo(() => {
    const entityCount = leaderboard.length;
    const totalRows = filteredRows.length;
    const att1Grand = leaderboard.reduce((acc, x) => acc + x.att1Sum, 0);
    const att4Grand = leaderboard.reduce((acc, x) => acc + x.att4Sum, 0);
    const overallPct =
      isOneFour && att1Grand > 0
        ? Number(((att4Grand / att1Grand) * 100).toFixed(1))
        : (() => {
            const pctItems = leaderboard.filter((e) => e.avgPct !== null);
            return pctItems.length > 0
              ? Number(
                  (
                    pctItems.reduce((acc, x) => acc + x.avgPct, 0) / pctItems.length
                  ).toFixed(1)
                )
              : null;
          })();

    const totalMetricSum = Number(
      leaderboard.reduce((acc, x) => acc + x.totalMetric, 0).toFixed(1)
    );
    const sortedByBest = [...leaderboard].sort(
      (a, b) =>
        (isOneFour ? b.att1Avg : b.avgPct ?? b.displayValue) -
        (isOneFour ? a.att1Avg : a.avgPct ?? a.displayValue)
    );
    const topEntity = sortedByBest[0] || null;
    return {
      entityCount,
      totalRows,
      overallPct,
      totalMetricSum,
      att1Grand: Math.round(att1Grand),
      att4Grand: Math.round(att4Grand),
      topEntity,
    };
  }, [leaderboard, filteredRows, isOneFour]);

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
      {/* Filter & Sort Toolbar */}
      <div className="dash-filter-bar">
        <div className="search-box">
          <Search size={15} className="search-icon" />
          <input
            type="text"
            placeholder={`Search ${keyColumn || 'Branch Church'} or any value...`}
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
                    {v === '1'
                      ? '1 Attendance'
                      : v === '4'
                        ? '4 Attendance'
                        : v}
                  </option>
                ))}
              </select>
            </div>
          ))}

          <div className="filter-pill">
            <ArrowUpDown size={13} />
            <span>Sort:</span>
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              <option value="value_desc">Highest Attendance</option>
              <option value="value_asc">Lowest Attendance</option>
              <option value="pct_desc">Highest %</option>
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
            <span className="kpi-label">{keyColumn || 'Entities'} (A1)</span>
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
            <span className="kpi-label">
              {isOneFour ? '4-Week Regularity %' : 'Overall Attendance %'}
            </span>
            <strong className="kpi-value">
              {kpis.overallPct !== null ? `${kpis.overallPct}%` : 'N/A'}
            </strong>
            <span className="kpi-sub">
              {isOneFour
                ? `4 Att (${kpis.att4Grand.toLocaleString()}) / 1 Att (${kpis.att1Grand.toLocaleString()})`
                : scopeMonth === 'ALL'
                  ? 'Across all months'
                  : scopeMonth}
            </span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-icon kpi-amber">
            <Hash size={18} />
          </div>
          <div className="kpi-content">
            <span className="kpi-label">
              {isOneFour
                ? `1 Att / 4 Att (${activeMetric})`
                : activeMetric
                  ? `Total ${activeMetric}`
                  : 'Total Records'}
            </span>
            <strong className="kpi-value">
              {isOneFour
                ? `${kpis.att1Grand.toLocaleString()} / ${kpis.att4Grand.toLocaleString()}`
                : activeMetric && !isPctMetric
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
            <span className="kpi-label">Top {keyColumn || 'Performer'}</span>
            <strong className="kpi-value kpi-truncate">
              {kpis.topEntity ? kpis.topEntity.label : '—'}
            </strong>
            <span className="kpi-sub">
              {kpis.topEntity
                ? isOneFour
                  ? `Avg ${kpis.topEntity.att1Avg} (1 Att) • ${kpis.topEntity.avgPct ?? 0}%`
                  : `${kpis.topEntity.displayValue} • Click for every year`
                : 'No data'}
            </span>
          </div>
        </div>
      </div>

      {/* Charts Row 1: Monthly Trend Graph + Circle/Donut Chart */}
      <div className="charts-grid-2">
        <div className="chart-card">
          <div className="chart-card-head">
            <div>
              <h3>Monthly Attendance Trend ({yearName})</h3>
              <p>
                {isOneFour
                  ? `1 Attendance vs 4 Attendance (${activeMetric}) across Jan–Dec`
                  : `${activeMetric || 'Records'} across Jan–Dec`}
              </p>
            </div>
          </div>
          <div className="chart-body">
            <ResponsiveContainer width="100%" height={275}>
              <AreaChart
                data={monthlySeries}
                margin={{ top: 10, right: 16, left: -8, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="fillAtt1" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="fillAtt4" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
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
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                {isOneFour ? (
                  <>
                    <Area
                      type="monotone"
                      dataKey="att1"
                      name="1 Attendance"
                      stroke="#6366f1"
                      strokeWidth={2.4}
                      fill="url(#fillAtt1)"
                    />
                    <Area
                      type="monotone"
                      dataKey="att4"
                      name="4 Attendance"
                      stroke="#10b981"
                      strokeWidth={2.4}
                      fill="url(#fillAtt4)"
                    />
                  </>
                ) : (
                  <Area
                    type="monotone"
                    dataKey={isPctMetric ? 'avg' : activeMetric ? 'sum' : 'rows'}
                    name={activeMetric || 'Rows'}
                    stroke="#6366f1"
                    strokeWidth={2.4}
                    fill="url(#fillAtt1)"
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="chart-card">
          <div className="chart-card-head">
            <div>
              <h3>{donutInfo.title}</h3>
              <p>{donutInfo.subtitle}</p>
            </div>
          </div>
          <div className="chart-body">
            {donutInfo.slices.length === 0 ? (
              <div className="chart-empty">No chart data for current filter.</div>
            ) : (
              <ResponsiveContainer width="100%" height={275}>
                <PieChart>
                  <Pie
                    data={donutInfo.slices}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={62}
                    outerRadius={96}
                    paddingAngle={3}
                  >
                    {donutInfo.slices.map((entry, idx) => (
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

      {/* Charts Row 2: Branch Church Comparison Bar Graph */}
      <div className="chart-card">
        <div className="chart-card-head">
          <div>
            <h3>
              {keyColumn || 'Branch Church'} Comparison Bar Graph (Top {Math.min(15, leaderboard.length)})
            </h3>
            <p>
              Click any bar or circle below to open its <strong>Every-Year Attendance Dashboard (2018–2027)</strong>
            </p>
          </div>
        </div>
        <div className="chart-body">
          {leaderboard.length === 0 ? (
            <div className="chart-empty">No matching records.</div>
          ) : (
            <ResponsiveContainer width="100%" height={295}>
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
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                {isOneFour ? (
                  <>
                    <Bar
                      dataKey="att1Avg"
                      name="1 Attendance (Avg)"
                      fill="#6366f1"
                      radius={[6, 6, 0, 0]}
                      cursor="pointer"
                      onClick={(data) => data?.label && onSelectEntityMultiYear(data.label)}
                    />
                    <Bar
                      dataKey="att4Avg"
                      name="4 Attendance (Avg)"
                      fill="#10b981"
                      radius={[6, 6, 0, 0]}
                      cursor="pointer"
                      onClick={(data) => data?.label && onSelectEntityMultiYear(data.label)}
                    />
                  </>
                ) : (
                  <Bar
                    dataKey={leaderboard.some((e) => e.avgPct !== null) ? 'avgPct' : 'displayValue'}
                    name={activeMetric || 'Entries'}
                    fill="#6366f1"
                    radius={[6, 6, 0, 0]}
                    cursor="pointer"
                    onClick={(data) => data?.label && onSelectEntityMultiYear(data.label)}
                  />
                )}
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Percentage Circles Grid */}
      <div className="chart-card">
        <div className="chart-card-head">
          <div>
            <h3>
              {keyColumn || 'Branch Church'} Regularity Circles ({leaderboard.length})
            </h3>
            <p>
              Select any card (e.g. <strong>Nellore</strong>) to view attendance across <strong>every year</strong>
            </p>
          </div>
        </div>
        {leaderboard.length === 0 ? (
          <div className="chart-empty">No entities match your filter.</div>
        ) : (
          <div className="circles-grid">
            {leaderboard.map((item, idx) => {
              const pctVal = item.avgPct !== null ? item.avgPct : item.sharePct;
              const sub = isOneFour
                ? `#${idx + 1} • 1Att: ${item.att1Avg} | 4Att: ${item.att4Avg}`
                : `#${idx + 1} • ${item.displayValue}`;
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
