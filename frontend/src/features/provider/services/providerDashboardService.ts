import axiosInstance from "../../../api/axios";
import { ApiEndpoints } from "../../../shared/constants/apiEndpoints";
import type { ProviderDashboardData } from "../types/providerDashboardTypes";

export async function getProviderDashboard(
  signal?: AbortSignal
): Promise<ProviderDashboardData> {
  const response = await axiosInstance.get(ApiEndpoints.PROVIDER.DASHBOARD, {
    signal,
  });
  const payload =
    response.data?.dashboard ?? response.data?.data ?? response.data;
  return payload as ProviderDashboardData;
}
