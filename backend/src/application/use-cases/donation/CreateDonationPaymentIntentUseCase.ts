import { HttpStatusCode } from "../../../shared/enums/HttpStatusCode.ts";
import ApiError from "../../../shared/utils/apiError.ts";
import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { IUserRepository } from "../../../domain/interface/IUserRepository.ts";
import type { IDonationRepository } from "../../../domain/interface/IDonationRepository.ts";
import type { StripeService } from "../../../infrastructure/services/StripeService.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { ProposalFundingType } from "../../../domain/enums/ProposalFundingType.ts";
import { DonationStatus } from "../../../domain/enums/DonationStatus.ts";
import { PaymentProvider } from "../../../domain/enums/PaymentProvider.ts";
import { Role } from "../../../domain/enums/Role.ts";
import { AppMessages } from "../../../shared/constants/messages.ts";
import type { PrivateIssueAccessPolicy } from "../../services/PrivateIssueAccessPolicy.ts";
import type {
  CreateDonationIntentInput,
  CreateDonationIntentResult,
} from "../../dto/donation/CreateDonationIntentDTO.ts";

export class CreateDonationPaymentIntentUseCase {
  constructor(
    private _issueRepository: IIssueRepository,
    private _userRepository: IUserRepository,
    private _donationRepository: IDonationRepository,
    private _stripeService: StripeService,
    private _privateAccessPolicy?: PrivateIssueAccessPolicy
  ) {}

  async execute(
    userId: string,
    input: CreateDonationIntentInput
  ): Promise<CreateDonationIntentResult> {
    const { issueId, amountPaise, isAnonymous = false } = input;

    if (!Number.isInteger(amountPaise) || amountPaise < 100) {
      throw new ApiError(
        HttpStatusCode.BAD_REQUEST,
        "Minimum donation amount is ₹1.00 (100 paise)."
      );
    }

    const issue = await this._issueRepository.findById(issueId);
    if (!issue || !issue.id) {
      throw new ApiError(HttpStatusCode.NOT_FOUND, "Issue not found.");
    }

    if (this._privateAccessPolicy) {
      await this._privateAccessPolicy.assertCanDonateToIssue(issue, userId);
    }

    if (issue.status !== IssueStatus.FUNDRAISING) {
      throw new ApiError(
        HttpStatusCode.BAD_REQUEST,
        `Issue is currently in ${issue.status} status and is not accepting donations.`
      );
    }

    if (
      !issue.fundingSnapshot ||
      issue.fundingSnapshot.fundingType !== ProposalFundingType.COMMUNITY_FUNDING
    ) {
      throw new ApiError(
        HttpStatusCode.BAD_REQUEST,
        "This project is not configured for community fundraising."
      );
    }

    const amountRaised = issue.fundingSnapshot.amountRaisedPaise || 0;
    const reservedAmount = issue.fundingSnapshot.reservedAmountPaise || 0;
    const targetAmount = issue.fundingSnapshot.fundingTargetPaise || 0;

    if (targetAmount <= 0) {
      throw new ApiError(
        HttpStatusCode.BAD_REQUEST,
        "This project does not have a valid fundraising target."
      );
    }

    if (amountRaised >= targetAmount) {
      throw new ApiError(
        HttpStatusCode.BAD_REQUEST,
        "The funding target for this issue has already been achieved."
      );
    }

    const user = await this._userRepository.findById(userId);
    if (!user || !user.id) {
      throw new ApiError(HttpStatusCode.NOT_FOUND, "User profile not found.");
    }

    if (user.roles?.includes(Role.ADMIN)) {
      throw new ApiError(HttpStatusCode.FORBIDDEN, AppMessages.ERROR.FORBIDDEN);
    }

    const authoritativeDonorName = user.fullName?.trim() || "Community Contributor";
    const donorEmail = user.email;

    // Check for an existing active PENDING or PROCESSING donation for this user & issue
    const existingPending =
      await this._donationRepository.findActivePendingByIssueAndUser(
        issue.id,
        user.id
      );

    if (existingPending) {
      if (existingPending.status === DonationStatus.PROCESSING) {
        throw new ApiError(
          HttpStatusCode.CONFLICT,
          "Your previous payment is currently processing. Please wait for confirmation."
        );
      }

      // Case A: Same amount & existing PaymentIntent -> try to reuse
      if (
        existingPending.amountPaise === amountPaise &&
        existingPending.stripePaymentIntentId
      ) {
        const pi = await this._stripeService.retrievePaymentIntent(
          existingPending.stripePaymentIntentId
        );

        if (pi.status === "processing") {
          await this._donationRepository.updatePendingDonation(
            existingPending.id,
            { status: DonationStatus.PROCESSING }
          );
          throw new ApiError(
            HttpStatusCode.CONFLICT,
            "Your previous payment is currently processing. Please wait for confirmation."
          );
        }

        if (pi.status === "succeeded") {
          throw new ApiError(
            HttpStatusCode.CONFLICT,
            "Your previous payment has already succeeded. Please refresh the page."
          );
        }

        if (
          (pi.status === "requires_payment_method" ||
            pi.status === "requires_action" ||
            pi.status === "requires_confirmation") &&
          pi.amount === amountPaise &&
          pi.client_secret
        ) {
          if (existingPending.isAnonymous !== isAnonymous) {
            await this._donationRepository.updatePendingDonation(
              existingPending.id,
              { isAnonymous }
            );
          }

          return {
            donationId: existingPending.id,
            paymentIntentId: pi.id,
            clientSecret: pi.client_secret,
            amountPaise,
            currency: existingPending.currency,
          };
        }
      }

      // Case B: Different amount or unusable PaymentIntent -> safely replace PI
      if (existingPending.stripePaymentIntentId) {
        try {
          const oldPi = await this._stripeService.retrievePaymentIntent(
            existingPending.stripePaymentIntentId
          );

          if (oldPi.status === "processing") {
            await this._donationRepository.updatePendingDonation(
              existingPending.id,
              { status: DonationStatus.PROCESSING }
            );
            throw new ApiError(
              HttpStatusCode.CONFLICT,
              "Your previous payment is currently processing. Please wait for confirmation."
            );
          }

          if (oldPi.status === "succeeded") {
            throw new ApiError(
              HttpStatusCode.CONFLICT,
              "Your previous payment has already succeeded. Please refresh the page."
            );
          }

          if (
            oldPi.status === "requires_payment_method" ||
            oldPi.status === "requires_action" ||
            oldPi.status === "requires_confirmation"
          ) {
            await this._stripeService.cancelPaymentIntent(oldPi.id);
          }
        } catch (err) {
          if (err instanceof ApiError) throw err;
          // If Stripe says already canceled, proceed safely
        }
      }

      const deltaPaise = amountPaise - existingPending.amountPaise;
      if (deltaPaise !== 0) {
        const reserved = await this._issueRepository.reserveFunding(
          issue.id,
          deltaPaise
        );
        if (!reserved) {
          const latestIssue = await this._issueRepository.findById(issue.id);
          const latestRaised = latestIssue?.fundingSnapshot?.amountRaisedPaise || 0;
          const latestReserved = latestIssue?.fundingSnapshot?.reservedAmountPaise || 0;
          const availablePaise = Math.max(
            0,
            targetAmount - latestRaised - (latestReserved - existingPending.amountPaise)
          );
          const availableRupees = Math.floor(availablePaise / 100);
          throw new ApiError(
            HttpStatusCode.BAD_REQUEST,
            availableRupees > 0
              ? `Oops! We only need ₹${availableRupees.toLocaleString("en-IN")} more to reach our fundraising target. Please enter an amount within the remaining target.`
              : "The funding target for this issue has already been achieved."
          );
        }
      }

      const idempotencyKey = `don_rep_${existingPending.id}_${amountPaise}_${Date.now()}`;
      const newPi = await this._stripeService.createPaymentIntent({
        amountPaise,
        currency: "inr",
        metadata: {
          donationId: existingPending.id,
          issueId: issue.id,
          userId: user.id,
          isAnonymous: String(isAnonymous),
        },
        idempotencyKey,
      });

      if (!newPi.client_secret) {
        throw new ApiError(
          HttpStatusCode.INTERNAL_SERVER_ERROR,
          "Failed to initialize Stripe payment session."
        );
      }

      await this._donationRepository.updatePendingDonation(existingPending.id, {
        amountPaise,
        isAnonymous,
        stripePaymentIntentId: newPi.id,
        status: DonationStatus.PENDING,
      });

      return {
        donationId: existingPending.id,
        paymentIntentId: newPi.id,
        clientSecret: newPi.client_secret,
        amountPaise,
        currency: "inr",
      };
    }

    // No existing active pending donation: atomically reserve funding first
    const availableBefore = Math.max(0, targetAmount - amountRaised - reservedAmount);
    if (amountPaise > availableBefore) {
      const availableRupees = Math.floor(availableBefore / 100);
      throw new ApiError(
        HttpStatusCode.BAD_REQUEST,
        availableRupees > 0
          ? `Oops! We only need ₹${availableRupees.toLocaleString("en-IN")} more to reach our fundraising target. Please enter an amount within the remaining target.`
          : "The funding target for this issue has already been achieved."
      );
    }

    const reserved = await this._issueRepository.reserveFunding(
      issue.id,
      amountPaise
    );
    if (!reserved) {
      const latestIssue = await this._issueRepository.findById(issue.id);
      const latestRaised = latestIssue?.fundingSnapshot?.amountRaisedPaise || 0;
      const latestReserved = latestIssue?.fundingSnapshot?.reservedAmountPaise || 0;
      const latestAvailablePaise = Math.max(
        0,
        targetAmount - latestRaised - latestReserved
      );
      const latestAvailableRupees = Math.floor(latestAvailablePaise / 100);
      throw new ApiError(
        HttpStatusCode.BAD_REQUEST,
        latestAvailableRupees > 0
          ? `Oops! We only need ₹${latestAvailableRupees.toLocaleString("en-IN")} more to reach our fundraising target. Please enter an amount within the remaining target.`
          : "The funding target for this issue has already been achieved."
      );
    }

    // Create a pending donation in the database
    let pendingDonation;
    try {
      pendingDonation = await this._donationRepository.create({
        issueId: issue.id,
        userId: user.id,
        donorName: authoritativeDonorName,
        donorEmail,
        amountPaise,
        currency: "inr",
        status: DonationStatus.PENDING,
        paymentProvider: PaymentProvider.STRIPE,
        isAnonymous,
      });
    } catch (err: unknown) {
      // Release reservation if creation failed (e.g. concurrent duplicate E11000)
      await this._issueRepository.releaseReservedFunding(issue.id, amountPaise);
      const mongoErr = err as { code?: number };
      if (mongoErr?.code === 11000) {
        throw new ApiError(
          HttpStatusCode.CONFLICT,
          "A pending contribution is already in progress. Please retry."
        );
      }
      throw err;
    }

    // Create Stripe PaymentIntent with metadata linking to donation & issue
    const idempotencyKey = `don_${pendingDonation.id}_${Date.now()}`;

    const paymentIntent = await this._stripeService.createPaymentIntent({
      amountPaise,
      currency: "inr",
      metadata: {
        donationId: pendingDonation.id,
        issueId: issue.id,
        userId: user.id,
        isAnonymous: String(isAnonymous),
      },
      idempotencyKey,
    });

    if (!paymentIntent.client_secret) {
      throw new ApiError(
        HttpStatusCode.INTERNAL_SERVER_ERROR,
        "Failed to initialize Stripe payment session."
      );
    }

    // Update donation with Stripe references
    await this._donationRepository.updateStatus(
      pendingDonation.id,
      DonationStatus.PENDING,
      {
        stripePaymentIntentId: paymentIntent.id,
      }
    );

    return {
      donationId: pendingDonation.id,
      paymentIntentId: paymentIntent.id,
      clientSecret: paymentIntent.client_secret,
      amountPaise,
      currency: "inr",
    };
  }
}
