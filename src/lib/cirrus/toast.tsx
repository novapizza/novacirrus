import { toast as show } from "@/lib/nova/toast";

/* NovaCirrus's toast calls, on Nova's one-at-a-time toast (lib/nova/toast.ts,
   components/nova/Toast.tsx). Text follows Nova › Words › Toast text: the
   outcome in the past tense, no closing period; failures start "Couldn't"
   with the raw reason on the second line. */
export const toast = {
  success: (message: string) => show(message, { kind: "success" }),
  /** `reason`: an AppError, Error or string; it goes on the second line. */
  error: (message: string, reason?: unknown) => show(message, { kind: "error", detail: reason }),
  warning: (message: string, reason?: unknown) => show(message, { kind: "warning", detail: reason }),
  info: (message: string) => show(message, { kind: "info" }),
};
