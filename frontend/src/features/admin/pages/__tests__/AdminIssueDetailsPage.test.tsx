import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AdminIssueDetailsPage } from "../AdminIssueDetailsPage";
import { getIssueById } from "../../../issues/services/issueService";
import { adminExecutionService } from "../../services/adminExecutionService";
import { getIssueAIAnalysis } from "../../services/adminAIService";
import type { Issue } from "../../../issues/types/issue";

vi.mock("react-hot-toast", () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("../../components", () => ({
  ConfirmationModal: ({
    isOpen,
    title,
    message,
    confirmLabel,
    onConfirm,
    onClose,
  }: {
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
    onClose: () => void;
  }) =>
    isOpen ? (
      <div role="dialog" aria-label={title}>
        <h3>{title}</h3>
        <p>{message}</p>
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button type="button" onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    ) : null,
  RejectReasonModal: () => null,
  AdminLoadingState: ({ message }: { message: string }) => <div>{message}</div>,
  AdminErrorState: ({ message }: { message: string }) => <div>{message}</div>,
  JanAICommunityAnalysisCard: () => null,
}));

vi.mock("../../components/IssueLocationPreviewMap", () => ({
  IssueLocationPreviewMap: () => <div data-testid="map-preview" />,
}));

vi.mock("../../../issues/services/issueService", () => ({
  getIssueById: vi.fn(),
}));

vi.mock("../../services/adminAIService", () => ({
  getIssueAIAnalysis: vi.fn(),
  triggerIssueAIAnalysis: vi.fn(),
}));

vi.mock("../../services/adminExecutionService", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../services/adminExecutionService")>();
  return {
    ...actual,
    adminExecutionService: {
      ...actual.adminExecutionService,
      reviewCompletion: vi.fn(),
      reviewPostponement: vi.fn(),
    },
  };
});

const mockedGetIssueById = vi.mocked(getIssueById);
const mockedGetAIAnalysis = vi.mocked(getIssueAIAnalysis);
const mockedExecService = vi.mocked(adminExecutionService);

const sampleAdminIssue: Issue = {
  id: "issue-300",
  createdBy: "citizen-1",
  title: "Broken Footpath Slab",
  description: "Repair dangerous broken slab.",
  category: "cat-1",
  categoryName: "Roads",
  images: [],
  visibility: "PUBLIC",
  location: {
    address: "18 Brigade Road",
    city: "Bengaluru",
    coordinates: { latitude: 12.97, longitude: 77.6 },
  },
  status: "PLANNED",
  fundingSnapshot: {
    fundingType: "COMMUNITY_FUNDING",
    providerBudgetPaise: 1450000,
    providerBudgetRupees: 14500,
    platformFeeRatePercent: 5,
    platformFeePaise: 72500,
    platformFeeRupees: 725,
    fundingTargetPaise: 1522500,
    fundingTargetRupees: 15225,
    amountRaisedPaise: 1522500,
    amountRaisedRupees: 15225,
    operationalSupportPercent: 20,
    finalReleasePercent: 80,
    operationalSupportPaise: 290000,
    operationalSupportRupees: 2900,
    finalReleasePaise: 1160000,
    finalReleaseRupees: 11600,
    operationalSupportReleasedAt: "2026-12-10T10:00:00.000Z",
    selectedProposalId: "prop-300",
    selectedAt: "2026-12-01T10:00:00.000Z",
  },
  executionDetails: {
    executionStatus: "ONGOING",
    actualStartedAt: "2026-12-12T04:30:00.000Z",
    completionStatus: "PENDING",
    completionSubmittedAt: "2026-12-12T12:15:00.000Z",
    completionDescription: "Replaced all damaged footpath concrete slabs and cured.",
    completionProofs: [
      {
        key: "issues/completion-images/slab-after.jpg",
        url: "https://cdn.example.com/slab-after.jpg",
        mimeType: "image/jpeg",
        size: 3000,
        originalName: "slab-after.jpg",
      },
    ],
    completionReviewHistory: [
      {
        status: "PENDING",
        description: "Replaced all damaged footpath concrete slabs and cured.",
        proofCount: 1,
        submittedAt: "2026-12-12T12:15:00.000Z",
        submittedBy: "provider-1",
      },
    ],
    originalSchedule: {
      version: 1,
      scheduledStartAt: "2026-12-11T03:30:00.000Z",
      scheduledCompletionAt: "2026-12-11T08:30:00.000Z",
      scheduledDate: "2026-12-11",
      dateKey: "2026-12-11",
      timeOfDay: "09:00",
      completionTimeOfDay: "14:00",
      timezone: "Asia/Kolkata",
      executionRoadmap: [
        {
          heading: "Original Slab Work",
          description: "Pour concrete",
          startTime: "09:00",
          endTime: "14:00",
          order: 0,
        },
      ],
      source: "ORIGINAL_PROPOSAL",
      setAt: "2026-12-10T10:00:00.000Z",
    },
    activeSchedule: {
      version: 2,
      scheduledStartAt: "2026-12-12T04:30:00.000Z",
      scheduledCompletionAt: "2026-12-12T12:00:00.000Z",
      scheduledDate: "2026-12-12",
      dateKey: "2026-12-12",
      timeOfDay: "10:00",
      completionTimeOfDay: "17:30",
      timezone: "Asia/Kolkata",
      executionRoadmap: [
        {
          heading: "Active Slab Cure & Finish",
          description: "Finish and clean slab",
          startTime: "10:00",
          endTime: "17:30",
          order: 0,
        },
      ],
      source: "PROVIDER_RESCHEDULE",
      setAt: "2026-12-11T10:00:00.000Z",
    },
  },
};

describe("AdminIssueDetailsPage completion proof review", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedGetAIAnalysis.mockRejectedValue(new Error("none"));
  });

  it("displays original and active roadmaps, remarks, proofs, release amount in confirmation modal, and resolves on approval", async () => {
    const user = userEvent.setup();
    mockedGetIssueById.mockResolvedValueOnce({
      success: true,
      issue: sampleAdminIssue,
    });
    mockedExecService.reviewCompletion.mockResolvedValueOnce({
      ...sampleAdminIssue,
      status: "RESOLVED",
      executionDetails: {
        ...sampleAdminIssue.executionDetails,
        executionStatus: undefined,
        completionStatus: "APPROVED",
      },
    });

    render(
      <MemoryRouter initialEntries={["/admin/issues/issue-300"]}>
        <Routes>
          <Route path="/admin/issues/:issueId" element={<AdminIssueDetailsPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Completion Proof Review/i)).toBeInTheDocument();
    });

    expect(screen.getByText(/Original Slab Work/i)).toBeInTheDocument();
    expect(screen.getByText(/Active Slab Cure & Finish/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Replaced all damaged footpath concrete slabs and cured/i)
    ).toBeInTheDocument();
    expect(screen.getByAltText("Completion proof 1")).toHaveAttribute(
      "src",
      "https://cdn.example.com/slab-after.jpg"
    );
    expect(screen.getAllByText(/₹11,600/).length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole("button", { name: /Approve Completion/i }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/₹11,600/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: /Confirm Approval/i }));
    await waitFor(() => {
      expect(mockedExecService.reviewCompletion).toHaveBeenCalledWith("issue-300", "APPROVE");
    });
  });

  it("renders NGO_OWN_FUNDING postponement review controls and displays NGO Self-Funded instead of wallet release amount", async () => {
    const user = userEvent.setup();

    const ngoPostponementIssue: Issue = {
      ...sampleAdminIssue,
      id: "issue-ngo-301",
      title: "NGO Community Lake Restoration",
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
        selectedProposalId: "prop-ngo-301",
        selectedAt: "2026-12-01T10:00:00.000Z",
      },
      executionDetails: {
        ...sampleAdminIssue.executionDetails,
        executionStatus: "POSTPONEMENT_REQUESTED",
        completionStatus: "PENDING",
        activePostponementRequest: {
          requestId: "req-ngo-1",
          requestedBy: "provider-1",
          requestedAt: "2026-12-11T10:00:00.000Z",
          referencedScheduleStartAt: "2026-12-12T04:30:00.000Z",
          reason: "Heavy monsoon alert across ward.",
          proofDocument: {
            key: "issues/postponement-evidence/weather.pdf",
            url: "https://cdn.example.com/weather.pdf",
            mimeType: "application/pdf",
            size: 1024,
            originalName: "weather.pdf",
          },
          previousExecutionStatus: "UPCOMING",
          status: "PENDING",
        },
      },
    };

    const approvedIssue: Issue = {
      ...ngoPostponementIssue,
      executionDetails: {
        ...ngoPostponementIssue.executionDetails,
        executionStatus: "POSTPONED",
        activePostponementRequest: {
          ...ngoPostponementIssue.executionDetails!.activePostponementRequest!,
          status: "APPROVED",
          adminDecisionMessage: "Approved due to monsoon warning.",
        },
      },
    };

    mockedGetIssueById
      .mockResolvedValueOnce({ success: true, issue: ngoPostponementIssue })
      .mockResolvedValueOnce({ success: true, issue: approvedIssue });
    mockedExecService.reviewPostponement.mockResolvedValueOnce(approvedIssue);

    render(
      <MemoryRouter initialEntries={["/admin/issues/issue-ngo-301"]}>
        <Routes>
          <Route path="/admin/issues/:issueId" element={<AdminIssueDetailsPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Execution Schedule & Postponement Oversight/i)).toBeInTheDocument();
    });

    expect(screen.getByText(/Heavy monsoon alert across ward/i)).toBeInTheDocument();
    expect(screen.getByText(/NGO Self-Funded/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Approve Postponement/i }));
    const modal = screen.getByRole("dialog");
    await user.type(
      within(modal).getByRole("textbox"),
      "Approved due to monsoon warning."
    );
    await user.click(within(modal).getByRole("button", { name: /Confirm Approval/i }));

    await waitFor(() => {
      expect(mockedExecService.reviewPostponement).toHaveBeenCalledWith(
        "issue-ngo-301",
        "APPROVE",
        "Approved due to monsoon warning."
      );
    });
  });
});
