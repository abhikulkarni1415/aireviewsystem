import { Menu, X } from "lucide-react";
import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { navLinks } from "../../data/landingData";
import { isFirebaseEnabled } from "../../services/firebase";

function MainNavbar() {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const { user, profile, signOutUser } = useAuth();

  const closeMenu = () => {
    setMenuOpen(false);
  };

  const handleLogout = async () => {
    await signOutUser();
    closeMenu();
    navigate("/");
  };

  return (
    <header className="main-nav-wrapper">
      {!isFirebaseEnabled && (
        <div className="demo-banner">Firebase is required. Update VITE_FIREBASE_* values in .env.</div>
      )}
      <div className="container main-nav">
        <Link to="/" className="brand-lockup" onClick={closeMenu}>
          <span className="brand-badge">VC</span>
          <div>
            <p className="brand-name">VibeCheck</p>
            <p className="brand-subtext">Smart Review Engine</p>
          </div>
        </Link>

        <button
          type="button"
          className="menu-toggle"
          onClick={() => setMenuOpen((previousState) => !previousState)}
          aria-label="Toggle navigation"
        >
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>

        <nav className={`main-nav-links ${menuOpen ? "open" : ""}`}>
          {navLinks.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) => (isActive ? "nav-item active" : "nav-item")}
              onClick={closeMenu}
            >
              {item.label}
            </NavLink>
          ))}

          {user ? (
            <>
              {profile?.isAdmin && (
                <Link to="/adminConsole" className="btn btn-small btn-ghost" onClick={closeMenu}>
                  Admin Console
                </Link>
              )}
              <Link to="/dashboard" className="btn btn-small btn-primary" onClick={closeMenu}>
                Dashboard
              </Link>
              <button type="button" className="btn btn-small btn-outline" onClick={handleLogout}>
                Logout
              </button>
            </>
          ) : (
            <Link to="/auth?mode=login" className="btn btn-small btn-primary" onClick={closeMenu}>
              Login
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}

export default MainNavbar;
