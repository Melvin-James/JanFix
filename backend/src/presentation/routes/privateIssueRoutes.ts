import { Router } from "express";
import { authenticate } from "../middlewares/authMiddleware.ts";
import { requireCitizenRole } from "../middlewares/roleMiddleware.ts";
import { requireActiveMode } from "../middlewares/activeModeMiddleware.ts";
import { privateIssueSearchRateLimit } from "../middlewares/privateIssueSearchRateLimit.ts";
import validate from "../middlewares/validate.ts";
import { addPrivateIssueMembersValidator } from "../validators/issue/addPrivateIssueMembersValidator.ts";
import { ApiEndpoints } from "../../shared/constants/apiEndpoints.ts";
import { IssueRepository } from "../../infrastructure/repositories/IssueRepository.ts";
import { UserRepository } from "../../infrastructure/repositories/UserRepository.ts";
import { PrivateIssueMemberRepository } from "../../infrastructure/repositories/PrivateIssueMemberRepository.ts";
import { NotificationRepository } from "../../infrastructure/repositories/NotificationRepository.ts";
import { SearchPrivateIssueUsersUseCase } from "../../application/use-cases/issue/SearchPrivateIssueUsersUseCase.ts";
import { AddPrivateIssueMembersUseCase } from "../../application/use-cases/issue/AddPrivateIssueMembersUseCase.ts";
import { GetPrivateIssueMembersUseCase } from "../../application/use-cases/issue/GetPrivateIssueMembersUseCase.ts";
import { PrivateIssueController } from "../controllers/issue/PrivateIssueController.ts";

const router = Router();

const issueRepository = new IssueRepository();
const userRepository = new UserRepository();
const memberRepository = new PrivateIssueMemberRepository();
const notificationRepository = new NotificationRepository();

const searchUsersUseCase = new SearchPrivateIssueUsersUseCase(issueRepository, memberRepository);
const addMembersUseCase = new AddPrivateIssueMembersUseCase(
    issueRepository,
    userRepository,
    memberRepository,
    notificationRepository
);
const getMembersUseCase = new GetPrivateIssueMembersUseCase(issueRepository, memberRepository);

const privateIssueController = new PrivateIssueController(
    searchUsersUseCase,
    addMembersUseCase,
    getMembersUseCase
);

router.get(
    ApiEndpoints.PRIVATE_ISSUES.SEARCH_USERS,
    authenticate,
    requireCitizenRole,
    requireActiveMode("USER"),
    privateIssueSearchRateLimit,
    privateIssueController.searchUsers
);

router.get(
    ApiEndpoints.PRIVATE_ISSUES.MEMBERS,
    authenticate,
    requireCitizenRole,
    requireActiveMode("USER"),
    privateIssueController.getMembers
);

router.post(
    ApiEndpoints.PRIVATE_ISSUES.MEMBERS,
    authenticate,
    requireCitizenRole,
    requireActiveMode("USER"),
    validate(addPrivateIssueMembersValidator),
    privateIssueController.addMembers
);

export default router;
