import { Router } from "express";

import { IssueRepository } from "../../infrastructure/repositories/IssueRepository.ts";

import { CategoryRepository } from "../../infrastructure/repositories/CategoryRepository.ts";

import { UserRepository } from "../../infrastructure/repositories/UserRepository.ts";

import { ProposalRepository } from "../../infrastructure/repositories/ProposalRepository.ts";

import { CreateIssueUseCase } from "../../application/use-cases/issue/CreateIssueUseCase.ts";

import { GetIssueByIdUseCase } from "../../application/use-cases/issue/GetIssueByIdUseCase.ts";

import { GetUserIssuesUseCase } from "../../application/use-cases/issue/GetUserIssuesUseCase.ts";

import { GetCategoriesUseCase } from "../../application/use-cases/category/GetCategoriesUseCase.ts";

import { GetFeedIssuesUseCase } from "../../application/use-cases/issue/GetFeedIssuesUseCase.ts";
import { GetPublicMapIssuesUseCase } from "../../application/use-cases/issue/GetPublicMapIssuesUseCase.ts";
import { GetPublicStatsUseCase } from "../../application/use-cases/issue/GetPublicStatsUseCase.ts";
import { PublicIssueRepository } from "../../infrastructure/repositories/PublicIssueRepository.ts";
import { PublicIssueController } from "../controllers/issue/PublicIssueController.ts";

import { IssueController } from "../controllers/issue/IssueController.ts";
import { donationController } from "./donationRoutes.ts";

import { IssueVoteRepository } from "../../infrastructure/repositories/IssueVoteRepository.ts";

import { AddIssueUpvoteUseCase } from "../../application/use-cases/issue/AddIssueUpvoteUseCase.ts";

import { RemoveIssueUpvoteUseCase } from "../../application/use-cases/issue/RemoveIssueUpvoteUseCase.ts";

import { GetIssueUpvoteStatusUseCase } from "../../application/use-cases/issue/GetIssueUpvoteStatusUseCase.ts";

import { IssueCommentRepository } from "../../infrastructure/repositories/IssueCommentRepository.ts";

import { CreateIssueCommentUseCase } from "../../application/use-cases/issue/CreateIssueCommentUseCase.ts";

import { GetIssueCommentsUseCase } from "../../application/use-cases/issue/GetIssueCommentsUseCase.ts";

import { createCommentValidator } from "../validators/issue/createCommentValidator.ts";
import { registerCommunityActivityValidator } from "../validators/issue/registerCommunityActivityValidator.ts";
import { CommunityActivityRegistrationRepository } from "../../infrastructure/repositories/CommunityActivityRegistrationRepository.ts";
import { RegisterCommunityActivityUseCase } from "../../application/use-cases/issue/RegisterCommunityActivityUseCase.ts";
import { GetCommunityActivityStatusUseCase } from "../../application/use-cases/issue/GetCommunityActivityStatusUseCase.ts";
import { PrivateIssueMemberRepository } from "../../infrastructure/repositories/PrivateIssueMemberRepository.ts";
import { PrivateIssueAccessPolicy } from "../../application/services/PrivateIssueAccessPolicy.ts";

import { authenticate } from "../middlewares/authMiddleware.ts";
import { requireCitizenRole } from "../middlewares/roleMiddleware.ts";
import { requireActiveMode } from "../middlewares/activeModeMiddleware.ts";

import { searchRateLimit } from "../middlewares/searchRateLimit.ts";

import validate from "../middlewares/validate.ts";

import { createIssueValidator } from "../validators/issue/createIssueValidator.ts";

import { ApiEndpoints } from "../../shared/constants/apiEndpoints.ts";

import { S3StorageService } from "../../infrastructure/storage/S3StorageService.ts";

const router = Router();

const issueRepository = new IssueRepository();

const categoryRepository = new CategoryRepository();

const userRepository = new UserRepository();

const proposalRepository = new ProposalRepository();

const storageService = new S3StorageService();

const createIssueUseCase = new CreateIssueUseCase(
    issueRepository,
    categoryRepository,
    userRepository,
    storageService
);

const privateIssueMemberRepository = new PrivateIssueMemberRepository();

const privateIssueAccessPolicy = new PrivateIssueAccessPolicy(privateIssueMemberRepository);

const getIssueByIdUseCase = new GetIssueByIdUseCase(
    issueRepository,
    storageService,
    proposalRepository,
    userRepository,
    privateIssueMemberRepository
);

const issueVoteRepository = new IssueVoteRepository();

const getUserIssuesUseCase = new GetUserIssuesUseCase(
    issueRepository,
    storageService,
    issueVoteRepository
);

const getCategoriesUseCase = new GetCategoriesUseCase(categoryRepository);

const getFeedIssuesUseCase = new GetFeedIssuesUseCase(
    issueRepository,
    storageService,
    issueVoteRepository
);

const publicIssueRepository = new PublicIssueRepository();
const getPublicMapIssuesUseCase = new GetPublicMapIssuesUseCase(publicIssueRepository);
const getPublicStatsUseCase = new GetPublicStatsUseCase(publicIssueRepository);
const publicIssueController = new PublicIssueController(
    getPublicMapIssuesUseCase,
    getPublicStatsUseCase
);

const addIssueUpvoteUseCase = new AddIssueUpvoteUseCase(
    issueRepository,
    issueVoteRepository,
    privateIssueAccessPolicy
);

const removeIssueUpvoteUseCase = new RemoveIssueUpvoteUseCase(
    issueRepository,
    issueVoteRepository,
    privateIssueAccessPolicy
);

const getIssueUpvoteStatusUseCase = new GetIssueUpvoteStatusUseCase(
    issueRepository,
    issueVoteRepository,
    privateIssueAccessPolicy
);

const issueCommentRepository = new IssueCommentRepository();

const createIssueCommentUseCase = new CreateIssueCommentUseCase(
    issueRepository,
    issueCommentRepository,
    privateIssueAccessPolicy
);

const getIssueCommentsUseCase = new GetIssueCommentsUseCase(
    issueRepository,
    issueCommentRepository,
    privateIssueAccessPolicy
);

const communityActivityRegistrationRepository = new CommunityActivityRegistrationRepository();

const registerCommunityActivityUseCase = new RegisterCommunityActivityUseCase(
    communityActivityRegistrationRepository,
    issueRepository,
    proposalRepository,
    privateIssueAccessPolicy
);

const getCommunityActivityStatusUseCase = new GetCommunityActivityStatusUseCase(
    communityActivityRegistrationRepository,
    issueRepository,
    proposalRepository,
    privateIssueAccessPolicy
);

const issueController = new IssueController(
    createIssueUseCase,
    getIssueByIdUseCase,
    getUserIssuesUseCase,
    getCategoriesUseCase,
    getFeedIssuesUseCase,
    addIssueUpvoteUseCase,
    removeIssueUpvoteUseCase,
    getIssueUpvoteStatusUseCase,
    createIssueCommentUseCase,
    getIssueCommentsUseCase,
    registerCommunityActivityUseCase,
    getCommunityActivityStatusUseCase
);

// Public / Feed endpoints (with optional auth for personal visibility rules)
// Get active categories for reporting/filtering issues
router.get(ApiEndpoints.ISSUES.CATEGORIES, authenticate, issueController.getActiveCategories);

// Public citizen map & aggregate statistics (strictly PUBLIC, non-rejected issues, USER mode only)
router.get(ApiEndpoints.ISSUES.PUBLIC_MAP, authenticate, requireCitizenRole, requireActiveMode("USER"), searchRateLimit, publicIssueController.getPublicMapIssues);
router.get(ApiEndpoints.ISSUES.PUBLIC_STATS, authenticate, requireCitizenRole, requireActiveMode("USER"), searchRateLimit, publicIssueController.getPublicStats);

// Get community issues feed / recent issues (rate-limited search & filter)
router.get(ApiEndpoints.ISSUES.ROOT, authenticate, requireCitizenRole, requireActiveMode("USER"), searchRateLimit, issueController.getFeedIssues);

// Get community activities feed (rate-limited search & filter, isCommunityIssue: true)
router.get(ApiEndpoints.ISSUES.COMMUNITY_ACTIVITIES, authenticate, requireCitizenRole, requireActiveMode("USER"), searchRateLimit, issueController.getCommunityActivities);

// Authenticated user endpoints
// Get authenticated user's reported issues
router.get(ApiEndpoints.ISSUES.MY_ISSUES, authenticate, requireCitizenRole, requireActiveMode("USER"), issueController.getUserIssues);

// Create a new issue
router.post(ApiEndpoints.ISSUES.ROOT, authenticate, requireCitizenRole, requireActiveMode("USER"), validate(createIssueValidator), issueController.createIssue);

// Issue upvote endpoints (authenticated, user mode)
router.post(ApiEndpoints.ISSUES.UPVOTE, authenticate, requireCitizenRole, requireActiveMode("USER"), issueController.addUpvote);
router.delete(ApiEndpoints.ISSUES.UPVOTE, authenticate, requireCitizenRole, requireActiveMode("USER"), issueController.removeUpvote);
router.get(ApiEndpoints.ISSUES.UPVOTE, authenticate, requireCitizenRole, requireActiveMode("USER"), issueController.getUpvoteStatus);

// Issue comment endpoints (authenticated, user mode; GET comments remains accessible for Admin review)
router.post(ApiEndpoints.ISSUES.COMMENTS, authenticate, requireCitizenRole, requireActiveMode("USER"), validate(createCommentValidator), issueController.createComment);
router.get(ApiEndpoints.ISSUES.COMMENTS, authenticate, issueController.getComments);

// Get issue details by id (enforces visibility & authorization; accessible to Admin moderation)
router.get(ApiEndpoints.ISSUES.BY_ID, authenticate, issueController.getIssueById);

// Public route: Get donations for an issue
router.get(ApiEndpoints.ISSUES.DONATIONS, donationController.getIssueDonations);

// Community activity registration endpoints (authenticated, user mode)
router.post(
    ApiEndpoints.ISSUES.COMMUNITY_ACTIVITY_REGISTER,
    authenticate,
    requireCitizenRole,
    requireActiveMode("USER"),
    validate(registerCommunityActivityValidator),
    issueController.registerCommunityActivity
);

router.get(
    ApiEndpoints.ISSUES.COMMUNITY_ACTIVITY_STATUS,
    authenticate,
    requireCitizenRole,
    requireActiveMode("USER"),
    issueController.getCommunityActivityStatus
);

export default router;
