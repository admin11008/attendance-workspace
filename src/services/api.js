import { getRuntimeConfig } from '../config';
import { demoApiCall } from './demoData';

export class ApiError extends Error {
  constructor(message, code = 'API_ERROR') {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

/**
 * Decode a Google Identity Services JWT credential payload client-side
 * (used only for displaying name/email/avatar and checking expiry locally;
 *  the Apps Script backend independently verifies the token with Google).
 */
export function decodeGoogleJwt(token) {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json = decodeURIComponent(
      atob(padded)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export function isTokenExpired(token) {
  if (!token) return true;
  if (token === 'DEMO_TOKEN') return false;
  const payload = decodeGoogleJwt(token);
  if (!payload || !payload.exp) return true;
  // 30-second safety margin before actual expiry
  return Date.now() >= (payload.exp - 30) * 1000;
}

/**
 * Send a POST request to Google Apps Script Web App.
 * Uses text/plain to avoid CORS preflight (OPTIONS) which Apps Script does not support,
 * while sending valid JSON in the body for JSON.parse(e.postData.contents).
 */
export async function callAppsScript(payload, { demoMode = false } = {}) {
  if (demoMode || payload.idToken === 'DEMO_TOKEN') {
    return demoApiCall(payload);
  }

  const { apiBaseUrl } = getRuntimeConfig();
  if (!apiBaseUrl) {
    throw new ApiError(
      'Apps Script API Base URL is not configured. Open Setup to add your Web App URL.',
      'MISSING_CONFIG'
    );
  }

  if (payload.idToken && isTokenExpired(payload.idToken)) {
    throw new ApiError('Your Google session has expired. Please sign in again.', 'TOKEN_EXPIRED');
  }

  let response;
  try {
    response = await fetch(apiBaseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    throw new ApiError(
      'Unable to reach the Apps Script API. Check your internet connection and Web App URL.',
      'NETWORK_ERROR'
    );
  }

  if (!response.ok) {
    throw new ApiError(`API returned HTTP ${response.status}`, 'HTTP_ERROR');
  }

  let json;
  try {
    json = await response.json();
  } catch {
    throw new ApiError(
      'Invalid JSON response from Apps Script. Make sure the Web App is deployed with "Who has access: Anyone".',
      'PARSE_ERROR'
    );
  }

  if (json.error) {
    const lower = String(json.error).toLowerCase();
    const isExpired =
      json.code === 'TOKEN_EXPIRED' ||
      lower.includes('expired') ||
      lower.includes('invalid or expired');
    throw new ApiError(json.error, isExpired ? 'TOKEN_EXPIRED' : json.code || 'API_ERROR');
  }

  return json;
}
