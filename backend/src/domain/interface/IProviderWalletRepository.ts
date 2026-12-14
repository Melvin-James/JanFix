import type { ClientSession } from "mongoose";
import type {
    AdminReleaseHistoryItem,
    AdminReleaseTotals,
    ProviderWallet,
    ProviderWalletTransaction,
    WalletTransactionStatus,
    WalletTransactionType,
} from "../entities/ProviderWallet.ts";
import type { PaginatedResult } from "../../shared/types/Pagination.ts";

export interface CreditWalletInput {
    providerUserId: string;
    issueId: string;
    proposalId: string;
    type: WalletTransactionType;
    amountPaise: number;
    description: string;
    releasedBy: string;
}

export interface AdminReleaseHistoryFilters {
    search?: string | undefined;
    type?: WalletTransactionType | "ALL" | undefined;
    status?: WalletTransactionStatus | "ALL" | undefined;
    startDate?: Date | undefined;
    endDate?: Date | undefined;
}

export interface ProviderWalletTransactionFilters {
    type?: WalletTransactionType | "ALL" | undefined;
    status?: WalletTransactionStatus | "ALL" | undefined;
    startDate?: Date | undefined;
    endDate?: Date | undefined;
    search?: string | undefined;
}

export interface ProviderWalletTotalsSummary {
    completedCreditsPaise: number;
    completedDebitsPaise: number;
    operationalSupportCreditedPaise: number;
    completionReleaseCreditedPaise: number;
    completedTransactionsCount: number;
}

export interface IProviderWalletRepository {
    getOrCreateWallet(providerUserId: string, session?: ClientSession): Promise<ProviderWallet>;
    creditWalletAtomic(
        input: CreditWalletInput,
        session: ClientSession
    ): Promise<{ wallet: ProviderWallet; transaction: ProviderWalletTransaction }>;
    getTransactionsByProvider(
        providerUserId: string,
        page: number,
        limit: number,
        filters?: ProviderWalletTransactionFilters
    ): Promise<{ transactions: ProviderWalletTransaction[]; total: number }>;
    getProviderWalletTotalsSummary?(providerUserId: string): Promise<ProviderWalletTotalsSummary>;
    hasTransactionForIssue(issueId: string, type: WalletTransactionType): Promise<boolean>;
    findAdminReleaseHistory(
        page: number,
        pageSize: number,
        filters?: AdminReleaseHistoryFilters
    ): Promise<PaginatedResult<AdminReleaseHistoryItem>>;
    getAdminReleaseTotals(): Promise<AdminReleaseTotals>;
}
