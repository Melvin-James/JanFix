import React, { useState } from "react";
import {
  FileCheck,
  Clock,
  MapPin,
  ExternalLink,
  Loader2,
  AlertCircle,
  Lock,
  Globe,
  Users,
} from "lucide-react";
import toast from "react-hot-toast";
import { FileUploadField } from "../../../../components/UI/FileUploadField";
import type { UploadedFile } from "../../../../types/uploadedFile";
import type { ProviderNocIssueItem } from "../../types/nocTypes";
import { providerNocService } from "../../services/providerNocService";

interface ProviderNocIssueCardProps {
  issue: ProviderNocIssueItem;
  onSubmitted: (updatedIssueId: string, authorityName: string, document: UploadedFile) => void;
}

export const ProviderNocIssueCard: React.FC<ProviderNocIssueCardProps> = ({
  issue,
  onSubmitted,
}) => {
  const isSubmitted = Boolean(issue.permissionReview?.document?.url);
  const isRejected = issue.permissionReview?.status === "REJECTED";
  const canSubmit = !isSubmitted || isRejected;

  const [authorityName, setAuthorityName] = useState(
    issue.permissionReview?.authorityName || ""
  );
  const [referenceNumber, setReferenceNumber] = useState(
    issue.permissionReview?.referenceNumber || ""
  );
  const [uploadedFile, setUploadedFile] = useState<UploadedFile | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadedFile || submitting) return;
    if (!authorityName.trim()) {
      toast.error("Please enter the issuing authority name.");
      return;
    }

    setSubmitting(true);
    try {
      await providerNocService.submitNoc(issue.id, {
        authorityName: authorityName.trim(),
        referenceNumber: referenceNumber.trim() || undefined,
        document: uploadedFile,
      });
      toast.success("NOC submitted successfully.");
      onSubmitted(issue.id, authorityName.trim(), uploadedFile);
      setUploadedFile(undefined);
    } catch (err: unknown) {
      const error = err as {
        response?: { status?: number; data?: { message?: string } };
      };
      if (error?.response?.status === 429) {
        toast.error("Too many requests. Please wait a moment and try again.");
      } else {
        toast.error(
          error?.response?.data?.message || "Failed to submit NOC. Please try again."
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                isSubmitted && !isRejected
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                  : isRejected
                  ? "bg-red-50 text-red-800 border-red-200"
                  : "bg-amber-50 text-amber-800 border-amber-200"
              }`}
            >
              {isSubmitted && !isRejected ? (
                <>
                  <FileCheck className="h-3 w-3" />
                  <span>NOC Submitted</span>
                </>
              ) : isRejected ? (
                <>
                  <AlertCircle className="h-3 w-3" />
                  <span>NOC Rejected</span>
                </>
              ) : (
                <>
                  <Clock className="h-3 w-3" />
                  <span>NOC Not Submitted</span>
                </>
              )}
            </span>

            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
              {issue.visibility === "PRIVATE" ? (
                <>
                  <Lock className="h-3 w-3" />
                  <span>Private</span>
                </>
              ) : (
                <>
                  <Globe className="h-3 w-3" />
                  <span>Public</span>
                </>
              )}
            </span>

            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700">
              {issue.isCommunityIssue ? (
                <>
                  <Users className="h-3 w-3" />
                  <span>Community Activity</span>
                </>
              ) : (
                <span>Normal Issue</span>
              )}
            </span>

            {issue.categoryName && (
              <span className="text-xs text-slate-500">{issue.categoryName}</span>
            )}
          </div>

          <h2 className="text-base font-semibold text-slate-900">{issue.title}</h2>
          <p className="text-xs text-slate-600 line-clamp-2">{issue.description}</p>

          {issue.location?.city && (
            <p className="text-xs text-slate-500 flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 shrink-0" />
              <span>{issue.location.address || issue.location.city}</span>
            </p>
          )}
        </div>

        <div className="text-xs text-slate-500 shrink-0">
          Status: <strong className="text-slate-800">{issue.status}</strong>
        </div>
      </div>

      {isRejected && issue.permissionReview?.rejectionReason && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          <strong>Rejection Reason:</strong> {issue.permissionReview.rejectionReason}
        </div>
      )}

      {isSubmitted && issue.permissionReview && (
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
          <div className="space-y-0.5">
            <p className="font-semibold text-slate-800">
              {issue.permissionReview.document.originalName}
            </p>
            <p className="text-slate-500">
              Authority: {issue.permissionReview.authorityName} • Submitted{" "}
              {new Date(issue.permissionReview.submittedAt).toLocaleDateString("en-IN")}
            </p>
          </div>
          <a
            href={issue.permissionReview.document.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 transition-colors shrink-0"
          >
            <span>View Document</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      )}

      {canSubmit && (
        <form onSubmit={handleSubmit} className="border-t border-slate-100 pt-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Issuing Authority Name *
              </label>
              <input
                type="text"
                value={authorityName}
                onChange={(e) => setAuthorityName(e.target.value)}
                placeholder="e.g. Municipal Corporation"
                required
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-hidden"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reference / NOC Number (Optional)
              </label>
              <input
                type="text"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                placeholder="e.g. NOC/2026/1042"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-hidden"
              />
            </div>
          </div>

          <FileUploadField
            label="Upload Authority NOC"
            folder="provider/ngo-documents"
            accept=".pdf,image/png,image/jpeg,image/webp"
            value={uploadedFile ?? null}
            onChange={(file) => setUploadedFile(file)}
          />
          <p className="text-[11px] text-slate-500">
            Upload the official permission letter, NOC, or work authorization (PDF or image).
          </p>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!uploadedFile || submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Submitting NOC...</span>
                </>
              ) : (
                <span>Submit NOC</span>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
