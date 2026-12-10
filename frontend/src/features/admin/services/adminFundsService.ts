import axiosInstance from "../../../api/axios";

export interface JanFixFundsSummary {
  totalContributionCreditsPaise: number;
  totalReversalsPaise: number;
  totalSuccessfulContributions: number;
  totalAmountContributedPaise: number;
  fundedIssueCount: number;
  platformFeeCollectedPaise: number;
  potentialPlatformFeePaise: number;
  fundedProviderBudgetPaise: number;
  operationalSupportCreditedPaise: number;
  completionReleaseCreditedPaise: number;
  currency: string;
}

export interface JanFixFundsIssueGroup {
  id: string;
  title: string;
  categoryName?: string;
  imageUrl?: string;
  location?: string;
  status: string;
  fundingType?: string;
  providerBudgetPaise: number;
  platformFeePaise: number;
  amountRaisedPaise: number;
  fundingTargetPaise: number;
  successfulContributions: number;
}

export interface IssueContributionTransaction {
  id: string;
  donorName: string;
  isAnonymous: boolean;
  amountPaise: number;
  currency: string;
  status: string;
  referenceId?: string;
  paidAt: string;
}

export const adminFundsService = {
  async getSummary(signal?: AbortSignal): Promise<JanFixFundsSummary> {
    const res = await axiosInstance.get("/admin/funds/summary", { signal });
    return res.data.data as JanFixFundsSummary;
  },

  async getIssueGroups(
    params: { page: number; pageSize: number; search?: string },
    signal?: AbortSignal
  ) {
    const res = await axiosInstance.get("/admin/funds/issues", {
      params,
      signal,
    });
    return res.data.data as {
      items: JanFixFundsIssueGroup[];
      totalItems: number;
      page: number;
      pageSize: number;
      totalPages: number;
    };
  },

  async getIssueTransactions(
    issueId: string,
    params: { page: number; pageSize: number },
    signal?: AbortSignal
  ) {
    const res = await axiosInstance.get(
      `/admin/funds/issues/${issueId}/transactions`,
      { params, signal }
    );
    return res.data.data as {
      transactions: IssueContributionTransaction[];
      totalItems: number;
      page: number;
      pageSize: number;
      totalPages: number;
    };
  },
};
