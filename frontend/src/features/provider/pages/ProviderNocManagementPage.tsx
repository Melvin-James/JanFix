import React, { useState, useEffect, useCallback, useRef } from "react";
import { FileCheck } from "lucide-react";
import toast from "react-hot-toast";
import { SearchBar } from "../../../components/UI/SearchBar";
import { FilterSelect } from "../../../components/UI/FilterSelect";
import { Pagination } from "../../../components/UI/Pagination";
import { LoadingState } from "../../../components/UI/LoadingState";
import { ErrorState } from "../../../components/UI/ErrorState";
import { EmptyState } from "../../../components/UI/EmptyState";
import { ProviderNocIssueCard } from "../components/workspace/ProviderNocIssueCard";
import { providerNocService } from "../services/providerNocService";
import type {
  NocProjectTypeFilter,
  NocStatusFilter,
  NocVisibilityFilter,
  ProviderNocIssueItem,
} from "../types/nocTypes";
import type { UploadedFile } from "../../../types/uploadedFile";

const PAGE_SIZE = 10;

export const ProviderNocManagementPage: React.FC = () => {
  const [issues, setIssues] = useState<ProviderNocIssueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [visibility, setVisibility] = useState<NocVisibilityFilter>("ALL");
  const [nocStatus, setNocStatus] = useState<NocStatusFilter>("ALL");
  const [projectType, setProjectType] = useState<NocProjectTypeFilter>("ALL");

  const [page, setPage] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const abortControllerRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);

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
            projectType === "ALL"
              ? undefined
              : projectType === "COMMUNITY",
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

  const handleSubmitted = (
    updatedIssueId: string,
    authorityName: string,
    document: UploadedFile
  ) => {
    setIssues((prev) =>
      prev.map((item) =>
        item.id === updatedIssueId
          ? {
              ...item,
              permissionReview: {
                authorityName,
                document,
                submittedAt: new Date().toISOString(),
                status: "PENDING",
              },
            }
          : item
      )
    );
  };

  const hasActiveFilters =
    Boolean(debouncedSearch) ||
    visibility !== "ALL" ||
    nocStatus !== "ALL" ||
    projectType !== "ALL";

  return (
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
          onChange={(val) => {
            setNocStatus(val as NocStatusFilter);
            setPage(1);
          }}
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
          {issues.map((issue) => (
            <ProviderNocIssueCard
              key={issue.id}
              issue={issue}
              onSubmitted={handleSubmitted}
            />
          ))}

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
  );
};
