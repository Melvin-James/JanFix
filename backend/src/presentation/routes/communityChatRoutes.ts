import { Router } from "express";
import { authenticate } from "../middlewares/authMiddleware.ts";
import { requireCitizenRole } from "../middlewares/roleMiddleware.ts";
import { requireActiveMode } from "../middlewares/activeModeMiddleware.ts";
import { ApiEndpoints } from "../../shared/constants/apiEndpoints.ts";
import { UserRepository } from "../../infrastructure/repositories/UserRepository.ts";
import { IssueRepository } from "../../infrastructure/repositories/IssueRepository.ts";
import { ProposalRepository } from "../../infrastructure/repositories/ProposalRepository.ts";
import { CommunityActivityRegistrationRepository } from "../../infrastructure/repositories/CommunityActivityRegistrationRepository.ts";
import { CommunityChatRoomRepository } from "../../infrastructure/repositories/CommunityChatRoomRepository.ts";
import { CommunityChatMessageRepository } from "../../infrastructure/repositories/CommunityChatMessageRepository.ts";
import { PrivateIssueMemberRepository } from "../../infrastructure/repositories/PrivateIssueMemberRepository.ts";
import { PrivateIssueAccessPolicy } from "../../application/services/PrivateIssueAccessPolicy.ts";
import { AuthorizeCommunityChatAccessUseCase } from "../../application/use-cases/chat/AuthorizeCommunityChatAccessUseCase.ts";
import { GetCommunityChatRoomUseCase } from "../../application/use-cases/chat/GetCommunityChatRoomUseCase.ts";
import { GetCommunityChatMessagesUseCase } from "../../application/use-cases/chat/GetCommunityChatMessagesUseCase.ts";
import { CommunityChatController } from "../controllers/chat/CommunityChatController.ts";

const router = Router();

const userRepository = new UserRepository();
const issueRepository = new IssueRepository();
const proposalRepository = new ProposalRepository();
const registrationRepository = new CommunityActivityRegistrationRepository();
const chatRoomRepository = new CommunityChatRoomRepository();
const chatMessageRepository = new CommunityChatMessageRepository();
const privateIssueMemberRepository = new PrivateIssueMemberRepository();
const privateAccessPolicy = new PrivateIssueAccessPolicy(privateIssueMemberRepository);

export const authorizeCommunityChatAccessUseCase = new AuthorizeCommunityChatAccessUseCase(
    userRepository,
    issueRepository,
    proposalRepository,
    registrationRepository,
    chatRoomRepository,
    privateAccessPolicy
);

const getChatRoomUseCase = new GetCommunityChatRoomUseCase(
    authorizeCommunityChatAccessUseCase,
    chatRoomRepository,
    registrationRepository
);

const getChatMessagesUseCase = new GetCommunityChatMessagesUseCase(
    authorizeCommunityChatAccessUseCase,
    chatRoomRepository,
    chatMessageRepository
);

const communityChatController = new CommunityChatController(
    getChatRoomUseCase,
    getChatMessagesUseCase
);

router.get(
    ApiEndpoints.COMMUNITY_ACTIVITIES.CHAT,
    authenticate,
    requireCitizenRole,
    requireActiveMode("USER"),
    communityChatController.getChatRoom
);

router.get(
    ApiEndpoints.COMMUNITY_ACTIVITIES.MESSAGES,
    authenticate,
    requireCitizenRole,
    requireActiveMode("USER"),
    communityChatController.getMessages
);

export default router;
