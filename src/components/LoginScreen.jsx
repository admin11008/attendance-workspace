import { useEffect, useRef, useState } from 'react';
import {
  Settings,
  AlertCircle,
  Sparkles,
  Sun,
  Moon,
  Loader2,
  ExternalLink,
  KeyRound,
  Download,
} from 'lucide-react';
import { isConfigReady } from '../config';

function isEmbeddedWebView() {
  const ua = navigator.userAgent || '';
  return /WhatsApp|FBAN|FBAV|Instagram|Line\/|Twitter|Snapchat|; wv\)/i.test(ua);
}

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
  initialJoinCode = '',
  pendingEmail = '',
  onJoinWithCode,
  onCheckApproval,
  isAppInstalled = false,
  onOpenInstall,
}) {
  const googleBtnRef = useRef(null);
  const [gsiReady, setGsiReady] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState(initialJoinCode);
  const configured = isConfigReady(config);
  const inWebView = isEmbeddedWebView();
  const isInsecureHttp =
    window.location.protocol === 'http:' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1';

  useEffect(() => {
    if (!configured || isInsecureHttp) return;

    let cancelled = false;
    let attempts = 0;

    function initGsi() {
      if (cancelled) return;
      if (window.google?.accounts?.id && googleBtnRef.current) {
        try {
          const parentWidth = googleBtnRef.current.parentElement?.clientWidth || 300;
          const btnWidth = Math.max(220, Math.min(320, Math.floor(parentWidth)));

          window.google.accounts.id.initialize({
            client_id: config.googleClientId,
            callback: (response) => {
              if (response?.credential) {
                onGoogleCredential(response.credential);
              }
            },
            ux_mode: 'popup',
            auto_select: false,
            cancel_on_tap_outside: true,
            itp_support: true,
            use_fedcm_for_prompt: true,
          });

          googleBtnRef.current.innerHTML = '';
          window.google.accounts.id.renderButton(googleBtnRef.current, {
            type: 'standard',
            theme: theme === 'dark' ? 'filled_black' : 'outline',
            size: 'large',
            text: 'signin_with',
            shape: 'rectangular',
            width: btnWidth,
          });

          // Show native One Tap sheet on mobile browsers where popups can be blocked
          try {
            window.google.accounts.id.prompt();
          } catch {
            // Ignore if One Tap is suppressed
          }

          setGsiReady(true);
        } catch (err) {
          console.error('Google Sign-In init error:', err);
        }
        return;
      }

      if (attempts < 50) {
        attempts += 1;
        setTimeout(initGsi, 150);
      }
    }

    initGsi();
    return () => {
      cancelled = true;
    };
  }, [configured, isInsecureHttp, config.googleClientId, theme, onGoogleCredential]);

  return (
    <div className="login-page">
      <div className="login-ambient-bg" aria-hidden="true">
        <span className="ambient-orb orb-1" />
        <span className="ambient-orb orb-2" />
        <span className="ambient-orb orb-3" />
      </div>

      <div className="login-topbar">
        {!isAppInstalled && onOpenInstall && (
          <button
            type="button"
            className="btn btn-install-chip"
            onClick={onOpenInstall}
            title="Install Attendance Workspace App"
          >
            <Download size={14} />
            <span>Install App</span>
          </button>
        )}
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
          <img src="/icon.svg" alt="Attendance Workspace" className="login-app-icon" />
        </div>
        <h1>Attendance Workspace</h1>
        <p className="login-subtitle">
          Sign in with your authorized Google account to access your assigned
          managements and yearly attendance records.
        </p>

        {isInsecureHttp && (
          <div className="alert alert-warning" role="alert">
            <AlertCircle size={16} />
            <span>
              Google Sign-In requires <strong>HTTPS</strong>. Please open{' '}
              <a
                href={`https://${window.location.host}${window.location.pathname}`}
                style={{ color: 'inherit', fontWeight: 600 }}
              >
                https://{window.location.host}
              </a>
              .
            </span>
          </div>
        )}

        {inWebView && (
          <div className="alert alert-warning" role="alert">
            <ExternalLink size={16} />
            <span>
              Opened inside an in-app browser. Google blocks sign-in inside
              WhatsApp/in-app browsers—tap the menu (<strong>⋮</strong>) and choose{' '}
              <strong>Open in Chrome / Safari</strong>.
            </span>
          </div>
        )}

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

        {initialJoinCode && !pendingEmail && (
          <div className="alert alert-info" role="status">
            <KeyRound size={16} />
            <span>
              Invite code <strong>{initialJoinCode}</strong> detected! Sign in with
              Google below to join automatically.
            </span>
          </div>
        )}

        {pendingEmail && (
          <div className="join-code-box">
            <div style={{ marginBottom: '10px', fontSize: '13px' }}>
              <strong>Waiting for Admin Approval</strong> ({pendingEmail})
              <p style={{ margin: '4px 0 10px', fontSize: '12px', color: 'var(--text-muted)' }}>
                Your request has been sent to the Admin. Once approved, this page
                will open automatically (or tap Check Status below).
              </p>
              <button
                type="button"
                className="btn btn-primary full-width"
                onClick={onCheckApproval}
                disabled={loading}
              >
                {loading ? 'Checking...' : 'Check Approval Status'}
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onJoinWithCode?.(joinCodeInput);
              }}
            >
              <label htmlFor="join-code-input">
                Optional: Have a Management Join Code?
              </label>
              <div className="join-code-row">
                <input
                  id="join-code-input"
                  type="text"
                  placeholder="e.g. NLR-4829"
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  required
                />
                <button
                  type="submit"
                  className="btn btn-secondary"
                  disabled={loading || !joinCodeInput.trim()}
                >
                  Request
                </button>
              </div>
            </form>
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
                {!gsiReady && !isInsecureHttp && (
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
          Protected by Google ID Token verification and folder-level access control.
        </p>
      </div>
    </div>
  );
}
