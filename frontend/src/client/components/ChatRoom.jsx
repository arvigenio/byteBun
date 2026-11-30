import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useChatMessagesQuery, useDeleteChatMutation, useOlderChatMessagesMutation, useReadChatMutation, useSendChatMutation } from '../api.js';
import { isFocused, isMuted, playSent, setActiveRoom, toggleMuted, useChatPrefs } from '../lib/chatAlerts.js';
import { compressImage, fileProblem, fmtBytes, PROOF_ACCEPT } from '../lib/upload.js';
import { Button, Icon, ICONS, Loading, Textarea, useConfirm } from '../ui.jsx';
import { Avatar, CHAT_ICONS, RoomAvatar } from './ChatMenu.jsx';

// One team chat conversation, on the Team chat page (bookings/ChatPage.jsx) and in the
// bottom-right chat windows (ChatDock.jsx).

const fmtTime = (iso) => {
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  return new Intl.DateTimeFormat(undefined, today ? { timeStyle: 'short' } : { dateStyle: 'medium', timeStyle: 'short' }).format(d);
};

/** A conversation: header, messages, composer. `dock`: { onMinimize, onClose } in a chat window. */
export function ChatRoom({ room, businessId, onBack, dock }) {
  const prefs = useChatPrefs();
  const muted = isMuted(prefs, businessId, room.key);
  const q = useChatMessagesQuery(room.key);
  const [older, olderState] = useOlderChatMessagesMutation();
  const [earlier, setEarlier] = useState([]); // pages loaded with "Show earlier"
  const [more, setMore] = useState(null);
  const [read] = useReadChatMutation();
  const scroller = useRef(null);
  const messages = useMemo(() => {
    const seen = new Set();
    return [...earlier, ...(q.data?.messages ?? [])].filter((m) => (seen.has(m.id) ? false : seen.add(m.id)));
  }, [earlier, q.data]);
  const lastId = messages.length ? messages[messages.length - 1].id : 0;

  useEffect(() => setActiveRoom(room.key), [room.key]);

  // Newest at the bottom.
  const toBottom = () => {
    // Braces: newer browsers return a promise here, which an effect must not.
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  };
  useEffect(toBottom, [lastId]);

  // Mark read as they come in, or when the person comes back to this window.
  useEffect(() => {
    if (!lastId) return undefined;
    let done = false;
    const mark = () => {
      if (done || !isFocused()) return;
      done = true;
      read({ key: room.key, lastId });
    };
    mark();
    window.addEventListener('focus', mark);
    document.addEventListener('visibilitychange', mark);
    return () => {
      window.removeEventListener('focus', mark);
      document.removeEventListener('visibilitychange', mark);
    };
  }, [lastId, room.key, read]);

  const loadEarlier = async () => {
    const r = await older({ key: room.key, before: messages[0]?.id });
    if (r.error) return toast.error(r.error.message);
    setEarlier((x) => [...r.data.messages, ...x]);
    setMore(r.data.more);
  };
  const hasMore = more ?? q.data?.more;

  return (
    <>
      <header className={`flex items-center gap-2 border-b border-line ${dock ? 'px-2.5 py-2' : 'px-4 py-3'}`}>
        {!dock && (
          <button type="button" className="cursor-pointer rounded-md p-1 desktop:hidden" onClick={onBack} aria-label="Back to conversations">
            <Icon d="M15 18l-6-6 6-6" />
          </button>
        )}
        <RoomAvatar room={room} size={dock ? 'size-9 text-sm' : undefined} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate leading-tight font-semibold">{room.name}</h2>
          <p className="truncate text-xs text-faint">{room.online === undefined ? (room.key === 'team' ? 'Everyone on the team' : 'Event team') : room.online ? 'Active now' : 'Away: gets an email'}</p>
        </div>
        <button type="button" onClick={() => toggleMuted(businessId, room.key)} aria-pressed={muted} aria-label={muted ? 'Unmute this conversation' : 'Mute this conversation'} title={muted ? 'Unmute' : 'Mute'} className="cursor-pointer rounded-full p-2 text-muted hover:bg-sunken hover:text-ink">
          <Icon d={muted ? CHAT_ICONS.bellOff : CHAT_ICONS.bell} className={dock ? 'size-4.5' : undefined} />
        </button>
        {dock && (
          <>
            <button type="button" onClick={dock.onMinimize} aria-label="Minimize" title="Minimize" className="-mx-1 cursor-pointer rounded-full p-1.5 text-brand hover:bg-sunken">
              <Icon d="M6 12h12" />
            </button>
            <button type="button" onClick={dock.onClose} aria-label="Close chat" title="Close chat" className="cursor-pointer rounded-full p-1.5 text-brand hover:bg-sunken">
              <Icon d="M6 6l12 12M18 6L6 18" />
            </button>
          </>
        )}
      </header>
      <div ref={scroller} className={`min-h-0 flex-1 overflow-y-auto overscroll-contain py-3 ${dock ? 'px-2.5' : 'px-4'}`}>
        {q.isLoading ? (
          <Loading />
        ) : (
          <>
            {hasMore && (
              <div className="mb-3 text-center">
                <Button size="sm" variant="ghost" loading={olderState.isLoading} onClick={loadEarlier}>
                  Show earlier messages
                </Button>
              </div>
            )}
            {!messages.length && <p className="py-10 text-center text-sm text-muted">No messages yet. Say hello!</p>}
            <ul className="flex flex-col">
              {messages.map((m, i) => (
                <Message key={m.id} m={m} roomKey={room.key} direct={room.key.startsWith('dm-')} first={!sameGroup(messages[i - 1], m)} last={!sameGroup(m, messages[i + 1])} stamp={newStretch(messages[i - 1], m)} onLoaded={i === messages.length - 1 ? toBottom : undefined} />
              ))}
            </ul>
          </>
        )}
      </div>
      <Composer roomKey={room.key} compact={!!dock} />
    </>
  );
}

const gap = (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
/** A date line goes before the first message and after a quiet stretch. */
const newStretch = (prev, m) => !prev || gap(prev, m) > 30 * 60_000 || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
/** Back-to-back messages from one person read as one group. */
const sameGroup = (a, b) => !!a && !!b && a.userId === b.userId && !newStretch(a, b) && gap(a, b) < 5 * 60_000;

function Message({ m, roomKey, direct, first, last, stamp, onLoaded }) {
  const [del] = useDeleteChatMutation();
  const confirm = useConfirm();
  const image = m.file?.type?.startsWith('image/');
  const remove = async () => {
    if (!(await confirm({ title: 'Delete this message?', body: 'It’s removed for everyone, with its attachment.', action: 'Delete' }))) return;
    const r = await del({ key: roomKey, id: m.id });
    if (r.error) toast.error(r.error.message);
  };
  const corners = m.mine ? `${first ? '' : 'rounded-tr-md'} ${last ? '' : 'rounded-br-md'}` : `${first ? '' : 'rounded-tl-md'} ${last ? '' : 'rounded-bl-md'}`;
  return (
    <li className={`group ${first ? 'mt-3' : 'mt-0.5'}`}>
      {stamp && <p className="py-2 text-center text-xs text-faint">{fmtTime(m.createdAt)}</p>}
      {first && !m.mine && !direct && <p className="mb-0.5 pl-12 text-xs text-muted">{m.by}</p>}
      <div className={`flex items-end gap-2 ${m.mine ? 'flex-row-reverse' : ''}`}>
        {!m.mine && (last ? <Avatar name={m.by} size="size-8 text-xs" /> : <span className="w-8 shrink-0" />)}
        <div title={fmtTime(m.createdAt)} className={`max-w-[75%] rounded-[20px] px-3.5 py-2 text-[15px] ${corners} ${m.mine ? 'bg-brand text-brand-ink' : 'bg-sunken text-ink'} ${m.deleted ? 'italic opacity-60' : ''}`}>
          {m.deleted ? (
            'Message deleted'
          ) : (
            <>
              {m.body && <p className="break-words whitespace-pre-wrap">{m.body}</p>}
              {m.file &&
                (image ? (
                  <a href={m.file.url} target="_blank" rel="noreferrer" className="my-1 block">
                    <img src={m.file.url} alt={m.file.name} className="max-h-64 rounded-lg" loading="lazy" onLoad={onLoaded} />
                  </a>
                ) : (
                  <a href={m.file.url} target="_blank" rel="noreferrer" className={`mt-1 flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm underline ${m.mine ? 'bg-white/15' : 'bg-surface'}`}>
                    <Icon d="M14 3H6a1 1 0 00-1 1v16a1 1 0 001 1h12a1 1 0 001-1V8z M14 3v5h5" className="size-4" />
                    <span className="min-w-0 break-all">
                      {m.file.name} {m.file.size ? `· ${fmtBytes(m.file.size)}` : ''}
                    </span>
                  </a>
                ))}
            </>
          )}
        </div>
        <span className="flex shrink-0 items-center gap-2 self-center text-[11px] text-faint opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
          {fmtTime(m.createdAt)}
          {m.mine && !m.deleted && (
            <button type="button" className="cursor-pointer hover:text-danger" onClick={remove} aria-label="Delete this message">
              <Icon d={ICONS.trash} className="size-4" />
            </button>
          )}
        </span>
      </div>
    </li>
  );
}

function Composer({ roomKey, compact }) {
  const [send, state] = useSendChatMutation();
  const [text, setText] = useState('');
  const [file, setFile] = useState(null);
  const input = useRef(null);
  const box = useRef(null);
  // A chat window was just opened: ready to type (not on phones, where the keyboard would cover it).
  useEffect(() => {
    if (compact && window.innerWidth > 720) box.current?.focus({ preventScroll: true });
  }, [compact]);
  const submit = async (e) => {
    e?.preventDefault();
    if (state.isLoading || (!text.trim() && !file)) return;
    if (file) {
      const problem = fileProblem(file);
      if (problem) return toast.error(problem);
    }
    const form = new FormData();
    form.append('body', text);
    if (file) form.append('file', await compressImage(file));
    const r = await send({ key: roomKey, form });
    if (r.error) return toast.error(r.error.message);
    playSent();
    setText('');
    setFile(null);
    box.current?.focus();
  };
  return (
    <form onSubmit={submit} className={compact ? 'p-2' : 'border-t border-line p-3'}>
      {file && (
        <div className="mb-2 flex items-center gap-2 rounded-btn bg-sunken px-3 py-1.5 text-sm">
          <span className="min-w-0 flex-1 truncate">📎 {file.name}</span>
          <button type="button" className="cursor-pointer text-muted hover:text-danger" onClick={() => setFile(null)} aria-label="Remove the attachment">
            ✕
          </button>
        </div>
      )}
      <div className={`flex items-end ${compact ? 'gap-1' : 'gap-2'}`}>
        <input ref={input} type="file" accept={PROOF_ACCEPT} className="sr-only" onChange={(e) => (setFile(e.target.files?.[0] ?? null), (e.target.value = ''))} />
        <Button variant="ghost" className={compact ? 'px-2!' : ''} onClick={() => input.current?.click()} aria-label="Attach an image or PDF" title="Attach an image or PDF">
          📎
        </Button>
        <Textarea
          ref={box}
          rows={1}
          value={text}
          maxLength={4000}
          placeholder="Write a message…"
          aria-label="Message"
          className="field-sizing-content max-h-40 min-h-10 flex-1 resize-none rounded-[20px]! border-transparent! bg-sunken! px-4!"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <Button type="submit" aria-label="Send" className={`rounded-full! ${compact ? 'px-2.5!' : ''}`} loading={state.isLoading} disabled={!text.trim() && !file}>
          {compact ? <Icon d="M4 12l16-8-6 16-3-7z" className="size-4.5" /> : 'Send'}
        </Button>
      </div>
    </form>
  );
}
