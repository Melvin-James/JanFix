import axiosInstance from "../../../api/axios";
import { ApiEndpoints } from "../../../shared/constants/apiEndpoints";
import type { AdminDashboardData } from "../types/adminDashboardTypes";

export async function getAdminDashboard(
  signal?: AbortSignal
): Promise<AdminDashboardData> {
  const response = await axiosInstance.get(ApiEndpoints.ADMIN.DASHBOARD, {
    signal,
  });
  const payload =
    response.data?.dashboard ?? response.data?.data ?? response.data;
  return payload as AdminDashboardData;
}
