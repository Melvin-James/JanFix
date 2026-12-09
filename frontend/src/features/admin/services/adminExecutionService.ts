import axiosInstance from "../../../api/axios";

export const adminExecutionService = {
  async reviewPermission(
    issueId: string,
    decision: "APPROVE" | "REJECT",
    rejectionReason?: string
  ) {
    const res = await axiosInstance.post(`/admin/issues/${issueId}/permission/review`, {
      decision,
      rejectionReason,
    });
    return res.data.data;
  },

  async releaseOperationalSupport(issueId: string) {
    const res = await axiosInstance.post(`/admin/issues/${issueId}/operational-support/release`);
    return res.data.data;
  },

  async reviewCompletion(
    issueId: string,
    decision: "APPROVE" | "REJECT",
    rejectionReason?: string
  ) {
    const res = await axiosInstance.post(`/admin/issues/${issueId}/completion/review`, {
      decision,
      rejectionReason,
    });
    return res.data.data;
  },

  async getReleaseSettings() {
    const res = await axiosInstance.get("/admin/settings/release-split");
    return res.data.data as {
      operationalSupportPercent: number;
      finalReleasePercent: number;
    };
  },

  async updateReleaseSettings(operationalSupportPercent: number, finalReleasePercent: number) {
    const res = await axiosInstance.patch("/admin/settings/release-split", {
      operationalSupportPercent,
      finalReleasePercent,
    });
    return res.data.data;
  },
};
