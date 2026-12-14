import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { IProviderWalletRepository } from "../../../domain/interface/IProviderWalletRepository.ts";
import type { AdminProviderReleasesSummaryDTO } from "../../dto/admin/AdminProviderReleasesDTO.ts";

export class GetAdminProviderReleasesSummaryUseCase {
    constructor(
        private readonly _issueRepository: IIssueRepository,
        private readonly _walletRepository: IProviderWalletRepository
    ) {}

    async execute(): Promise<AdminProviderReleasesSummaryDTO> {
        const [readyToReleaseCount, awaitingCompletionCount, breakdown, walletTotals] = await Promise.all([
            this._issueRepository.countReadyToReleaseIssues(),
            this._issueRepository.countAwaitingCompletionIssues(),
            this._issueRepository.countAwaitingCompletionBreakdown
                ? this._issueRepository.countAwaitingCompletionBreakdown()
                : Promise.resolve({
                    pendingPostponementCount: 0,
                    delayedWorkCount: 0,
                    missingScheduleCount: 0,
                }),
            this._walletRepository.getAdminReleaseTotals(),
        ]);

        return {
            readyToReleaseCount,
            awaitingCompletionCount,
            pendingPostponementCount: breakdown.pendingPostponementCount,
            delayedWorkCount: breakdown.delayedWorkCount,
            missingScheduleCount: breakdown.missingScheduleCount,
            totalReleasedPaise: walletTotals.totalReleasedPaise,
            totalReleasedRupees: walletTotals.totalReleasedPaise / 100,
            totalTransactionsCount: walletTotals.totalTransactionsCount,
            operationalSupportReleasedPaise: walletTotals.operationalSupportReleasedPaise,
            completionReleasePaise: walletTotals.completionReleasePaise,
        };
    }
}
