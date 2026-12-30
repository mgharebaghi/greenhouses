"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { TableQuery } from "@/shared/table/data";

export const initialQuery: TableQuery = {
  page: 1,
  pageSize: 20,
  search: "",
  sortField: null,
  sortOrder: null,
};
type Page<T> = {
  rows: T[];
  total: number;
  selectableTotal?: number;
  bounds?: { from: number; to: number } | null;
};
type Listing<T> =
  ({ status: "ok" } & Page<T>) | { status: "error"; message: string };

export function useTrayPhasePage<T>(
  load: () => Promise<Listing<T>>,
  search: string,
  initial?: Listing<T>,
) {
  const [page, setPage] = useState<Page<T>>(
    initial?.status === "ok" ? initial : { rows: [], total: 0 },
  );
  const [loading, setLoading] = useState(!initial);
  const [error, setError] = useState<string | null>(
    initial?.status === "error" ? initial.message : null,
  );
  const firstLoad = useRef(initial ? load : null);
  const previousSearch = useRef(search);
  const latest = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++latest.current;
    setLoading(true);
    try {
      const result = await load();
      if (request !== latest.current) return false;
      if (result.status === "error") {
        setError(result.message);
        return false;
      }
      setPage(result);
      setError(null);
      return true;
    } catch {
      if (request === latest.current)
        setError("دریافت اطلاعات انجام نشد. دوباره تلاش کنید.");
      return false;
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [load]);
  useEffect(() => {
    if (firstLoad.current === load) return;
    firstLoad.current = null;
    const delay = previousSearch.current !== search && search ? 220 : 0;
    previousSearch.current = search;
    const requestCounter = latest;
    requestCounter.current++;
    setLoading(true);
    const timer = setTimeout(() => void refresh(), delay);
    return () => {
      clearTimeout(timer);
      requestCounter.current++;
    };
  }, [refresh, load, search]);
  return { ...page, loading, error, refresh };
}
