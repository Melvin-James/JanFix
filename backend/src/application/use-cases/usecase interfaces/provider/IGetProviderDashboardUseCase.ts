import type { ProviderDashboardDTO } from "../../../dto/provider/ProviderDashboardDTO.ts";

export interface IGetProviderDashboardUseCase {
    execute(providerUserId: string, serverNow?: Date): Promise<ProviderDashboardDTO>;
}
