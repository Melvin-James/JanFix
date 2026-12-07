import React, { useState, useEffect, useCallback, useRef } from "react";
import { Users, UserPlus, Search, X, Loader2, Check, Lock } from "lucide-react";
import toast from "react-hot-toast";
import {
  getPrivateIssueMembers,
  searchPrivateIssueUsers,
  addPrivateIssueMembers,
} from "../services/issueService";
import type {
  Issue,
  PrivateIssueAutocompleteUser,
  PrivateIssueMemberItem,
} from "../types/issue";
import { useAuthStore } from "../../../store/authStore";

export interface PrivateIssueMembersSectionProps {
  issue: Issue;
}

export const PrivateIssueMembersSection: React.FC<PrivateIssueMembersSectionProps> = ({
  issue,
}) => {
  const user = useAuthStore((state) => state.user);
  const isReporter = Boolean(user?.id && user.id === issue.createdBy);

  const [members, setMembers] = useState<PrivateIssueMemberItem[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<PrivateIssueAutocompleteUser[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [selectedUsers, setSelectedUsers] = useState<PrivateIssueAutocompleteUser[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const lastQueryRef = useRef<string>("");
  const requestSeqRef = useRef<number>(0);

  const isEligible =
    isReporter &&
    issue.visibility === "PRIVATE" &&
    issue.status === "VERIFIED";

  const fetchMembers = useCallback(async () => {
    if (!isEligible) return;
    try {
      setLoadingMembers(true);
      const list = await getPrivateIssueMembers(issue.id);
      setMembers(list);
    } catch {
      // Silent fail on initial load
    } finally {
      setLoadingMembers(false);
    }
  }, [issue.id, isEligible]);

  useEffect(() => {
    fetchMembers();
  }, [fetchMembers]);

  // Debounced autocomplete search (350ms)
  useEffect(() => {
    if (!isModalOpen || !isEligible) return;

    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setSearchError("");
      setSearching(false);
      lastQueryRef.current = "";
      return;
    }

    if (trimmed === lastQueryRef.current) {
      return;
    }

    const seq = ++requestSeqRef.current;
    const timer = setTimeout(async () => {
      try {
        setSearching(true);
        setSearchError("");
        lastQueryRef.current = trimmed;
        const users = await searchPrivateIssueUsers(issue.id, trimmed);
        if (requestSeqRef.current === seq) {
          setSearchResults(users);
        }
      } catch (err: unknown) {
        if (requestSeqRef.current === seq) {
          const msg =
            (err as { response?: { data?: { message?: string } } })?.response?.data
              ?.message || "Failed to search users";
          setSearchError(msg);
          setSearchResults([]);
        }
      } finally {
        if (requestSeqRef.current === seq) {
          setSearching(false);
        }
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [searchQuery, isModalOpen, isEligible, issue.id]);

  if (!isEligible) {
    return null;
  }

  const toggleSelectUser = (u: PrivateIssueAutocompleteUser) => {
    setSelectedUsers((prev) =>
      prev.some((item) => item.id === u.id)
        ? prev.filter((item) => item.id !== u.id)
        : [...prev, u]
    );
  };

  const handleConfirmAdd = async () => {
    if (selectedUsers.length === 0 || submitting) return;
    try {
      setSubmitting(true);
      const res = await addPrivateIssueMembers(
        issue.id,
        selectedUsers.map((u) => u.id)
      );
      toast.success(res.message || "Members added successfully");
      setIsModalOpen(false);
      setSelectedUsers([]);
      setSearchQuery("");
      setSearchResults([]);
      lastQueryRef.current = "";
      await fetchMembers();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Failed to add members";
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-amber-100 pb-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-600 text-white shadow-xs">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Private Issue Members
              </h2>
              <p className="text-xs text-slate-600">
                Only you and added members can view, donate to, or join this verified private issue.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-xs hover:bg-amber-700 transition-colors cursor-pointer shrink-0"
          >
            <UserPlus className="h-4 w-4" />
            <span>Add Members</span>
          </button>
        </div>

        {loadingMembers ? (
          <div className="flex items-center gap-2 text-xs text-slate-500 py-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading members...</span>
          </div>
        ) : members.length === 0 ? (
          <p className="text-xs text-slate-500 py-1">
            No additional members added yet. Click <strong>Add Members</strong> to invite JanFix users.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2.5">
            {members.map((m) => (
              <div
                key={m.id}
                className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 shadow-2xs"
              >
                {m.profileImage ? (
                  <img
                    src={m.profileImage}
                    alt={m.fullName}
                    className="h-5 w-5 rounded-full object-cover"
                  />
                ) : (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-100 text-[10px] font-bold text-amber-800">
                    {m.fullName.charAt(0).toUpperCase()}
                  </span>
                )}
                <span>{m.fullName}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Members Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-members-title"
        >
          <div
            className="relative w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-slate-100 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 bg-slate-50/70">
              <div className="flex items-center gap-2.5">
                <Users className="h-5 w-5 text-amber-600" />
                <h3 id="add-members-title" className="text-base font-bold text-slate-900">
                  Add Private Issue Members
                </h3>
              </div>
              <button
                type="button"
                onClick={() => !submitting && setIsModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {/* Search Input */}
              <div className="relative">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search JanFix users by name (min 2 chars)..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                />
              </div>

              {/* Selected Users Chips */}
              {selectedUsers.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {selectedUsers.map((u) => (
                    <span
                      key={u.id}
                      className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 border border-amber-200 px-2.5 py-1 text-xs font-semibold text-amber-900"
                    >
                      <span>{u.fullName}</span>
                      <button
                        type="button"
                        onClick={() => toggleSelectUser(u)}
                        className="text-amber-700 hover:text-amber-950 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* Search Results */}
              <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                {searching ? (
                  <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Searching users...</span>
                  </div>
                ) : searchError ? (
                  <div className="py-6 px-4 text-center text-xs text-red-600">
                    {searchError}
                  </div>
                ) : searchQuery.trim().length < 2 ? (
                  <div className="py-6 px-4 text-center text-xs text-slate-500">
                    Type at least 2 characters to search for users.
                  </div>
                ) : searchResults.length === 0 ? (
                  <div className="py-6 px-4 text-center text-xs text-slate-500">
                    No matching eligible users found.
                  </div>
                ) : (
                  searchResults.map((u) => {
                    const isSelected = selectedUsers.some((item) => item.id === u.id);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => toggleSelectUser(u)}
                        className={`w-full flex items-center justify-between px-4 py-2.5 text-left text-sm transition-colors cursor-pointer ${
                          isSelected ? "bg-amber-50/70" : "hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-700">
                            {u.fullName.charAt(0).toUpperCase()}
                          </span>
                          <span className="font-medium text-slate-800">{u.fullName}</span>
                        </div>
                        {isSelected && <Check className="h-4 w-4 text-amber-600" />}
                      </button>
                    );
                  })
                )}
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  disabled={submitting}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmAdd}
                  disabled={selectedUsers.length === 0 || submitting}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-5 py-2 text-xs sm:text-sm font-semibold text-white shadow-xs hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Adding...</span>
                    </>
                  ) : (
                    <span>Add {selectedUsers.length > 0 ? `(${selectedUsers.length})` : ""}</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
