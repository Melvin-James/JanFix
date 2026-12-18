import type { Notification } from "../../domain/entities/Notification.ts";
import type { NotificationResponseDTO } from "../dto/notification/NotificationResponseDTO.ts";

const SENSITIVE_METADATA_KEYS =
    /^(accessToken|refreshToken|resetToken|token|password|secret|authorization)$/i;

function sanitizeMetadata(
    metadata: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
    if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
        return undefined;
    }

    const safeEntries: Array<[string, unknown]> = [];
    for (const [key, value] of Object.entries(metadata)) {
        if (SENSITIVE_METADATA_KEYS.test(key) || value === undefined) {
            continue;
        }
        safeEntries.push([key, value]);
    }

    return safeEntries.length > 0 ? Object.fromEntries(safeEntries) : undefined;
}

export class NotificationAppMapper {
    static toResponseDTO(notification: Notification): NotificationResponseDTO {
        const dto: NotificationResponseDTO = {
            id: notification.id || "",
            recipientId: notification.recipientId,
            type: notification.type,
            title: notification.title,
            message: notification.message,
            isRead: Boolean(notification.isRead),
            createdAt:
                notification.createdAt instanceof Date
                    ? notification.createdAt.toISOString()
                    : new Date().toISOString(),
        };

        if (notification.issueId !== undefined) {
            dto.issueId = notification.issueId;
        }
        if (notification.proposalId !== undefined) {
            dto.proposalId = notification.proposalId;
        }

        const safeMetadata = sanitizeMetadata(notification.metadata);
        if (safeMetadata !== undefined) {
            dto.metadata = safeMetadata;
        }

        if (notification.readAt instanceof Date) {
            dto.readAt = notification.readAt.toISOString();
        }

        return dto;
    }
}
