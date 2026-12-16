import React from "react";
import { AlertCircle, CheckCircle2, Clock, Layers } from "lucide-react";
import type { PublicMapStatusGroup, PublicMapSummary } from "../../types/issue";
import { StatKpiCard } from "../../../../components/UI/StatKpiCard";

export interface IssueMapSummaryCardsProps {
  summary: PublicMapSummary;
  activeGroup: PublicMapStatusGroup | "ALL";
  onSelectGroup: (group: PublicMapStatusGroup | "ALL") => void;
  loading?: boolean;
}

export const IssueMapSummaryCards: React.FC<IssueMapSummaryCardsProps> = ({
  summary,
  activeGroup,
  onSelectGroup,
  loading = false,
}) => {
  const reportedGroupTotal = summary.reported + summary.verified;

  return (
    <div
      aria-label="Neighbourhood issue summary counts"
      className="grid grid-cols-2 gap-3 lg:grid-cols-4"
    >
      <StatKpiCard
        label="Total Public Issues"
        value={loading ? "—" : summary.total}
        icon={Layers}
        tone="slate"
        subtitle="Mapped across your neighbourhood"
        badgeText={activeGroup === "ALL" ? "Showing all" : undefined}
        badgeVariant="neutral"
        onClick={() => onSelectGroup("ALL")}
        ariaLabel={`Total Public Issues: ${summary.total}`}
      />

      <StatKpiCard
        label="Reported"
        value={loading ? "—" : reportedGroupTotal}
        icon={AlertCircle}
        tone="blue"
        subtitle={`${summary.reported} new · ${summary.verified} verified`}
        badgeText={
          activeGroup === "REPORTED" || activeGroup === "VERIFIED"
            ? "Filtered"
            : undefined
        }
        badgeVariant="blue"
        onClick={() =>
          onSelectGroup(activeGroup === "REPORTED" ? "ALL" : "REPORTED")
        }
        ariaLabel={`Reported issues: ${reportedGroupTotal}`}
      />

      <StatKpiCard
        label="In Progress"
        value={loading ? "—" : summary.inProgress}
        icon={Clock}
        tone="indigo"
        subtitle="Permission, funding & active execution"
        badgeText={activeGroup === "IN_PROGRESS" ? "Filtered" : undefined}
        badgeVariant="blue"
        onClick={() =>
          onSelectGroup(activeGroup === "IN_PROGRESS" ? "ALL" : "IN_PROGRESS")
        }
        ariaLabel={`Issues In Progress: ${summary.inProgress}`}
      />

      <StatKpiCard
        label="Resolved"
        value={loading ? "—" : summary.resolved}
        icon={CheckCircle2}
        tone="emerald"
        subtitle="Completed civic improvements"
        badgeText={activeGroup === "RESOLVED" ? "Filtered" : undefined}
        badgeVariant="emerald"
        onClick={() =>
          onSelectGroup(activeGroup === "RESOLVED" ? "ALL" : "RESOLVED")
        }
        ariaLabel={`Resolved issues: ${summary.resolved}`}
      />
    </div>
  );
};

export default IssueMapSummaryCards;
