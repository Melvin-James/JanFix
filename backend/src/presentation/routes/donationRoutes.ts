import { Router } from "express";
import { authenticate } from "../middlewares/authMiddleware.ts";
import { requireCitizenRole } from "../middlewares/roleMiddleware.ts";
import { requireActiveMode } from "../middlewares/activeModeMiddleware.ts";
import validate from "../middlewares/validate.ts";
import { createDonationIntentSchema } from "../../application/dto/donation/CreateDonationIntentDTO.ts";
import { DonationRepository } from "../../infrastructure/repositories/DonationRepository.ts";
import { IssueRepository } from "../../infrastructure/repositories/IssueRepository.ts";
import { UserRepository } from "../../infrastructure/repositories/UserRepository.ts";
import { StripeService } from "../../infrastructure/services/StripeService.ts";
import { CreateDonationPaymentIntentUseCase } from "../../application/use-cases/donation/CreateDonationPaymentIntentUseCase.ts";
import { HandleStripeWebhookUseCase } from "../../application/use-cases/donation/HandleStripeWebhookUseCase.ts";
import { GetIssueDonationsUseCase } from "../../application/use-cases/donation/GetIssueDonationsUseCase.ts";
import { GetDonationStatusUseCase } from "../../application/use-cases/donation/GetDonationStatusUseCase.ts";
import { RetryDonationPaymentUseCase } from "../../application/use-cases/donation/RetryDonationPaymentUseCase.ts";
import { DonationController } from "../controllers/donation/DonationController.ts";
import { ApiEndpoints } from "../../shared/constants/apiEndpoints.ts";
import { PrivateIssueMemberRepository } from "../../infrastructure/repositories/PrivateIssueMemberRepository.ts";
import { PrivateIssueAccessPolicy } from "../../application/services/PrivateIssueAccessPolicy.ts";
import { ProposalRepository } from "../../infrastructure/repositories/ProposalRepository.ts";
import { NotificationRepository } from "../../infrastructure/repositories/NotificationRepository.ts";
import { JanFixFundsRepository } from "../../infrastructure/repositories/JanFixFundsRepository.ts";

// Instantiations for DI
const donationRepository = new DonationRepository();
const issueRepository = new IssueRepository();
const userRepository = new UserRepository();
const stripeService = new StripeService();
const privateIssueMemberRepository = new PrivateIssueMemberRepository();
const privateIssueAccessPolicy = new PrivateIssueAccessPolicy(privateIssueMemberRepository);
const proposalRepository = new ProposalRepository();
const notificationRepository = new NotificationRepository();
const janFixFundsRepository = new JanFixFundsRepository();

const createPaymentIntentUseCase = new CreateDonationPaymentIntentUseCase(
  issueRepository,
  userRepository,
  donationRepository,
  stripeService,
  privateIssueAccessPolicy
);

const handleWebhookUseCase = new HandleStripeWebhookUseCase(
  donationRepository,
  issueRepository,
  stripeService,
  janFixFundsRepository,
  proposalRepository,
  notificationRepository
);

const getIssueDonationsUseCase = new GetIssueDonationsUseCase(donationRepository);

const getDonationStatusUseCase = new GetDonationStatusUseCase(donationRepository);

const retryDonationPaymentUseCase = new RetryDonationPaymentUseCase(
  donationRepository,
  issueRepository,
  stripeService
);

export const donationController = new DonationController(
  createPaymentIntentUseCase,
  handleWebhookUseCase,
  getIssueDonationsUseCase,
  getDonationStatusUseCase,
  retryDonationPaymentUseCase
);

const router = Router();

// Authenticated citizen route: Create Stripe PaymentIntent
router.post(
  ApiEndpoints.DONATIONS.CREATE_INTENT,
  authenticate,
  requireCitizenRole,
  requireActiveMode("USER"),
  validate(createDonationIntentSchema),
  donationController.createPaymentIntent
);

// Public route: Get donations for an issue
router.get(ApiEndpoints.DONATIONS.ISSUE_DONATIONS, donationController.getIssueDonations);

// Authenticated citizen route: Get single donation status
router.get(
  ApiEndpoints.DONATIONS.STATUS,
  authenticate,
  requireCitizenRole,
  requireActiveMode("USER"),
  donationController.getDonationStatus
);

// Authenticated citizen route: Retry donation payment
router.post(
  ApiEndpoints.DONATIONS.RETRY,
  authenticate,
  requireCitizenRole,
  requireActiveMode("USER"),
  donationController.retryPayment
);

export default router;
