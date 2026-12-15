import type { ReactNode } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import AdminSidebar from "../../components/AdminSidebar";
import AdminHeader from "../../components/AdminHeader";
import { ProviderWalletPage } from "../../../provider/pages/ProviderWalletPage";
import { providerExecutionService } from "../../../provider/services/providerExecutionService";
import { AdminNocManagementPage } from "../AdminNocManagementPage";
import { adminExecutionService } from "../../services/adminExecutionService";

vi.mock("react-hot-toast", () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("../../../../store/authStore", () => ({
  useAuthStore: (selector: (s: { clearAuth: () => void; user: null; activeMode: string }) => unknown) =>
    selector({ clearAuth: vi.fn(), user: null, activeMode: "USER" }),
}));

vi.mock("../../../auth/services/authService", () => ({
  logoutUser: vi.fn(),
}));

vi.mock("../../../notifications/components/NotificationBell", () => ({
  NotificationBell: () => <div data-testid="notification-bell" />,
}));

vi.mock("../../../provider/components/workspace/ProviderLayout", () => ({
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock("../../../provider/services/providerExecutionService", () => ({
  providerExecutionService: {
    getRevenueOverview: vi.fn(),
    getRevenueProjects: vi.fn(),
    getRevenueProjectDetail: vi.fn(),
    getWallet: vi.fn(),
  },
}));

vi.mock("../../services/adminExecutionService", () => ({
  adminExecutionService: {
    getNocManagementList: vi.fn(),
  },
}));

const mockedProvExec = vi.mocked(providerExecutionService);
const mockedAdminExec = vi.mocked(adminExecutionService);

describe("Admin Navigation & Deep Links", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders grouped collapsible AdminSidebar without dead placeholders", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/admin/fund-release-settings"]}>
        <AdminSidebar open={true} onNavigate={vi.fn()} />
      </MemoryRouter>
    );

    expect(screen.getByRole("button", { name: "Overview" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Operations" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Finance" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Directory & Catalog" })).toHaveAttribute("aria-expanded", "true");

    expect(screen.getByRole("link", { name: "Fund Release Settings" })).toHaveAttribute(
      "href",
      "/admin/fund-release-settings"
    );
    expect(screen.queryByText(/^Settings$/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Operations" }));
    expect(screen.getByRole("button", { name: "Operations" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link", { name: "Issues" })).not.toBeInTheDocument();
  });

  it("renders accessible account dropdown in AdminHeader with My Profile and Logout without dead Help button", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AdminHeader sidebarOpen={false} onToggleSidebar={vi.fn()} />
      </MemoryRouter>
    );

    const accountMenuBtn = screen.getByRole("button", { name: /account menu/i });
    expect(accountMenuBtn).toHaveAttribute("aria-haspopup", "menu");
    expect(accountMenuBtn).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: /Help/i })).not.toBeInTheDocument();

    await user.click(accountMenuBtn);
    expect(accountMenuBtn).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("menuitem", { name: /My Profile/i })).toBeInTheDocument();
    expect(screen.getByRole("separator")).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Logout/i })).toBeInTheDocument();
  });

  it("initializes ProviderWalletPage active tab from ?tab=transactions query parameter", async () => {
    mockedProvExec.getRevenueOverview.mockResolvedValueOnce({
      providerUserId: "p-1",
      wallet: { id: "w-1", balancePaise: 0, totalCreditedPaise: 0 },
      reconciliation: {
        storedBalancePaise: 0,
        storedTotalCreditedPaise: 0,
        completedCreditsPaise: 0,
        completedDebitsPaise: 0,
        expectedBalancePaise: 0,
        discrepancyPaise: 0,
        isReconciled: true,
        warnings: [],
      },
      credited: {
        operationalSupportPaise: 0,
        completionReleasePaise: 0,
        totalCreditedPaise: 0,
        completedTransactionsCount: 0,
      },
      projects: {
        totalSelectedCount: 0,
        communitySelectedCount: 0,
        ngoOwnFundedCount: 0,
        activeProjectsCount: 0,
        completedProjectsCount: 0,
        totalSelectedCommunityBudgetPaise: 0,
        activeCommunityBudgetPaise: 0,
        completedCommunityEarningsPaise: 0,
      },
      expectedReleases: {
        expectedOperationalSupportPaise: 0,
        expectedCompletionReleasePaise: 0,
        remainingEligiblePaise: 0,
        awaitingCompletionApprovalPaise: 0,
        pendingExecutionCompletionPaise: 0,
        notYetEligiblePaise: 0,
        totalRemainingCommunityAllocationPaise: 0,
        anomalyCount: 0,
      },
      anomalyWarnings: [],
      currency: "INR",
    });
    mockedProvExec.getRevenueProjects.mockResolvedValue({
      items: [],
      pagination: { page: 1, pageSize: 10, totalItems: 0, totalPages: 1 },
    });
    mockedProvExec.getWallet.mockResolvedValue({
      wallet: { id: "w-1", providerUserId: "p-1", balancePaise: 0, totalCreditedPaise: 0 },
      transactions: [],
      total: 0,
      page: 1,
      limit: 10,
      totalPages: 1,
    });

    render(
      <MemoryRouter initialEntries={["/provider/wallet?tab=transactions"]}>
        <ProviderWalletPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole("tab", { name: /Wallet Transaction History/i })).toHaveAttribute(
        "aria-selected",
        "true"
      );
    });
    expect(mockedProvExec.getWallet).toHaveBeenCalled();
  });

  it("initializes AdminNocManagementPage filter from ?reviewStatus=REJECTED and falls back safely for invalid params", async () => {
    mockedAdminExec.getNocManagementList.mockResolvedValue({
      items: [],
      totalItems: 0,
      totalPages: 1,
      page: 1,
      limit: 10,
    });

    render(
      <MemoryRouter initialEntries={["/admin/noc-management?reviewStatus=REJECTED"]}>
        <AdminNocManagementPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(mockedAdminExec.getNocManagementList).toHaveBeenCalledWith(
        expect.objectContaining({ reviewStatus: "REJECTED" }),
        expect.anything()
      );
    });

    vi.clearAllMocks();
    render(
      <MemoryRouter initialEntries={["/admin/noc-management?reviewStatus=INVALID_STATUS"]}>
        <AdminNocManagementPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(mockedAdminExec.getNocManagementList).toHaveBeenCalledWith(
        expect.objectContaining({ reviewStatus: "PENDING" }),
        expect.anything()
      );
    });
  });
});
