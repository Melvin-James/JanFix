import React from "react";
import { AdminPageHeader } from "../components";
import { ReleaseConfigurationSection } from "../components/ReleaseConfigurationSection";

export const AdminFundReleaseSettingsPage: React.FC = () => {
  return (
    <div className="p-6 space-y-6">
      <AdminPageHeader
        title="Fund Release Settings"
        description="Manage versioned operational support and completion release percentages applied at proposal selection."
        className="mb-0"
      />
      <ReleaseConfigurationSection />
    </div>
  );
};

export default AdminFundReleaseSettingsPage;
