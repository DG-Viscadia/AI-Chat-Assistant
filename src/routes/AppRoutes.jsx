// AppRoutes.jsx
import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import ProtectedRoute from "./ProtectedRoute";
import GuestRoute from "./GuestRoute";
import AuthGate from "./AuthGate";
import FeatureGatedRoute from "./FeatureGatedRoute";

import Home from "../pages/home/Home";
import Login from "../pages/login/Login";
import NewPassword from "../pages/login/NewPassword";
import ResetPassword from "../pages/login/ResetPassword";
import ContactUs from "../pages/login/Contactus";
import LandingPage from "../components/LandingParent";

import UserManagement from "../pages/UserManagement";
import AccessManagement from "../pages/AccessManagement";

import CycleManagement from "../pages/CycleManagement";
import SubmissionTracking from "../pages/SubmissionTracking";
import ArchivedCycles from "../pages/ArchivedCycles";

import KnowledgeHub from "../pages/knowledge-hub/KnowledgeHub";
import KnowledgeHubDetailed from "../pages/knowledge-hub/KnowledgeHubDetailed";
import KnowledgeHubShell from "../pages/knowledge-hub/KnowledgeHubShell";
import ReportAutomation from "../pages/ReportAutomation";
import PBIStoryboards from "../pages/PBIStoryboards";
// import CreateModel from "../pages/CreateModel";
import EditProfile from "../pages/EditProfile";
import ContactSupportInApp from "../pages/ContactSupportInApp";
import ComingSoon from "../components/ComingSoon";

// Model-related pages
import ModelManagement from "../pages/ModelManagement";
import CreateModelWizard from "../pages/modelBuilder/CreateModelWizard";
import TestAssistant from "../aiChatSupport/TestAssistant";

export default function AppRoutes() {
  return (
    <>
    <TestAssistant/>
    <Routes>
      <Route path="/" element={<AuthGate />} />

      {/* Guest-only */}
      <Route path="/login" element={<GuestRoute><Login /></GuestRoute>} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/new-password" element={<GuestRoute><NewPassword /></GuestRoute>} />
      <Route path="/landing" element={<LandingPage />} />
      <Route path="/contact-us" element={<ContactUs />} />

      {/* Protected — always visible */}
      <Route path="/home" element={<ProtectedRoute><Home /></ProtectedRoute>} />

      {/* Protected — feature-gated: User Management (key 8), Access Management (admin only) */}
      <Route path="/user-management" element={<ProtectedRoute><FeatureGatedRoute requiredFeatures={[8]}><UserManagement /></FeatureGatedRoute></ProtectedRoute>} />
      <Route path="/access-management" element={<ProtectedRoute><FeatureGatedRoute adminOnly><AccessManagement /></FeatureGatedRoute></ProtectedRoute>} />

      {/* Protected — feature-gated: Platform Governance (key 8) */}
      <Route path="/cycle-management" element={<ProtectedRoute><FeatureGatedRoute requiredFeatures={[8]}><CycleManagement /></FeatureGatedRoute></ProtectedRoute>} />
      <Route path="/submission-tracking" element={<ProtectedRoute><FeatureGatedRoute requiredFeatures={[8]}><SubmissionTracking /></FeatureGatedRoute></ProtectedRoute>} />
      <Route path="/archived-cycles" element={<ProtectedRoute><FeatureGatedRoute requiredFeatures={[8]}><ArchivedCycles /></FeatureGatedRoute></ProtectedRoute>} />

      {/* Backward-compatible redirects from old paths */}
      <Route path="/cycle-planning" element={<Navigate to="/cycle-management" replace />} />
      <Route path="/scenario-governance" element={<Navigate to="/submission-tracking" replace />} />

      {/* Protected — feature-gated: Knowledge Hub (key 10) */}
      <Route path="/knowledge-hub" element={<ProtectedRoute><FeatureGatedRoute requiredFeatures={[10]}><KnowledgeHubShell /></FeatureGatedRoute></ProtectedRoute>}>
        <Route index element={<KnowledgeHub />} />
        <Route path="detailed" element={<KnowledgeHubDetailed />} />
      </Route>

      {/* Protected — feature-gated: PowerPoint Storyboards (key 11) */}
      <Route path="/report-automation" element={<ProtectedRoute><FeatureGatedRoute requiredFeatures={[11]}><ReportAutomation /></FeatureGatedRoute></ProtectedRoute>} />

      {/* Protected — feature-gated: Power BI Storyboards (any of keys 5,6,7) */}
      <Route path="/powerbi-storyboards" element={<ProtectedRoute><FeatureGatedRoute requiredFeatures={[5, 6, 7]} anyOf><PBIStoryboards /></FeatureGatedRoute></ProtectedRoute>} />

      {/* Protected — feature-gated: PowerPoint Storyboards placeholder (key 11) */}
      <Route path="/powerpoint-storyboards" element={<ProtectedRoute><FeatureGatedRoute requiredFeatures={[11]}><ComingSoon title="PowerPoint Storyboards" subtitle="This storyboard is coming soon." /></FeatureGatedRoute></ProtectedRoute>} />
      {/* <Route path="/create-model" element={<ProtectedRoute><CreateModel /></ProtectedRoute>} /> */}

      {/* Protected — open to all authenticated users */}
      <Route path="/model-management" element={<ProtectedRoute><ModelManagement /></ProtectedRoute>} />
      {/* Protected — feature-gated: Model Builder (key 9) */}
      <Route path="/models/create-wizard" element={<ProtectedRoute><FeatureGatedRoute requiredFeatures={[9]}><CreateModelWizard /></FeatureGatedRoute></ProtectedRoute>} />

      {/* Protected — always visible */}
      <Route path="/edit-profile" element={<ProtectedRoute><EditProfile /></ProtectedRoute>} />
      <Route path="/contact-support" element={<ProtectedRoute><ContactSupportInApp /></ProtectedRoute>} />

      {/* Fallback */}
      <Route path="*" element={<AuthGate />} />
    </Routes>
    </>
  );
}
