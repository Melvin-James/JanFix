import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { useCountdown } from "../useCountdown";
import { useDeferredFetch } from "../useDeferredFetch";

describe("useCountdown", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("counts down every second, stops at zero, and supports start/reset", () => {
    const { result } = renderHook(() => useCountdown(3));
    expect(result.current.secondsLeft).toBe(3);
    expect(result.current.isRunning).toBe(true);

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.secondsLeft).toBe(2);

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current.secondsLeft).toBe(0);
    expect(result.current.isRunning).toBe(false);

    act(() => {
      result.current.start(5);
    });
    expect(result.current.secondsLeft).toBe(5);
    expect(result.current.isRunning).toBe(true);

    act(() => {
      result.current.reset();
    });
    expect(result.current.secondsLeft).toBe(0);
    expect(result.current.isRunning).toBe(false);
  });
});

describe("useDeferredFetch", () => {
  it("defers fetching until enabled, handles error + retry, and aborts on unmount", async () => {
    let abortSignalCaptured: AbortSignal | undefined;
    let callCount = 0;

    const fetcher = vi.fn(async (signal: AbortSignal) => {
      abortSignalCaptured = signal;
      callCount += 1;
      if (callCount === 1) {
        throw new Error("Transient failure");
      }
      return ["item-1", "item-2"];
    });

    const onSuccess = vi.fn();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { result, rerender, unmount } = renderHook(
      ({ enabled }: { enabled: boolean }) =>
        useDeferredFetch<string[]>({
          enabled,
          fetcher,
          initialData: [],
          errorMessage: "Custom load error",
          onSuccess,
        }),
      { initialProps: { enabled: false } }
    );

    expect(fetcher).not.toHaveBeenCalled();
    expect(result.current.data).toEqual([]);

    rerender({ enabled: true });

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.error).toBe("Custom load error");
    });

    act(() => {
      result.current.retry();
    });

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.error).toBe("");
      expect(result.current.data).toEqual(["item-1", "item-2"]);
    });
    expect(onSuccess).toHaveBeenCalledWith(["item-1", "item-2"]);

    unmount();
    expect(abortSignalCaptured?.aborted).toBe(true);
    errorSpy.mockRestore();
  });
});
