import mongoose, { type Document, type Types } from "mongoose";

import { Role } from "../../domain/enums/Role.ts";

import { AuthProvider } from "../../domain/enums/AuthProvider.ts";

import { providerProfileSchema } from "../database/schemas/providerProfileSchema.ts";

import { AccountStatus } from "../../domain/enums/AccountStatus.ts";

import type { ProviderType } from "../../domain/enums/ProviderType.ts";

import type { ApplicationStatus } from "../../domain/enums/ApplicationStatus.ts";

import type { ProviderStatus } from "../../domain/enums/ProviderStatus.ts";

import type { ApplicationMode } from "../../shared/types/AccessTokenPayload.ts";

// ─── Typed sub-document shapes ─────────────────────────────────────────────

export interface UploadedFileDoc {
    key: string;
    url: string;
    originalName: string;
    mimeType: string;
    size: number;
}

export interface ProviderIdentityDoc {
    providerType?: ProviderType;
    providerName?: string;
    responsiblePersonName?: string;
    address?: string;
    phone?: string;
}

export interface ProviderDocumentsDoc {
    identityProof?: UploadedFileDoc;
    profileImage?: UploadedFileDoc;
    ngoRegistrationDocument?: UploadedFileDoc;
    logo?: UploadedFileDoc;
    previousCommunityPhotos?: UploadedFileDoc[];
}

export interface ProviderWorkPreferencesDoc {
    categoriesWillingToWork?: Types.ObjectId[] | string[];
    websiteLinks?: string[];
}

export interface VolunteerGroupProfileDoc {
    memberCount: number;
}

export interface OrganizationProfileDoc {
    memberCount: number;
}

export interface ProviderStatusDoc {
    applicationStatus: ApplicationStatus;
    providerStatus?: ProviderStatus;
    submittedAt: Date;
    reviewedAt?: Date;
    rejectionReason?: string;
}

export interface ProviderPayoutDetailsDoc {
    accountHolderName: string;
    upiId: string;
    bankAccountNumber?: string;
    ifscCode?: string;
    submittedAt: Date;
}

export interface ProviderProfileDoc {
    identity?: ProviderIdentityDoc;
    documents?: ProviderDocumentsDoc;
    workPreferences?: ProviderWorkPreferencesDoc;
    volunteerGroupProfile?: VolunteerGroupProfileDoc;
    organizationProfile?: OrganizationProfileDoc;
    status: ProviderStatusDoc;
    payoutDetails?: ProviderPayoutDetailsDoc;
}

/**
 * The Mongoose document shape for a User — used by UserMapper.
 * Defined here as a plain interface extending Document so the mapper
 * can reference concrete sub-document types without any.
 */
export interface UserDocument extends Document {
    fullName: string;
    email: string;
    password?: string;
    roles: Role[];
    activeMode: ApplicationMode;
    isVerified: boolean;
    authProvider: AuthProvider;
    accountStatus: AccountStatus;
    googleId?: string;
    phoneNumber?: string;
    providerProfile?: ProviderProfileDoc;
}

// ─── Schema ─────────────────────────────────────────────────────────────────

const userSchema = new mongoose.Schema(
    {
        fullName: {
            type: String,
            required: true,
            trim: true,
        },

        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true,
        },

        password: {
            type: String,
            required: false,
        },

        roles: {
            type: [{
                type: String,
                enum: Object.values(Role),
            }],
            default: [Role.USER],
        },

        activeMode: {
            type: String,
            enum: ["USER", "SERVICE_PROVIDER"],
            default: "USER"
        },

        isVerified: {
            type: Boolean,
            default: false,
        },

        authProvider: {
            type: String,
            enum: Object.values(AuthProvider),
            default: AuthProvider.LOCAL,
        },

        accountStatus: {
            type: String,
            enum: Object.values(AccountStatus),
            default: AccountStatus.ACTIVE,
            required: true,
        },

        googleId: {
            type: String,
            sparse: true,
        },

        phoneNumber: {
            type: String
        },

        providerProfile: {
            type: providerProfileSchema,
            default: undefined,
        }
    },
    {
        timestamps: true,
    });

userSchema.index({ "providerProfile.status.applicationStatus": 1 });

const UserModel = mongoose.model<UserDocument>("User", userSchema);

export { UserModel };
export default UserModel;
