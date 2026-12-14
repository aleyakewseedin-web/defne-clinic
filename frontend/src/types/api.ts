export type Role = "Customer" | "Staff" | "Administrator";
export type BookingStatus = "Confirmed" | "Cancelled" | "Completed" | "NoShow";
export type QueueStatus = "Waiting" | "InService" | "Done" | "Left";

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
  phone?: string | null;
  notes?: string | null;
  display_name?: string | null;
  created_at: string;
}

/** What any signed-in user may see about a staff member: no contact details. */
export interface StaffPublic {
  id: number;
  display_name: string;
  service_ids: number[];
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: User;
}

export interface StaffSummary {
  id: number;
  name: string;
  display_name?: string | null;
}

export interface Service {
  id: number;
  name: string;
  duration_minutes: number;
  active: boolean;
  staff_members: StaffSummary[];
}

export interface OpeningHours {
  id: number;
  weekday: number;
  open_time: string;
  close_time: string;
  is_day_closed: boolean;
}

export interface LeaveBlock {
  id: number;
  staff_id: number;
  start_time: string;
  end_time: string;
  reason?: string | null;
}

export interface Slot {
  start_time: string;
  end_time: string;
  duration_minutes: number;
  staff_id: number;
  staff_name: string;
  service_id: number;
  service_name: string;
  formatted_time: string;
}

export interface Booking {
  id: number;
  customer_id: number;
  customer_name?: string | null;
  staff_id: number;
  staff_name?: string | null;
  service_id: number;
  service_name?: string | null;
  service_duration_minutes?: number | null;
  start_time: string;
  end_time: string;
  status: BookingStatus;
  created_at: string;
  completed_at?: string | null;
  cancelled_at?: string | null;
  cancelled_by?: number | null;
  is_back_to_back: boolean;
  doctor_break_needed: boolean;
  doctor_break_notice?: string | null;
  estimated_start_time?: string | null;
  reminder_message?: string | null;
}

export interface BookingCompleteResult {
  booking_id: number;
  status: BookingStatus;
  completed_at: string;
  actual_duration_minutes?: number | null;
  next_booking_id?: number | null;
  next_patient_notified: boolean;
  break_notice?: string | null;
}

export interface QueueEntry {
  id: number;
  day: string;
  queue_number: number;
  status: QueueStatus;
  patient_name: string;
  customer_id?: number | null;
  staff_id?: number | null;
  staff_name?: string | null;
  registered_at: string;
  in_service_at?: string | null;
  completed_at?: string | null;
}

export interface StaffDayView {
  staff_id: number;
  staff_name: string;
  visit_date: string;
  is_clinic_closed: boolean;
  clinic_open?: string | null;
  clinic_close?: string | null;
  staff_works_today: boolean;
  staff_start?: string | null;
  staff_end?: string | null;
  leave_blocks: { id: number; start_time: string; end_time: string; reason?: string | null }[];
  bookings: {
    booking_id: number;
    customer_id: number;
    customer_name: string;
    customer_phone?: string | null;
    customer_notes?: string | null;
    service_id: number;
    service_name: string;
    duration_minutes: number;
    start_time: string;
    end_time: string;
    status: BookingStatus;
    completed_at?: string | null;
    is_back_to_back: boolean;
    doctor_break_notice?: string | null;
  }[];
  walk_in_queue: {
    id: number;
    queue_number: number;
    patient_name: string;
    status: QueueStatus;
    registered_at: string;
    in_service_at?: string | null;
    completed_at?: string | null;
  }[];
  floor_suggestion?: string | null;
}

export interface BookingReport {
  start_date?: string | null;
  end_date?: string | null;
  total_bookings: number;
  confirmed: number;
  completed: number;
  cancelled: number;
  no_show: number;
  walk_ins_total: number;
  walk_ins_waiting: number;
  walk_ins_in_service: number;
  walk_ins_done: number;
  walk_ins_left: number;
  by_service: {
    service_id: number;
    service_name: string;
    total_bookings: number;
    completed: number;
    confirmed: number;
    cancelled: number;
    no_show: number;
  }[];
}
