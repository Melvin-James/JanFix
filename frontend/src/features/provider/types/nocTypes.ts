import type { UploadedFile } from "../../../types/uploadedFile";
import type { IssueStatus, IssueVisibility } from "../../issues/types/issue";

export type NocSubmissionStatus = "SUBMITTED" | "NOT_SUBMITTED";
export type NocProjectTypeFilter = "ALL" | "NORMAL" | "COMMUNITY";
export type NocVisibilityFilter = "ALL" | IssueVisibility;
export type NocStatusFilter = "ALL" | NocSubmissionStatus;

export interface ProviderNocIssueItem {
  id: string;
  title: string;
  description: string;
  categoryName?: string;
  location?: {
    address?: string;
    city?: string;
  };
  visibility: IssueVisibility;
  isCommunityIssue: boolean;
  status: IssueStatus;
  proposalSelectedAt?: string;
  permissionReview?: {
    authorityName: string;
    referenceNumber?: string;
    issueDate?: string;
    document: UploadedFile;
    submittedAt: string;
    status: "PENDING" | "APPROVED" | "REJECTED";
    rejectionReason?: string;
  };
}

export interface ProviderNocListParams {
  page: number;
  limit: number;
  search?: string;
  visibility?: IssueVisibility;
  nocStatus?: NocSubmissionStatus;
  isCommunityIssue?: boolean;
}

export interface ProviderNocListResponse {
  issues: ProviderNocIssueItem[];
  totalItems: number;
  totalPages: number;
  page: number;
  limit: number;
}

export interface SubmitNocPayload {
  authorityName: string;
  referenceNumber?: string;
  issueDate?: string;
  document: UploadedFile;
}
