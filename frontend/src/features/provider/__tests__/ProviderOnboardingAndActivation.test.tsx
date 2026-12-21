import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axiosInstance from "../../../api/axios";
import * as providerService from "../services/providerService";
import * as authService from "../../auth/services/authService";
import ProviderStep1Page from "../pages/ProviderStep1Page";
import ProviderActivationPage from "../pages/ProviderActivationPage";
import { useProviderOnboardingStore } from "../store/providerOnboardingStore";
import { useAuthStore } from "../../../store/authStore";
import { ProviderType } from "../types/providerTypes";

vi.mock("react-hot-toast", () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe("Provider Onboarding Store, Service, Step1 & Activation", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useProviderOnboardingStore.getState().clearDraft();
    useAuthStore.setState({
      user: {
        id: "prov-1",
        fullName: "Ravi Contractor",
        email: "ravi@janfix.test",
        roles: ["USER", "SERVICE_PROVIDER"],
        isVerified: true,
        activeMode: "SERVICE_PROVIDER",
        providerAccess: { isApproved: true, isActivated: false, hasPayoutDetails: false },
        providerProfile: {
          identity: {
            providerType: ProviderType.INDIVIDUAL,
            providerName: "Kochi Fixers",
            responsiblePersonName: "Ravi Contractor",
            address: "MG Road",
            phone: "9876543210",
          },
          documents: {
            identityProof: {
              key: "providers/id.pdf",
              url: "https://example.com/id.pdf",
              originalName: "id.pdf",
              mimeType: "application/pdf",
              size: 1024,
            },
          },
          workPreferences: {
            categoriesWillingToWork: ["Roads"],
          },
          status: {
            applicationStatus: "APPROVED",
            providerStatus: "INACTIVE",
            submittedAt: "2026-08-01T00:00:00.000Z",
          },
        },
      },
      activeMode: "SERVICE_PROVIDER",
      isAuthLoading: false,
    });
  });

  it("providerService invokes onboarding and activation endpoints", async () => {
    const postSpy = vi.spyOn(axiosInstance, "post").mockResolvedValue({
      data: { success: true, message: "OK", data: { user: { id: "prov-1" } } },
    });

    await providerService.activateProvider({
      accountHolderName: "Kochi Fixers",
      upiId: "kochi@upi",
      bankAccountNumber: "",
      ifscCode: "",
    });
    expect(postSpy).toHaveBeenCalledWith("/provider/activate", {
      accountHolderName: "Kochi Fixers",
      upiId: "kochi@upi",
      bankAccountNumber: "",
      ifscCode: "",
    });
  });

  it("ProviderStep1Page requires providerType selection and updates onboarding draft store", async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/provider/onboarding/step-1"]}>
        <Routes>
          <Route path="/provider/onboarding/step-1" element={<ProviderStep1Page />} />
          <Route path="/provider/onboarding/step-2" element={<div>Onboarding Step 2</div>} />
        </Routes>
      </MemoryRouter>
    );

    await user.click(screen.getByRole("button", { name: /continue/i }));
    expect(useProviderOnboardingStore.getState().draft.providerType).toBeUndefined();

    await user.click(screen.getByRole("button", { name: /ngo \/ community organization/i }));
    await user.click(screen.getByRole("button", { name: /continue/i }));

    expect(await screen.findByText("Onboarding Step 2")).toBeInTheDocument();
    expect(useProviderOnboardingStore.getState().draft.providerType).toBe(ProviderType.NGO);
  });

  it("ProviderActivationPage validates payout fields, activates account, and supports switching back to USER mode", async () => {
    const user = userEvent.setup();
    const activateSpy = vi
      .spyOn(providerService, "activateProvider")
      .mockRejectedValueOnce({ response: { data: { message: "Invalid UPI handle" } } })
      .mockResolvedValueOnce({
        success: true,
        message: "Activated",
        data: {
          user: {
            id: "prov-1",
            fullName: "Ravi Contractor",
            email: "ravi@janfix.test",
            roles: ["USER", "SERVICE_PROVIDER"],
            isVerified: true,
            activeMode: "SERVICE_PROVIDER",
            providerAccess: { isApproved: true, isActivated: true, hasPayoutDetails: true },
          },
        },
      });

    render(
      <MemoryRouter initialEntries={["/provider/activation"]}>
        <Routes>
          <Route path="/provider/activation" element={<ProviderActivationPage />} />
          <Route path="/provider/dashboard" element={<div>Provider Workspace Dashboard</div>} />
          <Route path="/home" element={<div>Citizen Home</div>} />
        </Routes>
      </MemoryRouter>
    );

    // Invalid UPI blocks submission
    await user.type(screen.getByLabelText(/upi id/i), "bad-upi");
    await user.click(screen.getByRole("button", { name: /save payout details & activate/i }));
    expect(await screen.findByText(/valid upi id/i)).toBeInTheDocument();
    expect(activateSpy).not.toHaveBeenCalled();

    // Valid UPI + server error, then retry success
    const upiInput = screen.getByLabelText(/upi id/i);
    await user.clear(upiInput);
    await user.type(upiInput, "ravi@okhdfcbank");
    await user.click(screen.getByRole("button", { name: /save payout details & activate/i }));
    expect(await screen.findByText("Invalid UPI handle")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /save payout details & activate/i }));
    expect(await screen.findByText("Provider Workspace Dashboard")).toBeInTheDocument();
    expect(useAuthStore.getState().user?.providerAccess?.isActivated).toBe(true);
  });

  it("ProviderActivationPage allows returning to USER mode", async () => {
    const user = userEvent.setup();
    vi.spyOn(authService, "switchMode").mockResolvedValueOnce({
      success: true,
      message: "Switched",
      data: {
        activeMode: "USER",
        user: {
          id: "prov-1",
          fullName: "Ravi Contractor",
          email: "ravi@janfix.test",
          roles: ["USER", "SERVICE_PROVIDER"],
          isVerified: true,
          activeMode: "USER",
        },
      },
    });

    render(
      <MemoryRouter initialEntries={["/provider/activation"]}>
        <Routes>
          <Route path="/provider/activation" element={<ProviderActivationPage />} />
          <Route path="/home" element={<div>Citizen Home</div>} />
        </Routes>
      </MemoryRouter>
    );

    await user.click(screen.getByRole("button", { name: /return to user mode/i }));
    await waitFor(() => {
      expect(screen.getByText("Citizen Home")).toBeInTheDocument();
    });
  });
});
