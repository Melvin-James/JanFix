export interface RegisterCommunityActivityRequestDTO {
    issueId: string;
    userId: string;
    phoneNumber: string;
}

export interface CommunityActivityStatusResponseDTO {
    isRegistered: boolean;
    currentParticipants: number;
    maxCapacity: number;
    remainingSlots: number;
    isRegistrationOpen: boolean;
    requiresCommunityChat: boolean;
    registeredAt?: string | undefined;
}

export interface RegisterCommunityActivityResponseDTO {
    isRegistered: boolean;
    currentParticipants: number;
    maxCapacity: number;
    remainingSlots: number;
    isRegistrationOpen: boolean;
    requiresCommunityChat: boolean;
    registrationId: string;
    registeredAt: string;
}
