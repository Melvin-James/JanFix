import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import toast from "react-hot-toast";
import { JoinActivitySection } from "../project/JoinActivitySection";
import { RegisterActivityModal } from "../activity/RegisterActivityModal";
import * as issueService from "../../services/issueService";
import { useAuthStore } from "../../../../store/authStore";
import type { Issue, IssueStatus } from "../../types/issue";
import type { AuthUser } from "../../../auth/types/authUser";

vi.mock("react-hot-toast", () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("../../services/issueService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/issueService")>();
  return {
    ...actual,
    getCommunityActivityStatus: vi.fn(),
    registerCommunityActivity: vi.fn(),
  };
});

const mockedGetStatus = vi.mocked(issueService.getCommunityActivityStatus);
const mockedRegisterActivity = vi.mocked(issueService.registerCommunityActivity);
const mockedToast = vi.mocked(toast);

const citizenUser: AuthUser = {
  id: "citizen-1",
  fullName: "Meera Nair",
  email: "meera@janfix.test",
  roles: ["USER"],
  isVerified: true,
  activeMode: "USER",
  phoneNumber: "",
};

function makeCommunityIssue(status: IssueStatus, overrides: Partial<Issue> = {}): Issue {
  return {
    id: "act-1",
    createdBy: "reporter-1",
    title: "Storm Drain Rejuvenation Drive",
    description: "Community volunteer initiative",
    category: "cat-1",
    categoryName: "Drainage",
    images: [],
    visibility: "PUBLIC",
    location: {
      address: "MG Road, Kochi",
      coordinates: { latitude: 9.97, longitude: 76.28 },
    },
    status,
    isCommunityIssue: true,
    communityParticipantCount: 3,
    selectedProposal: {
      id: "prop-1",
      estimatedTeamSize: 5,
      estimatedDurationHours: 6,
      fundingType: "COMMUNITY_FUNDING",
      budgetItems: [],
      totalBudgetPaise: 250000,
      totalBudgetRupees: 2500,
      executionRoadmap: [],
      ngoDetails: {
        requiresFunding: true,
        participationMode: "OPEN_COMMUNITY",
        expectedParticipants: 10,
        requiresCommunityChat: true,
      },
      submittedAt: "2026-06-01T00:00:00.000Z",
    },
    ...overrides,
  };
}

describe("Community Activity Registration Lifecycle UI & Error Handling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: citizenUser,
      activeMode: "USER",
      isAuthLoading: false,
    });
  });

  it("allows registration during eligible FUNDRAISING and GOAL_REACHED statuses", async () => {
    for (const status of ["FUNDRAISING", "GOAL_REACHED"] as const) {
      mockedGetStatus.mockResolvedValueOnce({
        success: true,
        status: {
          isRegistered: false,
          currentParticipants: 3,
          maxCapacity: 10,
          remainingSlots: 7,
          isRegistrationOpen: true,
          requiresCommunityChat: true,
        },
      });

      const { unmount } = render(
        <MemoryRouter>
          <JoinActivitySection issue={makeCommunityIssue(status)} />
        </MemoryRouter>
      );

      const joinBtn = await screen.findByRole("button", { name: /Participate \/ Join/i });
      expect(joinBtn).toBeEnabled();
      expect(screen.getByText(/7 slots remaining/i)).toBeInTheDocument();
      unmount();
    }
  });

  it.each([
    ["PERMISSION_PENDING", /Registration opens once authority permission is approved/i],
    ["PLANNED", /already moved to planned execution/i],
    ["ONGOING", /already moved to planned execution/i],
    ["RESOLVED", /concluded and registration is closed/i],
    ["COMPLETED", /concluded and registration is closed/i],
    ["REJECTED", /Registration is closed/i],
  ] as Array<[IssueStatus, RegExp]>)(
    "disables registration and shows closed notice when status is %s",
    async (status, expectedNotice) => {
      mockedGetStatus.mockResolvedValueOnce({
        success: true,
        status: {
          isRegistered: false,
          currentParticipants: 3,
          maxCapacity: 10,
          remainingSlots: 7,
          isRegistrationOpen: false,
          requiresCommunityChat: true,
        },
      });

      render(
        <MemoryRouter>
          <JoinActivitySection issue={makeCommunityIssue(status)} />
        </MemoryRouter>
      );

      const closedBtn = await screen.findByRole("button", { name: /Registration Closed/i });
      expect(closedBtn).toBeDisabled();
      expect(screen.queryByRole("button", { name: /Participate \/ Join/i })).not.toBeInTheDocument();
      expect(screen.getByText(expectedNotice)).toBeInTheDocument();
    }
  );

  it("preserves Registered status when activity transitions to PLANNED or RESOLVED", async () => {
    for (const status of ["PLANNED", "RESOLVED"] as const) {
      mockedGetStatus.mockResolvedValueOnce({
        success: true,
        status: {
          isRegistered: true,
          currentParticipants: 4,
          maxCapacity: 10,
          remainingSlots: 6,
          isRegistrationOpen: false,
          requiresCommunityChat: true,
          registeredAt: "2026-06-05T10:00:00.000Z",
        },
      });

      const { unmount } = render(
        <MemoryRouter>
          <JoinActivitySection issue={makeCommunityIssue(status)} />
        </MemoryRouter>
      );

      const registeredBtn = await screen.findByRole("button", { name: /^Registered$/i });
      expect(registeredBtn).toBeDisabled();
      expect(screen.queryByRole("button", { name: /Registration Closed/i })).not.toBeInTheDocument();
      unmount();
    }
  });

  it("respects backend isRegistrationOpen=false even if issue prop status is stale FUNDRAISING", async () => {
    mockedGetStatus.mockResolvedValueOnce({
      success: true,
      status: {
        isRegistered: false,
        currentParticipants: 3,
        maxCapacity: 10,
        remainingSlots: 7,
        isRegistrationOpen: false,
        requiresCommunityChat: true,
      },
    });

    render(
      <MemoryRouter>
        <JoinActivitySection issue={makeCommunityIssue("FUNDRAISING")} />
      </MemoryRouter>
    );

    const closedBtn = await screen.findByRole("button", { name: /Registration Closed/i });
    expect(closedBtn).toBeDisabled();
    expect(screen.getByText(/Community activity registration is currently closed/i)).toBeInTheDocument();
  });

  it("shows Registration Closed when FUNDRAISING activity has reached full capacity", async () => {
    mockedGetStatus.mockResolvedValueOnce({
      success: true,
      status: {
        isRegistered: false,
        currentParticipants: 10,
        maxCapacity: 10,
        remainingSlots: 0,
        isRegistrationOpen: false,
        requiresCommunityChat: false,
      },
    });

    render(
      <MemoryRouter>
        <JoinActivitySection issue={makeCommunityIssue("FUNDRAISING", { communityParticipantCount: 10 })} />
      </MemoryRouter>
    );

    const closedBtn = await screen.findByRole("button", { name: /Registration Closed/i });
    expect(closedBtn).toBeDisabled();
    expect(screen.getByText(/All 10 volunteer slots are filled/i)).toBeInTheDocument();
  });

  it("completes registration flow from JoinActivitySection during FUNDRAISING", async () => {
    const user = userEvent.setup();
    const onRefresh = vi.fn();

    mockedGetStatus.mockResolvedValueOnce({
      success: true,
      status: {
        isRegistered: false,
        currentParticipants: 3,
        maxCapacity: 10,
        remainingSlots: 7,
        isRegistrationOpen: true,
        requiresCommunityChat: true,
      },
    });

    mockedRegisterActivity.mockResolvedValueOnce({
      success: true,
      message: "Successfully registered for community activity",
      registration: {
        isRegistered: true,
        currentParticipants: 4,
        maxCapacity: 10,
        remainingSlots: 6,
        isRegistrationOpen: true,
        requiresCommunityChat: true,
        registrationId: "reg-123",
        registeredAt: "2026-06-10T10:00:00.000Z",
      },
    });

    render(
      <MemoryRouter>
        <JoinActivitySection issue={makeCommunityIssue("FUNDRAISING")} onRefresh={onRefresh} />
      </MemoryRouter>
    );

    const joinBtn = await screen.findByRole("button", { name: /Participate \/ Join/i });
    await user.click(joinBtn);

    const phoneInput = screen.getByLabelText(/Contact Mobile Number/i);
    await user.type(phoneInput, "9876543210");
    await user.click(screen.getByRole("button", { name: /Confirm Registration/i }));

    await waitFor(() => {
      expect(mockedRegisterActivity).toHaveBeenCalledWith("act-1", {
        phoneNumber: "9876543210",
      });
    });

    expect(mockedToast.success).toHaveBeenCalledWith("Successfully registered for community activity");
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("button", { name: /^Registered$/i })).toBeInTheDocument();
  });

  it("displays API errors cleanly in status fetch and registration modal and syncs UI", async () => {
    const user = userEvent.setup();

    mockedGetStatus.mockRejectedValueOnce({
      response: { data: { message: "Unable to verify activity status" } },
    });

    const { unmount } = render(
      <MemoryRouter>
        <JoinActivitySection issue={makeCommunityIssue("FUNDRAISING")} />
      </MemoryRouter>
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Unable to verify activity status");
    expect(screen.getByRole("button", { name: /Registration Unavailable/i })).toBeDisabled();
    unmount();

    // Registration modal API error handling (e.g. concurrent transition to PLANNED)
    const onRegistrationError = vi.fn();
    mockedRegisterActivity.mockRejectedValueOnce({
      response: { data: { message: "Community activity registration is currently closed" } },
    });

    render(
      <MemoryRouter>
        <RegisterActivityModal
          isOpen={true}
          onClose={vi.fn()}
          issueId="act-1"
          issueTitle="Storm Drain Rejuvenation Drive"
          onSuccess={vi.fn()}
          onRegistrationError={onRegistrationError}
        />
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/Contact Mobile Number/i), "9876543210");
    await user.click(screen.getByRole("button", { name: /Confirm Registration/i }));

    const modalAlert = await screen.findByRole("alert");
    expect(modalAlert).toHaveTextContent("Community activity registration is currently closed");
    expect(mockedToast.error).toHaveBeenCalledWith("Community activity registration is currently closed");
    expect(onRegistrationError).toHaveBeenCalledTimes(1);
  });

  it("handles NGO_OWN_FUNDING lifecycle: opens in PLANNED, closes on WORK_STARTED & RESOLVED, and shows View Chat History when RESOLVED", async () => {
    const makeNgoOwnIssue = (
      status: IssueStatus,
      overrides: Partial<Issue> = {}
    ): Issue =>
      makeCommunityIssue(status, {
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
          selectedAt: "2026-06-01T00:00:00.000Z",
        },
        selectedProposal: {
          ...makeCommunityIssue(status).selectedProposal!,
          fundingType: "NGO_OWN_FUNDING",
          ngoDetails: {
            requiresFunding: false,
            participationMode: "OPEN_COMMUNITY",
            expectedParticipants: 10,
            requiresCommunityChat: true,
          },
        },
        ...overrides,
      });

    // 1. PLANNED before WORK_STARTED -> registration open
    mockedGetStatus.mockResolvedValueOnce({
      success: true,
      status: {
        isRegistered: false,
        currentParticipants: 2,
        maxCapacity: 10,
        remainingSlots: 8,
        isRegistrationOpen: true,
        requiresCommunityChat: true,
      },
    });
    const { rerender } = render(
      <MemoryRouter>
        <JoinActivitySection issue={makeNgoOwnIssue("PLANNED")} />
      </MemoryRouter>
    );
    const joinBtn = await screen.findByRole("button", { name: /Participate \/ Join/i });
    expect(joinBtn).toBeEnabled();

    // 2. WORK_STARTED -> registration closed for new users
    mockedGetStatus.mockResolvedValueOnce({
      success: true,
      status: {
        isRegistered: false,
        currentParticipants: 2,
        maxCapacity: 10,
        remainingSlots: 8,
        isRegistrationOpen: false,
        requiresCommunityChat: true,
      },
    });
    rerender(
      <MemoryRouter>
        <JoinActivitySection
          issue={makeNgoOwnIssue("PLANNED", {
            executionDetails: {
              executionStatus: "ONGOING",
              actualStartedAt: "2026-06-08T04:00:00.000Z",
            },
          })}
        />
      </MemoryRouter>
    );
    const closedAtWorkStart = await screen.findByRole("button", { name: /Registration Closed/i });
    expect(closedAtWorkStart).toBeDisabled();
    expect(screen.getByText(/work execution has started/i)).toBeInTheDocument();

    // 3. Registered participant on RESOLVED activity sees Registered + View Chat History button
    mockedGetStatus.mockResolvedValueOnce({
      success: true,
      status: {
        isRegistered: true,
        currentParticipants: 3,
        maxCapacity: 10,
        remainingSlots: 7,
        isRegistrationOpen: false,
        requiresCommunityChat: true,
        registeredAt: "2026-06-04T09:00:00.000Z",
      },
    });
    rerender(
      <MemoryRouter>
        <JoinActivitySection
          issue={makeNgoOwnIssue("RESOLVED", {
            executionDetails: {
              actualStartedAt: "2026-06-08T04:00:00.000Z",
              completionStatus: "APPROVED",
            },
          })}
        />
      </MemoryRouter>
    );
    expect(await screen.findByRole("button", { name: /^Registered$/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /View Chat History/i })).toBeInTheDocument();
  });

  it("portals RegisterActivityModal to document.body outside sticky/space-y-6 containers with full-viewport backdrop classes", async () => {
    const user = userEvent.setup();
    mockedGetStatus.mockResolvedValueOnce({
      success: true,
      status: {
        isRegistered: false,
        currentParticipants: 2,
        maxCapacity: 10,
        remainingSlots: 8,
        isRegistrationOpen: true,
        requiresCommunityChat: false,
      },
    });

    const { container } = render(
      <MemoryRouter>
        <div
          data-testid="sticky-sidebar-parent"
          className="lg:col-span-5 xl:col-span-4 space-y-6 lg:sticky lg:top-6"
        >
          <JoinActivitySection issue={makeCommunityIssue("FUNDRAISING")} />
        </div>
      </MemoryRouter>
    );

    await user.click(await screen.findByRole("button", { name: /Participate \/ Join/i }));

    const dialog = screen.getByRole("dialog", { name: /Volunteer Registration/i });
    const sidebar = container.querySelector('[data-testid="sticky-sidebar-parent"]');

    // Must render into document.body via portal, completely outside the sticky + space-y-6 column
    expect(dialog.parentElement).toBe(document.body);
    expect(sidebar?.contains(dialog)).toBe(false);

    // Backdrop must span viewport cleanly with zero margin shift and overlay navbar stacking context
    expect(dialog.className).toContain("fixed");
    expect(dialog.className).toContain("inset-0");
    expect(dialog.className).toContain("m-0");
    expect(dialog.className).toContain("z-[100]");
    expect(dialog.className).toContain("backdrop-blur-xs");
    expect(dialog.className).toContain("overflow-y-auto");

    // Card supports vertical centering and responsive scrolling on short viewports
    const dialogCard = dialog.firstElementChild as HTMLElement;
    expect(dialogCard.className).toContain("my-auto");
    expect(dialogCard.className).toContain("max-h-[calc(100dvh-2rem)]");
    expect(dialogCard.className).toContain("overflow-y-auto");

    // Closing restores clean unmounted portal state
    await user.click(screen.getByRole("button", { name: /Close registration dialog/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
