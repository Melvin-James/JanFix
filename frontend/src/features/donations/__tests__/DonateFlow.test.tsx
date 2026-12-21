import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { ReactNode } from "react";
import axiosInstance from "../../../api/axios";
import * as donationService from "../services/donationService";
import { DonateModal } from "../components/DonateModal";
import { StripeCheckoutForm } from "../components/StripeCheckoutForm";
import { formatINRFromPaise, formatDonationDateTime } from "../utils/donationFormatters";

vi.mock("react-hot-toast", () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const mockConfirmPayment = vi.fn();
let mockStripeReady = true;

vi.mock("@stripe/react-stripe-js", () => ({
  Elements: ({ children }: { children: ReactNode }) => <div data-testid="stripe-elements">{children}</div>,
  PaymentElement: () => <div data-testid="stripe-payment-element" />,
  useStripe: () =>
    mockStripeReady
      ? {
          confirmPayment: mockConfirmPayment,
        }
      : null,
  useElements: () => (mockStripeReady ? {} : null),
}));

vi.mock("../utils/stripe", () => ({
  stripePromise: Promise.resolve(null),
}));

describe("Donation Service & Formatters", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("formats INR paise and dates cleanly", () => {
    expect(formatINRFromPaise(50000)).toBe("₹500");
    expect(formatDonationDateTime(undefined)).toBe("N/A");
    expect(formatDonationDateTime("invalid-date")).toBe("N/A");
    expect(formatDonationDateTime("2026-08-10T10:00:00.000Z")).toContain("2026");
  });

  it("donationService invokes expected API endpoints and unwraps response.data.data", async () => {
    const postSpy = vi.spyOn(axiosInstance, "post").mockResolvedValue({
      data: {
        data: {
          donationId: "don-1",
          paymentIntentId: "pi_1",
          clientSecret: "sec_1",
          amountPaise: 50000,
          currency: "inr",
        },
      },
    });
    const getSpy = vi.spyOn(axiosInstance, "get").mockResolvedValue({
      data: { data: { id: "don-1", status: "SUCCEEDED" } },
    });

    const created = await donationService.createDonationIntent({
      issueId: "iss-1",
      amountPaise: 50000,
      isAnonymous: true,
    });
    expect(created.donationId).toBe("don-1");
    expect(postSpy).toHaveBeenCalledWith("/donations/create-intent", {
      issueId: "iss-1",
      amountPaise: 50000,
      isAnonymous: true,
    });

    await donationService.retryDonationPayment("don-1");
    expect(postSpy).toHaveBeenCalledWith("/donations/don-1/retry");

    await donationService.getIssueDonations("iss-1", 2, 5);
    expect(getSpy).toHaveBeenCalledWith("/donations/issues/iss-1", { params: { page: 2, pageSize: 5 } });

    await donationService.getDonationStatus("don-1");
    expect(getSpy).toHaveBeenCalledWith("/donations/don-1/status", undefined);
  });
});

describe("DonateModal & StripeCheckoutForm User Flows", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockConfirmPayment.mockReset();
    mockStripeReady = true;
  });

  it("validates remaining target cap, creates PaymentIntent, and transitions to checkout + success route", async () => {
    const user = userEvent.setup();
    const createIntentSpy = vi.spyOn(donationService, "createDonationIntent").mockResolvedValueOnce({
      donationId: "don-100",
      paymentIntentId: "pi_100",
      clientSecret: "pi_100_secret",
      amountPaise: 25000,
      currency: "inr",
    });
    vi.spyOn(donationService, "getDonationStatus").mockResolvedValueOnce({
      id: "don-100",
      issueId: "iss-1",
      status: "SUCCEEDED",
      amountPaise: 25000,
      currency: "inr",
      createdAt: new Date().toISOString(),
    });
    mockConfirmPayment.mockResolvedValueOnce({
      paymentIntent: { id: "pi_100", status: "succeeded" },
    });

    const onSuccess = vi.fn();
    const onClose = vi.fn();

    render(
      <MemoryRouter initialEntries={["/issues/iss-1"]}>
        <Routes>
          <Route
            path="/issues/iss-1"
            element={
              <DonateModal
                issueId="iss-1"
                issueTitle="Culvert Repair"
                fundingTargetRupees={1000}
                amountRaisedRupees={700}
                isOpen={true}
                onClose={onClose}
                onSuccess={onSuccess}
              />
            }
          />
          <Route path="/donations/:donationId/success" element={<div>Donation Success Screen</div>} />
        </Routes>
      </MemoryRouter>
    );

    // Preset ₹500 exceeds remaining ₹300 and must be disabled
    expect(screen.getByRole("button", { name: "₹500" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "₹250" })).toBeEnabled();

    // Custom amount exceeding ₹300 triggers inline cap error
    const customInput = screen.getByPlaceholderText("e.g. 750");
    await user.type(customInput, "400");
    await user.click(screen.getByRole("button", { name: /proceed to pay/i }));
    expect(await screen.findByText(/only need/i)).toBeInTheDocument();
    expect(createIntentSpy).not.toHaveBeenCalled();

    // Select ₹250 + anonymous and proceed to Stripe Elements checkout
    await user.click(screen.getByRole("button", { name: "₹250" }));
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /proceed to pay/i }));

    await waitFor(() => {
      expect(createIntentSpy).toHaveBeenCalledWith({
        issueId: "iss-1",
        amountPaise: 25000,
        isAnonymous: true,
      });
    });

    expect(await screen.findByTestId("stripe-payment-element")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /pay ₹250/i }));

    expect(await screen.findByText("Donation Success Screen")).toBeInTheDocument();
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("StripeCheckoutForm displays card decline and Stripe error messages cleanly", async () => {
    const user = userEvent.setup();
    const onFailed = vi.fn();
    mockConfirmPayment.mockResolvedValueOnce({
      error: { message: "Your card has insufficient funds." },
    });

    render(
      <StripeCheckoutForm
        donationId="don-1"
        amountPaise={50000}
        onPaymentCompleted={vi.fn()}
        onPaymentProcessing={vi.fn()}
        onPaymentFailed={onFailed}
        onCancel={vi.fn()}
      />
    );

    await user.click(screen.getByRole("button", { name: /pay ₹500/i }));
    expect(await screen.findByText("Your card has insufficient funds.")).toBeInTheDocument();
    expect(onFailed).toHaveBeenCalledWith("Your card has insufficient funds.");
  });
});
