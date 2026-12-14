import type { Request, Response, NextFunction } from "express";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import { sendSuccess } from "../../../shared/utils/ApiResponse.ts";
import { sendPaginated } from "../../../shared/response/index.ts";
import { ProviderWalletRepository } from "../../../infrastructure/repositories/ProviderWalletRepository.ts";
import { GetAdminPlatformRevenueOverviewUseCase } from "../../../application/use-cases/admin/GetAdminPlatformRevenueOverviewUseCase.ts";
import { GetAdminRevenueIssuesUseCase } from "../../../application/use-cases/admin/GetAdminRevenueIssuesUseCase.ts";
import { GetAdminRevenueIssueDetailUseCase } from "../../../application/use-cases/admin/GetAdminRevenueIssueDetailUseCase.ts";
import { GetAdminProviderFinanceOverviewUseCase } from "../../../application/use-cases/admin/GetAdminProviderFinanceOverviewUseCase.ts";
import { GetAdminProviderFinanceDetailUseCase } from "../../../application/use-cases/admin/GetAdminProviderFinanceDetailUseCase.ts";

const walletRepo = new ProviderWalletRepository();

export class AdminRevenueController {
    async getOverview(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const rangePreset =
                typeof req.query.rangePreset === "string" ? req.query.rangePreset : undefined;
            const startDate =
                typeof req.query.startDate === "string" ? req.query.startDate : undefined;
            const endDate =
                typeof req.query.endDate === "string" ? req.query.endDate : undefined;
            const fundingType =
                typeof req.query.fundingType === "string" ? req.query.fundingType : undefined;

            const useCase = new GetAdminPlatformRevenueOverviewUseCase(walletRepo);
            const result = await useCase.execute({
                rangePreset,
                startDate,
                endDate,
                fundingType,
            });
            sendSuccess(res, result, "Admin platform revenue overview fetched.");
        } catch (err) {
            next(err);
        }
    }

    async getIssues(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const page = Math.max(1, parseInt(String(req.query.page || "1"), 10) || 1);
            const pageSize = Math.min(
                50,
                Math.max(1, parseInt(String(req.query.pageSize || req.query.limit || "10"), 10) || 10)
            );
            const useCase = new GetAdminRevenueIssuesUseCase();
            const result = await useCase.execute(page, pageSize, {
                search: typeof req.query.search === "string" ? req.query.search : undefined,
                rangePreset:
                    typeof req.query.rangePreset === "string" ? req.query.rangePreset : undefined,
                startDate:
                    typeof req.query.startDate === "string" ? req.query.startDate : undefined,
                endDate: typeof req.query.endDate === "string" ? req.query.endDate : undefined,
                fundingType:
                    typeof req.query.fundingType === "string" ? req.query.fundingType : undefined,
                issueStatus:
                    typeof req.query.issueStatus === "string" ? req.query.issueStatus : undefined,
                recognitionStatus:
                    typeof req.query.recognitionStatus === "string"
                        ? req.query.recognitionStatus
                        : undefined,
                reversalStatus:
                    typeof req.query.reversalStatus === "string"
                        ? req.query.reversalStatus
                        : undefined,
            });

            sendPaginated(
                res,
                result.items,
                result.pagination,
                "issues",
                HttpStatusCode.OK,
                "Admin issue-wise platform revenue fetched."
            );
        } catch (err) {
            next(err);
        }
    }

    async getIssueDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const issueId = req.params.issueId as string;
            const useCase = new GetAdminRevenueIssueDetailUseCase();
            const result = await useCase.execute(issueId);
            sendSuccess(res, result, "Admin issue revenue detail fetched.");
        } catch (err) {
            next(err);
        }
    }

    async getProviders(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const page = Math.max(1, parseInt(String(req.query.page || "1"), 10) || 1);
            const pageSize = Math.min(
                50,
                Math.max(1, parseInt(String(req.query.pageSize || req.query.limit || "10"), 10) || 10)
            );
            const search = typeof req.query.search === "string" ? req.query.search : undefined;

            const useCase = new GetAdminProviderFinanceOverviewUseCase();
            const result = await useCase.execute(page, pageSize, { search });

            sendPaginated(
                res,
                result.items,
                result.pagination,
                "providers",
                HttpStatusCode.OK,
                "Admin provider financial overview fetched."
            );
        } catch (err) {
            next(err);
        }
    }

    async getProviderDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const providerUserId = req.params.providerUserId as string;
            const useCase = new GetAdminProviderFinanceDetailUseCase(walletRepo);
            const result = await useCase.execute(providerUserId);
            sendSuccess(res, result, "Admin provider financial detail fetched.");
        } catch (err) {
            next(err);
        }
    }
}
