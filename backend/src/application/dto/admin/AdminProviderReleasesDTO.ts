import type { AdminFundReleaseItemDTO } from "./AdminFundReleaseDTO.ts";
import type {
    WalletTransactionDirection,
    WalletTransactionStatus,
    WalletTransactionType,
} from "../../../domain/entities/ProviderWallet.ts";

export interface AdminProviderReleasesSummaryDTO {
    readyToReleaseCount: number;
    awaitingCompletionCount: number;
    pendingPostponementCount?: number | undefined;
    delayedWorkCount?: number | undefined;
    missingScheduleCount?: number | undefined;
    totalReleasedPaise: number;
    totalReleasedRupees: number;
    totalTransactionsCount: number;
    operationalSupportReleasedPaise: number;
    completionReleasePaise: number;
}

export interface OperationalSupportTransactionSummaryDTO {
    id: string;
    amountPaise: number;
    amountRupees: number;
    status: WalletTransactionStatus;
    description: string;
    createdAt: string;
    releasedById: string;
    releasedByName: string;
}

export interface AdminAwaitingCompletionItemDTO extends AdminFundReleaseItemDTO {
    operationalSupportTransaction?: OperationalSupportTransactionSummaryDTO | undefined;
}

export interface AdminReleaseHistoryItemDTO {
    id: string;
    type: WalletTransactionType;
    direction: WalletTransactionDirection;
    status: WalletTransactionStatus;
    amountPaise: number;
    amountRupees: number;
    description: string;
    createdAt: string;
    proposalId: string;
    provider: {
        id: string;
        displayName: string;
        providerType?: string | undefined;
    };
    issue: {
        id: string;
        title: string;
        status: string;
        categoryName?: string | undefined;
        locationSummary?: string | undefined;
    };
    releasedBy: {
        id: string;
        fullName: string;
    };
}
