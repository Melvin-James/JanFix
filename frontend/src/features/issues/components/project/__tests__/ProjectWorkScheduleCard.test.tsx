import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ProjectWorkScheduleCard } from "../ProjectWorkScheduleCard";
import type { Issue } from "../../../types/issue";

function makePublicIssue(
  status: Issue["status"],
  executionStatus?: NonNullable<Issue["executionDetails"]>["executionStatus"]
): Issue {
  return {
    id: "pub-1",
    createdBy: "citizen-1",
    title: "Park Lighting Repair",
    description: "Replace broken LED lamps",
    category: "cat-1",
    images: [],
    visibility: "PUBLIC",
    location: {
      address: "Main Park",
      coordinates: { latitude: 12.9, longitude: 77.5 },
    },
    status,
    executionDetails: {
      executionStatus,
      originalSchedule: {
        scheduledStartAt: "2030-06-15T03:30:00.000Z",
        dateKey: "2030-06-15",
        timeOfDay: "09:00",
        timezone: "Asia/Kolkata",
        source: "PROPOSAL",
        setAt: "2030-06-10T10:00:00.000Z",
      },
      activeSchedule: {
        scheduledStartAt: "2030-06-20T05:00:00.000Z",
        dateKey: "2030-06-20",
        timeOfDay: "10:30",
        timezone: "Asia/Kolkata",
        source: "PROVIDER_RESCHEDULE",
        setAt: "2030-06-14T10:00:00.000Z",
      },
      actualStartedAt:
        executionStatus === "ONGOING" ? "2030-06-20T05:05:00.000Z" : undefined,
      scheduleHistory: [
        {
          eventType: "INITIAL_RELEASE",
          occurredAt: "2030-06-10T10:00:00.000Z",
          actorRole: "ADMIN",
          publicNote: "Initial schedule activated from selected proposal.",
        },
      ],
      // Ensure even if stale private fields were somehow present, component never renders them
      activePostponementRequest: {
        requestId: "secret-req",
        requestedBy: "prov-1",
        requestedAt: "2030-06-14T08:00:00.000Z",
        referencedScheduleStartAt: "2030-06-15T03:30:00.000Z",
        reason: "PRIVATE_PROVIDER_MEDICAL_REASON",
        proofDocument: {
          key: "secret/private-proof.pdf",
          url: "https://secret.example.com/private-proof.pdf",
          originalName: "private-proof.pdf",
          mimeType: "application/pdf",
          size: 500,
        },
        previousExecutionStatus: "UPCOMING",
        status: "APPROVED",
        adminDecisionMessage: "INTERNAL_ADMIN_NOTE",
      },
    },
  };
}

describe("ProjectWorkScheduleCard", () => {
  it("renders expected public messages for all execution statuses without exposing private evidence or admin notes", () => {
    const cases: Array<{
      exec: NonNullable<Issue["executionDetails"]>["executionStatus"];
      expectedText: RegExp;
    }> = [
      {
        exec: "UPCOMING",
        expectedText: /Work is scheduled to begin on the displayed date and time/i,
      },
      {
        exec: "POSTPONEMENT_REQUESTED",
        expectedText: /provider has requested a schedule change/i,
      },
      {
        exec: "POSTPONED",
        expectedText:
          /The scheduled work has been postponed\. A new date and time will be announced soon\./i,
      },
      {
        exec: "RESCHEDULED",
        expectedText: /new schedule has been confirmed/i,
      },
      {
        exec: "ONGOING",
        expectedText: /Work has started\./i,
      },
      {
        exec: "DELAYED",
        expectedText: /scheduled start has been delayed/i,
      },
    ];

    for (const c of cases) {
      const { unmount } = render(
        <ProjectWorkScheduleCard issue={makePublicIssue("PLANNED", c.exec)} />
      );
      expect(screen.getByText(c.expectedText)).toBeInTheDocument();
      expect(
        screen.queryByText(/PRIVATE_PROVIDER_MEDICAL_REASON/)
      ).not.toBeInTheDocument();
      expect(screen.queryByText(/private-proof\.pdf/)).not.toBeInTheDocument();
      expect(screen.queryByText(/INTERNAL_ADMIN_NOTE/)).not.toBeInTheDocument();
      unmount();
    }
  });

  it("displays Resolved state instead of stale ONGOING status when issue is RESOLVED", () => {
    render(<ProjectWorkScheduleCard issue={makePublicIssue("RESOLVED", "ONGOING")} />);
    expect(screen.getByText(/Work Completed & Resolved/i)).toBeInTheDocument();
    expect(screen.queryByText("ONGOING")).not.toBeInTheDocument();
  });
});
