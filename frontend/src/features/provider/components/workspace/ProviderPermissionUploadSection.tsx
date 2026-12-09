import React, { useState } from "react";
import { Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { FileUploadField } from "../../../../components/UI/FileUploadField";
import type { UploadedFile } from "../../../../types/uploadedFile";
import { providerExecutionService } from "../../services/providerExecutionService";

export interface ProviderPermissionUploadSectionProps {
  issueId: string;
  initialAuthorityName?: string;
  initialReferenceNumber?: string;
  initialIssueDate?: string;
  submitLabel?: string;
  onSuccess?: (result: {
    authorityName: string;
    referenceNumber?: string;
    issueDate?: string;
    document: UploadedFile;
  }) => void;
}

export const ProviderPermissionUploadSection: React.FC<
  ProviderPermissionUploadSectionProps
> = ({
  issueId,
  initialAuthorityName = "",
  initialReferenceNumber = "",
  initialIssueDate = "",
  submitLabel = "Submit Permission Document",
  onSuccess,
}) => {
  const [authorityName, setAuthorityName] = useState(initialAuthorityName);
  const [referenceNumber, setReferenceNumber] = useState(initialReferenceNumber);
  const [issueDate, setIssueDate] = useState(initialIssueDate);
  const [uploadedFile, setUploadedFile] = useState<UploadedFile | undefined>(
    undefined
  );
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
      await providerExecutionService.submitPermission(issueId, {
        authorityName: authorityName.trim(),
        referenceNumber: referenceNumber.trim() || undefined,
        issueDate: issueDate || undefined,
        document: uploadedFile,
      });

      toast.success("NOC / permission document submitted successfully.");
      onSuccess?.({
        authorityName: authorityName.trim(),
        referenceNumber: referenceNumber.trim() || undefined,
        issueDate: issueDate || undefined,
        document: uploadedFile,
      });
      setUploadedFile(undefined);
    } catch (err: unknown) {
      const error = err as {
        response?: { status?: number; data?: { message?: string } };
      };
      if (error?.response?.status === 429) {
        toast.error("Too many requests. Please wait a moment and try again.");
      } else {
        toast.error(
          error?.response?.data?.message ||
            "Failed to submit permission document. Please try again."
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Issue Date (Optional)
          </label>
          <input
            type="date"
            value={issueDate}
            onChange={(e) => setIssueDate(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-hidden"
          />
        </div>
      </div>

      <FileUploadField
        label="Upload Authority Permission / NOC Document"
        folder="provider/ngo-documents"
        accept=".pdf,image/png,image/jpeg,image/webp"
        value={uploadedFile ?? null}
        onChange={(file) => setUploadedFile(file)}
      />
      <p className="text-[11px] text-slate-500">
        Upload the official NOC, permission letter, or work authorization (PDF or image).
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
              <span>Submitting...</span>
            </>
          ) : (
            <span>{submitLabel}</span>
          )}
        </button>
      </div>
    </form>
  );
};
