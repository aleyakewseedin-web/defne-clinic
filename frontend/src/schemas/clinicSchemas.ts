import { z } from "zod";

/**
 * Chapter 4 Strand 2: Forms + Zod runtime validation.
 * Every form validates via safeParse() before hitting the backend API,
 * returning clear per-field errors displayed inline next to each input.
 */

export const LoginFormSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Please enter your email address.")
    .email("Please enter a valid email address."),
  password: z.string().min(1, "Please enter your password."),
});

export const SlotSearchFormSchema = z.object({
  serviceId: z.coerce
    .number({ invalid_type_error: "Please select a clinic service." })
    .int()
    .positive("Please select a clinic service."),
  visitDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Please choose a valid date (YYYY-MM-DD)."),
  staffId: z
    .string()
    .optional()
    .transform((val) => (val && val.trim() !== "" ? Number(val) : undefined)),
  bufferMinutes: z.coerce
    .number()
    .int()
    .min(0, "Break buffer cannot be negative.")
    .max(60, "Break buffer cannot exceed 60 minutes."),
});

export const BookingSubmitSchema = z.object({
  customerId: z.coerce.number().int().positive("Please select a patient."),
  staffId: z.coerce.number().int().positive("Please select a healthcare professional."),
  serviceId: z.coerce.number().int().positive("Please select a clinic service."),
  startTime: z.string().min(1, "Please select an available time slot."),
});

export const WalkInRegisterSchema = z.object({
  patientName: z
    .string()
    .trim()
    .min(2, "Visitor name must be at least 2 characters.")
    .max(150, "Visitor name cannot exceed 150 characters."),
  staffId: z
    .string()
    .optional()
    .transform((val) => (val && val.trim() !== "" ? Number(val) : undefined)),
});

export const ServiceCreateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Service name must be at least 2 characters.")
    .max(150, "Service name cannot exceed 150 characters."),
  durationMinutes: z.coerce
    .number({ invalid_type_error: "Duration must be a number in minutes." })
    .int("Duration must be a whole number of minutes.")
    .min(5, "Minimum service duration is 5 minutes.")
    .max(480, "Maximum service duration is 480 minutes."),
});

export const ProfileUpdateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(150, "Full name cannot exceed 150 characters."),
  phone: z
    .string()
    .trim()
    .max(50, "Phone number cannot exceed 50 characters.")
    .optional()
    .or(z.literal("")),
  email: z.string().trim().email("Please enter a valid email address."),
  // NFR-10 guard: warn if logistical notes exceed 500 chars
  notes: z
    .string()
    .trim()
    .max(500, "Logistical notes cannot exceed 500 characters.")
    .optional()
    .or(z.literal("")),
});

export const RescheduleBookingSchema = z.object({
  newStartTime: z
    .string()
    .min(1, "Please select a new date and time.")
    .refine((val) => !Number.isNaN(Date.parse(val)), "Please enter a valid date and time."),
});

export const LeaveBlockCreateSchema = z
  .object({
    visitDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Please choose a valid date (YYYY-MM-DD)."),
    startTime: z
      .string()
      .regex(/^\d{2}:\d{2}$/, "Please enter a valid start time (HH:MM)."),
    endTime: z
      .string()
      .regex(/^\d{2}:\d{2}$/, "Please enter a valid end time (HH:MM)."),
    reason: z
      .string()
      .trim()
      .max(255, "Reason cannot exceed 255 characters.")
      .optional()
      .or(z.literal("")),
  })
  .refine((data) => data.startTime < data.endTime, {
    message: "Leave end time must be after start time.",
    path: ["endTime"],
  });

export const OtherServiceSchema = z.object({
  text: z
    .string()
    .trim()
    .min(2, "Please type at least 2 characters.")
    .max(100, "The service name cannot exceed 100 characters."),
});

export const AccountCreateSchema = z.object({
  role: z.enum(["Customer", "Staff"]),
  name: z.string().trim().min(2, "Full name must be at least 2 characters.").max(150, "Full name cannot exceed 150 characters."),
  email: z.string().trim().email("Please enter a valid email address."),
  password: z.string().min(6, "The password must be at least 6 characters.").max(100, "The password is too long."),
  phone: z.string().trim().max(50, "Phone number cannot exceed 50 characters.").optional().or(z.literal("")),
  displayName: z.string().trim().max(150, "The display name cannot exceed 150 characters.").optional().or(z.literal("")),
});

export const AccountEditSchema = z.object({
  name: z.string().trim().min(2, "Full name must be at least 2 characters.").max(150, "Full name cannot exceed 150 characters."),
  email: z.string().trim().email("Please enter a valid email address."),
  phone: z.string().trim().max(50, "Phone number cannot exceed 50 characters.").optional().or(z.literal("")),
  displayName: z.string().trim().max(150, "The display name cannot exceed 150 characters.").optional().or(z.literal("")),
  // Leave empty to keep the current password
  password: z.string().max(100, "The password is too long.").optional().or(z.literal(""))
    .refine((v) => !v || v.length >= 6, "The password must be at least 6 characters."),
});
