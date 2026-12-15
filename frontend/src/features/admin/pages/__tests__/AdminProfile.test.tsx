import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import AppRouter from "../../../../routes/AppRouter";
import AdminHeader from "../../components/AdminHeader";
import AdminLayout from "../../components/AdminLayout";
import AdminProfilePage from "../AdminProfilePage";
import EditAdminProfilePage from "../EditAdminProfilePage";
import { useAuthStore } from "../../../../store/authStore";
import * as authService from "../../../auth/services/authService";
import * as profileService from "../../../profile/services/profileService";
import type { UpdateProfileResponse } from "../../../profile/types/profile";
import type { AuthUser } from "../../../auth/types/authUser";

vi.mock("../../../auth/services/authService", () => ({
  logoutUser: vi.fn(),
  switchApplicationMode: vi.fn(),
}));

vi.mock("../../../profile/services/profileService", () => ({
  updateProfile: vi.fn(),
  getMyReports: vi.fn(),
  getIssueCategories: vi.fn(),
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

vi.mock("../AdminDashboardPage", () => ({
  default: () => <div data-testid="admin-dashboard-page">Operations Control Centre</div>,
}));

const mockedLogoutUser = vi.mocked(authService.logoutUser);
const mockedUpdateProfile = vi.mocked(profileService.updateProfile);

const adminUserFixture: AuthUser = {
  id: "admin-101",
  fullName: "Priya Nair",
  email: "priya.nair@janfix.org",
  roles: ["ADMIN"],
  isVerified: true,
  accountStatus: "ACTIVE",
  activeMode: "USER",
};

const citizenUserFixture: AuthUser = {
  id: "user-202",
  fullName: "Arjun Menon",
  email: "arjun.menon@example.com",
  roles: ["USER"],
  isVerified: true,
  accountStatus: "ACTIVE",
  activeMode: "USER",
};

function LocationDisplay() {
  const location = useLocation();
  return <div data-testid="location-display">{location.pathname}</div>;
}

describe("Admin Profile Feature", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: adminUserFixture,
      activeMode: "USER",
      isAuthLoading: false,
    });
    window.history.pushState({}, "", "/");
  });

  it("renders accessible AdminHeader account dropdown with name, email, notification bell, profile link, and logout", async () => {
    const user = userEvent.setup();
    mockedLogoutUser.mockResolvedValue({ success: true, message: "Logged out" } as never);

    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <Routes>
          <Route
            path="*"
            element={
              <>
                <AdminHeader sidebarOpen={false} onToggleSidebar={vi.fn()} />
                <LocationDisplay />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole("button", { name: "Notifications" })).toBeInTheDocument();

    const menuButton = screen.getByRole("button", { name: /Priya Nair account menu/i });
    expect(menuButton).toHaveAttribute("aria-haspopup", "menu");
    expect(menuButton).toHaveAttribute("aria-expanded", "false");
    expect(within(menuButton).getByText("Priya Nair")).toBeInTheDocument();
    expect(within(menuButton).getByText("priya.nair@janfix.org")).toBeInTheDocument();

    // Open menu via click
    await user.click(menuButton);
    expect(menuButton).toHaveAttribute("aria-expanded", "true");
    const menu = screen.getByRole("menu");
    expect(within(menu).getByText("Priya Nair")).toBeInTheDocument();
    expect(within(menu).getByText("priya.nair@janfix.org")).toBeInTheDocument();
    expect(within(menu).getByRole("separator")).toBeInTheDocument();

    // Navigate to My Profile and verify menu closes
    await user.click(within(menu).getByRole("menuitem", { name: /My Profile/i }));
    expect(screen.getByTestId("location-display")).toHaveTextContent("/admin/profile");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    // Re-open with ArrowDown keyboard and close with Escape
    menuButton.focus();
    await user.keyboard("{ArrowDown}");
    const reopenedMenu = screen.getByRole("menu");
    expect(within(reopenedMenu).getByRole("menuitem", { name: /My Profile/i })).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(within(reopenedMenu).getByRole("menuitem", { name: /Logout/i })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(menuButton).toHaveFocus();

    // Click outside closes menu
    await user.click(menuButton);
    expect(screen.getByRole("menu")).toBeInTheDocument();
    await user.click(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    // Logout calls logoutUser, clears Zustand auth store, and redirects to /login
    await user.click(menuButton);
    await user.click(screen.getByRole("menuitem", { name: /Logout/i }));
    await waitFor(() => {
      expect(mockedLogoutUser).toHaveBeenCalledTimes(1);
    });
    expect(useAuthStore.getState().user).toBeNull();
    expect(screen.getByTestId("location-display")).toHaveTextContent("/login");
  });

  it("displays authenticated admin account details on AdminProfilePage and handles missing fields safely", () => {
    const { rerender } = render(
      <MemoryRouter>
        <AdminProfilePage />
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { name: "Admin Profile" })).toBeInTheDocument();
    expect(screen.getByText("PN")).toBeInTheDocument();
    expect(screen.getAllByText("Priya Nair").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("priya.nair@janfix.org").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("Admin").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("ACTIVE")).toBeInTheDocument();
    expect(screen.getByText("Verified")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Edit Profile/i })).toHaveAttribute(
      "href",
      "/admin/profile/edit"
    );

    // Optional fields missing gracefully render fallbacks without fabricating values
    useAuthStore.setState({
      user: {
        id: "admin-min",
        fullName: "",
        email: "min.admin@janfix.org",
        roles: ["ADMIN"],
        isVerified: false,
      },
      activeMode: "USER",
      isAuthLoading: false,
    });

    rerender(
      <MemoryRouter>
        <AdminProfilePage />
      </MemoryRouter>
    );

    expect(screen.getByText("Not specified")).toBeInTheDocument();
    expect(screen.getByText("Not available")).toBeInTheDocument();
    expect(screen.getByText("Not Verified")).toBeInTheDocument();
  });

  it("validates and updates full name on EditAdminProfilePage, syncing Zustand and AdminHeader immediately", async () => {
    const user = userEvent.setup();
    let resolveUpdate!: (value: UpdateProfileResponse) => void;
    mockedUpdateProfile.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveUpdate = resolve;
        })
    );

    render(
      <MemoryRouter initialEntries={["/admin/profile/edit"]}>
        <AdminLayout>
          <EditAdminProfilePage />
        </AdminLayout>
      </MemoryRouter>
    );

    const input = screen.getByLabelText(/Full Name/i);
    const submitBtn = screen.getByRole("button", { name: /Save Changes/i });

    // Read-only account metadata is shown without editable inputs for email/status/roles
    expect(screen.getByText("Read-Only Account Information")).toBeInTheDocument();
    expect(screen.getAllByText("priya.nair@janfix.org").length).toBeGreaterThanOrEqual(1);

    // Rejects invalid name locally
    await user.clear(input);
    await user.type(input, "A1");
    await user.click(submitBtn);
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Full name must be at least 3 characters/i
    );
    expect(mockedUpdateProfile).not.toHaveBeenCalled();

    // Avoids API call when name is unchanged
    await user.clear(input);
    await user.type(input, "Priya Nair");
    await user.click(submitBtn);
    expect(screen.getByRole("status")).toHaveTextContent(/No changes made/i);
    expect(mockedUpdateProfile).not.toHaveBeenCalled();

    // Valid edit disables button while pending, then updates Zustand store & AdminHeader
    await user.clear(input);
    await user.type(input, "Priya Menon");
    await user.click(submitBtn);

    expect(submitBtn).toBeDisabled();
    expect(mockedUpdateProfile).toHaveBeenCalledWith({ fullName: "Priya Menon" });

    resolveUpdate({
      success: true,
      message: "Profile updated",
      data: {
        user: {
          id: "admin-101",
          fullName: "Priya Menon",
          email: "priya.nair@janfix.org",
          roles: ["ADMIN"],
          isVerified: true,
          accountStatus: "ACTIVE",
        },
      },
    });

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(
        /administrator display name has been updated/i
      );
    });

    expect(submitBtn).not.toBeDisabled();
    expect(useAuthStore.getState().user).toMatchObject({
      id: "admin-101",
      fullName: "Priya Menon",
      email: "priya.nair@janfix.org",
      roles: ["ADMIN"],
      activeMode: "USER",
    });

    // Header reflects updated name immediately
    expect(
      screen.getByRole("button", { name: /Priya Menon account menu/i })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Back to Admin Profile/i })).toHaveAttribute(
      "href",
      "/admin/profile"
    );
  });

  it("shows API error and avoids false success when profile update fails", async () => {
    const user = userEvent.setup();
    mockedUpdateProfile.mockRejectedValueOnce({
      response: { data: { message: "Server rejected profile update" } },
    });

    render(
      <MemoryRouter>
        <EditAdminProfilePage />
      </MemoryRouter>
    );

    const input = screen.getByLabelText(/Full Name/i);
    await user.clear(input);
    await user.type(input, "Priya Kapoor");
    await user.click(screen.getByRole("button", { name: /Save Changes/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Server rejected profile update");
    });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(useAuthStore.getState().user?.fullName).toBe("Priya Nair");
  });

  it("protects /admin/profile and /admin/profile/edit with ADMIN role inside AdminLayout and preserves citizen & admin routes", () => {
    // 1. Authenticated ADMIN opens /admin/profile inside AdminLayout
    window.history.pushState({}, "", "/admin/profile");
    const { unmount } = render(<AppRouter />);
    expect(screen.getByRole("heading", { name: "Admin Profile" })).toBeInTheDocument();
    expect(screen.getByText("Admin Console")).toBeInTheDocument();
    expect(screen.queryByText("Your Civic Reports")).not.toBeInTheDocument();
    unmount();

    // 2. Authenticated ADMIN opens /admin/profile/edit inside AdminLayout
    window.history.pushState({}, "", "/admin/profile/edit");
    const editRender = render(<AppRouter />);
    expect(screen.getByRole("heading", { name: "Edit Admin Profile" })).toBeInTheDocument();
    expect(screen.getByText("Admin Console")).toBeInTheDocument();
    editRender.unmount();

    // 3. Existing /admin route still renders inside AdminLayout
    window.history.pushState({}, "", "/admin");
    const adminDashRender = render(<AppRouter />);
    expect(screen.getByTestId("admin-dashboard-page")).toBeInTheDocument();
    adminDashRender.unmount();

    // 4. Non-admin cannot open /admin/profile or /admin/profile/edit
    useAuthStore.setState({
      user: citizenUserFixture,
      activeMode: "USER",
      isAuthLoading: false,
    });

    window.history.pushState({}, "", "/admin/profile");
    const nonAdminProfile = render(<AppRouter />);
    expect(screen.getByTestId("citizen-home-page")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Admin Profile" })).not.toBeInTheDocument();
    nonAdminProfile.unmount();

    window.history.pushState({}, "", "/admin/profile/edit");
    const nonAdminEdit = render(<AppRouter />);
    expect(screen.getByTestId("citizen-home-page")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Edit Admin Profile" })).not.toBeInTheDocument();
    nonAdminEdit.unmount();

    // 5. Citizen /profile still uses citizen ProfilePage untouched
    window.history.pushState({}, "", "/profile");
    const citizenProfileRender = render(<AppRouter />);
    expect(screen.getByRole("heading", { name: "User Profile" })).toBeInTheDocument();
    expect(screen.getByText("Your Civic Reports")).toBeInTheDocument();
    citizenProfileRender.unmount();

    // 6. Unauthenticated user visiting /admin/profile is redirected to /login
    useAuthStore.setState({ user: null, activeMode: "USER", isAuthLoading: false });
    window.history.pushState({}, "", "/admin/profile");
    const unauthRender = render(<AppRouter />);
    expect(screen.getByTestId("login-page")).toBeInTheDocument();
    unauthRender.unmount();
  });
});
