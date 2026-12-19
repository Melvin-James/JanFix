import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProviderWorkScheduleSection } from "../ProviderWorkScheduleSection";
import { providerExecutionService } from "../../../services/providerExecutionService";
import { uploadFile } from "../../../../../services/uploadService";
import type { Issue } from "../../../../issues/types/issue";

vi.mock("react-hot-toast", () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("../../../services/providerExecutionService", () => ({
  providerExecutionService: {
    submitExpectedStartDate: vi.fn(),
    requestPostponement: vi.fn(),
    rescheduleWork: vi.fn(),
    startWork: vi.fn(),
    submitCompletionProof: vi.fn(),
  },
}));

vi.mock("../../../../../services/uploadService", () => ({
  uploadFile: vi.fn(),
}));

const mockedService = vi.mocked(providerExecutionService);
const mockedUpload = vi.mocked(uploadFile);

function makeBaseIssue(overrides?: Partial<Issue>): Issue {
  return {
    id: "issue-100",
    createdBy: "citizen-1",
    title: "Ward 4 Drain Repair",
    description: "Fix open drain",
    category: "cat-1",
    images: [],
    visibility: "PUBLIC",
    location: {
      address: "10 Main St",
      coordinates: { latitude: 12.9, longitude: 77.5 },
    },
    status: "PLANNED",
    fundingSnapshot: {
      fundingType: "COMMUNITY_FUNDING",
      providerBudgetPaise: 500000,
      providerBudgetRupees: 5000,
      platformFeeRatePercent: 5,
      platformFeePaise: 25000,
      platformFeeRupees: 250,
      fundingTargetPaise: 525000,
      fundingTargetRupees: 5250,
      amountRaisedPaise: 525000,
      amountRaisedRupees: 5250,
      operationalSupportReleasedAt: "2026-12-10T10:00:00.000Z",
      selectedProposalId: "prop-1",
      selectedAt: "2026-12-01T10:00:00.000Z",
    },
    executionDetails: {
      executionStatus: "UPCOMING",
      originalSchedule: {
        version: 1,
        scheduledStartAt: new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString(),
        scheduledCompletionAt: new Date(Date.now() + 10 * 60 * 60 * 1000).toISOString(),
        scheduledDate: "2026-12-15",
        dateKey: "2026-12-15",
        timeOfDay: "09:00",
        completionTimeOfDay: "17:00",
        timezone: "Asia/Kolkata",
        executionRoadmap: [
          {
            heading: "Site Preparation",
            description: "Clear work zone",
            startTime: "09:00",
            endTime: "13:00",
            order: 0,
          },
          {
            heading: "Final Repair",
            description: "Complete drain work",
            startTime: "13:00",
            endTime: "17:00",
            order: 1,
          },
        ],
        source: "ORIGINAL_PROPOSAL",
        setAt: "2026-12-10T10:00:00.000Z",
      },
      activeSchedule: {
        version: 1,
        scheduledStartAt: new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString(),
        scheduledCompletionAt: new Date(Date.now() + 10 * 60 * 60 * 1000).toISOString(),
        scheduledDate: "2026-12-15",
        dateKey: "2026-12-15",
        timeOfDay: "09:00",
        completionTimeOfDay: "17:00",
        timezone: "Asia/Kolkata",
        executionRoadmap: [
          {
            heading: "Site Preparation",
            description: "Clear work zone",
            startTime: "09:00",
            endTime: "13:00",
            order: 0,
          },
          {
            heading: "Final Repair",
            description: "Complete drain work",
            startTime: "13:00",
            endTime: "17:00",
            order: 1,
          },
        ],
        source: "ORIGINAL_PROPOSAL",
        setAt: "2026-12-10T10:00:00.000Z",
      },
    },
    ...overrides,
  };
}

describe("ProviderWorkScheduleSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("enables Request Postponement within 24h window and enforces mandatory reason and proof", async () => {
    const user = userEvent.setup();
    const onIssueUpdated = vi.fn();
    const issue = makeBaseIssue();

    mockedUpload.mockResolvedValueOnce({
      key: "issues/postponement-evidence/notice.pdf",
      url: "https://cdn.example.com/notice.pdf",
      originalName: "notice.pdf",
      mimeType: "application/pdf",
      size: 512,
    });
    mockedService.requestPostponement.mockResolvedValueOnce({
      ...issue,
      executionDetails: {
        ...issue.executionDetails,
        executionStatus: "POSTPONEMENT_REQUESTED",
      },
    });

    render(
      <ProviderWorkScheduleSection
        issue={issue}
        onIssueUpdated={onIssueUpdated}
      />
    );

    const reqBtn = screen.getByRole("button", { name: /Request Postponement/i });
    expect(reqBtn).not.toBeDisabled();
    await user.click(reqBtn);

    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /Submit Request/i }));
    expect(
      within(dialog).getByText(/at least 10 characters/i)
    ).toBeInTheDocument();
    expect(mockedService.requestPostponement).not.toHaveBeenCalled();

    await user.type(
      within(dialog).getByLabelText(/Postponement Reason/i),
      "Municipal water line maintenance blocks site access."
    );
    await user.click(within(dialog).getByRole("button", { name: /Submit Request/i }));
    expect(
      within(dialog).getByText(/Supporting proof document is required/i)
    ).toBeInTheDocument();

    const fileInput = dialog.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["pdf"], "notice.pdf", { type: "application/pdf" });
    await user.upload(fileInput, file);

    await waitFor(() => {
      expect(within(dialog).getByText("notice.pdf")).toBeInTheDocument();
    });

    await user.click(within(dialog).getByRole("button", { name: /Submit Request/i }));

    await waitFor(() => {
      expect(mockedService.requestPostponement).toHaveBeenCalledWith(
        "issue-100",
        expect.objectContaining({
          reason: "Municipal water line maintenance blocks site access.",
        })
      );
    });
    expect(onIssueUpdated).toHaveBeenCalled();
  });

  it("displays pending postponement state and prevents duplicate requests", () => {
    const issue = makeBaseIssue({
      executionDetails: {
        ...makeBaseIssue().executionDetails,
        executionStatus: "POSTPONEMENT_REQUESTED",
        activePostponementRequest: {
          requestId: "req-1",
          requestedBy: "prov-1",
          requestedAt: "2026-12-14T08:00:00.000Z",
          referencedScheduleStartAt: "2026-12-15T03:30:00.000Z",
          reason: "Road excavation in progress.",
          proofDocument: {
            key: "k1",
            url: "https://example.com/k1.pdf",
            originalName: "k1.pdf",
            mimeType: "application/pdf",
            size: 1000,
          },
          previousExecutionStatus: "UPCOMING",
          status: "PENDING",
        },
      },
    });

    render(
      <ProviderWorkScheduleSection issue={issue} onIssueUpdated={vi.fn()} />
    );

    expect(
      screen.getByText(/Postponement Request Pending Admin Review/i)
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Request Postponement/i })
    ).not.toBeInTheDocument();
  });

  it("allows submitting a future replacement roadmap when POSTPONED", async () => {
    const user = userEvent.setup();
    const onIssueUpdated = vi.fn();
    const issue = makeBaseIssue({
      executionDetails: {
        ...makeBaseIssue().executionDetails,
        executionStatus: "POSTPONED",
        activePostponementRequest: {
          requestId: "req-1",
          requestedBy: "prov-1",
          requestedAt: "2026-12-14T08:00:00.000Z",
          referencedScheduleStartAt: "2026-12-15T03:30:00.000Z",
          reason: "Flooding",
          proofDocument: {
            key: "k1",
            url: "https://example.com/k1.pdf",
            originalName: "k1.pdf",
            mimeType: "application/pdf",
            size: 1000,
          },
          previousExecutionStatus: "UPCOMING",
          status: "APPROVED",
          adminDecisionMessage: "Approved due to flooding.",
        },
      },
    });

    mockedService.rescheduleWork.mockResolvedValueOnce({
      ...issue,
      executionDetails: {
        ...issue.executionDetails,
        executionStatus: "RESCHEDULED",
      },
    });

    render(
      <ProviderWorkScheduleSection
        issue={issue}
        onIssueUpdated={onIssueUpdated}
      />
    );

    expect(screen.getByText(/Approved due to flooding/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Submit New Schedule/i }));

    const dialog = screen.getByRole("dialog");
    const dateInput = within(dialog).getByLabelText(/Replacement Scheduled Date/i);

    await user.clear(dateInput);
    await user.type(dateInput, "2020-01-01");
    await user.click(within(dialog).getByRole("button", { name: /Confirm Replacement Roadmap/i }));
    expect(
      within(dialog).getByText(/must be in the future/i)
    ).toBeInTheDocument();

    await user.clear(dateInput);
    await user.type(dateInput, "2030-06-25");
    await user.click(within(dialog).getByRole("button", { name: /Confirm Replacement Roadmap/i }));

    await waitFor(() => {
      expect(mockedService.rescheduleWork).toHaveBeenCalledWith("issue-100", {
        scheduledDate: "2030-06-25",
        executionRoadmap: [
          expect.objectContaining({ heading: "Site Preparation", startTime: "09:00", endTime: "13:00", order: 0 }),
          expect.objectContaining({ heading: "Final Repair", startTime: "13:00", endTime: "17:00", order: 1 }),
        ],
      });
    });
  });

  it("hides Update completion before scheduled end time and allows completion modal submission after threshold", async () => {
    const user = userEvent.setup();
    const onIssueUpdated = vi.fn();

    const delayedIssue = makeBaseIssue({
      executionDetails: {
        ...makeBaseIssue().executionDetails,
        executionStatus: "DELAYED",
      },
    });

    mockedService.startWork.mockResolvedValueOnce({
      ...delayedIssue,
      executionDetails: {
        ...delayedIssue.executionDetails,
        executionStatus: "ONGOING",
        actualStartedAt: new Date().toISOString(),
      },
    });

    const { rerender } = render(
      <ProviderWorkScheduleSection
        issue={delayedIssue}
        onIssueUpdated={onIssueUpdated}
      />
    );

    await user.click(screen.getByRole("button", { name: /Mark Work as Started/i }));
    const confirmDialog = screen.getByRole("dialog");
    await user.click(
      within(confirmDialog).getByRole("button", { name: /Yes, Mark Work as Started/i })
    );

    await waitFor(() => {
      expect(mockedService.startWork).toHaveBeenCalledWith("issue-100");
    });

    // Ongoing BEFORE scheduled end time (2035-06-20 17:00 IST) -> Update completion hidden
    const futureActiveSchedule = {
      ...makeBaseIssue().executionDetails!.activeSchedule!,
      scheduledDate: "2035-06-20",
      dateKey: "2035-06-20",
      scheduledStartAt: "2035-06-20T03:30:00.000Z",
      scheduledCompletionAt: "2035-06-20T11:30:00.000Z",
    };
    const ongoingBeforeEnd = makeBaseIssue({
      executionDetails: {
        ...makeBaseIssue().executionDetails,
        executionStatus: "ONGOING",
        actualStartedAt: new Date().toISOString(),
        activeSchedule: futureActiveSchedule,
      },
    });

    rerender(
      <ProviderWorkScheduleSection
        issue={ongoingBeforeEnd}
        onIssueUpdated={onIssueUpdated}
      />
    );
    expect(screen.queryByRole("button", { name: /Update completion/i })).not.toBeInTheDocument();

    // Ongoing AFTER scheduled end time (2020-01-10 17:00 IST) -> Update completion visible
    const pastActiveSchedule = {
      ...makeBaseIssue().executionDetails!.activeSchedule!,
      scheduledDate: "2020-01-10",
      dateKey: "2020-01-10",
      scheduledStartAt: "2020-01-10T03:30:00.000Z",
      scheduledCompletionAt: "2020-01-10T11:30:00.000Z",
    };
    const ongoingAfterEnd = makeBaseIssue({
      executionDetails: {
        ...makeBaseIssue().executionDetails,
        executionStatus: "ONGOING",
        actualStartedAt: "2020-01-10T04:00:00.000Z",
        activeSchedule: pastActiveSchedule,
      },
    });

    mockedUpload.mockResolvedValueOnce({
      key: "issues/completion-images/after.jpg",
      url: "https://cdn.example.com/after.jpg",
      originalName: "after.jpg",
      mimeType: "image/jpeg",
      size: 2048,
    });
    mockedService.submitCompletionProof.mockResolvedValueOnce(ongoingAfterEnd);

    rerender(
      <ProviderWorkScheduleSection
        issue={ongoingAfterEnd}
        onIssueUpdated={onIssueUpdated}
      />
    );

    const updateBtn = screen.getByRole("button", { name: /Update completion/i });
    await user.click(updateBtn);

    const dialog = screen.getByRole("dialog");
    await user.type(
      within(dialog).getByLabelText(/Completion Remarks/i),
      "Drain cleared and site sanitized."
    );

    const imgInput = within(dialog)
      .getByText(/Add Photo/i)
      .closest("div")!
      .querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(imgInput, new File(["img"], "after.jpg", { type: "image/jpeg" }));

    await waitFor(() => {
      expect(within(dialog).getByText("after.jpg")).toBeInTheDocument();
    });

    await user.click(
      within(dialog).getByRole("button", { name: /Submit Completion for Review/i })
    );
    await waitFor(() => {
      expect(mockedService.submitCompletionProof).toHaveBeenCalledWith(
        "issue-100",
        {
          proofs: [expect.objectContaining({ key: "issues/completion-images/after.jpg" })],
          description: "Drain cleared and site sanitized.",
        }
      );
    });
  });

  it("allows NGO_OWN_FUNDING provider in PLANNED without active schedule to set expected start date and submits completion without wallet credit copy", async () => {
    const user = userEvent.setup();
    const onIssueUpdated = vi.fn();

    const ngoUnscheduledIssue = makeBaseIssue({
      fundingSnapshot: {
        fundingType: "NGO_OWN_FUNDING",
        providerBudgetPaise: 0,
        providerBudgetRupees: 0,
        platformFeeRatePercent: 5,
        platformFeePaise: 0,
        platformFeeRupees: 0,
        fundingTargetPaise: 0,
        fundingTargetRupees: 0,
        amountRaisedPaise: 0,
        amountRaisedRupees: 0,
        selectedProposalId: "prop-1",
        selectedAt: "2026-12-01T10:00:00.000Z",
      },
      executionDetails: {
        plannedAt: "2026-12-05T10:00:00.000Z",
        executionStatus: "UPCOMING",
      },
    });

    const futureDateStr = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const ngoScheduledIssue = makeBaseIssue({
      ...ngoUnscheduledIssue,
      executionDetails: {
        ...ngoUnscheduledIssue.executionDetails,
        expectedStartDate: futureDateStr,
        activeSchedule: {
          version: 1,
          scheduledStartAt: `${futureDateStr}T03:30:00.000Z`,
          scheduledCompletionAt: `${futureDateStr}T07:30:00.000Z`,
          scheduledDate: futureDateStr,
          dateKey: futureDateStr,
          timeOfDay: "09:00",
          completionTimeOfDay: "13:00",
          timezone: "Asia/Kolkata",
          executionRoadmap: [
            {
              heading: "NGO Clean",
              description: "Cleanup site",
              startTime: "09:00",
              endTime: "13:00",
              order: 0,
            },
          ],
          source: "ORIGINAL_PROPOSAL",
          setAt: "2026-12-06T10:00:00.000Z",
        },
      },
    });

    mockedService.submitExpectedStartDate.mockResolvedValueOnce(ngoScheduledIssue);

    const { rerender } = render(
      <ProviderWorkScheduleSection
        issue={ngoUnscheduledIssue}
        onIssueUpdated={onIssueUpdated}
      />
    );

    const setDateBtn = screen.getByRole("button", { name: /Set Expected Start Date/i });
    await user.click(setDateBtn);

    const dialog = screen.getByRole("dialog");
    const dateInput = within(dialog).getByLabelText(/Expected Start Date/i);
    await user.type(dateInput, futureDateStr);
    await user.click(within(dialog).getByRole("button", { name: /Submit Date/i }));

    await waitFor(() => {
      expect(mockedService.submitExpectedStartDate).toHaveBeenCalledWith(
        "issue-100",
        futureDateStr
      );
      expect(onIssueUpdated).toHaveBeenCalledWith(ngoScheduledIssue);
    });

    // Ongoing past completion for NGO -> completion modal does not mention wallet final completion release
    const pastNgoOngoing = makeBaseIssue({
      ...ngoUnscheduledIssue,
      executionDetails: {
        executionStatus: "ONGOING",
        actualStartedAt: "2020-01-10T04:00:00.000Z",
        activeSchedule: {
          ...ngoScheduledIssue.executionDetails!.activeSchedule!,
          scheduledDate: "2020-01-10",
          dateKey: "2020-01-10",
          scheduledStartAt: "2020-01-10T03:30:00.000Z",
          scheduledCompletionAt: "2020-01-10T11:30:00.000Z",
        },
      },
    });
    rerender(
      <ProviderWorkScheduleSection
        issue={pastNgoOngoing}
        onIssueUpdated={onIssueUpdated}
      />
    );
    await user.click(screen.getByRole("button", { name: /Update completion/i }));
    const compDialog = screen.getByRole("dialog");
    expect(within(compDialog).queryByText(/final completion release/i)).not.toBeInTheDocument();
  });
});
