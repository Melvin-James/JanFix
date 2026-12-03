import type {
    CommunityActivityStatusResponseDTO,
} from "../../../dto/issue/CommunityActivityRegistrationDTO.ts";

export interface IGetCommunityActivityStatusUseCase {
    execute(
        issueId: string,
        userId?: string
    ): Promise<CommunityActivityStatusResponseDTO>;
}
