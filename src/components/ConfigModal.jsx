import { useState } from 'react';
import { X, Save, ShieldCheck } from 'lucide-react';
import { getRuntimeConfig, saveRuntimeConfig } from '../config';

export default function ConfigModal({ onClose, onSaved }) {
  const initial = getRuntimeConfig();
  const [apiBaseUrl, setApiBaseUrl] = useState(initial.apiBaseUrl);
  const [googleClientId, setGoogleClientId] = useState(initial.googleClientId);
  const [defaultKeyColumn, setDefaultKeyColumn] = useState(
    initial.defaultKeyColumn || 'Name'
  );

  function handleSubmit(e) {
    e.preventDefault();
    const updated = saveRuntimeConfig({
      apiBaseUrl: apiBaseUrl.trim(),
      googleClientId: googleClientId.trim(),
      defaultKeyColumn: defaultKeyColumn.trim() || 'Name',
    });
    onSaved(updated);
    onClose();
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="config-modal-title"
      >
        <div className="modal-header">
          <div className="modal-title-row">
            <ShieldCheck size={20} className="accent-icon" />
            <h2 id="config-modal-title">API &amp; Google Sign-In Setup</h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close setup modal"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-form">
          <div className="form-group">
            <label htmlFor="cfg-api-url">Google Apps Script Web App URL</label>
            <input
              id="cfg-api-url"
              type="url"
              placeholder="https://script.google.com/macros/s/.../exec"
              value={apiBaseUrl}
              onChange={(e) => setApiBaseUrl(e.target.value)}
            />
            <span className="form-hint">
              Deploy <code>apps-script/Code.gs</code> as a Web App and paste the{' '}
              <code>/exec</code> URL here.
            </span>
          </div>

          <div className="form-group">
            <label htmlFor="cfg-client-id">Google OAuth Client ID</label>
            <input
              id="cfg-client-id"
              type="text"
              placeholder="123456789-xxxx.apps.googleusercontent.com"
              value={googleClientId}
              onChange={(e) => setGoogleClientId(e.target.value)}
            />
            <span className="form-hint">
              From Google Cloud Console &rarr; Credentials &rarr; OAuth 2.0 Web Client ID.
              Add <code>{window.location.origin}</code> to Authorized JavaScript origins.
            </span>
          </div>

          <div className="form-group">
            <label htmlFor="cfg-key-col">Default Key Column (for Row Matching)</label>
            <input
              id="cfg-key-col"
              type="text"
              placeholder="Name"
              value={defaultKeyColumn}
              onChange={(e) => setDefaultKeyColumn(e.target.value)}
            />
            <span className="form-hint">
              Used for index-independent matching across months/years (e.g.{' '}
              <code>Name</code>, <code>Location</code>, <code>Employee</code>).
            </span>
          </div>

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              <Save size={15} />
              Save Configuration
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
