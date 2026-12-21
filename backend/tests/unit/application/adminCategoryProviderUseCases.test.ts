import { describe, it, expect, vi } from "vitest";
import { Types } from "mongoose";
import { CreateCategoryUseCase } from "../../../src/application/use-cases/category/CreateCategoryUseCase.ts";
import { GetCategoriesUseCase } from "../../../src/application/use-cases/category/GetCategoriesUseCase.ts";
import { UpdateCategoryUseCase } from "../../../src/application/use-cases/category/UpdateCategoryUseCase.ts";
import { UpdateCategoryStatusUseCase } from "../../../src/application/use-cases/category/UpdateCategoryStatusUseCase.ts";
import { ApproveProviderApplicationUseCase } from "../../../src/application/use-cases/admin/ApproveProviderApplicationUseCase.ts";
import { RejectProviderApplicationUseCase } from "../../../src/application/use-cases/admin/RejectProviderApplicationUseCase.ts";
import { UpdateServiceProviderStatusUseCase } from "../../../src/application/use-cases/admin/UpdateServiceProviderStatusUseCase.ts";
import { UpdateUserAccountStatusUseCase } from "../../../src/application/use-cases/admin/UpdateUserAccountStatusUseCase.ts";
import { ApproveIssueUseCase } from "../../../src/application/use-cases/admin/ApproveIssueUseCase.ts";
import { RejectIssueUseCase } from "../../../src/application/use-cases/admin/RejectIssueUseCase.ts";
import { SubmitProviderApplicationUseCase } from "../../../src/application/use-cases/provider/SubmitProviderApplicationUseCase.ts";
import { ResubmitProviderApplicationUseCase } from "../../../src/application/use-cases/provider/ResubmitProviderApplicationUseCase.ts";
import { ActivateProviderUseCase } from "../../../src/application/use-cases/provider/ActivateProviderUseCase.ts";
import type { ICategoryRepository } from "../../../src/domain/interface/ICategoryRepository.ts";
import type { IUserRepository } from "../../../src/domain/interface/IUserRepository.ts";
import type { IIssueRepository } from "../../../src/domain/interface/IIssueRepository.ts";
import type { IStorageService } from "../../../src/application/services/IStorageService.ts";
import type { Category } from "../../../src/domain/entities/Category.ts";
import type { User } from "../../../src/domain/entities/User.ts";
import type { Issue } from "../../../src/domain/entities/Issue.ts";
import { Role } from "../../../src/domain/enums/Role.ts";
import { AuthProvider } from "../../../src/domain/enums/AuthProvider.ts";
import { AccountStatus } from "../../../src/domain/enums/AccountStatus.ts";
import { ApplicationStatus } from "../../../src/domain/enums/ApplicationStatus.ts";
import { ProviderStatus } from "../../../src/domain/enums/ProviderStatus.ts";
import { ProviderType } from "../../../src/domain/enums/ProviderType.ts";
import { IssueStatus } from "../../../src/domain/enums/IssueStatus.ts";
import { IssueVisibility } from "../../../src/domain/enums/IssueVisibility.ts";
import { ISSUE_INTERACTION_WINDOW_MS } from "../../../src/shared/utils/issueEligibility.ts";

const sampleDoc = {
  key: "providers/id.pdf",
  url: "https://s3/id.pdf",
  originalName: "id.pdf",
  mimeType: "application/pdf",
  size: 1024,
};

function createCategoryRepo(initial: Category[] = []): ICategoryRepository {
  const store = new Map<string, Category>(initial.map((c) => [c.id!, { ...c }]));
  let seq = 1;
  return {
    create: async (data) => {
      const id = `cat-${seq++}`;
      const cat: Category = { ...(data as Category), id };
      store.set(id, cat);
      return { ...cat };
    },
    findById: async (id) => (store.get(id) ? { ...store.get(id)! } : null),
    findByName: async (name) => {
      const match = Array.from(store.values()).find(
        (c) => c.name.toLowerCase() === name.trim().toLowerCase()
      );
      return match ? { ...match } : null;
    },
    findAll: async () => Array.from(store.values()),
    findPaginated: async (page, pageSize) => ({
      items: Array.from(store.values()),
      pagination: { page, pageSize, totalItems: store.size, totalPages: 1 },
    }),
    update: async (id, data) => {
      const existing = store.get(id);
      if (!existing) return null;
      const updated = { ...existing, ...data };
      store.set(id, updated);
      return { ...updated };
    },
  };
}

function createUserRepo(initial: User[] = []): IUserRepository {
  const store = new Map<string, User>(initial.map((u) => [u.id!, structuredClone(u)]));
  return {
    create: async (data) => {
      const created = { ...(data as User), id: data.id ?? "u-new" };
      store.set(created.id!, structuredClone(created));
      return structuredClone(created);
    },
    findByEmail: async (email) => Array.from(store.values()).find((u) => u.email === email) ?? null,
    findById: async (id) => (store.get(id) ? structuredClone(store.get(id)!) : null),
    findByIds: async (ids) => ids.map((id) => store.get(id)).filter((u): u is User => Boolean(u)),
    updateUser: async (u) => {
      store.set(u.id!, structuredClone(u));
      return structuredClone(u);
    },
    findUsersWithProviderApplications: async () => [],
    findApprovedServiceProviders: async () => [],
    findUsersForManagement: async () => [],
    findPaginatedProviderApplications: async () => ({
      items: [],
      pagination: { page: 1, pageSize: 10, totalItems: 0, totalPages: 1 },
    }),
    findPaginatedServiceProviders: async () => ({
      items: [],
      pagination: { page: 1, pageSize: 10, totalItems: 0, totalPages: 1 },
    }),
    findPaginatedUsersForManagement: async () => ({
      items: [],
      pagination: { page: 1, pageSize: 10, totalItems: 0, totalPages: 1 },
    }),
    findAdminIds: async () => [],
  };
}

describe("Category Use Cases", () => {
  it("creates, lists, updates, rejects duplicates, and toggles status idempotently", async () => {
    const repo = createCategoryRepo();
    const createUC = new CreateCategoryUseCase(repo);
    const getUC = new GetCategoriesUseCase(repo);
    const updateUC = new UpdateCategoryUseCase(repo);
    const statusUC = new UpdateCategoryStatusUseCase(repo);

    const created = await createUC.execute({ name: "  Drainage  ", description: "  Storm drains  " });
    expect(created.name).toBe("Drainage");
    expect(created.isActive).toBe(true);

    await expect(createUC.execute({ name: "drainage", description: "Duplicate" })).rejects.toMatchObject({
      statusCode: 409,
    });

    await createUC.execute({ name: "Lighting", description: "Street lights" });
    const all = await getUC.execute();
    expect(Array.isArray(all) && all).toHaveLength(2);

    const paged = await getUC.execute(1, 10);
    expect("items" in paged && paged.items).toHaveLength(2);

    await expect(
      updateUC.execute(created.id, { name: "Lighting", description: "Conflict" })
    ).rejects.toMatchObject({ statusCode: 409 });

    const updated = await updateUC.execute(created.id, {
      name: "Water & Drainage",
      description: "Updated desc",
    });
    expect(updated.name).toBe("Water & Drainage");

    const blocked = await statusUC.execute(created.id, false);
    expect(blocked.isActive).toBe(false);
    const alreadyBlocked = await statusUC.execute(created.id, false);
    expect(alreadyBlocked.isActive).toBe(false);
  });
});

describe("Provider Onboarding, Activation & Admin Moderation Use Cases", () => {
  it("handles submit, approve, reject, resubmit, block, and activation workflows", async () => {
    const activeCatId = new Types.ObjectId().toString();
    const inactiveCatId = new Types.ObjectId().toString();
    const catRepo = createCategoryRepo([
      { id: activeCatId, name: "Roads", description: "Road repair", isActive: true, createdAt: new Date(), updatedAt: new Date() },
      { id: inactiveCatId, name: "Legacy", description: "Old", isActive: false, createdAt: new Date(), updatedAt: new Date() },
    ]);

    const userRepo = createUserRepo([
      {
        id: "u-1",
        fullName: "Ravi",
        email: "ravi@example.com",
        roles: [Role.USER],
        activeMode: "USER",
        isVerified: true,
        authProvider: AuthProvider.LOCAL,
        accountStatus: AccountStatus.ACTIVE,
      },
    ]);

    const submitUC = new SubmitProviderApplicationUseCase(userRepo, catRepo);
    const resubmitUC = new ResubmitProviderApplicationUseCase(userRepo, catRepo);
    const approveUC = new ApproveProviderApplicationUseCase(userRepo);
    const rejectUC = new RejectProviderApplicationUseCase(userRepo);
    const activateUC = new ActivateProviderUseCase(userRepo);
    const provStatusUC = new UpdateServiceProviderStatusUseCase(userRepo);
    const userStatusUC = new UpdateUserAccountStatusUseCase(userRepo);

    // Reject inactive category
    await expect(
      submitUC.execute("u-1", {
        providerType: ProviderType.INDIVIDUAL,
        providerName: "Ravi Fix",
        responsiblePersonName: "Ravi",
        address: "10 MG Road",
        phone: "9876543210",
        identityProof: sampleDoc,
        categoriesWillingToWork: [inactiveCatId],
      })
    ).rejects.toMatchObject({ statusCode: 400 });

    // Submit valid NGO application
    const submitted = await submitUC.execute("u-1", {
      providerType: ProviderType.NGO,
      providerName: "Green Civic NGO",
      responsiblePersonName: "Ravi",
      address: "10 MG Road",
      phone: "9876543210",
      identityProof: sampleDoc,
      categoriesWillingToWork: [activeCatId],
      organizationProfile: { memberCount: 15, ngoRegistrationDocument: sampleDoc },
    });
    expect(submitted.providerProfile?.status.applicationStatus).toBe(ApplicationStatus.UNDER_REVIEW);

    // Cannot resubmit while UNDER_REVIEW
    await expect(
      resubmitUC.execute("u-1", {
        providerType: ProviderType.INDIVIDUAL,
        providerName: "Ravi Fix",
        responsiblePersonName: "Ravi",
        address: "10 MG Road",
        phone: "9876543210",
        identityProof: sampleDoc,
        categoriesWillingToWork: [activeCatId],
      })
    ).rejects.toMatchObject({ statusCode: 409 });

    // Reject then resubmit then approve
    const rejected = await rejectUC.execute("u-1", "Blurry registration document");
    expect(rejected.providerProfile?.status.applicationStatus).toBe(ApplicationStatus.REJECTED);

    const resubmitted = await resubmitUC.execute("u-1", {
      providerType: ProviderType.INDIVIDUAL,
      providerName: "Ravi Civic Services",
      responsiblePersonName: "Ravi",
      address: "10 MG Road",
      phone: "9876543210",
      identityProof: sampleDoc,
      categoriesWillingToWork: [activeCatId],
    });
    expect(resubmitted.providerProfile?.status.applicationStatus).toBe(ApplicationStatus.UNDER_REVIEW);

    const approved = await approveUC.execute("u-1");
    expect(approved.roles).toContain(Role.SERVICE_PROVIDER);
    expect(approved.providerProfile?.status.applicationStatus).toBe(ApplicationStatus.APPROVED);

    // Rejecting paired bank fields with missing IFSC
    await expect(
      activateUC.execute("u-1", { accountHolderName: "Ravi", upiId: "Ravi@UPI", bankAccountNumber: "1234567890" })
    ).rejects.toMatchObject({ statusCode: 400 });

    const activated = await activateUC.execute("u-1", {
      accountHolderName: "Ravi",
      upiId: "Ravi@UPI",
      bankAccountNumber: "1234567890",
      ifscCode: "sbin0001234",
    });
    expect(activated.providerAccess?.isActivated).toBe(true);
    expect(activated.providerAccess?.hasPayoutDetails).toBe(true);
    // Security check: AuthUserDTO omits payoutDetails and sensitive identityProof
    expect((activated.providerProfile as Record<string, unknown> | undefined)?.payoutDetails).toBeUndefined();
    expect(activated.providerProfile?.documents?.identityProof).toBeUndefined();
    const persistedProvider = await userRepo.findById("u-1");
    expect(persistedProvider?.providerProfile?.payoutDetails?.upiId).toBe("ravi@upi");
    expect(persistedProvider?.providerProfile?.payoutDetails?.ifscCode).toBe("SBIN0001234");

    const blockedProv = await provStatusUC.execute("u-1", ProviderStatus.BLOCKED);
    expect(blockedProv.providerStatus).toBe(ProviderStatus.BLOCKED);

    const blockedUser = await userStatusUC.execute("u-1", AccountStatus.BLOCKED);
    expect(blockedUser.accountStatus).toBe(AccountStatus.BLOCKED);
  });
});

describe("Admin Issue Approval & Rejection Use Cases", () => {
  const storage: IStorageService = {
    upload: vi.fn(),
    getPresignedUrl: vi.fn(async (k: string) => `https://signed/${k}`),
    delete: vi.fn(),
  };

  it("enforces interaction window eligibility, rejection reasons, and atomic conflict handling", async () => {
    const issueId = new Types.ObjectId().toString();
    const createdAt = new Date("2026-08-01T10:00:00.000Z");
    const baseIssue: Issue = {
      id: issueId,
      createdBy: "u-1",
      title: "Broken Curb",
      description: "Needs repair",
      category: "cat-1",
      images: [],
      visibility: IssueVisibility.PUBLIC,
      location: { address: "Main St", coordinates: { latitude: 10, longitude: 76 } },
      status: IssueStatus.REPORTED,
      createdAt,
    };

    let currentIssue: Issue | null = { ...baseIssue };
    const issueRepo = {
      findById: vi.fn(async () => currentIssue),
      updateStatusIfEligible: vi.fn(async (_id, nextStatus, _allowed, reason) => {
        if (!currentIssue || currentIssue.status !== IssueStatus.REPORTED) return null;
        currentIssue = { ...currentIssue, status: nextStatus, ...(reason ? { rejectionReason: reason } : {}) };
        return currentIssue;
      }),
    } as unknown as IIssueRepository;

    const approveUC = new ApproveIssueUseCase(issueRepo, storage);
    const rejectUC = new RejectIssueUseCase(issueRepo, storage);

    const beforeDeadline = new Date(createdAt.getTime() + ISSUE_INTERACTION_WINDOW_MS - 1000);
    await expect(approveUC.execute(issueId, beforeDeadline)).rejects.toMatchObject({ statusCode: 400 });

    const afterDeadline = new Date(createdAt.getTime() + ISSUE_INTERACTION_WINDOW_MS);
    await expect(rejectUC.execute(issueId, "   ", afterDeadline)).rejects.toMatchObject({ statusCode: 400 });

    const approved = await approveUC.execute(issueId, afterDeadline);
    expect(approved.status).toBe(IssueStatus.VERIFIED);

    await expect(rejectUC.execute(issueId, "Late reject", afterDeadline)).rejects.toMatchObject({
      statusCode: 400,
    });
  });
});
