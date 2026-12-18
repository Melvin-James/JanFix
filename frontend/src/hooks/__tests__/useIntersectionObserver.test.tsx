import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { useIntersectionObserver } from "../useIntersectionObserver";

interface MockObserverRecord {
  callback: IntersectionObserverCallback;
  options?: IntersectionObserverInit;
  targets: Set<Element>;
  observe: ReturnType<typeof vi.fn<(el: Element) => void>>;
  unobserve: ReturnType<typeof vi.fn<(el: Element) => void>>;
  disconnect: ReturnType<typeof vi.fn<() => void>>;
}

function createIntersectionObserverMock() {
  const records: MockObserverRecord[] = [];

  class MockIntersectionObserver implements IntersectionObserver {
    readonly root: Element | Document | null = null;
    readonly rootMargin: string;
    readonly scrollMargin: string = "0px";
    readonly thresholds: ReadonlyArray<number>;
    private record: MockObserverRecord;

    constructor(
      callback: IntersectionObserverCallback,
      options?: IntersectionObserverInit
    ) {
      this.rootMargin = options?.rootMargin ?? "0px";
      const t = options?.threshold ?? 0;
      this.thresholds = Array.isArray(t) ? t : [t];

      const targets = new Set<Element>();
      const record: MockObserverRecord = {
        callback,
        options,
        targets,
        observe: vi.fn<(el: Element) => void>((el: Element) => {
          targets.add(el);
        }),
        unobserve: vi.fn<(el: Element) => void>((el: Element) => {
          targets.delete(el);
        }),
        disconnect: vi.fn<() => void>(() => {
          targets.clear();
        }),
      };
      this.record = record;
      records.push(record);
    }

    observe(target: Element): void {
      this.record.observe(target);
    }

    unobserve(target: Element): void {
      this.record.unobserve(target);
    }

    disconnect(): void {
      this.record.disconnect();
    }

    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }
  }

  return {
    MockIntersectionObserver,
    records,
    trigger: (target: Element, isIntersecting: boolean) => {
      act(() => {
        for (const rec of records) {
          if (!rec.targets.has(target)) continue;
          const entry = {
            target,
            isIntersecting,
            intersectionRatio: isIntersecting ? 1 : 0,
            boundingClientRect: target.getBoundingClientRect(),
            intersectionRect: target.getBoundingClientRect(),
            rootBounds: null,
            time: Date.now(),
          } as IntersectionObserverEntry;
          rec.callback([entry], {} as IntersectionObserver);
        }
      });
    },
  };
}

function TestComponent(props: {
  rootMargin?: string;
  threshold?: number;
  triggerOnce?: boolean;
  enabled?: boolean;
}) {
  const { ref, isIntersecting, hasIntersected } =
    useIntersectionObserver<HTMLDivElement>(props);

  return (
    <div
      ref={ref}
      data-testid="observed"
      data-intersecting={String(isIntersecting)}
      data-has-intersected={String(hasIntersected)}
    />
  );
}

describe("useIntersectionObserver", () => {
  const originalIO = globalThis.IntersectionObserver;

  afterEach(() => {
    if (originalIO) {
      globalThis.IntersectionObserver = originalIO;
    } else {
      delete (globalThis as { IntersectionObserver?: unknown })
        .IntersectionObserver;
    }
    vi.restoreAllMocks();
  });

  it("uses default rootMargin of 250px 0px and disconnects after first intersection when triggerOnce is true", () => {
    const io = createIntersectionObserverMock();
    globalThis.IntersectionObserver =
      io.MockIntersectionObserver as unknown as typeof IntersectionObserver;

    render(<TestComponent />);
    const el = screen.getByTestId("observed");

    expect(io.records).toHaveLength(1);
    expect(io.records[0].options?.rootMargin).toBe("250px 0px");
    expect(io.records[0].options?.threshold).toBe(0);
    expect(el).toHaveAttribute("data-intersecting", "false");
    expect(el).toHaveAttribute("data-has-intersected", "false");

    io.trigger(el, true);

    expect(el).toHaveAttribute("data-intersecting", "true");
    expect(el).toHaveAttribute("data-has-intersected", "true");
    expect(io.records[0].disconnect).toHaveBeenCalled();
  });

  it("tracks exit and re-entry when triggerOnce is false", () => {
    const io = createIntersectionObserverMock();
    globalThis.IntersectionObserver =
      io.MockIntersectionObserver as unknown as typeof IntersectionObserver;

    render(<TestComponent triggerOnce={false} />);
    const el = screen.getByTestId("observed");

    io.trigger(el, true);
    expect(el).toHaveAttribute("data-intersecting", "true");
    expect(el).toHaveAttribute("data-has-intersected", "true");
    expect(io.records[0].disconnect).not.toHaveBeenCalled();

    io.trigger(el, false);
    expect(el).toHaveAttribute("data-intersecting", "false");
    expect(el).toHaveAttribute("data-has-intersected", "true");
  });

  it("cleans up observer on unmount", () => {
    const io = createIntersectionObserverMock();
    globalThis.IntersectionObserver =
      io.MockIntersectionObserver as unknown as typeof IntersectionObserver;

    const { unmount } = render(<TestComponent />);
    expect(io.records[0].disconnect).not.toHaveBeenCalled();

    unmount();
    expect(io.records[0].disconnect).toHaveBeenCalled();
  });

  it("falls back to triggering immediately when IntersectionObserver is unavailable", () => {
    delete (globalThis as { IntersectionObserver?: unknown })
      .IntersectionObserver;

    render(<TestComponent />);
    const el = screen.getByTestId("observed");

    expect(el).toHaveAttribute("data-intersecting", "true");
    expect(el).toHaveAttribute("data-has-intersected", "true");
  });

  it("waits when enabled is false and observes once enabled turns true", () => {
    const io = createIntersectionObserverMock();
    globalThis.IntersectionObserver =
      io.MockIntersectionObserver as unknown as typeof IntersectionObserver;

    const { rerender } = render(<TestComponent enabled={false} />);
    const el = screen.getByTestId("observed");

    expect(io.records).toHaveLength(0);
    expect(el).toHaveAttribute("data-has-intersected", "false");

    rerender(<TestComponent enabled={true} />);
    expect(io.records).toHaveLength(1);

    io.trigger(el, true);
    expect(el).toHaveAttribute("data-has-intersected", "true");
  });
});
