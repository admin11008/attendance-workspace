import { useEffect, useMemo, useState, useCallback, useRef, lazy, Suspense } from 'react';
import {
  Building2,
  Calendar,
  Search,
  LogOut,
  RefreshCw,
  Sun,
  Moon,
  Settings,
  Download,
  KeyRound,
  AlertCircle,
  ArrowUpDown,
  ChevronRight,
  FolderOpen,
  FileSpreadsheet,
  X,
  BarChart3,
  Layers,
  Table2,
  Filter,
  GitCompareArrows,
  ShieldCheck,
  Columns3,
  Printer,
  Copy,
  Check,
} from 'lucide-react';
import { callAppsScript } from '../services/api';
import { readCache, writeCache } from '../services/cache';
import {
  sortMonthTabs,
  extractColumns,
  extractShortYear,
  detectKeyColumn,
  filterRows,
  getRowValue,
  getA1Value,
  normalizeKey,
  normalizeSheetData,
  formatCellValue,
  hasRowNumericData,
  parseNumber,
} from '../utils/matching';

function pickDefaultMonth(sheetObj = {}, keyColumn = '') {
  const tabs = sortMonthTabs(Object.keys(sheetObj || {}));
  if (!tabs.length) return '';
  for (let i = tabs.length - 1; i >= 0; i--) {
    const rows = sheetObj[tabs[i]] || [];
    if (rows.some((r) => hasRowNumericData(r, keyColumn))) {
      return tabs[i];
    }
  }
  return tabs[0];
}

function pickDefaultYear(list = []) {
  if (!list.length) return null;
  const currentYr = new Date().getFullYear();
  const exactCurrent = list.find((y) => Number(extractShortYear(y.name)) === currentYr);
  if (exactCurrent) return exactCurrent;
  const latestNotFuture = list.find((y) => {
    const n = Number(extractShortYear(y.name));
    return !Number.isNaN(n) && n <= currentYr;
  });
  return latestNotFuture || list[0];
}
import { analyzeSchema } from '../utils/analytics';
const AnalyticsDashboard = lazy(() => import('./AnalyticsDashboard'));
const MultiYearExplorer = lazy(() => import('./MultiYearExplorer'));
const PeriodCompare = lazy(() => import('./PeriodCompare'));
const AdminPanel = lazy(() => import('./AdminPanel'));

export default function Workspace({
  session,
  theme,
  onToggleTheme,
  onOpenConfig,
  onUpdateManagements,
  onLogout,
  onSessionExpired,
  isAppInstalled = false,
  onOpenInstall,
}) {
  const { idToken, user, managements, demoMode, isAdmin } = session;

  // View Mode: 'dashboard' | 'compare' | 'multiyear' | 'table' | 'admin'
  const [activeView, setActiveView] = useState('dashboard');

  // Level 1: Management
  const [selectedMgmt, setSelectedMgmt] = useState(managements[0] || null);

  // Level 2: Year
  const [years, setYears] = useState([]);
  const [selectedYear, setSelectedYear] = useState(null);
  const [loadingYears, setLoadingYears] = useState(false);

  // Level 3: Month tabs & Sheet Data (plus multi-year cache per management)
  const [allYearsCache, setAllYearsCache] = useState({});
  const [loadingAllYears, setLoadingAllYears] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState('');
  const [loadingSheet, setLoadingSheet] = useState(false);

  // Multi-Year Entity selection (e.g. "Nellore")
  const [multiYearEntity, setMultiYearEntity] = useState('');

  // Table Controls & Row Matching (A1 is always default key column)
  const [searchQuery, setSearchQuery] = useState('');
  const [keyColumn, setKeyColumn] = useState('');
  const [keyOnlySearch, setKeyOnlySearch] = useState(false);
  const [hideEmptyTableRows, setHideEmptyTableRows] = useState(false);
  const [compactTable, setCompactTable] = useState(false);
  const [hiddenCols, setHiddenCols] = useState([]);
  const [showColPicker, setShowColPicker] = useState(false);
  const [copiedTableSummary, setCopiedTableSummary] = useState(false);
  const [columnFilters, setColumnFilters] = useState({});
  const [sortState, setSortState] = useState({ col: '', dir: 'asc' });
  const [error, setError] = useState('');

  // Live Auto-Sync state (syncs new Drive folders, new Year sheets, and live Sheet edits)
  const [autoSync, setAutoSync] = useState(() => {
    const saved = localStorage.getItem('attendance_autosync');
    return saved === null ? true : saved === 'true';
  });
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(() => new Date());
  const lastSyncMsRef = useRef(Date.now());
  const syncingRef = useRef(false);

  const toggleAutoSync = useCallback(() => {
    setAutoSync((prev) => {
      const next = !prev;
      localStorage.setItem('attendance_autosync', String(next));
      return next;
    });
  }, []);

  const sheetData = useMemo(
    () => (selectedYear ? allYearsCache[selectedYear.id] || {} : {}),
    [selectedYear, allYearsCache]
  );

  // Fetch Years when Management changes (0ms instant render from cache + silent background refresh!)
  const loadYears = useCallback(
    async (mgmt) => {
      if (!mgmt) return;
      setError('');
      setColumnFilters({});

      const cachedYears = readCache(user.email, 'years', mgmt.id);
      if (cachedYears && cachedYears.length > 0) {
        setYears(cachedYears);
        setSelectedYear((prev) =>
          prev && cachedYears.some((y) => y.id === prev.id)
            ? prev
            : pickDefaultYear(cachedYears)
        );
        // Hydrate cached sheet data for all known years instantly (0ms!)
        const hydrated = {};
        for (const y of cachedYears) {
          const cachedSheet = readCache(user.email, 'sheet', y.id);
          if (cachedSheet) hydrated[y.id] = cachedSheet;
        }
        if (Object.keys(hydrated).length > 0) {
          setAllYearsCache((prev) => ({ ...hydrated, ...prev }));
        }
        setLoadingYears(false);
      } else {
        setLoadingYears(true);
        setYears([]);
        setSelectedYear(null);
        setAllYearsCache({});
        setSelectedMonth('');
      }

      try {
        const res = await callAppsScript(
          { action: 'listYears', folderId: mgmt.id, idToken },
          { demoMode }
        );
        const list = res.years || [];
        writeCache(user.email, 'years', mgmt.id, list);
        setYears(list);
        setSelectedYear((prev) =>
          prev && list.some((y) => y.id === prev.id) ? prev : pickDefaultYear(list)
        );
      } catch (err) {
        if (err.code === 'TOKEN_EXPIRED') {
          onSessionExpired(err.message);
          return;
        }
        if (!cachedYears) {
          setError(err.message || 'Failed to load years for this management.');
        }
      } finally {
        setLoadingYears(false);
      }
    },
    [idToken, demoMode, user.email, onSessionExpired]
  );

  // Fetch Sheet Data for a single Year (0ms from cache + background refresh!)
  const loadSheetData = useCallback(
    async (yearObj, force = false) => {
      if (!yearObj) return;
      const cached = allYearsCache[yearObj.id] || readCache(user.email, 'sheet', yearObj.id);
      if (cached) {
        if (!allYearsCache[yearObj.id]) {
          setAllYearsCache((prev) => ({ ...prev, [yearObj.id]: cached }));
        }
        const tabs = sortMonthTabs(Object.keys(cached));
        if (tabs.length > 0 && !cached[selectedMonth]) {
          setSelectedMonth(pickDefaultMonth(cached));
        }
        if (!force) {
          // Silent background revalidation without showing skeleton
          callAppsScript(
            { action: 'getSheetData', fileId: yearObj.id, idToken },
            { demoMode }
          )
            .then((res) => {
              const fresh = normalizeSheetData(res.data || {});
              writeCache(user.email, 'sheet', yearObj.id, fresh);
              setAllYearsCache((prev) => ({ ...prev, [yearObj.id]: fresh }));
            })
            .catch(() => {});
          return;
        }
      }

      setLoadingSheet(true);
      setError('');

      try {
        const res = await callAppsScript(
          { action: 'getSheetData', fileId: yearObj.id, idToken },
          { demoMode }
        );
        const data = normalizeSheetData(res.data || {});
        writeCache(user.email, 'sheet', yearObj.id, data);
        setAllYearsCache((prev) => ({ ...prev, [yearObj.id]: data }));
        const tabs = sortMonthTabs(Object.keys(data));
        if (tabs.length > 0) {
          setSelectedMonth(pickDefaultMonth(data));
        }
      } catch (err) {
        if (err.code === 'TOKEN_EXPIRED') {
          onSessionExpired(err.message);
          return;
        }
        setError(err.message || 'Failed to load sheet data.');
      } finally {
        setLoadingSheet(false);
      }
    },
    [idToken, demoMode, user.email, allYearsCache, selectedMonth, onSessionExpired]
  );

  // Fetch ALL years progressively (hydrates cached years in 0ms, fetches missing in small fast batches!)
  const ensureAllYearsLoaded = useCallback(async () => {
    if (!years.length) return;

    // First hydrate any years already in localStorage cache (0ms!)
    const fromStorage = {};
    for (const y of years) {
      if (!allYearsCache[y.id]) {
        const c = readCache(user.email, 'sheet', y.id);
        if (c) fromStorage[y.id] = c;
      }
    }
    if (Object.keys(fromStorage).length > 0) {
      setAllYearsCache((prev) => ({ ...fromStorage, ...prev }));
    }

    const missing = years.filter((y) => !allYearsCache[y.id] && !fromStorage[y.id]);
    if (!missing.length) return;

    // Only show full loader if we have fewer than 2 years loaded so far
    const alreadyLoadedCount = years.length - missing.length;
    if (alreadyLoadedCount < 2) setLoadingAllYears(true);
    setError('');

    try {
      // Fetch in fast parallel batches of 3 so the UI renders immediately as batches arrive
      for (let i = 0; i < missing.length; i += 3) {
        const batch = missing.slice(i, i + 3);
        const results = await Promise.all(
          batch.map(async (y) => {
            const res = await callAppsScript(
              { action: 'getSheetData', fileId: y.id, idToken },
              { demoMode }
            );
            const normalized = normalizeSheetData(res.data || {});
            writeCache(user.email, 'sheet', y.id, normalized);
            return [y.id, normalized];
          })
        );
        setAllYearsCache((prev) => {
          const next = { ...prev };
          for (const [id, data] of results) next[id] = data;
          return next;
        });
        setLoadingAllYears(false);
      }
    } catch (err) {
      if (err.code === 'TOKEN_EXPIRED') {
        onSessionExpired(err.message);
        return;
      }
      setError(err.message || 'Failed to load all years for comparison.');
    } finally {
      setLoadingAllYears(false);
    }
  }, [years, allYearsCache, idToken, demoMode, user.email, onSessionExpired]);

  useEffect(() => {
    if (selectedMgmt) {
      loadYears(selectedMgmt);
    }
  }, [selectedMgmt, loadYears]);

  useEffect(() => {
    if (selectedYear) {
      loadSheetData(selectedYear, false);
    }
  }, [selectedYear]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if ((activeView === 'multiyear' || activeView === 'compare') && years.length > 0) {
      ensureAllYearsLoaded();
    }
  }, [activeView, years, ensureAllYearsLoaded]);

  /**
   * Live Auto-Sync: Silently checks Drive for new Management folders,
   * new Year sheets, and live cell edits in Google Sheets without
   * clearing the user's current view, search, or filters.
   */
  const syncLive = useCallback(
    async ({ force = false } = {}) => {
      if (syncingRef.current) return;
      const now = Date.now();
      if (!force && now - lastSyncMsRef.current < 25000) return;

      syncingRef.current = true;
      setIsSyncing(true);
      try {
        // 1. Refresh authorized Management folders from Drive
        const mgmtRes = await callAppsScript(
          { action: 'listManagements', idToken },
          { demoMode }
        );
        const latestMgmts = mgmtRes.managements || [];
        if (onUpdateManagements) {
          onUpdateManagements(latestMgmts);
        }

        const activeMgmt =
          latestMgmts.find((m) => m.id === selectedMgmt?.id) ||
          latestMgmts[0] ||
          null;
        if (!selectedMgmt && activeMgmt) {
          setSelectedMgmt(activeMgmt);
        }

        // 2. Refresh Year sheets for the active Management
        if (activeMgmt) {
          const yearRes = await callAppsScript(
            { action: 'listYears', folderId: activeMgmt.id, idToken },
            { demoMode }
          );
          const latestYears = yearRes.years || [];
          setYears(latestYears);

          const activeYear =
            latestYears.find((y) => y.id === selectedYear?.id) ||
            latestYears[0] ||
            null;
          if (!selectedYear && activeYear) {
            setSelectedYear(activeYear);
          }

          // 3. Refresh active year sheet cleanly (no heavy 10-sheet spam on background tick)
          if (activeYear) {
            const sheetRes = await callAppsScript(
              { action: 'getSheetData', fileId: activeYear.id, idToken },
              { demoMode }
            );
            const normalized = normalizeSheetData(sheetRes.data || {});
            writeCache(user.email, 'sheet', activeYear.id, normalized);
            setAllYearsCache((prev) => ({ ...prev, [activeYear.id]: normalized }));
          }
        }

        lastSyncMsRef.current = Date.now();
        setLastSyncedAt(new Date());
      } catch (err) {
        if (err.code === 'TOKEN_EXPIRED') {
          onSessionExpired(err.message);
        }
      } finally {
        syncingRef.current = false;
        setIsSyncing(false);
      }
    },
    [
      idToken,
      demoMode,
      onUpdateManagements,
      selectedMgmt,
      selectedYear,
      activeView,
      onSessionExpired,
    ]
  );

  // Auto-sync every 30 seconds while tab is visible + instant sync when switching back from Google Sheets/Drive
  useEffect(() => {
    if (!autoSync) return;

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        syncLive({ force: false });
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncLive({ force: false });
      }
    }, 180000);

    return () => {
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      clearInterval(interval);
    };
  }, [autoSync, syncLive]);

  const monthTabs = useMemo(
    () => sortMonthTabs(Object.keys(sheetData)),
    [sheetData]
  );

  const currentRows = useMemo(
    () => (selectedMonth ? sheetData[selectedMonth] || [] : []),
    [sheetData, selectedMonth]
  );

  const columns = useMemo(() => extractColumns(currentRows), [currentRows]);

  // Always default Key Column to Cell A1 (columns[0])
  useEffect(() => {
    if (columns.length > 0) {
      const stillValid = columns.some(
        (c) => normalizeKey(c) === normalizeKey(keyColumn)
      );
      if (!stillValid) {
        setKeyColumn(detectKeyColumn(columns));
      }
    }
  }, [columns, keyColumn]);

  const tableSchema = useMemo(
    () => analyzeSchema(currentRows, keyColumn),
    [currentRows, keyColumn]
  );

  const displayRows = useMemo(() => {
    let filtered = filterRows(
      currentRows,
      searchQuery,
      keyColumn,
      keyOnlySearch,
      columnFilters
    );
    if (hideEmptyTableRows) {
      filtered = filtered.filter((r) =>
        hasRowNumericData(r, keyColumn, tableSchema.attType?.column)
      );
    }
    if (!sortState.col) return filtered;

    return [...filtered].sort((a, b) => {
      const valA = getRowValue(a, sortState.col);
      const valB = getRowValue(b, sortState.col);
      const numA = parseFloat(String(valA).replace(/[^0-9.-]/g, ''));
      const numB = parseFloat(String(valB).replace(/[^0-9.-]/g, ''));

      let cmp = 0;
      if (
        !Number.isNaN(numA) &&
        !Number.isNaN(numB) &&
        String(valA).match(/^\s*-?\d/) &&
        String(valB).match(/^\s*-?\d/)
      ) {
        cmp = numA - numB;
      } else {
        cmp = normalizeKey(valA).localeCompare(normalizeKey(valB));
      }
      return sortState.dir === 'asc' ? cmp : -cmp;
    });
  }, [currentRows, searchQuery, keyColumn, keyOnlySearch, hideEmptyTableRows, tableSchema.attType, columnFilters, sortState]);

  const visibleColumns = useMemo(() => {
    if (!hiddenCols.length) return columns;
    const hiddenSet = new Set(hiddenCols);
    const vis = columns.filter((c) => !hiddenSet.has(c) || normalizeKey(c) === normalizeKey(keyColumn));
    return vis.length ? vis : columns;
  }, [columns, hiddenCols, keyColumn]);

  const columnTotals = useMemo(() => {
    const totals = {};
    for (const col of visibleColumns) {
      if (normalizeKey(col) === normalizeKey(keyColumn)) continue;
      if (tableSchema.attType && normalizeKey(col) === normalizeKey(tableSchema.attType.column)) {
        continue;
      }
      const isPct = tableSchema.percentCols.includes(col);
      let sum = 0;
      let count = 0;
      for (const row of displayRows) {
        const n = parseNumber(getRowValue(row, col));
        if (n !== null) {
          sum += n;
          count += 1;
        }
      }
      if (count > 0) {
        totals[col] = isPct
          ? `${(sum / count).toFixed(1)}%`
          : Number.isInteger(sum)
            ? sum.toLocaleString()
            : sum.toFixed(1);
      }
    }
    return totals;
  }, [visibleColumns, displayRows, keyColumn, tableSchema]);

  function toggleColumnVisibility(col) {
    setHiddenCols((prev) =>
      prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]
    );
  }

  function setEssentialColumnsOnly() {
    const keep = new Set([
      normalizeKey(keyColumn),
      normalizeKey(tableSchema.attType?.column || ''),
      normalizeKey(tableSchema.preferredMetric || ''),
    ]);
    const toHide = columns.filter((c) => {
      const nc = normalizeKey(c);
      if (keep.has(nc)) return false;
      if (nc.includes('total') || nc.includes('rate') || nc.includes('%')) return false;
      return true;
    });
    setHiddenCols(toHide);
  }

  async function handleCopyTableSummary() {
    if (!displayRows.length) return;
    const metricCol = tableSchema.preferredMetric || columns[columns.length - 1];
    const lines = [
      `📋 *${selectedMgmt?.name || 'Attendance'} — ${selectedYear?.name || ''} (${selectedMonth})*`,
      `• Rows: ${displayRows.length}`,
      metricCol && columnTotals[metricCol]
        ? `• ${metricCol} Total: *${columnTotals[metricCol]}*`
        : '',
    ].filter(Boolean);
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedTableSummary(true);
      setTimeout(() => setCopiedTableSummary(false), 2000);
    } catch {
      window.prompt('Copy summary:', lines.join('\n'));
    }
  }

  function handleSort(col) {
    setSortState((prev) =>
      prev.col === col
        ? { col, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { col, dir: 'asc' }
    );
  }

  function handleOpenMultiYearForEntity(entityVal) {
    const cleaned = String(entityVal || '').trim();
    if (!cleaned) return;
    setMultiYearEntity(cleaned);
    setActiveView('multiyear');
  }

  function handleExportCsv() {
    if (!columns.length || !displayRows.length) return;
    const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      columns.map(escape).join(','),
      ...displayRows.map((row) =>
        columns.map((c) => escape(getRowValue(row, c))).join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedMgmt?.name || 'management'}_${selectedYear?.name || 'year'}_${selectedMonth || 'month'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="app-shell">
      {/* Top Header */}
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand-mark" style={{ background: 'transparent', padding: 0 }}>
            <img src="/icon.svg" alt="" style={{ width: '100%', height: '100%', borderRadius: '8px' }} />
          </div>
          <div className="brand-text">
            <span className="brand-title">Attendance Workspace</span>
            {demoMode && <span className="demo-pill">Demo Mode</span>}
          </div>
        </div>

        <div className="topbar-right">
          {!isAppInstalled && onOpenInstall && (
            <button
              type="button"
              className="btn btn-install-chip"
              onClick={onOpenInstall}
              title="Install Attendance App on your phone"
            >
              <Download size={14} />
              <span>Install</span>
            </button>
          )}

          <button
            type="button"
            className="icon-btn"
            onClick={onToggleTheme}
            title="Toggle theme"
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={onOpenConfig}
            title="API & Client ID setup"
          >
            <Settings size={17} />
          </button>

          <div className="user-chip" title={user.email}>
            {user.picture ? (
              <img src={user.picture} alt="" className="user-avatar" />
            ) : (
              <span className="user-avatar-fallback">
                {(user.email || 'U')[0].toUpperCase()}
              </span>
            )}
            <span className="user-email">{user.email}</span>
          </div>

          <button
            type="button"
            className="btn btn-logout"
            onClick={onLogout}
            title="Sign out"
          >
            <LogOut size={15} />
            <span>Logout</span>
          </button>
        </div>
      </header>

      <div className="workspace-body">
        {/* Level 1: Management Selector Sidebar */}
        <aside className="mgmt-sidebar" aria-label="Managements">
          <div className="sidebar-label">
            <Building2 size={14} />
            <span>Managements ({managements.length})</span>
          </div>

          {managements.length === 0 ? (
            <div className="sidebar-empty">
              No authorized management folders found for your account.
            </div>
          ) : (
            <nav className="mgmt-list">
              {managements.map((mgmt) => {
                const active = selectedMgmt?.id === mgmt.id;
                return (
                  <button
                    key={mgmt.id}
                    type="button"
                    className={`mgmt-item ${active ? 'active' : ''}`}
                    onClick={() => setSelectedMgmt(mgmt)}
                  >
                    <FolderOpen size={16} />
                    <span className="mgmt-name">{mgmt.name}</span>
                    {active && <ChevronRight size={14} className="mgmt-arrow" />}
                  </button>
                );
              })}
            </nav>
          )}
        </aside>

        {/* Main Workspace Area */}
        <main className="main-panel">
          {/* Level 2: Management Title + Year Selector + View Switcher */}
          <div className="workspace-header">
            <div className="workspace-heading">
              <h1>{selectedMgmt ? selectedMgmt.name : 'Select a Management'}</h1>
              <p className="workspace-sub">
                {selectedYear
                  ? `Year ${selectedYear.name}${keyColumn ? ` • Key (A1): ${keyColumn}` : ''}`
                  : 'Choose a year sheet to view analytics & attendance'}
              </p>
            </div>

            <div className="header-controls">
              <div className="select-wrap">
                <Calendar size={15} className="select-icon" />
                <select
                  aria-label="Select Year"
                  value={selectedYear?.id || ''}
                  disabled={loadingYears || years.length === 0}
                  onChange={(e) => {
                    const found = years.find((y) => y.id === e.target.value);
                    setSelectedYear(found || null);
                  }}
                >
                  {loadingYears && <option value="">Loading years...</option>}
                  {!loadingYears && years.length === 0 && (
                    <option value="">No year sheets</option>
                  )}
                  {years.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                className={`live-pill ${autoSync ? 'live-on' : 'live-off'}`}
                onClick={toggleAutoSync}
                title={
                  autoSync
                    ? 'Live Auto-Sync ON (auto-updates every 30s & on tab focus). Click to pause.'
                    : 'Live Auto-Sync PAUSED. Click to resume.'
                }
              >
                <span className={`live-dot ${isSyncing ? 'syncing' : ''}`} />
                <span>
                  {isSyncing
                    ? 'Syncing...'
                    : autoSync
                      ? `Live • ${lastSyncedAt.toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`
                      : 'Auto-Sync Off'}
                </span>
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => syncLive({ force: true })}
                disabled={isSyncing || loadingSheet}
                title="Sync all Drive folders, Year sheets, and live Sheet edits now"
              >
                <RefreshCw size={15} className={isSyncing || loadingSheet ? 'spin' : ''} />
                <span>Sync Now</span>
              </button>

              {activeView === 'table' && (
                <>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleCopyTableSummary}
                    disabled={!displayRows.length}
                    title="Copy month summary for WhatsApp"
                  >
                    {copiedTableSummary ? <Check size={15} /> : <Copy size={15} />}
                    <span>{copiedTableSummary ? 'Copied!' : 'Summary'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleExportCsv}
                    disabled={!displayRows.length}
                    title="Export visible rows to CSV"
                  >
                    <Download size={15} />
                    <span>CSV</span>
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => window.print()}
                    title="Print or Save PDF"
                  >
                    <Printer size={15} />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Workspace View Tabs */}
          <div className="view-switcher" role="tablist" aria-label="Workspace Views">
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'dashboard'}
              className={`view-tab ${activeView === 'dashboard' ? 'active' : ''}`}
              onClick={() => setActiveView('dashboard')}
            >
              <BarChart3 size={15} />
              <span>Dashboards</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'compare'}
              className={`view-tab ${activeView === 'compare' ? 'active' : ''}`}
              onClick={() => setActiveView('compare')}
            >
              <GitCompareArrows size={15} />
              <span>Year &amp; Month Compare</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'multiyear'}
              className={`view-tab ${activeView === 'multiyear' ? 'active' : ''}`}
              onClick={() => setActiveView('multiyear')}
            >
              <Layers size={15} />
              <span>Every-Year ({years.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'table'}
              className={`view-tab ${activeView === 'table' ? 'active' : ''}`}
              onClick={() => setActiveView('table')}
            >
              <Table2 size={15} />
              <span>Monthly Table</span>
            </button>
            {isAdmin && (
              <button
                type="button"
                role="tab"
                aria-selected={activeView === 'admin'}
                className={`view-tab ${activeView === 'admin' ? 'active' : ''}`}
                onClick={() => setActiveView('admin')}
              >
                <ShieldCheck size={15} />
                <span>Admin Panel</span>
              </button>
            )}
          </div>

          {error && (
            <div className="alert alert-error" role="alert">
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          <Suspense
            fallback={
              <div className="table-card">
                <div className="skeleton-wrap">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="skeleton-row" />
                  ))}
                </div>
              </div>
            }
          >
            {/* VIEW 1: Overview Dashboards */}
            {activeView === 'dashboard' && (
              loadingYears || loadingSheet ? (
                <div className="table-card">
                  <div className="skeleton-wrap">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <div key={i} className="skeleton-row" />
                    ))}
                  </div>
                </div>
              ) : (
                <AnalyticsDashboard
                  sheetData={sheetData}
                  keyColumn={keyColumn}
                  yearName={selectedYear?.name || ''}
                  managementName={selectedMgmt?.name || ''}
                  onSelectEntityMultiYear={handleOpenMultiYearForEntity}
                />
              )
            )}

            {/* VIEW 2: Year & Month Comparison (e.g. 2026 Dec vs 2025 Dec) */}
            {activeView === 'compare' && (
              <PeriodCompare
                managementName={selectedMgmt?.name || ''}
                years={years}
                allYearsData={allYearsCache}
                loadingAllYears={loadingAllYears || loadingYears}
                keyColumn={keyColumn}
              />
            )}

            {/* VIEW 3: Every-Year Entity Explorer (e.g. Nellore across all years) */}
            {activeView === 'multiyear' && (
              <MultiYearExplorer
                managementName={selectedMgmt?.name || ''}
                years={years}
                allYearsData={allYearsCache}
                loadingAllYears={loadingAllYears || loadingYears}
                selectedEntity={multiYearEntity}
                onSelectEntity={setMultiYearEntity}
                keyColumn={keyColumn}
              />
            )}

            {/* VIEW 5: Admin Panel (admin11008@gmail.com only) */}
            {activeView === 'admin' && isAdmin && (
              <AdminPanel
                idToken={idToken}
                demoMode={demoMode}
                managements={managements}
                onSessionExpired={onSessionExpired}
                onManagementCreated={() => syncLive({ force: true })}
              />
            )}
          </Suspense>

          {/* VIEW 3: Monthly Data Table */}
          {activeView === 'table' && (
            <>
              {monthTabs.length > 0 && (
                <div className="month-tabs-bar" role="tablist" aria-label="Month tabs">
                  {monthTabs.map((tab) => {
                    const count = (sheetData[tab] || []).length;
                    const active = selectedMonth === tab;
                    return (
                      <button
                        key={tab}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        className={`month-tab ${active ? 'active' : ''}`}
                        onClick={() => {
                          setSelectedMonth(tab);
                          setColumnFilters({});
                        }}
                      >
                        <span>{tab}</span>
                        <span className="tab-count">{count}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {selectedMonth && !loadingSheet && (
                <div className="table-toolbar">
                  <div className="search-box">
                    <Search size={15} className="search-icon" />
                    <input
                      type="text"
                      placeholder={`Search by ${keyColumn || 'A1'} or any field...`}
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

                  <div className="toolbar-right">
                    <div className="key-col-picker" title="Primary key column (defaults to cell A1)">
                      <KeyRound size={14} />
                      <span>A1 Key:</span>
                      <select
                        aria-label="Key Column"
                        value={keyColumn}
                        onChange={(e) => setKeyColumn(e.target.value)}
                      >
                        {columns.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>

                    {tableSchema.categoricalCols.slice(0, 2).map((cat) => (
                      <div key={cat.column} className="filter-pill">
                        <Filter size={13} />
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

                    <label className="checkbox-pill">
                      <input
                        type="checkbox"
                        checked={keyOnlySearch}
                        onChange={(e) => setKeyOnlySearch(e.target.checked)}
                      />
                      <span>A1 only</span>
                    </label>

                    <label className="checkbox-pill">
                      <input
                        type="checkbox"
                        checked={hideEmptyTableRows}
                        onChange={(e) => setHideEmptyTableRows(e.target.checked)}
                      />
                      <span>Hide empty</span>
                    </label>

                    <label className="checkbox-pill">
                      <input
                        type="checkbox"
                        checked={compactTable}
                        onChange={(e) => setCompactTable(e.target.checked)}
                      />
                      <span>Compact</span>
                    </label>

                    <div className="col-picker-wrap">
                      <button
                        type="button"
                        className={`btn btn-secondary btn-compact ${hiddenCols.length > 0 ? 'btn-active-outline' : ''}`}
                        onClick={() => setShowColPicker((s) => !s)}
                        title="Show or hide table columns"
                      >
                        <Columns3 size={14} />
                        <span>
                          Columns ({visibleColumns.length}/{columns.length})
                        </span>
                      </button>

                      {showColPicker && (
                        <div className="col-picker-popover">
                          <div className="col-picker-actions">
                            <button
                              type="button"
                              className="mini-toggle-btn active"
                              onClick={() => setHiddenCols([])}
                            >
                              Show All
                            </button>
                            <button
                              type="button"
                              className="mini-toggle-btn"
                              onClick={setEssentialColumnsOnly}
                            >
                              Essential Only
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              style={{ width: 26, height: 26 }}
                              onClick={() => setShowColPicker(false)}
                            >
                              <X size={13} />
                            </button>
                          </div>
                          <div className="col-picker-list">
                            {columns.map((col) => {
                              const isKey = normalizeKey(col) === normalizeKey(keyColumn);
                              const checked = !hiddenCols.includes(col) || isKey;
                              return (
                                <label key={col} className="col-picker-item">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={isKey}
                                    onChange={() => toggleColumnVisibility(col)}
                                  />
                                  <span>{col}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    <span className="row-counter">
                      {displayRows.length} / {currentRows.length} rows
                    </span>
                  </div>
                </div>
              )}

              <div className="table-card">
                {loadingYears || loadingSheet ? (
                  <div className="skeleton-wrap">
                    {Array.from({ length: 7 }).map((_, i) => (
                      <div key={i} className="skeleton-row" />
                    ))}
                  </div>
                ) : !selectedYear ? (
                  <div className="empty-state">
                    <Calendar size={32} />
                    <h3>No Year Sheet Selected</h3>
                    <p>Select a management folder with Google Sheets to view attendance.</p>
                  </div>
                ) : !selectedMonth || columns.length === 0 ? (
                  <div className="empty-state">
                    <FileSpreadsheet size={32} />
                    <h3>No Data in This Tab</h3>
                    <p>This sheet tab does not contain any rows yet.</p>
                  </div>
                ) : displayRows.length === 0 ? (
                  <div className="empty-state">
                    <Search size={28} />
                    <h3>No Matching Rows</h3>
                    <p>No records in <strong>{selectedMonth}</strong> matched your filter.</p>
                  </div>
                ) : (
                  <div className="table-scroll">
                    <table className={`data-table ${compactTable ? 'data-table-compact' : ''}`}>
                      <thead>
                        <tr>
                          {visibleColumns.map((col) => {
                            const isKey = normalizeKey(col) === normalizeKey(keyColumn);
                            const isSorted = sortState.col === col;
                            return (
                              <th
                                key={col}
                                className={isKey ? 'key-col-head' : ''}
                                onClick={() => handleSort(col)}
                              >
                                <span className="th-inner">
                                  <span>{col}</span>
                                  {isKey && <span className="key-dot" title="A1 Primary Key" />}
                                  <ArrowUpDown
                                    size={12}
                                    className={`sort-icon ${isSorted ? 'sorted' : ''}`}
                                  />
                                </span>
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody>
                        {displayRows.map((row, idx) => {
                          const keyVal = getA1Value(row, keyColumn);
                          return (
                            <tr
                              key={`${normalizeKey(keyVal)}-${idx}`}
                              onClick={() => handleOpenMultiYearForEntity(keyVal)}
                              title="Click to see every-year attendance dashboard for this entry"
                            >
                              {visibleColumns.map((col) => {
                                const isKey = normalizeKey(col) === normalizeKey(keyColumn);
                                const formatted = formatCellValue(getRowValue(row, col));
                                return (
                                  <td
                                    key={col}
                                    className={isKey ? 'key-col-cell' : ''}
                                  >
                                    {isKey ? (
                                      <span className="entity-link">
                                        {formatted.trim()}
                                      </span>
                                    ) : (
                                      formatted
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                      {Object.keys(columnTotals).length > 0 && (
                        <tfoot>
                          <tr className="table-summary-row">
                            {visibleColumns.map((col, idx) => (
                              <td key={col}>
                                {idx === 0 ? (
                                  <strong>Total / Avg ({displayRows.length})</strong>
                                ) : columnTotals[col] !== undefined ? (
                                  <strong>{columnTotals[col]}</strong>
                                ) : (
                                  '—'
                                )}
                              </td>
                            ))}
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                )}
              </div>

              {selectedMonth && displayRows.length > 0 && (
                <p className="table-hint">
                  Tip: Click any row (e.g. <strong>Nellore</strong>) to open its{' '}
                  <strong>Every-Year Comparison Dashboard</strong> across all years.
                </p>
              )}
            </>
          )}
        </main>
      </div>

      {/* Native-Style Mobile Bottom Navigation Bar */}
      <nav className="mobile-bottom-nav" aria-label="Mobile Navigation">
        <button
          type="button"
          className={`mobile-nav-btn ${activeView === 'dashboard' ? 'active' : ''}`}
          onClick={() => setActiveView('dashboard')}
        >
          <BarChart3 size={20} />
          <span>Dashboard</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${activeView === 'compare' ? 'active' : ''}`}
          onClick={() => setActiveView('compare')}
        >
          <GitCompareArrows size={20} />
          <span>Compare</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${activeView === 'multiyear' ? 'active' : ''}`}
          onClick={() => setActiveView('multiyear')}
        >
          <Layers size={20} />
          <span>Years</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${activeView === 'table' ? 'active' : ''}`}
          onClick={() => setActiveView('table')}
        >
          <Table2 size={20} />
          <span>Table</span>
        </button>
        {isAdmin && (
          <button
            type="button"
            className={`mobile-nav-btn ${activeView === 'admin' ? 'active' : ''}`}
            onClick={() => setActiveView('admin')}
          >
            <ShieldCheck size={20} />
            <span>Admin</span>
          </button>
        )}
      </nav>
    </div>
  );
}
