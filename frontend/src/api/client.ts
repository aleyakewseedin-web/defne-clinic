import type {
  Booking,
  BookingCompleteResult,
  BookingReport,
  LeaveBlock,
  LoginResponse,
  OpeningHours,
  QueueEntry,
  QueueStatus,
  Role,
  Service,
  Slot,
  StaffDayView,
  StaffPublic,
  User,
} from "../types/api";

const API_BASE = "/api";
const TOKEN_KEY = "defne.session.token";

let authToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

/**
 * Session token handling. The token lives in sessionStorage (cleared when the tab
 * closes, which suits shared clinic desks) and is mirrored in memory so the app still
 * works for the current page if storage is blocked.
 */
export const session = {
  restore(): string | null {
    try {
      authToken = sessionStorage.getItem(TOKEN_KEY);
    } catch {
      /* storage unavailable: keep whatever is in memory */
    }
    return authToken;
  },
  set(token: string) {
    authToken = token;
    try {
      sessionStorage.setItem(TOKEN_KEY, token);
    } catch {
      /* ignore */
    }
  },
  clear() {
    authToken = null;
    try {
      sessionStorage.removeItem(TOKEN_KEY);
    } catch {
      /* ignore */
    }
  },
  /** Called whenever the server says the session is no longer valid (HTTP 401). */
  onUnauthorized(handler: (() => void) | null) {
    unauthorizedHandler = handler;
  },
};

interface RequestOptions extends Omit<RequestInit, "headers"> {
  /** Login and silent session restore: a 401 is an expected answer, not an expiry. */
  expect401?: boolean;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { expect401, ...init } = options;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const response = await fetch(`${API_BASE}${path}`, { ...init, headers });

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    try {
      const body = await response.json();
      if (typeof body?.detail === "string") {
        message = body.detail;
      } else if (Array.isArray(body?.detail) && typeof body.detail[0]?.msg === "string") {
        message = body.detail[0].msg;
      }
    } catch {
      // Fallback to default message when response body is non-JSON
    }
    if (response.status === 401 && !expect401) {
      session.clear();
      unauthorizedHandler?.();
    }
    throw new Error(message);
  }

  // A successful DELETE answers 204 with no body
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export const clinicApi = {
  // Authentication
  login: async (email: string, password: string): Promise<User> => {
    const res = await request<LoginResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
      expect401: true,
    });
    session.set(res.access_token);
    return res.user;
  },

  /** Restore a session from the stored token; resolves null when there is none or it is stale. */
  restoreSession: async (): Promise<User | null> => {
    if (!session.restore()) return null;
    try {
      return await request<User>("/auth/me", { expect401: true });
    } catch {
      session.clear();
      return null;
    }
  },

  logout: () => session.clear(),

  // Users
  listStaff: () => request<StaffPublic[]>("/users/staff"),

  updateProfile: (
    userId: number,
    payload: { name?: string; phone?: string; email?: string; notes?: string }
  ) =>
    request<User>(`/users/${userId}/profile`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  // Account management (administrator only)
  listUsers: (role?: Role) => request<User[]>(role ? `/users?role=${role}` : "/users"),

  createAccount: (payload: {
    name: string;
    email: string;
    password: string;
    role: "Customer" | "Staff";
    phone?: string;
    display_name?: string;
  }) => request<User>("/users", { method: "POST", body: JSON.stringify(payload) }),

  updateAccount: (
    userId: number,
    payload: { name?: string; email?: string; phone?: string; display_name?: string; password?: string }
  ) => request<User>(`/users/${userId}/account`, { method: "PATCH", body: JSON.stringify(payload) }),

  deleteAccount: (userId: number) => request<void>(`/users/${userId}`, { method: "DELETE" }),

  // Services
  listServices: (activeOnly = true) =>
    request<Service[]>(`/services?active_only=${activeOnly}`),

  createService: (payload: { name: string; duration_minutes: number; active: boolean; staff_ids?: number[] }) =>
    request<Service>("/services", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  toggleServiceActive: (serviceId: number, active: boolean) =>
    request<Service>(`/services/${serviceId}`, {
      method: "PATCH",
      body: JSON.stringify({ active }),
    }),

  /** Replace the list of staff members who deliver a service (administrator only). */
  setServiceStaff: (serviceId: number, staffIds: number[]) =>
    request<Service>(`/services/${serviceId}`, {
      method: "PATCH",
      body: JSON.stringify({ staff_ids: staffIds }),
    }),

  // Schedule (Opening Hours & Leave Blocks)
  listOpeningHours: () => request<OpeningHours[]>("/schedule/opening-hours"),

  updateOpeningHours: (
    weekday: number,
    payload: { open_time?: string; close_time?: string; is_day_closed?: boolean }
  ) =>
    request<OpeningHours>(`/schedule/opening-hours/${weekday}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  createLeaveBlock: (payload: {
    staff_id: number;
    start_time: string;
    end_time: string;
    reason?: string;
  }) =>
    request<LeaveBlock>("/schedule/leave-blocks", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Slots
  searchSlots: (params: {
    serviceId: number;
    date: string;
    /** Last day of a range (inclusive). Leave out to search a single day. */
    endDate?: string;
    staffId?: number;
    bufferMinutes: number;
  }) => {
    const qs = new URLSearchParams({
      service_id: String(params.serviceId),
      date: params.date,
      buffer_minutes: String(params.bufferMinutes),
    });
    if (params.endDate) {
      qs.set("end_date", params.endDate);
    }
    if (params.staffId) {
      qs.set("staff_id", String(params.staffId));
    }
    return request<Slot[]>(`/slots/search?${qs.toString()}`);
  },

  // Bookings
  listBookings: (customerId?: number) =>
    request<Booking[]>(customerId ? `/bookings?customer_id=${customerId}` : "/bookings"),

  createBooking: (payload: {
    customer_id: number;
    staff_id: number;
    service_id: number;
    start_time: string;
  }) =>
    request<Booking>("/bookings", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  cancelBooking: (bookingId: number) =>
    request<Booking>(`/bookings/${bookingId}/cancel`, {
      method: "POST",
    }),

  rescheduleBooking: (bookingId: number, newStartTime: string) =>
    request<Booking>(`/bookings/${bookingId}/reschedule`, {
      method: "POST",
      body: JSON.stringify({ new_start_time: newStartTime }),
    }),

  completeBooking: (bookingId: number) =>
    request<BookingCompleteResult>(`/bookings/${bookingId}/complete`, {
      method: "PATCH",
    }),

  markNoShow: (bookingId: number) =>
    request<Booking>(`/bookings/${bookingId}/no-show`, {
      method: "PATCH",
    }),

  // Walk-In Queue
  listQueue: (visitDate: string) =>
    request<QueueEntry[]>(`/queue?date=${encodeURIComponent(visitDate)}`),

  registerWalkIn: (payload: {
    patient_name: string;
    day: string;
    staff_id?: number;
  }) =>
    request<QueueEntry>("/queue", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  transitionQueue: (
    entryId: number,
    payload: { next_status: QueueStatus; staff_id?: number }
  ) =>
    request<QueueEntry>(`/queue/${entryId}/transition`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  // Staff Day View & Reports
  getStaffDayView: (staffId: number, visitDate: string) =>
    request<StaffDayView>(`/staff/day-view?staff_id=${staffId}&date=${encodeURIComponent(visitDate)}`),

  getBookingReport: () => request<BookingReport>("/reports/bookings"),
};
