import { auth, db, getFirebaseMessaging } from './firebase';

export type BrowserNotificationPermission = 'default' | 'granted' | 'denied' | 'unsupported';

const ENABLED_PREF_KEY = 'maat_browser_notifications_enabled';
const PROMPT_DISMISSED_KEY = 'maat_browser_notif_prompt_dismissed';
const SW_PATH = '/firebase-messaging-sw.js';

let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;
let lastSyncedTokenKey: string | null = null;

export function isBrowserNotificationSupported(): boolean {
  return typeof window !== 'undefined' && typeof Notification !== 'undefined';
}

export function getBrowserNotificationPermission(): BrowserNotificationPermission {
  if (!isBrowserNotificationSupported()) return 'unsupported';
  return Notification.permission as BrowserNotificationPermission;
}

export function getBrowserNotificationsEnabledPref(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(ENABLED_PREF_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function setBrowserNotificationsEnabledPref(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ENABLED_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function getBrowserNotifPromptDismissed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(PROMPT_DISMISSED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setBrowserNotifPromptDismissed(dismissed: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (dismissed) {
      window.localStorage.setItem(PROMPT_DISMISSED_KEY, 'true');
    } else {
      window.localStorage.removeItem(PROMPT_DISMISSED_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function registerNotificationServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register(SW_PATH, { scope: '/' })
      .catch((err) => {
        console.warn('[Browser Notifications] Service Worker registration failed:', err);
        swRegistrationPromise = null;
        return null;
      });
  }

  return swRegistrationPromise;
}

export async function syncWebPushTokenIfConfigured(businessId?: string): Promise<void> {
  if (typeof window === 'undefined') return;
  const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY?.trim();
  if (!vapidKey) return;
  if (!isBrowserNotificationSupported() || Notification.permission !== 'granted') return;

  try {
    const [messaging, registration] = await Promise.all([
      getFirebaseMessaging(),
      registerNotificationServiceWorker(),
    ]);
    if (!messaging) return;

    const currentUid = auth.currentUser?.uid;
    if (!currentUid) return;

    const [{ getToken }, { doc, setDoc, serverTimestamp }] = await Promise.all([
      import('firebase/messaging'),
      import('firebase/firestore'),
    ]);

    const token = await getToken(messaging, {
      vapidKey,
      ...(registration ? { serviceWorkerRegistration: registration } : {}),
    });

    if (!token) return;

    const cacheKey = `${currentUid}:${token}:${businessId || ''}`;
    if (lastSyncedTokenKey === cacheKey) return;

    // Deterministic URL-safe token doc ID (matches legacy registerDeviceToken format)
    const tokenId = btoa(token)
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '')
      .slice(0, 64);

    await setDoc(
      doc(db, 'users', currentUid, 'deviceTokens', tokenId),
      {
        tokenId,
        userId: currentUid,
        token,
        platform: 'web',
        appVariant: 'admin',
        businessId: businessId || null,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    lastSyncedTokenKey = cacheKey;
  } catch (err) {
    console.warn('[Browser Notifications] Web push token sync skipped:', err);
  }
}

export async function requestBrowserNotificationPermission(
  businessId?: string
): Promise<BrowserNotificationPermission> {
  if (!isBrowserNotificationSupported()) return 'unsupported';

  try {
    const result = await Notification.requestPermission();
    if (result === 'granted') {
      setBrowserNotificationsEnabledPref(true);
      setBrowserNotifPromptDismissed(true);
      await registerNotificationServiceWorker();
      void syncWebPushTokenIfConfigured(businessId);
    } else if (result === 'denied') {
      setBrowserNotifPromptDismissed(true);
    }
    return result as BrowserNotificationPermission;
  } catch (err) {
    console.warn('[Browser Notifications] Permission request failed:', err);
    return getBrowserNotificationPermission();
  }
}

export async function showBrowserNotification(params: {
  title: string;
  body: string;
  tag?: string;
  link?: string;
  onClick?: () => void;
}): Promise<boolean> {
  if (!isBrowserNotificationSupported()) return false;
  if (Notification.permission !== 'granted') return false;
  if (!getBrowserNotificationsEnabledPref()) return false;

  const safeLink =
    params.link && params.link.startsWith('/') && !params.link.startsWith('//')
      ? params.link
      : '/admin';

  const baseOptions: NotificationOptions = {
    body: params.body,
    icon: '/logo-icon.png',
    badge: '/logo-icon.png',
    tag: params.tag,
    data: { link: safeLink },
  };

  try {
    const registration = await registerNotificationServiceWorker();
    if (registration && typeof registration.showNotification === 'function') {
      await registration.showNotification(params.title, {
        ...baseOptions,
        ...(params.tag ? { renotify: true } : {}),
      } as NotificationOptions);
      return true;
    }
  } catch (err) {
    console.warn('[Browser Notifications] SW showNotification fallback:', err);
  }

  try {
    const notif = new Notification(params.title, baseOptions);
    notif.onclick = () => {
      if (typeof window !== 'undefined') {
        window.focus();
      }
      params.onClick?.();
      notif.close();
    };
    return true;
  } catch (err) {
    console.warn('[Browser Notifications] Could not display notification:', err);
    return false;
  }
}
