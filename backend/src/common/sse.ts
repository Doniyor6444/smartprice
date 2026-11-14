import type { FastifyReply, FastifyRequest } from 'fastify';

export interface SseStream {
  send(event: string, data: unknown): void;
  end(): void;
  readonly closed: boolean;
}

/**
 * Takes over the response as a server-sent-event stream. Headers already set on the reply
 * (CORS in particular) are carried over, since a hijacked reply no longer sends them itself.
 */
export function openSse(request: FastifyRequest, reply: FastifyReply): SseStream {
  let closed = false;
  reply.hijack();
  const raw = reply.raw;
  const carried = Object.fromEntries(Object.entries(reply.getHeaders()).filter(([, value]) => value !== undefined)) as Record<string, string | string[] | number>;
  raw.writeHead(200, {
    ...carried,
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });
  request.raw.on('close', () => {
    closed = true;
  });

  return {
    send(event, data) {
      if (!closed && !raw.writableEnded) raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    },
    end() {
      closed = true;
      if (!raw.writableEnded) raw.end();
    },
    get closed() {
      return closed;
    },
  };
}
