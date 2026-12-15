import type { GardenForecast } from "./gardenForecast.ts";

/**
 * Stops the gateway request if it goes quiet for `idleMs`, or runs past `totalMs`.
 * Each chunk from the gateway resets the quiet timer, so a long answer that keeps
 * arriving is not cut off. The total stays below the 150 s edge-function limit.
 */
export function coachRequestDeadline(requestSignal: AbortSignal, idleMs = 60_000, totalMs = 140_000) {
  const controller = new AbortController();
  const abort = () => controller.abort(requestSignal.reason);
  if (requestSignal.aborted) abort();
  else requestSignal.addEventListener("abort", abort, { once: true });
  const timeout = () => controller.abort(new DOMException("Gro timed out", "TimeoutError"));
  let idle = setTimeout(timeout, idleMs);
  const total = setTimeout(timeout, totalMs);
  return {
    controller,
    touch() {
      if (controller.signal.aborted) return;
      clearTimeout(idle);
      idle = setTimeout(timeout, idleMs);
    },
    dispose() { clearTimeout(idle); clearTimeout(total); requestSignal.removeEventListener("abort", abort); },
  };
}

/** Legacy clients ignore this additional data event; gateway bytes remain unchanged. */
export function withWeatherContext(
  upstream: ReadableStream<Uint8Array>,
  weather: GardenForecast,
  deadline: ReturnType<typeof coachRequestDeadline>,
): ReadableStream<Uint8Array> {
  const reader = upstream.getReader();
  const signal = deadline.controller.signal;
  let closed = false;
  let onAbort: () => void;
  const finish = () => {
    closed = true;
    signal.removeEventListener("abort", onAbort);
    deadline.dispose();
  };
  return new ReadableStream<Uint8Array>({
    start(controller) {
      onAbort = () => {
        if (closed) return;
        finish();
        controller.error(signal.reason ?? new DOMException("Aborted", "AbortError"));
        void reader.cancel(signal.reason).catch(() => {});
      };
      if (signal.aborted) { onAbort(); return; }
      signal.addEventListener("abort", onAbort, { once: true });
      controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ type: "weather_context", weather })}\n\n`));
    },
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (closed) return;
        if (done) { finish(); controller.close(); }
        else { deadline.touch(); controller.enqueue(value); }
      } catch (error) {
        if (closed) return;
        finish();
        deadline.controller.abort(error);
        controller.error(error);
      }
    },
    async cancel(reason) {
      if (closed) return;
      finish();
      deadline.controller.abort(reason);
      await reader.cancel(reason);
    },
  });
}
