const STORAGE_KEY = 'attendance_workspace_config';

export function getRuntimeConfig() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    saved = {};
  }

  return {
    apiBaseUrl: (saved.apiBaseUrl ?? import.meta.env.VITE_API_BASE_URL ?? '').trim(),
    googleClientId: (
      saved.googleClientId ??
      import.meta.env.VITE_GOOGLE_CLIENT_ID ??
      ''
    ).trim(),
    defaultKeyColumn: (
      saved.defaultKeyColumn ??
      import.meta.env.VITE_KEY_COLUMN ??
      'Name'
    ).trim(),
  };
}

export function saveRuntimeConfig(partial) {
  const current = getRuntimeConfig();
  const next = { ...current, ...partial };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function isConfigReady(cfg = getRuntimeConfig()) {
  return Boolean(cfg.apiBaseUrl && cfg.googleClientId);
}
