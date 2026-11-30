import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useChatRoomsQuery } from '../api.js';
import { onRouteLinkClick } from '../../lib/router.js';
import { isMuted, useChatPrefs } from '../lib/chatAlerts.js';
import { closeChat, minimizeWindow, openWindow, restoreDock, setDockList, useDock } from '../lib/chatDock.js';
import { bookingsBase } from '../lib/surface.js';
import { Icon, ICONS } from '../ui.jsx';
import { CHAT_ICONS, ChatSettings, ConversationRow, RoomAvatar, sortRooms } from './ChatMenu.jsx';
import { ChatRoom } from './ChatRoom.jsx';

// The team chat at the bottom right of every page: a round button with the unread count (opens the
// conversations), chat heads above it, and chat windows beside it. Phones: one window, full screen.
// Not on the Team chat page itself.

const onResize = (l) => {
  window.addEventListener('resize', l);
  return () => window.removeEventListener('resize', l);
};
const useWidth = () => useSyncExternalStore(onResize, () => window.innerWidth);
const isSmall = (w) => w <= 720;
/** How many chat windows fit side by side. */
const fits = (w) => (w >= 1180 ? 3 : w >= 840 ? 2 : 1);

export default function ChatDock({ unread, businessId }) {
  const dock = useDock();
  const width = useWidth();
  const rooms = useChatRoomsQuery();
  const small = isSmall(width);
  useEffect(() => restoreDock(businessId, isSmall(window.innerWidth)), [businessId]);

  const byKey = rooms.data ? new Map(sortRooms(rooms.data).map((r) => [r.key, r])) : new Map();
  const known = dock.open.filter((k) => byKey.has(k));
  const windows = known.slice(-fits(width));
  // Windows that don't fit wait as heads.
  const heads = [...known.slice(0, -fits(width)), ...dock.heads].filter((k) => byKey.has(k));
  const covered = small && windows.length > 0;

  return (
    <>
      <div className={covered ? 'fixed inset-0 z-40' : 'pointer-events-none fixed right-24 bottom-0 z-30 flex items-end gap-3'}>
        {windows.map((key) => (
          <section key={key} aria-label={`Chat: ${byKey.get(key).name}`} className={`pointer-events-auto flex flex-col overflow-hidden border-line bg-surface ${covered ? 'h-dvh w-full' : 'h-[455px] max-h-[calc(100vh-72px)] w-[328px] rounded-t-xl border border-b-0 shadow-[0_0_28px_rgba(16,24,40,0.2)]'}`}>
            <ChatRoom room={byKey.get(key)} businessId={businessId} dock={{ onMinimize: () => minimizeWindow(key), onClose: () => closeChat(key) }} />
          </section>
        ))}
      </div>
      {!covered && (
        <div className="fixed right-4 bottom-4 z-30 flex flex-col items-center gap-2.5">
          {heads.map((key) => (
            <Head key={key} room={byKey.get(key)} />
          ))}
          <Launcher unread={unread} open={dock.list} businessId={businessId} rooms={rooms} />
        </div>
      )}
    </>
  );
}

function Head({ room }) {
  return (
    <div className="group relative">
      <button type="button" onClick={() => openWindow(room.key)} aria-label={room.unread ? `${room.name}, ${room.unread} unread` : room.name} title={room.name} className="block cursor-pointer rounded-full bg-surface shadow-lg transition hover:scale-105">
        <RoomAvatar room={room} size="size-12 text-base" />
      </button>
      {room.unread > 0 && <span className="pointer-events-none absolute -top-1 -left-1 min-w-5 rounded-full bg-danger px-1 text-center text-[11px] leading-5 font-bold text-white">{room.unread > 99 ? '99+' : room.unread}</span>}
      <button type="button" onClick={() => closeChat(room.key)} aria-label={`Close ${room.name}`} className="absolute -top-1 -right-1 grid size-5 cursor-pointer place-items-center rounded-full border border-line bg-surface text-muted opacity-0 shadow group-focus-within:opacity-100 group-hover:opacity-100 hover:text-ink mobile:opacity-100">
        <Icon d="M6 6l12 12M18 6L6 18" className="size-3" />
      </button>
    </div>
  );
}

function Launcher({ unread, open, businessId, rooms }) {
  const [settings, setSettings] = useState(false);
  const prefs = useChatPrefs();
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = () => setDockList(false);
    const outside = (e) => !box.current?.contains(e.target) && close();
    const esc = (e) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  const toggle = () => {
    setSettings(false);
    setDockList(!open);
  };
  return (
    <div ref={box}>
      {open && (
        <div role="dialog" aria-label="Chats" className="absolute right-0 bottom-16 flex max-h-[min(560px,calc(100vh-140px))] w-90 max-w-[calc(100vw-32px)] flex-col overflow-hidden rounded-card border border-line bg-surface shadow-[0_0_28px_rgba(16,24,40,0.2)]">
          <div className="flex items-center justify-between px-4 pt-3 pb-1">
            <h2 className="text-lg font-bold">Chats</h2>
            <button type="button" onClick={() => setSettings((s) => !s)} aria-pressed={settings} aria-label="Sound and notifications" title="Sound and notifications" className={`cursor-pointer rounded-full p-2 hover:bg-sunken ${settings ? 'bg-sunken text-ink' : 'text-muted'}`}>
              <Icon d={CHAT_ICONS.gear} className="size-4.5" />
            </button>
          </div>
          {settings ? (
            <div className="px-4 pt-2 pb-4">
              <ChatSettings />
            </div>
          ) : (
            <ul className="min-h-0 flex-1 overflow-y-auto p-1.5">
              {rooms.error && <li className="p-3 text-sm text-muted">{rooms.error.message}</li>}
              {rooms.data &&
                sortRooms(rooms.data).map((r) => (
                  <li key={r.key}>
                    <ConversationRow room={r} muted={isMuted(prefs, businessId, r.key)} onOpen={openWindow} />
                  </li>
                ))}
            </ul>
          )}
          <a
            href={`${bookingsBase}/chat`}
            onClick={(e) => {
              setDockList(false);
              onRouteLinkClick(e);
            }}
            className="block border-t border-line px-4 py-3 text-center text-sm font-semibold text-brand hover:bg-sunken"
          >
            See all in Team chat
          </a>
        </div>
      )}
      <button type="button" onClick={toggle} aria-expanded={open} aria-label={unread ? `Team chat, ${unread} unread` : 'Team chat'} title="Team chat" className="relative grid size-14 cursor-pointer place-items-center rounded-full bg-brand text-brand-ink shadow-lg transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
        <Icon d={open ? 'M6 9l6 6 6-6' : ICONS.chat} className="size-7" />
        {unread > 0 && <span className="absolute -top-1 -right-1 min-w-5.5 rounded-full border-2 border-surface bg-danger px-1 text-center text-xs leading-4.5 font-bold text-white">{unread > 99 ? '99+' : unread}</span>}
      </button>
    </div>
  );
}
