import type { ReactNode } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ProviderIssueDetailsPage } from "../ProviderIssueDetailsPage";
import { getProviderIssueDetails } from "../../services/providerService";
import { providerExecutionService } from "../../services/providerExecutionService";
import { uploadFile } from "../../../../services/uploadService";
import type { ProviderIssueDetail } from "../../types/providerTypes";

vi.mock("react-hot-toast", () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("../../components/workspace/ProviderLayout", () => ({
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock("../../components/SimilarIssuesSection", () => ({
  SimilarIssuesSection: () => null,
}));

vi.mock("../../../admin/components/IssueLocationPreviewMap", () => ({
  IssueLocationPreviewMap: () => <div data-testid="map-preview" />,
}));

vi.mock("../../services/providerService", () => ({
  getProviderIssueDetails: vi.fn(),
}));

vi.mock("../../services/providerExecutionService", () => ({
  providerExecutionService: {
    requestPostponement: vi.fn(),
    rescheduleWork: vi.fn(),
    startWork: vi.fn(),
    submitCompletionProof: vi.fn(),
  },
}));

vi.mock("../../../../services/uploadService", () => ({
  uploadFile: vi.fn(),
}));

const mockedGetDetails = vi.mocked(getProviderIssueDetails);
const mockedExecService = vi.mocked(providerExecutionService);
const mockedUpload = vi.mocked(uploadFile);

function makeProviderIssueDetail(overrides?: Partial<ProviderIssueDetail>): ProviderIssueDetail {
  return {
    id: "issue-200",
    createdBy: "citizen-1",
    title: "Canal De-silting Project",
    description: "Clear urban drainage canal.",
    category: "cat-1",
    categoryName: "Drainage",
    images: [],
    visibility: "PUBLIC",
    location: {
      address: "Ward 7 Canal",
      city: "Bengaluru",
      coordinates: { latitude: 12.97, longitude: 77.59 },
    },
    status: "PLANNED",
    isSelectedProvider: true,
    hasSubmittedProposal: true,
    proposalCount: 1,
    selectedProposal: {
      id: "prop-200",
      estimatedTeamSize: 4,
      estimatedDurationHours: 6,
      fundingType: "COMMUNITY_FUNDING",
      budgetItems: [{ heading: "Equipment", amountPaise: 500000, amountRupees: 5000 }],
      totalBudgetPaise: 500000,
      totalBudgetRupees: 5000,
      executionRoadmap: [
        {
          heading: "Site Clearance",
          description: "Initial site prep",
          startTime: "09:00",
          endTime: "11:00",
          order: 0,
        },
      ],
      submittedAt: "2026-12-01T10:00:00.000Z",
    },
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
      operationalSupportPercent: 20,
      finalReleasePercent: 80,
      operationalSupportPaise: 100000,
      operationalSupportRupees: 1000,
      finalReleasePaise: 400000,
      finalReleaseRupees: 4000,
      operationalSupportReleasedAt: "2026-12-10T10:00:00.000Z",
      selectedProposalId: "prop-200",
      selectedAt: "2026-12-01T10:00:00.000Z",
    },
    executionDetails: {
      executionStatus: "ONGOING",
      actualStartedAt: "2026-12-11T04:00:00.000Z",
      originalSchedule: {
        version: 1,
        scheduledStartAt: "2020-01-10T03:30:00.000Z",
        scheduledCompletionAt: "2020-01-10T05:30:00.000Z",
        scheduledDate: "2020-01-10",
        dateKey: "2020-01-10",
        timeOfDay: "09:00",
        completionTimeOfDay: "11:00",
        timezone: "Asia/Kolkata",
        executionRoadmap: [
          {
            heading: "Site Clearance",
            description: "Initial site prep",
            startTime: "09:00",
            endTime: "11:00",
            order: 0,
          },
        ],
        source: "ORIGINAL_PROPOSAL",
        setAt: "2020-01-01T10:00:00.000Z",
      },
      // Rescheduled active roadmap ends far in the future (2035-06-20 17:30 IST) -> controls threshold
      activeSchedule: {
        version: 2,
        scheduledStartAt: "2035-06-20T04:30:00.000Z",
        scheduledCompletionAt: "2035-06-20T12:00:00.000Z",
        scheduledDate: "2035-06-20",
        dateKey: "2035-06-20",
        timeOfDay: "10:00",
        completionTimeOfDay: "17:30",
        timezone: "Asia/Kolkata",
        executionRoadmap: [
          {
            heading: "Rescheduled Excavation",
            description: "Clear silt",
            startTime: "10:00",
            endTime: "13:00",
            order: 0,
          },
          {
            heading: "Final Inspection",
            description: "Verify drainage",
            startTime: "13:00",
            endTime: "17:30",
            order: 1,
          },
        ],
        source: "PROVIDER_RESCHEDULE",
        setAt: "2026-12-12T10:00:00.000Z",
      },
    },
    ...overrides,
  };
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/provider/issues/issue-200"]}>
      <Routes>
        <Route path="/provider/issues/:issueId" element={<ProviderIssueDetailsPage />} />
      </Routes>
    </MemoryRouter>
  );
}

describe("ProviderIssueDetailsPage execution modal & completion eligibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("hides Update completion before active rescheduled roadmap endTime even if original schedule has passed, and renders Execution Schedule inside a modal", async () => {
    const user = userEvent.setup();
    mockedGetDetails.mockResolvedValueOnce({
      success: true,
      issue: makeProviderIssueDetail(),
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByText("Canal De-silting Project")).toBeInTheDocument();
    });

    // Update completion is hidden because active rescheduled roadmap endTime is in 2035
    expect(screen.queryByRole("button", { name: /Update completion/i })).not.toBeInTheDocument();

    // Execution Schedule & Work Actions is NOT inline on page until modal trigger clicked
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Execution Schedule & Actions/i }));
    const modal = screen.getByRole("dialog");
    expect(within(modal).getByText(/Rescheduled Excavation/i)).toBeInTheDocument();
    expect(within(modal).getByText(/Scheduled Completion Time/i)).toBeInTheDocument();
  });

  it("shows Update completion at/after active roadmap completion time and submits proof + description via modal", async () => {
    const user = userEvent.setup();
    const eligibleIssue = makeProviderIssueDetail({
      executionDetails: {
        ...makeProviderIssueDetail().executionDetails,
        activeSchedule: {
          ...makeProviderIssueDetail().executionDetails!.activeSchedule!,
          scheduledDate: "2020-02-10",
          dateKey: "2020-02-10",
          scheduledStartAt: "2020-02-10T04:30:00.000Z",
          scheduledCompletionAt: "2020-02-10T12:00:00.000Z",
        },
      },
    });

    mockedGetDetails.mockResolvedValueOnce({
      success: true,
      issue: eligibleIssue,
    });
    mockedUpload.mockResolvedValueOnce({
      key: "issues/completion-images/canal-done.jpg",
      url: "https://cdn.example.com/canal-done.jpg",
      originalName: "canal-done.jpg",
      mimeType: "image/jpeg",
      size: 1024,
    });
    mockedExecService.submitCompletionProof.mockResolvedValueOnce({
      ...eligibleIssue,
      executionDetails: {
        ...eligibleIssue.executionDetails,
        completionStatus: "PENDING",
      },
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Update completion/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Update completion/i }));

    const dialog = screen.getByRole("dialog");
    await user.type(
      within(dialog).getByLabelText(/Completion Remarks/i),
      "Completed silt clearance."
    );
    const fileInput = dialog.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(fileInput, new File(["img"], "canal-done.jpg", { type: "image/jpeg" }));

    await waitFor(() => {
      expect(within(dialog).getByText("canal-done.jpg")).toBeInTheDocument();
    });

    await user.click(
      within(dialog).getByRole("button", { name: /Submit Completion for Review/i })
    );

    await waitFor(() => {
      expect(mockedExecService.submitCompletionProof).toHaveBeenCalledWith("issue-200", {
        proofs: [expect.objectContaining({ key: "issues/completion-images/canal-done.jpg" })],
        description: "Completed silt clearance.",
      });
    });

    expect(screen.getByText(/Completion Pending Review/i)).toBeInTheDocument();
  });

  it("displays RESOLVED precedence over stale execution statuses", async () => {
    mockedGetDetails.mockResolvedValueOnce({
      success: true,
      issue: makeProviderIssueDetail({
        status: "RESOLVED",
        executionDetails: {
          ...makeProviderIssueDetail().executionDetails,
          executionStatus: undefined,
          completionStatus: "APPROVED",
        },
      }),
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByText(/Work Completed & Resolved/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /Update completion/i })).not.toBeInTheDocument();
  });
});
