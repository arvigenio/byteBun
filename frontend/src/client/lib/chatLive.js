import { createElement, useEffect } from 'react';
import { useDispatch, useStore } from 'react-redux';
import { toast } from 'sonner';
import { api, useChatRoomsQuery } from '../api.js';
import { ChatPopup } from '../components/ChatMenu.jsx';
import { addHead, dockState } from './chatDock.js';
import { chatPrefs, claimAlert, clearDesktop, desktopOn, flashTitle, isFocused, isLookingAt, isMuted, openChat, playIncoming, prepareSound, setUnreadTitle, showDesktop, stopFlash } from './chatAlerts.js';

const preview = (m) => m.body || (m.file ? (m.file.type?.startsWith('image/') ? 'Sent a photo' : `Sent a file: ${m.file.name}`) : 'New message');

/** A teammate's message: sound, then a pop-up in the app or a desktop notification outside it. */
async function alertFor({ room, m, me, rooms }) {
  if (isMuted(chatPrefs(), me.business.id, room)) return;
  addHead(room);
  if (!(await claimAlert(`${me.user.id}:${m.id}`, room))) return;
  if (isLookingAt(room)) return void playIncoming({ soft: true });

  const played = playIncoming();
  const direct = room.startsWith('dm-');
  const group = direct ? null : room === 'team' ? 'Whole team' : (rooms?.events.find((e) => e.key === room)?.name ?? 'Event chat');
  const text = preview(m);
  flashTitle(`${m.by} messaged you`);
  if (!isFocused() && desktopOn()) {
    return showDesktop({ room, title: group ?? m.by, body: group ? `${m.by}: ${text}` : text, silent: !chatPrefs().sound || played });
  }
  // Chatting already: the chat head with its badge is enough, a pop-up would cover the window.
  if (isFocused() && dockState().open.length) return;
  toast.custom(
    (id) =>
      createElement(ChatPopup, {
        by: m.by,
        group,
        text,
        onOpen: () => {
          toast.dismiss(id);
          openChat(room);
        },
        onClose: () => toast.dismiss(id),
      }),
    // One pop-up per conversation: the newest message replaces the one before.
    { id: `chat-${room}`, duration: 7000, position: window.innerWidth <= 720 ? 'top-center' : 'bottom-right' },
  );
}

// The team chat's live feed (backend team/chat.controller.ts 'stream'): one EventSource for the
// whole app. New messages, deletions and read marks refresh the room list (unread badges) and the
// open room; teammates' messages also alert. While it's connected the person isn't emailed about
// unread messages.
export function useChatLive(enabled, me) {
  const dispatch = useDispatch();
  const store = useStore();
  const userId = me.user.id;
  const businessId = me.business?.id;

  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') return undefined;
    prepareSound();
    const source = new EventSource('/api/client/chat/stream', { withCredentials: true });
    let dropped = false;
    const handle = (ev) => {
      let room = null;
      let data = null;
      try {
        ({ room = null, data = null } = JSON.parse(ev.data));
      } catch {
        /* a ping */
      }
      dispatch(api.util.invalidateTags(['Chat', ...(room ? [{ type: 'ChatRoom', id: room }] : [])]));
      if (!room) return;
      if (ev.type === 'message' && data && !data.mine) {
        const rooms = api.endpoints.chatRooms.select()(store.getState()).data;
        void alertFor({ room, m: data, me: { user: { id: userId }, business: { id: businessId } }, rooms });
      }
      // Read on another device or tab, answered, or deleted: nothing to point at any more.
      if (ev.type === 'read' || ev.type === 'deleted' || data?.mine) {
        toast.dismiss(`chat-${room}`);
        void clearDesktop(room);
      }
    };
    for (const type of ['message', 'deleted', 'rooms', 'read']) source.addEventListener(type, handle);
    source.onerror = () => {
      dropped = true;
    };
    // Back after a dropped connection: catch up on what was missed.
    source.onopen = () => {
      if (dropped) dispatch(api.util.invalidateTags(['Chat', 'ChatRoom']));
      dropped = false;
    };
    return () => source.close();
  }, [enabled, dispatch, store, userId, businessId]);

  useEffect(() => {
    if (!enabled) return undefined;
    const back = () => isFocused() && stopFlash();
    // A notification was clicked (public/sw.js).
    const fromWorker = (e) => e.data?.type === 'chat-open' && openChat(e.data.room);
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
    navigator.serviceWorker?.addEventListener('message', fromWorker);
    return () => {
      window.removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', back);
      navigator.serviceWorker?.removeEventListener('message', fromWorker);
    };
  }, [enabled]);
}

/** Unread messages across every room I'm in; also kept in the tab's title. */
export function useChatUnread(enabled) {
  const q = useChatRoomsQuery(undefined, { skip: !enabled });
  const total = enabled && q.data ? [q.data.team, ...q.data.events, ...q.data.people].reduce((n, r) => n + r.unread, 0) : 0;
  useEffect(() => {
    if (!enabled) return undefined;
    setUnreadTitle(total);
    return () => setUnreadTitle(0);
  }, [enabled, total]);
  return total;
}
