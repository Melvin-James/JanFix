import type { ReactNode } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ProviderProposalSubmissionPage } from "../ProviderProposalSubmissionPage";
import { proposalFormSchema } from "../../validations/proposalValidationSchema";
import * as providerProposalService from "../../services/providerProposalService";
import * as providerService from "../../services/providerService";
import { useAuthStore } from "../../../../store/authStore";
import type { ProviderIssueDetail } from "../../types/providerTypes";
import type { Proposal } from "../../types/proposalTypes";

vi.mock("../../components/workspace/ProviderLayout", () => ({
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock("../../services/providerService", () => ({
  getProviderIssueDetails: vi.fn(),
}));

vi.mock("../../services/providerProposalService", () => ({
  submitProposal: vi.fn(),
  getMyProposal: vi.fn(),
  updateProposal: vi.fn(),
  withdrawProposal: vi.fn(),
}));

const mockedGetIssueDetails = vi.mocked(providerService.getProviderIssueDetails);
const mockedGetMyProposal = vi.mocked(providerProposalService.getMyProposal);
const mockedSubmitProposal = vi.mocked(providerProposalService.submitProposal);
const mockedUpdateProposal = vi.mocked(providerProposalService.updateProposal);

const sampleIssue: ProviderIssueDetail = {
  id: "issue-1",
  createdBy: "citizen-1",
  title: "Community Park Pond Restoration",
  description: "Remove silt and restore stone walkway around the pond.",
  category: "cat-1",
  categoryName: "Sanitation",
  images: [],
  visibility: "PUBLIC",
  location: {
    address: "Park Road",
    locality: "Kochi",
    city: "Kochi",
    coordinates: { latitude: 9.9312, longitude: 76.2673 },
  },
  status: "VERIFIED",
  reporterName: "Asha Citizen",
  proposalOpenedAt: new Date(Date.now() - 86400000).toISOString(),
  proposalDeadlineAt: new Date(Date.now() + 3 * 86400000).toISOString(),
  proposalWindowStatus: "OPEN",
  hasSubmittedProposal: false,
  proposalCount: 0,
  createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
};

function setLoggedInProvider(providerType: "NGO" | "INDIVIDUAL") {
  useAuthStore.setState({
    user: {
      id: "prov-1",
      fullName: providerType === "NGO" ? "Green Hope NGO" : "Ravi Contractor",
      email: "provider@example.com",
      roles: ["USER", "SERVICE_PROVIDER"],
      activeMode: "SERVICE_PROVIDER",
      isVerified: true,
      providerProfile: {
        identity: {
          providerType,
          providerName: providerType === "NGO" ? "Green Hope NGO" : "Ravi Services",
          responsiblePersonName: "Meera Nair",
          address: "MG Road, Kochi",
          phone: "9876543210",
        },
        status: {
          applicationStatus: "APPROVED",
          providerStatus: "ACTIVE",
          submittedAt: new Date(Date.now() - 10 * 86400000).toISOString(),
        },
        documents: {
          identityProof: {
            key: "id-proof-key",
            url: "https://example.com/id.pdf",
            originalName: "id.pdf",
            mimeType: "application/pdf",
            size: 1024,
          },
        },
        workPreferences: {
          categoriesWillingToWork: ["cat-1"],
        },
      },
    },
    activeMode: "SERVICE_PROVIDER",
    isAuthLoading: false,
  });
}

function makeSubmittedProposalResponse(
  overrides: Partial<Proposal> = {}
): Proposal {
  return {
    id: "prop-1",
    issueId: "issue-1",
    providerId: "prov-1",
    providerType: "NGO",
    status: "SUBMITTED",
    fundingType: "NGO_OWN_FUNDING",
    issueSnapshot: {
      title: sampleIssue.title,
      description: sampleIssue.description,
    },
    estimatedTeamSize: 1,
    estimatedDurationHours: 4,
    budgetItems: [],
    totalBudgetPaise: 0,
    totalBudgetRupees: 0,
    executionRoadmap: [
      {
        heading: "Cleanup Phase",
        description: "Clear debris from pond edge",
        startTime: "08:00",
        endTime: "12:00",
        order: 0,
      },
    ],
    ngoDetails: {
      requiresFunding: false,
      participationMode: "TEAM_ONLY",
      requiresCommunityChat: false,
    },
    submittedAt: new Date().toISOString(),
    ...overrides,
  };
}

async function addRoadmapActivity(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /Add Roadmap Activity/i }));
  await user.type(screen.getByPlaceholderText(/Site preparation, Pipe replacement/i), "Cleanup Phase");
  await user.type(
    screen.getByPlaceholderText(/Describe what specific tasks will be performed/i),
    "Clear debris from pond edge"
  );
  await user.click(screen.getByRole("button", { name: /^Save Activity$/i }));
}

function renderProposalPage() {
  return render(
    <MemoryRouter initialEntries={["/provider/issues/issue-1/proposal"]}>
      <Routes>
        <Route
          path="/provider/issues/:issueId/proposal"
          element={<ProviderProposalSubmissionPage />}
        />
      </Routes>
    </MemoryRouter>
  );
}

describe("proposalFormSchema conditional NGO validation", () => {
  const validRoadmap = [
    {
      heading: "Site Prep",
      description: "Prepare equipment and clear area",
      startTime: "08:00",
      endTime: "11:00",
    },
  ];

  it("allows Self-Funded by NGO with empty budgetItems OR with budgetItems", () => {
    const noBudget = proposalFormSchema.safeParse({
      isNgo: true,
      requiresFunding: false,
      participationMode: "TEAM_ONLY",
      requiresCommunityChat: false,
      estimatedTeamSize: 3,
      estimatedDurationHours: 4,
      budgetItems: [],
      executionRoadmap: validRoadmap,
    });
    expect(noBudget.success).toBe(true);

    const withBudget = proposalFormSchema.safeParse({
      isNgo: true,
      requiresFunding: false,
      participationMode: "TEAM_ONLY",
      requiresCommunityChat: false,
      estimatedTeamSize: 3,
      estimatedDurationHours: 4,
      budgetItems: [{ heading: "Tools", amountRupees: 500 }],
      executionRoadmap: validRoadmap,
    });
    expect(withBudget.success).toBe(true);
  });

  it("still requires budgetItems for JanFix-funded NGO and non-NGO providers", () => {
    const ngoFundedNoBudget = proposalFormSchema.safeParse({
      isNgo: true,
      requiresFunding: true,
      participationMode: "TEAM_ONLY",
      requiresCommunityChat: false,
      estimatedTeamSize: 3,
      estimatedDurationHours: 4,
      budgetItems: [],
      executionRoadmap: validRoadmap,
    });
    expect(ngoFundedNoBudget.success).toBe(false);
    expect(ngoFundedNoBudget.error?.issues[0]?.message).toBe(
      "At least one budget item is required"
    );

    const individualNoBudget = proposalFormSchema.safeParse({
      isNgo: false,
      estimatedTeamSize: 2,
      estimatedDurationHours: 4,
      budgetItems: [],
      executionRoadmap: validRoadmap,
    });
    expect(individualNoBudget.success).toBe(false);
    expect(individualNoBudget.error?.issues[0]?.message).toBe(
      "At least one budget item is required"
    );
  });

  it("validates TEAM_ONLY even if expectedParticipants is undefined or NaN, while requiring it for OPEN_COMMUNITY", () => {
    const teamOnlyWithNaN = proposalFormSchema.safeParse({
      isNgo: true,
      requiresFunding: false,
      participationMode: "TEAM_ONLY",
      expectedParticipants: Number.NaN,
      requiresCommunityChat: false,
      estimatedTeamSize: 2,
      estimatedDurationHours: 4,
      budgetItems: [],
      executionRoadmap: validRoadmap,
    });
    expect(teamOnlyWithNaN.success).toBe(true);

    const openCommunityMissing = proposalFormSchema.safeParse({
      isNgo: true,
      requiresFunding: false,
      participationMode: "OPEN_COMMUNITY",
      expectedParticipants: Number.NaN,
      requiresCommunityChat: true,
      estimatedTeamSize: 2,
      estimatedDurationHours: 4,
      budgetItems: [],
      executionRoadmap: validRoadmap,
    });
    expect(openCommunityMissing.success).toBe(false);
    expect(openCommunityMissing.error?.issues[0]?.path).toContain("expectedParticipants");
  });
});

describe("ProviderProposalSubmissionPage NGO Proposal Submission Flows", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setLoggedInProvider("NGO");
    mockedGetIssueDetails.mockResolvedValue({ success: true, issue: sampleIssue });
    mockedGetMyProposal.mockResolvedValue(null);
  });

  it("1 & 5: submits Self-Funded by NGO + Team Only without any budget items", async () => {
    mockedSubmitProposal.mockResolvedValueOnce({
      success: true,
      proposal: makeSubmittedProposalResponse(),
    });
    const user = userEvent.setup();
    renderProposalPage();

    await waitFor(() => {
      expect(screen.getByText(sampleIssue.title)).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /No, Self-Funded by NGO/i }));
    expect(screen.getByText("NGO Self-Funding Active")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Team Only/i }));
    await addRoadmapActivity(user);

    await user.click(screen.getByRole("button", { name: /Submit Proposal/i }));
    await user.click(screen.getByRole("button", { name: /Confirm Submission/i }));

    await waitFor(() => {
      expect(mockedSubmitProposal).toHaveBeenCalledTimes(1);
    });

    expect(mockedSubmitProposal).toHaveBeenCalledWith(
      "issue-1",
      expect.objectContaining({
        fundingType: "NGO_OWN_FUNDING",
        budgetItems: [],
        ngoDetails: {
          requiresFunding: false,
          participationMode: "TEAM_ONLY",
          expectedParticipants: undefined,
          requiresCommunityChat: false,
        },
      })
    );
    expect(screen.getByText("Proposal submitted successfully!")).toBeInTheDocument();
  });

  it("2 & 5b: allows Self-Funded by NGO after adding budget items and allows switching from OPEN_COMMUNITY back to TEAM_ONLY", async () => {
    mockedSubmitProposal.mockResolvedValueOnce({
      success: true,
      proposal: makeSubmittedProposalResponse(),
    });
    const user = userEvent.setup();
    renderProposalPage();

    await waitFor(() => {
      expect(screen.getByText(sampleIssue.title)).toBeInTheDocument();
    });

    // Add a budget item while JanFix Funding is selected
    await user.click(screen.getByRole("button", { name: /Yes, JanFix Funding Requested/i }));
    await user.click(screen.getByRole("button", { name: /Add Budget Item/i }));
    await user.type(screen.getByPlaceholderText(/Raw materials, Equipment rental/i), "Safety Cones");
    await user.type(screen.getByPlaceholderText("0.00"), "800");
    await user.click(screen.getByRole("button", { name: /^Save Item$/i }));

    // Switch to Self-Funded by NGO
    await user.click(screen.getByRole("button", { name: /No, Self-Funded by NGO/i }));
    expect(screen.getByText("NGO Self-Funding Active")).toBeInTheDocument();

    // Toggle Open for Community Participation, touch/clear capacity, then switch back to Team Only
    await user.click(screen.getByRole("button", { name: /Open for Community Participation/i }));
    const capacityInput = screen.getByPlaceholderText("e.g. 15");
    await user.type(capacityInput, "10");
    await user.clear(capacityInput);
    await user.click(screen.getByRole("button", { name: /Team Only/i }));

    await addRoadmapActivity(user);

    await user.click(screen.getByRole("button", { name: /Submit Proposal/i }));
    await user.click(screen.getByRole("button", { name: /Confirm Submission/i }));

    await waitFor(() => {
      expect(mockedSubmitProposal).toHaveBeenCalledTimes(1);
    });
    expect(mockedSubmitProposal).toHaveBeenCalledWith(
      "issue-1",
      expect.objectContaining({
        fundingType: "NGO_OWN_FUNDING",
        budgetItems: [],
        ngoDetails: expect.objectContaining({
          requiresFunding: false,
          participationMode: "TEAM_ONLY",
          expectedParticipants: undefined,
        }),
      })
    );
  });

  it("3 & 4: enforces budget item validation for JanFix Funding Requested and submits once a valid budget item is added", async () => {
    mockedSubmitProposal.mockResolvedValueOnce({
      success: true,
      proposal: makeSubmittedProposalResponse({
        fundingType: "COMMUNITY_FUNDING",
        totalBudgetPaise: 150000,
        totalBudgetRupees: 1500,
      }),
    });
    const user = userEvent.setup();
    renderProposalPage();

    await waitFor(() => {
      expect(screen.getByText(sampleIssue.title)).toBeInTheDocument();
    });

    await addRoadmapActivity(user);
    await user.click(screen.getByRole("button", { name: /Yes, JanFix Funding Requested/i }));

    // Attempt submit without budget items -> validation error must block submission
    await user.click(screen.getByRole("button", { name: /Submit Proposal/i }));
    await waitFor(() => {
      expect(screen.getByText("At least one budget item is required")).toBeInTheDocument();
    });
    expect(mockedSubmitProposal).not.toHaveBeenCalled();

    // Add valid budget item and submit successfully
    await user.click(screen.getByRole("button", { name: /Add Budget Item/i }));
    await user.type(screen.getByPlaceholderText(/Raw materials, Equipment rental/i), "Cement & Tools");
    await user.type(screen.getByPlaceholderText("0.00"), "1500");
    await user.click(screen.getByRole("button", { name: /^Save Item$/i }));

    await user.click(screen.getByRole("button", { name: /Submit Proposal/i }));
    await user.click(screen.getByRole("button", { name: /Confirm Submission/i }));

    await waitFor(() => {
      expect(mockedSubmitProposal).toHaveBeenCalledWith(
        "issue-1",
        expect.objectContaining({
          fundingType: "COMMUNITY_FUNDING",
          budgetItems: [
            {
              heading: "Cement & Tools",
              amountRupees: 1500,
              amountPaise: 150000,
            },
          ],
        })
      );
    });
  });

  it("6 & 7: Team Only still catches missing required roadmap, and OPEN_COMMUNITY enforces expectedParticipants", async () => {
    mockedSubmitProposal.mockResolvedValueOnce({
      success: true,
      proposal: makeSubmittedProposalResponse({
        ngoDetails: {
          requiresFunding: false,
          participationMode: "OPEN_COMMUNITY",
          expectedParticipants: 25,
          requiresCommunityChat: false,
        },
      }),
    });
    const user = userEvent.setup();
    renderProposalPage();

    await waitFor(() => {
      expect(screen.getByText(sampleIssue.title)).toBeInTheDocument();
    });

    // Team Only without roadmap must trigger roadmap validation error
    await user.click(screen.getByRole("button", { name: /No, Self-Funded by NGO/i }));
    await user.click(screen.getByRole("button", { name: /Team Only/i }));
    await user.click(screen.getByRole("button", { name: /Submit Proposal/i }));

    await waitFor(() => {
      expect(screen.getByText("At least one roadmap item is required")).toBeInTheDocument();
    });
    expect(mockedSubmitProposal).not.toHaveBeenCalled();

    // Add roadmap, switch to OPEN_COMMUNITY without expectedParticipants -> error
    await addRoadmapActivity(user);
    await user.click(screen.getByRole("button", { name: /Open for Community Participation/i }));
    await user.click(screen.getByRole("button", { name: /Submit Proposal/i }));

    await waitFor(() => {
      expect(
        screen.getByText("Expected community participant capacity must be a positive integer")
      ).toBeInTheDocument();
    });
    expect(mockedSubmitProposal).not.toHaveBeenCalled();

    // Provide expectedParticipants = 25 -> succeeds
    await user.type(screen.getByPlaceholderText("e.g. 15"), "25");
    await user.click(screen.getByRole("button", { name: /Submit Proposal/i }));
    await user.click(screen.getByRole("button", { name: /Confirm Submission/i }));

    await waitFor(() => {
      expect(mockedSubmitProposal).toHaveBeenCalledWith(
        "issue-1",
        expect.objectContaining({
          ngoDetails: expect.objectContaining({
            participationMode: "OPEN_COMMUNITY",
            expectedParticipants: 25,
          }),
        })
      );
    });
  });

  it("8: updates an existing Self-Funded + Team Only proposal cleanly", async () => {
    const existing = makeSubmittedProposalResponse();
    mockedGetMyProposal.mockResolvedValueOnce(existing);
    mockedUpdateProposal.mockResolvedValueOnce({
      success: true,
      proposal: { ...existing, estimatedDurationHours: 6 },
    });

    const user = userEvent.setup();
    renderProposalPage();

    await waitFor(() => {
      expect(screen.getByText("You Have an Active Proposal for this Issue")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Update Proposal/i }));
    await user.click(screen.getByRole("button", { name: /Confirm Update/i }));

    await waitFor(() => {
      expect(mockedUpdateProposal).toHaveBeenCalledWith(
        "issue-1",
        expect.objectContaining({
          fundingType: "NGO_OWN_FUNDING",
          budgetItems: [],
          ngoDetails: expect.objectContaining({
            requiresFunding: false,
            participationMode: "TEAM_ONLY",
          }),
        })
      );
    });
    expect(screen.getByText("Proposal updated successfully!")).toBeInTheDocument();
  });
});
