export type WalletTransactionType = "OPERATIONAL_SUPPORT" | "COMPLETION_RELEASE";
export type WalletTransactionDirection = "CREDIT";
export type WalletTransactionStatus = "COMPLETED";

export interface ProviderWallet {
    id: string;
    providerUserId: string;
    balancePaise: number;
    totalCreditedPaise: number;
    createdAt: Date;
    updatedAt: Date;
}

export interface ProviderWalletTransaction {
    id: string;
    providerUserId: string;
    issueId: string;
    issueTitle?: string | undefined;
    proposalId: string;
    type: WalletTransactionType;
    direction: WalletTransactionDirection;
    amountPaise: number;
    status: WalletTransactionStatus;
    description: string;
    releasedBy: string;
    createdAt: Date;
    updatedAt: Date;
}

export interface AdminReleaseHistoryItem {
    id: string;
    type: WalletTransactionType;
    direction: WalletTransactionDirection;
    status: WalletTransactionStatus;
    amountPaise: number;
    description: string;
    createdAt: Date;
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

export interface AdminReleaseTotals {
    totalReleasedPaise: number;
    totalTransactionsCount: number;
    operationalSupportReleasedPaise: number;
    completionReleasePaise: number;
}
