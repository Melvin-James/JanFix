import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";

export const isRequestCanceled = (error: unknown): boolean => {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  const name = (error as { name?: unknown }).name;
  return name === "CanceledError" || name === "AbortError";
};

export interface UseDeferredFetchOptions<T> {
  /** Starts fetching only once true (typically wired to intersection visibility). */
  enabled: boolean;
  /** Async loader receiving an AbortSignal for cancellation on unmount or refetch. */
  fetcher: (signal: AbortSignal) => Promise<T>;
  /** Initial placeholder value before the first successful fetch completes. */
  initialData: T;
  /** External refresh counter; increments trigger refetches only after enabled is true. */
  refreshTrigger?: number;
  /** User-facing fallback message shown if the request fails. */
  errorMessage?: string;
  /** Optional callback invoked after a non-aborted request resolves. */
  onSuccess?: (data: T) => void;
}

export interface UseDeferredFetchResult<T> {
  data: T;
  setData: Dispatch<SetStateAction<T>>;
  loading: boolean;
  error: string;
  retry: () => void;
}

/**
 * Manages deferred data loading with AbortController cleanup, stale-response protection,
 * refreshTrigger deferral until first activation, and explicit retry support.
 */
export function useDeferredFetch<T>({
  enabled,
  fetcher,
  initialData,
  refreshTrigger = 0,
  errorMessage = "Failed to load data.",
  onSuccess,
}: UseDeferredFetchOptions<T>): UseDeferredFetchResult<T> {
  const [data, setData] = useState<T>(() => initialData);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>("");
  const [retryToken, setRetryToken] = useState<number>(0);

  const fetcherRef = useRef(fetcher);
  const onSuccessRef = useRef(onSuccess);
  const requestSeqRef = useRef<number>(0);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    fetcherRef.current = fetcher;
    onSuccessRef.current = onSuccess;
  });

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const controller = new AbortController();
    const seq = ++requestSeqRef.current;

    setLoading(true);
    setError("");

    fetcherRef
      .current(controller.signal)
      .then((result) => {
        if (
          !isMountedRef.current ||
          controller.signal.aborted ||
          requestSeqRef.current !== seq
        ) {
          return;
        }
        setData(result);
        setLoading(false);
        onSuccessRef.current?.(result);
      })
      .catch((err: unknown) => {
        if (
          !isMountedRef.current ||
          controller.signal.aborted ||
          requestSeqRef.current !== seq ||
          isRequestCanceled(err)
        ) {
          return;
        }
        console.error(errorMessage, err);
        setError(errorMessage);
        setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [enabled, refreshTrigger, retryToken, errorMessage]);

  const retry = useCallback(() => {
    if (!enabled) {
      return;
    }
    setRetryToken((prev) => prev + 1);
  }, [enabled]);

  return { data, setData, loading, error, retry };
}
