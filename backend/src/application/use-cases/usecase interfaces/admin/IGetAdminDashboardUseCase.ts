import type { AdminDashboardDTO } from "../../../dto/admin/AdminDashboardDTO.ts";

export interface IGetAdminDashboardUseCase {
    execute(serverNow?: Date): Promise<AdminDashboardDTO>;
}
