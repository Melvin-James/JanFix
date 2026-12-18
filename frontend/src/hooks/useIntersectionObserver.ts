import { useCallback, useEffect, useState } from "react";

export interface UseIntersectionObserverOptions {
  /** Margin around the root bounding box (defaults to preloading 250px before entering the viewport). */
  rootMargin?: string;
  /** Visibility threshold(s) at which the observer triggers. */
  threshold?: number | number[];
  /** Optional scroll container element; defaults to the browser viewport. */
  root?: Element | Document | null;
  /** Disconnect after the first intersection so deferred work triggers once. */
  triggerOnce?: boolean;
  /** Disable observation temporarily without unmounting the hook consumer. */
  enabled?: boolean;
}

export interface UseIntersectionObserverResult<T extends Element = HTMLElement> {
  /** Callback ref to attach to the observed section element. */
  ref: (node: T | null) => void;
  /** Current intersection state (stays true after first hit when triggerOnce is enabled). */
  isIntersecting: boolean;
  /** Becomes true once the target intersects (or immediately if IntersectionObserver is unsupported). */
  hasIntersected: boolean;
}

/**
 * Observes when an element approaches or enters the viewport using IntersectionObserver.
 * Falls back to triggering immediately when IntersectionObserver is unavailable.
 */
export function useIntersectionObserver<T extends Element = HTMLElement>(
  options: UseIntersectionObserverOptions = {}
): UseIntersectionObserverResult<T> {
  const {
    root = null,
    rootMargin = "250px 0px",
    threshold = 0,
    triggerOnce = true,
    enabled = true,
  } = options;

  const [element, setElement] = useState<T | null>(null);
  const [isIntersecting, setIsIntersecting] = useState<boolean>(
    () => enabled && typeof IntersectionObserver === "undefined"
  );
  const [hasIntersected, setHasIntersected] = useState<boolean>(
    () => enabled && typeof IntersectionObserver === "undefined"
  );

  const ref = useCallback((node: T | null) => {
    setElement(node);
  }, []);

  const shouldObserve = enabled && !(triggerOnce && hasIntersected);

  useEffect(() => {
    if (!enabled && !triggerOnce) {
      setIsIntersecting(false);
    }

    if (!shouldObserve) {
      return;
    }

    if (typeof IntersectionObserver === "undefined") {
      setIsIntersecting(true);
      setHasIntersected(true);
      return;
    }

    if (!element) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) {
          return;
        }

        const intersecting = entry.isIntersecting;
        setIsIntersecting(intersecting);

        if (intersecting) {
          setHasIntersected(true);
          if (triggerOnce) {
            observer.disconnect();
          }
        }
      },
      { root, rootMargin, threshold }
    );

    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [element, enabled, root, rootMargin, shouldObserve, threshold, triggerOnce]);

  return { ref, isIntersecting, hasIntersected };
}
