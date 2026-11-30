import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { isPaymentYear } from "@/lib/payments";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const authorization = await authorize(request, ["administrador", "secretaria", "cobrador"]);
  if (!authorization.authorized) return authorization.response;

  const year = Number(request.nextUrl.searchParams.get("year"));
  const requestedCollectorId = request.nextUrl.searchParams.get("collectorId");
  if (!isPaymentYear(year) || (requestedCollectorId && !uuidPattern.test(requestedCollectorId))) {
    return NextResponse.json({ error: "Seleccioná un año y un Cobrador válidos." }, { status: 400 });
  }
  const collectorId = authorization.user.role === "cobrador"
    ? authorization.user.id
    : requestedCollectorId;

  try {
    const db = getDb();
    const details = await db`
      SELECT p.id, p.anio AS year, p.periodo AS period, p.importe AS amount,
        p.fecha_pago AS "paymentDate", rec.numero AS "receiptNumber",
        s.numero_socio AS "memberNumber", s.apellido, s.nombre, s.dni,
        rec.creado_por AS "collectorId", collector.username AS collector,
        rendition.numero AS "renditionNumber", rendition.estado AS "renditionStatus"
      FROM pagos p
      JOIN recibos rec ON rec.id = p.recibo_id
      JOIN socios s ON s.id = p.socio_id
      JOIN usuarios collector ON collector.id = rec.creado_por
      LEFT JOIN rendicion_pagos rp ON rp.pago_id = p.id
      LEFT JOIN rendiciones rendition ON rendition.id = rp.rendicion_id
      WHERE p.anio = ${year}
        AND (${collectorId ?? null}::uuid IS NULL OR rec.creado_por = ${collectorId ?? null})
      ORDER BY p.periodo, s.apellido, s.nombre, s.numero_socio
    `;
    const periodSummary = await db`
      SELECT p.periodo AS period, COUNT(*)::INTEGER AS "paymentCount",
        COALESCE(SUM(p.importe), 0) AS "collectedAmount",
        COALESCE(SUM(p.importe) FILTER (WHERE rp.pago_id IS NULL), 0) AS "unreportedAmount",
        COALESCE(SUM(p.importe) FILTER (WHERE rendition.estado = 'presentada'), 0) AS "awaitingConfirmationAmount",
        COALESCE(SUM(p.importe) FILTER (WHERE rendition.estado = 'recibida'), 0) AS "confirmedExpectedAmount"
      FROM pagos p
      JOIN recibos rec ON rec.id = p.recibo_id
      LEFT JOIN rendicion_pagos rp ON rp.pago_id = p.id
      LEFT JOIN rendiciones rendition ON rendition.id = rp.rendicion_id
      WHERE p.anio = ${year}
        AND (${collectorId ?? null}::uuid IS NULL OR rec.creado_por = ${collectorId ?? null})
      GROUP BY p.periodo ORDER BY p.periodo
    `;
    const collectorSummary = await db`
      SELECT collector.id AS "collectorId", collector.username AS collector,
        COUNT(p.id)::INTEGER AS "paymentCount",
        COALESCE(SUM(p.importe), 0) AS "collectedAmount",
        COALESCE(SUM(p.importe) FILTER (WHERE p.id IS NOT NULL AND rp.pago_id IS NULL), 0) AS "unreportedAmount",
        COALESCE(SUM(p.importe) FILTER (WHERE rendition.estado = 'presentada'), 0) AS "awaitingConfirmationAmount",
        COALESCE(SUM(p.importe) FILTER (WHERE rendition.estado = 'recibida'), 0) AS "confirmedExpectedAmount"
      FROM usuarios collector
      LEFT JOIN recibos rec ON rec.creado_por = collector.id
      LEFT JOIN pagos p ON p.recibo_id = rec.id AND p.anio = ${year}
      LEFT JOIN rendicion_pagos rp ON rp.pago_id = p.id
      LEFT JOIN rendiciones rendition ON rendition.id = rp.rendicion_id
      WHERE (${collectorId ?? null}::uuid IS NULL OR collector.id = ${collectorId ?? null})
        AND (collector.role = 'cobrador' OR p.id IS NOT NULL)
      GROUP BY collector.id
      ORDER BY collector.username
    `;
    const receiptsConfirmed = await db`
      SELECT r.numero AS "renditionNumber", collector.username AS collector,
        r.importe_recibido AS "receivedAmount", r.diferencia AS difference,
        r.recibido_en AS "receivedAt"
      FROM rendiciones r
      JOIN usuarios collector ON collector.id = r.cobrador_id
      WHERE r.estado = 'recibida'
        AND EXTRACT(YEAR FROM r.recibido_en) = ${year}
        AND (${collectorId ?? null}::uuid IS NULL OR r.cobrador_id = ${collectorId ?? null})
      ORDER BY r.recibido_en DESC
    `;

    return NextResponse.json({
      year,
      details: details.map((row) => ({
        ...row,
        year: Number(row.year),
        period: Number(row.period),
        amount: String(row.amount),
      })),
      periodSummary: periodSummary.map((row) => ({
        ...row,
        period: Number(row.period),
        collectedAmount: String(row.collectedAmount),
        unreportedAmount: String(row.unreportedAmount),
        awaitingConfirmationAmount: String(row.awaitingConfirmationAmount),
        confirmedExpectedAmount: String(row.confirmedExpectedAmount),
      })),
      collectorSummary: collectorSummary.map((row) => ({
        ...row,
        collectedAmount: String(row.collectedAmount),
        unreportedAmount: String(row.unreportedAmount),
        awaitingConfirmationAmount: String(row.awaitingConfirmationAmount),
        confirmedExpectedAmount: String(row.confirmedExpectedAmount),
      })),
      receiptsConfirmed: receiptsConfirmed.map((row) => ({
        ...row,
        receivedAmount: String(row.receivedAmount),
        difference: String(row.difference),
      })),
    });
  } catch (error) {
    console.error("No se pudieron consultar los informes de cobranza:", error);
    return NextResponse.json({ error: "No se pudieron consultar los informes de cobranza." }, { status: 500 });
  }
}
