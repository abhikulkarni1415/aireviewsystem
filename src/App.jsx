import { BrowserRouter, Route, Routes } from "react-router-dom";
import ProtectedRoute from "./components/common/ProtectedRoute";
import AppShell from "./components/layout/AppShell";
import { AuthProvider } from "./context/AuthContext";
import AboutPage from "./pages/AboutPage";
import AdminConsolePage from "./pages/AdminConsolePage";
import AdminUserProfilePage from "./pages/AdminUserProfilePage";
import AuthPage from "./pages/AuthPage";
import ContactPage from "./pages/ContactPage";
import HomePage from "./pages/HomePage";
import NotFoundPage from "./pages/NotFoundPage";
import PrivacyPolicyPage from "./pages/PrivacyPolicyPage";
import ReviewCapturePage from "./pages/ReviewCapturePage";
import UserDashboardPage from "./pages/UserDashboardPage";

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/privacy" element={<PrivacyPolicyPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/auth" element={<AuthPage />} />
            <Route path="/adminConsole" element={<AdminConsolePage />} />
            <Route path="/adminConsole/user/:uid" element={<AdminUserProfilePage />} />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <UserDashboardPage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<NotFoundPage />} />
          </Route>

          <Route path="/r/:slug" element={<ReviewCapturePage />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
