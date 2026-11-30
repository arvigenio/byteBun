import { useSyncExternalStore } from 'react';

// What's in the bottom-right chat dock (components/ChatDock.jsx): open chat windows and chat heads
// (minimized chats and people who just wrote), by room key. Kept while this tab is open.

const MAX_HEADS = 5;
const EMPTY = { open: [], heads: [], list: false };
let state = EMPTY;
let storageKey = null;
const listeners = new Set();

function set(next) {
  state = { ...state, ...next };
  try {
    if (storageKey) window.sessionStorage.setItem(storageKey, JSON.stringify({ open: state.open, heads: state.heads }));
  } catch {
    /* private window: the dock starts empty next time */
  }
  listeners.forEach((l) => l());
}
const without = (list, key) => list.filter((k) => k !== key);

export const dockState = () => state;
const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useDock = () => useSyncExternalStore(subscribe, dockState);

/** Restores this business's dock. Small screens: windows fill the screen, so they come back as heads. */
export function restoreDock(businessId, small) {
  const key = `bb-chat-dock:${businessId}`;
  if (storageKey === key) return;
  storageKey = key;
  let saved = {};
  try {
    saved = JSON.parse(window.sessionStorage.getItem(key)) ?? {};
  } catch {
    /* start empty */
  }
  const open = [...new Set([...(saved.open ?? []), ...state.open])];
  const heads = [...new Set([...(saved.heads ?? []), ...state.heads, ...(small ? open : [])])];
  set({ open: small ? state.open : open, heads: heads.slice(-MAX_HEADS) });
}

/** Opens (or brings to the front) a chat window. */
export const openWindow = (key) => set({ open: [...without(state.open, key), key], heads: without(state.heads, key), list: false });
export const minimizeWindow = (key) => set({ open: without(state.open, key), heads: [...without(state.heads, key), key].slice(-MAX_HEADS) });
export const closeChat = (key) => set({ open: without(state.open, key), heads: without(state.heads, key) });
export const setDockList = (list) => set({ list });
/** Someone wrote: their chat head appears (unless their window is open). */
export function addHead(key) {
  if (!state.open.includes(key) && !state.heads.includes(key)) set({ heads: [...state.heads, key].slice(-MAX_HEADS) });
}
