import { useEffect, useState } from 'react';
import { useChatRoomsQuery, useMeQuery } from '../api.js';
import { CHAT_ICONS, ChatSettings, ConversationRow, sortRooms, turnOnDesktop } from '../components/ChatMenu.jsx';
import { ChatRoom } from '../components/ChatRoom.jsx';
import { desktopPermission, isMuted, setChatPrefs, useChatPrefs } from '../lib/chatAlerts.js';
import { Button, Dialog, Empty, Icon, ICONS, Input, Loading, Notice, PageHeader } from '../ui.jsx';

// The team chat (backend team/chat.service.ts): the whole team, each of my events (owners and
// admins: every event), and direct messages. Text plus one image or PDF per message. Live updates
// and unread counts come from lib/chatLive.js, sounds and notifications from lib/chatAlerts.js; the room is in the URL hash (#team, #event-12,
// #dm-<userId>) so links can open one.

const keyFromHash = () => decodeURIComponent(window.location.hash.slice(1)) || null;

export function ChatPage() {
  const rooms = useChatRoomsQuery();
  const { data: me } = useMeQuery();
  const prefs = useChatPrefs();
  const [settings, setSettings] = useState(false);
  const [key, setKey] = useState(keyFromHash);
  useEffect(() => {
    const on = () => setKey(keyFromHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const open = (k) => {
    window.history.replaceState(null, '', `#${encodeURIComponent(k)}`);
    setKey(k);
  };
  if (rooms.isLoading) return <Loading />;
  if (rooms.error) return <Empty title="The chat isn’t available">{rooms.error.message}</Empty>;
  const r = rooms.data;
  const all = [r.team, ...r.events, ...r.people];
  const current = all.find((x) => x.key === key) ?? null;
  return (
    <>
      <PageHeader
        title="Team chat"
        description="Talk with your whole team, an event’s team, or one person."
        actions={
          <Button variant="secondary" onClick={() => setSettings(true)}>
            <Icon d={CHAT_ICONS.bell} className="size-4" /> Sound & notifications
          </Button>
        }
      />
      <Dialog open={settings} onClose={() => setSettings(false)} title="Sound & notifications" footer={<Button onClick={() => setSettings(false)}>Done</Button>}>
        <ChatSettings />
      </Dialog>
      {desktopPermission() === 'default' && !prefs.promptDismissed && (
        <Notice tone="info" className="mb-4" title="Never miss a message">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>Get a notification when a teammate writes while you’re in another tab or app.</span>
            <span className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => setChatPrefs({ promptDismissed: true })}>
                Not now
              </Button>
              <Button size="sm" onClick={turnOnDesktop}>
                Turn on
              </Button>
            </span>
          </div>
        </Notice>
      )}
      <div className="grid h-[70vh] min-h-[440px] grid-rows-[minmax(0,1fr)] overflow-hidden rounded-card border border-line bg-surface desktop:grid-cols-[320px_minmax(0,1fr)]">
        <aside className={`min-h-0 border-line desktop:border-r ${current ? 'mobile:hidden' : ''}`} aria-label="Conversations">
          <RoomList r={r} current={key} onOpen={open} isMuted={(k) => isMuted(prefs, me?.business?.id, k)} />
        </aside>
        <section className={`flex min-h-0 min-w-0 flex-col ${current ? '' : 'mobile:hidden'}`}>
          {current ? <ChatRoom key={current.key} room={current} businessId={me?.business?.id} onBack={() => (window.history.replaceState(null, '', window.location.pathname), setKey(null))} /> : (
            <div className="m-auto flex flex-col items-center gap-3 p-8 text-center text-sm text-muted">
              <span className="grid size-16 place-items-center rounded-full bg-brand-soft text-brand">
                <Icon d={ICONS.chat} className="size-8" />
              </span>
              Choose a conversation to start chatting.
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function RoomList({ r, current, onOpen, isMuted: muted }) {
  const [search, setSearch] = useState('');
  const q = search.trim().toLowerCase();
  const list = sortRooms(r).filter((x) => !q || `${x.name} ${x.email ?? ''}`.toLowerCase().includes(q));
  return (
    <nav className="flex h-full flex-col">
      <div className="p-3 pb-2">
        <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search chats" aria-label="Search chats" className="rounded-full! border-transparent! bg-sunken! px-4!" />
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
        {list.map((room) => (
          <li key={room.key}>
            <ConversationRow room={room} current={current === room.key} muted={muted(room.key)} onOpen={onOpen} />
          </li>
        ))}
        {!list.length && <li className="px-3 py-6 text-center text-sm text-muted">No chats found.</li>}
        {!r.people.length && !q && <li className="px-3 py-3 text-center text-xs text-muted">Invite people on the Team page to message them.</li>}
      </ul>
    </nav>
  );
}
