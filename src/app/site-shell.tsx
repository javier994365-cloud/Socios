"use client";

import { createContext, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CircleHelp, CreditCard, FileSpreadsheet, LogOut, Menu, Printer, ShieldCheck, UserRound, Users, Wrench, X,
} from "lucide-react";
import type { UserRole } from "@/lib/types";
import { ThemeSelector } from "@/app/theme-selector";

type ShellUser = { role: UserRole };
type SidebarMenuContextValue = { mobileNav: boolean; toggleMobileNav: () => void };

const SidebarMenuContext = createContext<SidebarMenuContextValue | null>(null);

export function SidebarMenuButton() {
  const menu = useContext(SidebarMenuContext);
  if (!menu) throw new Error("SidebarMenuButton must be rendered inside SiteShell.");

  return (
    <button
      type="button"
      className="icon-button secondary-menu-button"
      aria-label={menu.mobileNav ? "Cerrar menú" : "Abrir menú"}
      aria-expanded={menu.mobileNav}
      onClick={menu.toggleMobileNav}
    >
      {menu.mobileNav ? <X size={20} /> : <Menu size={20} />}
    </button>
  );
}

export function SiteShell({ children }: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  const [user, setUser] = useState<ShellUser | null>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [sessionError, setSessionError] = useState("");

  useEffect(() => {
    if (pathname === "/") return;
    let active = true;
    fetch("/api/auth/session")
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "No se pudo consultar la sesión.");
        if (active) {
          setSessionError("");
          setUser(result.authenticated && result.user ? result.user : null);
        }
      })
      .catch(() => {
        if (active) {
          setUser(null);
          setSessionError("No se pudo cargar la navegación completa.");
        }
      });
    return () => { active = false; };
  }, [pathname]);

  useEffect(() => {
    setMobileNav(false);
  }, [pathname]);

  if (pathname === "/") return children;

  const isAdministrator = user?.role === "administrador";
  const canCharge = isAdministrator || user?.role === "cobrador" || user?.role === "secretaria";
  const canReviewRenditions = isAdministrator || user?.role === "secretaria";
  const canSeeReport = isAdministrator || user?.role === "secretaria";

  async function logout() {
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("No se pudo cerrar la sesión.");
      window.location.assign("/");
    } catch {
      setSessionError("No se pudo cerrar la sesión. Intentá nuevamente.");
    }
  }

  return (
    <SidebarMenuContext.Provider value={{
      mobileNav,
      toggleMobileNav: () => setMobileNav((open) => !open),
    }}>
    <div className="app-shell secondary-app-shell">
      {mobileNav && (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Cerrar menú"
          onClick={() => setMobileNav(false)}
        />
      )}
      <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
        <div className="brand-lockup">
          <div className="brand-icon"><Users size={20} /></div>
          <div><strong>Centro de Jubilados</strong><span>Administración</span></div>
        </div>
        <div className="side-label">GESTIÓN</div>
        <Link className={`nav-item ${pathname === "/" ? "nav-item-active" : ""}`} href="/">
          <Users size={17} />Padrón de socios
        </Link>
        {canCharge && <Link className={`nav-item ${pathname === "/cobranza" ? "nav-item-active" : ""}`} href="/cobranza">
          <CreditCard size={17} />Cobranza
        </Link>}
        {(canCharge || canReviewRenditions) && <Link className={`nav-item ${pathname === "/rendiciones" ? "nav-item-active" : ""}`} href="/rendiciones">
          <FileSpreadsheet size={17} />{canReviewRenditions ? "Control de rendiciones" : "Mis rendiciones"}
        </Link>}
        {canReviewRenditions && <Link className={`nav-item ${pathname === "/informes/cobranza" ? "nav-item-active" : ""}`} href="/informes/cobranza">
          <Printer size={17} />Informes de cobranza
        </Link>}
        {canCharge && <Link className={`nav-item ${pathname === "/informes/deudas" ? "nav-item-active" : ""}`} href="/informes/deudas">
          <Printer size={17} />Socios con deuda
        </Link>}
        {canSeeReport && <Link className={`nav-item ${pathname === "/reporte" ? "nav-item-active" : ""}`} href="/reporte">
          <Printer size={17} />Listado de Socios Activos
        </Link>}
        {isAdministrator && <Link className={`nav-item ${pathname === "/usuarios" ? "nav-item-active" : ""}`} href="/usuarios">
          <UserRound size={17} />Administrar usuarios
        </Link>}
        {isAdministrator && <Link className={`nav-item ${pathname === "/mantenimiento" ? "nav-item-active" : ""}`} href="/mantenimiento">
          <Wrench size={17} />Mantenimiento
        </Link>}
        <Link className={`nav-item ${pathname === "/ayuda" ? "nav-item-active" : ""}`} href="/ayuda">
          <CircleHelp size={17} />Ayuda y preguntas frecuentes
        </Link>
        <div className="sidebar-bottom">
          <div className="sidebar-appearance">
            <ThemeSelector location="sidebar" />
          </div>
          {sessionError && <p className="sidebar-session-error" role="alert">{sessionError}</p>}
          <div className="privacy-note"><ShieldCheck size={17} /><span>Acceso privado<br />Datos protegidos</span></div>
          <button type="button" className="nav-item logout-item" onClick={() => void logout()}>
            <LogOut size={17} />Cerrar sesión
          </button>
        </div>
      </aside>
      <div className="workspace secondary-workspace">
        {children}
      </div>
    </div>
    </SidebarMenuContext.Provider>
  );
}
