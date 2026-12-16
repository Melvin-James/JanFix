import type { IPublicIssueRepository } from "../../../domain/interface/IPublicIssueRepository.ts";
import type { PublicIssueStatsDTO } from "../../dto/issue/PublicIssueStatsDTO.ts";
import type { IGetPublicStatsUseCase } from "../usecase interfaces/issue/IGetPublicStatsUseCase.ts";

export class GetPublicStatsUseCase implements IGetPublicStatsUseCase {
    constructor(private readonly _publicIssueRepository: IPublicIssueRepository) {}

    async execute(): Promise<PublicIssueStatsDTO> {
        return this._publicIssueRepository.getPublicIssueStats();
    }
}
