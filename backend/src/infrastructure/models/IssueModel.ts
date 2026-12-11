import { Schema, model, type Document, Types } from "mongoose";
import { uploadedFileSchema } from "../database/schemas/uploadedFileSchema.ts";
import { issueLocationSchema } from "../database/schemas/issueLocationSchema.ts";
import { IssueVisibility } from "../../domain/enums/IssueVisibility.ts";
import { IssueStatus } from "../../domain/enums/IssueStatus.ts";
import { ProposalWindowStatus } from "../../domain/enums/ProposalWindowStatus.ts";
import { ProposalFundingType } from "../../domain/enums/ProposalFundingType.ts";
import type { UploadedFile } from "../../domain/entities/UploadedFile.ts";
import type { IssueLocation } from "../../domain/entities/IssueLocation.ts";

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

export interface IssueExecutionDetailsSubdocument {
    expectedStartDate?: Date;
    expectedStartDateSubmittedAt?: Date;
    plannedAt?: Date;
    completionProofs?: UploadedFile[];
    completionSubmittedAt?: Date;
    completionStatus?: "PENDING" | "APPROVED" | "REJECTED";
    completionReviewedBy?: Types.ObjectId;
    completionReviewedAt?: Date;
    completionRejectionReason?: string;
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
                    completionProofs: { type: [uploadedFileSchema], default: undefined },
                    completionSubmittedAt: { type: Date },
                    completionStatus: {
                        type: String,
                        enum: ["PENDING", "APPROVED", "REJECTED"],
                    },
                    completionReviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
                    completionReviewedAt: { type: Date },
                    completionRejectionReason: { type: String, trim: true, maxlength: 1000 },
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

export const IssueModel = model<IssueDocument>("Issue", issueSchema);