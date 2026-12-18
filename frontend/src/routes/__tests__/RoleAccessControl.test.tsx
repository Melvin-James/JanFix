import type { ReactNode } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import PublicRoute from "../PublicRoute";
import ProtectedRoute from "../ProtectedRoute";
import UserModeRoute from "../UserModeRoute";
import RoleProtectedRoute from "../RoleProtectedRoute";
import ProviderModeRoute from "../ProviderModeRoute";
import ProviderRoute from "../ProviderRoute";
import ProviderOnboardingRoute from "../ProviderOnboardingRoute";
import LoginPage from "../../features/auth/pages/LoginPage";
import * as authService from "../../features/auth/services/authService";
import AdminSidebar from "../../features/admin/components/AdminSidebar";
import AdminHeader from "../../features/admin/components/AdminHeader";
import { ProjectFundingSection } from "../../features/issues/components/project/ProjectFundingSection";
import { IssueCommentsModal } from "../../features/issues/components/IssueCommentsModal";
import { JoinActivitySection } from "../../features/issues/components/project/JoinActivitySection";
import { getNotificationDestination } from "../../features/notifications/utils/notificationRouting";
import { useAuthStore } from "../../store/authStore";
import type { AuthUser } from "../../features/auth/types/authUser";
import type { Issue } from "../../features/issues/types/issue";
import * as issueService from "../../features/issues/services/issueService";

vi.mock("react-hot-toast", () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("../../features/auth/components/GoogleAuthButton", () => ({
  default: () => <div data-testid="google-auth-stub" />,
}));

vi.mock("../../features/notifications/components/NotificationBell", () => ({
  NotificationBell: () => <div data-testid="notification-bell" />,
}));

vi.mock("../../features/auth/services/authService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../features/auth/services/authService")>();
  return {
    ...actual,
    loginUser: vi.fn(),
    logoutUser: vi.fn(),
  };
});

vi.mock("../../features/issues/services/issueService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../features/issues/services/issueService")>();
  return {
    ...actual,
    getIssueComments: vi.fn().mockResolvedValue({
      success: true,
      comments: [],
      pagination: { page: 1, pageSize: 10, totalItems: 0, totalPages: 1 },
    }),
    getCommunityActivityStatus: vi.fn().mockResolvedValue({
      success: true,
      status: {
        isRegistered: false,
        currentParticipants: 2,
        maxCapacity: 10,
        remainingSlots: 8,
        isRegistrationOpen: true,
        requiresCommunityChat: false,
      },
    }),
  };
});

const mockedLoginUser = vi.mocked(authService.loginUser);
const mockedGetActivityStatus = vi.mocked(issueService.getCommunityActivityStatus);

const adminUser: AuthUser = {
  id: "admin-1",
  fullName: "Platform Admin",
  email: "admin@janfix.test",
  roles: ["ADMIN"],
  isVerified: true,
  activeMode: "USER",
};

const dualRoleAdminUser: AuthUser = {
  id: "admin-dual-1",
  fullName: "Dual Role Admin",
  email: "dual.admin@janfix.test",
  roles: ["USER", "ADMIN"],
  isVerified: true,
  activeMode: "USER",
};

const citizenUser: AuthUser = {
  id: "user-1",
  fullName: "Asha Citizen",
  email: "asha@janfix.test",
  roles: ["USER"],
  isVerified: true,
  activeMode: "USER",
  providerAccess: { isApproved: false, isActivated: false },
};

const fundraisingIssue: Issue = {
  id: "issue-fund-1",
  createdBy: "user-2",
  title: "Drainage Desilting Project",
  description: "Restore storm water drain flow",
  category: "cat-1",
  categoryName: "Drainage",
  images: [],
  visibility: "PUBLIC",
  location: {
    address: "MG Road, Kochi",
    coordinates: { latitude: 9.97, longitude: 76.28 },
  },
  status: "FUNDRAISING",
  isCommunityIssue: true,
  createdAt: new Date().toISOString(),
  selectedProposal: {
    id: "prop-1",
    estimatedTeamSize: 4,
    estimatedDurationHours: 8,
    fundingType: "COMMUNITY_FUNDING",
    budgetItems: [],
    totalBudgetPaise: 500000,
    totalBudgetRupees: 5000,
    executionRoadmap: [],
    ngoDetails: {
      requiresFunding: true,
      participationMode: "OPEN_COMMUNITY",
      expectedParticipants: 10,
      requiresCommunityChat: false,
    },
    submittedAt: new Date().toISOString(),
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
    amountRaisedPaise: 100000,
    amountRaisedRupees: 1000,
    selectedProposalId: "prop-1",
    selectedAt: new Date().toISOString(),
  },
};

function LocationDisplay({ label }: { label: string }) {
  const location = useLocation();
  return (
    <div>
      <h1>{label}</h1>
      <span data-testid="current-path">{location.pathname}</span>
    </div>
  );
}

function TestApp({ initialEntries }: { initialEntries: string[] }) {
  const renderUserRoute = (label: string): ReactNode => (
    <ProtectedRoute>
      <UserModeRoute>
        <LocationDisplay label={label} />
      </UserModeRoute>
    </ProtectedRoute>
  );

  return (
    <MemoryRouter initialEntries={initialEntries}>
      <Routes>
        <Route
          path="/login"
          element={
            <PublicRoute>
              <LoginPage />
            </PublicRoute>
          }
        />
        <Route path="/" element={renderUserRoute("Citizen Root")} />
        <Route path="/home" element={renderUserRoute("Citizen Home - Report Issue")} />
        <Route path="/feed" element={renderUserRoute("Citizen Feed")} />
        <Route path="/map" element={renderUserRoute("Citizen Map")} />
        <Route path="/community-activities" element={renderUserRoute("Citizen Community Activities")} />
        <Route path="/issues/:issueId" element={renderUserRoute("Citizen Issue Details & Donate")} />
        <Route path="/donations/:donationId/result" element={renderUserRoute("Donation Result")} />
        <Route path="/donations/:donationId/success" element={renderUserRoute("Donation Success")} />
        <Route path="/donations/:donationId/failure" element={renderUserRoute("Donation Failure")} />
        <Route path="/profile" element={renderUserRoute("Citizen Profile")} />
        <Route path="/profile/reports" element={renderUserRoute("Citizen Reports & Report Issue")} />
        <Route
          path="/provider/onboarding/step-1"
          element={
            <ProtectedRoute>
              <ProviderOnboardingRoute step={1}>
                <LocationDisplay label="Provider Onboarding" />
              </ProviderOnboardingRoute>
            </ProtectedRoute>
          }
        />
        <Route
          path="/provider/application-submitted"
          element={
            <ProtectedRoute>
              <ProviderRoute>
                <LocationDisplay label="Provider Submission" />
              </ProviderRoute>
            </ProtectedRoute>
          }
        />
        <Route
          path="/provider/dashboard"
          element={
            <ProviderModeRoute>
              <LocationDisplay label="Provider Dashboard" />
            </ProviderModeRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <RoleProtectedRoute allowedRoles={["ADMIN"]}>
              <LocationDisplay label="Admin Dashboard" />
            </RoleProtectedRoute>
          }
        />
        <Route
          path="/admin/issues/:issueId"
          element={
            <RoleProtectedRoute allowedRoles={["ADMIN"]}>
              <LocationDisplay label="Admin Issue Review" />
            </RoleProtectedRoute>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

describe("Role-Based Access Control & Admin Isolation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: null,
      activeMode: "USER",
      isAuthLoading: false,
    });
  });

  it("redirects Admin to /admin after login and Regular User to /home", async () => {
    const user = userEvent.setup();

    mockedLoginUser.mockResolvedValueOnce({
      success: true,
      message: "ok",
      data: { user: adminUser, activeMode: "USER" },
    } as never);

    const { unmount } = render(<TestApp initialEntries={["/login"]} />);
    await user.type(screen.getByPlaceholderText("name@example.com"), adminUser.email);
    await user.type(screen.getByPlaceholderText("••••••••"), "AdminPass123!");
    await user.click(screen.getByRole("button", { name: /^login$/i }));

    await waitFor(() => {
      expect(screen.getByText("Admin Dashboard")).toBeInTheDocument();
      expect(screen.getByTestId("current-path")).toHaveTextContent("/admin");
    });

    unmount();
    useAuthStore.setState({ user: null, activeMode: "USER", isAuthLoading: false });

    mockedLoginUser.mockResolvedValueOnce({
      success: true,
      message: "ok",
      data: { user: citizenUser, activeMode: "USER" },
    } as never);

    render(<TestApp initialEntries={["/login"]} />);
    await user.type(screen.getByPlaceholderText("name@example.com"), citizenUser.email);
    await user.type(screen.getByPlaceholderText("••••••••"), "UserPass123!");
    await user.click(screen.getByRole("button", { name: /^login$/i }));

    await waitFor(() => {
      expect(screen.getByText("Citizen Home - Report Issue")).toBeInTheDocument();
      expect(screen.getByTestId("current-path")).toHaveTextContent("/home");
    });
  });

  it.each([
    "/home",
    "/",
    "/feed",
    "/map",
    "/community-activities",
    "/issues/issue-fund-1",
    "/donations/don-1/result",
    "/donations/don-1/success",
    "/donations/don-1/failure",
    "/profile",
    "/profile/reports",
    "/provider/onboarding/step-1",
    "/provider/application-submitted",
    "/provider/dashboard",
  ])("blocks authenticated Admin direct navigation to %s and redirects to /admin", (path) => {
    useAuthStore.setState({ user: adminUser, activeMode: "USER", isAuthLoading: false });

    render(<TestApp initialEntries={[path]} />);
    expect(screen.getByText("Admin Dashboard")).toBeInTheDocument();
    expect(screen.getByTestId("current-path")).toHaveTextContent("/admin");
  });

  it("also blocks dual-role [USER, ADMIN] account from /home and citizen routes", () => {
    useAuthStore.setState({ user: dualRoleAdminUser, activeMode: "USER", isAuthLoading: false });

    render(<TestApp initialEntries={["/home"]} />);
    expect(screen.getByText("Admin Dashboard")).toBeInTheDocument();
    expect(screen.getByTestId("current-path")).toHaveTextContent("/admin");
  });

  it("allows Admin onto /admin routes while blocking Regular User -> /home without loops", () => {
    useAuthStore.setState({ user: adminUser, activeMode: "USER", isAuthLoading: false });
    const { unmount } = render(<TestApp initialEntries={["/admin"]} />);
    expect(screen.getByText("Admin Dashboard")).toBeInTheDocument();
    expect(screen.getByTestId("current-path")).toHaveTextContent("/admin");
    unmount();

    useAuthStore.setState({ user: citizenUser, activeMode: "USER", isAuthLoading: false });
    render(<TestApp initialEntries={["/admin"]} />);
    expect(screen.getByText("Citizen Home - Report Issue")).toBeInTheDocument();
    expect(screen.getByTestId("current-path")).toHaveTextContent("/home");
  });

  it("allows Regular User onto /home, Report Issue (/profile/reports), and Donate routes", () => {
    useAuthStore.setState({ user: citizenUser, activeMode: "USER", isAuthLoading: false });

    for (const [path, heading] of [
      ["/home", "Citizen Home - Report Issue"],
      ["/profile/reports", "Citizen Reports & Report Issue"],
      ["/issues/issue-fund-1", "Citizen Issue Details & Donate"],
      ["/donations/don-1/result", "Donation Result"],
    ] as const) {
      const { unmount } = render(<TestApp initialEntries={[path]} />);
      expect(screen.getByText(heading)).toBeInTheDocument();
      expect(screen.getByTestId("current-path")).toHaveTextContent(path);
      unmount();
    }
  });

  it("redirects unauthenticated visitors on protected user and admin routes to /login", () => {
    for (const path of ["/home", "/issues/issue-fund-1", "/donations/don-1/result", "/admin"]) {
      const { unmount } = render(<TestApp initialEntries={[path]} />);
      expect(screen.getByRole("button", { name: /^login$/i })).toBeInTheDocument();
      unmount();
    }
  });

  it("ensures Admin navigation and shared moderation views exclude User-only Report/Donate actions", async () => {
    useAuthStore.setState({ user: adminUser, activeMode: "USER", isAuthLoading: false });

    render(
      <MemoryRouter initialEntries={["/admin/issues/issue-fund-1"]}>
        <AdminSidebar open={true} onNavigate={vi.fn()} />
        <AdminHeader sidebarOpen={true} onToggleSidebar={vi.fn()} />
        <ProjectFundingSection
          snapshot={fundraisingIssue.fundingSnapshot}
          issueId={fundraisingIssue.id}
          issueTitle={fundraisingIssue.title}
          issueStatus="FUNDRAISING"
        />
        <JoinActivitySection issue={fundraisingIssue} />
        <IssueCommentsModal isOpen={true} onClose={vi.fn()} issue={fundraisingIssue} />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /Contribute Now/i })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Post Comment/i })).not.toBeInTheDocument();
      expect(screen.queryByText(/Join Activity/i)).not.toBeInTheDocument();
      expect(mockedGetActivityStatus).not.toHaveBeenCalled();
    });

    const links = screen.getAllByRole("link").map((el) => el.getAttribute("href"));
    expect(links.every((href) => href?.startsWith("/admin"))).toBe(true);
    expect(links).not.toContain("/home");
    expect(links).not.toContain("/feed");
    expect(links).not.toContain("/profile/reports");

    expect(
      getNotificationDestination(
        { type: "SYSTEM", issueId: "iss-99" },
        { isAdmin: true, isAdminContext: false, isProviderContext: false }
      )
    ).toEqual({ to: "/admin/issues/iss-99", label: "View Issue" });
  });

  it("keeps Donate button visible for Regular Users on FUNDRAISING projects", () => {
    useAuthStore.setState({ user: citizenUser, activeMode: "USER", isAuthLoading: false });

    render(
      <MemoryRouter>
        <ProjectFundingSection
          snapshot={fundraisingIssue.fundingSnapshot}
          issueId={fundraisingIssue.id}
          issueTitle={fundraisingIssue.title}
          issueStatus="FUNDRAISING"
        />
      </MemoryRouter>
    );

    expect(screen.getByRole("button", { name: /Contribute Now/i })).toBeInTheDocument();
  });
});
