import { toast } from 'sonner';
import { desktopOn, desktopPermission, enableDesktop, playIncoming, setChatPrefs, useChatPrefs } from '../lib/chatAlerts.js';
import { Checkbox, Icon, ICONS } from '../ui.jsx';

// The team chat's shared pieces: avatars, conversation rows, the new-message pop-up, and
// the sound/notification choices. (The bottom-right chat itself is ChatDock.jsx.)

export const CHAT_ICONS = {
  bell: 'M18 9a6 6 0 10-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9zM10 20a2.2 2.2 0 004 0',
  bellOff: 'M3 3l18 18M8.5 4.2A6 6 0 0118 9c0 2 .3 3.5.8 4.6M6.3 7.2A6 6 0 006 9c0 6-2.5 7-2.5 7H16M10 20a2.2 2.2 0 004 0',
  gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 9a2 2 0 100-4 2 2 0 000 4zM8 19a2 2 0 100-4 2 2 0 000 4z',
};

const TONES = ['bg-brand-soft text-brand', 'bg-ok-soft text-ok', 'bg-warn-soft text-warn', 'bg-danger-soft text-danger'];
const tone = (s) => TONES[[...s].reduce((n, c) => (n * 31 + c.codePointAt(0)) % 9973, 7) % TONES.length];
const initials = (name) =>
  name
    .split('@')[0]
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => [...w][0].toUpperCase())
    .join('') || '?';

/** A person's initials, or an icon for a group ('team' | 'event'). `online`: undefined = no dot. */
export function Avatar({ name, group, online, size = 'size-10 text-sm' }) {
  return (
    <span className="relative inline-flex shrink-0" aria-hidden="true">
      <span className={`grid place-items-center rounded-full font-semibold ${size} ${group === 'team' ? 'bg-brand text-brand-ink' : tone(name)}`}>{group ? <Icon d={group === 'team' ? ICONS.users : ICONS.star} className="size-1/2" /> : initials(name)}</span>
      {online && <span className="absolute right-0 bottom-0 size-3 rounded-full border-2 border-surface bg-ok" />}
    </span>
  );
}

const groupOf = (key) => (key === 'team' ? 'team' : key.startsWith('event-') ? 'event' : null);
export const RoomAvatar = ({ room, size }) => <Avatar name={room.name} group={groupOf(room.key)} online={room.online} size={size} />;

function ago(iso) {
  const min = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  if (min < 1) return 'now';
  if (min < 60) return `${min}m`;
  if (min < 1440) return `${Math.floor(min / 60)}h`;
  if (min < 10_080) return `${Math.floor(min / 1440)}d`;
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(iso));
}

/** Every conversation, newest first (the ones without messages after, in their usual order). */
export function sortRooms(r) {
  const at = (x) => (x.lastMessageAt ? new Date(x.lastMessageAt).getTime() : 0);
  return [r.team, ...r.events, ...r.people].sort((a, b) => at(b) - at(a));
}

export function ConversationRow({ room, muted, current, onOpen }) {
  const last = room.last ? `${room.last.mine ? 'You: ' : room.key.startsWith('dm-') ? '' : `${room.last.by}: `}${room.last.text}` : 'No messages yet';
  const bold = room.unread > 0;
  return (
    <button type="button" onClick={() => onOpen(room.key)} aria-current={current ? 'true' : undefined} className={`flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left ${current ? 'bg-brand-soft' : 'hover:bg-sunken'}`}>
      <RoomAvatar room={room} size="size-12 text-base" />
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[15px] text-ink ${bold ? 'font-bold' : 'font-medium'}`}>{room.name}</span>
        <span className={`flex items-baseline gap-1 text-[13px] ${bold ? 'font-semibold text-ink' : 'text-faint'}`}>
          <span className="truncate">{last}</span>
          {room.lastMessageAt && <span className="shrink-0">· {ago(room.lastMessageAt)}</span>}
        </span>
      </span>
      {muted && <Icon d={CHAT_ICONS.bellOff} className="size-4 text-faint" />}
      {bold && (
        <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-bold text-brand-ink" aria-label={`${room.unread} unread`}>
          {room.unread > 99 ? '99+' : room.unread}
        </span>
      )}
    </button>
  );
}

/** Asks for permission and says what happened. */
export async function turnOnDesktop() {
  const result = await enableDesktop();
  if (result === 'granted') toast.success('Desktop notifications are on.');
  else if (result === 'denied') toast.error('Your browser is blocking notifications. Allow them in the browser’s site settings, then try again.');
}

/** This device's sound and desktop notifications. */
export function ChatSettings() {
  const p = useChatPrefs();
  const permission = desktopPermission();
  return (
    <div className="flex flex-col gap-3">
      <Checkbox
        label="Sounds"
        hint="When a message arrives or is sent."
        checked={p.sound}
        onChange={(e) => {
          setChatPrefs({ sound: e.target.checked });
          if (e.target.checked) playIncoming();
        }}
      />
      {permission !== 'unsupported' && (
        <Checkbox
          label="Desktop notifications"
          hint={permission === 'denied' ? 'Blocked in your browser’s site settings.' : 'When you’re in another tab or app.'}
          checked={desktopOn(p)}
          onChange={(e) => (e.target.checked ? turnOnDesktop() : setChatPrefs({ desktop: false }))}
        />
      )}
      <p className="text-xs text-faint">These choices are for this device.</p>
    </div>
  );
}

/** A new message while the person is elsewhere in the app. */
export function ChatPopup({ by, group, text, onOpen, onClose }) {
  return (
    <div className="flex w-[356px] max-w-[calc(100vw-32px)] items-center gap-1 rounded-2xl border border-line bg-surface p-2 text-ink shadow-xl">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl p-1.5 text-left hover:bg-sunken">
        <Avatar name={by} size="size-11 text-sm" />
        <span className="min-w-0">
          <span className="block truncate text-sm font-bold">
            {by}
            {group && <span className="font-normal text-faint"> · {group}</span>}
          </span>
          <span className="line-clamp-2 text-sm break-words text-muted">{text}</span>
        </span>
      </button>
      <button type="button" onClick={onClose} aria-label="Dismiss" className="cursor-pointer self-start rounded-full p-1 text-faint hover:bg-sunken hover:text-ink">
        <Icon d="M6 6l12 12M18 6L6 18" className="size-4" />
      </button>
    </div>
  );
}
