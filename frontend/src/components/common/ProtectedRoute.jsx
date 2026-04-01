import { Navigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <section className="container page-block">
        <div className="empty-state-card">
          <h2>Loading your secure dashboard...</h2>
          <p>Please wait while your account session is being verified.</p>
        </div>
      </section>
    );
  }

  if (!user) {
    return <Navigate to="/auth?mode=login" replace />;
  }

  return children;
}

export default ProtectedRoute;
