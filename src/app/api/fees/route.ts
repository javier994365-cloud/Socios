import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { isPaymentYear } from "@/lib/payments";

export async function GET(request: NextRequest) {
  const authorization = await authorize(request, ["administrador"]);
  if (!authorization.authorized) return authorization.response;
  try {
    const fees = await getDb()`
      SELECT anio AS year, importe AS amount,
        actualizado_en AS "updatedAt",
        EXISTS (SELECT 1 FROM pagos WHERE pagos.anio = cuotas_anuales.anio) AS locked
      FROM cuotas_anuales ORDER BY anio DESC
    `;
    return NextResponse.json(fees);
  } catch (error) {
    console.error("No se pudieron consultar los importes anuales:", error);
    return NextResponse.json({ error: "No se pudieron consultar los importes anuales." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authorization = await authorize(request, ["administrador"]);
  if (!authorization.authorized) return authorization.response;

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body) ||
    Object.keys(body).some((field) => !["year", "amount"].includes(field))) {
    return NextResponse.json({ error: "Los datos del importe anual no son válidos." }, { status: 400 });
  }
  const year = Number(body.year);
  const amount = typeof body.amount === "string" ? body.amount.trim() : "";
  if (!isPaymentYear(year) || !/^\d{1,10}(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
    return NextResponse.json({ error: "Ingresá un año válido y un importe mayor que cero, con hasta dos decimales." }, { status: 400 });
  }

  try {
    const db = getDb();
    const results = await db.transaction([
      db`SELECT pg_advisory_xact_lock(8942, ${year})`,
      db`
        INSERT INTO cuotas_anuales (anio, importe)
        VALUES (${year}, ${amount})
        ON CONFLICT (anio) DO UPDATE
        SET importe = EXCLUDED.importe, actualizado_en = NOW()
        WHERE cuotas_anuales.importe = EXCLUDED.importe
          OR NOT EXISTS (SELECT 1 FROM pagos WHERE pagos.anio = EXCLUDED.anio)
        RETURNING anio AS year, importe AS amount, actualizado_en AS "updatedAt",
          EXISTS (SELECT 1 FROM pagos WHERE pagos.anio = cuotas_anuales.anio) AS locked
      `,
    ]);
    const fees = results[1];
    if (!fees.length) {
      return NextResponse.json({ error: "No se puede cambiar el importe de un año que ya tiene pagos registrados." }, { status: 409 });
    }
    return NextResponse.json(fees[0]);
  } catch (error) {
    console.error("No se pudo guardar el importe anual:", error);
    return NextResponse.json({ error: "No se pudo guardar el importe anual." }, { status: 500 });
  }
}
