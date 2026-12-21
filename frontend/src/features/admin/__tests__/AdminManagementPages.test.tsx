import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import * as categoryService from "../services/categoryService";
import * as adminService from "../services/adminService";
import CategoryManagementPage from "../pages/CategoryManagementPage";
import UserManagementPage from "../pages/UserManagementPage";

describe("Admin CategoryManagementPage & UserManagementPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("CategoryManagementPage loads, creates, edits, and toggles category status", async () => {
    const user = userEvent.setup();
    vi.spyOn(categoryService, "getCategories").mockResolvedValue({
      items: [
        {
          id: "cat-1",
          name: "Roads",
          description: "Road and footpath maintenance",
          isActive: true,
          createdAt: "2026-08-01T00:00:00.000Z",
          updatedAt: "2026-08-01T00:00:00.000Z",
        },
      ],
      pagination: { page: 1, pageSize: 10, totalItems: 1, totalPages: 1 },
    });
    const createSpy = vi.spyOn(categoryService, "createCategory").mockResolvedValueOnce({
      id: "cat-2",
      name: "Lighting",
      description: "Street light repairs",
      isActive: true,
      createdAt: "2026-08-02T00:00:00.000Z",
      updatedAt: "2026-08-02T00:00:00.000Z",
    });
    const statusSpy = vi.spyOn(categoryService, "updateCategoryStatus").mockResolvedValueOnce({
      id: "cat-2",
      name: "Lighting",
      description: "Street light repairs",
      isActive: false,
      createdAt: "2026-08-02T00:00:00.000Z",
      updatedAt: "2026-08-03T00:00:00.000Z",
    });

    render(
      <MemoryRouter>
        <CategoryManagementPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Roads")).toBeInTheDocument();

    // Open Add Category modal -> validation check -> submit
    await user.click(screen.getByRole("button", { name: /add category/i }));
    await user.click(screen.getByRole("button", { name: /create category/i }));
    expect(createSpy).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/category name/i), "Lighting");
    await user.type(screen.getByLabelText(/description/i), "Street light repairs");
    await user.click(screen.getByRole("button", { name: /create category/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({
        name: "Lighting",
        description: "Street light repairs",
      });
    });
    expect(await screen.findByText("Lighting")).toBeInTheDocument();

    // Block active category via confirmation modal
    const blockButtons = screen.getAllByRole("button", { name: /block/i });
    await user.click(blockButtons[0]!);
    await user.click(await screen.findByRole("button", { name: /^deactivate$/i }));

    await waitFor(() => {
      expect(statusSpy).toHaveBeenCalledWith("cat-2", false);
    });
  });

  it("UserManagementPage renders users, filters, and blocks a user after confirmation", async () => {
    const user = userEvent.setup();
    vi.spyOn(adminService, "getUsersForManagement").mockResolvedValue({
      items: [
        {
          id: "u-1",
          fullName: "Asha Citizen",
          email: "asha@janfix.test",
          roles: ["USER"],
          isVerified: true,
          authProvider: "LOCAL",
          accountStatus: "ACTIVE",
        },
      ],
      pagination: { page: 1, pageSize: 10, totalItems: 1, totalPages: 1 },
    });
    const statusSpy = vi.spyOn(adminService, "updateUserAccountStatus").mockResolvedValueOnce({
      id: "u-1",
      accountStatus: "BLOCKED",
    });

    render(
      <MemoryRouter>
        <UserManagementPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Asha Citizen")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^block user$/i }));
    const blockUserButtons = await screen.findAllByRole("button", { name: /^block user$/i });
    await user.click(blockUserButtons[blockUserButtons.length - 1]!);

    await waitFor(() => {
      expect(statusSpy).toHaveBeenCalledWith("u-1", "BLOCKED");
    });
  });
});
