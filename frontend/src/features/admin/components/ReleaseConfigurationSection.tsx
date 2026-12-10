import React, { useEffect, useState, useCallback } from "react";
import { Sliders, Calendar, Loader2, X, RefreshCw, AlertCircle } from "lucide-react";
import toast from "react-hot-toast";
import {
  adminExecutionService,
  type FundReleaseConfigOverview,
} from "../services/adminExecutionService";

export const ReleaseConfigurationSection: React.FC = () => {
  const [overview, setOverview] = useState<FundReleaseConfigOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [opPercent, setOpPercent] = useState<number>(20);
  const [compPercent, setCompPercent] = useState<number>(80);
  const [effectiveFrom, setEffectiveFrom] = useState<string>("");
  const [effectiveTo, setEffectiveTo] = useState<string>("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const fetchOverview = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await adminExecutionService.getReleaseSettings();
      setOverview(data);
    } catch {
      setError("Failed to load fund release configuration.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const todayStr = new Date().toISOString().split("T")[0];

  const getMinEffectiveFrom = () => {
    if (overview?.latestEndDate) {
      const nextDay = new Date(new Date(overview.latestEndDate).getTime() + 86400000);
      const nextDayStr = nextDay.toISOString().split("T")[0];
      return nextDayStr > todayStr ? nextDayStr : todayStr;
    }
    if (overview?.current?.effectiveFrom) {
      const currFrom = new Date(overview.current.effectiveFrom);
      const nextDay = new Date(currFrom.getTime() + 86400000);
      const nextDayStr = nextDay.toISOString().split("T")[0];
      return nextDayStr > todayStr ? nextDayStr : todayStr;
    }
    return todayStr;
  };

  const openModal = () => {
    const baseOp = overview?.current?.operationalSupportPercent ?? 20;
    setOpPercent(baseOp);
    setCompPercent(100 - baseOp);
    const minFrom = getMinEffectiveFrom();
    setEffectiveFrom(minFrom);
    setEffectiveTo(minFrom);
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleOpChange = (raw: string) => {
    const parsed = parseInt(raw, 10);
    if (Number.isNaN(parsed)) {
      setOpPercent(0);
      setCompPercent(100);
      return;
    }
    const clamped = Math.max(0, Math.min(100, parsed));
    setOpPercent(clamped);
    setCompPercent(100 - clamped);
    setFormError(null);
  };

  const handleCompChange = (raw: string) => {
    const parsed = parseInt(raw, 10);
    if (Number.isNaN(parsed)) {
      setCompPercent(0);
      setOpPercent(100);
      return;
    }
    const clamped = Math.max(0, Math.min(100, parsed));
    setCompPercent(clamped);
    setOpPercent(100 - clamped);
    setFormError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    if (
      !Number.isInteger(opPercent) ||
      !Number.isInteger(compPercent) ||
      opPercent < 0 ||
      compPercent < 0 ||
      opPercent + compPercent !== 100
    ) {
      setFormError("Operational and completion percentages must be integers totaling 100%.");
      return;
    }
    if (!effectiveFrom || !effectiveTo) {
      setFormError("Both Effective From and Effective To dates are required.");
      return;
    }
    if (effectiveTo < effectiveFrom) {
      setFormError("Effective To date must be on or after Effective From date.");
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      await adminExecutionService.createReleaseConfiguration({
        operationalSupportPercent: opPercent,
        finalReleasePercent: compPercent,
        effectiveFrom,
        effectiveTo,
      });
      toast.success("Fund release configuration saved.");
      setIsModalOpen(false);
      fetchOverview();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message || "Failed to save release configuration.";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const formatDate = (iso: string | null | undefined) => {
    if (!iso) return "Open-ended";
    return new Date(iso).toLocaleDateString("en-IN", {
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  };

  return (
    <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Sliders className="h-4 w-4 text-emerald-600" />
            <span>Fund Release Configuration</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Versioned operational and completion release percentages applied to newly selected proposals.
          </p>
        </div>

        <button
          type="button"
          onClick={openModal}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors disabled:opacity-50 cursor-pointer shrink-0"
        >
          <Sliders className="h-3.5 w-3.5" />
          <span>Change Release Configuration</span>
        </button>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-slate-500 py-4">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
          <span>Loading release configuration...</span>
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 flex items-center justify-between text-xs text-red-800">
          <span>{error}</span>
          <button
            type="button"
            onClick={fetchOverview}
            className="inline-flex items-center gap-1 font-semibold underline cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" />
            <span>Retry</span>
          </button>
        </div>
      ) : overview?.current ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-900">
                Current Active Policy
              </span>
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                {overview.current.status}
              </span>
            </div>
            <div className="flex items-baseline gap-6 pt-1">
              <div>
                <p className="text-[11px] text-slate-500">Operational Release</p>
                <p className="text-xl font-bold text-slate-900 font-mono">
                  {overview.current.operationalSupportPercent}%
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Completion Release</p>
                <p className="text-xl font-bold text-slate-900 font-mono">
                  {overview.current.finalReleasePercent}%
                </p>
              </div>
            </div>
            <p className="text-[11px] text-slate-600 flex items-center gap-1.5 pt-1">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              <span>
                Effective: {formatDate(overview.current.effectiveFrom)} →{" "}
                {formatDate(overview.current.effectiveTo)}
              </span>
            </p>
          </div>

          {overview.upcoming ? (
            <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-blue-900">
                  Next Scheduled Policy
                </span>
                <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-800">
                  {overview.upcoming.status}
                </span>
              </div>
              <div className="flex items-baseline gap-6 pt-1">
                <div>
                  <p className="text-[11px] text-slate-500">Operational Release</p>
                  <p className="text-xl font-bold text-slate-900 font-mono">
                    {overview.upcoming.operationalSupportPercent}%
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Completion Release</p>
                  <p className="text-xl font-bold text-slate-900 font-mono">
                    {overview.upcoming.finalReleasePercent}%
                  </p>
                </div>
              </div>
              <p className="text-[11px] text-slate-600 flex items-center gap-1.5 pt-1">
                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                <span>
                  Effective: {formatDate(overview.upcoming.effectiveFrom)} →{" "}
                  {formatDate(overview.upcoming.effectiveTo)}
                </span>
              </p>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4 flex items-center text-xs text-slate-500">
              No future release configuration scheduled. Changing configuration creates a new version without altering existing selected projects.
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          No active release configuration found for the current date. Please schedule a new configuration.
        </div>
      )}

      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-slate-100 overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 bg-slate-50/70">
              <h3 className="text-sm font-semibold text-slate-900">
                Schedule New Release Configuration
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              {overview?.current?.effectiveTo === null && (
                <p className="rounded-lg bg-blue-50 border border-blue-200 p-2.5 text-[11px] text-blue-800">
                  Saving this new configuration will automatically close the current open-ended policy on the day before your new Effective From date.
                </p>
              )}

              {formError && (
                <div className="rounded-lg bg-red-50 border border-red-200 p-2.5 flex items-start gap-2 text-xs text-red-800">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Operational Release (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={opPercent}
                    onChange={(e) => handleOpChange(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Completion Release (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={compPercent}
                    onChange={(e) => handleCompChange(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Effective From
                  </label>
                  <input
                    type="date"
                    min={getMinEffectiveFrom()}
                    value={effectiveFrom}
                    onChange={(e) => {
                      const nextFrom = e.target.value;
                      setEffectiveFrom(nextFrom);
                      if (effectiveTo && effectiveTo < nextFrom) {
                        setEffectiveTo(nextFrom);
                      }
                      setFormError(null);
                    }}
                    required
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Effective To
                  </label>
                  <input
                    type="date"
                    min={effectiveFrom || getMinEffectiveFrom()}
                    value={effectiveTo}
                    onChange={(e) => {
                      setEffectiveTo(e.target.value);
                      setFormError(null);
                    }}
                    required
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  disabled={saving}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Save Configuration</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
