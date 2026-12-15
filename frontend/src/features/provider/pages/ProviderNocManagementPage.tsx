import React, { useState, useEffect, useCallback, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { FileCheck, Eye, Upload, X } from "lucide-react";
import toast from "react-hot-toast";
import ProviderLayout from "../components/workspace/ProviderLayout";
import { SearchBar } from "../../../components/UI/SearchBar";
import { FilterSelect } from "../../../components/UI/FilterSelect";
import { Pagination } from "../../../components/UI/Pagination";
import { LoadingState } from "../../../components/UI/LoadingState";
import { ErrorState } from "../../../components/UI/ErrorState";
import { EmptyState } from "../../../components/UI/EmptyState";
import { ProviderPermissionUploadSection } from "../components/workspace/ProviderPermissionUploadSection";
import { providerNocService } from "../services/providerNocService";
import type {
  NocProjectTypeFilter,
  NocStatusFilter,
  NocVisibilityFilter,
  ProviderNocIssueItem,
} from "../types/nocTypes";
import type { UploadedFile } from "../../../types/uploadedFile";

const PAGE_SIZE = 10;

const VALID_NOC_STATUSES = new Set<NocStatusFilter>(["ALL", "SUBMITTED", "NOT_SUBMITTED"]);

function parseNocStatusParam(raw: string | null): NocStatusFilter {
  const upper = raw?.trim().toUpperCase();
  if (upper && VALID_NOC_STATUSES.has(upper as NocStatusFilter)) {
    return upper as NocStatusFilter;
  }
  return "ALL";
}

export const ProviderNocManagementPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [issues, setIssues] = useState<ProviderNocIssueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [visibility, setVisibility] = useState<NocVisibilityFilter>("ALL");
  const [nocStatus, setNocStatus] = useState<NocStatusFilter>(() =>
    parseNocStatusParam(searchParams.get("nocStatus"))
  );
  const [projectType, setProjectType] = useState<NocProjectTypeFilter>("ALL");

  const [page, setPage] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [uploadTarget, setUploadTarget] = useState<ProviderNocIssueItem | null>(
    null
  );

  const abortControllerRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    const parsed = parseNocStatusParam(searchParams.get("nocStatus"));
    setNocStatus((prev) => {
      if (prev === parsed) return prev;
      setPage(1);
      return parsed;
    });
  }, [searchParams]);

  const handleNocStatusChange = (val: string) => {
    const parsed = parseNocStatusParam(val);
    setNocStatus(parsed);
    setPage(1);
    const nextParams = new URLSearchParams(searchParams);
    if (parsed === "ALL") {
      nextParams.delete("nocStatus");
    } else {
      nextParams.set("nocStatus", parsed);
    }
    setSearchParams(nextParams);
  };

  // 400ms search debounce
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchIssues = useCallback(async () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const seq = ++requestSeqRef.current;

    try {
      setLoading(true);
      setError(null);

      const data = await providerNocService.getNocIssues(
        {
          page,
          limit: PAGE_SIZE,
          search: debouncedSearch || undefined,
          visibility: visibility === "ALL" ? undefined : visibility,
          nocStatus: nocStatus === "ALL" ? undefined : nocStatus,
          isCommunityIssue:
            projectType === "ALL" ? undefined : projectType === "COMMUNITY",
        },
        controller.signal
      );

      if (requestSeqRef.current === seq) {
        setIssues(data.issues);
        setTotalItems(data.totalItems);
        setTotalPages(Math.max(1, data.totalPages));
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "CanceledError") return;
      if (requestSeqRef.current !== seq) return;

      const axiosErr = err as {
        response?: {
          status?: number;
          headers?: Record<string, string>;
          data?: { message?: string };
        };
      };

      if (axiosErr?.response?.status === 429) {
        const retryAfter = axiosErr.response.headers?.["retry-after"];
        const msg = retryAfter
          ? `Rate limit reached. Please wait ${retryAfter} seconds before retrying.`
          : "Too many requests. Please wait a moment and try again.";
        toast.error(msg);
        setError(msg);
      } else {
        setError(
          axiosErr?.response?.data?.message ||
            "Failed to load NOC management projects."
        );
      }
    } finally {
      if (requestSeqRef.current === seq) {
        setLoading(false);
      }
    }
  }, [page, debouncedSearch, visibility, nocStatus, projectType]);

  useEffect(() => {
    fetchIssues();
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [fetchIssues]);

  const handleUploadSuccess = (
    issueId: string,
    result: {
      authorityName: string;
      referenceNumber?: string;
      issueDate?: string;
      document: UploadedFile;
    }
  ) => {
    setIssues((prev) =>
      prev.map((item) =>
        item.id === issueId
          ? {
              ...item,
              permissionReview: {
                authorityName: result.authorityName,
                referenceNumber: result.referenceNumber,
                issueDate: result.issueDate,
                document: result.document,
                submittedAt: new Date().toISOString(),
                status: "PENDING",
              },
            }
          : item
      )
    );
    setUploadTarget(null);
  };

  const getNocBadge = (issue: ProviderNocIssueItem) => {
    const hasDoc = Boolean(issue.permissionReview?.document?.url);
    const status = issue.permissionReview?.status;

    if (!hasDoc) {
      return {
        label: "NOC Not Submitted",
        cls: "bg-amber-50 text-amber-800 border-amber-200",
      };
    }
    if (status === "APPROVED") {
      return {
        label: "Approved",
        cls: "bg-emerald-50 text-emerald-800 border-emerald-200",
      };
    }
    if (status === "REJECTED") {
      return {
        label: "Rejected",
        cls: "bg-red-50 text-red-800 border-red-200",
      };
    }
    return {
      label: "Under Review",
      cls: "bg-blue-50 text-blue-800 border-blue-200",
    };
  };

  const hasActiveFilters =
    Boolean(debouncedSearch) ||
    visibility !== "ALL" ||
    nocStatus !== "ALL" ||
    projectType !== "ALL";

  return (
    <ProviderLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <FileCheck className="h-5 w-5 text-emerald-600" />
            <span>NOC Management</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Manage authority permission documents for the projects assigned to you. Upload and submit the required NOC before project execution.
          </p>
        </div>

        {/* Search and Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <SearchBar
            value={searchInput}
            onChange={setSearchInput}
            placeholder="Search by title or description..."
          />

          <FilterSelect
            value={visibility}
            onChange={(val) => {
              setVisibility(val as NocVisibilityFilter);
              setPage(1);
            }}
            options={[
              { label: "All Visibility", value: "ALL" },
              { label: "Public", value: "PUBLIC" },
              { label: "Private", value: "PRIVATE" },
            ]}
          />

          <FilterSelect
            value={nocStatus}
            onChange={handleNocStatusChange}
            options={[
              { label: "All NOC Status", value: "ALL" },
              { label: "NOC Submitted", value: "SUBMITTED" },
              { label: "NOC Not Submitted", value: "NOT_SUBMITTED" },
            ]}
          />

          <FilterSelect
            value={projectType}
            onChange={(val) => {
              setProjectType(val as NocProjectTypeFilter);
              setPage(1);
            }}
            options={[
              { label: "All Project Types", value: "ALL" },
              { label: "Normal Issues", value: "NORMAL" },
              { label: "Community Activities", value: "COMMUNITY" },
            ]}
          />
        </div>

        {/* Content */}
        {loading && issues.length === 0 ? (
          <LoadingState message="Loading assigned projects..." />
        ) : error ? (
          <div className="rounded-xl border border-red-200 bg-red-50/40">
            <ErrorState message={error} />
            <div className="px-6 pb-4">
              <button
                type="button"
                onClick={fetchIssues}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                Retry
              </button>
            </div>
          </div>
        ) : issues.length === 0 ? (
          <EmptyState
            message={
              hasActiveFilters
                ? "No projects found matching your filters."
                : "No assigned projects require NOC management yet."
            }
          />
        ) : (
          <div className="space-y-4">
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-2xs">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Project</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Visibility</th>
                    <th className="px-4 py-3">Project Type</th>
                    <th className="px-4 py-3">Issue Status</th>
                    <th className="px-4 py-3">NOC Status</th>
                    <th className="px-4 py-3">Submitted Date</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {issues.map((issue) => {
                    const badge = getNocBadge(issue);
                    const hasDoc = Boolean(issue.permissionReview?.document?.url);
                    const isRejected = issue.permissionReview?.status === "REJECTED";
                    const canUpload = !hasDoc || isRejected;

                    return (
                      <tr key={issue.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-medium text-slate-900 max-w-xs truncate">
                          {issue.title}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {issue.categoryName || "—"}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {issue.visibility === "PRIVATE" ? "Private" : "Public"}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {issue.isCommunityIssue
                            ? "Community Activity"
                            : "Normal Issue"}
                        </td>
                        <td className="px-4 py-3 text-slate-700 font-medium">
                          {issue.status}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-500">
                          {issue.permissionReview?.submittedAt
                            ? new Date(
                                issue.permissionReview.submittedAt
                              ).toLocaleDateString("en-IN")
                            : "—"}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            <Link
                              to={`/provider/issues/${issue.id}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              <span>View Details</span>
                            </Link>

                            {canUpload ? (
                              <button
                                type="button"
                                onClick={() => setUploadTarget(issue)}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                              >
                                <Upload className="h-3.5 w-3.5" />
                                <span>
                                  {isRejected ? "Resubmit NOC" : "Upload NOC"}
                                </span>
                              </button>
                            ) : (
                              <span className="inline-flex items-center rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-medium text-slate-500">
                                {badge.label}
                              </span>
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
              <Pagination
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
      </div>

      {/* Upload / Resubmit NOC Modal */}
      {uploadTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl rounded-2xl bg-white shadow-2xl border border-slate-100 overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 bg-slate-50/70">
              <h2 className="text-sm font-semibold text-slate-900 truncate pr-4">
                {uploadTarget.permissionReview?.status === "REJECTED"
                  ? "Resubmit Authority NOC"
                  : "Upload Authority NOC"}{" "}
                — {uploadTarget.title}
              </h2>
              <button
                type="button"
                onClick={() => setUploadTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              {uploadTarget.permissionReview?.status === "REJECTED" &&
                uploadTarget.permissionReview.rejectionReason && (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                    <strong>Rejection Reason:</strong>{" "}
                    {uploadTarget.permissionReview.rejectionReason}
                  </div>
                )}

              <ProviderPermissionUploadSection
                issueId={uploadTarget.id}
                initialAuthorityName={
                  uploadTarget.permissionReview?.authorityName || ""
                }
                initialReferenceNumber={
                  uploadTarget.permissionReview?.referenceNumber || ""
                }
                submitLabel={
                  uploadTarget.permissionReview?.status === "REJECTED"
                    ? "Resubmit NOC"
                    : "Submit NOC"
                }
                onSuccess={(res) => handleUploadSuccess(uploadTarget.id, res)}
              />
            </div>
          </div>
        </div>
      )}
    </ProviderLayout>
  );
};
