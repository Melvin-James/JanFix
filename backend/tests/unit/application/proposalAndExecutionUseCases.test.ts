import { describe, it, expect, vi } from "vitest";
import { Types } from "mongoose";
import { SubmitProposalUseCase } from "../../../src/application/use-cases/provider/SubmitProposalUseCase.ts";
import { UpdateProposalUseCase } from "../../../src/application/use-cases/provider/UpdateProposalUseCase.ts";
import { WithdrawProposalUseCase } from "../../../src/application/use-cases/provider/WithdrawProposalUseCase.ts";
import { SelectProposalUseCase } from "../../../src/application/use-cases/admin/SelectProposalUseCase.ts";
import { SubmitExpectedStartDateUseCase } from "../../../src/application/use-cases/issue/SubmitExpectedStartDateUseCase.ts";
import { StartWorkExecutionUseCase } from "../../../src/application/use-cases/issue/StartWorkExecutionUseCase.ts";
import { ReleaseOperationalSupportUseCase } from "../../../src/application/use-cases/issue/ReleaseOperationalSupportUseCase.ts";
import type { IIssueRepository } from "../../../src/domain/interface/IIssueRepository.ts";
import type { IProposalRepository } from "../../../src/domain/interface/IProposalRepository.ts";
import type { IUserRepository } from "../../../src/domain/interface/IUserRepository.ts";
import type { IProposalSelectionRepository } from "../../../src/domain/interface/IProposalSelectionRepository.ts";
import type { IProviderWalletRepository } from "../../../src/domain/interface/IProviderWalletRepository.ts";
import type { INotificationRepository } from "../../../src/domain/interface/INotificationRepository.ts";
import type { INotificationRealtimePublisher } from "../../../src/domain/interface/INotificationRealtimePublisher.ts";
import { ProposalSelectionError } from "../../../src/domain/interface/IProposalSelectionRepository.ts";
import { IssueStatus } from "../../../src/domain/enums/IssueStatus.ts";
import { ExecutionStatus } from "../../../src/domain/enums/ExecutionStatus.ts";
import { IssueVisibility } from "../../../src/domain/enums/IssueVisibility.ts";
import { ProposalStatus } from "../../../src/domain/enums/ProposalStatus.ts";
import { ProposalWindowStatus } from "../../../src/domain/enums/ProposalWindowStatus.ts";
import { ProposalFundingType } from "../../../src/domain/enums/ProposalFundingType.ts";
import { ProviderType } from "../../../src/domain/enums/ProviderType.ts";
import { ProviderStatus } from "../../../src/domain/enums/ProviderStatus.ts";
import { ApplicationStatus } from "../../../src/domain/enums/ApplicationStatus.ts";
import { AccountStatus } from "../../../src/domain/enums/AccountStatus.ts";
import { AuthProvider } from "../../../src/domain/enums/AuthProvider.ts";
import { Role } from "../../../src/domain/enums/Role.ts";
import type { Issue } from "../../../src/domain/entities/Issue.ts";
import type { Proposal } from "../../../src/domain/entities/Proposal.ts";
import type { User } from "../../../src/domain/entities/User.ts";
import { combineDateAndTimeInKolkata } from "../../../src/shared/utils/workSchedule.ts";

describe("Proposal Submission, Update & Withdrawal Use Cases", () => {
  const issueId = new Types.ObjectId().toString();
  const providerId = new Types.ObjectId().toString();
  const catId = new Types.ObjectId().toString();

  const makeVerifiedIssue = (overrides: Partial<Issue> = {}): Issue => ({
    id: issueId,
    createdBy: new Types.ObjectId().toString(),
    title: "Broken Culvert",
    description: "Needs repair",
    category: catId,
    images: [],
    visibility: IssueVisibility.PUBLIC,
    location: { address: "Main Road", coordinates: { latitude: 10, longitude: 76 } },
    status: IssueStatus.VERIFIED,
    proposalWindowStatus: ProposalWindowStatus.OPEN,
    proposalDeadlineAt: new Date(Date.now() + 86_400_000),
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });

  const makeProviderUser = (overrides: Partial<User> = {}): User => ({
    id: providerId,
    fullName: "Civic Trust",
    email: "trust@example.com",
    roles: [Role.USER, Role.SERVICE_PROVIDER],
    activeMode: "SERVICE_PROVIDER",
    isVerified: true,
    authProvider: AuthProvider.LOCAL,
    accountStatus: AccountStatus.ACTIVE,
    providerProfile: {
      identity: {
        providerType: ProviderType.INDIVIDUAL,
        providerName: "Civic Trust",
        responsiblePersonName: "Ravi",
        address: "10 Road",
        phone: "9876543210",
      },
      documents: {
        identityProof: { key: "k", url: "u", originalName: "id", mimeType: "image/png", size: 10 },
      },
      workPreferences: { categoriesWillingToWork: [catId] },
      status: {
        applicationStatus: ApplicationStatus.APPROVED,
        providerStatus: ProviderStatus.ACTIVE,
        submittedAt: new Date(),
      },
    },
    ...overrides,
  });

  it("enforces proposal window, category matching, duplicate checks, update, and withdrawal", async () => {
    let currentIssue = makeVerifiedIssue();
    let storedProposal: Proposal | null = null;

    const issueRepo = {
      findById: vi.fn(async () => currentIssue),
    } as unknown as IIssueRepository;
    const proposalRepo = {
      findByIssueAndProvider: vi.fn(async () => storedProposal),
      create: vi.fn(async (p: Partial<Proposal>) => {
        storedProposal = { ...(p as Proposal), id: new Types.ObjectId().toString() };
        return storedProposal;
      }),
      update: vi.fn(async (_id: string, updates: Partial<Proposal>) => {
        storedProposal = { ...storedProposal!, ...updates };
        return storedProposal;
      }),
    } as unknown as IProposalRepository;
    const userRepo = {
      findById: vi.fn(async () => makeProviderUser()),
    } as unknown as IUserRepository;

    const submitUC = new SubmitProposalUseCase(issueRepo, proposalRepo, userRepo);
    const updateUC = new UpdateProposalUseCase(issueRepo, proposalRepo);
    const withdrawUC = new WithdrawProposalUseCase(issueRepo, proposalRepo);

    const validDto = {
      estimatedTeamSize: 3,
      estimatedDurationHours: 4,
      budgetItems: [{ heading: "Concrete", amountRupees: 1500 }],
      executionRoadmap: [
        { heading: "Mix & Patch", description: "Repair culvert", startTime: "09:00", endTime: "13:00" },
      ],
    };

    const created = await submitUC.execute(issueId, providerId, validDto);
    expect(created.totalBudgetPaise).toBe(150000);
    expect(created.status).toBe(ProposalStatus.SUBMITTED);

    // Duplicate submission blocked
    await expect(submitUC.execute(issueId, providerId, validDto)).rejects.toMatchObject({ statusCode: 409 });

    // Update submitted proposal
    const updated = await updateUC.execute(issueId, providerId, { estimatedTeamSize: 5 });
    expect(updated.estimatedTeamSize).toBe(5);

    // Withdraw proposal & verify second withdrawal is rejected
    const withdrawn = await withdrawUC.execute(issueId, providerId);
    expect(withdrawn.success).toBe(true);
    await expect(withdrawUC.execute(issueId, providerId)).rejects.toMatchObject({ statusCode: 400 });

    // Closed window blocks new submission
    currentIssue = makeVerifiedIssue({ proposalWindowStatus: ProposalWindowStatus.CLOSED });
    await expect(submitUC.execute(issueId, providerId, validDto)).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("Proposal Selection & Execution Guard Use Cases", () => {
  it("SelectProposalUseCase dispatches notifications fail-safely and maps ProposalSelectionError", async () => {
    const issueId = new Types.ObjectId().toString();
    const proposalId = new Types.ObjectId().toString();
    const otherPropId = new Types.ObjectId().toString();

    const selectionRepo: IProposalSelectionRepository = {
      selectProposalAtomic: vi.fn(async () => ({
        issueId,
        issueStatus: IssueStatus.PERMISSION_PENDING,
        selectedProposalId: proposalId,
        selectedProposalStatus: ProposalStatus.SELECTED,
        proposalSelectedAt: new Date("2026-08-10T00:00:00.000Z"),
        proposalWindowStatus: ProposalWindowStatus.CLOSED,
        isCommunityIssue: false,
      })),
    };
    const proposalRepo = {
      findSubmittedByIssueId: vi.fn(async () => [
        { id: proposalId, issueId, providerId: "prov-1", status: ProposalStatus.SELECTED },
        { id: otherPropId, issueId, providerId: "prov-2", status: ProposalStatus.NOT_SELECTED },
      ]),
    } as unknown as IProposalRepository;
    const issueRepo = {
      findById: vi.fn(async () => ({ id: issueId, title: "Drain Fix", createdBy: "rep-1" })),
    } as unknown as IIssueRepository;
    const notifRepo = {
      createMany: vi.fn(async (items: Array<Record<string, unknown>>) =>
        items.map((n, idx) => ({ ...n, id: `n-${idx}`, createdAt: new Date() }))
      ),
    } as unknown as INotificationRepository;
    const publisher: INotificationRealtimePublisher = {
      publish: vi.fn(),
      publishMany: vi.fn(),
    };

    const selectUC = new SelectProposalUseCase(
      selectionRepo,
      proposalRepo,
      issueRepo,
      notifRepo,
      publisher
    );

    const res = await selectUC.execute(issueId, proposalId);
    expect(res.selectedProposalId).toBe(proposalId);
    expect(publisher.publishMany).toHaveBeenCalledTimes(1);

    const conflictSelectionRepo: IProposalSelectionRepository = {
      selectProposalAtomic: vi.fn(async () => {
        throw new ProposalSelectionError("ALREADY_SELECTED", "Already selected");
      }),
    };
    const conflictUC = new SelectProposalUseCase(conflictSelectionRepo);
    await expect(conflictUC.execute(issueId, proposalId)).rejects.toMatchObject({ statusCode: 409 });
  });

  it("enforces execution preconditions for expectedStartDate, startWork, and operationalSupport", async () => {
    const issueId = new Types.ObjectId().toString();
    const proposalId = new Types.ObjectId().toString();
    const providerId = new Types.ObjectId().toString();
    const otherProviderId = new Types.ObjectId().toString();
    const adminId = new Types.ObjectId().toString();

    const scheduledStartAt = combineDateAndTimeInKolkata("2026-10-15", "09:00").scheduledStartAt;

    const plannedIssue: Issue = {
      id: issueId,
      createdBy: new Types.ObjectId().toString(),
      title: "Bridge Painting",
      description: "Paint railings",
      category: new Types.ObjectId().toString(),
      images: [],
      visibility: IssueVisibility.PUBLIC,
      location: { address: "Bridge 1", coordinates: { latitude: 10, longitude: 76 } },
      status: IssueStatus.PLANNED,
      selectedProposalId: proposalId,
      executionDetails: {
        executionStatus: ExecutionStatus.UPCOMING,
        activeSchedule: {
          version: 1,
          scheduledStartAt,
          scheduledCompletionAt: new Date(scheduledStartAt.getTime() + 6 * 3_600_000),
          scheduledDate: "2026-10-15",
          dateKey: "2026-10-15",
          timeOfDay: "09:00",
          completionTimeOfDay: "15:00",
          timezone: "Asia/Kolkata",
          source: "ORIGINAL_PROPOSAL",
          setAt: new Date(),
          setBy: providerId,
          executionRoadmap: [
            { heading: "Paint", description: "Apply coat", startTime: "09:00", endTime: "15:00", order: 0 },
          ],
        },
      },
      fundingSnapshot: {
        fundingType: ProposalFundingType.COMMUNITY_FUNDING,
        providerBudgetPaise: 50000,
        platformFeeRatePercent: 10,
        platformFeePaise: 5000,
        fundingTargetPaise: 55000,
        amountRaisedPaise: 55000,
        operationalSupportPaise: 15000,
        selectedProposalId: proposalId,
        selectedAt: new Date(),
      },
    };

    const issueRepo = { findById: vi.fn(async () => plannedIssue) } as unknown as IIssueRepository;
    const proposalRepo = {
      findById: vi.fn(async () => ({
        id: proposalId,
        issueId,
        providerId,
        status: ProposalStatus.SELECTED,
        fundingType: ProposalFundingType.COMMUNITY_FUNDING,
        executionRoadmap: [
          { heading: "Paint", description: "Apply coat", startTime: "09:00", endTime: "15:00", order: 0 },
        ],
      })),
    } as unknown as IProposalRepository;
    const walletRepo = {} as unknown as IProviderWalletRepository;
    const userRepo = { findById: vi.fn(async () => ({ id: providerId })) } as unknown as IUserRepository;

    const startDateUC = new SubmitExpectedStartDateUseCase(issueRepo, proposalRepo, undefined, userRepo);
    await expect(startDateUC.execute(issueId, providerId, "2020-01-01")).rejects.toMatchObject({
      statusCode: 400,
    });
    await expect(startDateUC.execute(issueId, otherProviderId, "2099-01-01")).rejects.toMatchObject({
      statusCode: 403,
    });

    const startWorkUC = new StartWorkExecutionUseCase(issueRepo, proposalRepo, undefined, userRepo);
    const beforeStart = new Date(scheduledStartAt.getTime() - 60_000);
    await expect(
      startWorkUC.execute({ issueId, providerUserId: providerId, serverNow: beforeStart })
    ).rejects.toMatchObject({ statusCode: 400 });

    const releaseUC = new ReleaseOperationalSupportUseCase(
      issueRepo,
      proposalRepo,
      walletRepo,
      undefined,
      userRepo
    );
    await expect(releaseUC.execute(issueId, adminId)).rejects.toMatchObject({ statusCode: 400 });
  });
});
