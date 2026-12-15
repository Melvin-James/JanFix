import React, { useState, useEffect, useCallback, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  FileText,
  ExternalLink,
  CheckCircle2,
  XCircle,
  Eye,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  AdminPageHeader,
  AdminSearchBar,
  AdminFilterBar,
  AdminFilterSelect,
  AdminPagination,
  AdminLoadingState,
  AdminErrorState,
  AdminEmptyState,
} from "../components";
import ConfirmationModal from "../../../components/UI/ConfirmationModal";
import RejectReasonModal from "../../../components/UI/RejectReasonModal";
import {
  adminExecutionService,
  type AdminNocItem,
} from "../services/adminExecutionService";

const PAGE_SIZE = 10;

type NocReviewStatusFilter = "PENDING" | "APPROVED" | "REJECTED" | "ALL";
const VALID_NOC_REVIEW_STATUSES = new Set<NocReviewStatusFilter>([
  "PENDING",
  "APPROVED",
  "REJECTED",
  "ALL",
]);

function parseNocReviewStatus(raw: string | null): NocReviewStatusFilter {
  const upper = raw?.trim().toUpperCase();
  if (upper && VALID_NOC_REVIEW_STATUSES.has(upper as NocReviewStatusFilter)) {
    return upper as NocReviewStatusFilter;
  }
  return "PENDING";
}

export const AdminNocManagementPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [items, setItems] = useState<AdminNocItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [reviewStatus, setReviewStatus] = useState<NocReviewStatusFilter>(() =>
    parseNocReviewStatus(searchParams.get("reviewStatus"))
  );
  const [visibility, setVisibility] = useState<"ALL" | "PUBLIC" | "PRIVATE">(
    "ALL"
  );
  const [projectType, setProjectType] = useState<
    "ALL" | "NORMAL" | "COMMUNITY"
  >("ALL");

  const [page, setPage] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [approveTarget, setApproveTarget] = useState<AdminNocItem | null>(null);
  const [rejectTarget, setRejectTarget] = useState<AdminNocItem | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [rejectError, setRejectError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);

  useEffect(() => {
    const parsed = parseNocReviewStatus(searchParams.get("reviewStatus"));
    setReviewStatus((prev) => {
      if (prev === parsed) return prev;
      setPage(1);
      return parsed;
    });
  }, [searchParams]);

  const handleReviewStatusChange = (val: string) => {
    const parsed = parseNocReviewStatus(val);
    setReviewStatus(parsed);
    setPage(1);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("reviewStatus", parsed);
    setSearchParams(nextParams);
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchList = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++seqRef.current;

    try {
      setLoading(true);
      setError(null);

      const data = await adminExecutionService.getNocManagementList(
        {
          page,
          limit: PAGE_SIZE,
          search: debouncedSearch || undefined,
          reviewStatus,
          visibility: visibility === "ALL" ? undefined : visibility,
          isCommunityIssue:
            projectType === "ALL" ? undefined : projectType === "COMMUNITY",
        },
        controller.signal
      );

      if (seqRef.current === seq) {
        setItems(data.items);
        setTotalItems(data.totalItems);
        setTotalPages(Math.max(1, data.totalPages));
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "CanceledError") return;
      if (seqRef.current !== seq) return;

      const axiosErr = err as {
        response?: { status?: number; data?: { message?: string } };
      };
      if (axiosErr?.response?.status === 429) {
        toast.error("Too many requests. Please wait a moment and try again.");
      }
      setError(
        axiosErr?.response?.data?.message ||
          "Failed to load NOC review queue."
      );
    } finally {
      if (seqRef.current === seq) {
        setLoading(false);
      }
    }
  }, [page, debouncedSearch, reviewStatus, visibility, projectType]);

  useEffect(() => {
    fetchList();
    return () => abortRef.current?.abort();
  }, [fetchList]);

  const handleApprove = async () => {
    if (!approveTarget || submitting) return;
    setSubmitting(true);
    try {
      await adminExecutionService.reviewPermission(approveTarget.id, "APPROVE");
      toast.success("Authority permission approved.");
      setApproveTarget(null);
      fetchList();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Failed to approve permission.";
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!rejectTarget || submitting) return;
    if (!rejectionReason.trim()) {
      setRejectError("Please provide a rejection reason.");
      return;
    }
    setRejectError("");
    setSubmitting(true);
    try {
      await adminExecutionService.reviewPermission(
        rejectTarget.id,
        "REJECT",
        rejectionReason.trim()
      );
      toast.success("Authority permission rejected.");
      setRejectTarget(null);
      setRejectionReason("");
      fetchList();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Failed to reject permission.";
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-6 space-y-6">
      <AdminPageHeader
        title="NOC Management"
        description="Review authority permission documents submitted by selected service providers before projects proceed to their next stage."
      />

      <AdminFilterBar>
        <AdminSearchBar
          value={searchInput}
          onChange={setSearchInput}
          placeholder="Search by issue title or authority..."
        />
        <AdminFilterSelect
          value={reviewStatus}
          onChange={handleReviewStatusChange}
          options={[
            { label: "Pending Review", value: "PENDING" },
            { label: "Approved", value: "APPROVED" },
            { label: "Rejected", value: "REJECTED" },
            { label: "All Statuses", value: "ALL" },
          ]}
        />
        <AdminFilterSelect
          value={visibility}
          onChange={(val) => {
            setVisibility(val as "ALL" | "PUBLIC" | "PRIVATE");
            setPage(1);
          }}
          options={[
            { label: "All Visibility", value: "ALL" },
            { label: "Public", value: "PUBLIC" },
            { label: "Private", value: "PRIVATE" },
          ]}
        />
        <AdminFilterSelect
          value={projectType}
          onChange={(val) => {
            setProjectType(val as "ALL" | "NORMAL" | "COMMUNITY");
            setPage(1);
          }}
          options={[
            { label: "All Project Types", value: "ALL" },
            { label: "Normal Issues", value: "NORMAL" },
            { label: "Community Activities", value: "COMMUNITY" },
          ]}
        />
      </AdminFilterBar>

      {loading && items.length === 0 ? (
        <AdminLoadingState message="Loading NOC submissions..." />
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-red-50/40">
          <AdminErrorState message={error} />
          <div className="px-6 pb-4">
            <button
              type="button"
              onClick={fetchList}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              Retry
            </button>
          </div>
        </div>
      ) : items.length === 0 ? (
        <AdminEmptyState message="No authority permission documents match your current filters." />
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-2xs">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Issue</th>
                  <th className="px-4 py-3">Service Provider</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Visibility</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Authority</th>
                  <th className="px-4 py-3">NOC Document</th>
                  <th className="px-4 py-3">Submitted</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
            {items.map((item) => {
              const doc = item.permissionReview?.document;
              const isImage = doc?.mimeType?.startsWith("image/");
              const status = item.permissionReview?.status || "PENDING";

              return (
                <tr key={item.id} className="hover:bg-slate-50/70 text-xs align-middle">
                  <td className="px-4 py-3 min-w-[200px] max-w-xs">
                    <div className="font-semibold text-slate-900 truncate">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {item.description}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    <div className="font-medium">
                      {item.provider?.fullName || "Unknown Provider"}
                    </div>
                    {item.provider?.providerType && (
                      <div className="text-[11px] text-slate-500">
                        {item.provider.providerType}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {item.categoryName || "—"}
                  </td>
                  <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                    {item.visibility}
                  </td>
                  <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                    {item.isCommunityIssue ? "Community" : "Normal"}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {item.permissionReview?.authorityName || "—"}
                  </td>
                  <td className="px-4 py-3">
                    {doc?.url ? (
                      <a
                        href={doc.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 text-emerald-700 hover:underline"
                      >
                        {isImage ? (
                          <img
                            src={doc.url}
                            alt={doc.originalName}
                            className="h-9 w-9 rounded-md object-cover border border-slate-200"
                          />
                        ) : (
                          <FileText className="h-4 w-4 shrink-0" />
                        )}
                        <span className="max-w-[110px] truncate">
                          {doc.originalName}
                        </span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                    {item.permissionReview?.submittedAt
                      ? new Date(
                          item.permissionReview.submittedAt
                        ).toLocaleDateString("en-IN")
                      : "—"}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                        status === "APPROVED"
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : status === "REJECTED"
                          ? "bg-red-50 text-red-800 border-red-200"
                          : "bg-amber-50 text-amber-800 border-amber-200"
                      }`}
                    >
                      {status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <Link
                        to={`/admin/issues/${item.id}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>View</span>
                      </Link>
                      {status === "PENDING" && (
                        <>
                          <button
                            type="button"
                            onClick={() => setApproveTarget(item)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Approve</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setRejectTarget(item)}
                            className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-red-700 cursor-pointer"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>Reject</span>
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <AdminPagination
              currentPage={page}
              totalPages={totalPages}
              totalItems={totalItems}
              startIndex={(page - 1) * PAGE_SIZE + 1}
              endIndex={Math.min(page * PAGE_SIZE, totalItems)}
              onPageChange={setPage}
            />
          )}
        </div>
      )}

      <ConfirmationModal
        isOpen={Boolean(approveTarget)}
        title="Approve Authority Permission"
        message={
          approveTarget
            ? approveTarget.fundingType === "NGO_OWN_FUNDING"
              ? `Approve permission for "${approveTarget.title}"? This NGO own-funded project will transition to PLANNED.`
              : `Approve permission for "${approveTarget.title}"? This community-funded project will transition to FUNDRAISING.`
            : ""
        }
        onConfirm={handleApprove}
        onClose={() => setApproveTarget(null)}
        isLoading={submitting}
      />

      <RejectReasonModal
        isOpen={Boolean(rejectTarget)}
        title="Reject Authority Permission"
        subtitle={
          rejectTarget
            ? `Provide a clear reason for rejecting the permission document for "${rejectTarget.title}". The provider will be able to resubmit.`
            : ""
        }
        rejectionReason={rejectionReason}
        rejectError={rejectError}
        onReasonChange={(val) => {
          setRejectionReason(val);
          if (rejectError) setRejectError("");
        }}
        onConfirm={handleReject}
        onClose={() => {
          setRejectTarget(null);
          setRejectionReason("");
          setRejectError("");
        }}
        isRejecting={submitting}
      />
    </div>
  );
};
