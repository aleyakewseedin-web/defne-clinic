import { useCallback, useEffect, useState } from "react";
import { clinicApi } from "../../api/client";
import type { StaffDayView } from "../../types/api";

export interface DayViewState {
  view: StaffDayView | null;
  status: "loading" | "success" | "error";
  error: string | null;
  reload: () => Promise<void>;
}

/** Loads one staff member's day (appointments, breaks, walk-in queue) and lets pages reload it. */
export function useDayView(staffId: number, date: string, fallbackError: string): DayViewState {
  const [view, setView] = useState<StaffDayView | null>(null);
  const [status, setStatus] = useState<DayViewState["status"]>("loading");
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setView(await clinicApi.getStaffDayView(staffId, date));
      setError(null);
      setStatus("success");
    } catch (err) {
      setError(err instanceof Error ? err.message : fallbackError);
      setStatus("error");
    }
  }, [staffId, date, fallbackError]);

  useEffect(() => {
    setStatus("loading");
    void reload();
  }, [reload]);

  return { view, status, error, reload };
}
