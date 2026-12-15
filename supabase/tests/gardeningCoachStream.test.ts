// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GardenForecast } from "../functions/_shared/gardenForecast";
import { coachRequestDeadline, withWeatherContext } from "../functions/_shared/gardeningCoachStream";

const weather: GardenForecast = {
  status: "unavailable", source: "MET Norway", locationName: "Uppsala", locationSource: "saved",
  fetchedAt: "2026-12-10T12:00:00.000Z", days: [], current: null, next24Hours: null,
};
const encode = (value: string) => new TextEncoder().encode(value);
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("Gro weather SSE forwarding", () => {
  it("prefixes provenance once, including unavailable weather, without changing gateway chunks", async () => {
    const gateway = 'data: {"choices":[{"delta":{"content":"Rädisor 🌱"}}]}\n\ndata: [DONE]\n\n';
    const bytes = encode(gateway);
    const upstream = new ReadableStream<Uint8Array>({ start(controller) {
      controller.enqueue(bytes.slice(0, 51));
      controller.enqueue(bytes.slice(51));
      controller.close();
    } });
    const deadline = coachRequestDeadline(new AbortController().signal);
    const response = new Response(withWeatherContext(upstream, weather, deadline));
    expect(await response.text()).toBe(`data: ${JSON.stringify({ type: "weather_context", weather })}\n\n${gateway}`);
    expect(deadline.controller.signal.aborted).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cancels the upstream body and its request when the client closes the reader", async () => {
    const cancel = vi.fn();
    const upstream = new ReadableStream<Uint8Array>({ cancel });
    const deadline = coachRequestDeadline(new AbortController().signal);
    const reader = withWeatherContext(upstream, weather, deadline).getReader();
    await reader.read();
    await reader.cancel("account changed");
    expect(cancel).toHaveBeenCalledWith("account changed");
    expect(deadline.controller.signal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("interrupts an outstanding upstream read when the request disconnects", async () => {
    const request = new AbortController();
    const cancel = vi.fn();
    const deadline = coachRequestDeadline(request.signal);
    const reader = withWeatherContext(new ReadableStream<Uint8Array>({ cancel }), weather, deadline).getReader();
    await reader.read();
    const reading = reader.read();
    const rejection = expect(reading).rejects.toMatchObject({ name: "AbortError" });
    request.abort();
    await rejection;
    expect(cancel).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps the upstream deadline active after headers arrive and stops a stalled body", async () => {
    const cancel = vi.fn();
    const deadline = coachRequestDeadline(new AbortController().signal);
    const reader = withWeatherContext(new ReadableStream<Uint8Array>({ cancel }), weather, deadline).getReader();
    await reader.read();
    const reading = reader.read();
    const rejection = expect(reading).rejects.toMatchObject({ name: "TimeoutError" });
    await vi.advanceTimersByTimeAsync(60_000);
    await rejection;
    expect(cancel).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("lets a long answer keep streaming while chunks arrive, but still stops at the total limit", async () => {
    let upstreamController: ReadableStreamDefaultController<Uint8Array>;
    const cancel = vi.fn();
    const upstream = new ReadableStream<Uint8Array>({ start(controller) { upstreamController = controller; }, cancel });
    const deadline = coachRequestDeadline(new AbortController().signal);
    const reader = withWeatherContext(upstream, weather, deadline).getReader();
    await reader.read();
    for (let second = 0; second < 120; second += 40) {
      await vi.advanceTimersByTimeAsync(40_000);
      const reading = reader.read();
      upstreamController!.enqueue(encode(`data: {"choices":[{"delta":{"content":"del ${second}"}}]}\n\n`));
      expect(new TextDecoder().decode((await reading).value)).toContain(`del ${second}`);
    }
    expect(deadline.controller.signal.aborted).toBe(false);
    const reading = reader.read();
    const rejection = expect(reading).rejects.toMatchObject({ name: "TimeoutError" });
    await vi.advanceTimersByTimeAsync(20_000);
    await rejection;
    expect(cancel).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not report upstream failure as successful end of stream", async () => {
    let upstreamController: ReadableStreamDefaultController<Uint8Array>;
    const upstream = new ReadableStream<Uint8Array>({ start(controller) { upstreamController = controller; } });
    const deadline = coachRequestDeadline(new AbortController().signal);
    const reader = withWeatherContext(upstream, weather, deadline).getReader();
    await reader.read();
    const reading = reader.read();
    const rejection = expect(reading).rejects.toThrow("upstream failed");
    upstreamController!.error(new Error("upstream failed"));
    await rejection;
    expect(deadline.controller.signal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
