import { useState } from "react";
import { Outlet } from "react-router-dom";
import ContactModal from "../common/ContactModal";
import MainFooter from "./MainFooter";
import MainNavbar from "./MainNavbar";

function AppShell() {
  const [contactOpen, setContactOpen] = useState(false);

  return (
    <div className="app-shell">
      <MainNavbar onOpenContact={() => setContactOpen(true)} />
      <main className="main-content">
        <Outlet />
      </main>
      <MainFooter onOpenContact={() => setContactOpen(true)} />
      <ContactModal open={contactOpen} onClose={() => setContactOpen(false)} />
    </div>
  );
}

export default AppShell;
