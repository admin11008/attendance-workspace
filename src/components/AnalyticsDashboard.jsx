import { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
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
  Sparkles,
  Copy,
  Check,
  Printer,
  AlertTriangle,
  Flame,
} from 'lucide-react';
import {
  analyzeSchema,
  buildMonthlySeries,
  buildEntityLeaderboard,
  buildDemographicOrTierDonut,
} from '../utils/analytics';
import {
  filterRows,
  sortMonthTabs,
  normalizeKey,
  getMonthIndex,
  parseNumber,
  getRowValue,
} from '../utils/matching';
import CircularProgress from './CircularProgress';

const QUARTER_MONTHS = {
  Q1: [0, 1, 2],
  Q2: [3, 4, 5],
  Q3: [6, 7, 8],
  Q4: [9, 10, 11],
  H1: [0, 1, 2, 3, 4, 5],
  H2: [6, 7, 8, 9, 10, 11],
};

function buildGenderDonut(rows, numericCols) {
  let male = 0;
  let female = 0;
  let found = false;

  for (const col of numericCols) {
    const c = col.toLowerCase();
    const isMale = /\(m\)|\bmale\b/.test(c);
    const isFemale = /\(f\)|\bfemale\b/.test(c);
    if (!isMale && !isFemale) continue;
    found = true;
    for (const row of rows) {
      const n = parseNumber(getRowValue(row, col));
      if (n !== null && n > 0) {
        if (isMale) male += n;
        if (isFemale) female += n;
      }
    }
  }

  if (!found || male + female === 0) return null;
  return {
    title: 'Gender Breakdown (Male vs Female)',
    subtitle: 'Attendance share by Male (M) and Female (F) columns',
    slices: [
      { name: 'Male (M)', value: Math.round(male), color: '#6366f1' },
      { name: 'Female (F)', value: Math.round(female), color: '#ec4899' },
    ],
  };
}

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

  // Rich interactive chart controls
  const [trendChartType, setTrendChartType] = useState('area'); // 'area' | 'bar' | 'line' | 'pct'
  const [donutMode, setDonutMode] = useState('age'); // 'age' | 'gender'
  const [barMode, setBarMode] = useState('avg'); // 'avg' | 'total' | 'pct'
  const [barLimit, setBarLimit] = useState(10); // 10 | 999
  const [circleTier, setCircleTier] = useState('ALL'); // 'ALL' | 'HIGH' | 'MID' | 'LOW'
  const [copiedSummary, setCopiedSummary] = useState(false);

  // Reset scopeMonth if switching years and selected individual month doesn't exist
  useEffect(() => {
    if (
      scopeMonth !== 'ALL' &&
      !(scopeMonth in QUARTER_MONTHS) &&
      monthTabs.length > 0 &&
      !monthTabs.includes(scopeMonth)
    ) {
      setScopeMonth('ALL');
    }
  }, [monthTabs, scopeMonth]);

  const scopedMonthTabs = useMemo(() => {
    if (scopeMonth === 'ALL') return monthTabs;
    if (scopeMonth in QUARTER_MONTHS) {
      const allowed = new Set(QUARTER_MONTHS[scopeMonth]);
      return monthTabs.filter((tab) => allowed.has(getMonthIndex(tab)));
    }
    return monthTabs.includes(scopeMonth) ? [scopeMonth] : [];
  }, [monthTabs, scopeMonth]);

  const rawScopedRows = useMemo(() => {
    const all = [];
    for (const tab of scopedMonthTabs) {
      const rows = sheetData[tab] || [];
      for (const r of rows) all.push(r);
    }
    return all;
  }, [sheetData, scopedMonthTabs]);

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

  const monthlySeries = useMemo(() => {
    const base = buildMonthlySeries(
      filteredSheetData,
      activeMetric,
      schema.percentCols,
      schema.attType
    );
    return base.map((pt) => ({
      ...pt,
      regPct: pt.att1 > 0 ? Number(((pt.att4 / pt.att1) * 100).toFixed(1)) : 0,
    }));
  }, [filteredSheetData, activeMetric, schema.percentCols, schema.attType]);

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
      if (sortBy === 'pct_asc') return (a.avgPct ?? 0) - (b.avgPct ?? 0);
      if (sortBy === 'name_asc') return a.label.localeCompare(b.label);
      if (sortBy === 'name_desc') return b.label.localeCompare(a.label);
      return 0;
    });
    return list;
  }, [leaderboardRaw, sortBy, isOneFour]);

  const ageDonut = useMemo(
    () => buildDemographicOrTierDonut(filteredRows, schema.numericCols, leaderboard),
    [filteredRows, schema.numericCols, leaderboard]
  );

  const genderDonut = useMemo(
    () => buildGenderDonut(filteredRows, schema.numericCols),
    [filteredRows, schema.numericCols]
  );

  const activeDonut = donutMode === 'gender' && genderDonut ? genderDonut : ageDonut;
  const donutTotal = useMemo(
    () => activeDonut.slices.reduce((acc, s) => acc + (s.value || 0), 0),
    [activeDonut]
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

  // Smart Auto-Insights
  const insights = useMemo(() => {
    const nonZeroMonths = monthlySeries.filter((m) =>
      isOneFour ? m.att1 > 0 : (isPctMetric ? m.avg : m.sum) > 0
    );
    const peakMonth = nonZeroMonths.length
      ? [...nonZeroMonths].sort(
          (a, b) =>
            (isOneFour ? b.att1 : isPctMetric ? b.avg : b.sum) -
            (isOneFour ? a.att1 : isPctMetric ? a.avg : a.sum)
        )[0]
      : null;

    const withPct = leaderboard.filter((e) => e.avgPct !== null && e.avgPct > 0);
    const bestReg = withPct.length
      ? [...withPct].sort((a, b) => b.avgPct - a.avgPct)[0]
      : null;
    const needsFocus = withPct.filter((e) => e.avgPct < 60).sort((a, b) => a.avgPct - b.avgPct)[0] || null;

    const genderText = genderDonut
      ? (() => {
          const [m, f] = genderDonut.slices;
          const tot = m.value + f.value;
          if (!tot) return null;
          return `M ${Math.round((m.value / tot) * 100)}% • F ${Math.round((f.value / tot) * 100)}%`;
        })()
      : null;

    return { peakMonth, bestReg, needsFocus, genderText };
  }, [monthlySeries, leaderboard, isOneFour, isPctMetric, genderDonut]);

  // Filtered regularity circles by tier
  const filteredCircles = useMemo(() => {
    if (circleTier === 'ALL') return leaderboard;
    return leaderboard.filter((item) => {
      const pct = item.avgPct !== null ? item.avgPct : item.sharePct;
      if (circleTier === 'HIGH') return pct >= 80;
      if (circleTier === 'MID') return pct >= 60 && pct < 80;
      return pct < 60;
    });
  }, [leaderboard, circleTier]);

  const tierCounts = useMemo(() => {
    let high = 0;
    let mid = 0;
    let low = 0;
    for (const item of leaderboard) {
      const pct = item.avgPct !== null ? item.avgPct : item.sharePct;
      if (pct >= 80) high += 1;
      else if (pct >= 60) mid += 1;
      else low += 1;
    }
    return { high, mid, low };
  }, [leaderboard]);

  const activeFilterCount =
    (scopeMonth !== 'ALL' ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0) +
    Object.values(columnFilters).filter((v) => v && v !== 'ALL').length;

  function clearAllFilters() {
    setScopeMonth('ALL');
    setSearchQuery('');
    setColumnFilters({});
  }

  async function handleCopyWhatsAppReport() {
    const scopeLabel = scopeMonth === 'ALL' ? 'Full Year' : scopeMonth;
    const top3 = leaderboard
      .slice(0, 5)
      .map(
        (item, i) =>
          `${i + 1}. ${item.label}: ${
            isOneFour
              ? `1Att ${item.att1Avg} | 4Att ${item.att4Avg} (${item.avgPct ?? 0}%)`
              : `${item.displayValue}`
          }`
      )
      .join('\n');

    const lines = [
      `📊 *${managementName} — ${yearName} (${scopeLabel})*`,
      `• ${keyColumn || 'Branches'}: ${kpis.entityCount}`,
      isOneFour
        ? `• 4-Week Regularity: *${kpis.overallPct ?? 0}%* (4Att ${kpis.att4Grand.toLocaleString()} / 1Att ${kpis.att1Grand.toLocaleString()})`
        : `• Overall: *${kpis.overallPct !== null ? `${kpis.overallPct}%` : kpis.totalMetricSum.toLocaleString()}*`,
      insights.peakMonth
        ? `• Peak Month: *${insights.peakMonth.shortMonth}* (${isOneFour ? insights.peakMonth.att1 : insights.peakMonth.sum})`
        : '',
      insights.bestReg
        ? `• Highest Regularity: *${insights.bestReg.label}* (${insights.bestReg.avgPct}%)`
        : '',
      '',
      `🏆 *Top ${Math.min(5, leaderboard.length)}:*`,
      top3,
    ].filter(Boolean);

    const text = lines.join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      window.prompt('Copy summary:', text);
    }
  }

  const barData = useMemo(
    () => leaderboard.slice(0, barLimit),
    [leaderboard, barLimit]
  );

  return (
    <div className="dashboard-container">
      {/* Smart Insights Ribbon */}
      {(insights.peakMonth || insights.bestReg || insights.needsFocus || insights.genderText) && (
        <div className="insights-ribbon">
          <span className="insights-title">
            <Sparkles size={14} />
            Smart Insights
          </span>
          <div className="insights-chips">
            {insights.peakMonth && (
              <span className="insight-chip chip-indigo">
                <Flame size={13} />
                Peak Month: <strong>{insights.peakMonth.shortMonth}</strong> (
                {isOneFour ? insights.peakMonth.att1 : insights.peakMonth.sum})
              </span>
            )}
            {insights.bestReg && (
              <button
                type="button"
                className="insight-chip chip-emerald"
                onClick={() => onSelectEntityMultiYear(insights.bestReg.label)}
              >
                <Award size={13} />
                Top Regularity: <strong>{insights.bestReg.label}</strong> ({insights.bestReg.avgPct}%)
              </button>
            )}
            {insights.needsFocus && (
              <button
                type="button"
                className="insight-chip chip-amber"
                onClick={() => onSelectEntityMultiYear(insights.needsFocus.label)}
              >
                <AlertTriangle size={13} />
                Needs Focus: <strong>{insights.needsFocus.label}</strong> ({insights.needsFocus.avgPct}%)
              </button>
            )}
            {insights.genderText && (
              <button
                type="button"
                className="insight-chip chip-pink"
                onClick={() => setDonutMode((m) => (m === 'gender' ? 'age' : 'gender'))}
              >
                <Users size={13} />
                Gender: <strong>{insights.genderText}</strong>
              </button>
            )}
          </div>
        </div>
      )}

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
            <span>Period:</span>
            <select
              value={scopeMonth}
              onChange={(e) => setScopeMonth(e.target.value)}
            >
              <option value="ALL">All Months ({monthTabs.length})</option>
              <optgroup label="Quarters & Halves">
                <option value="Q1">Q1 (Jan – Mar)</option>
                <option value="Q2">Q2 (Apr – Jun)</option>
                <option value="Q3">Q3 (Jul – Sep)</option>
                <option value="Q4">Q4 (Oct – Dec)</option>
                <option value="H1">H1 (Jan – Jun)</option>
                <option value="H2">H2 (Jul – Dec)</option>
              </optgroup>
              <optgroup label="Individual Months">
                {monthTabs.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </optgroup>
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
              <option value="pct_desc">Highest Regularity %</option>
              <option value="pct_asc">Lowest Regularity %</option>
              <option value="name_asc">Name (A → Z)</option>
              <option value="name_desc">Name (Z → A)</option>
            </select>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-compact"
            onClick={handleCopyWhatsAppReport}
            title="Copy formatted WhatsApp summary report"
          >
            {copiedSummary ? <Check size={14} /> : <Copy size={14} />}
            <span>{copiedSummary ? 'Copied!' : 'Summary'}</span>
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={() => window.print()}
            title="Print or Save as PDF"
          >
            <Printer size={15} />
          </button>

          {activeFilterCount > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-compact"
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
                {trendChartType === 'pct' && isOneFour
                  ? 'Monthly 4-Week Regularity % across Jan–Dec'
                  : isOneFour
                    ? `1 Attendance vs 4 Attendance (${activeMetric}) across Jan–Dec`
                    : `${activeMetric || 'Records'} across Jan–Dec`}
              </p>
            </div>
            <div className="mini-toggle-group" role="group" aria-label="Trend Chart Type">
              <button
                type="button"
                className={`mini-toggle-btn ${trendChartType === 'area' ? 'active' : ''}`}
                onClick={() => setTrendChartType('area')}
              >
                Area
              </button>
              <button
                type="button"
                className={`mini-toggle-btn ${trendChartType === 'bar' ? 'active' : ''}`}
                onClick={() => setTrendChartType('bar')}
              >
                Bar
              </button>
              <button
                type="button"
                className={`mini-toggle-btn ${trendChartType === 'line' ? 'active' : ''}`}
                onClick={() => setTrendChartType('line')}
              >
                Line
              </button>
              {isOneFour && (
                <button
                  type="button"
                  className={`mini-toggle-btn ${trendChartType === 'pct' ? 'active' : ''}`}
                  onClick={() => setTrendChartType('pct')}
                >
                  Reg %
                </button>
              )}
            </div>
          </div>
          <div className="chart-body">
            <ResponsiveContainer width="100%" height={275}>
              {trendChartType === 'bar' ? (
                <BarChart
                  data={monthlySeries}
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
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  {isOneFour ? (
                    <>
                      <Bar dataKey="att1" name="1 Attendance" fill="#6366f1" radius={[5, 5, 0, 0]} />
                      <Bar dataKey="att4" name="4 Attendance" fill="#10b981" radius={[5, 5, 0, 0]} />
                    </>
                  ) : (
                    <Bar
                      dataKey={isPctMetric ? 'avg' : activeMetric ? 'sum' : 'rows'}
                      name={activeMetric || 'Rows'}
                      fill="#6366f1"
                      radius={[5, 5, 0, 0]}
                    />
                  )}
                </BarChart>
              ) : trendChartType === 'line' || trendChartType === 'pct' ? (
                <LineChart
                  data={monthlySeries}
                  margin={{ top: 10, right: 16, left: -8, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="shortMonth" stroke="var(--text-muted)" fontSize={12} />
                  <YAxis
                    stroke="var(--text-muted)"
                    fontSize={12}
                    domain={trendChartType === 'pct' ? [0, 100] : ['auto', 'auto']}
                    unit={trendChartType === 'pct' ? '%' : ''}
                  />
                  <Tooltip
                    contentStyle={{
                      background: 'var(--surface-solid)',
                      border: '1px solid var(--border)',
                      borderRadius: '10px',
                      fontSize: '12.5px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  {trendChartType === 'pct' && isOneFour ? (
                    <Line
                      type="monotone"
                      dataKey="regPct"
                      name="Regularity %"
                      stroke="#ec4899"
                      strokeWidth={2.8}
                      dot={{ r: 4, fill: '#ec4899' }}
                    />
                  ) : isOneFour ? (
                    <>
                      <Line
                        type="monotone"
                        dataKey="att1"
                        name="1 Attendance"
                        stroke="#6366f1"
                        strokeWidth={2.6}
                        dot={{ r: 3.5 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="att4"
                        name="4 Attendance"
                        stroke="#10b981"
                        strokeWidth={2.6}
                        dot={{ r: 3.5 }}
                      />
                    </>
                  ) : (
                    <Line
                      type="monotone"
                      dataKey={isPctMetric ? 'avg' : activeMetric ? 'sum' : 'rows'}
                      name={activeMetric || 'Rows'}
                      stroke="#6366f1"
                      strokeWidth={2.6}
                      dot={{ r: 3.5 }}
                    />
                  )}
                </LineChart>
              ) : (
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
              )}
            </ResponsiveContainer>
          </div>
        </div>

        <div className="chart-card">
          <div className="chart-card-head">
            <div>
              <h3>{activeDonut.title}</h3>
              <p>{activeDonut.subtitle}</p>
            </div>
            {genderDonut && (
              <div className="mini-toggle-group" role="group" aria-label="Breakdown Mode">
                <button
                  type="button"
                  className={`mini-toggle-btn ${donutMode === 'age' ? 'active' : ''}`}
                  onClick={() => setDonutMode('age')}
                >
                  Age Groups
                </button>
                <button
                  type="button"
                  className={`mini-toggle-btn ${donutMode === 'gender' ? 'active' : ''}`}
                  onClick={() => setDonutMode('gender')}
                >
                  M / F Split
                </button>
              </div>
            )}
          </div>
          <div className="chart-body">
            {activeDonut.slices.length === 0 ? (
              <div className="chart-empty">No chart data for current filter.</div>
            ) : (
              <>
                <ResponsiveContainer width="100%" height={235}>
                  <PieChart>
                    <Pie
                      data={activeDonut.slices}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={58}
                      outerRadius={90}
                      paddingAngle={3}
                    >
                      {activeDonut.slices.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value) => [
                        `${Number(value).toLocaleString()} (${
                          donutTotal > 0 ? Math.round((Number(value) / donutTotal) * 100) : 0
                        }%)`,
                        'Count',
                      ]}
                      contentStyle={{
                        background: 'var(--surface-solid)',
                        border: '1px solid var(--border)',
                        borderRadius: '10px',
                        fontSize: '12.5px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="donut-legend-pills">
                  {activeDonut.slices.map((s) => {
                    const share = donutTotal > 0 ? Math.round((s.value / donutTotal) * 100) : 0;
                    return (
                      <span key={s.name} className="donut-legend-pill">
                        <span className="legend-dot" style={{ background: s.color }} />
                        <span>{s.name}</span>
                        <strong>{share}%</strong>
                      </span>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Charts Row 2: Branch Church Comparison Bar Graph */}
      <div className="chart-card">
        <div className="chart-card-head">
          <div>
            <h3>
              {keyColumn || 'Branch Church'} Comparison Bar Graph (
              {barLimit >= leaderboard.length ? `All ${leaderboard.length}` : `Top ${Math.min(barLimit, leaderboard.length)}`})
            </h3>
            <p>
              Click any bar or circle below to open its <strong>Every-Year Attendance Dashboard</strong>
            </p>
          </div>
          <div className="dash-filter-controls">
            {isOneFour && (
              <div className="mini-toggle-group" role="group" aria-label="Bar Metric">
                <button
                  type="button"
                  className={`mini-toggle-btn ${barMode === 'avg' ? 'active' : ''}`}
                  onClick={() => setBarMode('avg')}
                >
                  Monthly Avg
                </button>
                <button
                  type="button"
                  className={`mini-toggle-btn ${barMode === 'total' ? 'active' : ''}`}
                  onClick={() => setBarMode('total')}
                >
                  Total Sum
                </button>
                <button
                  type="button"
                  className={`mini-toggle-btn ${barMode === 'pct' ? 'active' : ''}`}
                  onClick={() => setBarMode('pct')}
                >
                  Regularity %
                </button>
              </div>
            )}
            {leaderboard.length > 10 && (
              <div className="mini-toggle-group" role="group" aria-label="Bar Count">
                <button
                  type="button"
                  className={`mini-toggle-btn ${barLimit === 10 ? 'active' : ''}`}
                  onClick={() => setBarLimit(10)}
                >
                  Top 10
                </button>
                <button
                  type="button"
                  className={`mini-toggle-btn ${barLimit > 10 ? 'active' : ''}`}
                  onClick={() => setBarLimit(999)}
                >
                  All ({leaderboard.length})
                </button>
              </div>
            )}
          </div>
        </div>
        <div className="chart-body">
          {barData.length === 0 ? (
            <div className="chart-empty">No matching records.</div>
          ) : (
            <ResponsiveContainer width="100%" height={295}>
              <BarChart
                data={barData}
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
                <YAxis
                  stroke="var(--text-muted)"
                  fontSize={12}
                  domain={barMode === 'pct' && isOneFour ? [0, 100] : ['auto', 'auto']}
                  unit={barMode === 'pct' && isOneFour ? '%' : ''}
                />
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
                  barMode === 'pct' ? (
                    <Bar
                      dataKey="avgPct"
                      name="4-Week Regularity %"
                      fill="#ec4899"
                      radius={[6, 6, 0, 0]}
                      cursor="pointer"
                      onClick={(data) => data?.label && onSelectEntityMultiYear(data.label)}
                    />
                  ) : (
                    <>
                      <Bar
                        dataKey={barMode === 'total' ? 'att1Sum' : 'att1Avg'}
                        name={barMode === 'total' ? '1 Attendance (Total)' : '1 Attendance (Avg)'}
                        fill="#6366f1"
                        radius={[6, 6, 0, 0]}
                        cursor="pointer"
                        onClick={(data) => data?.label && onSelectEntityMultiYear(data.label)}
                      />
                      <Bar
                        dataKey={barMode === 'total' ? 'att4Sum' : 'att4Avg'}
                        name={barMode === 'total' ? '4 Attendance (Total)' : '4 Attendance (Avg)'}
                        fill="#10b981"
                        radius={[6, 6, 0, 0]}
                        cursor="pointer"
                        onClick={(data) => data?.label && onSelectEntityMultiYear(data.label)}
                      />
                    </>
                  )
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

      {/* Percentage Circles Grid with Tier Filter Pills */}
      <div className="chart-card">
        <div className="chart-card-head">
          <div>
            <h3>
              {keyColumn || 'Branch Church'} Regularity Circles ({filteredCircles.length})
            </h3>
            <p>
              Select any card (e.g. <strong>Nellore</strong>) to view attendance across <strong>every year</strong>
            </p>
          </div>
          <div className="mini-toggle-group" role="group" aria-label="Filter by Regularity Tier">
            <button
              type="button"
              className={`mini-toggle-btn ${circleTier === 'ALL' ? 'active' : ''}`}
              onClick={() => setCircleTier('ALL')}
            >
              All ({leaderboard.length})
            </button>
            <button
              type="button"
              className={`mini-toggle-btn tier-high ${circleTier === 'HIGH' ? 'active' : ''}`}
              onClick={() => setCircleTier('HIGH')}
            >
              ≥80% ({tierCounts.high})
            </button>
            <button
              type="button"
              className={`mini-toggle-btn tier-mid ${circleTier === 'MID' ? 'active' : ''}`}
              onClick={() => setCircleTier('MID')}
            >
              60–79% ({tierCounts.mid})
            </button>
            <button
              type="button"
              className={`mini-toggle-btn tier-low ${circleTier === 'LOW' ? 'active' : ''}`}
              onClick={() => setCircleTier('LOW')}
            >
              &lt;60% ({tierCounts.low})
            </button>
          </div>
        </div>
        {filteredCircles.length === 0 ? (
          <div className="chart-empty">No branches match this regularity tier.</div>
        ) : (
          <div className="circles-grid">
            {filteredCircles.map((item, idx) => {
              const rankIdx = leaderboard.findIndex(
                (x) => normalizeKey(x.label) === normalizeKey(item.label)
              );
              const pctVal = item.avgPct !== null ? item.avgPct : item.sharePct;
              const sub = isOneFour
                ? `#${rankIdx + 1} • 1Att: ${item.att1Avg} | 4Att: ${item.att4Avg}`
                : `#${rankIdx + 1} • ${item.displayValue}`;
              return (
                <button
                  key={normalizeKey(item.label) + idx}
                  type="button"
                  className="circle-card"
                  onClick={() => onSelectEntityMultiYear(item.label)}
                >
                  {rankIdx < 3 && (
                    <span className={`rank-ribbon rank-${rankIdx + 1}`}>
                      {rankIdx === 0 ? '🥇' : rankIdx === 1 ? '🥈' : '🥉'} #{rankIdx + 1}
                    </span>
                  )}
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
