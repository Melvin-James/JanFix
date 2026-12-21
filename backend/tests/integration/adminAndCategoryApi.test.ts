import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from "vitest";
import request from "supertest";
import { Types } from "mongoose";
import {
  connectTestDatabase,
  disconnectTestDatabase,
  deleteTestOwnedDocuments,
} from "../setup/mongoTestHarness.ts";
import app from "../../src/app.ts";
import { UserModel } from "../../src/infrastructure/models/UserModel.ts";
import { CategoryModel } from "../../src/infrastructure/models/CategoryModel.ts";
import { IssueModel } from "../../src/infrastructure/models/IssueModel.ts";
import { ProviderWalletModel } from "../../src/infrastructure/models/ProviderWalletModel.ts";
import { S3StorageService } from "../../src/infrastructure/storage/S3StorageService.ts";
import { Role } from "../../src/domain/enums/Role.ts";
import { AuthProvider } from "../../src/domain/enums/AuthProvider.ts";
import { AccountStatus } from "../../src/domain/enums/AccountStatus.ts";
import { IssueStatus } from "../../src/domain/enums/IssueStatus.ts";
import { IssueVisibility } from "../../src/domain/enums/IssueVisibility.ts";
import { ProviderType } from "../../src/domain/enums/ProviderType.ts";
import { hashData } from "../../src/shared/utils/hashUtil.ts";
import { ISSUE_INTERACTION_WINDOW_MS } from "../../src/shared/utils/issueEligibility.ts";

describe("Admin, Categories, User Management & Provider Onboarding API (/api/v1/admin, /api/v1/provider)", () => {
  const userIds: string[] = [];
  const categoryIds: string[] = [];
  const issueIds: string[] = [];

  beforeAll(async () => {
    await connectTestDatabase();
    await Promise.all([UserModel.init(), CategoryModel.init(), IssueModel.init()]);
    vi.spyOn(S3StorageService.prototype, "getPresignedUrl").mockImplementation(
      async (key: string) => `https://signed.test/${key}`
    );
  });

  afterEach(async () => {
    if (userIds.length > 0) {
      await ProviderWalletModel.deleteMany({
        providerUserId: { $in: userIds.map((id) => new Types.ObjectId(id)) },
      });
    }
    await deleteTestOwnedDocuments([
      { model: IssueModel, ids: issueIds },
      { model: CategoryModel, ids: categoryIds },
      { model: UserModel, ids: userIds },
    ]);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await disconnectTestDatabase();
  });

  async function createAndLoginUser(params: {
    email: string;
    roles: Role[];
    fullName: string;
  }) {
    const passwordHash = await hashData("Password@1", 4);
    const doc = await UserModel.create({
      fullName: params.fullName,
      email: params.email,
      password: passwordHash,
      roles: params.roles,
      activeMode: "USER",
      isVerified: true,
      authProvider: AuthProvider.LOCAL,
      accountStatus: AccountStatus.ACTIVE,
    });
    userIds.push(doc._id.toString());

    const agent = request.agent(app);
    await agent
      .post("/api/v1/auth/login")
      .send({ email: params.email, password: "Password@1" })
      .expect(200);
    return { userId: doc._id.toString(), agent };
  }

  it("enforces admin RBAC and manages categories, user account blocking, and dashboard/reporting endpoints", async () => {
    const ts = Date.now();
    await request(app).get("/api/v1/admin/categories").expect(401);

    const { userId: citizenId, agent: citizenAgent } = await createAndLoginUser({
      email: `adm.cit.${ts}@janfix.test`,
      roles: [Role.USER],
      fullName: "Citizen User",
    });
    await citizenAgent.get("/api/v1/admin/categories").expect(403);

    const { agent: adminAgent } = await createAndLoginUser({
      email: `adm.admin.${ts}@janfix.test`,
      roles: [Role.ADMIN],
      fullName: "Platform Admin",
    });

    // Category CRUD + duplicate check + status toggle
    const catName = `Drainage_${ts}`;
    const createCat = await adminAgent
      .post("/api/v1/admin/categories")
      .send({ name: catName, description: "Storm drains" })
      .expect(201);
    const catId = createCat.body.data.id as string;
    categoryIds.push(catId);

    await adminAgent
      .post("/api/v1/admin/categories")
      .send({ name: catName, description: "Dup" })
      .expect(409);

    const listCat = await adminAgent
      .get("/api/v1/admin/categories")
      .query({ page: 1, pageSize: 10, search: catName, status: "ACTIVE" })
      .expect(200);
    expect(listCat.body.data.some((c: { id: string }) => c.id === catId)).toBe(true);

    await adminAgent
      .patch(`/api/v1/admin/categories/${catId}`)
      .send({ name: `${catName}_Updated`, description: "Updated desc" })
      .expect(200);

    const blockedCat = await adminAgent.patch(`/api/v1/admin/categories/${catId}/block`).expect(200);
    expect(blockedCat.body.data.isActive).toBe(false);
    const unblockedCat = await adminAgent.patch(`/api/v1/admin/categories/${catId}/unblock`).expect(200);
    expect(unblockedCat.body.data.isActive).toBe(true);

    // User management listing and blocking enforces immediate 403 on blocked citizen
    const usersRes = await adminAgent
      .get("/api/v1/admin/users")
      .query({ page: 1, pageSize: 10, search: `adm.cit.${ts}` })
      .expect(200);
    expect(usersRes.body.data).toHaveLength(1);

    await adminAgent
      .patch(`/api/v1/admin/users/${citizenId}/status`)
      .send({ status: AccountStatus.BLOCKED })
      .expect(200);

    await citizenAgent.get("/api/v1/issues/categories").expect(403);

    await adminAgent
      .patch(`/api/v1/admin/users/${citizenId}/status`)
      .send({ status: AccountStatus.ACTIVE })
      .expect(200);

    // Admin dashboard, funds, revenue, and release settings read-only checks
    await adminAgent.get("/api/v1/admin/dashboard").expect(200);
    await adminAgent.get("/api/v1/admin/funds/summary").expect(200);
    await adminAgent.get("/api/v1/admin/funds/issues").expect(200);
    await adminAgent.get("/api/v1/admin/revenue/overview").expect(200);
    await adminAgent.get("/api/v1/admin/settings/release-split").expect(200);
  });

  it("handles provider onboarding -> reject -> resubmit -> approve -> activate -> block and admin issue review", async () => {
    const ts = Date.now();
    const cat = await CategoryModel.create({
      name: `Roads_${ts}`,
      description: "Road fixes",
      isActive: true,
    });
    const catId = cat._id.toString();
    categoryIds.push(catId);

    const { userId: provUserId, agent: provAgent } = await createAndLoginUser({
      email: `prov.onb.${ts}@janfix.test`,
      roles: [Role.USER],
      fullName: "Ravi Contractor",
    });
    const { agent: adminAgent } = await createAndLoginUser({
      email: `prov.admin.${ts}@janfix.test`,
      roles: [Role.ADMIN],
      fullName: "Admin Reviewer",
    });

    const applicationPayload = {
      providerType: ProviderType.INDIVIDUAL,
      providerName: `Kochi Civic Fixers ${ts}`,
      responsiblePersonName: "Ravi Contractor",
      address: "100 Civic Lane, Kochi",
      phone: "9876543210",
      identityProof: {
        key: "providers/identity/id.pdf",
        url: "https://s3/id.pdf",
        originalName: "id.pdf",
        mimeType: "application/pdf",
        size: 2048,
      },
      categoriesWillingToWork: [catId],
    };

    // Submit onboarding application
    await provAgent.post("/api/v1/provider/onboarding/submit").send(applicationPayload).expect(201);

    // Admin lists & inspects application, then rejects
    const appsList = await adminAgent
      .get("/api/v1/admin/provider-applications")
      .query({ page: 1, pageSize: 10, search: `Kochi Civic Fixers ${ts}` })
      .expect(200);
    expect(appsList.body.data).toHaveLength(1);

    await adminAgent.get(`/api/v1/admin/provider-applications/${provUserId}`).expect(200);
    await adminAgent
      .patch(`/api/v1/admin/provider-applications/${provUserId}/reject`)
      .send({ rejectionReason: "Please upload a clearer ID document." })
      .expect(200);

    // Provider resubmits and admin approves
    await provAgent
      .post("/api/v1/provider/onboarding/resubmit")
      .send({ ...applicationPayload, providerName: `Kochi Civic Fixers V2 ${ts}` })
      .expect(200);

    await adminAgent.patch(`/api/v1/admin/provider-applications/${provUserId}/approve`).expect(200);

    // Switch mode and activate provider payout details
    await provAgent.post("/api/v1/auth/switch-mode").send({ mode: "SERVICE_PROVIDER" }).expect(200);
    // Workspace blocked before activation
    await provAgent.get("/api/v1/provider/dashboard").expect(403);

    const activateRes = await provAgent
      .post("/api/v1/provider/activate")
      .send({
        accountHolderName: "Ravi Contractor",
        upiId: "ravi@okhdfcbank",
        bankAccountNumber: "12345678901",
        ifscCode: "HDFC0001234",
      })
      .expect(200);
    expect(activateRes.body.data.user.providerAccess.isActivated).toBe(true);
    await provAgent.get("/api/v1/provider/dashboard").expect(200);

    // Admin lists service providers & blocks/unblocks provider
    const providersRes = await adminAgent
      .get("/api/v1/admin/service-providers")
      .query({ page: 1, pageSize: 10, search: `Kochi Civic Fixers V2 ${ts}` })
      .expect(200);
    expect(providersRes.body.data).toHaveLength(1);

    await adminAgent.get(`/api/v1/admin/service-providers/${provUserId}`).expect(200);
    await adminAgent
      .patch(`/api/v1/admin/service-providers/${provUserId}/status`)
      .send({ status: "BLOCKED" })
      .expect(200);
    await provAgent.get("/api/v1/provider/dashboard").expect(403);

    // Admin issue listing & approve/reject decision
    const oldCreatedAt = new Date(Date.now() - ISSUE_INTERACTION_WINDOW_MS - 60_000);
    const eligibleIssue = await IssueModel.create({
      createdBy: new Types.ObjectId(provUserId),
      title: `Reviewable Issue ${ts}`,
      description: "Eligible for admin moderation",
      category: cat._id,
      images: [],
      visibility: IssueVisibility.PUBLIC,
      location: { address: "MG Road", coordinates: { latitude: 9.97, longitude: 76.28 } },
      status: IssueStatus.REPORTED,
      createdAt: oldCreatedAt,
      updatedAt: oldCreatedAt,
    });
    const rejectableIssue = await IssueModel.create({
      createdBy: new Types.ObjectId(provUserId),
      title: `Rejectable Issue ${ts}`,
      description: "Duplicate issue report",
      category: cat._id,
      images: [],
      visibility: IssueVisibility.PUBLIC,
      location: { address: "MG Road", coordinates: { latitude: 9.97, longitude: 76.28 } },
      status: IssueStatus.REPORTED,
      createdAt: oldCreatedAt,
      updatedAt: oldCreatedAt,
    });
    issueIds.push(eligibleIssue._id.toString(), rejectableIssue._id.toString());

    const reviewList = await adminAgent
      .get("/api/v1/admin/issues")
      .query({ page: 1, pageSize: 10, search: `Issue ${ts}` })
      .expect(200);
    expect(reviewList.body.data.length).toBeGreaterThanOrEqual(2);

    const approveIssueRes = await adminAgent
      .patch(`/api/v1/admin/issues/${eligibleIssue._id.toString()}/approve`)
      .expect(200);
    expect(approveIssueRes.body.data.status).toBe(IssueStatus.VERIFIED);

    const rejectIssueRes = await adminAgent
      .patch(`/api/v1/admin/issues/${rejectableIssue._id.toString()}/reject`)
      .send({ rejectionReason: "Duplicate report" })
      .expect(200);
    expect(rejectIssueRes.body.data.status).toBe(IssueStatus.REJECTED);
  });
});
