import { Router } from "express";
import { UserRepository } from "../../infrastructure/repositories/UserRepository.ts";
import { CategoryRepository } from "../../infrastructure/repositories/CategoryRepository.ts";
import { IssueRepository } from "../../infrastructure/repositories/IssueRepository.ts";
import { IssueInterestRepository } from "../../infrastructure/repositories/IssueInterestRepository.ts";
import { ProposalRepository } from "../../infrastructure/repositories/ProposalRepository.ts";
import { ProviderWalletRepository } from "../../infrastructure/repositories/ProviderWalletRepository.ts";
import { NotificationRepository } from "../../infrastructure/repositories/NotificationRepository.ts";
import { ProviderController } from "../controllers/provider/ProviderController.ts";
import { IssueExecutionController } from "../controllers/issue/IssueExecutionController.ts";
import { ProviderRevenueController } from "../controllers/provider/ProviderRevenueController.ts";

const executionController = new IssueExecutionController();
const revenueController = new ProviderRevenueController();
import { SubmitProviderApplicationUseCase } from "../../application/use-cases/provider/SubmitProviderApplicationUseCase.ts";
import { ResubmitProviderApplicationUseCase } from "../../application/use-cases/provider/ResubmitProviderApplicationUseCase.ts";
import { GetProviderProfileUseCase } from "../../application/use-cases/provider/GetProviderProfileUseCase.ts";
import { GetCategoriesUseCase } from "../../application/use-cases/category/GetCategoriesUseCase.ts";
import { ActivateProviderUseCase } from "../../application/use-cases/provider/ActivateProviderUseCase.ts";
import { GetProviderIssuesUseCase } from "../../application/use-cases/provider/GetProviderIssuesUseCase.ts";
import { ExpressIssueInterestUseCase } from "../../application/use-cases/provider/ExpressIssueInterestUseCase.ts";
import { GetProviderIssueDetailsUseCase } from "../../application/use-cases/provider/GetProviderIssueDetailsUseCase.ts";
import { SubmitProposalUseCase } from "../../application/use-cases/provider/SubmitProposalUseCase.ts";
import { GetProviderProposalUseCase } from "../../application/use-cases/provider/GetProviderProposalUseCase.ts";
import { UpdateProposalUseCase } from "../../application/use-cases/provider/UpdateProposalUseCase.ts";
import { WithdrawProposalUseCase } from "../../application/use-cases/provider/WithdrawProposalUseCase.ts";
import { GetProviderDashboardUseCase } from "../../application/use-cases/provider/GetProviderDashboardUseCase.ts";
import { authenticate, requireActiveProvider } from "../middlewares/authMiddleware.ts";
import { forbidRoles, requireCitizenRole } from "../middlewares/roleMiddleware.ts";
import { Role } from "../../domain/enums/Role.ts";
import validate from "../middlewares/validate.ts";
import { providerApplicationSchema } from "../validators/provider/providerApplicationSchema.ts";
import { activateProviderSchema } from "../validators/provider/activateProviderValidator.ts";
import { submitProposalSchema, updateProposalSchema } from "../validators/provider/proposalValidators.ts";
import { submitExpectedStartDateSchema } from "../validators/provider/expectedStartDateValidator.ts";
import {
  requestPostponementSchema,
  rescheduleWorkSchema,
  submitCompletionProofSchema,
} from "../validators/provider/workSchedulingValidator.ts";
import { ApiEndpoints } from "../../shared/constants/apiEndpoints.ts";
import { S3StorageService } from "../../infrastructure/storage/S3StorageService.ts";
import { requireActiveMode } from "../middlewares/activeModeMiddleware.ts";

const router = Router();

const userRepository = new UserRepository();
const categoryRepository = new CategoryRepository();
const issueRepository = new IssueRepository();
const issueInterestRepository = new IssueInterestRepository();
const proposalRepository = new ProposalRepository();
const providerWalletRepository = new ProviderWalletRepository();
const notificationRepository = new NotificationRepository();
const storageService = new S3StorageService();

const submitProviderApplicationUseCase = new SubmitProviderApplicationUseCase(
  userRepository,
  categoryRepository,
);
const resubmitProviderApplicationUseCase =
  new ResubmitProviderApplicationUseCase(userRepository, categoryRepository);
const getProviderProfileUseCase = new GetProviderProfileUseCase(userRepository, storageService);
const getCategoriesUseCase = new GetCategoriesUseCase(categoryRepository);
const activateProviderUseCase = new ActivateProviderUseCase(userRepository);

const getProviderIssuesUseCase = new GetProviderIssuesUseCase(issueRepository, proposalRepository, storageService,userRepository);
const expressIssueInterestUseCase = new ExpressIssueInterestUseCase(issueRepository, issueInterestRepository);
const getProviderIssueDetailsUseCase = new GetProviderIssueDetailsUseCase(issueRepository, proposalRepository, storageService);

const submitProposalUseCase = new SubmitProposalUseCase(issueRepository, proposalRepository, userRepository);
const getProviderProposalUseCase = new GetProviderProposalUseCase(proposalRepository);
const updateProposalUseCase = new UpdateProposalUseCase(issueRepository, proposalRepository);
const withdrawProposalUseCase = new WithdrawProposalUseCase(issueRepository, proposalRepository);
const getProviderDashboardUseCase = new GetProviderDashboardUseCase(
  issueRepository,
  proposalRepository,
  userRepository,
  providerWalletRepository,
  notificationRepository,
  storageService,
);

const providerController = new ProviderController(
  submitProviderApplicationUseCase,
  resubmitProviderApplicationUseCase,
  getProviderProfileUseCase,
  getCategoriesUseCase,
  activateProviderUseCase,
  getProviderIssuesUseCase,
  expressIssueInterestUseCase,
  getProviderIssueDetailsUseCase,
  submitProposalUseCase,
  getProviderProposalUseCase,
  updateProposalUseCase,
  withdrawProposalUseCase,
  getProviderDashboardUseCase,
);

// Get active categories for provider onboarding
router.get(
  ApiEndpoints.PROVIDER.CATEGORIES,
  authenticate,
  providerController.getCategories,
);

// Submit application after review page (User mode only)
router.post(
  ApiEndpoints.PROVIDER.ONBOARDING_SUBMIT,
  authenticate,
  requireCitizenRole,
  requireActiveMode("USER"),
  validate(providerApplicationSchema),
  providerController.submit,
);

// Resubmit application for rejected providers (User mode only)
router.post(
  ApiEndpoints.PROVIDER.ONBOARDING_RESUBMIT,
  authenticate,
  requireCitizenRole,
  requireActiveMode("USER"),
  validate(providerApplicationSchema),
  providerController.resubmit,
);

// Get provider profile (available in both USER mode for onboarding inspection and SERVICE_PROVIDER mode in workspace)
router.get(
  ApiEndpoints.PROVIDER.PROFILE,
  authenticate,
  forbidRoles(Role.ADMIN),
  providerController.getProfile,
);

// Activate provider account (Service Provider mode only, submits payout details)
router.post(
  ApiEndpoints.PROVIDER.ACTIVATE,
  authenticate,
  requireActiveMode("SERVICE_PROVIDER"),
  validate(activateProviderSchema),
  providerController.activate,
);

// Provider command centre dashboard summary (Service Provider mode, activated account only)
router.get(
  ApiEndpoints.PROVIDER.DASHBOARD,
  authenticate,
  requireActiveMode("SERVICE_PROVIDER"),
  requireActiveProvider,
  providerController.getDashboard,
);

// Provider workspace: Eligible civic issues listing (Service Provider mode, activated account only)
router.get(
  ApiEndpoints.PROVIDER.ISSUES,
  authenticate,
  requireActiveMode("SERVICE_PROVIDER"),
  requireActiveProvider,
  providerController.getIssues,
);

// Provider workspace: Issue details (Service Provider mode, activated account only)
router.get(
  ApiEndpoints.PROVIDER.ISSUE_DETAILS,
  authenticate,
  requireActiveMode("SERVICE_PROVIDER"),
  requireActiveProvider,
  providerController.getIssueDetails,
);

// Provider workspace: Submit structured proposal for an issue
router.post(
  ApiEndpoints.PROVIDER.PROPOSALS,
  authenticate,
  requireActiveMode("SERVICE_PROVIDER"),
  requireActiveProvider,
  validate(submitProposalSchema),
  providerController.submitProposal,
);

// Provider workspace: Retrieve own proposal for an issue
router.get(
  ApiEndpoints.PROVIDER.MY_PROPOSAL,
  authenticate,
  requireActiveMode("SERVICE_PROVIDER"),
  requireActiveProvider,
  providerController.getMyProposal,
);

// Provider workspace: Update own proposal for an issue
router.put(
  ApiEndpoints.PROVIDER.MY_PROPOSAL,
  authenticate,
  requireActiveMode("SERVICE_PROVIDER"),
  requireActiveProvider,
  validate(updateProposalSchema),
  providerController.updateProposal,
);

// Provider workspace: Withdraw own proposal for an issue
router.delete(
  ApiEndpoints.PROVIDER.MY_PROPOSAL,
  authenticate,
  requireActiveMode("SERVICE_PROVIDER"),
  requireActiveProvider,
  providerController.withdrawProposal,
);

// Deprecated Express Interest endpoint (preserved for backwards compatibility during migration)
router.post(
  ApiEndpoints.PROVIDER.EXPRESS_INTEREST,
  authenticate,
  requireActiveMode("SERVICE_PROVIDER"),
  requireActiveProvider,
  providerController.expressInterest,
);

// Provider execution & wallet lifecycle
router.get(
  ApiEndpoints.PROVIDER.GOAL_REACHED,
  authenticate,
  requireActiveMode("SERVICE_PROVIDER"),
  requireActiveProvider,
  executionController.getProviderGoalReached.bind(executionController),
);

router.get(
  "/noc-issues",
  authenticate,
  requireActiveMode("SERVICE_PROVIDER"),
  requireActiveProvider,
  executionController.getNocIssues.bind(executionController),
);

router.get(
  "/assigned-work",
  authenticate,
  requireActiveMode("SERVICE_PROVIDER"),
  requireActiveProvider,
  executionController.getAssignedWork.bind(executionController),
);

router.get(
  ApiEndpoints.PROVIDER.WALLET,
  authenticate,
  requireActiveMode("SERVICE_PROVIDER"),
  requireActiveProvider,
  executionController.getWallet.bind(executionController),
);

router.get(
  ApiEndpoints.PROVIDER.REVENUE_OVERVIEW,
  authenticate,
  requireActiveMode("SERVICE_PROVIDER"),
  requireActiveProvider,
  revenueController.getOverview.bind(revenueController),
);

router.get(
  ApiEndpoints.PROVIDER.REVENUE_PROJECTS,
  authenticate,
  requireActiveMode("SERVICE_PROVIDER"),
  requireActiveProvider,
  revenueController.getProjects.bind(revenueController),
);

router.get(
  ApiEndpoints.PROVIDER.REVENUE_PROJECT_DETAIL,
  authenticate,
  requireActiveMode("SERVICE_PROVIDER"),
  requireActiveProvider,
  revenueController.getProjectDetail.bind(revenueController),
);

router.post(
  "/issues/:issueId/permission",
  authenticate,
  requireActiveMode("SERVICE_PROVIDER"),
  requireActiveProvider,
  executionController.submitPermission.bind(executionController),
);

router.post(
  ApiEndpoints.PROVIDER.EXPECTED_START_DATE,
  authenticate,
  requireActiveMode("SERVICE_PROVIDER"),
  requireActiveProvider,
  validate(submitExpectedStartDateSchema),
  executionController.submitExpectedStartDate.bind(executionController),
);

router.post(
  ApiEndpoints.PROVIDER.REQUEST_POSTPONEMENT,
  authenticate,
  requireActiveMode("SERVICE_PROVIDER"),
  requireActiveProvider,
  validate(requestPostponementSchema),
  executionController.requestPostponement.bind(executionController),
);

router.post(
  ApiEndpoints.PROVIDER.RESCHEDULE_WORK,
  authenticate,
  requireActiveMode("SERVICE_PROVIDER"),
  requireActiveProvider,
  validate(rescheduleWorkSchema),
  executionController.rescheduleWork.bind(executionController),
);

router.post(
  ApiEndpoints.PROVIDER.START_WORK,
  authenticate,
  requireActiveMode("SERVICE_PROVIDER"),
  requireActiveProvider,
  executionController.startWork.bind(executionController),
);

router.post(
  "/issues/:issueId/completion-proof",
  authenticate,
  requireActiveMode("SERVICE_PROVIDER"),
  requireActiveProvider,
  validate(submitCompletionProofSchema),
  executionController.submitCompletionProof.bind(executionController),
);

export default router;
