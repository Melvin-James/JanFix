import type { PublicIssueStatsDTO } from "../../../../application/dto/issue/PublicIssueStatsDTO.ts";

export interface IGetPublicStatsUseCase {
    execute(): Promise<PublicIssueStatsDTO>;
}
