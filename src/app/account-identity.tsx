"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { KeyRound, UserRound } from "lucide-react";
import type { UserRole } from "@/lib/types";
import { ThemeToggle } from "@/app/theme-toggle";

type AccountUser = {
  username: string;
  role: UserRole;
  mustChangePassword: boolean;
};

function roleLabel(role: UserRole) {
  if (role === "administrador") return "Administrador";
  if (role === "cobrador") return "Cobrador";
  if (role === "secretaria") return "Secretaría";
  return "Consulta";
}

export function AccountIdentity() {
  const [user, setUser] = useState<AccountUser | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/session")
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "No se pudo consultar la sesión.");
        if (active && result.authenticated && result.user) setUser(result.user);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => { active = false; };
  }, []);

  if (error) return (
    <div className="account-identity-controls">
      <span className="account-identity-error">No se pudo cargar el usuario</span>
      <ThemeToggle />
    </div>
  );
  if (!user) return <ThemeToggle />;

  return (
    <div className="account-identity-controls">
      <div className="account-identity-user">
        <UserRound size={16} />
        <span><strong>{user.username}</strong><small>{roleLabel(user.role)}</small></span>
      </div>
      {user.mustChangePassword && <span className="account-password-required">Cambio de clave requerido</span>}
      <Link href="/?changePassword=1" className="account-change-link">
        <KeyRound size={15} />Cambiar clave
      </Link>
      <ThemeToggle />
    </div>
  );
}
