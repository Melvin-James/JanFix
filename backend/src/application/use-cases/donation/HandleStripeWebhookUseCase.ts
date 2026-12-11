import mongoose from "mongoose";
import type Stripe from "stripe";
import type { IDonationRepository } from "../../../domain/interface/IDonationRepository.ts";
import type { IIssueRepository } from "../../../domain/interface/IIssueRepository.ts";
import type { IProposalRepository } from "../../../domain/interface/IProposalRepository.ts";
import type { INotificationRepository } from "../../../domain/interface/INotificationRepository.ts";
import type { StripeService } from "../../../infrastructure/services/StripeService.ts";
import { DonationStatus } from "../../../domain/enums/DonationStatus.ts";
import { IssueStatus } from "../../../domain/enums/IssueStatus.ts";
import { NotificationType } from "../../../domain/enums/NotificationType.ts";
import { IssueModel, type IssueDocument } from "../../../infrastructure/models/IssueModel.ts";
import { JanFixFundsRepository } from "../../../infrastructure/repositories/JanFixFundsRepository.ts";
import { ProposalRepository } from "../../../infrastructure/repositories/ProposalRepository.ts";
import { NotificationRepository } from "../../../infrastructure/repositories/NotificationRepository.ts";
import { NotificationOutboxService } from "../../services/NotificationOutboxService.ts";
import type { Donation } from "../../../domain/entities/Donation.ts";
import logger from "../../../shared/utils/logger.ts";

export class HandleStripeWebhookUseCase {
  private readonly _outboxService: NotificationOutboxService;

  constructor(
    private _donationRepository: IDonationRepository,
    private _issueRepository: IIssueRepository,
    private _stripeService: StripeService,
    private _janFixFundsRepository: JanFixFundsRepository = new JanFixFundsRepository(),
    private _proposalRepository: IProposalRepository = new ProposalRepository(),
    private _notificationRepository: INotificationRepository = new NotificationRepository(),
    outboxService?: NotificationOutboxService
  ) {
    this._outboxService =
      outboxService ?? new NotificationOutboxService(this._notificationRepository);
  }

  async execute(
    rawBody: Buffer | string,
    signature: string | undefined
  ): Promise<{ received: boolean }> {
    if (!signature) {
      throw new Error("Missing stripe-signature header");
    }

    const event = this._stripeService.constructWebhookEvent(rawBody, signature);

    logger.info(`Received Stripe webhook event: ${event.type} [${event.id}]`);

    switch (event.type) {
      case "payment_intent.succeeded": {
        const paymentIntent = event.data.object as Stripe.PaymentIntent;
        await this._handlePaymentIntentSucceeded(paymentIntent);
        break;
      }

      case "payment_intent.payment_failed": {
        const paymentIntent = event.data.object as Stripe.PaymentIntent;
        await this._handlePaymentIntentFailed(paymentIntent);
        break;
      }

      case "payment_intent.canceled": {
        const paymentIntent = event.data.object as Stripe.PaymentIntent;
        await this._handlePaymentIntentCanceled(paymentIntent);
        break;
      }

      default:
        logger.info(`Unhandled Stripe webhook event type: ${event.type}`);
        break;
    }

    return { received: true };
  }

  /**
   * Correlates and strictly validates the incoming Stripe PaymentIntent against the internal Donation entity.
   * Defends against:
   * 1. Amount or currency tampering/mismatch.
   * 2. Issue or Donation ID metadata mismatch.
   * 3. Stale events from an old canceled PaymentIntent after a replacement PaymentIntent was issued.
   * 4. Creation race conditions where the initial PaymentIntentId wasn't yet persisted.
   */
  private async _findAndValidateDonation(
    paymentIntent: Stripe.PaymentIntent
  ): Promise<Donation | null> {
    let donation = await this._donationRepository.findByPaymentIntentId(paymentIntent.id);

    // Handle creation race condition: initial intent ID may not be persisted yet
    if (!donation) {
      const donationIdFromMeta = paymentIntent.metadata?.donationId;
      if (!donationIdFromMeta) {
        logger.warn(
          `No donation found for Stripe PaymentIntent ${paymentIntent.id} and no metadata donationId provided.`
        );
        return null;
      }

      const candidate = await this._donationRepository.findById(donationIdFromMeta);
      if (!candidate) {
        logger.warn(
          `Donation ID ${donationIdFromMeta} from PaymentIntent ${paymentIntent.id} metadata does not exist.`
        );
        return null;
      }

      // If candidate already has a DIFFERENT PaymentIntent ID, this incoming event is stale/replaced
      if (
        candidate.stripePaymentIntentId &&
        candidate.stripePaymentIntentId !== paymentIntent.id
      ) {
        logger.warn(
          `Ignoring stale PaymentIntent ${paymentIntent.id}: donation ${candidate.id} is currently associated with ${candidate.stripePaymentIntentId}`
        );
        return null;
      }

      // Associate incoming PaymentIntent ID only if candidate currently has no associated ID
      if (!candidate.stripePaymentIntentId) {
        const associated = await this._donationRepository.updatePaymentIntentId(
          candidate.id,
          null,
          paymentIntent.id
        );
        if (!associated) {
          logger.warn(
            `Could not associate PaymentIntent ${paymentIntent.id} with donation ${candidate.id} due to concurrent update.`
          );
          return null;
        }
        candidate.stripePaymentIntentId = paymentIntent.id;
      }

      donation = candidate;
    }

    // Strict validation of PaymentIntent properties against Donation
    if (donation.stripePaymentIntentId !== paymentIntent.id) {
      logger.warn(
        `PaymentIntent ID mismatch for donation ${donation.id}: expected ${donation.stripePaymentIntentId}, received ${paymentIntent.id}`
      );
      return null;
    }

    if (paymentIntent.amount !== donation.amountPaise) {
      logger.warn(
        `PaymentIntent amount mismatch for donation ${donation.id}: expected ${donation.amountPaise} paise, received ${paymentIntent.amount} paise`
      );
      return null;
    }

    if (paymentIntent.currency.toLowerCase() !== donation.currency.toLowerCase()) {
      logger.warn(
        `PaymentIntent currency mismatch for donation ${donation.id}: expected ${donation.currency}, received ${paymentIntent.currency}`
      );
      return null;
    }

    if (
      paymentIntent.metadata?.donationId &&
      paymentIntent.metadata.donationId !== donation.id
    ) {
      logger.warn(
        `PaymentIntent metadata donationId mismatch: expected ${donation.id}, received ${paymentIntent.metadata.donationId}`
      );
      return null;
    }

    if (
      paymentIntent.metadata?.issueId &&
      paymentIntent.metadata.issueId !== donation.issueId
    ) {
      logger.warn(
        `PaymentIntent metadata issueId mismatch: expected ${donation.issueId}, received ${paymentIntent.metadata.issueId}`
      );
      return null;
    }

    return donation;
  }

  private async _handlePaymentIntentSucceeded(
    paymentIntent: Stripe.PaymentIntent
  ): Promise<void> {
    const donation = await this._findAndValidateDonation(paymentIntent);
    if (!donation) {
      return;
    }

    // Idempotency: If already SUCCEEDED, do nothing
    if (donation.status === DonationStatus.SUCCEEDED) {
      logger.info(
        `Donation ${donation.id} is already marked SUCCEEDED. Idempotently ignoring webhook.`
      );
      return;
    }

    const paidAt = new Date(
      (paymentIntent.created || Math.floor(Date.now() / 1000)) * 1000
    );

    // Atomically transition donation and increment issue funding inside a single MongoDB session
    const session = await mongoose.startSession();
    let transitionedToGoalReachedIssue: IssueDocument | null = null;
    try {
      session.startTransaction();

      // Conditional atomic update: only succeeds if status != SUCCEEDED
      const updated = await this._donationRepository.markSucceededIfNotSucceeded(
        donation.id,
        paymentIntent.id,
        paidAt,
        session
      );

      if (updated) {
        const shouldReleaseReservation =
          donation.status === DonationStatus.PENDING ||
          donation.status === DonationStatus.PROCESSING;

        // Only increment funding if this execution actually transitioned the record
        const updatedIssue = await this._issueRepository.incrementRaisedAmount(
          donation.issueId,
          donation.amountPaise,
          session,
          shouldReleaseReservation ? donation.amountPaise : 0
        );

        // Record incoming contribution in JanFix Funds Ledger within the same transaction
        await this._janFixFundsRepository.creditContributionAtomic(
          {
            issueId: donation.issueId,
            donationId: donation.id,
            amountPaise: donation.amountPaise,
            currency: donation.currency,
            referenceId: paymentIntent.id,
            description: `Contribution received via Stripe (${paymentIntent.id})`,
          },
          session
        );

        // If goal reached, transition FUNDRAISING -> GOAL_REACHED atomically in the same transaction
        if (
          updatedIssue &&
          updatedIssue.status === IssueStatus.FUNDRAISING &&
          updatedIssue.fundingSnapshot &&
          updatedIssue.fundingSnapshot.fundingTargetPaise > 0 &&
          updatedIssue.fundingSnapshot.amountRaisedPaise >=
            updatedIssue.fundingSnapshot.fundingTargetPaise
        ) {
          transitionedToGoalReachedIssue = await IssueModel.findOneAndUpdate(
            { _id: donation.issueId, status: IssueStatus.FUNDRAISING },
            {
              $set: {
                status: IssueStatus.GOAL_REACHED,
                goalReachedAt: new Date(),
              },
            },
            { session, returnDocument: "after" }
          );
          if (transitionedToGoalReachedIssue) {
            logger.info(
              `Issue ${donation.issueId} reached its funding target and transitioned to GOAL_REACHED.`
            );
          }
        }

        logger.info(
          `Successfully processed donation ${donation.id} for issue ${donation.issueId} (+${donation.amountPaise} paise) via atomic transaction.`
        );
      } else {
        logger.info(
          `Donation ${donation.id} was already transitioned concurrently. Skipping issue funding increment.`
        );
      }

      await session.commitTransaction();
    } catch (txError) {
      await session.abortTransaction();
      logger.error(
        `Transaction failed for donation ${donation.id}: ${(txError as Error)?.message}`
      );
      // Re-throw so Stripe receives a 4xx/5xx and retries webhook delivery
      throw txError;
    } finally {
      session.endSession();
    }

    // Post-commit fail-safe notification with retryable outbox fallback.
    // Never compromises or rolls back the committed payment transaction.
    if (transitionedToGoalReachedIssue?.selectedProposalId) {
      await this._notifySelectedProviderGoalReached(
        donation.issueId,
        transitionedToGoalReachedIssue.title,
        transitionedToGoalReachedIssue.selectedProposalId.toString()
      );
    }
  }

  private async _notifySelectedProviderGoalReached(
    issueId: string,
    issueTitle: string,
    selectedProposalId: string
  ): Promise<void> {
    try {
      const selectedProposal = await this._proposalRepository.findById(selectedProposalId);
      if (
        !selectedProposal ||
        selectedProposal.issueId !== issueId ||
        !selectedProposal.providerId
      ) {
        logger.warn(
          { issueId, selectedProposalId },
          "Skipping GOAL_REACHED notification: selected proposal not found or mismatched."
        );
        return;
      }

      await this._outboxService.dispatchWithOutboxFallback({
        dedupeKey: `${NotificationType.GOAL_REACHED}:${issueId}:${selectedProposal.providerId}`,
        recipientId: selectedProposal.providerId,
        type: NotificationType.GOAL_REACHED,
        title: "Funding Goal Reached!",
        message: `The funding goal for "${issueTitle}" has been reached. Your selected proposal has been approved for this project. Please submit your expected work-start date.`,
        issueId,
        proposalId: selectedProposal.id,
      });
    } catch (err) {
      logger.error(
        { issueId, selectedProposalId, err: (err as Error)?.message },
        "Post-commit GOAL_REACHED notification dispatch encountered an unexpected error."
      );
    }
  }

  private async _handlePaymentIntentFailed(
    paymentIntent: Stripe.PaymentIntent
  ): Promise<void> {
    const donation = await this._findAndValidateDonation(paymentIntent);
    if (!donation) return;

    if (donation.status === DonationStatus.SUCCEEDED) {
      logger.warn(
        `Ignoring payment_failed event for donation ${donation.id} because it has already SUCCEEDED.`
      );
      return;
    }

    const failureReason =
      paymentIntent.last_payment_error?.message || "Payment processing failed";

    const updated = await this._donationRepository.updateStatusIfNotSucceeded(
      donation.id,
      paymentIntent.id,
      DonationStatus.FAILED,
      { failureReason }
    );

    if (
      updated &&
      (donation.status === DonationStatus.PENDING ||
        donation.status === DonationStatus.PROCESSING)
    ) {
      await this._issueRepository.releaseReservedFunding(
        donation.issueId,
        donation.amountPaise
      );
    }

    logger.warn(`Donation ${donation.id} marked as FAILED: ${failureReason}`);
  }

  private async _handlePaymentIntentCanceled(
    paymentIntent: Stripe.PaymentIntent
  ): Promise<void> {
    const donation = await this._findAndValidateDonation(paymentIntent);
    if (!donation) return;

    if (donation.status === DonationStatus.SUCCEEDED) {
      logger.warn(
        `Ignoring canceled event for donation ${donation.id} because it has already SUCCEEDED.`
      );
      return;
    }

    const updated = await this._donationRepository.updateStatusIfNotSucceeded(
      donation.id,
      paymentIntent.id,
      DonationStatus.CANCELED,
      { failureReason: "Payment was canceled by user or expired." }
    );

    if (
      updated &&
      (donation.status === DonationStatus.PENDING ||
        donation.status === DonationStatus.PROCESSING)
    ) {
      await this._issueRepository.releaseReservedFunding(
        donation.issueId,
        donation.amountPaise
      );
    }

    logger.info(`Donation ${donation.id} marked as CANCELED`);
  }
}
