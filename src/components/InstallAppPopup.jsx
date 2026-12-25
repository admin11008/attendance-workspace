import {
  X,
  Download,
  Sparkles,
  Zap,
  Smartphone,
  Share,
  PlusSquare,
  MoreVertical,
  CheckCircle2,
  ShieldCheck,
} from 'lucide-react';

export default function InstallAppPopup({
  open,
  canPromptNatively,
  isIos,
  installStatus,
  onInstall,
  onClose,
}) {
  if (!open) return null;

  const isDone = installStatus === 'installed';
  const isInstalling = installStatus === 'installing';

  return (
    <div
      className="install-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-popup-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="install-popup-card">
        <div className="install-popup-glow" aria-hidden="true" />

        <button
          type="button"
          className="install-close-btn"
          onClick={onClose}
          aria-label="Close install popup"
        >
          <X size={18} />
        </button>

        {/* Branded App Icon Hero */}
        <div className="install-hero">
          <div className="install-icon-ring">
            <img
              src="/icon.svg"
              alt="Attendance Workspace App Icon"
              className="install-app-icon"
              onError={(e) => {
                e.currentTarget.src = '/icon-192.png';
              }}
            />
            <span className="install-icon-sparkle" aria-hidden="true">
              <Sparkles size={13} />
            </span>
          </div>

          <div className="install-title-group">
            <span className="install-pill-tag">
              <Smartphone size={12} />
              Mobile App Ready
            </span>
            <h2 id="install-popup-title">Attendance Workspace</h2>
            <p>
              Install on your home screen for a fast, full-screen native app
              experience anytime.
            </p>
          </div>
        </div>

        {/* Cute Feature Highlights */}
        <div className="install-perks">
          <div className="install-perk perk-indigo">
            <Zap size={14} />
            <span>Instant Launch</span>
          </div>
          <div className="install-perk perk-pink">
            <Smartphone size={14} />
            <span>Full-Screen UI</span>
          </div>
          <div className="install-perk perk-emerald">
            <ShieldCheck size={14} />
            <span>Safe &amp; Light</span>
          </div>
        </div>

        {/* Dynamic Install Action Area */}
        {isDone ? (
          <div className="install-success-box">
            <CheckCircle2 size={22} />
            <div>
              <strong>App Installed!</strong>
              <p>You can now open Attendance Workspace from your home screen.</p>
            </div>
          </div>
        ) : canPromptNatively ? (
          <div className="install-actions">
            <button
              type="button"
              className="btn btn-install-primary full-width"
              onClick={onInstall}
              disabled={isInstalling}
            >
              <Download size={17} />
              <span>{isInstalling ? 'Installing...' : 'Install App Now'}</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost full-width"
              onClick={onClose}
            >
              Maybe Later
            </button>
          </div>
        ) : isIos ? (
          <div className="install-steps-box">
            <p className="install-steps-heading">
              Add to your iPhone / iPad in 2 quick taps:
            </p>
            <ol className="install-steps-list">
              <li>
                <span className="step-badge">1</span>
                <span>
                  Tap the <strong>Share</strong> icon{' '}
                  <span className="inline-icon-chip">
                    <Share size={13} />
                  </span>{' '}
                  at the bottom of Safari.
                </span>
              </li>
              <li>
                <span className="step-badge">2</span>
                <span>
                  Scroll down and tap <strong>Add to Home Screen</strong>{' '}
                  <span className="inline-icon-chip">
                    <PlusSquare size={13} />
                  </span>
                  .
                </span>
              </li>
            </ol>
            <button
              type="button"
              className="btn btn-install-primary full-width"
              onClick={onClose}
            >
              Got it!
            </button>
          </div>
        ) : (
          <div className="install-steps-box">
            <p className="install-steps-heading">
              Install from your browser menu in 2 taps:
            </p>
            <ol className="install-steps-list">
              <li>
                <span className="step-badge">1</span>
                <span>
                  Tap the browser menu{' '}
                  <span className="inline-icon-chip">
                    <MoreVertical size={13} />
                  </span>{' '}
                  at the top-right corner.
                </span>
              </li>
              <li>
                <span className="step-badge">2</span>
                <span>
                  Tap <strong>Install app</strong> or{' '}
                  <strong>Add to Home screen</strong>.
                </span>
              </li>
            </ol>
            <button
              type="button"
              className="btn btn-install-primary full-width"
              onClick={onClose}
            >
              Got it!
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
