import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import AppRouter from "../../../../routes/AppRouter";
import ProviderProfilePage from "../ProviderProfilePage";
import ProviderHeader from "../../components/workspace/ProviderHeader";
import { useAuthStore } from "../../../../store/authStore";
import * as providerService from "../../services/providerService";
import * as issueService from "../../../issues/services/issueService";
import * as authService from "../../../auth/services/authService";
import type { ProviderProfileResponse } from "../../types/providerProfile";
import type { AuthUser } from "../../../auth/types/authUser";

vi.mock("../../services/providerService", () => ({
  getProviderProfile: vi.fn(),
}));

vi.mock("../../../issues/services/issueService", () => ({
  getActiveIssueCategories: vi.fn(),
}));

vi.mock("../../../auth/services/authService", () => ({
  logoutUser: vi.fn(),
  switchMode: vi.fn(),
  switchApplicationMode: vi.fn(),
}));

vi.mock("../../../notifications/components/NotificationBell", () => ({
  NotificationBell: () => (
    <button type="button" aria-label="Notifications">
      Bell
    </button>
  ),
}));

vi.mock("../../../../pages/HomePage", () => ({
  default: () => <div data-testid="citizen-home-page">Citizen Home</div>,
}));

vi.mock("../../../auth/pages/LoginPage", () => ({
  default: () => <div data-testid="login-page">Login Page</div>,
}));

vi.mock("../ProviderActivationPage", () => ({
  default: () => <div data-testid="provider-activation-page">Provider Activation</div>,
}));

vi.mock("../ProviderDashboardPage", () => ({
  default: () => <div data-testid="provider-dashboard-page">Provider Dashboard</div>,
  ProviderDashboardPage: () => (
    <div data-testid="provider-dashboard-page">Provider Dashboard</div>
  ),
}));

const mockedGetProviderProfile = vi.mocked(providerService.getProviderProfile);
const mockedGetCategories = vi.mocked(issueService.getActiveIssueCategories);
const mockedLogoutUser = vi.mocked(authService.logoutUser);
const mockedSwitchMode = vi.mocked(authService.switchMode);

const baseProviderUser: AuthUser = {
  id: "user-prov-1",
  fullName: "Personal User Name",
  email: "personal.private.email@example.com",
  phoneNumber: "+919000000000",
  roles: ["USER"],
  isVerified: true,
  accountStatus: "ACTIVE",
  activeMode: "SERVICE_PROVIDER",
  providerAccess: {
    isApproved: true,
    isActivated: true,
    hasPayoutDetails: true,
  },
  providerProfile: {
    identity: {
      providerType: "NGO",
      providerName: "Green Civic Foundation",
      responsiblePersonName: "Meera Nair",
      address: "12 Harbour Road, Kochi",
      phone: "9876543210",
    },
    documents: {
      identityProof: {
        key: "providers/id-proof.pdf",
        originalName: "ngo-id.pdf",
        mimeType: "application/pdf",
        size: 1024,
        url: "https://signed.s3.example.com/ngo-id.pdf",
      },
    },
    workPreferences: {
      categoriesWillingToWork: ["64c000000000000000000001"],
      websiteLinks: ["https://greencivic.example.org"],
    },
    status: {
      applicationStatus: "APPROVED",
      providerStatus: "ACTIVE",
      submittedAt: "2026-06-01T10:00:00.000Z",
      reviewedAt: "2026-06-05T12:00:00.000Z",
    },
    payoutDetails: {
      accountHolderName: "Sensitive Secret Holder",
      upiId: "secret-upi@bank",
      bankAccountNumber: "999988887777",
      ifscCode: "SBIN0001234",
    },
  },
};

const fullNgoProfileResponse: ProviderProfileResponse = {
  identity: {
    providerType: "NGO",
    providerName: "Green Civic Foundation",
    responsiblePersonName: "Meera Nair",
    address: "12 Harbour Road, Kochi",
    phone: "9876543210",
  },
  documents: {
    identityProof: {
      key: "providers/id-proof.pdf",
      originalName: "ngo-id.pdf",
      mimeType: "application/pdf",
      size: 1024,
      url: "https://signed.s3.example.com/ngo-id.pdf",
    },
    profileImage: {
      key: "providers/avatar.jpg",
      originalName: "avatar.jpg",
      mimeType: "image/jpeg",
      size: 2048,
      url: "https://signed.s3.example.com/avatar.jpg",
    },
    previousCommunityPhotos: [
      {
        key: "providers/work-1.jpg",
        originalName: "clean-park.jpg",
        mimeType: "image/jpeg",
        size: 4096,
        url: "https://signed.s3.example.com/clean-park.jpg",
      },
    ],
    ngoRegistrationDocument: {
      key: "providers/ngo-reg.pdf",
      originalName: "trust-deed.pdf",
      mimeType: "application/pdf",
      size: 3072,
      url: "https://signed.s3.example.com/trust-deed.pdf",
    },
    logo: {
      key: "providers/logo.png",
      originalName: "foundation-logo.png",
      mimeType: "image/png",
      size: 1500,
      url: "https://signed.s3.example.com/foundation-logo.png",
    },
  },
  workPreferences: {
    categoriesWillingToWork: ["64c000000000000000000001"],
    websiteLinks: ["https://greencivic.example.org"],
  },
  organizationProfile: {
    memberCount: 45,
  },
  status: {
    applicationStatus: "APPROVED",
    providerStatus: "ACTIVE",
    submittedAt: "2026-06-01T10:00:00.000Z",
    reviewedAt: "2026-06-05T12:00:00.000Z",
  },
};

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="current-path">{location.pathname}</div>;
}

describe("Service Provider Profile Feature", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: baseProviderUser,
      activeMode: "SERVICE_PROVIDER",
      isAuthLoading: false,
    });
    mockedGetCategories.mockResolvedValue([
      {
        id: "64c000000000000000000001",
        name: "Sanitation & Waste",
        description: "Solid waste management",
        isActive: true,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
    window.history.pushState({}, "", "/");
  });

  it("loads and renders full provider sections while excluding personal user details and payout secrets", async () => {
    mockedGetProviderProfile.mockResolvedValueOnce({
      success: true,
      data: { profile: fullNgoProfileResponse },
    });

    render(
      <MemoryRouter initialEntries={["/provider/profile"]}>
        <ProviderProfilePage />
      </MemoryRouter>
    );

    expect(screen.getByText("Loading provider profile...")).toBeInTheDocument();

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Service Provider Profile" })
      ).toBeInTheDocument();
    });

    const mainRegion = screen.getByRole("main");

    // Provider overview & identity fields rendered cleanly
    expect(within(mainRegion).getAllByText("Green Civic Foundation").length).toBeGreaterThanOrEqual(2);
    expect(within(mainRegion).getByText("Meera Nair")).toBeInTheDocument();
    expect(within(mainRegion).getByText("12 Harbour Road, Kochi")).toBeInTheDocument();
    expect(within(mainRegion).getByText("9876543210")).toBeInTheDocument();
    expect(within(mainRegion).getAllByText("NGO").length).toBeGreaterThanOrEqual(1);

    // Organization details rendered cleanly
    expect(within(mainRegion).getByText("Organization Details")).toBeInTheDocument();
    expect(within(mainRegion).getByText("45")).toBeInTheDocument();

    // Categories resolved via issue category API & website links displayed
    await waitFor(() => {
      expect(within(mainRegion).getByText("Sanitation & Waste")).toBeInTheDocument();
    });
    expect(within(mainRegion).getByRole("link", { name: /greencivic\.example\.org/i })).toBeInTheDocument();

    // Documents rendered with backend-signed URLs (never raw keys)
    expect(within(mainRegion).getByRole("link", { name: "ngo-id.pdf" })).toHaveAttribute(
      "href",
      "https://signed.s3.example.com/ngo-id.pdf"
    );
    expect(within(mainRegion).getByRole("link", { name: "trust-deed.pdf" })).toHaveAttribute(
      "href",
      "https://signed.s3.example.com/trust-deed.pdf"
    );
    expect(within(mainRegion).getByRole("link", { name: "clean-park.jpg" })).toHaveAttribute(
      "href",
      "https://signed.s3.example.com/clean-park.jpg"
    );
    expect(within(mainRegion).getByRole("link", { name: "foundation-logo.png" })).toHaveAttribute(
      "href",
      "https://signed.s3.example.com/foundation-logo.png"
    );

    // Operational status rendered read-only
    expect(within(mainRegion).getAllByText("APPROVED").length).toBeGreaterThanOrEqual(1);
    expect(within(mainRegion).getAllByText("ACTIVE").length).toBeGreaterThanOrEqual(1);

    // Payout indicator shows only configured status without sensitive fields
    expect(within(mainRegion).getByText("Payout details configured")).toBeInTheDocument();
    expect(within(mainRegion).queryByText(/secret-upi@bank/i)).not.toBeInTheDocument();
    expect(within(mainRegion).queryByText(/999988887777/)).not.toBeInTheDocument();
    expect(within(mainRegion).queryByText(/SBIN0001234/)).not.toBeInTheDocument();
    expect(within(mainRegion).queryByText(/Sensitive Secret Holder/i)).not.toBeInTheDocument();

    // Strict domain separation: personal User fields must not appear anywhere on ProviderProfilePage
    expect(screen.queryByText("Personal User Name")).not.toBeInTheDocument();
    expect(screen.queryByText("personal.private.email@example.com")).not.toBeInTheDocument();
    expect(screen.queryByText("+919000000000")).not.toBeInTheDocument();
    expect(within(mainRegion).queryByText("USER")).not.toBeInTheDocument();
  });

  it("handles missing optional data, individual provider empty states, and payout unconfigured/unavailable states", async () => {
    mockedGetProviderProfile.mockResolvedValue({
      success: true,
      data: {
        profile: {
          identity: {
            providerType: "INDIVIDUAL",
            providerName: "Kiran Electricals",
            responsiblePersonName: "Kiran Das",
            address: "54 MG Road",
            phone: "9123456789",
          },
          documents: {
            identityProof: {
              key: "k.pdf",
              originalName: "kiran-id.pdf",
              mimeType: "application/pdf",
              size: 512,
              url: "https://signed.s3.example.com/kiran-id.pdf",
            },
          },
          workPreferences: {
            categoriesWillingToWork: [],
            websiteLinks: [],
          },
          // Ensure irrelevant org sub-profile isn't displayed for INDIVIDUAL
          organizationProfile: { memberCount: 99 },
          status: {
            applicationStatus: "APPROVED",
            submittedAt: "2026-06-10T09:00:00.000Z",
          },
        },
      },
    });

    useAuthStore.setState({
      user: {
        ...baseProviderUser,
        providerAccess: {
          isApproved: true,
          isActivated: true,
          hasPayoutDetails: false,
        },
      },
      activeMode: "SERVICE_PROVIDER",
      isAuthLoading: false,
    });

    const { rerender } = render(
      <MemoryRouter>
        <ProviderProfilePage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText("Kiran Electricals").length).toBeGreaterThanOrEqual(2);
    });

    expect(screen.queryByText("Organization Details")).not.toBeInTheDocument();
    expect(screen.queryByText("Volunteer Group Details")).not.toBeInTheDocument();
    expect(screen.queryByText("99")).not.toBeInTheDocument();
    expect(screen.getByText("No community photos provided.")).toBeInTheDocument();
    expect(screen.getByText("Payout details not configured")).toBeInTheDocument();

    // Unavailable summary when providerAccess.hasPayoutDetails is undefined
    useAuthStore.setState({
      user: {
        ...baseProviderUser,
        providerAccess: {
          isApproved: true,
          isActivated: true,
        },
      },
      activeMode: "SERVICE_PROVIDER",
      isAuthLoading: false,
    });

    rerender(
      <MemoryRouter>
        <ProviderProfilePage />
      </MemoryRouter>
    );

    expect(screen.getByText("Payout setup status unavailable")).toBeInTheDocument();

    // Volunteer group shows Volunteer Group Details cleanly without NGO details
    mockedGetProviderProfile.mockResolvedValueOnce({
      success: true,
      data: {
        profile: {
          identity: {
            providerType: "VOLUNTEER_GROUP",
            providerName: "Kochi Civic Volunteers",
            responsiblePersonName: "Ananya Rao",
            address: "10 Marine Drive",
            phone: "9988776655",
          },
          documents: {
            identityProof: {
              key: "vg-id.pdf",
              originalName: "vg-id.pdf",
              mimeType: "application/pdf",
              size: 512,
              url: "https://signed.s3.example.com/vg-id.pdf",
            },
          },
          workPreferences: {
            categoriesWillingToWork: [],
            websiteLinks: [],
          },
          volunteerGroupProfile: { memberCount: 18 },
          status: {
            applicationStatus: "APPROVED",
            providerStatus: "ACTIVE",
            submittedAt: "2026-06-11T09:00:00.000Z",
          },
        },
      },
    });

    const vgRender = render(
      <MemoryRouter>
        <ProviderProfilePage />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText("Volunteer Group Details")).toBeInTheDocument();
    });
    expect(screen.getByText("18")).toBeInTheDocument();
    expect(screen.queryByText("Organization Details")).not.toBeInTheDocument();
    vgRender.unmount();
  });

  it("supports error state and retry recovery without stale or repeated duplicate fetches", async () => {
    const user = userEvent.setup();
    mockedGetProviderProfile
      .mockRejectedValueOnce({
        response: { data: { message: "Temporary server outage" } },
      })
      .mockResolvedValueOnce({
        success: true,
        data: { profile: fullNgoProfileResponse },
      });

    render(
      <MemoryRouter>
        <ProviderProfilePage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Temporary server outage")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Retry/i }));

    await waitFor(() => {
      expect(screen.getAllByText("Green Civic Foundation").length).toBeGreaterThanOrEqual(2);
    });
    expect(mockedGetProviderProfile).toHaveBeenCalledTimes(2);
  });

  it("navigates ProviderHeader Profile menu item to /provider/profile while preserving Bell, Switch Mode, and Logout", async () => {
    const user = userEvent.setup();
    mockedSwitchMode.mockResolvedValueOnce({
      success: true,
      message: "Switched",
      data: {
        user: { ...baseProviderUser, activeMode: "USER" },
      },
    } as never);
    mockedLogoutUser.mockResolvedValueOnce({ success: true } as never);

    render(
      <MemoryRouter initialEntries={["/provider/dashboard"]}>
        <Routes>
          <Route
            path="*"
            element={
              <>
                <ProviderHeader sidebarOpen={false} onToggleSidebar={vi.fn()} />
                <LocationProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole("button", { name: "Notifications" })).toBeInTheDocument();

    const trigger = screen.getByRole("button", { name: /User account menu/i });
    expect(trigger).toHaveTextContent("Green Civic Foundation");

    await user.click(trigger);
    await user.click(screen.getByRole("menuitem", { name: /^Profile$/i }));
    expect(screen.getByTestId("current-path")).toHaveTextContent("/provider/profile");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    // Switch to User mode still navigates to /home
    await user.click(trigger);
    await user.click(screen.getByRole("menuitem", { name: /Switch to User Mode/i }));
    await waitFor(() => {
      expect(mockedSwitchMode).toHaveBeenCalledWith("USER");
      expect(screen.getByTestId("current-path")).toHaveTextContent("/home");
    });

    // Logout still navigates to /login and clears store
    await user.click(trigger);
    await user.click(screen.getByRole("menuitem", { name: /Logout/i }));
    await waitFor(() => {
      expect(mockedLogoutUser).toHaveBeenCalledTimes(1);
    });
    expect(useAuthStore.getState().user).toBeNull();
    expect(screen.getByTestId("current-path")).toHaveTextContent("/login");
  });

  it("protects /provider/profile via ProviderModeRoute while leaving citizen /profile and /provider/dashboard intact", async () => {
    mockedGetProviderProfile.mockResolvedValue({
      success: true,
      data: { profile: fullNgoProfileResponse },
    });

    // 1. Approved + active provider in SERVICE_PROVIDER mode can open /provider/profile inside ProviderLayout
    window.history.pushState({}, "", "/provider/profile");
    const activeProviderRender = render(<AppRouter />);
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Service Provider Profile" })
      ).toBeInTheDocument();
    });
    expect(screen.getByRole("navigation", { name: "Provider navigation" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute(
      "href",
      "/provider/dashboard"
    );
    activeProviderRender.unmount();

    // 2. Existing /provider/dashboard remains intact
    window.history.pushState({}, "", "/provider/dashboard");
    const dashRender = render(<AppRouter />);
    expect(screen.getByTestId("provider-dashboard-page")).toBeInTheDocument();
    dashRender.unmount();

    // 3. Same provider switched to USER mode is blocked from /provider/profile -> /home,
    // while citizen /profile still loads User Profile cleanly
    useAuthStore.setState({
      user: { ...baseProviderUser, activeMode: "USER" },
      activeMode: "USER",
      isAuthLoading: false,
    });
    window.history.pushState({}, "", "/provider/profile");
    const userModeBlocked = render(<AppRouter />);
    expect(screen.getByTestId("citizen-home-page")).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Service Provider Profile" })
    ).not.toBeInTheDocument();
    userModeBlocked.unmount();

    window.history.pushState({}, "", "/profile");
    const citizenProfileRender = render(<AppRouter />);
    expect(screen.getByRole("heading", { name: "User Profile" })).toBeInTheDocument();
    citizenProfileRender.unmount();

    // 4. Approved but inactive provider is sent to /provider/activation
    useAuthStore.setState({
      user: {
        ...baseProviderUser,
        providerAccess: { isApproved: true, isActivated: false, hasPayoutDetails: false },
        providerProfile: {
          ...baseProviderUser.providerProfile!,
          status: {
            applicationStatus: "APPROVED",
            submittedAt: "2026-06-01T10:00:00.000Z",
          },
          payoutDetails: undefined,
        },
      },
      activeMode: "SERVICE_PROVIDER",
      isAuthLoading: false,
    });
    window.history.pushState({}, "", "/provider/profile");
    const inactiveProviderRender = render(<AppRouter />);
    expect(screen.getByTestId("provider-activation-page")).toBeInTheDocument();
    inactiveProviderRender.unmount();

    // 5. Unauthenticated user redirected to /login
    useAuthStore.setState({ user: null, activeMode: "USER", isAuthLoading: false });
    window.history.pushState({}, "", "/provider/profile");
    const unauthRender = render(<AppRouter />);
    expect(screen.getByTestId("login-page")).toBeInTheDocument();
    unauthRender.unmount();
  });
});
