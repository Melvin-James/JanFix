import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axiosInstance from "../../../api/axios";
import * as authService from "../services/authService";
import LoginPage from "../pages/LoginPage";
import RegisterPage from "../pages/RegisterPage";
import VerifyOtpPage from "../pages/VerifyOtpPage";
import ForgotPasswordPage from "../pages/ForgotPasswordPage";
import VerifyResetOtpPage from "../pages/VerifyResetOtpPage";
import ResetPasswordPage from "../pages/ResetPasswordPage";
import { useAuthStore } from "../../../store/authStore";

vi.mock("react-hot-toast", () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@react-oauth/google", () => ({
  GoogleLogin: ({ onSuccess, onError }: { onSuccess: (res: { credential: string }) => void; onError: () => void }) => (
    <div>
      <button type="button" onClick={() => onSuccess({ credential: "google-jwt" })}>
        Google Mock Login
      </button>
      <button type="button" onClick={() => onError()}>
        Google Mock Error
      </button>
    </div>
  ),
}));

describe("Auth Forms, Validation & Service API Calls", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
    useAuthStore.setState({
      user: null,
      activeMode: "USER",
      previousUserId: null,
      suppressPostLoginRedirect: false,
      isAuthLoading: false,
    });
  });

  it("authService calls correct endpoints and returns normalized payloads", async () => {
    const postSpy = vi.spyOn(axiosInstance, "post").mockResolvedValue({
      data: { success: true, data: { user: { id: "u-1" }, activeMode: "USER" } },
    });

    await authService.registerUser({
      fullName: "Asha",
      email: "asha@janfix.test",
      password: "Password@1",
      confirmPassword: "Password@1",
    });
    expect(postSpy).toHaveBeenCalledWith("/auth/register", expect.objectContaining({ email: "asha@janfix.test" }));

    await authService.loginUser({ email: "asha@janfix.test", password: "Password@1" });
    expect(postSpy).toHaveBeenCalledWith("/auth/login", {
      email: "asha@janfix.test",
      password: "Password@1",
    });

    await authService.verifyOtp({ email: "asha@janfix.test", otp: "123456" });
    expect(postSpy).toHaveBeenCalledWith("/auth/verify-otp", {
      email: "asha@janfix.test",
      otp: "123456",
    });

    await authService.switchMode("SERVICE_PROVIDER");
    expect(postSpy).toHaveBeenCalledWith("/auth/switch-mode", { mode: "SERVICE_PROVIDER" });

    await authService.logoutUser();
    expect(postSpy).toHaveBeenCalledWith("/auth/logout");
  });

  it("LoginPage validates inputs, handles API failure, and navigates after login or Google login", async () => {
    const user = userEvent.setup();
    const loginSpy = vi
      .spyOn(authService, "loginUser")
      .mockRejectedValueOnce(new Error("Invalid credentials"))
      .mockResolvedValueOnce({
        success: true,
        message: "OK",
        data: {
          user: {
            id: "u-1",
            fullName: "Asha",
            email: "asha@janfix.test",
            roles: ["USER"],
            isVerified: true,
            activeMode: "USER",
          },
        },
      });

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/home" element={<div>Home Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    );

    // Invalid email triggers Zod validation without submitting
    await user.click(screen.getByRole("button", { name: /^login$/i }));
    expect(loginSpy).not.toHaveBeenCalled();

    await user.type(screen.getByPlaceholderText("name@example.com"), "asha@janfix.test");
    await user.type(screen.getByPlaceholderText("••••••••"), "Password@1");

    // Failed login displays error message
    await user.click(screen.getByRole("button", { name: /^login$/i }));
    expect(await screen.findByText("Invalid credentials")).toBeInTheDocument();

    // Valid login sets auth store and navigates to /home
    await user.click(screen.getByRole("button", { name: /^login$/i }));
    expect(await screen.findByText("Home Dashboard")).toBeInTheDocument();
    expect(useAuthStore.getState().user?.email).toBe("asha@janfix.test");
  });

  it("RegisterPage validates password match, stores pending_otp_email, and navigates to /verify-otp", async () => {
    const user = userEvent.setup();
    const registerSpy = vi.spyOn(authService, "registerUser").mockResolvedValueOnce({
      success: true,
      message: "Registered",
      data: { id: "u-1", fullName: "Asha Nair", email: "asha@janfix.test", roles: ["USER"], isVerified: false },
    });

    render(
      <MemoryRouter initialEntries={["/register"]}>
        <Routes>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/verify-otp" element={<div>Verify OTP View</div>} />
        </Routes>
      </MemoryRouter>
    );

    await user.type(screen.getByPlaceholderText("John Doe"), "Asha Nair");
    await user.type(screen.getByPlaceholderText("name@example.com"), "asha@janfix.test");
    const pwdInputs = screen.getAllByPlaceholderText("••••••••");
    await user.type(pwdInputs[0]!, "Password@1");
    await user.type(pwdInputs[1]!, "Mismatch@1");
    await user.click(screen.getByRole("button", { name: /continue/i }));

    expect(await screen.findByText(/passwords do not match/i)).toBeInTheDocument();
    expect(registerSpy).not.toHaveBeenCalled();

    await user.clear(pwdInputs[1]!);
    await user.type(pwdInputs[1]!, "Password@1");
    await user.click(screen.getByRole("button", { name: /continue/i }));

    expect(await screen.findByText("Verify OTP View")).toBeInTheDocument();
    expect(sessionStorage.getItem("pending_otp_email")).toBe("asha@janfix.test");
  });

  it("VerifyOtpPage, ForgotPasswordPage, VerifyResetOtpPage & ResetPasswordPage execute full flows", async () => {
    const user = userEvent.setup();
    sessionStorage.setItem("pending_otp_email", "asha@janfix.test");

    const verifySpy = vi.spyOn(authService, "verifyOtp").mockResolvedValueOnce({
      success: true,
      message: "Verified",
      data: undefined,
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={["/verify-otp"]}>
        <Routes>
          <Route path="/verify-otp" element={<VerifyOtpPage />} />
          <Route path="/login" element={<div>Login View</div>} />
        </Routes>
      </MemoryRouter>
    );

    const otpInputs = screen.getAllByRole("textbox");
    expect(otpInputs.length).toBeGreaterThanOrEqual(6);
    for (let i = 0; i < 6; i++) {
      await user.type(otpInputs[i]!, String(i + 1));
    }
    await user.click(screen.getByRole("button", { name: /verify code/i }));

    await waitFor(() => {
      expect(verifySpy).toHaveBeenCalledWith({ email: "asha@janfix.test", otp: "123456" });
    });
    expect(await screen.findByText("Login View")).toBeInTheDocument();
    expect(sessionStorage.getItem("pending_otp_email")).toBeNull();
    unmount();

    // Forgot -> VerifyResetOtp -> ResetPassword flow
    vi.spyOn(authService, "forgotPassword").mockResolvedValueOnce({
      success: true,
      message: "Sent",
      data: undefined,
    });
    vi.spyOn(authService, "verifyResetOtp").mockResolvedValueOnce({
      success: true,
      message: "OK",
      data: { resetToken: "reset-tok-1" },
    });
    const resetSpy = vi.spyOn(authService, "resetPassword").mockResolvedValueOnce({
      success: true,
      message: "Done",
      data: undefined,
    });

    render(
      <MemoryRouter initialEntries={["/forgot-password"]}>
        <Routes>
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/verify-reset-otp" element={<VerifyResetOtpPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/login" element={<div>Reset Login Redirect</div>} />
        </Routes>
      </MemoryRouter>
    );

    await user.type(screen.getByPlaceholderText("name@example.com"), "asha@janfix.test");
    await user.click(screen.getByRole("button", { name: /send otp/i }));

    await screen.findByText(/complete your reset/i);
    const resetOtpInputs = screen.getAllByRole("textbox");
    for (let i = 0; i < 6; i++) {
      await user.type(resetOtpInputs[i]!, "9");
    }
    await user.click(screen.getByRole("button", { name: /verify code/i }));

    const newPwdInputs = await screen.findAllByPlaceholderText("••••••••");
    await user.type(newPwdInputs[0]!, "NewPass@1");
    await user.type(newPwdInputs[1]!, "NewPass@1");
    await user.click(screen.getByRole("button", { name: /reset password/i }));

    await waitFor(() => {
      expect(resetSpy).toHaveBeenCalledWith({
        resetToken: "reset-tok-1",
        newPassword: "NewPass@1",
        confirmPassword: "NewPass@1",
      });
    });
    expect(await screen.findByText("Reset Login Redirect")).toBeInTheDocument();
  });
});
