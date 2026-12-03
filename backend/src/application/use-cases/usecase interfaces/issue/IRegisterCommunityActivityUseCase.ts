import type {
    RegisterCommunityActivityRequestDTO,
    RegisterCommunityActivityResponseDTO,
} from "../../../dto/issue/CommunityActivityRegistrationDTO.ts";

export interface IRegisterCommunityActivityUseCase {
    execute(
        dto: RegisterCommunityActivityRequestDTO
    ): Promise<RegisterCommunityActivityResponseDTO>;
}
