import type { UploadedFile } from "../../provider/types/uploadedFile";

export type IssueVisibility = "PUBLIC" | "PRIVATE";

export type IssueStatus =
  | "REPORTED"
  | "VERIFIED"
  | "REJECTED"
  | "PERMISSION_PENDING"
  | "FUNDRAISING"
  | "GOAL_REACHED"
  | "PLANNED"
  | "ONGOING"
  | "COMPLETED"
  | "RESOLVED";

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface IssueLocation {
  address: string;
  coordinates: Coordinates;
  locality?: string;
  city?: string;
  state?: string;
  postalCode?: string;
}

export interface IssueFundingSnapshot {
  fundingType: "COMMUNITY_FUNDING" | "NGO_OWN_FUNDING";
  providerBudgetPaise: number;
  providerBudgetRupees: number;
  platformFeeRatePercent: number;
  platformFeePaise: number;
  platformFeeRupees: number;
  fundingTargetPaise: number;
  fundingTargetRupees: number;
  amountRaisedPaise: number;
  amountRaisedRupees: number;
  operationalSupportPercent?: number;
  finalReleasePercent?: number;
  operationalSupportPaise?: number;
  operationalSupportRupees?: number;
  finalReleasePaise?: number;
  finalReleaseRupees?: number;
  operationalSupportReleasedAt?: string;
  finalReleaseCreditedAt?: string;
  selectedProposalId: string;
  selectedAt: string;
}

export type ExecutionStatus =
  | "UPCOMING"
  | "POSTPONEMENT_REQUESTED"
  | "POSTPONED"
  | "RESCHEDULED"
  | "ONGOING"
  | "DELAYED";

export type PostponementRequestStatus = "PENDING" | "APPROVED" | "REJECTED";

export type ScheduleHistoryEventType =
  | "INITIAL_RELEASE"
  | "POSTPONEMENT_REQUESTED"
  | "POSTPONEMENT_APPROVED"
  | "POSTPONEMENT_REJECTED"
  | "RESCHEDULED"
  | "MARKED_DELAYED"
  | "WORK_STARTED"
  | "COMPLETION_SUBMITTED"
  | "COMPLETION_APPROVED"
  | "COMPLETION_REJECTED";

export interface WorkScheduleRoadmapItem {
  id?: string;
  heading: string;
  description: string;
  startTime: string;
  endTime: string;
  order: number;
}

export interface WorkScheduleSnapshot {
  version?: number;
  scheduledStartAt: string;
  scheduledCompletionAt?: string;
  scheduledDate?: string;
  dateKey: string;
  timeOfDay: string;
  completionTimeOfDay?: string;
  timezone: string;
  executionRoadmap?: WorkScheduleRoadmapItem[];
  source: "ORIGINAL_PROPOSAL" | "PROPOSAL" | "PROVIDER_RESCHEDULE";
  setAt: string;
  proposalId?: string;
  postponementRequestId?: string;
}

export interface IssueScheduleHistoryItem {
  id?: string;
  eventType: ScheduleHistoryEventType;
  scheduleVersion?: number;
  previousScheduledStartAt?: string;
  newScheduledStartAt?: string;
  newScheduledCompletionAt?: string;
  executionRoadmap?: WorkScheduleRoadmapItem[];
  occurredAt: string;
  actorRole: "PROVIDER" | "ADMIN" | "SYSTEM";
  publicNote?: string;
}

export interface CompletionReviewHistoryItem {
  id?: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  description?: string;
  proofCount: number;
  submittedAt: string;
  submittedBy: string;
  reviewedBy?: string;
  reviewedAt?: string;
  rejectionReason?: string;
}

export interface IssuePostponementRequest {
  requestId: string;
  requestedBy: string;
  requestedAt: string;
  referencedScheduleStartAt: string;
  reason: string;
  proofDocument: UploadedFile;
  previousExecutionStatus: ExecutionStatus;
  status: PostponementRequestStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  adminDecisionMessage?: string;
}

export interface IssueExecutionDetails {
  expectedStartDate?: string;
  expectedStartDateSubmittedAt?: string;
  plannedAt?: string;
  executionStatus?: ExecutionStatus;
  originalSchedule?: WorkScheduleSnapshot;
  activeSchedule?: WorkScheduleSnapshot;
  scheduleHistory?: IssueScheduleHistoryItem[];
  activePostponementRequest?: IssuePostponementRequest;
  postponementHistory?: IssuePostponementRequest[];
  actualStartedAt?: string;
  delayedDetectedAt?: string;
  hasMissingOrInvalidSchedule?: boolean;
  completionProofs?: UploadedFile[];
  completionDescription?: string;
  completionSubmittedAt?: string;
  completionStatus?: "PENDING" | "APPROVED" | "REJECTED";
  completionReviewedAt?: string;
  completionRejectionReason?: string;
  completionReviewHistory?: CompletionReviewHistoryItem[];
}

export interface PublicSelectedProposal {
  id: string;
  estimatedTeamSize: number;
  estimatedDurationHours: number;
  fundingType: "COMMUNITY_FUNDING" | "NGO_OWN_FUNDING";
  budgetItems: {
    id?: string;
    heading: string;
    amountPaise: number;
    amountRupees: number;
  }[];
  totalBudgetPaise: number;
  totalBudgetRupees: number;
  executionRoadmap: {
    id?: string;
    heading: string;
    description: string;
    startTime: string;
    endTime: string;
    order: number;
  }[];
  ngoDetails?: {
    requiresFunding: boolean;
    participationMode: string;
    expectedParticipants?: number;
    requiresCommunityChat: boolean;
  };
  submittedAt: string;
}

export interface PublicProviderProfile {
  id: string;
  fullName: string;
  providerType: string;
  organizationName?: string;
  bio?: string;
  profileImage?: string;
  logo?: string;
  teamSize?: number;
  communityPhotos?: string[];
}

export interface IssueTimelineEvent {
  status: IssueStatus;
  title: string;
  description: string;
  timestamp?: string;
  isCompleted: boolean;
  isCurrent: boolean;
}

export interface Issue {
  id: string;
  createdBy: string;
  reporterName?: string;
  title: string;
  description: string;
  category: string;
  categoryName?: string;
  images: UploadedFile[];
  visibility: IssueVisibility;
  location: IssueLocation;
  status: IssueStatus;
  isReviewEligible?: boolean;
  reviewEligibleAt?: string;
  rejectionReason?: string;
  proposalOpenedAt?: string;
  proposalDeadlineAt?: string;
  proposalWindowStatus?: "OPEN" | "CLOSED" | "CANCELLED";
  selectedProposalId?: string;
  proposalSelectedAt?: string;
  fundingSnapshot?: IssueFundingSnapshot;
  executionDetails?: IssueExecutionDetails;
  goalReachedAt?: string;
  selectedProposal?: PublicSelectedProposal;
  selectedProvider?: PublicProviderProfile;
  timelineEvents?: IssueTimelineEvent[];
  isCommunityIssue?: boolean;
  communityParticipantCount?: number;
  upvoteCount?: number;
  hasUpvoted?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateIssuePayload {
  title: string;
  description: string;
  categoryId: string;
  images: UploadedFile[];
  visibility: IssueVisibility;
  location: IssueLocation;
}

export interface CreateIssueResponse {
  success: boolean;
  message: string;
  issue: Issue;
}

export interface IssueDetailsResponse {
  success: boolean;
  issue: Issue;
}

export interface UserIssuesResponse {
  success: boolean;
  issues: Issue[];
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
}

export interface CommunityActivityStatus {
  isRegistered: boolean;
  currentParticipants: number;
  maxCapacity: number;
  remainingSlots: number;
  isRegistrationOpen: boolean;
  requiresCommunityChat: boolean;
  registeredAt?: string;
}

export interface CommunityActivityRegistrationResult {
  isRegistered: boolean;
  currentParticipants: number;
  maxCapacity: number;
  remainingSlots: number;
  isRegistrationOpen: boolean;
  requiresCommunityChat: boolean;
  registrationId: string;
  registeredAt: string;
}

export interface RegisterCommunityActivityPayload {
  phoneNumber: string;
}

export interface RegisterCommunityActivityResponse {
  success: boolean;
  message: string;
  registration: CommunityActivityRegistrationResult;
}

export interface CommunityActivityStatusResponse {
  success: boolean;
  status: CommunityActivityStatus;
}

export interface PrivateIssueMemberItem {
  id: string;
  issueId: string;
  userId: string;
  fullName: string;
  profileImage?: string;
  addedBy: string;
  addedAt: string;
}

export interface PrivateIssueAutocompleteUser {
  id: string;
  fullName: string;
  profileImage?: string;
}

export interface FeedIssuesParams {
  page?: number;
  pageSize?: number;
  search?: string;
  category?: string;
  status?: string;
  visibility?: string;
  isCommunityIssue?: boolean;
}

export interface FeedIssuesResponse {
  success: boolean;
  issues: Issue[];
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
}

export interface UpvoteStateResponse {
  success: boolean;
  message?: string;
  hasUpvoted: boolean;
  upvoteCount: number;
}

export interface CommentAuthor {
  id: string;
  fullName: string;
}

export interface IssueComment {
  id: string;
  issueId: string;
  body: string;
  author: CommentAuthor;
  createdAt: string;
  updatedAt: string;
}

export interface IssueCommentsResponse {
  success: boolean;
  comments: IssueComment[];
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
}

export interface CreateCommentPayload {
  body: string;
}

export interface CreateCommentResponse {
  success: boolean;
  message: string;
  comment: IssueComment;
}

export interface IssueFilters {
  page?: number;
  pageSize?: number;
  category?: string;
  visibility?: IssueVisibility | "ALL";
  status?: IssueStatus | "ALL";
  search?: string;
}

export type PublicMapStatusGroup = "REPORTED" | "VERIFIED" | "IN_PROGRESS" | "RESOLVED";

export interface PublicMapIssueLocation {
  coordinates: Coordinates;
  locality?: string;
  city?: string;
}

export interface PublicMapIssue {
  id: string;
  title: string;
  categoryId: string;
  categoryName: string;
  status: IssueStatus;
  location: PublicMapIssueLocation;
  isCommunityIssue?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface PublicMapSummary {
  total: number;
  reported: number;
  verified: number;
  inProgress: number;
  resolved: number;
}

export interface PublicMapIssuesParams {
  limit?: number;
  statusGroup?: PublicMapStatusGroup | "ALL";
  category?: string;
}

export interface PublicMapIssuesResponse {
  success: boolean;
  issues: PublicMapIssue[];
  summary: PublicMapSummary;
  totalMatching: number;
}

export interface PublicIssueStats {
  publicIssuesReported: number;
  reportedCount: number;
  verifiedCount: number;
  inProgressCount: number;
  resolvedCount: number;
  communityActivitiesCount: number;
  mappableIssuesCount: number;
}

export interface PublicIssueStatsResponse {
  success: boolean;
  stats: PublicIssueStats;
}
