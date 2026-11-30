import { useSyncExternalStore } from 'react';
import { navigate } from '../../lib/router.js';
import { openWindow } from './chatDock.js';
import { bookingsBase, PRODUCT, surface } from './surface.js';

// Team chat alerts: sounds, desktop notifications, the tab title, and this device's choices
// (sound, desktop notifications, muted conversations). The pop-up itself is ChatPopup
// (components/ChatMenu.jsx); lib/chatLive.js decides when to alert.

// ---- This device's choices (localStorage, shared by its tabs) ----

const PREFS_KEY = 'bb-chat-prefs';
const DEFAULTS = { sound: true, desktop: true, muted: [], promptDismissed: false };
const read = (key, fallback) => {
  try {
    return JSON.parse(window.localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (key, value) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private window: the choice lasts until the page closes */
  }
};
const loadPrefs = () => ({ ...DEFAULTS, ...read(PREFS_KEY, {}) });
let prefs = loadPrefs();
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());

window.addEventListener('storage', (e) => {
  if (e.key !== PREFS_KEY) return;
  prefs = loadPrefs();
  emit();
});

export const chatPrefs = () => prefs;
export function setChatPrefs(patch) {
  prefs = { ...prefs, ...patch };
  write(PREFS_KEY, prefs);
  emit();
}
const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useChatPrefs = () => useSyncExternalStore(subscribe, chatPrefs);

// Room keys like "team" repeat across businesses.
const muteKey = (businessId, room) => `${businessId}|${room}`;
export const isMuted = (p, businessId, room) => p.muted.includes(muteKey(businessId, room));
export function toggleMuted(businessId, room) {
  const k = muteKey(businessId, room);
  setChatPrefs({ muted: prefs.muted.includes(k) ? prefs.muted.filter((x) => x !== k) : [...prefs.muted, k] });
}

// ---- What the person is looking at ----

export const isFocused = () => document.visibilityState === 'visible' && document.hasFocus();
const activeRooms = new Set();
/** An open conversation (ChatRoom). Returns the cleanup. */
export function setActiveRoom(key) {
  activeRooms.add(key);
  return () => activeRooms.delete(key);
}
export const isLookingAt = (room) => activeRooms.has(room) && isFocused();

/** Opens a conversation from anywhere in the app: a chat window, or on the Team chat page, there. */
export function openChat(room) {
  if (!window.location.pathname.startsWith(`${bookingsBase}/chat`)) return openWindow(room);
  navigate(`${bookingsBase}/chat#${encodeURIComponent(room)}`);
  // pushState doesn't fire it; the chat page (if already open) listens for it.
  window.dispatchEvent(new Event('hashchange'));
}

// ---- One alert per message, however many tabs are open ----

const CLAIMED_KEY = 'bb-chat-claimed';

/** True in the one tab that should alert: the conversation's, else the focused, else a visible one. */
export async function claimAlert(id, room) {
  const delay = isLookingAt(room) ? 0 : isFocused() ? 60 : document.visibilityState === 'visible' ? 180 : 400;
  if (delay) await new Promise((r) => setTimeout(r, delay));
  const take = () => {
    const seen = read(CLAIMED_KEY, []);
    if (seen.includes(id)) return false;
    write(CLAIMED_KEY, [...seen.slice(-49), id]);
    return true;
  };
  return navigator.locks ? navigator.locks.request('bb-chat-alert', take) : take();
}

// ---- Sounds (made here, no audio files) ----

let audio = null;
// Browsers only allow sound after the person has clicked or typed on the page.
function unlock() {
  const Ctx = window.AudioContext ?? window.webkitAudioContext;
  if (!Ctx) return;
  audio ??= new Ctx();
  if (audio.state !== 'running') audio.resume().catch(() => {});
}
/** Start listening for that first click or key press (once per page). */
let listening = false;
export function prepareSound() {
  if (listening) return;
  listening = true;
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock);
}

/** notes: [start seconds, from Hz, to Hz, length seconds]. True if it could play. */
function play(notes, volume) {
  if (!prefs.sound || audio?.state !== 'running') return false;
  for (const [at, from, to, length] of notes) {
    const t = audio.currentTime + at;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + length * 0.5);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }
  return true;
}

let lastPlayed = 0;
/** A message arrived: a rising two-note chime (quieter in the open conversation). */
export function playIncoming({ soft = false } = {}) {
  // A burst of messages rings once.
  if (Date.now() - lastPlayed < 700) return true;
  const ok = play(
    [
      [0, 587, 622, 0.16],
      [0.1, 880, 932, 0.3],
    ],
    soft ? 0.06 : 0.2,
  );
  if (ok) lastPlayed = Date.now();
  return ok;
}
/** My message was sent: a short soft pop. */
export const playSent = () => play([[0, 340, 620, 0.09]], 0.08);

// ---- Desktop notifications ----

export const desktopSupported = () => typeof Notification !== 'undefined';
export const desktopPermission = () => (desktopSupported() ? Notification.permission : 'unsupported');
export const desktopOn = (p = prefs) => desktopPermission() === 'granted' && p.desktop;

/** Asks the browser's permission (must come from a click). */
export async function enableDesktop() {
  if (!desktopSupported()) return 'unsupported';
  const result = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (result === 'granted') setChatPrefs({ desktop: true });
  else emit(); // the buttons show the new permission
  return result;
}

export async function showDesktop({ room, title, body, silent }) {
  const options = { body, silent, tag: `chat-${room}`, renotify: true, icon: `/client/${surface === 'portal' ? 'portal' : 'bookings'}-icon-192.png`, data: { room, url: `${bookingsBase}/chat#${encodeURIComponent(room)}` } };
  try {
    // Android only allows notifications through the service worker (public/sw.js opens the chat).
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg?.active) return await reg.showNotification(title, options);
    const n = new Notification(title, options);
    n.onclick = () => {
      window.focus();
      openChat(room);
      n.close();
    };
  } catch {
    /* blocked by the system: the badge and title still show it */
  }
}

/** Read or deleted somewhere else: take the notification away. */
export async function clearDesktop(room) {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const list = (await reg?.getNotifications({ tag: `chat-${room}` })) ?? [];
    list.forEach((n) => n.close());
  } catch {
    /* nothing to clear */
  }
}

// ---- Tab title: "(2) Byte Bun Bookings", and who wrote while the tab is in the background ----

let unread = 0;
let flashTimer = null;
const baseTitle = () => (unread ? `(${unread > 99 ? '99+' : unread}) ${PRODUCT.name}` : PRODUCT.name);

export function setUnreadTitle(n) {
  unread = n;
  if (!n) stopFlash();
  else if (!flashTimer) document.title = baseTitle();
  // The installed app's icon.
  const badge = n ? navigator.setAppBadge?.(n) : navigator.clearAppBadge?.();
  badge?.catch?.(() => {});
}

export function flashTitle(text) {
  if (isFocused()) return;
  clearInterval(flashTimer);
  let on = true;
  document.title = text;
  flashTimer = setInterval(() => {
    on = !on;
    document.title = on ? text : baseTitle();
  }, 1500);
}

export function stopFlash() {
  clearInterval(flashTimer);
  flashTimer = null;
  document.title = baseTitle();
}
