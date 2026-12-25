import { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  UserPlus,
  Trash2,
  Link2,
  KeyRound,
  Copy,
  Check,
  RefreshCw,
  Share2,
  AlertCircle,
  Loader2,
  Users,
  Clock,
  CheckCircle2,
  XCircle,
  FolderPlus,
  Search,
  Building2,
  RotateCcw,
} from 'lucide-react';
import { callAppsScript } from '../services/api';
import { clearUserCache } from '../services/cache';

export default function AdminPanel({
  idToken,
  demoMode,
  managements,
  onSessionExpired,
  onManagementCreated,
}) {
  const [requests, setRequests] = useState([]);
  const [reqSelections, setReqSelections] = useState({});
  const [users, setUsers] = useState([]);
  const [codes, setCodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState('');

  // Add/Edit User form & search
  const [newEmail, setNewEmail] = useState('');
  const [newAllowed, setNewAllowed] = useState('ALL');
  const [userSearch, setUserSearch] = useState('');
  const [cacheCleared, setCacheCleared] = useState(false);

  // Create Join Code form
  const [codeMgmt, setCodeMgmt] = useState(managements[0]?.name || 'ALL');
  const [customCode, setCustomCode] = useState('');

  // Create New Management form (auto-creates Drive folder + Year Sheet with Jan-Dec tabs)
  const [newMgmtName, setNewMgmtName] = useState('');
  const [newMgmtYear, setNewMgmtYear] = useState(String(new Date().getFullYear()));
  const [newMgmtBranches, setNewMgmtBranches] = useState('');
  const [createSuccess, setCreateSuccess] = useState('');

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [rRes, uRes, cRes] = await Promise.all([
        callAppsScript({ action: 'adminListRequests', idToken }, { demoMode }),
        callAppsScript({ action: 'adminListUsers', idToken }, { demoMode }),
        callAppsScript({ action: 'adminListCodes', idToken }, { demoMode }),
      ]);
      const reqList = rRes.requests || [];
      setRequests(reqList);
      setReqSelections((prev) => {
        const next = { ...prev };
        for (const r of reqList) {
          if (!next[r.email]) {
            next[r.email] = r.requestedManagement || 'ALL';
          }
        }
        return next;
      });
      setUsers(uRes.users || []);
      setCodes(cRes.codes || []);
    } catch (err) {
      if (err.code === 'TOKEN_EXPIRED') {
        onSessionExpired(err.message);
        return;
      }
      setError(err.message || 'Failed to load Admin Panel data.');
    } finally {
      setLoading(false);
    }
  }, [idToken, demoMode, onSessionExpired]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  async function handleApproveRequest(req) {
    setSaving(true);
    setError('');
    try {
      await callAppsScript(
        {
          action: 'adminApproveRequest',
          idToken,
          targetEmail: req.email,
          allowedManagements: reqSelections[req.email] || req.requestedManagement || 'ALL',
        },
        { demoMode }
      );
      await loadAdminData();
    } catch (err) {
      setError(err.message || 'Failed to approve user.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRejectRequest(req) {
    if (!window.confirm(`Decline access request from ${req.email}?`)) return;
    setSaving(true);
    setError('');
    try {
      await callAppsScript(
        { action: 'adminRejectRequest', idToken, targetEmail: req.email },
        { demoMode }
      );
      await loadAdminData();
    } catch (err) {
      setError(err.message || 'Failed to reject request.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveUser(e) {
    e.preventDefault();
    if (!newEmail.trim()) return;
    setSaving(true);
    setError('');
    try {
      await callAppsScript(
        {
          action: 'adminUpsertUser',
          idToken,
          targetEmail: newEmail.trim(),
          allowedManagements: newAllowed.trim() || 'ALL',
        },
        { demoMode }
      );
      setNewEmail('');
      await loadAdminData();
    } catch (err) {
      setError(err.message || 'Failed to save user.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteUser(targetEmail) {
    if (!window.confirm(`Remove access for ${targetEmail}?`)) return;
    setSaving(true);
    setError('');
    try {
      await callAppsScript(
        { action: 'adminDeleteUser', idToken, targetEmail },
        { demoMode }
      );
      await loadAdminData();
    } catch (err) {
      setError(err.message || 'Failed to delete user.');
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateManagement(e) {
    e.preventDefault();
    if (!newMgmtName.trim()) return;
    setSaving(true);
    setError('');
    setCreateSuccess('');
    try {
      const res = await callAppsScript(
        {
          action: 'adminCreateManagement',
          idToken,
          managementName: newMgmtName.trim(),
          year: newMgmtYear.trim() || String(new Date().getFullYear()),
          branches: newMgmtBranches.trim(),
        },
        { demoMode }
      );
      setCreateSuccess(
        `Created "${res.managementName}" with Year Sheet "${res.sheetName}" (Jan–Dec tabs ready)!`
      );
      setNewMgmtName('');
      setNewMgmtBranches('');
      onManagementCreated?.();
    } catch (err) {
      setError(err.message || 'Failed to create management.');
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateCode(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await callAppsScript(
        {
          action: 'adminCreateCode',
          idToken,
          management: codeMgmt || 'ALL',
          code: customCode.trim(),
        },
        { demoMode }
      );
      setCustomCode('');
      await loadAdminData();
    } catch (err) {
      setError(err.message || 'Failed to create join code.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteCode(code) {
    if (!window.confirm(`Delete join code ${code}?`)) return;
    setSaving(true);
    setError('');
    try {
      await callAppsScript(
        { action: 'adminDeleteCode', idToken, code },
        { demoMode }
      );
      await loadAdminData();
    } catch (err) {
      setError(err.message || 'Failed to delete join code.');
    } finally {
      setSaving(false);
    }
  }

  function getInviteUrl(code) {
    return `${window.location.origin}/?join=${encodeURIComponent(code)}`;
  }

  async function copyText(text, id) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(''), 2000);
    } catch {
      window.prompt('Copy this:', text);
    }
  }

  function shareOnWhatsApp(code, mgmt) {
    const url = getInviteUrl(code);
    const msg = `Join *${mgmt}* on Attendance Workspace:\n\n🔗 Invite Link: ${url}\n🔑 Join Code: ${code}\n\nOpen in Chrome/Safari and Sign in with Google. Admin will approve your access.`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank');
  }

  function handleClearCache() {
    clearUserCache();
    setCacheCleared(true);
    setTimeout(() => setCacheCleared(false), 2500);
  }

  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      String(u.email || '').toLowerCase().includes(q) ||
      String(u.allowedManagements || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="dashboard-container">
      <div className="multiyear-picker-card">
        <div>
          <span className="drawer-eyebrow">Admin Control Center</span>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShieldCheck size={20} className="accent-icon" />
            Admin Panel
          </h2>
          <p className="workspace-sub">
            Approve sign-in requests, manage users, and share invite links/codes
          </p>
        </div>
        <div className="dash-filter-controls">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleClearCache}
            title="Clear cached Google Sheets data on this device"
          >
            <RotateCcw size={14} />
            <span>{cacheCleared ? 'Cache Cleared!' : 'Clear Cache'}</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={loadAdminData}
            disabled={loading}
          >
            <RefreshCw size={15} className={loading ? 'spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Admin Quick Stats Strip */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-icon kpi-indigo">
            <Building2 size={18} />
          </div>
          <div className="kpi-content">
            <span className="kpi-label">Managements</span>
            <strong className="kpi-value">{managements.length}</strong>
            <span className="kpi-sub">Active Drive folders</span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-icon kpi-emerald">
            <Users size={18} />
          </div>
          <div className="kpi-content">
            <span className="kpi-label">Approved Users</span>
            <strong className="kpi-value">{users.length}</strong>
            <span className="kpi-sub">Authorized accounts</span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-icon kpi-amber">
            <Clock size={18} />
          </div>
          <div className="kpi-content">
            <span className="kpi-label">Pending Requests</span>
            <strong className="kpi-value">{requests.length}</strong>
            <span className="kpi-sub">Awaiting approval</span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-icon kpi-pink">
            <KeyRound size={18} />
          </div>
          <div className="kpi-content">
            <span className="kpi-label">Invite Codes</span>
            <strong className="kpi-value">{codes.length}</strong>
            <span className="kpi-sub">Shareable links</span>
          </div>
        </div>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="empty-state chart-card">
          <Loader2 size={26} className="spin" />
          <h3>Loading Admin Panel...</h3>
        </div>
      ) : (
        <>
          {/* Pending Approval Requests Card */}
          <div className="chart-card">
            <div className="chart-card-head">
              <div>
                <h3 style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                  <Clock size={16} style={{ color: '#f59e0b' }} />
                  Pending Approval Requests ({requests.length})
                </h3>
                <p>
                  New users who signed in with Google appear here—approve to grant access
                </p>
              </div>
            </div>

            {requests.length === 0 ? (
              <div className="chart-empty" style={{ padding: '18px 12px' }}>
                No pending approval requests right now.
              </div>
            ) : (
              <div className="users-list">
                {requests.map((req) => (
                  <div key={req.email} className="approval-card">
                    <div className="user-row-info">
                      <strong>
                        {req.name ? `${req.name} (${req.email})` : req.email}
                      </strong>
                      <span className="workspace-sub">
                        {req.joinCode ? `Code: ${req.joinCode} • ` : ''}
                        Requested: {req.requestedManagement || 'ALL'}
                      </span>
                    </div>

                    <div className="approval-actions">
                      <select
                        aria-label={`Assign management for ${req.email}`}
                        value={reqSelections[req.email] || 'ALL'}
                        onChange={(e) =>
                          setReqSelections((prev) => ({
                            ...prev,
                            [req.email]: e.target.value,
                          }))
                        }
                      >
                        <option value="ALL">ALL Managements</option>
                        {managements.map((m) => (
                          <option key={m.id} value={m.name}>
                            {m.name}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        className="btn btn-approve"
                        onClick={() => handleApproveRequest(req)}
                        disabled={saving}
                      >
                        <CheckCircle2 size={14} />
                        Approve
                      </button>

                      <button
                        type="button"
                        className="btn btn-logout"
                        onClick={() => handleRejectRequest(req)}
                        disabled={saving}
                      >
                        <XCircle size={14} />
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Create New Management Directly (Zero Manual Google Sheets Setup!) */}
          <div className="chart-card">
            <div className="chart-card-head">
              <div>
                <h3 style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                  <FolderPlus size={16} className="accent-icon" />
                  Create New Management (Auto-Builds Sheet &amp; Jan–Dec Tabs)
                </h3>
                <p>
                  Create a new management right here—no need to manually create folders or Google Sheets
                </p>
              </div>
            </div>

            {createSuccess && (
              <div className="alert alert-info" role="status">
                <CheckCircle2 size={16} />
                <span>{createSuccess}</span>
              </div>
            )}

            <form className="admin-form" onSubmit={handleCreateManagement}>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  required
                  style={{ flex: '2 1 180px' }}
                  placeholder="Management Name (e.g. GTR_Attendance)"
                  value={newMgmtName}
                  onChange={(e) => setNewMgmtName(e.target.value)}
                />
                <input
                  type="text"
                  style={{ flex: '1 1 90px' }}
                  placeholder="Year (e.g. 2026)"
                  value={newMgmtYear}
                  onChange={(e) => setNewMgmtYear(e.target.value)}
                />
              </div>
              <input
                type="text"
                placeholder="Optional Branches / Locations (comma-separated, e.g. Guntur, Tenali, Vijayawada)"
                value={newMgmtBranches}
                onChange={(e) => setNewMgmtBranches(e.target.value)}
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={saving || !newMgmtName.trim()}
              >
                <FolderPlus size={15} />
                {saving ? 'Creating...' : 'Create Management & Auto-Setup Sheet'}
              </button>
            </form>
          </div>

          <div className="admin-grid">
            {/* Section 1: Management Invite Links & Join Codes */}
            <div className="chart-card">
              <div className="chart-card-head">
                <div>
                  <h3 style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                    <Link2 size={16} className="accent-icon" />
                    Management Invite Links &amp; Codes
                  </h3>
                  <p>Share a link or code—users sign in with Google &amp; request approval</p>
                </div>
              </div>

              <form className="admin-form" onSubmit={handleCreateCode}>
                <select
                  aria-label="Select Management for Code"
                  value={codeMgmt}
                  onChange={(e) => setCodeMgmt(e.target.value)}
                >
                  <option value="ALL">ALL Managements</option>
                  {managements.map((m) => (
                    <option key={m.id} value={m.name}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="Custom code (optional, e.g. NLR-2026)"
                  value={customCode}
                  onChange={(e) => setCustomCode(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={saving}
                >
                  <KeyRound size={15} />
                  Generate Code &amp; Link
                </button>
              </form>

              <div className="codes-list">
                {codes.length === 0 ? (
                  <div className="chart-empty" style={{ padding: '16px' }}>
                    No invite codes yet. Generate one above to share!
                  </div>
                ) : (
                  codes.map((item) => {
                    const inviteUrl = getInviteUrl(item.code);
                    return (
                      <div key={item.code} className="code-item-card">
                        <div className="code-item-top">
                          <div>
                            <span className="code-pill">{item.code}</span>
                            <span className="code-mgmt-name">{item.management}</span>
                          </div>
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => handleDeleteCode(item.code)}
                            title="Delete code"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                        <div className="code-link-preview">{inviteUrl}</div>
                        <div className="code-item-actions">
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => copyText(inviteUrl, `link-${item.code}`)}
                          >
                            {copiedId === `link-${item.code}` ? <Check size={14} /> : <Copy size={14} />}
                            {copiedId === `link-${item.code}` ? 'Copied!' : 'Copy Link'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => copyText(item.code, `code-${item.code}`)}
                          >
                            {copiedId === `code-${item.code}` ? <Check size={14} /> : <KeyRound size={14} />}
                            {copiedId === `code-${item.code}` ? 'Copied!' : 'Copy Code'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => shareOnWhatsApp(item.code, item.management)}
                          >
                            <Share2 size={14} />
                            WhatsApp
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Section 2: Authorized Users */}
            <div className="chart-card">
              <div className="chart-card-head">
                <div>
                  <h3 style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                    <Users size={16} className="accent-icon" />
                    Approved Users ({users.length})
                  </h3>
                  <p>Add, edit, or revoke user access directly in Users_Access</p>
                </div>
              </div>

              <form className="admin-form" onSubmit={handleSaveUser}>
                <input
                  type="email"
                  required
                  placeholder="user@gmail.com"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                />
                <select
                  aria-label="Allowed Managements"
                  value={newAllowed}
                  onChange={(e) => setNewAllowed(e.target.value)}
                >
                  <option value="ALL">ALL Managements</option>
                  {managements.map((m) => (
                    <option key={m.id} value={m.name}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={saving}
                >
                  <UserPlus size={15} />
                  Add / Update User
                </button>
              </form>

              <div className="search-box" style={{ maxWidth: '100%', marginBottom: '10px' }}>
                <Search size={14} className="search-icon" />
                <input
                  type="text"
                  placeholder="Search approved users by email or management..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                />
              </div>

              <div className="users-list">
                {filteredUsers.map((u) => (
                  <div key={u.email} className="user-row-card">
                    <div className="user-row-info">
                      <strong>{u.email}</strong>
                      <span className="badge badge-success">{u.allowedManagements}</span>
                    </div>
                    <div className="user-row-actions">
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => {
                          setNewEmail(u.email);
                          setNewAllowed(u.allowedManagements);
                        }}
                      >
                        Edit
                      </button>
                      {u.email.toLowerCase() !== 'admin11008@gmail.com' && (
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => handleDeleteUser(u.email)}
                          title="Remove user"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
