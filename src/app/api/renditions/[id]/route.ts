import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { paymentPeriods } from "@/lib/payments";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function amountInCents(value: string) {
  const [whole, fraction = ""] = value.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const authorization = await authorize(request, ["administrador", "secretaria", "cobrador"]);
  if (!authorization.authorized) return authorization.response;
  const { id } = await context.params;
  if (!uuidPattern.test(id)) return NextResponse.json({ error: "La rendición solicitada no es válida." }, { status: 400 });

  try {
    const db = getDb();
    const rows = await db`
      SELECT r.id, r.numero AS number, r.estado AS status,
        r.total_esperado AS "expectedAmount", r.importe_recibido AS "receivedAmount",
        r.diferencia AS difference, r.motivo_diferencia AS "differenceReason",
        r.presentado_en AS "submittedAt", r.recibido_en AS "receivedAt",
        collector.id AS "collectorId", collector.username AS collector,
        receiver.username AS "receivedBy"
      FROM rendiciones r
      JOIN usuarios collector ON collector.id = r.cobrador_id
      LEFT JOIN usuarios receiver ON receiver.id = r.recibido_por
      WHERE r.id = ${id} LIMIT 1
    `;
    if (!rows.length) return NextResponse.json({ error: "No se encontró la rendición." }, { status: 404 });
    const rendition = rows[0];
    if (authorization.user.role === "cobrador" && rendition.collectorId !== authorization.user.id) {
      return NextResponse.json({ error: "No tenés permiso para consultar esta rendición." }, { status: 403 });
    }

    const payments = await db`
      SELECT p.anio AS year, p.periodo AS period, p.importe AS amount,
        p.fecha_pago AS "paymentDate", rec.numero AS "receiptNumber",
        s.numero_socio AS "memberNumber", s.apellido, s.nombre, s.dni
      FROM rendicion_pagos rp
      JOIN pagos p ON p.id = rp.pago_id
      JOIN recibos rec ON rec.id = p.recibo_id
      JOIN socios s ON s.id = p.socio_id
      WHERE rp.rendicion_id = ${id}
      ORDER BY p.fecha_pago, s.apellido, s.nombre, p.anio, p.periodo
    `;
    return NextResponse.json({
      ...rendition,
      number: String(rendition.number),
      expectedAmount: String(rendition.expectedAmount),
      receivedAmount: rendition.receivedAmount === null ? null : String(rendition.receivedAmount),
      difference: rendition.difference === null ? null : String(rendition.difference),
      payments: payments.map((payment) => ({
        ...payment,
        year: Number(payment.year),
        period: Number(payment.period),
        amount: String(payment.amount),
        periodLabel: paymentPeriods[Number(payment.period) - 1].label,
      })),
    });
  } catch (error) {
    console.error("No se pudo consultar la rendición:", error);
    return NextResponse.json({ error: "No se pudo consultar la rendición." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const authorization = await authorize(request, ["administrador", "secretaria"]);
  if (!authorization.authorized) return authorization.response;
  const { id } = await context.params;
  if (!uuidPattern.test(id)) return NextResponse.json({ error: "La rendición solicitada no es válida." }, { status: 400 });

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body) ||
    Object.keys(body).some((field) => !["receivedAmount", "differenceReason"].includes(field))) {
    return NextResponse.json({ error: "Los datos de recepción no son válidos." }, { status: 400 });
  }
  const receivedAmount = typeof body.receivedAmount === "string" ? body.receivedAmount.trim() : "";
  const differenceReason = typeof body.differenceReason === "string" ? body.differenceReason.trim() : "";
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(receivedAmount) || Number(receivedAmount) > 9_999_999_999.99 ||
    differenceReason.length > 500) {
    return NextResponse.json({ error: "Ingresá un importe válido y un motivo de hasta 500 caracteres." }, { status: 400 });
  }

  try {
    const db = getDb();
    const renditions = await db`
      SELECT estado AS status, total_esperado AS "expectedAmount"
      FROM rendiciones WHERE id = ${id} LIMIT 1
    `;
    if (!renditions.length) return NextResponse.json({ error: "No se encontró la rendición." }, { status: 404 });
    const rendition = renditions[0];
    if (rendition.status !== "presentada") {
      return NextResponse.json({ error: "Esta rendición ya fue recibida y no se puede volver a confirmar." }, { status: 409 });
    }

    const difference = amountInCents(receivedAmount) - amountInCents(String(rendition.expectedAmount));
    if (difference !== 0 && !differenceReason) {
      return NextResponse.json({ error: "Explicá la diferencia entre el importe esperado y el recibido." }, { status: 400 });
    }

    const updated = await db`
      UPDATE rendiciones
      SET estado = 'recibida',
        importe_recibido = ${receivedAmount},
        diferencia = ${receivedAmount}::numeric - total_esperado,
        motivo_diferencia = ${differenceReason || null},
        recibido_por = ${authorization.user.id},
        recibido_en = NOW()
      WHERE id = ${id} AND estado = 'presentada'
      RETURNING id, numero AS number, estado AS status,
        total_esperado AS "expectedAmount", importe_recibido AS "receivedAmount",
        diferencia AS difference, motivo_diferencia AS "differenceReason",
        recibido_en AS "receivedAt"
    `;
    if (!updated.length) {
      return NextResponse.json({ error: "La rendición ya fue confirmada por otra persona." }, { status: 409 });
    }
    return NextResponse.json(updated[0]);
  } catch (error) {
    console.error("No se pudo confirmar la recepción de la rendición:", error);
    return NextResponse.json({ error: "No se pudo confirmar la recepción de la rendición." }, { status: 500 });
  }
}
