import { Schema, model, type Document, Types } from "mongoose";
import { uploadedFileSchema } from "../database/schemas/uploadedFileSchema.ts";
import { issueLocationSchema } from "../database/schemas/issueLocationSchema.ts";
import { IssueVisibility } from "../../domain/enums/IssueVisibility.ts";
import { IssueStatus } from "../../domain/enums/IssueStatus.ts";
import { ProposalWindowStatus } from "../../domain/enums/ProposalWindowStatus.ts";
import { ProposalFundingType } from "../../domain/enums/ProposalFundingType.ts";
import { ExecutionStatus } from "../../domain/enums/ExecutionStatus.ts";
import type { UploadedFile } from "../../domain/entities/UploadedFile.ts";
import type { IssueLocation } from "../../domain/entities/IssueLocation.ts";
import type {
    PostponementRequestStatus,
    ScheduleHistoryEventType,
    ScheduleSource,
} from "../../domain/entities/Issue.ts";

export interface IssuePermissionReviewSubdocument {
    authorityName: string;
    referenceNumber?: string;
    issueDate?: Date;
    document: UploadedFile;
    submittedAt: Date;
    status: "PENDING" | "APPROVED" | "REJECTED";
    reviewedBy?: Types.ObjectId;
    reviewedAt?: Date;
    rejectionReason?: string;
}

export interface WorkScheduleRoadmapItemSubdocument {
    _id?: Types.ObjectId;
    heading: string;
    description: string;
    startTime: string;
    endTime: string;
    order: number;
}

export interface WorkScheduleSnapshotSubdocument {
    version?: number;
    scheduledStartAt: Date;
    scheduledCompletionAt?: Date;
    scheduledDate?: string;
    dateKey: string;
    timeOfDay: string;
    completionTimeOfDay?: string;
    timezone: string;
    executionRoadmap?: WorkScheduleRoadmapItemSubdocument[];
    source: ScheduleSource;
    setAt: Date;
    setBy?: Types.ObjectId;
    proposalId?: Types.ObjectId;
    postponementRequestId?: string;
}

export interface IssueScheduleHistoryEntrySubdocument {
    _id?: Types.ObjectId;
    eventType: ScheduleHistoryEventType;
    scheduleVersion?: number;
    previousScheduledStartAt?: Date;
    newScheduledStartAt?: Date;
    newScheduledCompletionAt?: Date;
    executionRoadmap?: WorkScheduleRoadmapItemSubdocument[];
    occurredAt: Date;
    actorId?: Types.ObjectId;
    actorRole: "PROVIDER" | "ADMIN" | "SYSTEM";
    publicNote?: string;
}

export interface CompletionReviewHistoryEntrySubdocument {
    _id?: Types.ObjectId;
    status: "PENDING" | "APPROVED" | "REJECTED";
    description?: string;
    proofCount: number;
    submittedAt: Date;
    submittedBy: Types.ObjectId;
    reviewedBy?: Types.ObjectId;
    reviewedAt?: Date;
    rejectionReason?: string;
}

export interface IssuePostponementRequestSubdocument {
    requestId: string;
    requestedBy: Types.ObjectId;
    requestedAt: Date;
    referencedScheduleStartAt: Date;
    reason: string;
    proofDocument: UploadedFile;
    previousExecutionStatus: ExecutionStatus;
    status: PostponementRequestStatus;
    reviewedBy?: Types.ObjectId;
    reviewedAt?: Date;
    adminDecisionMessage?: string;
}

export interface IssueExecutionDetailsSubdocument {
    expectedStartDate?: Date;
    expectedStartDateSubmittedAt?: Date;
    plannedAt?: Date;
    executionStatus?: ExecutionStatus;
    originalSchedule?: WorkScheduleSnapshotSubdocument;
    activeSchedule?: WorkScheduleSnapshotSubdocument;
    scheduleHistory?: IssueScheduleHistoryEntrySubdocument[];
    activePostponementRequest?: IssuePostponementRequestSubdocument;
    postponementHistory?: IssuePostponementRequestSubdocument[];
    actualStartedAt?: Date;
    actualStartedBy?: Types.ObjectId;
    delayedDetectedAt?: Date;
    completionProofs?: UploadedFile[];
    completionDescription?: string;
    completionSubmittedAt?: Date;
    completionStatus?: "PENDING" | "APPROVED" | "REJECTED";
    completionReviewedBy?: Types.ObjectId;
    completionReviewedAt?: Date;
    completionRejectionReason?: string;
    completionReviewHistory?: CompletionReviewHistoryEntrySubdocument[];
}

export interface IssueFundingSnapshotSubdocument {
    fundingType: ProposalFundingType;
    providerBudgetPaise: number;
    platformFeeRatePercent: number;
    platformFeePaise: number;
    fundingTargetPaise: number;
    amountRaisedPaise: number;
    reservedAmountPaise?: number;
    operationalSupportPercent?: number;
    finalReleasePercent?: number;
    operationalSupportPaise?: number;
    finalReleasePaise?: number;
    operationalSupportReleasedAt?: Date;
    operationalSupportReleasedBy?: Types.ObjectId;
    finalReleaseCreditedAt?: Date;
    finalReleaseCreditedBy?: Types.ObjectId;
    selectedProposalId: Types.ObjectId;
    selectedAt: Date;
}

export interface IssueDocument extends Document {
    createdBy: Types.ObjectId;
    title: string;
    description: string;
    category: Types.ObjectId;
    images: UploadedFile[];
    visibility: IssueVisibility;
    location: IssueLocation;
    status: IssueStatus;
    rejectionReason?: string;
    proposalOpenedAt?: Date;
    proposalDeadlineAt?: Date;
    proposalWindowStatus?: ProposalWindowStatus;
    selectedProposalId?: Types.ObjectId;
    proposalSelectedAt?: Date;
    fundingSnapshot?: IssueFundingSnapshotSubdocument;
    permissionReview?: IssuePermissionReviewSubdocument;
    executionDetails?: IssueExecutionDetailsSubdocument;
    permissionApprovedAt?: Date;
    goalReachedAt?: Date;
    resolvedAt?: Date;
    isCommunityIssue: boolean;
    communityParticipantCount: number;
    createdAt: Date;
    updatedAt: Date;
}

const workScheduleRoadmapItemSchema = new Schema<WorkScheduleRoadmapItemSubdocument>(
    {
        heading: { type: String, required: true, trim: true, maxlength: 100 },
        description: { type: String, required: true, trim: true, maxlength: 1000 },
        startTime: { type: String, required: true, trim: true },
        endTime: { type: String, required: true, trim: true },
        order: { type: Number, required: true, default: 0 },
    },
    { _id: true }
);

const workScheduleSnapshotSchema = new Schema<WorkScheduleSnapshotSubdocument>(
    {
        version: { type: Number, default: 1 },
        scheduledStartAt: { type: Date, required: true },
        scheduledCompletionAt: { type: Date },
        scheduledDate: { type: String, trim: true, maxlength: 10 },
        dateKey: { type: String, required: true, trim: true, maxlength: 10 },
        timeOfDay: { type: String, required: true, trim: true, maxlength: 5 },
        completionTimeOfDay: { type: String, trim: true, maxlength: 5 },
        timezone: { type: String, required: true, trim: true, maxlength: 64 },
        executionRoadmap: { type: [workScheduleRoadmapItemSchema], default: undefined },
        source: {
            type: String,
            enum: ["ORIGINAL_PROPOSAL", "PROPOSAL", "PROVIDER_RESCHEDULE"],
            required: true,
        },
        setAt: { type: Date, required: true },
        setBy: { type: Schema.Types.ObjectId, ref: "User" },
        proposalId: { type: Schema.Types.ObjectId, ref: "Proposal" },
        postponementRequestId: { type: String, trim: true, maxlength: 100 },
    },
    { _id: false }
);

const scheduleHistoryEntrySchema = new Schema<IssueScheduleHistoryEntrySubdocument>(
    {
        eventType: {
            type: String,
            enum: [
                "INITIAL_RELEASE",
                "POSTPONEMENT_REQUESTED",
                "POSTPONEMENT_APPROVED",
                "POSTPONEMENT_REJECTED",
                "RESCHEDULED",
                "MARKED_DELAYED",
                "WORK_STARTED",
                "COMPLETION_SUBMITTED",
                "COMPLETION_APPROVED",
                "COMPLETION_REJECTED",
            ],
            required: true,
        },
        scheduleVersion: { type: Number },
        previousScheduledStartAt: { type: Date },
        newScheduledStartAt: { type: Date },
        newScheduledCompletionAt: { type: Date },
        executionRoadmap: { type: [workScheduleRoadmapItemSchema], default: undefined },
        occurredAt: { type: Date, required: true },
        actorId: { type: Schema.Types.ObjectId, ref: "User" },
        actorRole: {
            type: String,
            enum: ["PROVIDER", "ADMIN", "SYSTEM"],
            required: true,
        },
        publicNote: { type: String, trim: true, maxlength: 500 },
    },
    { _id: true }
);

const completionReviewHistoryEntrySchema = new Schema<CompletionReviewHistoryEntrySubdocument>(
    {
        status: {
            type: String,
            enum: ["PENDING", "APPROVED", "REJECTED"],
            required: true,
        },
        description: { type: String, trim: true, maxlength: 2000 },
        proofCount: { type: Number, required: true, min: 0 },
        submittedAt: { type: Date, required: true },
        submittedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
        reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
        reviewedAt: { type: Date },
        rejectionReason: { type: String, trim: true, maxlength: 1000 },
    },
    { _id: true }
);

const postponementRequestSchema = new Schema<IssuePostponementRequestSubdocument>(
    {
        requestId: { type: String, required: true, trim: true, maxlength: 100 },
        requestedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
        requestedAt: { type: Date, required: true },
        referencedScheduleStartAt: { type: Date, required: true },
        reason: { type: String, required: true, trim: true, maxlength: 1000 },
        proofDocument: { type: uploadedFileSchema, required: true },
        previousExecutionStatus: {
            type: String,
            enum: Object.values(ExecutionStatus),
            required: true,
        },
        status: {
            type: String,
            enum: ["PENDING", "APPROVED", "REJECTED"],
            required: true,
        },
        reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
        reviewedAt: { type: Date },
        adminDecisionMessage: { type: String, trim: true, maxlength: 1000 },
    },
    { _id: false }
);

const fundingSnapshotSchema = new Schema<IssueFundingSnapshotSubdocument>(
    {
        fundingType: {
            type: String,
            enum: Object.values(ProposalFundingType),
            required: true,
        },
        providerBudgetPaise: {
            type: Number,
            required: true,
            default: 0,
        },
        platformFeeRatePercent: {
            type: Number,
            required: true,
            default: 5,
        },
        platformFeePaise: {
            type: Number,
            required: true,
            default: 0,
        },
        fundingTargetPaise: {
            type: Number,
            required: true,
            default: 0,
        },
        amountRaisedPaise: {
            type: Number,
            required: true,
            default: 0,
        },
        reservedAmountPaise: {
            type: Number,
            default: 0,
        },
        operationalSupportPercent: {
            type: Number,
            default: 20,
        },
        finalReleasePercent: {
            type: Number,
            default: 80,
        },
        operationalSupportPaise: {
            type: Number,
            default: 0,
        },
        finalReleasePaise: {
            type: Number,
            default: 0,
        },
        operationalSupportReleasedAt: {
            type: Date,
        },
        operationalSupportReleasedBy: {
            type: Schema.Types.ObjectId,
            ref: "User",
        },
        finalReleaseCreditedAt: {
            type: Date,
        },
        finalReleaseCreditedBy: {
            type: Schema.Types.ObjectId,
            ref: "User",
        },
        selectedProposalId: {
            type: Schema.Types.ObjectId,
            ref: "Proposal",
            required: true,
        },
        selectedAt: {
            type: Date,
            required: true,
            default: Date.now,
        },
    },
    { _id: false }
);

const issueSchema = new Schema<IssueDocument>(
    {
        createdBy: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true,
        },
        title: {
            type: String,
            required: true,
            trim: true,
            maxlength: 150,
        },
        description: {
            type: String,
            required: true,
            trim: true,
            maxlength: 3000,
        },
        category: {
            type: Schema.Types.ObjectId,
            ref: "Category",
            required: true,
            index: true,
        },
        images: {
            type: [uploadedFileSchema],
            validate: [
                (val: UploadedFile[]) => val.length <= 5,
                "{PATH} exceeds the limit of 5 photos",
            ],
            default: [],
        },
        visibility: {
            type: String,
            enum: Object.values(IssueVisibility),
            required: true,
        },
        location: {
            type: issueLocationSchema,
            required: true,
        },
        status: {
            type: String,
            enum: Object.values(IssueStatus),
            default: IssueStatus.REPORTED,
            required: true,
            index: true,
        },
        rejectionReason: {
            type: String,
            trim: true,
            maxlength: 1000,
        },
        proposalOpenedAt: {
            type: Date,
        },
        proposalDeadlineAt: {
            type: Date,
            index: true,
        },
        proposalWindowStatus: {
            type: String,
            enum: Object.values(ProposalWindowStatus),
            index: true,
        },
        selectedProposalId: {
            type: Schema.Types.ObjectId,
            ref: "Proposal",
            index: true,
        },
        proposalSelectedAt: {
            type: Date,
        },
        fundingSnapshot: {
            type: fundingSnapshotSchema,
        },
        permissionReview: {
            type: new Schema<IssuePermissionReviewSubdocument>(
                {
                    authorityName: { type: String, required: true, trim: true, maxlength: 200 },
                    referenceNumber: { type: String, trim: true, maxlength: 100 },
                    issueDate: { type: Date },
                    document: { type: uploadedFileSchema, required: true },
                    submittedAt: { type: Date, required: true },
                    status: {
                        type: String,
                        enum: ["PENDING", "APPROVED", "REJECTED"],
                        default: "PENDING",
                        required: true,
                    },
                    reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
                    reviewedAt: { type: Date },
                    rejectionReason: { type: String, trim: true, maxlength: 1000 },
                },
                { _id: false }
            ),
        },
        executionDetails: {
            type: new Schema<IssueExecutionDetailsSubdocument>(
                {
                    expectedStartDate: { type: Date },
                    expectedStartDateSubmittedAt: { type: Date },
                    plannedAt: { type: Date },
                    executionStatus: {
                        type: String,
                        enum: Object.values(ExecutionStatus),
                    },
                    originalSchedule: { type: workScheduleSnapshotSchema },
                    activeSchedule: { type: workScheduleSnapshotSchema },
                    scheduleHistory: { type: [scheduleHistoryEntrySchema], default: undefined },
                    activePostponementRequest: { type: postponementRequestSchema },
                    postponementHistory: { type: [postponementRequestSchema], default: undefined },
                    actualStartedAt: { type: Date },
                    actualStartedBy: { type: Schema.Types.ObjectId, ref: "User" },
                    delayedDetectedAt: { type: Date },
                    completionProofs: { type: [uploadedFileSchema], default: undefined },
                    completionDescription: { type: String, trim: true, maxlength: 2000 },
                    completionSubmittedAt: { type: Date },
                    completionStatus: {
                        type: String,
                        enum: ["PENDING", "APPROVED", "REJECTED"],
                    },
                    completionReviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
                    completionReviewedAt: { type: Date },
                    completionRejectionReason: { type: String, trim: true, maxlength: 1000 },
                    completionReviewHistory: {
                        type: [completionReviewHistoryEntrySchema],
                        default: undefined,
                    },
                },
                { _id: false }
            ),
        },
        permissionApprovedAt: {
            type: Date,
        },
        goalReachedAt: {
            type: Date,
        },
        resolvedAt: {
            type: Date,
        },
        isCommunityIssue: {
            type: Boolean,
            default: false,
            index: true,
        },
        communityParticipantCount: {
            type: Number,
            default: 0,
            min: 0,
            required: true,
        },
    },
    {
        timestamps: true,
    }
);

// Indexes for query performance
issueSchema.index({ createdAt: -1 });
issueSchema.index({ createdBy: 1, createdAt: -1 });
issueSchema.index({ status: 1, visibility: 1 });
issueSchema.index({ status: 1, createdAt: 1 });
issueSchema.index({ status: 1, proposalWindowStatus: 1, proposalDeadlineAt: 1 });
issueSchema.index({ isCommunityIssue: 1, status: 1, visibility: 1 });
issueSchema.index({
    status: 1,
    "executionDetails.executionStatus": 1,
    "executionDetails.activeSchedule.scheduledStartAt": 1,
});
issueSchema.index({ "fundingSnapshot.fundingType": 1, status: 1, goalReachedAt: -1 });
issueSchema.index({ "fundingSnapshot.fundingType": 1, "fundingSnapshot.selectedAt": -1 });
issueSchema.index({ status: 1, "executionDetails.completionStatus": 1 });
issueSchema.index({ status: 1, "permissionReview.status": 1 });
issueSchema.index({ status: 1, category: 1, proposalWindowStatus: 1, proposalDeadlineAt: 1 });

export const IssueModel = model<IssueDocument>("Issue", issueSchema);