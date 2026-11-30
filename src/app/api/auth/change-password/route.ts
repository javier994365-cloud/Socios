import { NextRequest, NextResponse } from "next/server";
import { authorize, createSessionToken, hashPassword, SESSION_COOKIE, verifyPassword } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { userRoles } from "@/lib/types";

function isUserRole(value: unknown): value is (typeof userRoles)[number] {
  return typeof value === "string" && userRoles.some((role) => role === value);
}

export async function POST(request: NextRequest) {
  const authorization = await authorize(request, undefined, { allowPasswordChangeRequired: true });
  if (!authorization.authorized) return authorization.response;

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body) ||
    Object.keys(body).some((field) => !["currentPassword", "newPassword"].includes(field))) {
    return NextResponse.json({ error: "Los datos para cambiar la contraseña no son válidos." }, { status: 400 });
  }
  const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
  const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
  if (!currentPassword || currentPassword.length > 256) {
    return NextResponse.json({ error: "Ingresá tu contraseña actual." }, { status: 400 });
  }
  if (newPassword.length < 12 || newPassword.length > 256) {
    return NextResponse.json({ error: "La nueva contraseña debe tener entre 12 y 256 caracteres." }, { status: 400 });
  }

  try {
    const db = getDb();
    const users = await db`
      SELECT password_hash AS "passwordHash"
      FROM usuarios WHERE id = ${authorization.user.id} AND active = TRUE LIMIT 1
    `;
    const user = users[0];
    if (!user || !verifyPassword(currentPassword, String(user.passwordHash))) {
      return NextResponse.json({ error: "La contraseña actual no es correcta." }, { status: 400 });
    }
    if (verifyPassword(newPassword, String(user.passwordHash))) {
      return NextResponse.json({ error: "La nueva contraseña debe ser diferente de la actual." }, { status: 400 });
    }

    const updated = await db`
      UPDATE usuarios
      SET password_hash = ${hashPassword(newPassword)},
          must_change_password = FALSE,
          session_version = session_version + 1,
          updated_at = NOW()
      WHERE id = ${authorization.user.id}
        AND active = TRUE
        AND password_hash = ${user.passwordHash}
      RETURNING id, username, role, session_version AS "sessionVersion"
    `;
    const changedUser = updated[0];
    if (!changedUser || !isUserRole(changedUser.role)) {
      return NextResponse.json({ error: "La cuenta cambió durante la operación. Volvé a iniciar sesión." }, { status: 409 });
    }

    const response = NextResponse.json({
      changed: true,
      user: { username: String(changedUser.username), role: changedUser.role, mustChangePassword: false },
    });
    response.cookies.set(SESSION_COOKIE, await createSessionToken({
      id: String(changedUser.id),
      username: String(changedUser.username),
      role: changedUser.role,
      mustChangePassword: false,
      sessionVersion: Number(changedUser.sessionVersion),
    }), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: 60 * 60 * 12,
    });
    return response;
  } catch (error) {
    console.error("No se pudo cambiar la contraseña:", error);
    return NextResponse.json({ error: "No se pudo cambiar la contraseña." }, { status: 500 });
  }
}
