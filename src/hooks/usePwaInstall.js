import { useState, useEffect, useCallback } from 'react';

const DISMISS_KEY = 'attendance_pwa_popup_dismissed_at';
const DISMISS_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

function checkIsStandalone() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true ||
    document.referrer.includes('android-app://')
  );
}

function detectPlatform() {
  if (typeof navigator === 'undefined') {
    return { isIos: false, isAndroid: false, isMobile: false };
  }
  const ua = navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isMobile = isIos || isAndroid || /Mobile|Tablet/i.test(ua);
  return { isIos, isAndroid, isMobile };
}

function wasRecentlyDismissed() {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    return Date.now() - Number(raw) < DISMISS_TTL_MS;
  } catch {
    return false;
  }
}

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(() => checkIsStandalone());
  const [showPopup, setShowPopup] = useState(false);
  const [installStatus, setInstallStatus] = useState('idle'); // 'idle' | 'installing' | 'installed'
  const platform = detectPlatform();

  useEffect(() => {
    if (isInstalled) return;

    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      if (!wasRecentlyDismissed()) {
        setTimeout(() => {
          setShowPopup((prev) => prev || true);
        }, 1200);
      }
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setInstallStatus('installed');
      setTimeout(() => {
        setShowPopup(false);
      }, 1800);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    // For mobile users (iOS Safari or Android before native prompt fires),
    // show the cute branded install popup after a short delay if not dismissed recently
    let mobileTimer;
    if (platform.isMobile && !wasRecentlyDismissed()) {
      mobileTimer = setTimeout(() => {
        setShowPopup(true);
      }, 1800);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      if (mobileTimer) clearTimeout(mobileTimer);
    };
  }, [isInstalled, platform.isMobile]);

  const openInstallPopup = useCallback(() => {
    setShowPopup(true);
  }, []);

  const dismissPopup = useCallback(() => {
    setShowPopup(false);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // ignore storage errors
    }
  }, []);

  const triggerInstall = useCallback(async () => {
    if (!deferredPrompt) return false;
    setInstallStatus('installing');
    try {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setInstallStatus('installed');
        setIsInstalled(true);
        setDeferredPrompt(null);
        setTimeout(() => setShowPopup(false), 1600);
        return true;
      }
      setInstallStatus('idle');
      return false;
    } catch {
      setInstallStatus('idle');
      return false;
    }
  }, [deferredPrompt]);

  return {
    isInstalled,
    canPromptNatively: Boolean(deferredPrompt),
    isIos: platform.isIos,
    isMobile: platform.isMobile,
    showPopup: !isInstalled && showPopup,
    installStatus,
    openInstallPopup,
    dismissPopup,
    triggerInstall,
  };
}
