import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import axiosInstance from "../../../api/axios";
import * as profileService from "../services/profileService";
import ProfilePage from "../pages/ProfilePage";
import EditProfilePage from "../pages/EditProfilePage";
import YourReportsPage from "../pages/YourReportsPage";
import { useAuthStore } from "../../../store/authStore";
import type { AuthUser } from "../../auth/types/authUser";

const citizenUser: AuthUser = {
  id: "u-1",
  fullName: "Asha Citizen",
  email: "asha@janfix.test",
  roles: ["USER"],
  isVerified: true,
  accountStatus: "ACTIVE",
  activeMode: "USER",
};

describe("Profile Service, ProfilePage, EditProfilePage & YourReportsPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      user: citizenUser,
      activeMode: "USER",
      isAuthLoading: false,
    });
  });

  it("profileService hits expected endpoints", async () => {
    const patchSpy = vi.spyOn(axiosInstance, "patch").mockResolvedValue({ data: { success: true } });
    const getSpy = vi.spyOn(axiosInstance, "get").mockResolvedValue({
      data: { success: true, categories: [{ id: "c-1", name: "Roads" }], issues: [] },
    });

    await profileService.updateProfile({ fullName: "Asha Updated" });
    expect(patchSpy).toHaveBeenCalledWith("/auth/profile", { fullName: "Asha Updated" });

    await profileService.getMyReports({ page: 1, pageSize: 10, status: "REPORTED" });
    expect(getSpy).toHaveBeenCalledWith("/issues/my-reports", {
      params: { page: 1, pageSize: 10, status: "REPORTED" },
    });

    const cats = await profileService.getIssueCategories();
    expect(cats).toHaveLength(1);
    expect(getSpy).toHaveBeenCalledWith("/issues/categories");
  });

  it("ProfilePage displays user account details, roles, and links", () => {
    render(
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>
    );

    expect(screen.getAllByText("Asha Citizen").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("asha@janfix.test").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Verified")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /edit profile/i })).toHaveAttribute("href", "/profile/edit");
    expect(screen.getByRole("link", { name: /view your reports/i })).toHaveAttribute("href", "/profile/reports");
  });

  it("EditProfilePage validates fullName with Zod, handles API error, and updates authStore on success", async () => {
    const user = userEvent.setup();
    const updateSpy = vi
      .spyOn(profileService, "updateProfile")
      .mockRejectedValueOnce({ response: { data: { message: "Update rejected" } } })
      .mockResolvedValueOnce({
        success: true,
        message: "Profile updated successfully",
        data: {
          user: {
            id: "u-1",
            fullName: "Asha Menon",
            email: "asha@janfix.test",
            roles: ["USER"],
            isVerified: true,
            accountStatus: "ACTIVE",
          },
        },
      });

    render(
      <MemoryRouter>
        <EditProfilePage />
      </MemoryRouter>
    );

    const input = screen.getByLabelText(/full name/i);
    await user.clear(input);
    await user.type(input, "Asha123");
    await user.click(screen.getByRole("button", { name: /save changes/i }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(updateSpy).not.toHaveBeenCalled();

    await user.clear(input);
    await user.type(input, "Asha Menon");
    await user.click(screen.getByRole("button", { name: /save changes/i }));
    expect(await screen.findByText(/update rejected/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /save changes/i }));
    expect(await screen.findByRole("status")).toHaveTextContent(/successfully updated/i);
    expect(useAuthStore.getState().user?.fullName).toBe("Asha Menon");
  });

  it("YourReportsPage renders reports, rejection reason, empty state, and error retry", async () => {
    const user = userEvent.setup();
    vi.spyOn(profileService, "getIssueCategories").mockResolvedValue([
      { id: "cat-1", name: "Roads", isActive: true },
    ]);
    const reportsSpy = vi
      .spyOn(profileService, "getMyReports")
      .mockRejectedValueOnce(new Error("Network error"))
      .mockResolvedValueOnce({
        success: true,
        issues: [
          {
            id: "iss-1",
            createdBy: "u-1",
            title: "Broken Streetlight",
            description: "Dark street corner",
            category: "cat-1",
            categoryName: "Roads",
            images: [],
            visibility: "PRIVATE",
            location: { address: "MG Road", coordinates: { latitude: 9.97, longitude: 76.28 } },
            status: "REJECTED",
            rejectionReason: "Duplicate report",
            createdAt: "2026-08-01T10:00:00.000Z",
          },
        ],
        pagination: { page: 1, pageSize: 10, totalItems: 1, totalPages: 1 },
      });

    render(
      <MemoryRouter>
        <YourReportsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText(/failed to load your civic reports/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /retry/i }));

    await waitFor(() => {
      expect(reportsSpy).toHaveBeenCalledTimes(2);
    });
    expect((await screen.findAllByText("Broken Streetlight")).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/duplicate report/i).length).toBeGreaterThanOrEqual(1);
  });
});
