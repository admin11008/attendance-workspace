import { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { getRuntimeConfig } from './config';
import { callAppsScript, decodeGoogleJwt, isTokenExpired } from './services/api';
import { clearUserCache } from './services/cache';
import LoginScreen from './components/LoginScreen';
import ConfigModal from './components/ConfigModal';
import InstallAppPopup from './components/InstallAppPopup';
import { usePwaInstall } from './hooks/usePwaInstall';

const Workspace = lazy(() => import('./components/Workspace'));

const SESSION_KEY = 'attendance_workspace_session';
const THEME_KEY = 'attendance_workspace_theme';

function loadSavedSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.idToken || isTokenExpired(parsed.idToken)) {
      sessionStorage.removeItem(SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function readJoinCodeFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    return (params.get('join') || params.get('code') || '').trim().toUpperCase();
  } catch {
    return '';
  }
}

export default function App() {
  const [config, setConfig] = useState(() => getRuntimeConfig());
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  });

  const [session, setSession] = useState(() => loadSavedSession());
  const [pendingToken, setPendingToken] = useState('');
  const [pendingEmail, setPendingEmail] = useState('');
  const [initialJoinCode] = useState(() => readJoinCodeFromUrl());
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [showConfig, setShowConfig] = useState(false);
  const pwa = usePwaInstall();

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  const handleLogout = useCallback((noticeMessage = '') => {
    clearUserCache();
    sessionStorage.removeItem(SESSION_KEY);
    setSession(null);
    setPendingToken('');
    setPendingEmail('');
    setAuthError('');
    setAuthNotice(typeof noticeMessage === 'string' ? noticeMessage : '');
    if (window.google?.accounts?.id) {
      try {
        window.google.accounts.id.disableAutoSelect();
      } catch {
        // Ignore if GSI not initialized
      }
    }
  }, []);

  useEffect(() => {
    if (!session || session.demoMode) return;
    const interval = setInterval(() => {
      if (isTokenExpired(session.idToken)) {
        handleLogout('Your Google sign-in session expired. Please sign in again.');
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [session, handleLogout]);

  const completeSession = useCallback((idToken, res, demoMode = false) => {
    const claims = demoMode ? {} : decodeGoogleJwt(idToken) || {};
    const email = res.email || claims.email || 'Authorized User';
    const isAdmin =
      Boolean(res.isAdmin) ||
      String(email).trim().toLowerCase() === 'admin11008@gmail.com';
    const nextSession = {
      idToken,
      demoMode,
      isAdmin,
      user: {
        email,
        name: claims.name || (demoMode ? 'Admin Demo' : ''),
        picture: claims.picture || '',
      },
      managements: res.managements || [],
    };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(nextSession));
    setSession(nextSession);
    setPendingToken('');
    setPendingEmail('');
    // Clean ?join= param from URL after joining
    if (window.location.search.includes('join=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const handleJoinWithCode = useCallback(
    async (code, overrideToken = '') => {
      const tokenToUse = overrideToken || pendingToken;
      if (!tokenToUse) {
        setAuthError('Please Sign in with Google first, then enter your join code.');
        return;
      }
      setAuthLoading(true);
      setAuthError('');
      try {
        const res = await callAppsScript({
          action: 'joinByCode',
          idToken: tokenToUse,
          code: String(code || '').trim().toUpperCase(),
        });
        if (res.status === 'pending' || res.code === 'APPROVAL_PENDING') {
          setAuthNotice(
            res.message ||
              'Your request has been sent to the Admin. Access will open once approved.'
          );
          return;
        }
        completeSession(tokenToUse, res, false);
      } catch (err) {
        setAuthError(err.message || 'Invalid join code.');
      } finally {
        setAuthLoading(false);
      }
    },
    [pendingToken, completeSession]
  );

  const handleCheckApprovalStatus = useCallback(async () => {
    if (!pendingToken) return;
    setAuthLoading(true);
    setAuthError('');
    try {
      const res = await callAppsScript({ action: 'login', idToken: pendingToken });
      if (res.status === 'pending' || res.code === 'APPROVAL_PENDING') {
        setAuthNotice(
          res.message ||
            'Still waiting for Admin approval. We will let you in as soon as Admin approves.'
        );
        return;
      }
      completeSession(pendingToken, res, false);
    } catch (err) {
      setAuthError(err.message || 'Unable to check approval status.');
    } finally {
      setAuthLoading(false);
    }
  }, [pendingToken, completeSession]);

  // Auto-poll every 15s while user is on the Waiting for Approval screen
  useEffect(() => {
    if (!pendingToken || session) return;
    const timer = setInterval(() => {
      callAppsScript({ action: 'login', idToken: pendingToken })
        .then((res) => {
          if (res.status === 'ok') {
            completeSession(pendingToken, res, false);
          }
        })
        .catch(() => {});
    }, 15000);
    return () => clearInterval(timer);
  }, [pendingToken, session, completeSession]);

  const handleGoogleCredential = useCallback(
    async (idToken) => {
      setAuthLoading(true);
      setAuthError('');
      setAuthNotice('');

      try {
        // If user opened an invite link (?join=CODE), submit join request with code
        if (initialJoinCode) {
          try {
            const joinRes = await callAppsScript({
              action: 'joinByCode',
              idToken,
              code: initialJoinCode,
            });
            if (joinRes.status === 'pending' || joinRes.code === 'APPROVAL_PENDING') {
              const claims = decodeGoogleJwt(idToken) || {};
              setPendingToken(idToken);
              setPendingEmail(joinRes.email || claims.email || '');
              setAuthNotice(
                joinRes.message ||
                  'Access request sent to Admin. Once approved, your dashboard will open automatically.'
              );
              return;
            }
            completeSession(idToken, joinRes, false);
            return;
          } catch {
            // Fall through to regular login
          }
        }

        const res = await callAppsScript({ action: 'login', idToken });
        if (res.status === 'pending' || res.code === 'APPROVAL_PENDING') {
          const claims = decodeGoogleJwt(idToken) || {};
          setPendingToken(idToken);
          setPendingEmail(res.email || claims.email || '');
          setAuthNotice(
            res.message ||
              'Your sign-in request has been sent to the Admin for approval. Once approved, your workspace will open automatically.'
          );
          return;
        }
        completeSession(idToken, res, false);
      } catch (err) {
        if (
          err.code === 'ACCESS_DENIED' ||
          String(err.message).toLowerCase().includes('access denied')
        ) {
          const claims = decodeGoogleJwt(idToken) || {};
          setPendingToken(idToken);
          setPendingEmail(claims.email || '');
          setAuthNotice(
            `Signed in as ${claims.email || 'your Google account'}. Your request is pending Admin approval.`
          );
        } else {
          setAuthError(err.message || 'Sign-in failed. Please verify your access.');
        }
      } finally {
        setAuthLoading(false);
      }
    },
    [initialJoinCode, completeSession]
  );

  const handleEnterDemo = useCallback(async () => {
    setAuthLoading(true);
    setAuthError('');
    setAuthNotice('');
    try {
      const res = await callAppsScript(
        { action: 'login', idToken: 'DEMO_TOKEN' },
        { demoMode: true }
      );
      completeSession('DEMO_TOKEN', res, true);
    } catch (err) {
      setAuthError(err.message || 'Unable to launch demo mode.');
    } finally {
      setAuthLoading(false);
    }
  }, [completeSession]);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  }, []);

  const handleUpdateManagements = useCallback((nextManagements) => {
    setSession((prev) => {
      if (!prev) return prev;
      const updated = { ...prev, managements: nextManagements };
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(updated));
      return updated;
    });
  }, []);

  return (
    <>
      {!session ? (
        <LoginScreen
          config={config}
          theme={theme}
          onToggleTheme={toggleTheme}
          onGoogleCredential={handleGoogleCredential}
          onEnterDemo={handleEnterDemo}
          onOpenConfig={() => setShowConfig(true)}
          loading={authLoading}
          error={authError}
          notice={authNotice}
          initialJoinCode={initialJoinCode}
          pendingEmail={pendingEmail}
          onJoinWithCode={handleJoinWithCode}
          onCheckApproval={handleCheckApprovalStatus}
          isAppInstalled={pwa.isInstalled}
          onOpenInstall={pwa.openInstallPopup}
        />
      ) : (
        <Suspense
          fallback={
            <div className="login-page">
              <div className="login-loading">Loading workspace...</div>
            </div>
          }
        >
          <Workspace
            session={session}
            config={config}
            theme={theme}
            onToggleTheme={toggleTheme}
            onOpenConfig={() => setShowConfig(true)}
            onUpdateManagements={handleUpdateManagements}
            onLogout={() => handleLogout('')}
            onSessionExpired={(msg) =>
              handleLogout(msg || 'Session expired. Please sign in again.')
            }
            isAppInstalled={pwa.isInstalled}
            onOpenInstall={pwa.openInstallPopup}
          />
        </Suspense>
      )}

      {showConfig && (
        <ConfigModal
          onClose={() => setShowConfig(false)}
          onSaved={(updated) => setConfig(updated)}
        />
      )}

      <InstallAppPopup
        open={pwa.showPopup}
        canPromptNatively={pwa.canPromptNatively}
        isIos={pwa.isIos}
        installStatus={pwa.installStatus}
        onInstall={pwa.triggerInstall}
        onClose={pwa.dismissPopup}
      />
    </>
  );
}
