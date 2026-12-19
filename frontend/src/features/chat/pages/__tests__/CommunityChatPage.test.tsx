import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { CommunityChatPage } from "../CommunityChatPage";
import * as chatService from "../../services/chatService";
import { useCommunityChatSocket } from "../../hooks/useCommunityChatSocket";
import { useAuthStore } from "../../../../store/authStore";
import type { AuthUser } from "../../../auth/types/authUser";

vi.mock("../../../../layouts/MainLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="main-layout">{children}</div>
  ),
}));

vi.mock("../../services/chatService", () => ({
  getCommunityChatRoom: vi.fn(),
  getCommunityChatMessages: vi.fn(),
}));

vi.mock("../../hooks/useCommunityChatSocket", () => ({
  useCommunityChatSocket: vi.fn(),
}));

const mockedGetRoom = vi.mocked(chatService.getCommunityChatRoom);
const mockedGetMessages = vi.mocked(chatService.getCommunityChatMessages);
const mockedUseSocket = vi.mocked(useCommunityChatSocket);

const citizenUser: AuthUser = {
  id: "citizen-1",
  fullName: "Meera Nair",
  email: "meera@janfix.test",
  roles: ["USER"],
  isVerified: true,
  activeMode: "USER",
  phoneNumber: "9876543210",
};

describe("CommunityChatPage lifecycle & read-only archived mode", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: citizenUser,
      activeMode: "USER",
      isAuthLoading: false,
    });
    mockedUseSocket.mockReturnValue({
      connectionStatus: "disconnected",
      sendMessage: vi.fn().mockResolvedValue({ ok: false }),
    });
  });

  it("permits registered users to read archived chat history for RESOLVED activity while disabling live socket & composer", async () => {
    mockedGetRoom.mockResolvedValueOnce({
      success: true,
      room: {
        roomId: "room-ngo-1",
        issueId: "ngo-issue-1",
        issueTitle: "NGO Lake Cleanup Drive",
        roomStatus: "ARCHIVED",
        participantCount: 12,
        requiresCommunityChat: true,
        currentUserId: "citizen-1",
      },
    });

    mockedGetMessages.mockResolvedValueOnce({
      success: true,
      messages: [
        {
          id: "msg-1",
          roomId: "room-ngo-1",
          issueId: "ngo-issue-1",
          senderId: "citizen-2",
          senderName: "Arjun",
          message: "Tools distributed at East Gate.",
          messageType: "TEXT",
          createdAt: "2026-12-10T08:00:00.000Z",
        },
      ],
      hasMore: false,
      nextCursor: null,
    });

    render(
      <MemoryRouter initialEntries={["/community-activities/ngo-issue-1/chat"]}>
        <Routes>
          <Route
            path="/community-activities/:issueId/chat"
            element={<CommunityChatPage />}
          />
          <Route path="/issues/:issueId" element={<div>Issue Details Redirected</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("NGO Lake Cleanup Drive")).toBeInTheDocument();
    });

    expect(screen.getByText("Tools distributed at East Gate.")).toBeInTheDocument();
    expect(screen.getByText(/Archived • Read-only/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Chat history remains visible in read-only mode, and new messages are disabled/i)
    ).toBeInTheDocument();

    const composer = screen.getByPlaceholderText(/Chat is read-only/i);
    expect(composer).toBeDisabled();
    expect(screen.getByRole("button", { name: /Send message/i })).toBeDisabled();
    expect(screen.queryByText("Issue Details Redirected")).not.toBeInTheDocument();

    const lastSocketCall =
      mockedUseSocket.mock.calls[mockedUseSocket.mock.calls.length - 1]?.[0];
    expect(lastSocketCall?.enabled).toBe(false);
  });

  it("enables live socket and composer during ACTIVE PLANNED/WORK_STARTED room", async () => {
    mockedUseSocket.mockReturnValue({
      connectionStatus: "connected",
      sendMessage: vi.fn().mockResolvedValue({ ok: true }),
    });

    mockedGetRoom.mockResolvedValueOnce({
      success: true,
      room: {
        roomId: "room-ngo-2",
        issueId: "ngo-issue-2",
        issueTitle: "NGO Canal Restoration",
        roomStatus: "ACTIVE",
        participantCount: 8,
        requiresCommunityChat: true,
        currentUserId: "citizen-1",
      },
    });

    mockedGetMessages.mockResolvedValueOnce({
      success: true,
      messages: [],
      hasMore: false,
      nextCursor: null,
    });

    render(
      <MemoryRouter initialEntries={["/community-activities/ngo-issue-2/chat"]}>
        <Routes>
          <Route
            path="/community-activities/:issueId/chat"
            element={<CommunityChatPage />}
          />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("NGO Canal Restoration")).toBeInTheDocument();
    });

    expect(screen.getByText("Connected")).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Type a message/i)).toBeEnabled();

    const lastSocketCall =
      mockedUseSocket.mock.calls[mockedUseSocket.mock.calls.length - 1]?.[0];
    expect(lastSocketCall?.enabled).toBe(true);
  });
});
