import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";

import LoginPage from "../features/auth/pages/LoginPage";

import RegisterPage from "../features/auth/pages/RegisterPage";

import VerifyOtpPage from "../features/auth/pages/VerifyOtpPage";

import ProtectedRoute from "./ProtectedRoute";

import PublicRoute from "./PublicRoute";

import HomePage from "../pages/HomePage";

import ProviderStep1Page from "../features/provider/pages/ProviderStep1Page";

import ProviderStep2Page from "../features/provider/pages/ProviderStep2Page";

import ProviderReviewPage from "../features/provider/pages/ProviderReviewPage";

import ProviderOnboardingRoute from "./ProviderOnboardingRoute";

import ProviderWelcomePage from "../features/provider/pages/ProviderWelcomePage";

import ProviderSubmissionPage from "../features/provider/pages/ProviderSubmissionPage";

import ProviderRoute from "./ProviderRoute";

import ForgotPasswordPage from "../features/auth/pages/ForgotPasswordPage";

import VerifyResetOtpPage from "../features/auth/pages/VerifyResetOtpPage";

import ResetPasswordPage from "../features/auth/pages/ResetPasswordPage";

import AdminDashboardPage from "../features/admin/pages/AdminDashboardPage";

import RoleProtectedRoute from "./RoleProtectedRoute";

import AdminLayout from "../features/admin/components/AdminLayout";

import ProviderApplicationsPage from "../features/admin/pages/ProviderApplicationsPage";

import ProviderApplicationDetailsPage from "../features/admin/pages/ProviderApplicationDetailsPage";

import ServiceProvidersPage from "../features/admin/pages/ServiceProvidersPage";

import ServiceProviderDetailsPage from "../features/admin/pages/ServiceProviderDetailsPage";

import UserManagementPage from "../features/admin/pages/UserManagementPage";

import CategoryManagementPage from "../features/admin/pages/CategoryManagementPage";
import AdminIssuesPage from "../features/admin/pages/AdminIssuesPage";
import { AdminNocManagementPage } from "../features/admin/pages/AdminNocManagementPage";
import { AdminFundsPage } from "../features/admin/pages/AdminFundsPage";
import { AdminProviderReleasesPage } from "../features/admin/pages/AdminProviderReleasesPage";
import { AdminPlatformRevenuePage } from "../features/admin/pages/AdminPlatformRevenuePage";
import { AdminFundReleaseSettingsPage } from "../features/admin/pages/AdminFundReleaseSettingsPage";
import AdminIssueDetailsPage from "../features/admin/pages/AdminIssueDetailsPage";
import AdminProposalsPage from "../features/admin/pages/AdminProposalsPage";
import AdminIssueProposalsPage from "../features/admin/pages/AdminIssueProposalsPage";
import AdminProposalDetailsPage from "../features/admin/pages/AdminProposalDetailsPage";
import AdminProfilePage from "../features/admin/pages/AdminProfilePage";
import EditAdminProfilePage from "../features/admin/pages/EditAdminProfilePage";

import IssueFeedPage from "../features/issues/pages/IssueFeedPage";
import IssueMapPage from "../features/issues/pages/IssueMapPage";
import IssueDetailsPage from "../features/issues/pages/IssueDetailsPage";
import CommunityActivitiesPage from "../features/issues/pages/CommunityActivitiesPage";
import CommunityChatPage from "../features/chat/pages/CommunityChatPage";
import DonationSuccessPage from "../features/donations/pages/DonationSuccessPage";
import DonationFailurePage from "../features/donations/pages/DonationFailurePage";
import DonationResultPage from "../features/donations/pages/DonationResultPage";

import ProfileLayout from "../features/profile/components/ProfileLayout";
import ProfilePage from "../features/profile/pages/ProfilePage";
import EditProfilePage from "../features/profile/pages/EditProfilePage";
import YourReportsPage from "../features/profile/pages/YourReportsPage";

import ProviderModeRoute from "./ProviderModeRoute";
import UserModeRoute from "./UserModeRoute";
import ProviderDashboardPage from "../features/provider/pages/ProviderDashboardPage";
import ProviderIssuesPage from "../features/provider/pages/ProviderIssuesPage";
import { ProviderAssignedWorkPage } from "../features/provider/pages/ProviderAssignedWorkPage";
import { ProviderWalletPage } from "../features/provider/pages/ProviderWalletPage";
import { ProviderNocManagementPage } from "../features/provider/pages/ProviderNocManagementPage";
import { ProviderGoalReachedPage } from "../features/provider/pages/ProviderGoalReachedPage";
import ProviderActivationPage from "../features/provider/pages/ProviderActivationPage";
import ProviderProfilePage from "../features/provider/pages/ProviderProfilePage";
import ProviderIssueDetailsPage from "../features/provider/pages/ProviderIssueDetailsPage";
import ProviderProposalSubmissionPage from "../features/provider/pages/ProviderProposalSubmissionPage";

function LegacyFundReleasesRedirect() {
  const { search } = useLocation();
  return <Navigate to={`/admin/provider-releases${search}`} replace />;
}

function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/login"
          element={
            <PublicRoute>
              <LoginPage />
            </PublicRoute>
          }
        />

        <Route
          path="/forgot-password"
          element={
            <PublicRoute>
              <ForgotPasswordPage />
            </PublicRoute>
          }
        />

        <Route
          path="/verify-reset-otp"
          element={
            <PublicRoute>
              <VerifyResetOtpPage />
            </PublicRoute>
          }
        />

        <Route
          path="/reset-password"
          element={
            <PublicRoute>
              <ResetPasswordPage />
            </PublicRoute>
          }
        />

        <Route
          path="/register"
          element={
            <PublicRoute>
              <RegisterPage />
            </PublicRoute>
          }
        />

        <Route
          path="/verify-otp"
          element={
            <PublicRoute>
              <VerifyOtpPage />
            </PublicRoute>
          }
        />

        <Route
          path="/"
          element={
            <ProtectedRoute>
              <UserModeRoute>
                    <HomePage />
                </UserModeRoute>
            </ProtectedRoute>
          }
        />

        <Route
          path="/home"
          element={
            <ProtectedRoute>
                <UserModeRoute>
                    <HomePage />
                </UserModeRoute>
            </ProtectedRoute>
          }
        />

        

        <Route
          path="/feed"
          element={
            <ProtectedRoute>
                <UserModeRoute>
                    <IssueFeedPage />
                </UserModeRoute>
            </ProtectedRoute>
          }
        />

        <Route
          path="/map"
          element={
            <ProtectedRoute>
                <UserModeRoute>
                    <IssueMapPage />
                </UserModeRoute>
            </ProtectedRoute>
          }
        />

        <Route
          path="/community-activities"
          element={
            <ProtectedRoute>
                <UserModeRoute>
                    <CommunityActivitiesPage />
                </UserModeRoute>
            </ProtectedRoute>
          }
        />

        <Route
          path="/community-activities/:issueId/chat"
          element={
            <ProtectedRoute>
                <UserModeRoute>
                    <CommunityChatPage />
                </UserModeRoute>
            </ProtectedRoute>
          }
        />

        <Route
          path="/community"
          element={
            <ProtectedRoute>
                <UserModeRoute>
                    <CommunityActivitiesPage />
                </UserModeRoute>
            </ProtectedRoute>
          }
        />

        <Route
          path="/issues/:issueId"
          element={
            <ProtectedRoute>
                <UserModeRoute>
                    <IssueDetailsPage />
                </UserModeRoute>
            </ProtectedRoute>
          }
        />

        <Route
          path="/donations/:donationId/result"
          element={
            <ProtectedRoute>
              <UserModeRoute>
                <DonationResultPage />
              </UserModeRoute>
            </ProtectedRoute>
          }
        />

        <Route
          path="/donations/:donationId/success"
          element={
            <ProtectedRoute>
              <UserModeRoute>
                <DonationSuccessPage />
              </UserModeRoute>
            </ProtectedRoute>
          }
        />

        <Route
          path="/donations/:donationId/failure"
          element={
            <ProtectedRoute>
              <UserModeRoute>
                <DonationFailurePage />
              </UserModeRoute>
            </ProtectedRoute>
          }
        />

        <Route
          path="/provider/issues/:issueId"
          element={
            <ProtectedRoute>
                <ProviderModeRoute>
                    <ProviderIssueDetailsPage />
                </ProviderModeRoute>
            </ProtectedRoute>
          }
        />

        <Route
          path="/provider/issues/:issueId/proposal"
          element={
            <ProtectedRoute>
                <ProviderModeRoute>
                    <ProviderProposalSubmissionPage />
                </ProviderModeRoute>
            </ProtectedRoute>
          }
        />

        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <UserModeRoute>
                <ProfileLayout />
              </UserModeRoute>
            </ProtectedRoute>
          }
        >
          <Route index element={<ProfilePage />} />
          <Route path="edit" element={<EditProfilePage />} />
          <Route path="reports" element={<YourReportsPage />} />
        </Route>

        <Route
          path="/provider/onboarding/step-1"
          element={
            <ProtectedRoute>
              <ProviderOnboardingRoute step={1}>
                <ProviderStep1Page />
              </ProviderOnboardingRoute>
            </ProtectedRoute>
          }
        />

        <Route
          path="/provider/onboarding/step-2"
          element={
            <ProtectedRoute>
              <ProviderOnboardingRoute step={2}>
                <ProviderStep2Page />
              </ProviderOnboardingRoute>
            </ProtectedRoute>
          }
        />

        <Route
          path="/provider/onboarding/review"
          element={
            <ProtectedRoute>
              <ProviderOnboardingRoute step={3}>
                <ProviderReviewPage />
              </ProviderOnboardingRoute>
            </ProtectedRoute>
          }
        />

        <Route
          path="/provider/application-submitted"
          element={
            <ProtectedRoute>
              <ProviderRoute>
                <ProviderWelcomePage />
              </ProviderRoute>
            </ProtectedRoute>
          }
        />

        <Route
          path="/provider/submission"
          element={
            <ProtectedRoute>
              <ProviderRoute>
                <ProviderSubmissionPage />
              </ProviderRoute>
            </ProtectedRoute>
          }
        />

        {/* Service Provider Workspace Routes */}
        <Route
          path="/provider/activation"
          element={
            <ProviderModeRoute allowInactive={true}>
              <ProviderActivationPage />
            </ProviderModeRoute>
          }
        />

        <Route
          path="/provider/dashboard"
          element={
            <ProviderModeRoute>
              <ProviderDashboardPage />
            </ProviderModeRoute>     
          }
        />

        <Route
          path="/provider/issues"
          element={
            <ProviderModeRoute>
              <ProviderIssuesPage />
            </ProviderModeRoute>
          }
        />
        <Route
          path="/provider/noc-management"
          element={
            <ProviderModeRoute>
              <ProviderNocManagementPage />
            </ProviderModeRoute>
          }
        />
        <Route
          path="/provider/goal-reached"
          element={
            <ProviderModeRoute>
              <ProviderGoalReachedPage />
            </ProviderModeRoute>
          }
        />
        <Route
          path="/provider/assigned-work"
          element={
            <ProviderModeRoute>
              <ProviderAssignedWorkPage />
            </ProviderModeRoute>
          }
        />
        <Route
          path="/provider/wallet"
          element={
            <ProviderModeRoute>
              <ProviderWalletPage />
            </ProviderModeRoute>
          }
        />

        <Route
          path="/provider/profile"
          element={
            <ProviderModeRoute>
              <ProviderProfilePage />
            </ProviderModeRoute>
          }
        />

        <Route
          path="/provider/revenue"
          element={<Navigate to="/provider/wallet" replace />}
        />

        <Route
          path="/admin"
          element={
            <RoleProtectedRoute allowedRoles={["ADMIN"]}>
              <AdminLayout>
                <AdminDashboardPage />
              </AdminLayout>
            </RoleProtectedRoute>
          }
        />

        <Route
          path="/admin/profile"
          element={
            <RoleProtectedRoute allowedRoles={["ADMIN"]}>
              <AdminLayout>
                <AdminProfilePage />
              </AdminLayout>
            </RoleProtectedRoute>
          }
        />

        <Route
          path="/admin/profile/edit"
          element={
            <RoleProtectedRoute allowedRoles={["ADMIN"]}>
              <AdminLayout>
                <EditAdminProfilePage />
              </AdminLayout>
            </RoleProtectedRoute>
          }
        />

        <Route
          path="/admin/provider-applications"
          element={
            <RoleProtectedRoute allowedRoles={["ADMIN"]}>
              <AdminLayout>
                <ProviderApplicationsPage />
              </AdminLayout>
            </RoleProtectedRoute>
          }
        />

        <Route
          path="/admin/provider-applications/:userId"
          element={
            <RoleProtectedRoute allowedRoles={["ADMIN"]}>
              <AdminLayout>
                <ProviderApplicationDetailsPage />
              </AdminLayout>
            </RoleProtectedRoute>
          }
        />

        <Route
          path="/admin/service-providers"
          element={
            <RoleProtectedRoute allowedRoles={["ADMIN"]}>
              <AdminLayout>
                <ServiceProvidersPage />
              </AdminLayout>
            </RoleProtectedRoute>
          }
        />

        <Route
          path="/admin/service-providers/:userId"
          element={
            <RoleProtectedRoute allowedRoles={["ADMIN"]}>
              <AdminLayout>
                <ServiceProviderDetailsPage />
              </AdminLayout>
            </RoleProtectedRoute>
          }
        />

        <Route
          path="/admin/users"
          element={
            <RoleProtectedRoute allowedRoles={["ADMIN"]}>
              <AdminLayout>
                <UserManagementPage />
              </AdminLayout>
            </RoleProtectedRoute>
          }
        />

        <Route
          path="/admin/categories"
          element={
            <RoleProtectedRoute allowedRoles={["ADMIN"]}>
              <AdminLayout>
                <CategoryManagementPage />
              </AdminLayout>
            </RoleProtectedRoute>
          }
        />

        <Route
          path="/admin/funds"
          element={
            <RoleProtectedRoute allowedRoles={["ADMIN"]}>
              <AdminLayout>
                <AdminFundsPage />
              </AdminLayout>
            </RoleProtectedRoute>
          }
        />

        <Route
          path="/admin/provider-releases"
          element={
            <RoleProtectedRoute allowedRoles={["ADMIN"]}>
              <AdminLayout>
                <AdminProviderReleasesPage />
              </AdminLayout>
            </RoleProtectedRoute>
          }
        />

        <Route
          path="/admin/platform-revenue"
          element={
            <RoleProtectedRoute allowedRoles={["ADMIN"]}>
              <AdminLayout>
                <AdminPlatformRevenuePage />
              </AdminLayout>
            </RoleProtectedRoute>
          }
        />

        <Route
          path="/admin/fund-release-settings"
          element={
            <RoleProtectedRoute allowedRoles={["ADMIN"]}>
              <AdminLayout>
                <AdminFundReleaseSettingsPage />
              </AdminLayout>
            </RoleProtectedRoute>
          }
        />

        <Route
          path="/admin/fund-releases"
          element={<LegacyFundReleasesRedirect />}
        />

        <Route
          path="/admin/noc-management"
          element={
            <RoleProtectedRoute allowedRoles={["ADMIN"]}>
              <AdminLayout>
                <AdminNocManagementPage />
              </AdminLayout>
            </RoleProtectedRoute>
          }
        />

        <Route
          path="/admin/issues"
          element={
            <RoleProtectedRoute allowedRoles={["ADMIN"]}>
              <AdminLayout>
                <AdminIssuesPage />
              </AdminLayout>
            </RoleProtectedRoute>
          }
        />

        <Route
          path="/admin/issues/:issueId"
          element={
            <RoleProtectedRoute allowedRoles={["ADMIN"]}>
              <AdminLayout>
                <AdminIssueDetailsPage />
              </AdminLayout>
            </RoleProtectedRoute>
          }
        />

        <Route
          path="/admin/proposals"
          element={
            <RoleProtectedRoute allowedRoles={["ADMIN"]}>
              <AdminLayout>
                <AdminProposalsPage />
              </AdminLayout>
            </RoleProtectedRoute>
          }
        />

        <Route
          path="/admin/proposals/issues/:issueId"
          element={
            <RoleProtectedRoute allowedRoles={["ADMIN"]}>
              <AdminLayout>
                <AdminIssueProposalsPage />
              </AdminLayout>
            </RoleProtectedRoute>
          }
        />

        <Route
          path="/admin/proposals/issues/:issueId/proposals/:proposalId"
          element={
            <RoleProtectedRoute allowedRoles={["ADMIN"]}>
              <AdminLayout>
                <AdminProposalDetailsPage />
              </AdminLayout>
            </RoleProtectedRoute>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}

export default AppRouter;
