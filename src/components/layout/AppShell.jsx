import { Outlet } from "react-router-dom";
import MainFooter from "./MainFooter";
import MainNavbar from "./MainNavbar";

function AppShell() {
  return (
    <div className="app-shell">
      <MainNavbar />
      <main className="main-content">
        <Outlet />
      </main>
      <MainFooter />
    </div>
  );
}

export default AppShell;
