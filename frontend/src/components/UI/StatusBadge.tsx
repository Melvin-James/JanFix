import React from "react";

export type StatusBadgeVariant =
    | "emerald"
    | "red"
    | "amber"
    | "slate"
    | "blue"
    | "indigo"
    | "purple"
    | "success"
    | "danger"
    | "warning"
    | "neutral";

export interface StatusBadgeProps {
    label?: React.ReactNode;
    status?: string;
    variant?: StatusBadgeVariant;
    className?: string;
}

const variantStyles: Record<string, string> = {
    emerald: "bg-emerald-50 text-emerald-700",
    success: "bg-emerald-50 text-emerald-700",
    red: "bg-red-50 text-red-700",
    danger: "bg-red-50 text-red-700",
    amber: "bg-amber-50 text-amber-700",
    warning: "bg-amber-50 text-amber-700",
    blue: "bg-blue-50 text-blue-700",
    indigo: "bg-indigo-50 text-indigo-700",
    purple: "bg-purple-50 text-purple-700",
    slate: "bg-slate-100 text-slate-700",
    neutral: "bg-slate-100 text-slate-700",
};

function getVariantFromStatus(status?: string): StatusBadgeVariant {
    if (!status) return "slate";
    const normalized = status.toUpperCase();
    if (
        normalized === "ACTIVE" ||
        normalized === "VERIFIED" ||
        normalized === "APPROVED" ||
        normalized === "RESOLVED" ||
        normalized === "COMPLETED" ||
        normalized === "SELECTED" ||
        normalized === "GOAL_REACHED"
    ) {
        return "emerald";
    }
    if (
        normalized === "BLOCKED" ||
        normalized === "REJECTED" ||
        normalized === "CANCELLED" ||
        normalized === "DELAYED"
    ) {
        return "red";
    }
    if (normalized === "FUNDRAISING" || normalized === "RESCHEDULED") {
        return "indigo";
    }
    if (normalized === "PLANNED" || normalized === "UPCOMING") {
        return "blue";
    }
    if (normalized === "POSTPONED") {
        return "purple";
    }
    if (
        normalized === "NOT_VERIFIED" ||
        normalized === "SUBMITTED" ||
        normalized === "UNDER_REVIEW" ||
        normalized === "PENDING" ||
        normalized === "REPORTED" ||
        normalized === "IN_PROGRESS" ||
        normalized === "ONGOING" ||
        normalized === "POSTPONEMENT_REQUESTED"
    ) {
        return "amber";
    }
    return "slate";
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
    label,
    status,
    variant,
    className = "",
}) => {
    const activeVariant = variant || getVariantFromStatus(status);
    const styles = variantStyles[activeVariant] || variantStyles.slate;
    const displayText = label ?? status ?? "";

    return (
        <span
            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${styles} ${className}`.trim()}
        >
            {displayText}
        </span>
    );
};

export default StatusBadge;
