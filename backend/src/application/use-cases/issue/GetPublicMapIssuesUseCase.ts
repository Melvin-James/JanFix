import type {
    IPublicIssueRepository,
    PublicMapQueryFilters,
} from "../../../domain/interface/IPublicIssueRepository.ts";
import type {
    PublicMapIssueDTO,
    PublicMapIssuesResponseDTO,
} from "../../dto/issue/PublicMapIssueDTO.ts";
import { PublicMapIssueMapper } from "../../mappers/PublicMapIssueMapper.ts";
import type { IGetPublicMapIssuesUseCase } from "../usecase interfaces/issue/IGetPublicMapIssuesUseCase.ts";

export class GetPublicMapIssuesUseCase implements IGetPublicMapIssuesUseCase {
    constructor(private readonly _publicIssueRepository: IPublicIssueRepository) {}

    async execute(filters?: PublicMapQueryFilters): Promise<PublicMapIssuesResponseDTO> {
        const result = await this._publicIssueRepository.findPublicMapIssues(filters);

        const issues: PublicMapIssueDTO[] = [];
        for (const record of result.records) {
            const mapped = PublicMapIssueMapper.toDTO(record);
            if (mapped) {
                issues.push(mapped);
            }
        }

        return {
            issues,
            summary: result.summary,
            totalMatching: result.totalMatching,
        };
    }
}
