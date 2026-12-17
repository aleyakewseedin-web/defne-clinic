import { useCallback, useEffect, useState } from "react";

/**
 * Keeps the current page in the address bar (#/schedule) so the browser's Back
 * button and a refresh both work. `ids` must be a constant list that lives outside
 * the component. A hash that is not one of the ids falls back to `fallback`.
 */
export function useHashPage<T extends string>(ids: readonly T[], fallback: T) {
  const read = useCallback((): T | null => {
    const name = window.location.hash.replace(/^#\/?/, "");
    return (ids as readonly string[]).includes(name) ? (name as T) : null;
  }, [ids]);

  const [page, setPage] = useState<T>(() => read() ?? fallback);

  useEffect(() => {
    const onHashChange = () => {
      const next = read();
      if (next) setPage(next);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [read]);

  const navigate = useCallback(
    (next: T) => {
      if (read() === next) setPage(next);
      else window.location.hash = `#/${next}`;
    },
    [read]
  );

  return [page, navigate] as const;
}
