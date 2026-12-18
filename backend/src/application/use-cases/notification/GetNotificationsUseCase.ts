import type { INotificationRepository } from "../../../domain/interface/INotificationRepository.ts";
import type { GetNotificationsResultDTO } from "../../dto/notification/NotificationResponseDTO.ts";
import { NotificationAppMapper } from "../../mappers/NotificationAppMapper.ts";

export class GetNotificationsUseCase {
    constructor(private readonly _notificationRepository: INotificationRepository) {}

    async execute(
        userId: string,
        page: number = 1,
        pageSize: number = 10
    ): Promise<GetNotificationsResultDTO> {
        const [paginated, unreadCount] = await Promise.all([
            this._notificationRepository.findByRecipientPaginated(userId, page, pageSize),
            this._notificationRepository.countUnread(userId),
        ]);

        return {
            notifications: paginated.items.map((n) => NotificationAppMapper.toResponseDTO(n)),
            unreadCount,
            pagination: paginated.pagination,
        };
    }
}

