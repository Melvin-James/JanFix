import type { ClientSession } from "mongoose";
import type {
    ProviderWallet,
    ProviderWalletTransaction,
    WalletTransactionType,
} from "../entities/ProviderWallet.ts";

export interface CreditWalletInput {
    providerUserId: string;
    issueId: string;
    proposalId: string;
    type: WalletTransactionType;
    amountPaise: number;
    description: string;
    releasedBy: string;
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
        limit: number
    ): Promise<{ transactions: ProviderWalletTransaction[]; total: number }>;
    hasTransactionForIssue(issueId: string, type: WalletTransactionType): Promise<boolean>;
}
