import type {
  IssueExecutionDetails,
  IssueLocation,
  IssueStatus,
  IssueVisibility,
  PublicSelectedProposal,
} from "../../issues/types/issue";
import type { ProposalWindowStatus } from "./proposalTypes";
import type { UploadedFile } from "../../../types/uploadedFile";
import type { NotificationType } from "../../notifications/types/notificationTypes";

export type ProviderPriorityActionType =
  | "DELAYED_WORK"
  | "START_WORK_REQUIRED"
  | "RESCHEDULE_REQUIRED"
  | "COMPLETION_PROOF_REQUIRED"
  | "COMPLETION_PROOF_UPDATE"
  | "EXPECTED_START_DATE_REQUIRED"
  | "NOC_REQUIRED";

export type ProviderWorkBucketKey =
  | "ACTION_REQUIRED"
  | "UPCOMING_SCHEDULED"
  | "RESCHEDULED"
  | "ONGOING"
  | "POSTPONEMENT_REQUESTED"
  | "AWAITING_COMPLETION_REVIEW"
  | "AWAITING_ADMIN_OTHER"
  | "NGO_OWN_FUNDED_PLANNED"
  | "FUNDRAISING"
  | "COMPLETED";

export interface ProviderActionEligibility {
  canStartWork: boolean;
  canRequestPostponement: boolean;
  canReschedule: boolean;
  canSubmitCompletion: boolean;
  canSubmitExpectedStartDate: boolean;
  canManageNoc: boolean;
}

export interface ProviderDashboardWorkItem {
  id: string;
  title: string;
  description: string;
  category: string;
  categoryName?: string;
  location: IssueLocation;
  images: UploadedFile[];
  visibility: IssueVisibility;
  isCommunityIssue: boolean;
  status: IssueStatus;
  fundingType?: "COMMUNITY_FUNDING" | "NGO_OWN_FUNDING";
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
  goalReachedAt?: string;
  permissionReview?: {
    authorityName: string;
    status: "PENDING" | "APPROVED" | "REJECTED";
    submittedAt: string;
    rejectionReason?: string;
  };
  executionDetails?: IssueExecutionDetails;
  selectedProposal?: PublicSelectedProposal;
  scheduledStartAt?: string;
  scheduledCompletionAt?: string;
  activeScheduleVersion?: number;
  priorityRank?: number;
  priorityActionType?: ProviderPriorityActionType;
  nextActionLabel?: string;
  workBucket: ProviderWorkBucketKey;
  actionEligibility: ProviderActionEligibility;
  hasOverdueStart?: boolean;
  linkTo: string;
}

export interface ProviderDashboardOpportunity {
  id: string;
  title: string;
  description: string;
  category: string;
  categoryName?: string;
  location: IssueLocation;
  visibility: IssueVisibility;
  status: IssueStatus;
  proposalWindowStatus?: ProposalWindowStatus;
  proposalDeadlineAt?: string;
  isCommunityIssue: boolean;
  hasSubmittedProposal: boolean;
  proposalCount: number;
  images: UploadedFile[];
  createdAt: string;
}

export interface ProviderDashboardActivity {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  issueId?: string;
  proposalId?: string;
  metadata?: Record<string, unknown>;
  isRead: boolean;
  createdAt: string;
}

export interface ProviderDashboardRecentTransaction {
  id: string;
  issueId: string;
  issueTitle: string;
  type: "OPERATIONAL_SUPPORT" | "COMPLETION_RELEASE";
  amountPaise: number;
  status: "COMPLETED";
  description: string;
  createdAt: string;
}

export interface ProviderDashboardFinancialSummary {
  walletBalancePaise: number;
  totalCreditedPaise: number;
  completedWalletTransactionsCount: number;
  expectedRemainingReleasesPaise: number;
  expectedOperationalSupportPaise: number;
  expectedCompletionReleasePaise: number;
  isReconciled: boolean;
  reconciliationWarnings: string[];
  recentTransactions: ProviderDashboardRecentTransaction[];
  disclaimer: string;
}

export interface ProviderDashboardKpis {
  actionRequiredCount: number;
  upcomingScheduledCount: number;
  ongoingWorkCount: number;
  awaitingAdminDecisionCount: number;
  walletBalancePaise: number;
  completedWalletTransactionsCount: number;
}

export interface ProviderDashboardData {
  serverNow: string;
  providerDisplayName: string;
  kpis: ProviderDashboardKpis;
  actionRequiredItems: ProviderDashboardWorkItem[];
  workBuckets: {
    upcomingScheduled: ProviderDashboardWorkItem[];
    rescheduled: ProviderDashboardWorkItem[];
    ongoing: ProviderDashboardWorkItem[];
    postponementRequested: ProviderDashboardWorkItem[];
    awaitingCompletionReview: ProviderDashboardWorkItem[];
    awaitingAdminOther: ProviderDashboardWorkItem[];
    ngoOwnFundedPlanned: ProviderDashboardWorkItem[];
  };
  opportunities: ProviderDashboardOpportunity[];
  recentActivity: ProviderDashboardActivity[];
  financialSummary: ProviderDashboardFinancialSummary;
}
