// Notifications that arrive even when the app is closed. Needs one tap on "Allow", nothing else.
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const bytes = (base64) => Uint8Array.from(atob(base64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Connects this phone to one journey. Call from a tap, because browsers require it. */
export async function subscribe(tripId) {
  if (await Notification.requestPermission() !== 'granted') return false;
  const { pushKey } = await (await fetch('/api/meta')).json();
  const worker = await navigator.serviceWorker.ready;
  const existing = await worker.pushManager.getSubscription();
  const subscription = existing ?? await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(pushKey) });
  const res = await fetch(`/api/trips/${tripId}/push`, { method: 'POST', body: JSON.stringify({ subscription }) });
  if (!res.ok) throw new Error((await res.json()).error);
  return true;
}
