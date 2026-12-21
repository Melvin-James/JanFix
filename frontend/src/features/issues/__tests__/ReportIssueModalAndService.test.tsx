import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axiosInstance from "../../../api/axios";
import * as issueService from "../services/issueService";
import { uploadFile } from "../../../services/uploadService";
import { ReportIssueModal } from "../components/ReportIssueModal";
import { PrivateIssueMembersSection } from "../components/PrivateIssueMembersSection";
import { useAuthStore } from "../../../store/authStore";
import type { Issue } from "../types/issue";

vi.mock("react-hot-toast", () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("../components/IssuePhotoUpload", () => ({
  IssuePhotoUpload: ({
    onChange,
  }: {
    onChange: (
      files: Array<{
        key: string;
        url: string;
        originalName: string;
        mimeType: "image/jpeg";
        size: number;
      }>
    ) => void;
  }) => (
    <button
      type="button"
      onClick={() =>
        onChange([
          {
            key: "issues/images/photo.jpg",
            url: "https://example.com/photo.jpg",
            originalName: "photo.jpg",
            mimeType: "image/jpeg",
            size: 1024,
          },
        ])
      }
    >
      Attach Mock Photo
    </button>
  ),
}));

vi.mock("../components/IssueLocationPicker", () => ({
  IssueLocationPicker: ({
    onChange,
  }: {
    onChange: (loc: { address: string; coordinates: { latitude: number; longitude: number } }) => void;
  }) => (
    <button
      type="button"
      onClick={() =>
        onChange({
          address: "MG Road, Kochi",
          coordinates: { latitude: 9.97, longitude: 76.28 },
        })
      }
    >
      Select Mock Location
    </button>
  ),
}));

describe("Issue & Upload Services", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("uploadFile submits FormData with file and folder and returns uploaded file metadata", async () => {
    const postSpy = vi.spyOn(axiosInstance, "post").mockResolvedValueOnce({
      data: {
        data: {
          file: {
            key: "issues/images/a.png",
            url: "https://s3/a.png",
            originalName: "a.png",
            mimeType: "image/png",
            size: 120,
          },
        },
      },
    });

    const file = new File(["hello"], "a.png", { type: "image/png" });
    const uploaded = await uploadFile(file, "issues/images");

    expect(uploaded.key).toBe("issues/images/a.png");
    expect(postSpy).toHaveBeenCalledTimes(1);
    const [url, formData] = postSpy.mock.calls[0]!;
    expect(url).toBe("/upload");
    expect(formData).toBeInstanceOf(FormData);
    expect((formData as FormData).get("folder")).toBe("issues/images");
  });

  it("issueService hits upvote, comment, and private-member endpoints", async () => {
    const postSpy = vi.spyOn(axiosInstance, "post").mockResolvedValue({ data: { success: true } });
    const delSpy = vi.spyOn(axiosInstance, "delete").mockResolvedValue({ data: { success: true } });
    const getSpy = vi.spyOn(axiosInstance, "get").mockResolvedValue({
      data: { success: true, members: [], users: [] },
    });

    await issueService.addIssueUpvote("iss-1");
    expect(postSpy).toHaveBeenCalledWith("/issues/iss-1/upvote");

    await issueService.removeIssueUpvote("iss-1");
    expect(delSpy).toHaveBeenCalledWith("/issues/iss-1/upvote");

    await issueService.createIssueComment("iss-1", { body: "Confirmed!" });
    expect(postSpy).toHaveBeenCalledWith("/issues/iss-1/comments", { body: "Confirmed!" });

    await issueService.searchPrivateIssueUsers("iss-1", "asha");
    expect(getSpy).toHaveBeenCalledWith("/private-issues/iss-1/users/search", { params: { q: "asha" } });

    await issueService.addPrivateIssueMembers("iss-1", ["u-2"]);
    expect(postSpy).toHaveBeenCalledWith("/private-issues/iss-1/members", { userIds: ["u-2"] });
  });
});

describe("ReportIssueModal & PrivateIssueMembersSection", () => {
  const catId = "507f1f77bcf86cd799439011";

  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      user: {
        id: "reporter-1",
        fullName: "Reporter",
        email: "rep@janfix.test",
        roles: ["USER"],
        isVerified: true,
        activeMode: "USER",
      },
      activeMode: "USER",
      isAuthLoading: false,
    });
  });

  it("ReportIssueModal validates fields, handles API error, and submits valid issue", async () => {
    const user = userEvent.setup();
    vi.spyOn(issueService, "getActiveIssueCategories").mockResolvedValue([
      {
        id: catId,
        name: "Roads",
        description: "Road fixes",
        isActive: true,
        createdAt: "2026-08-01T00:00:00.000Z",
        updatedAt: "2026-08-01T00:00:00.000Z",
      },
    ]);
    const createSpy = vi
      .spyOn(issueService, "createIssue")
      .mockRejectedValueOnce(new Error("Server error"))
      .mockResolvedValueOnce({
        success: true,
        message: "Created",
        issue: {
          id: "iss-new",
          createdBy: "reporter-1",
          title: "Damaged Pavement",
          description: "Large broken tiles near pedestrian crossing.",
          category: catId,
          images: [],
          visibility: "PUBLIC",
          location: { address: "MG Road, Kochi", coordinates: { latitude: 9.97, longitude: 76.28 } },
          status: "REPORTED",
          createdAt: new Date().toISOString(),
        },
      });

    const onSuccess = vi.fn();
    render(<ReportIssueModal isOpen={true} onClose={vi.fn()} onSuccess={onSuccess} />);

    // Empty submit triggers validation errors without calling API
    await user.click(screen.getByRole("button", { name: /submit issue report/i }));
    expect(await screen.findByText(/at least 5 characters/i)).toBeInTheDocument();
    expect(createSpy).not.toHaveBeenCalled();

    // Fill valid fields
    await user.type(screen.getByPlaceholderText(/broken streetlight/i), "Damaged Pavement");
    await user.type(
      screen.getByPlaceholderText(/unable to access public space/i),
      "Large broken tiles near pedestrian crossing."
    );
    await user.click(await screen.findByText("Roads"));
    await user.click(screen.getByRole("button", { name: /attach mock photo/i }));
    await user.click(screen.getByRole("button", { name: /select mock location/i }));
    await user.click(screen.getByRole("radio", { name: /public issue/i }));

    // Error state
    await user.click(screen.getByRole("button", { name: /submit issue report/i }));
    expect(await screen.findByText(/couldn't submit your report/i)).toBeInTheDocument();

    // Success state
    await user.click(screen.getByRole("button", { name: /submit issue report/i }));
    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith(expect.objectContaining({ id: "iss-new" }));
    });
  });

  it("PrivateIssueMembersSection searches users and adds selected members for verified private issue reporter", async () => {
    const user = userEvent.setup();
    vi.spyOn(issueService, "getPrivateIssueMembers")
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: "mem-1",
          issueId: "iss-priv-1",
          userId: "u-2",
          fullName: "Asha Member",
          addedBy: "reporter-1",
          addedAt: new Date().toISOString(),
        },
      ]);
    const searchSpy = vi
      .spyOn(issueService, "searchPrivateIssueUsers")
      .mockResolvedValueOnce([{ id: "u-2", fullName: "Asha Member" }]);
    const addSpy = vi.spyOn(issueService, "addPrivateIssueMembers").mockResolvedValueOnce({
      success: true,
      message: "Members added",
      addedUserIds: ["u-2"],
      alreadyMemberUserIds: [],
    });

    const issue: Issue = {
      id: "iss-priv-1",
      createdBy: "reporter-1",
      title: "Private Drain",
      description: "Internal drainage issue",
      category: catId,
      images: [],
      visibility: "PRIVATE",
      location: { address: "Gate A", coordinates: { latitude: 10, longitude: 76 } },
      status: "VERIFIED",
      createdAt: new Date().toISOString(),
    };

    render(<PrivateIssueMembersSection issue={issue} />);

    await user.click(await screen.findByRole("button", { name: /add members/i }));
    await user.type(screen.getByPlaceholderText(/search janfix users/i), "asha");

    await waitFor(() => {
      expect(searchSpy).toHaveBeenCalledWith("iss-priv-1", "asha");
    });

    await user.click(await screen.findByText("Asha Member"));
    await user.click(screen.getByRole("button", { name: /add \(1\)/i }));

    await waitFor(() => {
      expect(addSpy).toHaveBeenCalledWith("iss-priv-1", ["u-2"]);
    });
    expect(await screen.findByText("Asha Member")).toBeInTheDocument();
  });
});
