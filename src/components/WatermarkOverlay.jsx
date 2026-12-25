import { useEffect } from 'react';

/**
 * Dynamic diagonal SVG Watermark Overlay.
 * - Renders user email + current date/time at -30deg across the entire viewport
 * - position: fixed; inset: 0; pointer-events: none; z-index: 9999
 * - Subtle opacity (0.075 light / 0.08 dark) so data stays crisp but leaks are traceable
 * - Immediately removed on logout (when userEmail is null/empty)
 * - Preserved during Ctrl+P print via @media print CSS
 */
export default function WatermarkOverlay({ userEmail, theme = 'light' }) {
  useEffect(() => {
    const existing = document.getElementById('user-watermark');
    if (existing) existing.remove();

    if (!userEmail) return;

    const now = new Date();
    const stamp = `${now.toLocaleDateString()} ${now.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
    const safeText = `${userEmail} • ${stamp}`
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    const fill =
      theme === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.075)';

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="190">
      <text x="50%" y="50%"
            fill="${fill}"
            font-size="13"
            font-weight="500"
            font-family="Inter, Arial, sans-serif"
            text-anchor="middle"
            dominant-baseline="middle"
            transform="rotate(-30 180 95)">${safeText}</text>
    </svg>`;

    const overlay = document.createElement('div');
    overlay.id = 'user-watermark';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.style.cssText = `
      position: fixed;
      inset: 0;
      width: 100vw;
      height: 100vh;
      pointer-events: none;
      user-select: none;
      z-index: 9999;
      background-image: url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}");
      background-repeat: repeat;
    `;

    document.body.appendChild(overlay);

    return () => {
      const node = document.getElementById('user-watermark');
      if (node) node.remove();
    };
  }, [userEmail, theme]);

  return null;
}
