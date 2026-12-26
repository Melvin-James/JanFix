import type { ReactNode } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BrowserRouter, Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import PublicRoute from "../PublicRoute";
import ProtectedRoute from "../ProtectedRoute";
import UserModeRoute from "../UserModeRoute";
import RoleProtectedRoute from "../RoleProtectedRoute";
import ProviderModeRoute from "../ProviderModeRoute";
import ProviderOnboardingRoute from "../ProviderOnboardingRoute";
import LoginPage from "../../features/auth/pages/LoginPage";
import GoogleAuthButton from "../../features/auth/components/GoogleAuthButton";
import MainNavbar from "../../components/layout/MainNavbar";
import AdminHeader from "../../features/admin/components/AdminHeader";
import ProviderHeader from "../../features/provider/components/workspace/ProviderHeader";
import ProviderOnboardingNavbar from "../../features/provider/components/ProviderOnboardingNavbar";
import AuthInitializer from "../../app/AuthInitializer";
import axiosInstance from "../../api/axios";
import * as authService from "../../features/auth/services/authService";
import { clearLogoutMarker, useAuthStore } from "../../store/authStore";
import { useProviderOnboardingStore } from "../../features/provider/store/providerOnboardingStore";
import { sanitizeReturnPath } from "../../utils/auth";
import type { AuthUser } from "../../features/auth/types/authUser";

vi.mock("react-hot-toast", () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@react-oauth/google", () => ({
  GoogleLogin: ({ onSuccess }: { onSuccess: (res: { credential: string }) => void }) => (
    <button type="button" onClick={() => onSuccess({ credential: "mock-google-jwt" })}>
      Continue with Google
    </button>
  ),
}));

vi.mock("../../features/notifications/components/NotificationBell", () => ({
  NotificationBell: () => <div data-testid="notification-bell" />,
}));

vi.mock("../../features/auth/services/authService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../features/auth/services/authService")>();
  return {
    ...actual,
    loginUser: vi.fn(),
    googleLogin: vi.fn(),
    logoutUser: vi.fn(),
  };
});

vi.mock("../../api/axios", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

const mockedLoginUser = vi.mocked(authService.loginUser);
const mockedGoogleLogin = vi.mocked(authService.googleLogin);
const mockedLogoutUser = vi.mocked(authService.logoutUser);
const mockedAxiosGet = vi.mocked(axiosInstance.get);

const antasUser: AuthUser = {
  id: "user-antas-1",
  fullName: "Antas Citizen",
  email: "antas@janfix.test",
  roles: ["USER"],
  isVerified: true,
  activeMode: "USER",
};

const leninUser: AuthUser = {
  id: "user-lenin-2",
  fullName: "Lenin Citizen",
  email: "lenin@janfix.test",
  roles: ["USER"],
  isVerified: true,
  activeMode: "USER",
};

const adminUser: AuthUser = {
  id: "admin-1",
  fullName: "Neha Admin",
  email: "admin@janfix.test",
  roles: ["ADMIN"],
  isVerified: true,
  activeMode: "USER",
};

const providerUser: AuthUser = {
  id: "prov-1",
  fullName: "Kochi Civic Trust",
  email: "provider@janfix.test",
  roles: ["USER", "SERVICE_PROVIDER"],
  isVerified: true,
  activeMode: "SERVICE_PROVIDER",
  providerAccess: {
    isApproved: true,
    isActivated: true,
    hasPayoutDetails: true,
  },
  providerProfile: {
    identity: { providerName: "Kochi Civic Trust" },
    status: { applicationStatus: "APPROVED", providerStatus: "ACTIVE" },
    payoutDetails: { accountHolderName: "Kochi Civic Trust", upiId: "trust@upi" },
  } as AuthUser["providerProfile"],
};

function RouteView({ title, header }: { title: string; header?: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);

  return (
    <div>
      {header}
      <h1>{title}</h1>
      <span data-testid="active-user">{user?.email ?? "anonymous"}</span>
      <span data-testid="current-path">{`${location.pathname}${location.search}`}</span>
      <span data-testid="location-state">{JSON.stringify(location.state ?? null)}</span>
      <Link to="/feed">Go to Feed</Link>
      <Link to="/map">Go to Map</Link>
      <button type="button" onClick={() => navigate(-1)}>
        Browser Back
      </button>
    </div>
  );
}

function LoginWithBackButton() {
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <div>
      <LoginPage />
      <span data-testid="current-path">{`${location.pathname}${location.search}`}</span>
      <span data-testid="location-state">{JSON.stringify(location.state ?? null)}</span>
      <button type="button" onClick={() => navigate(-1)}>
        Browser Back
      </button>
    </div>
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <PublicRoute>
            <LoginWithBackButton />
          </PublicRoute>
        }
      />
      <Route
        path="/home"
        element={
          <ProtectedRoute>
            <UserModeRoute>
              <RouteView title="Default Home Page" header={<MainNavbar />} />
            </UserModeRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/feed"
        element={
          <ProtectedRoute>
            <UserModeRoute>
              <RouteView title="Issue Feed Page" header={<MainNavbar />} />
            </UserModeRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/map"
        element={
          <ProtectedRoute>
            <UserModeRoute>
              <RouteView title="Neighbourhood Map Page" header={<MainNavbar />} />
            </UserModeRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/provider/dashboard"
        element={
          <ProviderModeRoute>
            <RouteView
              title="Provider Dashboard"
              header={<ProviderHeader sidebarOpen={false} onToggleSidebar={vi.fn()} />}
            />
          </ProviderModeRoute>
        }
      />
      <Route
        path="/provider/onboarding/step-1"
        element={
          <ProtectedRoute>
            <ProviderOnboardingRoute step={1}>
              <RouteView title="Onboarding Step 1" header={<ProviderOnboardingNavbar currentStep={1} />} />
            </ProviderOnboardingRoute>
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <RoleProtectedRoute allowedRoles={["ADMIN"]}>
            <RouteView
              title="Admin Dashboard"
              header={<AdminHeader sidebarOpen={false} onToggleSidebar={vi.fn()} />}
            />
          </RoleProtectedRoute>
        }
      />
      <Route
        path="/admin/users"
        element={
          <RoleProtectedRoute allowedRoles={["ADMIN"]}>
            <RouteView
              title="Admin Users"
              header={<AdminHeader sidebarOpen={false} onToggleSidebar={vi.fn()} />}
            />
          </RoleProtectedRoute>
        }
      />
    </Routes>
  );
}

async function submitLoginForm(email: string, password: string) {
  const user = userEvent.setup();
  const emailInput = screen.getByPlaceholderText("name@example.com");
  const passwordInput = screen.getByPlaceholderText("••••••••");
  await user.clear(emailInput);
  await user.type(emailInput, email);
  await user.clear(passwordInput);
  await user.type(passwordInput, password);
  await user.click(screen.getByRole("button", { name: /^login$/i }));
}

describe("Session Isolation & Post-Login Navigation Regression Suite", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearLogoutMarker();
    sessionStorage.clear();
    useProviderOnboardingStore.getState().clearDraft();
    useAuthStore.setState({
      user: null,
      activeMode: "USER",
      previousUserId: null,
      suppressPostLoginRedirect: false,
      isAuthLoading: false,
    });
    mockedLogoutUser.mockResolvedValue({ success: true, message: "Logged out" } as never);
  });

  it("reproduces Antas logging in -> visiting Feed -> logging out -> Lenin logging in -> Lenin lands on /home (not /feed) and clears drafts", async () => {
    const user = userEvent.setup();

    mockedLoginUser
      .mockResolvedValueOnce({ success: true, message: "ok", data: { user: antasUser, activeMode: "USER" } } as never)
      .mockResolvedValueOnce({ success: true, message: "ok", data: { user: leninUser, activeMode: "USER" } } as never);

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    // 1. Antas logs in -> lands on default /home
    await submitLoginForm(antasUser.email, "Pass123!");
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Default Home Page" })).toBeInTheDocument();
      expect(screen.getByTestId("active-user")).toHaveTextContent(antasUser.email);
    });

    // Seed an onboarding draft during Antas's session to ensure logout clears user-specific stores too
    useProviderOnboardingStore.getState().updateDraft({ providerName: "Antas Private Org" });

    // 2. Antas navigates to Feed
    await user.click(screen.getByRole("link", { name: "Go to Feed" }));
    expect(screen.getByRole("heading", { name: "Issue Feed Page" })).toBeInTheDocument();
    expect(screen.getByTestId("current-path")).toHaveTextContent("/feed");

    // 3. Antas logs out from Feed
    await user.click(screen.getByRole("button", { name: /User account menu/i }));
    await user.click(screen.getByRole("menuitem", { name: /^Logout$/i }));

    await waitFor(() => {
      expect(mockedLogoutUser).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("current-path")).toHaveTextContent("/login");
    });
    expect(useAuthStore.getState().user).toBeNull();
    expect(useProviderOnboardingStore.getState().draft).toEqual({});
    expect(screen.getByTestId("location-state")).toHaveTextContent("null");

    // 4. Lenin logs in afterward -> must land on /home, NOT /feed
    await submitLoginForm(leninUser.email, "LeninPass123!");
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Default Home Page" })).toBeInTheDocument();
      expect(screen.getByTestId("current-path")).toHaveTextContent("/home");
      expect(screen.getByTestId("active-user")).toHaveTextContent(leninUser.email);
    });
  });

  it("applies identical cleanup when Lenin logs out from Map, Provider logs out, or ProviderOnboardingNavbar exits", async () => {
    const user = userEvent.setup();

    // Part A: Lenin logs out from /map -> Antas logs in -> /home
    useAuthStore.setState({ user: leninUser, activeMode: "USER", isAuthLoading: false });
    mockedLoginUser.mockResolvedValueOnce({
      success: true,
      message: "ok",
      data: { user: antasUser, activeMode: "USER" },
    } as never);

    const viewA = render(
      <MemoryRouter initialEntries={["/map"]}>
        <AppRoutes />
      </MemoryRouter>
    );
    await user.click(screen.getByRole("button", { name: /User account menu/i }));
    await user.click(screen.getByRole("menuitem", { name: /^Logout$/i }));
    await waitFor(() => expect(screen.getByTestId("current-path")).toHaveTextContent("/login"));
    expect(screen.getByTestId("location-state")).toHaveTextContent("null");

    await submitLoginForm(antasUser.email, "Pass123!");
    await waitFor(() => expect(screen.getByTestId("current-path")).toHaveTextContent("/home"));
    viewA.unmount();

    // Part B: Provider onboarding Save & Exit wipes draft & sets clean /login state
    useAuthStore.setState({
      user: antasUser,
      activeMode: "USER",
      isAuthLoading: false,
      suppressPostLoginRedirect: false,
      previousUserId: null,
    });
    useProviderOnboardingStore.getState().updateDraft({ phone: "9999999999" });

    const viewB = render(
      <MemoryRouter initialEntries={["/provider/onboarding/step-1"]}>
        <AppRoutes />
      </MemoryRouter>
    );
    await user.click(screen.getByRole("button", { name: /Save & Exit/i }));
    await waitFor(() => expect(screen.getByTestId("current-path")).toHaveTextContent("/login"));
    expect(useProviderOnboardingStore.getState().draft).toEqual({});
    expect(screen.getByTestId("location-state")).toHaveTextContent("null");
    viewB.unmount();

    // Part C: Active Provider logs out from ProviderHeader -> next User lands on /home
    useAuthStore.setState({
      user: providerUser,
      activeMode: "SERVICE_PROVIDER",
      isAuthLoading: false,
      suppressPostLoginRedirect: false,
      previousUserId: null,
    });
    mockedLoginUser.mockResolvedValueOnce({
      success: true,
      message: "ok",
      data: { user: leninUser, activeMode: "USER" },
    } as never);

    render(
      <MemoryRouter initialEntries={["/provider/dashboard"]}>
        <AppRoutes />
      </MemoryRouter>
    );
    await user.click(screen.getByRole("button", { name: /User account menu/i }));
    await user.click(screen.getByRole("menuitem", { name: /^Logout$/i }));
    await waitFor(() => expect(screen.getByTestId("current-path")).toHaveTextContent("/login"));

    await submitLoginForm(leninUser.email, "Pass123!");
    await waitFor(() => expect(screen.getByTestId("current-path")).toHaveTextContent("/home"));
  });

  it("handles Admin logout -> Regular User login (/home) and Regular User logout from Feed -> Admin login (/admin)", async () => {
    const user = userEvent.setup();

    // Admin on /admin/users logs out -> User logs in -> /home
    useAuthStore.setState({ user: adminUser, activeMode: "USER", isAuthLoading: false });
    mockedLoginUser.mockResolvedValueOnce({
      success: true,
      message: "ok",
      data: { user: leninUser, activeMode: "USER" },
    } as never);

    const adminView = render(
      <MemoryRouter initialEntries={["/admin/users"]}>
        <AppRoutes />
      </MemoryRouter>
    );
    await user.click(screen.getByRole("button", { name: /account menu/i }));
    await user.click(screen.getByRole("menuitem", { name: /^Logout$/i }));
    await waitFor(() => expect(screen.getByTestId("current-path")).toHaveTextContent("/login"));

    await submitLoginForm(leninUser.email, "Pass123!");
    await waitFor(() => expect(screen.getByTestId("current-path")).toHaveTextContent("/home"));
    adminView.unmount();

    // Regular User on /feed logs out -> Admin logs in -> /admin
    mockedLoginUser.mockResolvedValueOnce({
      success: true,
      message: "ok",
      data: { user: adminUser, activeMode: "USER" },
    } as never);

    render(
      <MemoryRouter initialEntries={["/feed"]}>
        <AppRoutes />
      </MemoryRouter>
    );
    await user.click(screen.getByRole("button", { name: /User account menu/i }));
    await user.click(screen.getByRole("menuitem", { name: /^Logout$/i }));
    await waitFor(() => expect(screen.getByTestId("current-path")).toHaveTextContent("/login"));

    await submitLoginForm(adminUser.email, "AdminPass123!");
    await waitFor(() => expect(screen.getByTestId("current-path")).toHaveTextContent("/admin"));
  });

  it("prevents Browser Back after logout from exposing protected content or capturing stale redirect for Lenin", async () => {
    const user = userEvent.setup();
    window.history.replaceState({}, "", "/feed");

    useAuthStore.setState({ user: antasUser, activeMode: "USER", isAuthLoading: false });
    mockedLoginUser.mockResolvedValueOnce({
      success: true,
      message: "ok",
      data: { user: leninUser, activeMode: "USER" },
    } as never);

    render(
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    );

    // Navigate from /feed -> /map so /feed remains earlier in browser history
    await user.click(screen.getByRole("link", { name: "Go to Map" }));
    expect(screen.getByRole("heading", { name: "Neighbourhood Map Page" })).toBeInTheDocument();

    // Logout on /map replaces /map with /login; /feed stays right behind /login in history
    await user.click(screen.getByRole("button", { name: /User account menu/i }));
    await user.click(screen.getByRole("menuitem", { name: /^Logout$/i }));
    await waitFor(() => {
      expect(window.location.pathname).toBe("/login");
    });

    // Simulate Browser Back -> hits /feed unauthenticated -> ProtectedRoute must block content & bounce back to /login with null state
    await user.click(await screen.findByRole("button", { name: "Browser Back" }));
    await waitFor(() => {
      expect(window.location.pathname).toBe("/login");
    });
    expect(screen.queryByRole("heading", { name: "Issue Feed Page" })).not.toBeInTheDocument();
    expect(screen.getByTestId("location-state")).toHaveTextContent("null");

    // Next user Lenin logs in -> lands on /home, NOT /feed
    await submitLoginForm(leninUser.email, "Pass123!");
    await waitFor(() => {
      expect(window.location.pathname).toBe("/home");
      expect(screen.getByRole("heading", { name: "Default Home Page" })).toBeInTheDocument();
    });
  });

  it("preserves current route when an authenticated user refreshes via AuthInitializer", async () => {
    useAuthStore.setState({ user: null, activeMode: "USER", isAuthLoading: true });
    mockedAxiosGet.mockResolvedValueOnce({
      data: { data: { user: antasUser } },
    } as never);

    render(
      <MemoryRouter initialEntries={["/feed"]}>
        <AuthInitializer />
        <AppRoutes />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Issue Feed Page" })).toBeInTheDocument();
      expect(screen.getByTestId("current-path")).toHaveTextContent("/feed");
    });
  });

  it("preserves legitimate deep-link redirect when an unauthenticated visitor opens /feed?tab=open", async () => {
    mockedLoginUser.mockResolvedValueOnce({
      success: true,
      message: "ok",
      data: { user: leninUser, activeMode: "USER" },
    } as never);

    render(
      <MemoryRouter initialEntries={["/feed?tab=open"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    // Unauthenticated visitor redirected to /login with intended destination
    expect(screen.getByTestId("current-path")).toHaveTextContent("/login");
    expect(screen.getByTestId("location-state")).toHaveTextContent("/feed");

    await submitLoginForm(leninUser.email, "Pass123!");
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Issue Feed Page" })).toBeInTheDocument();
      expect(screen.getByTestId("current-path")).toHaveTextContent("/feed?tab=open");
    });

    // Rejects unsafe or public-auth return paths
    expect(sanitizeReturnPath({ from: "//evil.example.com" })).toBeNull();
    expect(sanitizeReturnPath({ from: "/login" })).toBeNull();
  });

  it("does not leak an expired user's route to a different user, and blocks stale Google OAuth redirects after logout", async () => {
    const user = userEvent.setup();

    // Case A: Antas's session expires while on /feed (clearAuth(false) records previousUserId = antasUser.id)
    useAuthStore.setState({ user: antasUser, activeMode: "USER", isAuthLoading: false });
    const viewExpired = render(
      <MemoryRouter initialEntries={["/feed"]}>
        <AppRoutes />
      </MemoryRouter>
    );
    expect(screen.getByRole("heading", { name: "Issue Feed Page" })).toBeInTheDocument();

    useAuthStore.getState().clearAuth();
    await waitFor(() => {
      expect(screen.getByTestId("current-path")).toHaveTextContent("/login");
      expect(screen.getByTestId("location-state")).toHaveTextContent("/feed");
    });

    // Different user Lenin logs in -> must land on /home, NOT Antas's /feed
    mockedLoginUser.mockResolvedValueOnce({
      success: true,
      message: "ok",
      data: { user: leninUser, activeMode: "USER" },
    } as never);
    await submitLoginForm(leninUser.email, "Pass123!");
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Default Home Page" })).toBeInTheDocument();
      expect(screen.getByTestId("current-path")).toHaveTextContent("/home");
    });
    viewExpired.unmount();

    // Case B: Google OAuth login after logout even with stale state.from still goes to /home
    clearLogoutMarker();
    useAuthStore.setState({
      user: antasUser,
      activeMode: "USER",
      isAuthLoading: false,
      suppressPostLoginRedirect: false,
      previousUserId: null,
    });
    useAuthStore.getState().clearAuth({ fromLogout: true });

    mockedGoogleLogin.mockResolvedValueOnce({
      success: true,
      message: "ok",
      data: { user: leninUser },
    } as never);

    render(
      <MemoryRouter initialEntries={[{ pathname: "/login", state: { from: "/feed" } }]}>
        <Routes>
          <Route
            path="/login"
            element={
              <PublicRoute>
                <GoogleAuthButton onError={vi.fn()} />
              </PublicRoute>
            }
          />
          <Route path="/home" element={<div>Google Post-Login Home</div>} />
          <Route path="/feed" element={<div>Should Not Open Stale Feed</div>} />
        </Routes>
      </MemoryRouter>
    );

    await user.click(screen.getByRole("button", { name: /Continue with Google/i }));
    await waitFor(() => {
      expect(screen.getByText("Google Post-Login Home")).toBeInTheDocument();
    });
  });

  it("still clears client session state and navigates cleanly to /login even if logoutUser API call fails", async () => {
    const user = userEvent.setup();
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockedLogoutUser.mockRejectedValueOnce(new Error("Network offline"));

    useAuthStore.setState({ user: antasUser, activeMode: "USER", isAuthLoading: false });
    sessionStorage.setItem("pending_otp_email", antasUser.email);

    render(
      <MemoryRouter initialEntries={["/feed"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await user.click(screen.getByRole("button", { name: /User account menu/i }));
    await user.click(screen.getByRole("menuitem", { name: /^Logout$/i }));

    await waitFor(() => {
      expect(screen.getByTestId("current-path")).toHaveTextContent("/login");
    });
    expect(useAuthStore.getState().user).toBeNull();
    expect(sessionStorage.getItem("pending_otp_email")).toBeNull();
    errSpy.mockRestore();
  });
});
