import { describe, it, expect } from "vitest";
import { getNotificationDestination } from "../notificationRouting";

describe("notificationRouting (getNotificationDestination)", () => {
  it("routes admin notifications to exact admin queues", () => {
    const adminCtx = { isAdmin: true, isAdminContext: true, isProviderContext: false };

    expect(
      getNotificationDestination(
        { type: "EXPECTED_START_DATE_SUBMITTED", issueId: "iss-1" },
        adminCtx
      )
    ).toEqual({
      to: "/admin/provider-releases?tab=ready&issueId=iss-1",
      label: "View Provider Releases",
    });

    expect(
      getNotificationDestination(
        { type: "COMPLETION_PROOF_SUBMITTED", issueId: "iss-2" },
        adminCtx
      )
    ).toEqual({
      to: "/admin/issues/iss-2",
      label: "Review Completion Proof",
    });

    expect(
      getNotificationDestination(
        { type: "PERMISSION_SUBMITTED", issueId: "iss-3" },
        adminCtx
      )
    ).toEqual({
      to: "/admin/noc-management?reviewStatus=PENDING",
      label: "Review NOC Submission",
    });

    expect(
      getNotificationDestination(
        { type: "WORK_POSTPONEMENT_REQUESTED", issueId: "iss-4" },
        adminCtx
      )
    ).toEqual({
      to: "/admin/provider-releases?tab=awaiting&issueId=iss-4",
      label: "View Awaiting Completion",
    });
  });

  it("routes provider notifications to provider workspace pages", () => {
    const provCtx = { isAdmin: false, isAdminContext: false, isProviderContext: true };

    expect(
      getNotificationDestination(
        { type: "OPERATIONAL_SUPPORT_RELEASED", issueId: "iss-1" },
        provCtx
      )
    ).toEqual({
      to: "/provider/wallet?tab=transactions",
      label: "View Wallet",
    });

    expect(
      getNotificationDestination({ type: "GOAL_REACHED", issueId: "iss-2" }, provCtx)
    ).toEqual({
      to: "/provider/goal-reached?issueId=iss-2",
      label: "View Goal Reached",
    });

    expect(
      getNotificationDestination({ type: "PROPOSAL_SELECTED", issueId: "iss-3" }, provCtx)
    ).toEqual({
      to: "/provider/issues/iss-3",
      label: "View Assigned Project",
    });

    expect(
      getNotificationDestination({ type: "WORK_DELAYED", issueId: "iss-4" }, provCtx)
    ).toEqual({
      to: "/provider/issues/iss-4",
      label: "View Execution",
    });
  });

  it("routes citizen context fallbacks to citizen issue details", () => {
    const citizenCtx = { isAdmin: false, isAdminContext: false, isProviderContext: false };

    expect(
      getNotificationDestination({ type: "SYSTEM", issueId: "iss-9" }, citizenCtx)
    ).toEqual({
      to: "/issues/iss-9",
      label: "View Issue",
    });

    expect(getNotificationDestination({ type: "SYSTEM" }, citizenCtx)).toBeNull();
  });
});
