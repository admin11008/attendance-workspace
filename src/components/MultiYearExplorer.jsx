import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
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
} from 'lucide-react';
import {
  collectAllEntitiesAcrossYears,
  buildMultiYearEntityReport,
} from '../utils/analytics';
import {
  extractColumns,
  formatCellValue,
  getRowValue,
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
  const [yearFilter, setYearFilter] = useState('ALL');
  const [monthFilter, setMonthFilter] = useState('ALL');
  const [attTypeFilter, setAttTypeFilter] = useState('ALL');
  const [tableSort, setTableSort] = useState({ col: '_year', dir: 'desc' });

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

  const tableColumns = useMemo(() => {
    if (!report) return [];
    const base = extractColumns(report.detailedRows).filter(
      (c) => !c.startsWith('_')
    );
    return ['_year', '_month', ...base];
  }, [report]);

  const filteredDetailedRows = useMemo(() => {
    if (!report) return [];
    let rows = report.detailedRows.filter((r) => {
      if (yearFilter !== 'ALL' && r._year !== yearFilter) return false;
      if (monthFilter !== 'ALL' && r._month !== monthFilter) return false;
      if (attTypeFilter !== 'ALL' && report.attType) {
        if (normalizeKey(getRowValue(r, report.attType.column)) !== normalizeKey(attTypeFilter)) {
          return false;
        }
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
  }, [report, yearFilter, monthFilter, attTypeFilter, tableSort]);

  function toggleSort(col) {
    setTableSort((prev) =>
      prev.col === col
        ? { col, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { col, dir: 'asc' }
    );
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

  // Show years that actually have data in the line chart to keep it super readable
  const activeYearsForLine = (report?.yearlySummaries || []).filter(
    (ys) => ys.monthsPresent > 0
  );

  return (
    <div className="dashboard-container">
      {/* Entity (A1) Picker Header */}
      <div className="multiyear-picker-card">
        <div className="multiyear-picker-left">
          <span className="drawer-eyebrow">
            Every-Year Attendance Analysis &middot; Key (A1): {keyColumn || 'Branch Church'}
          </span>
          <h2>{activeEntity}</h2>
          <p className="workspace-sub">
            Comparing <strong>{activeEntity}</strong> across{' '}
            <strong>{years.length}</strong> year{years.length === 1 ? '' : 's'} in{' '}
            {managementName}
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
        </div>
      </div>

      {/* Year-by-Year Percentage Circles */}
      {report && (
        <>
          <div className="year-circles-grid">
            {report.yearlySummaries.map((ys, idx) => {
              const prev = idx > 0 ? report.yearlySummaries[idx - 1] : null;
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

              return (
                <div key={ys.yearId} className="year-summary-card">
                  <CircularProgress
                    percentage={ys.monthsPresent > 0 ? currentScore : 0}
                    size={88}
                    strokeWidth={8}
                    label={ys.year}
                    sublabel={`${ys.monthsPresent}/${ys.totalTabs} mo`}
                  />
                  <div className="year-card-stats">
                    {isOneFour ? (
                      <>
                        <div className="stat-line">
                          <span>1 Att Avg:</span>
                          <strong>{ys.att1Avg}</strong>
                          <span>&middot;</span>
                          <span>4 Att Avg:</span>
                          <strong>{ys.att4Avg}</strong>
                        </div>
                      </>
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

          {/* Multi-Year Charts: YoY Grouped Bar + Monthly Overlay Line */}
          <div className="charts-grid-2">
            <div className="chart-card">
              <div className="chart-card-head">
                <div>
                  <h3>Year-over-Year Attendance ({activeEntity})</h3>
                  <p>
                    {isOneFour
                      ? 'Monthly average 1 Attendance vs 4 Attendance per year'
                      : 'Comparing every year side-by-side'}
                  </p>
                </div>
              </div>
              <div className="chart-body">
                <ResponsiveContainer width="100%" height={270}>
                  <BarChart
                    data={report.yearlySummaries}
                    margin={{ top: 10, right: 16, left: -8, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="year" stroke="var(--text-muted)" fontSize={12} />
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
                          report.yearlySummaries.some((y) => y.avgPct !== null)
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
                        background: 'var(--surface)',
                        border: '1px solid var(--border)',
                        borderRadius: '8px',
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
