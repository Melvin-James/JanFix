import type { PublicMapIssuesResponseDTO } from "../../../../application/dto/issue/PublicMapIssueDTO.ts";
import type { PublicMapQueryFilters } from "../../../../domain/interface/IPublicIssueRepository.ts";

export interface IGetPublicMapIssuesUseCase {
    execute(filters?: PublicMapQueryFilters): Promise<PublicMapIssuesResponseDTO>;
}
