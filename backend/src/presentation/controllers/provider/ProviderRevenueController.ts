import type { Request, Response, NextFunction } from "express";
import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import { sendSuccess, sendError } from "../../../shared/utils/ApiResponse.ts";
import { sendPaginated } from "../../../shared/response/index.ts";
import { ProviderWalletRepository } from "../../../infrastructure/repositories/ProviderWalletRepository.ts";
import { GetProviderRevenueOverviewUseCase } from "../../../application/use-cases/provider/GetProviderRevenueOverviewUseCase.ts";
import { GetProviderProjectFinancialsUseCase } from "../../../application/use-cases/provider/GetProviderProjectFinancialsUseCase.ts";
import { GetProviderProjectFinancialDetailUseCase } from "../../../application/use-cases/provider/GetProviderProjectFinancialDetailUseCase.ts";

const walletRepo = new ProviderWalletRepository();

export class ProviderRevenueController {
    async getOverview(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const providerUserId = req.user?.userId;
            if (!providerUserId) {
                sendError(res, "Unauthorized", HttpStatusCode.UNAUTHORIZED);
                return;
            }
            const useCase = new GetProviderRevenueOverviewUseCase(walletRepo);
            const result = await useCase.execute(providerUserId);
            sendSuccess(res, result, "Provider revenue and wallet overview fetched.");
        } catch (err) {
            next(err);
        }
    }

    async getProjects(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const providerUserId = req.user?.userId;
            if (!providerUserId) {
                sendError(res, "Unauthorized", HttpStatusCode.UNAUTHORIZED);
                return;
            }
            const page = Math.max(1, parseInt(String(req.query.page || "1"), 10) || 1);
            const pageSize = Math.min(
                50,
                Math.max(1, parseInt(String(req.query.pageSize || req.query.limit || "10"), 10) || 10)
            );
            const search = typeof req.query.search === "string" ? req.query.search : undefined;
            const status = typeof req.query.status === "string" ? req.query.status : undefined;
            const fundingType =
                typeof req.query.fundingType === "string" ? req.query.fundingType : undefined;

            const useCase = new GetProviderProjectFinancialsUseCase();
            const result = await useCase.execute(providerUserId, page, pageSize, {
                search,
                status,
                fundingType,
            });

            sendPaginated(
                res,
                result.items,
                result.pagination,
                "projects",
                HttpStatusCode.OK,
                "Provider project financials fetched."
            );
        } catch (err) {
            next(err);
        }
    }

    async getProjectDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const providerUserId = req.user?.userId;
            if (!providerUserId) {
                sendError(res, "Unauthorized", HttpStatusCode.UNAUTHORIZED);
                return;
            }
            const issueId = req.params.issueId as string;
            const useCase = new GetProviderProjectFinancialDetailUseCase();
            const result = await useCase.execute(issueId, providerUserId);
            sendSuccess(res, result, "Project financial details fetched.");
        } catch (err) {
            next(err);
        }
    }
}
