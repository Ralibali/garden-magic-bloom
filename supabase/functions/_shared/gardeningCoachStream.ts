import type { GardenForecast } from "./gardenForecast.ts";

/** One deadline covers both the gateway request and consumption of its response body. */
export function coachRequestDeadline(requestSignal: AbortSignal, timeoutMs = 60_000) {
  const controller = new AbortController();
  const abort = () => controller.abort(requestSignal.reason);
  if (requestSignal.aborted) abort();
  else requestSignal.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(() => controller.abort(new DOMException("Gro timed out", "TimeoutError")), timeoutMs);
  return {
    controller,
    dispose() { clearTimeout(timer); requestSignal.removeEventListener("abort", abort); },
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
        else controller.enqueue(value);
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
