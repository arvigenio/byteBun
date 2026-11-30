// Live streams (SSE) end when the server shuts down: an open one would keep the process from exiting.
import type { MessageEvent } from '@nestjs/common';
import { endWith, ignoreElements, interval, map, merge, type Observable, takeUntil } from 'rxjs';

/** The messages plus a ping every 25 seconds, until `source` (a Subject) completes. */
export function withPings(messages: Observable<MessageEvent>, source: Observable<unknown>): Observable<MessageEvent> {
  const pings = interval(25_000).pipe(map(() => ({ type: 'ping', data: '' }) as MessageEvent));
  return merge(messages, pings).pipe(takeUntil(source.pipe(ignoreElements(), endWith(true))));
}
