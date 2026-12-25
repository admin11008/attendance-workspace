import { useEffect, useRef, useState } from 'react';
import {
  Shield,
  Settings,
  AlertCircle,
  Sparkles,
  Sun,
  Moon,
  Loader2,
} from 'lucide-react';
import { isConfigReady } from '../config';

export default function LoginScreen({
  config,
  theme,
  onToggleTheme,
  onGoogleCredential,
  onEnterDemo,
  onOpenConfig,
  loading,
  error,
  notice,
}) {
  const googleBtnRef = useRef(null);
  const [gsiReady, setGsiReady] = useState(false);
  const configured = isConfigReady(config);

  useEffect(() => {
    if (!configured) return;

    let cancelled = false;
    let attempts = 0;

    function initGsi() {
      if (cancelled) return;
      if (window.google?.accounts?.id && googleBtnRef.current) {
        try {
          window.google.accounts.id.initialize({
            client_id: config.googleClientId,
            callback: (response) => {
              if (response?.credential) {
                onGoogleCredential(response.credential);
              }
            },
            auto_select: false,
            cancel_on_tap_outside: true,
          });

          googleBtnRef.current.innerHTML = '';
          window.google.accounts.id.renderButton(googleBtnRef.current, {
            type: 'standard',
            theme: theme === 'dark' ? 'filled_black' : 'outline',
            size: 'large',
            text: 'signin_with',
            shape: 'rectangular',
            width: 320,
          });
          setGsiReady(true);
        } catch (err) {
          console.error('Google Sign-In init error:', err);
        }
        return;
      }

      if (attempts < 40) {
        attempts += 1;
        setTimeout(initGsi, 150);
      }
    }

    initGsi();
    return () => {
      cancelled = true;
    };
  }, [configured, config.googleClientId, theme, onGoogleCredential]);

  return (
    <div className="login-page">
      <div className="login-topbar">
        <button
          type="button"
          className="icon-btn"
          onClick={onToggleTheme}
          title="Toggle light/dark theme"
        >
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={onOpenConfig}
        >
          <Settings size={15} />
          API Setup
        </button>
      </div>

      <div className="login-card">
        <div className="login-badge">
          <Shield size={24} />
        </div>
        <h1>Attendance Workspace</h1>
        <p className="login-subtitle">
          Sign in with your authorized Google account to access your assigned
          managements and yearly attendance records.
        </p>

        {notice && (
          <div className="alert alert-warning" role="status">
            <AlertCircle size={16} />
            <span>{notice}</span>
          </div>
        )}

        {error && (
          <div className="alert alert-error" role="alert">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {configured ? (
          <div className="gsi-wrapper">
            {loading ? (
              <div className="login-loading">
                <Loader2 size={20} className="spin" />
                <span>Verifying your Google account &amp; permissions...</span>
              </div>
            ) : (
              <>
                <div ref={googleBtnRef} className="gsi-button-slot" />
                {!gsiReady && (
                  <p className="muted-small">Loading Google Sign-In...</p>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="setup-callout">
            <p>
              <strong>Connect your backend to sign in:</strong> Add your Google
              Apps Script Web App URL and Google OAuth Client ID in{' '}
              <code>.env</code> or via <strong>API Setup</strong>.
            </p>
            <button
              type="button"
              className="btn btn-primary full-width"
              onClick={onOpenConfig}
            >
              <Settings size={15} />
              Configure API URL &amp; Client ID
            </button>
          </div>
        )}

        <div className="divider">
          <span>or</span>
        </div>

        <button
          type="button"
          className="btn btn-secondary full-width"
          onClick={onEnterDemo}
          disabled={loading}
        >
          <Sparkles size={15} />
          Preview Demo Workspace
        </button>

        <p className="login-footnote">
          Protected by Google ID Token verification, folder-level access control,
          and dynamic session watermarking.
        </p>
      </div>
    </div>
  );
}
