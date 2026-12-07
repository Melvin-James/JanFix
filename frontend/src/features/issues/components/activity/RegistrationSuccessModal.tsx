import React from "react";
import { useNavigate } from "react-router-dom";
import { CheckCircle2, MessageSquare, X } from "lucide-react";
import { useAuthStore } from "../../../../store/authStore";

export interface RegistrationSuccessModalProps {
  isOpen: boolean;
  onClose: () => void;
  issueId: string;
  activityTitle: string;
  requiresCommunityChat: boolean;
  participantCount?: number;
  maxCapacity?: number;
}

export const RegistrationSuccessModal: React.FC<RegistrationSuccessModalProps> = ({
  isOpen,
  onClose,
  issueId,
  activityTitle,
  requiresCommunityChat,
  participantCount,
  maxCapacity,
}) => {
  const user = useAuthStore((state) => state.user);
  const navigate = useNavigate();

  if (!isOpen) return null;

  const handleOpenChat = () => {
    onClose();
    navigate(`/community-activities/${issueId}/chat`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="success-modal-title"
    >
      <div
        className="relative w-full max-w-md rounded-2xl bg-white shadow-2xl border border-emerald-100 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Graphic */}
        <div className="relative bg-gradient-to-br from-emerald-600 via-emerald-700 to-teal-800 px-6 pt-8 pb-7 text-white text-center">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 rounded-lg p-1.5 text-emerald-100 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            aria-label="Close confirmation dialog"
          >
            <X className="h-5 w-5" />
          </button>

          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 shadow-inner">
            <CheckCircle2 className="h-9 w-9 text-emerald-200" />
          </div>

          <h2 id="success-modal-title" className="mt-4 text-xl font-bold tracking-tight text-white">
            You're Registered!
          </h2>
          <p className="mt-1 text-xs text-emerald-100 max-w-xs mx-auto">
            Your participation in this civic initiative has been confirmed.
          </p>
        </div>

        {/* Details */}
        <div className="p-6 space-y-4">
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-4 space-y-2">
            <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Activity Details
            </div>
            <p className="text-sm font-bold text-slate-900 leading-snug">
              {activityTitle}
            </p>

            <div className="pt-2 border-t border-slate-200/60 grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-slate-500">Participant</span>
                <p className="font-semibold text-slate-800 truncate mt-0.5">
                  {user?.fullName || "Community Volunteer"}
                </p>
              </div>
              {typeof participantCount === "number" && typeof maxCapacity === "number" && (
                <div>
                  <span className="text-slate-500">Status</span>
                  <p className="font-semibold text-emerald-700 mt-0.5">
                    Confirmed ({participantCount} / {maxCapacity})
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Chat Action (Only if NGO enabled requiresCommunityChat) */}
          {requiresCommunityChat ? (
            <div className="rounded-xl border border-blue-100 bg-gradient-to-br from-blue-50/80 to-indigo-50/50 p-4 space-y-2.5">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-blue-600" />
                <span className="text-xs font-bold text-blue-900">
                  Community Team Chat
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                The organizer has enabled a live community chat for registered volunteers.
              </p>
              <button
                type="button"
                onClick={handleOpenChat}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors shadow-2xs cursor-pointer"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span>Open Activity Chat</span>
              </button>
            </div>
          ) : null}

          {/* Action Buttons */}
          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto rounded-xl bg-slate-900 px-6 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-slate-800 active:bg-slate-950 transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
