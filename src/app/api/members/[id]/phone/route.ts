import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { normalizeWhatsappPhone } from "@/lib/whatsapp";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const authorization = await authorize(request, ["administrador", "secretaria", "cobrador"]);
  if (!authorization.authorized) return authorization.response;

  const { id } = await context.params;
  if (!uuidPattern.test(id)) return NextResponse.json({ error: "El socio solicitado no es válido." }, { status: 400 });

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body) ||
    Object.keys(body).length !== 1 || typeof body.telefono !== "string" || body.telefono.length > 50) {
    return NextResponse.json({ error: "Ingresá un teléfono válido." }, { status: 400 });
  }
  const telefono = body.telefono.trim();
  if (!normalizeWhatsappPhone(telefono)) {
    return NextResponse.json({
      error: "Ingresá un número argentino con código de área compatible con WhatsApp.",
    }, { status: 400 });
  }

  try {
    const rows = await getDb()`
      UPDATE socios
      SET telefono = ${telefono}, actualizado_en = NOW()
      WHERE id = ${id}
      RETURNING telefono
    `;
    if (!rows.length) return NextResponse.json({ error: "No se encontró el socio." }, { status: 404 });
    return NextResponse.json({ updated: true, telefono: String(rows[0].telefono) });
  } catch (error) {
    console.error("No se pudo actualizar el teléfono del socio:", error);
    return NextResponse.json({ error: "No se pudo actualizar el teléfono del socio." }, { status: 500 });
  }
}
