import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { X, User, Phone, ShieldCheck, Loader2, HeartHandshake, AlertCircle } from "lucide-react";
import toast from "react-hot-toast";
import { useAuthStore } from "../../../../store/authStore";
import { registerCommunityActivity } from "../../services/issueService";
import { activityRegistrationSchema } from "../../validations/activityRegistrationSchema";
import type { CommunityActivityRegistrationResult } from "../../types/issue";

export interface RegisterActivityModalProps {
  isOpen: boolean;
  onClose: () => void;
  issueId: string;
  issueTitle: string;
  onSuccess: (result: CommunityActivityRegistrationResult) => void;
  onRegistrationError?: () => void;
}

export const RegisterActivityModal: React.FC<RegisterActivityModalProps> = ({
  isOpen,
  onClose,
  issueId,
  issueTitle,
  onSuccess,
  onRegistrationError,
}) => {
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);

  const [phoneNumber, setPhoneNumber] = useState(user?.phoneNumber || "");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPhoneNumber(user?.phoneNumber || "");
      setFieldError(null);
      setSubmitError(null);
      setIsSubmitting(false);
    }
  }, [isOpen, user?.phoneNumber]);

  if (!isOpen) return null;

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setPhoneNumber(val);
    if (fieldError) {
      setFieldError(null);
    }
    if (submitError) {
      setSubmitError(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    // Validate phone number using Zod schema
    const validationResult = activityRegistrationSchema.safeParse({
      phoneNumber: phoneNumber.trim(),
    });

    if (!validationResult.success) {
      const issue = validationResult.error.issues[0];
      setFieldError(issue?.message || "Please enter a valid phone number");
      return;
    }

    try {
      setIsSubmitting(true);
      setFieldError(null);
      setSubmitError(null);

      const response = await registerCommunityActivity(issueId, {
        phoneNumber: phoneNumber.trim(),
      });

      // Update auth store with the newly persisted phone number
      if (user) {
        setUser({
          ...user,
          phoneNumber: phoneNumber.trim().replace(/[\s\-()]/g, ""),
        });
      }

      toast.success(response.message || "Registration successful!");
      onSuccess(response.registration);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ||
        (err instanceof Error ? err.message : "Failed to register for activity");

      toast.error(msg);
      if (/phone/i.test(msg)) {
        setFieldError(msg);
      } else {
        setSubmitError(msg);
      }
      onRegistrationError?.();
    } finally {
      setIsSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] m-0 flex items-center justify-center overflow-y-auto bg-slate-900/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="register-activity-title"
    >
      <div
        className="relative my-auto w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl bg-white shadow-2xl border border-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4.5 bg-gradient-to-r from-emerald-50/70 to-teal-50/50">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
              <HeartHandshake className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="register-activity-title"
                className="text-lg font-bold text-slate-900"
              >
                Volunteer Registration
              </h2>
              <p className="text-xs text-slate-600">Join civic community initiative</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/80 hover:text-slate-600 transition-colors disabled:opacity-50 cursor-pointer"
            aria-label="Close registration dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content & Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Activity Context Box */}
          <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-4">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
              Community Activity
            </span>
            <p className="mt-1 text-sm font-bold text-slate-900 leading-snug">
              {issueTitle}
            </p>
          </div>

          {/* Participant Name (prefilled from authenticated user profile) */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              Participant Name
            </label>
            <div className="relative">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                <User className="h-4 w-4" />
              </div>
              <input
                type="text"
                value={user?.fullName || "Authenticated User"}
                readOnly
                disabled
                className="block w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3.5 text-sm font-medium text-slate-700 shadow-2xs cursor-not-allowed select-none"
              />
            </div>
            <p className="text-[11px] text-slate-500">
              Prefilled from your verified JanFix user profile.
            </p>
          </div>

          {/* Phone Number Input */}
          <div className="space-y-1.5">
            <label
              htmlFor="activity-phone"
              className="block text-xs font-semibold text-slate-700"
            >
              Contact Mobile Number <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                <Phone className="h-4 w-4" />
              </div>
              <input
                id="activity-phone"
                type="tel"
                value={phoneNumber}
                onChange={handlePhoneChange}
                disabled={isSubmitting}
                placeholder="e.g. 9876543210"
                className={`block w-full rounded-xl border py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-2xs focus:outline-none focus:ring-2 transition-all ${
                  fieldError
                    ? "border-red-300 focus:border-red-500 focus:ring-red-500/20"
                    : "border-slate-200 focus:border-emerald-500 focus:ring-emerald-500/20"
                }`}
                required
              />
            </div>
            {fieldError ? (
              <p className="text-xs text-red-600 font-medium">{fieldError}</p>
            ) : (
              <p className="text-[11px] text-slate-500">
                Standard 10-digit mobile number for team coordination.
              </p>
            )}
          </div>

          {/* API Error Banner */}
          {submitError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50/80 p-3 text-xs text-red-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
              <p className="font-medium leading-relaxed">{submitError}</p>
            </div>
          )}

          {/* Profile Persistence Notice */}
          <div className="flex items-start gap-2.5 rounded-xl border border-blue-100 bg-blue-50/50 p-3 text-xs text-blue-900">
            <ShieldCheck className="h-4 w-4 shrink-0 text-blue-600 mt-0.5" />
            <p className="leading-relaxed">
              <strong>Profile Update Notice:</strong> This contact number will be
              automatically saved to your JanFix profile so you don't need to re-enter
              it for future civic initiatives.
            </p>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs disabled:opacity-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !phoneNumber.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 active:bg-emerald-800 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Registering...</span>
                </>
              ) : (
                <>
                  <HeartHandshake className="h-4 w-4" />
                  <span>Confirm Registration</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
