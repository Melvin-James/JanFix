import { describe, it, expect } from "vitest";
import { Types } from "mongoose";
import { registerSchema } from "../../../src/presentation/validators/auth/registerValidator.ts";
import { loginSchema } from "../../../src/presentation/validators/auth/loginValidator.ts";
import { verifyOtpSchema } from "../../../src/presentation/validators/auth/verifyOtpValidator.ts";
import { resetPasswordSchema } from "../../../src/presentation/validators/auth/resetPasswordValidator.ts";
import { updateProfileSchema } from "../../../src/presentation/validators/auth/updateProfileValidator.ts";
import {
  createCategorySchema,
  updateCategoryStatusSchema,
} from "../../../src/presentation/validators/category/categoryValidator.ts";
import { createIssueValidator } from "../../../src/presentation/validators/issue/createIssueValidator.ts";
import { createCommentValidator } from "../../../src/presentation/validators/issue/createCommentValidator.ts";
import { addPrivateIssueMembersValidator } from "../../../src/presentation/validators/issue/addPrivateIssueMembersValidator.ts";
import { publicMapQuerySchema } from "../../../src/presentation/validators/issue/publicMapQueryValidator.ts";
import { activateProviderSchema } from "../../../src/presentation/validators/provider/activateProviderValidator.ts";
import { providerApplicationSchema } from "../../../src/presentation/validators/provider/providerApplicationSchema.ts";
import {
  submitProposalSchema,
  updateProposalSchema,
} from "../../../src/presentation/validators/provider/proposalValidators.ts";
import {
  requestPostponementSchema,
  rescheduleWorkSchema,
  submitCompletionProofSchema,
} from "../../../src/presentation/validators/provider/workSchedulingValidator.ts";
import { paginationQuerySchema } from "../../../src/presentation/validators/common/paginationQueryValidator.ts";
import { uploadedFileSchema } from "../../../src/presentation/validators/common/uploadedFileSchema.ts";
import { IssueVisibility } from "../../../src/domain/enums/IssueVisibility.ts";
import { ProviderType } from "../../../src/domain/enums/ProviderType.ts";
import { ProposalFundingType } from "../../../src/domain/enums/ProposalFundingType.ts";

const validFile = {
  key: "issues/images/sample.jpg",
  url: "https://example.com/sample.jpg",
  originalName: "sample.jpg",
  mimeType: "image/jpeg",
  size: 1024,
};

describe("Auth & Profile Validators", () => {
  it("validates registerSchema and rejects weak or mismatched passwords", () => {
    const valid = registerSchema.safeParse({
      fullName: "Asha Nair",
      email: "  ASHA@Example.COM ",
      password: "Password@1",
      confirmPassword: "Password@1",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.email).toBe("asha@example.com");
    }

    expect(
      registerSchema.safeParse({
        fullName: "Al",
        email: "asha@example.com",
        password: "Password@1",
        confirmPassword: "Password@1",
      }).success
    ).toBe(false);

    const mismatch = registerSchema.safeParse({
      fullName: "Asha Nair",
      email: "asha@example.com",
      password: "Password@1",
      confirmPassword: "Password@2",
    });
    expect(mismatch.success).toBe(false);
    if (!mismatch.success) {
      expect(mismatch.error.issues[0]?.message).toBe("Passwords do not match");
    }

    expect(
      registerSchema.safeParse({
        fullName: "Asha Nair",
        email: "asha@example.com",
        password: "weakpassword",
        confirmPassword: "weakpassword",
      }).success
    ).toBe(false);
  });

  it("validates login, otp, resetPassword, and updateProfile schemas", () => {
    expect(loginSchema.safeParse({ email: "user@test.com", password: "Password@1" }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "bad-email", password: "Password@1" }).success).toBe(false);

    expect(verifyOtpSchema.safeParse({ email: "u@test.com", otp: "123456" }).success).toBe(true);
    expect(verifyOtpSchema.safeParse({ email: "u@test.com", otp: "12ab56" }).success).toBe(false);

    expect(
      resetPasswordSchema.safeParse({
        resetToken: "tok",
        newPassword: "Password@1",
        confirmPassword: "Password@1",
      }).success
    ).toBe(true);
    expect(
      resetPasswordSchema.safeParse({
        resetToken: "",
        newPassword: "Password@1",
        confirmPassword: "Password@1",
      }).success
    ).toBe(false);

    expect(updateProfileSchema.safeParse({ fullName: "John Doe" }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ fullName: "John123" }).success).toBe(false);
  });
});

describe("Category, Issue, and Common Validators", () => {
  it("validates category creation and status updates", () => {
    expect(createCategorySchema.safeParse({ name: "Roads", description: "Road maintenance" }).success).toBe(true);
    expect(createCategorySchema.safeParse({ name: "   ", description: "Desc" }).success).toBe(false);
    expect(updateCategoryStatusSchema.safeParse({}).success).toBe(false);
    expect(updateCategoryStatusSchema.safeParse({ isActive: false }).success).toBe(true);
  });

  it("validates createIssueValidator boundaries, ObjectIds, coordinates, and photo limits", () => {
    const validId = new Types.ObjectId().toString();
    const ok = createIssueValidator.safeParse({
      title: "Broken Streetlight",
      description: "Streetlight has been flickering for three nights.",
      categoryId: validId,
      images: [validFile],
      visibility: IssueVisibility.PUBLIC,
      location: {
        address: "MG Road, Kochi",
        coordinates: { latitude: 9.97, longitude: 76.28 },
      },
    });
    expect(ok.success).toBe(true);

    expect(
      createIssueValidator.safeParse({
        title: "Hi",
        description: "Too short",
        categoryId: "not-an-object-id",
        visibility: "INVALID",
        location: { address: "AB", coordinates: { latitude: 120, longitude: 76 } },
      }).success
    ).toBe(false);

    expect(
      createIssueValidator.safeParse({
        title: "Broken Streetlight",
        description: "Streetlight has been flickering for three nights.",
        categoryId: validId,
        images: Array.from({ length: 6 }, () => validFile),
        visibility: IssueVisibility.PUBLIC,
        location: { address: "MG Road, Kochi", coordinates: { latitude: 9.97, longitude: 76.28 } },
      }).success
    ).toBe(false);
  });

  it("validates comments, private members, public map query, uploaded files, and pagination", () => {
    expect(createCommentValidator.safeParse({ body: "   " }).success).toBe(false);
    expect(createCommentValidator.safeParse({ body: "Valid comment" }).success).toBe(true);

    expect(addPrivateIssueMembersValidator.safeParse({ userIds: [] }).success).toBe(false);
    expect(addPrivateIssueMembersValidator.safeParse({ userIds: ["bad-id"] }).success).toBe(false);
    expect(
      addPrivateIssueMembersValidator.safeParse({ userIds: [new Types.ObjectId().toString()] }).success
    ).toBe(true);

    const mapOk = publicMapQuerySchema.safeParse({ limit: "50", statusGroup: "VERIFIED", category: "ALL" });
    expect(mapOk.success).toBe(true);
    expect(publicMapQuerySchema.safeParse({ limit: "999" }).success).toBe(false);
    expect(publicMapQuerySchema.safeParse({ category: "invalid-cat" }).success).toBe(false);

    expect(uploadedFileSchema.safeParse({ ...validFile, size: 0 }).success).toBe(false);
    expect(paginationQuerySchema.safeParse({ page: "0", pageSize: "101" }).success).toBe(false);
    expect(paginationQuerySchema.safeParse({ page: "2", pageSize: "20" }).success).toBe(true);
  });
});

describe("Provider & Scheduling Validators", () => {
  it("validates provider application and paired bank/IFSC payout details", () => {
    expect(
      providerApplicationSchema.safeParse({
        providerType: ProviderType.INDIVIDUAL,
        providerName: "Kochi Helpers",
        responsiblePersonName: "Ravi Kumar",
        address: "12 Civic Avenue",
        phone: "9876543210",
        identityProof: validFile,
        categoriesWillingToWork: ["cat-1"],
      }).success
    ).toBe(true);

    expect(
      activateProviderSchema.safeParse({
        accountHolderName: "Ravi Kumar",
        upiId: "ravi@okaxis",
        bankAccountNumber: "1234567890",
      }).success
    ).toBe(false);

    const validActivation = activateProviderSchema.safeParse({
      accountHolderName: "Ravi Kumar",
      upiId: "ravi@okaxis",
      bankAccountNumber: "1234567890",
      ifscCode: "sbin0001234",
    });
    expect(validActivation.success).toBe(true);
    if (validActivation.success) {
      expect(validActivation.data.ifscCode).toBe("SBIN0001234");
    }
  });

  it("validates proposal funding rules and work scheduling rules", () => {
    const missingBudgetForCommunity = submitProposalSchema.safeParse({
      fundingType: ProposalFundingType.COMMUNITY_FUNDING,
      estimatedTeamSize: 4,
      estimatedDurationHours: 6,
      budgetItems: [],
      executionRoadmap: [
        { heading: "Step 1", description: "Repair", startTime: "09:00", endTime: "12:00", order: 0 },
      ],
    });
    expect(missingBudgetForCommunity.success).toBe(false);

    const selfFundedNoBudget = submitProposalSchema.safeParse({
      fundingType: ProposalFundingType.NGO_OWN_FUNDING,
      estimatedTeamSize: 4,
      estimatedDurationHours: 6,
      budgetItems: [],
      executionRoadmap: [
        { heading: "Step 1", description: "Clean", startTime: "09:00", endTime: "12:00", order: 0 },
      ],
      ngoDetails: {
        requiresFunding: false,
        participationMode: "OPEN_COMMUNITY",
        expectedParticipants: "20",
        requiresCommunityChat: true,
      },
    });
    expect(selfFundedNoBudget.success).toBe(true);
    if (selfFundedNoBudget.success) {
      expect(selfFundedNoBudget.data.ngoDetails?.expectedParticipants).toBe(20);
    }

    expect(
      updateProposalSchema.safeParse({
        fundingType: ProposalFundingType.COMMUNITY_FUNDING,
        budgetItems: [],
      }).success
    ).toBe(false);

    expect(
      requestPostponementSchema.safeParse({
        reason: "Too short",
        proofDocument: validFile,
      }).success
    ).toBe(false);

    expect(
      rescheduleWorkSchema.safeParse({
        scheduledDate: "2020-01-01",
        executionRoadmap: [
          { heading: "Work", description: "Desc", startTime: "09:00", endTime: "11:00", order: 0 },
        ],
      }).success
    ).toBe(false);

    expect(
      submitCompletionProofSchema.safeParse({
        proofs: [],
      }).success
    ).toBe(false);
  });
});
