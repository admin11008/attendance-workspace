import { useState, useEffect, useCallback } from 'react';
import { getRuntimeConfig } from './config';
import { callAppsScript, decodeGoogleJwt, isTokenExpired } from './services/api';
import LoginScreen from './components/LoginScreen';
import Workspace from './components/Workspace';
import ConfigModal from './components/ConfigModal';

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

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  const handleLogout = useCallback((noticeMessage = '') => {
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
        completeSession(tokenToUse, res, false);
      } catch (err) {
        setAuthError(err.message || 'Invalid join code.');
      } finally {
        setAuthLoading(false);
      }
    },
    [pendingToken, completeSession]
  );

  const handleGoogleCredential = useCallback(
    async (idToken) => {
      setAuthLoading(true);
      setAuthError('');
      setAuthNotice('');

      try {
        // If user opened an invite link (?join=CODE), join automatically on sign-in!
        if (initialJoinCode) {
          try {
            const joinRes = await callAppsScript({
              action: 'joinByCode',
              idToken,
              code: initialJoinCode,
            });
            completeSession(idToken, joinRes, false);
            return;
          } catch {
            // Fall through to regular login if user already has access
          }
        }

        const res = await callAppsScript({ action: 'login', idToken });
        completeSession(idToken, res, false);
      } catch (err) {
        if (err.code === 'ACCESS_DENIED' || String(err.message).toLowerCase().includes('access denied')) {
          const claims = decodeGoogleJwt(idToken) || {};
          setPendingToken(idToken);
          setPendingEmail(claims.email || '');
          setAuthError('');
          setAuthNotice(
            `Signed in as ${claims.email || 'your Google account'}, which is not yet assigned to a management. Enter a Management Join Code below to get instant access.`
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
        />
      ) : (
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
        />
      )}

      {showConfig && (
        <ConfigModal
          onClose={() => setShowConfig(false)}
          onSaved={(updated) => setConfig(updated)}
        />
      )}
    </>
  );
}
