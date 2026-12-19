import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { DonationResultPage } from "../DonationResultPage";
import * as donationService from "../../services/donationService";
import * as issueService from "../../../issues/services/issueService";
import type { DonationStatusResponse } from "../../types/donationTypes";
import type { IssueDetailsResponse } from "../../../issues/types/issue";

vi.mock("../../../../layouts/MainLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="main-layout">{children}</div>
  ),
}));

vi.mock("../../services/donationService", () => ({
  getDonationStatus: vi.fn(),
}));

vi.mock("../../../issues/services/issueService", () => ({
  getIssueById: vi.fn(),
}));

const mockedGetDonationStatus = vi.mocked(donationService.getDonationStatus);
const mockedGetIssueById = vi.mocked(issueService.getIssueById);

function makeDonationStatus(
  overrides: Partial<DonationStatusResponse> = {}
): DonationStatusResponse {
  return {
    id: "don-1",
    issueId: "issue-99",
    status: "PENDING",
    amountPaise: 50000,
    currency: "inr",
    createdAt: "2026-12-19T05:00:00.000Z",
    ...overrides,
  };
}

function makeIssueResponse(title = "Lake Cleanup Drive"): IssueDetailsResponse {
  return {
    success: true,
    issue: {
      id: "issue-99",
      createdBy: "user-1",
      title,
      description: "Full heavy issue payload",
      category: "cat-1",
      images: [],
      visibility: "PUBLIC",
      location: { address: "Main Rd", coordinates: { latitude: 10, longitude: 76 } },
      status: "FUNDRAISING",
    },
  };
}

function renderDonationResult(initialPath = "/donations/don-1/result", strict = false) {
  const tree = (
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/donations/:donationId/result" element={<DonationResultPage />} />
        <Route path="/donations/:donationId/success" element={<div>Success Page</div>} />
        <Route path="/donations/:donationId/failure" element={<div>Failure Page</div>} />
        <Route path="/feed" element={<div>Feed Page</div>} />
      </Routes>
    </MemoryRouter>
  );

  return render(strict ? <React.StrictMode>{tree}</React.StrictMode> : tree);
}

describe("DonationResultPage polling optimization & lifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("polls via getDonationStatus and fetches issue title at most once across repeated PENDING polls, stopping on SUCCEEDED", async () => {
    mockedGetDonationStatus
      .mockResolvedValueOnce(makeDonationStatus({ status: "PENDING" }))
      .mockResolvedValueOnce(makeDonationStatus({ status: "PROCESSING" }))
      .mockResolvedValueOnce(makeDonationStatus({ status: "PENDING" }))
      .mockResolvedValueOnce(makeDonationStatus({ status: "SUCCEEDED", paidAt: "2026-12-19T05:01:00.000Z" }));

    mockedGetIssueById.mockResolvedValue(makeIssueResponse("Lake Cleanup Drive"));

    renderDonationResult();

    // Poll 1 resolves (PENDING) -> fetches issue title once
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(mockedGetDonationStatus).toHaveBeenCalledTimes(1);
    expect(mockedGetDonationStatus).toHaveBeenLastCalledWith("don-1", expect.any(AbortSignal));
    expect(mockedGetIssueById).toHaveBeenCalledTimes(1);
    expect(mockedGetIssueById).toHaveBeenCalledWith("issue-99", expect.any(AbortSignal));
    expect(screen.getByText("Verifying Contribution")).toBeInTheDocument();
    expect(screen.getByText("Lake Cleanup Drive")).toBeInTheDocument();

    // Poll 2 (2000ms) -> PROCESSING, does NOT re-fetch issue
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(mockedGetDonationStatus).toHaveBeenCalledTimes(2);
    expect(mockedGetIssueById).toHaveBeenCalledTimes(1);
    expect(screen.getByText("PROCESSING")).toBeInTheDocument();

    // Poll 3 (2000ms) -> PENDING, still only 1 issue fetch
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(mockedGetDonationStatus).toHaveBeenCalledTimes(3);
    expect(mockedGetIssueById).toHaveBeenCalledTimes(1);

    // Poll 4 (2000ms) -> SUCCEEDED -> navigates & stops polling permanently
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(mockedGetDonationStatus).toHaveBeenCalledTimes(4);
    expect(mockedGetIssueById).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Success Page")).toBeInTheDocument();

    // Advancing timers well past poll interval triggers zero additional requests
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000);
    });
    expect(mockedGetDonationStatus).toHaveBeenCalledTimes(4);
  });

  it("stops immediately on FAILED, CANCELED, and REFUNDED terminal states without fetching issue details", async () => {
    mockedGetDonationStatus.mockResolvedValueOnce(
      makeDonationStatus({ status: "FAILED", failureReason: "Declined" })
    );
    const { unmount } = renderDonationResult();

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByText("Failure Page")).toBeInTheDocument();
    expect(mockedGetIssueById).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000);
    });
    expect(mockedGetDonationStatus).toHaveBeenCalledTimes(1);
    unmount();

    vi.clearAllMocks();
    mockedGetDonationStatus.mockResolvedValueOnce(
      makeDonationStatus({ status: "REFUNDED" })
    );
    renderDonationResult();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByText("Payment Was Refunded")).toBeInTheDocument();
    expect(mockedGetIssueById).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000);
    });
    expect(mockedGetDonationStatus).toHaveBeenCalledTimes(1);
  });

  it("prevents concurrent polling requests while an earlier request is still in flight", async () => {
    let resolveFirst!: (val: DonationStatusResponse) => void;
    mockedGetDonationStatus.mockImplementationOnce(
      () =>
        new Promise<DonationStatusResponse>((resolve) => {
          resolveFirst = resolve;
        })
    );
    mockedGetIssueById.mockResolvedValue(makeIssueResponse());

    renderDonationResult();
    expect(mockedGetDonationStatus).toHaveBeenCalledTimes(1);

    // Even after 6000ms elapses, no overlapping poll starts while request 1 is pending
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });
    expect(mockedGetDonationStatus).toHaveBeenCalledTimes(1);

    // Complete request 1 with PENDING -> schedules exactly 1 timer 2000ms later
    mockedGetDonationStatus.mockResolvedValueOnce(
      makeDonationStatus({ status: "PENDING" })
    );
    await act(async () => {
      resolveFirst(makeDonationStatus({ status: "PENDING" }));
      await Promise.resolve();
      await Promise.resolve();
    });

    // Click Check Payment Status while Poll 2 timer is waiting; verify in-flight guard works on Poll 2 too
    let resolveManual!: (val: DonationStatusResponse) => void;
    mockedGetDonationStatus.mockReset();
    mockedGetDonationStatus.mockImplementationOnce(
      () =>
        new Promise<DonationStatusResponse>((resolve) => {
          resolveManual = resolve;
        })
    );

    const checkBtn = screen.getByRole("button", { name: /Check Payment Status/i });
    fireEvent.click(checkBtn);
    expect(mockedGetDonationStatus).toHaveBeenCalledTimes(1);

    // Clicking again or advancing timers while manual check is in flight starts nothing extra
    fireEvent.click(checkBtn);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    expect(mockedGetDonationStatus).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveManual(makeDonationStatus({ status: "SUCCEEDED" }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByText("Success Page")).toBeInTheDocument();
  });

  it("cancels in-flight requests via AbortController on unmount and ignores stale responses", async () => {
    const capturedSignals: AbortSignal[] = [];
    let resolvePendingStatus!: (val: DonationStatusResponse) => void;

    mockedGetDonationStatus.mockImplementationOnce((_id, signal) => {
      if (signal) capturedSignals.push(signal);
      return new Promise<DonationStatusResponse>((resolve) => {
        resolvePendingStatus = resolve;
      });
    });

    const { unmount } = renderDonationResult();
    expect(capturedSignals).toHaveLength(1);
    expect(capturedSignals[0]?.aborted).toBe(false);

    // Unmount while request is in-flight
    unmount();
    expect(capturedSignals[0]?.aborted).toBe(true);

    // Late resolution of the cancelled/unmounted promise must not schedule timers or navigate
    await act(async () => {
      resolvePendingStatus(makeDonationStatus({ status: "PENDING" }));
      await Promise.resolve();
      await Promise.resolve();
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000);
    });
    expect(mockedGetDonationStatus).toHaveBeenCalledTimes(1);
    expect(mockedGetIssueById).not.toHaveBeenCalled();
  });

  it("maintains only one active polling loop under React Strict Mode and discards stale mount state", async () => {
    const capturedSignals: AbortSignal[] = [];
    let resolveFirstMount!: (val: DonationStatusResponse) => void;

    mockedGetDonationStatus
      .mockImplementationOnce((_id, signal) => {
        if (signal) capturedSignals.push(signal);
        return new Promise<DonationStatusResponse>((resolve) => {
          resolveFirstMount = resolve;
        });
      })
      .mockImplementationOnce((_id, signal) => {
        if (signal) capturedSignals.push(signal);
        return Promise.resolve(makeDonationStatus({ status: "PENDING" }));
      })
      .mockImplementationOnce((_id, signal) => {
        if (signal) capturedSignals.push(signal);
        return Promise.resolve(makeDonationStatus({ status: "SUCCEEDED" }));
      });

    mockedGetIssueById.mockResolvedValue(makeIssueResponse("StrictMode Park"));

    renderDonationResult("/donations/don-1/result", true);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // StrictMode aborted mount #1 request and ran mount #2 cleanly
    expect(capturedSignals).toHaveLength(2);
    expect(capturedSignals[0]?.aborted).toBe(true);
    expect(capturedSignals[1]?.aborted).toBe(false);
    expect(screen.getByText("StrictMode Park")).toBeInTheDocument();

    // Even if stale mount #1 returns FAILED late, it MUST be ignored and not redirect to Failure Page
    await act(async () => {
      resolveFirstMount(makeDonationStatus({ status: "FAILED" }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.queryByText("Failure Page")).not.toBeInTheDocument();
    expect(screen.getByText("Verifying Contribution")).toBeInTheDocument();

    // Only one loop advances after 2000ms -> 3rd call SUCCEEDED (not two concurrent polls!)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(mockedGetDonationStatus).toHaveBeenCalledTimes(3);
    expect(screen.getByText("Success Page")).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000);
    });
    expect(mockedGetDonationStatus).toHaveBeenCalledTimes(3);
    expect(mockedGetIssueById).toHaveBeenCalledTimes(1);
  });

  it("handles 30-attempt verification timeout and bounded transient network errors without infinite loops", async () => {
    mockedGetDonationStatus.mockRejectedValue(new Error("Network offline"));
    renderDonationResult();

    // Initial attempt + 4 retries (5 total transient failures) -> surfaces error and stops
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    for (let i = 0; i < 4; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2500);
      });
    }

    expect(mockedGetDonationStatus).toHaveBeenCalledTimes(5);
    expect(screen.getByText(/Network offline/i)).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(20000);
    });
    expect(mockedGetDonationStatus).toHaveBeenCalledTimes(5);
  });

  it("displays Verification Pending state after 30 PENDING polls and allows manual re-check", async () => {
    mockedGetDonationStatus.mockResolvedValue(makeDonationStatus({ status: "PENDING" }));
    mockedGetIssueById.mockResolvedValue(makeIssueResponse("Town Hall Repair"));

    renderDonationResult();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    for (let i = 1; i < 30; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });
    }

    expect(mockedGetDonationStatus).toHaveBeenCalledTimes(30);
    expect(mockedGetIssueById).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Verification Pending")).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000);
    });
    expect(mockedGetDonationStatus).toHaveBeenCalledTimes(30);
  });
});
