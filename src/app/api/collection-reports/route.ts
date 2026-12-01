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
      ORDER BY s.numero_socio, p.periodo
    `;
    const periodSummary = await db`
      SELECT p.periodo AS period, COUNT(*)::INTEGER AS "paymentCount",
        COALESCE(SUM(p.importe), 0) AS "collectedAmount",
        COALESCE(SUM(p.importe) FILTER (WHERE rp.pago_id IS NULL), 0) AS "unreportedAmount",
        COALESCE(SUM(p.importe) FILTER (WHERE rendition.estado = 'presentada'), 0) AS "awaitingConfirmationAmount",
        0::numeric AS "confirmedNetAmount"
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
        0::numeric AS "confirmedNetAmount"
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
    const adjustedConfirmedAmounts = await db`
      WITH rendition_periods AS (
        SELECT rendition.id AS rendition_id, rendition.cobrador_id AS collector_id,
          p.anio AS year, p.periodo AS period, SUM(p.importe) AS expected_amount,
          MAX(CASE WHEN NULLIF(BTRIM(rendition.motivo_diferencia), '') IS NOT NULL
            THEN COALESCE(rendition.diferencia, 0) ELSE 0 END) AS difference
        FROM rendiciones rendition
        JOIN rendicion_pagos rp ON rp.rendicion_id = rendition.id
        JOIN pagos p ON p.id = rp.pago_id
        WHERE rendition.estado = 'recibida'
        GROUP BY rendition.id, rendition.cobrador_id, p.anio, p.periodo
      ),
      period_shares AS (
        SELECT *, SUM(expected_amount) OVER (PARTITION BY rendition_id) AS rendition_expected_amount,
          ROW_NUMBER() OVER (PARTITION BY rendition_id ORDER BY year, period) AS adjustment_order
        FROM rendition_periods
      ),
      rounded_shares AS (
        SELECT *, ROUND(
          CASE WHEN rendition_expected_amount = 0 THEN 0
            ELSE difference * expected_amount / rendition_expected_amount END, 2
        ) AS difference_share
        FROM period_shares
      ),
      balanced_shares AS (
        SELECT *, SUM(difference_share) OVER (PARTITION BY rendition_id) AS allocated_difference
        FROM rounded_shares
      ),
      net_periods AS (
        SELECT rendition_id, collector_id, year, period,
          expected_amount + difference_share
            + CASE WHEN adjustment_order = 1 THEN difference - allocated_difference ELSE 0 END AS net_amount
        FROM balanced_shares
      )
      SELECT 'period' AS "groupType", year, period, NULL::uuid AS "collectorId",
        SUM(net_amount) AS "netAmount"
      FROM net_periods
      WHERE year = ${year}
        AND (${collectorId ?? null}::uuid IS NULL OR collector_id = ${collectorId ?? null}::uuid)
      GROUP BY year, period
      UNION ALL
      SELECT 'collector' AS "groupType", year, NULL::integer AS period, collector_id AS "collectorId",
        SUM(net_amount) AS "netAmount"
      FROM net_periods
      WHERE year = ${year}
        AND (${collectorId ?? null}::uuid IS NULL OR collector_id = ${collectorId ?? null}::uuid)
      GROUP BY year, collector_id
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
    const renditionDifferences = await db`
      SELECT r.numero AS "renditionNumber", collector.username AS collector,
        r.recibido_en AS "receivedAt", SUM(p.importe) AS "yearPaymentAmount",
        r.total_esperado AS "expectedAmount", r.importe_recibido AS "receivedAmount",
        r.diferencia AS difference, r.motivo_diferencia AS "differenceReason"
      FROM rendiciones r
      JOIN usuarios collector ON collector.id = r.cobrador_id
      JOIN rendicion_pagos rp ON rp.rendicion_id = r.id
      JOIN pagos p ON p.id = rp.pago_id
      WHERE r.estado = 'recibida' AND r.diferencia <> 0 AND p.anio = ${year}
        AND (${collectorId ?? null}::uuid IS NULL OR r.cobrador_id = ${collectorId ?? null})
      GROUP BY r.id, collector.username
      ORDER BY r.recibido_en DESC, r.numero DESC
    `;
    const confirmedByPeriod = new Map<number, string>();
    const confirmedByCollector = new Map<string, string>();
    for (const row of adjustedConfirmedAmounts) {
      if (row.groupType === "period") confirmedByPeriod.set(Number(row.period), String(row.netAmount));
      if (row.groupType === "collector" && row.collectorId) {
        confirmedByCollector.set(String(row.collectorId), String(row.netAmount));
      }
    }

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
        confirmedNetAmount: confirmedByPeriod.get(Number(row.period)) ?? "0",
      })),
      collectorSummary: collectorSummary.map((row) => ({
        ...row,
        collectedAmount: String(row.collectedAmount),
        unreportedAmount: String(row.unreportedAmount),
        awaitingConfirmationAmount: String(row.awaitingConfirmationAmount),
        confirmedNetAmount: confirmedByCollector.get(String(row.collectorId)) ?? "0",
      })),
      receiptsConfirmed: receiptsConfirmed.map((row) => ({
        ...row,
        receivedAmount: String(row.receivedAmount),
        difference: String(row.difference),
      })),
      renditionDifferences: renditionDifferences.map((row) => ({
        ...row,
        renditionNumber: String(row.renditionNumber),
        yearPaymentAmount: String(row.yearPaymentAmount),
        expectedAmount: String(row.expectedAmount),
        receivedAmount: String(row.receivedAmount),
        difference: String(row.difference),
      })),
    });
  } catch (error) {
    console.error("No se pudieron consultar los informes de cobranza:", error);
    return NextResponse.json({ error: "No se pudieron consultar los informes de cobranza." }, { status: 500 });
  }
}
