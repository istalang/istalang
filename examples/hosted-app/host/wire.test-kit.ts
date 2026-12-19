/**
 * The traffic between a server and its browsers, as the tests watch it to know when nothing is on
 * its way from one side to the other: a request is in flight until it is answered, and each byte of
 * an answer's body from when the server's side gives it until the browser's side reads it.
 *
 * Both ends of a request are wrapped: `fetching` tags it and counts what the browser reads,
 * `serving` counts what the server gives under that tag. The server's body is read as soon as it is
 * written, so a byte the server wrote is counted before it crosses, whether in process or over HTTP.
 * A body the browser cancels is let go of.
 */

type Handler = (input: string | Request, init?: RequestInit) => Response | Promise<Response>;

const TAG = 'x-test-wire';

export type Wire = ReturnType<typeof wireOf>;

export function wireOf() {
  let requests = 0;
  const unread = new Map<string, number>();
  const cancelled = new Set<string>();
  const add = (tag: string, bytes: number) => {
    if (!cancelled.has(tag)) {
      unread.set(tag, (unread.get(tag) ?? 0) + bytes);
    }
  };
  return {
    /** `fetched`, its requests tagged, and what is read of each answer counted. */
    fetching:
      (fetched: Handler): typeof fetch =>
      async (input, init) => {
        const tag = crypto.randomUUID();
        const headers = new Headers(init?.headers);
        headers.set(TAG, tag);
        requests += 1;
        try {
          const response = await fetched(input as string, { ...init, headers });
          return withBody(response, (body) =>
            counted(
              body,
              (bytes) => add(tag, -bytes),
              () => cancelled.add(tag) && unread.delete(tag),
            ),
          );
        } finally {
          requests -= 1;
        }
      },
    /** `handled`, what it answers a tagged request counted as soon as it is written. */
    serving:
      (handled: Handler): Handler =>
      async (input, init) => {
        const tag = new Headers(input instanceof Request ? input.headers : init?.headers).get(TAG);
        const response = await handled(input, init);
        return tag === null
          ? response
          : withBody(response, (body) => drained(body, (bytes) => add(tag, bytes)));
      },
    /** Whether a request waits for its answer, or a byte written waits to be read. */
    busy: () => requests > 0 || [...unread.values()].some((bytes) => bytes !== 0),
  };
}

/** `response` with its body replaced by `wrapped` of it. */
function withBody(
  response: Response,
  wrapped: (body: ReadableStream<Uint8Array>) => ReadableStream,
) {
  return response.body === null ? response : new Response(wrapped(response.body), response);
}

/** `body` as it is read, each chunk's bytes told to `read`; `cancelled` heard if the reader cancels. */
function counted(
  body: ReadableStream<Uint8Array>,
  read: (bytes: number) => void,
  cancelled: () => void,
) {
  const reader = body.getReader();
  return new ReadableStream<Uint8Array>({
    pull: async (controller) => {
      const { done, value } = await reader.read();
      if (done) {
        controller.close();
        return;
      }
      read(value.byteLength);
      controller.enqueue(value);
    },
    cancel: (reason) => {
      cancelled();
      return reader.cancel(reason);
    },
  });
}

/** `body` read as soon as it is written, each chunk's bytes told to `written`. */
function drained(body: ReadableStream<Uint8Array>, written: (bytes: number) => void) {
  const reader = body.getReader();
  return new ReadableStream<Uint8Array>(
    {
      start: (controller) => {
        (async () => {
          // biome-ignore lint/performance/noAwaitInLoops: chunks are read in order, each as it comes.
          for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
            written(chunk.value.byteLength);
            controller.enqueue(chunk.value);
          }
          controller.close();
        })().catch((error: unknown) => controller.error(error));
      },
      cancel: (reason) => reader.cancel(reason),
    },
    { highWaterMark: Number.POSITIVE_INFINITY },
  );
}
