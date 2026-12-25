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
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [showConfig, setShowConfig] = useState(false);

  // Apply theme attribute to document root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  const handleLogout = useCallback((noticeMessage = '') => {
    sessionStorage.removeItem(SESSION_KEY);
    setSession(null);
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

  // Periodic background check for Google ID Token expiration (auto-logout)
  useEffect(() => {
    if (!session || session.demoMode) return;
    const interval = setInterval(() => {
      if (isTokenExpired(session.idToken)) {
        handleLogout('Your Google sign-in session expired. Please sign in again.');
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [session, handleLogout]);

  const handleGoogleCredential = useCallback(async (idToken) => {
    setAuthLoading(true);
    setAuthError('');
    setAuthNotice('');

    try {
      const res = await callAppsScript({ action: 'login', idToken });
      const claims = decodeGoogleJwt(idToken) || {};
      const nextSession = {
        idToken,
        demoMode: false,
        user: {
          email: res.email || claims.email || 'Authorized User',
          name: claims.name || '',
          picture: claims.picture || '',
        },
        managements: res.managements || [],
      };
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(nextSession));
      setSession(nextSession);
    } catch (err) {
      setAuthError(err.message || 'Sign-in failed. Please verify your access.');
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const handleEnterDemo = useCallback(async () => {
    setAuthLoading(true);
    setAuthError('');
    setAuthNotice('');
    try {
      const res = await callAppsScript(
        { action: 'login', idToken: 'DEMO_TOKEN' },
        { demoMode: true }
      );
      const nextSession = {
        idToken: 'DEMO_TOKEN',
        demoMode: true,
        user: {
          email: res.email || 'demo.manager@company.com',
          name: 'Demo Manager',
          picture: '',
        },
        managements: res.managements || [],
      };
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(nextSession));
      setSession(nextSession);
    } catch (err) {
      setAuthError(err.message || 'Unable to launch demo mode.');
    } finally {
      setAuthLoading(false);
    }
  }, []);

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
