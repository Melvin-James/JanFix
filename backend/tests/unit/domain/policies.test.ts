import { describe, it, expect, vi } from "vitest";
import {
  isPubliclyVisibleIssueStatus,
  isValidPublicCoordinates,
} from "../../../src/domain/policies/publicIssuePolicy.ts";
import {
  evaluateCommunityActivityRegistrationEligibility,
  isCommunityActivityRegistrationStatusOpen,
  hasCommunityActivityWorkStarted,
} from "../../../src/domain/policies/communityActivityRegistrationPolicy.ts";
import { PrivateIssueAccessPolicy } from "../../../src/application/services/PrivateIssueAccessPolicy.ts";
import { calculateCommunitySupportScore } from "../../../src/application/services/communitySupportScoreCalculator.ts";
import {
  extractS3Key,
  refreshUploadedFileUrl,
  refreshProviderDocuments,
} from "../../../src/application/services/refreshUploadedFileUrls.ts";
import { mapAndEnrichIssueList } from "../../../src/application/services/enrichIssuesWithVoteSummaries.ts";
import { IssueStatus } from "../../../src/domain/enums/IssueStatus.ts";
import { IssueVisibility } from "../../../src/domain/enums/IssueVisibility.ts";
import { ProposalFundingType } from "../../../src/domain/enums/ProposalFundingType.ts";
import { ProposalStatus } from "../../../src/domain/enums/ProposalStatus.ts";
import { NgoParticipationMode } from "../../../src/domain/enums/NgoParticipationMode.ts";
import { ExecutionStatus } from "../../../src/domain/enums/ExecutionStatus.ts";
import { Role } from "../../../src/domain/enums/Role.ts";
import { CommentClassification } from "../../../src/domain/enums/CommentClassification.ts";
import { AIOverallClassification } from "../../../src/domain/enums/AIOverallClassification.ts";
import type { IPrivateIssueMemberRepository } from "../../../src/domain/interface/IPrivateIssueMemberRepository.ts";
import type { IStorageService } from "../../../src/application/services/IStorageService.ts";
import type { IIssueVoteRepository } from "../../../src/domain/interface/IIssueVoteRepository.ts";
import type { Issue } from "../../../src/domain/entities/Issue.ts";

describe("Public Issue Policy", () => {
  it("hides REJECTED and invalid statuses from public visibility", () => {
    expect(isPubliclyVisibleIssueStatus(IssueStatus.REPORTED)).toBe(true);
    expect(isPubliclyVisibleIssueStatus(IssueStatus.VERIFIED)).toBe(true);
    expect(isPubliclyVisibleIssueStatus(IssueStatus.RESOLVED)).toBe(true);
    expect(isPubliclyVisibleIssueStatus(IssueStatus.REJECTED)).toBe(false);
    expect(isPubliclyVisibleIssueStatus("UNKNOWN")).toBe(false);
  });

  it("rejects out-of-range, non-finite, and (0, 0) Null Island coordinates", () => {
    expect(isValidPublicCoordinates(9.9312, 76.2673)).toBe(true);
    expect(isValidPublicCoordinates(0, 0)).toBe(false);
    expect(isValidPublicCoordinates(91, 76)).toBe(false);
    expect(isValidPublicCoordinates(10, -181)).toBe(false);
    expect(isValidPublicCoordinates(Number.NaN, 76)).toBe(false);
  });
});

describe("Community Activity Registration Policy", () => {
  const baseIssue: Issue = {
    id: "issue-1",
    createdBy: "u-1",
    title: "Beach Cleanup",
    description: "Clean shoreline",
    category: "cat-1",
    images: [],
    visibility: IssueVisibility.PUBLIC,
    location: { address: "Fort Kochi", coordinates: { latitude: 9.96, longitude: 76.24 } },
    status: IssueStatus.FUNDRAISING,
    isCommunityIssue: true,
    selectedProposalId: "prop-1",
    permissionReview: {
      authorityName: "Municipal Authority",
      document: {
        key: "perm.pdf",
        url: "https://example.com/perm.pdf",
        originalName: "perm.pdf",
        mimeType: "application/pdf",
        size: 1024,
      },
      submittedAt: new Date(),
      status: "APPROVED",
    },
  };

  const validProposal = {
    id: "prop-1",
    issueId: "issue-1",
    status: ProposalStatus.SELECTED,
    fundingType: ProposalFundingType.COMMUNITY_FUNDING,
    ngoDetails: {
      requiresFunding: true,
      participationMode: NgoParticipationMode.OPEN_COMMUNITY,
      expectedParticipants: 25,
      requiresCommunityChat: true,
    },
  };

  it("evaluates registration eligibility for community-funded and NGO own-funded activities", () => {
    const ok = evaluateCommunityActivityRegistrationEligibility({
      issue: baseIssue,
      proposal: validProposal,
    });
    expect(ok).toEqual({
      eligible: true,
      expectedParticipants: 25,
      fundingType: ProposalFundingType.COMMUNITY_FUNDING,
    });

    const notOpen = evaluateCommunityActivityRegistrationEligibility({
      issue: { ...baseIssue, status: IssueStatus.PLANNED },
      proposal: validProposal,
    });
    expect(notOpen.eligible).toBe(false);
    if (!notOpen.eligible) {
      expect(notOpen.reason).toBe("REGISTRATION_CLOSED");
    }

    const ownFundedOpen = evaluateCommunityActivityRegistrationEligibility({
      issue: {
        ...baseIssue,
        status: IssueStatus.PLANNED,
        fundingSnapshot: {
          fundingType: ProposalFundingType.NGO_OWN_FUNDING,
          providerBudgetPaise: 0,
          platformFeeRatePercent: 0,
          platformFeePaise: 0,
          fundingTargetPaise: 0,
          amountRaisedPaise: 0,
          selectedProposalId: "prop-1",
          selectedAt: new Date(),
        },
      },
      proposal: {
        ...validProposal,
        fundingType: ProposalFundingType.NGO_OWN_FUNDING,
        ngoDetails: { ...validProposal.ngoDetails, requiresFunding: false },
      },
    });
    expect(ownFundedOpen.eligible).toBe(true);

    expect(
      hasCommunityActivityWorkStarted({
        status: IssueStatus.PLANNED,
        executionDetails: { executionStatus: ExecutionStatus.ONGOING },
      })
    ).toBe(true);
    expect(
      isCommunityActivityRegistrationStatusOpen(IssueStatus.PLANNED, ProposalFundingType.NGO_OWN_FUNDING, true)
    ).toBe(false);
  });
});

describe("PrivateIssueAccessPolicy", () => {
  const memberRepo: IPrivateIssueMemberRepository = {
    addMembers: vi.fn(),
    isMember: vi.fn(async (_issueId, userId) => userId === "member-1"),
    getMemberUserIds: vi.fn(),
    getIssueIdsForUser: vi.fn(),
    getMembersWithUserDetails: vi.fn(),
    findByIssueAndUser: vi.fn(),
  };

  const policy = new PrivateIssueAccessPolicy(memberRepo);

  const privateVerifiedIssue: Issue = {
    id: "priv-1",
    createdBy: "creator-1",
    title: "Apartment Drain",
    description: "Blocked drain",
    category: "cat-1",
    images: [],
    visibility: IssueVisibility.PRIVATE,
    location: { address: "Block A", coordinates: { latitude: 10, longitude: 76 } },
    status: IssueStatus.VERIFIED,
  };

  it("enforces view, donate, and activity registration rules across roles and visibility", async () => {
    expect(await policy.canViewIssue(privateVerifiedIssue, "creator-1", [Role.USER])).toBe(true);
    expect(await policy.canViewIssue(privateVerifiedIssue, "admin-1", [Role.ADMIN])).toBe(true);
    expect(await policy.canViewIssue(privateVerifiedIssue, "member-1", [Role.USER])).toBe(true);
    expect(await policy.canViewIssue(privateVerifiedIssue, "stranger-1", [Role.USER])).toBe(false);

    const rejectedPublic: Issue = {
      ...privateVerifiedIssue,
      visibility: IssueVisibility.PUBLIC,
      status: IssueStatus.REJECTED,
    };
    expect(await policy.canViewIssue(rejectedPublic, "stranger-1", [Role.USER])).toBe(false);
    await expect(policy.assertCanViewIssue(rejectedPublic, "stranger-1", [Role.USER])).rejects.toThrow(
      /rejected issue/i
    );

    await expect(policy.assertCanDonateToIssue(privateVerifiedIssue, "stranger-1")).rejects.toThrow(
      /donate to this private issue/i
    );
    await expect(policy.assertCanDonateToIssue(privateVerifiedIssue, "member-1")).resolves.toBeUndefined();
    await expect(policy.assertCanRegisterForActivity(privateVerifiedIssue, "stranger-1")).rejects.toThrow(
      /private community activity/i
    );
  });
});

describe("Community Support Score & Uploaded File Enrichment", () => {
  it("computes support score and handles neutral-only edge case", () => {
    const empty = calculateCommunitySupportScore([
      { commentId: "1", classification: CommentClassification.NEUTRAL },
    ]);
    expect(empty.score).toBeNull();
    expect(empty.overallClassification).toBe(AIOverallClassification.INSUFFICIENT_DATA);

    const mixed = calculateCommunitySupportScore([
      { commentId: "1", classification: CommentClassification.SUPPORTS_REPORT },
      { commentId: "2", classification: CommentClassification.CHALLENGES_REPORT },
    ]);
    expect(mixed.score).toBe(50);
    expect(mixed.overallClassification).toBe(AIOverallClassification.MIXED_FEEDBACK);

    const challenge = calculateCommunitySupportScore([
      { commentId: "1", classification: CommentClassification.SUPPORTS_REPORT },
      { commentId: "2", classification: CommentClassification.CHALLENGES_REPORT },
      { commentId: "3", classification: CommentClassification.CHALLENGES_REPORT },
      { commentId: "4", classification: CommentClassification.CHALLENGES_REPORT },
    ]);
    expect(challenge.score).toBe(25);
    expect(challenge.overallClassification).toBe(AIOverallClassification.COMMUNITY_LEANING_CHALLENGE);
  });

  it("extracts S3 keys, caches presigned URLs, and masks sensitive provider docs when requested", async () => {
    expect(extractS3Key("https://bucket.s3.ap-south-1.amazonaws.com/issues/images/photo%201.png?X-Amz-Algo=1")).toBe(
      "issues/images/photo 1.png"
    );

    const storage: IStorageService = {
      upload: vi.fn(),
      getPresignedUrl: vi.fn(async (key: string) => `https://signed.example/${key}`),
      delete: vi.fn(),
    };

    const cache = new Map<string, string>();
    const first = await refreshUploadedFileUrl(
      { key: "issues/images/a.png", url: "old", originalName: "a.png", mimeType: "image/png", size: 10 },
      storage,
      cache
    );
    const second = await refreshUploadedFileUrl(
      { key: "issues/images/a.png", url: "old", originalName: "a.png", mimeType: "image/png", size: 10 },
      storage,
      cache
    );
    expect(first?.url).toBe("https://signed.example/issues/images/a.png");
    expect(second?.url).toBe("https://signed.example/issues/images/a.png");
    expect(storage.getPresignedUrl).toHaveBeenCalledTimes(1);

    const docs = await refreshProviderDocuments(
      {
        identityProof: { key: "k/id.pdf", url: "u1", originalName: "id.pdf", mimeType: "application/pdf", size: 100 },
        profileImage: { key: "k/prof.png", url: "u2", originalName: "prof.png", mimeType: "image/png", size: 100 },
      },
      storage,
      new Map(),
      { includeSensitive: false }
    );
    expect(docs.identityProof).toBeUndefined();
    expect(docs.profileImage?.url).toBe("https://signed.example/k/prof.png");
  });

  it("enriches issue lists with batched vote summaries and refreshed image URLs", async () => {
    const storage: IStorageService = {
      upload: vi.fn(),
      getPresignedUrl: vi.fn(async (key: string) => `https://signed.example/${key}`),
      delete: vi.fn(),
    };
    const voteRepo: IIssueVoteRepository = {
      addVote: vi.fn(),
      removeVote: vi.fn(),
      countByIssueId: vi.fn(),
      hasUserVoted: vi.fn(),
      getVoteSummariesByIssueIds: vi.fn(
        async () => new Map([["iss-1", { upvoteCount: 7, hasUpvoted: true }]])
      ),
    };

    const issues: Issue[] = [
      {
        id: "iss-1",
        createdBy: "u-1",
        title: "Pothole",
        description: "Deep pothole",
        category: "cat-1",
        images: [{ key: "issues/images/p.jpg", url: "stale", originalName: "p.jpg", mimeType: "image/jpeg", size: 50 }],
        visibility: IssueVisibility.PUBLIC,
        location: { address: "MG Road", coordinates: { latitude: 10, longitude: 76 } },
        status: IssueStatus.REPORTED,
      },
    ];

    const enriched = await mapAndEnrichIssueList(issues, storage, voteRepo, "u-2");
    expect(enriched[0]?.images[0]?.url).toBe("https://signed.example/issues/images/p.jpg");
    expect(enriched[0]?.upvoteCount).toBe(7);
    expect(enriched[0]?.hasUpvoted).toBe(true);
  });
});
