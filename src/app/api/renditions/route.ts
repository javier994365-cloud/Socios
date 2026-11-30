import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/auth";
import { getDb } from "@/lib/db";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const authorization = await authorize(request, ["administrador", "secretaria", "cobrador"]);
  if (!authorization.authorized) return authorization.response;

  const collectorFilter = request.nextUrl.searchParams.get("collectorId");
  if (collectorFilter && !uuidPattern.test(collectorFilter)) {
    return NextResponse.json({ error: "El Cobrador seleccionado no es válido." }, { status: 400 });
  }
  const canReview = authorization.user.role !== "cobrador";
  const collectorId = canReview ? collectorFilter : authorization.user.id;

  try {
    const db = getDb();
    const collectors = canReview
      ? await db`
          SELECT u.id, u.username, u.role,
            COALESCE((
              SELECT SUM(p.importe) FROM pagos p
              JOIN recibos rec ON rec.id = p.recibo_id
              LEFT JOIN rendicion_pagos rp ON rp.pago_id = p.id
              WHERE rec.creado_por = u.id AND rp.pago_id IS NULL
            ), 0) AS "unreportedAmount",
            COALESCE((
              SELECT SUM(r.total_esperado) FROM rendiciones r
              WHERE r.cobrador_id = u.id AND r.estado = 'presentada'
            ), 0) AS "awaitingConfirmationAmount",
            COALESCE((
              SELECT SUM(r.importe_recibido) FROM rendiciones r
              WHERE r.cobrador_id = u.id AND r.estado = 'recibida'
            ), 0) AS "receivedAmount",
            COALESCE((
              SELECT SUM(r.diferencia) FROM rendiciones r
              WHERE r.cobrador_id = u.id AND r.estado = 'recibida'
            ), 0) AS "differenceAmount"
          FROM usuarios u
          WHERE u.role = 'cobrador' OR u.id = ${authorization.user.id}
            OR EXISTS (SELECT 1 FROM recibos rec WHERE rec.creado_por = u.id)
          ORDER BY u.username
        `
      : await db`
          SELECT u.id, u.username, u.role,
            COALESCE((
              SELECT SUM(p.importe) FROM pagos p
              JOIN recibos rec ON rec.id = p.recibo_id
              LEFT JOIN rendicion_pagos rp ON rp.pago_id = p.id
              WHERE rec.creado_por = u.id AND rp.pago_id IS NULL
            ), 0) AS "unreportedAmount",
            COALESCE((
              SELECT SUM(r.total_esperado) FROM rendiciones r
              WHERE r.cobrador_id = u.id AND r.estado = 'presentada'
            ), 0) AS "awaitingConfirmationAmount",
            COALESCE((
              SELECT SUM(r.importe_recibido) FROM rendiciones r
              WHERE r.cobrador_id = u.id AND r.estado = 'recibida'
            ), 0) AS "receivedAmount",
            COALESCE((
              SELECT SUM(r.diferencia) FROM rendiciones r
              WHERE r.cobrador_id = u.id AND r.estado = 'recibida'
            ), 0) AS "differenceAmount"
          FROM usuarios u WHERE u.id = ${authorization.user.id}
        `;

    const unreportedPayments = authorization.user.role === "secretaria"
      ? []
      : await db`
          SELECT p.id, p.anio AS year, p.periodo AS period, p.importe AS amount,
            p.fecha_pago AS "paymentDate", rec.numero AS "receiptNumber",
            s.numero_socio AS "memberNumber", s.apellido, s.nombre, s.dni
          FROM pagos p
          JOIN recibos rec ON rec.id = p.recibo_id
          JOIN socios s ON s.id = p.socio_id
          LEFT JOIN rendicion_pagos rp ON rp.pago_id = p.id
          WHERE rec.creado_por = ${authorization.user.id} AND rp.pago_id IS NULL
          ORDER BY p.fecha_pago, s.apellido, s.nombre, p.anio, p.periodo
        `;

    const renditions = await db`
      SELECT r.id, r.numero AS number, r.estado AS status,
        r.total_esperado AS "expectedAmount", r.importe_recibido AS "receivedAmount",
        r.diferencia AS difference, r.motivo_diferencia AS "differenceReason",
        r.presentado_en AS "submittedAt", r.recibido_en AS "receivedAt",
        u.id AS "collectorId", u.username AS collector,
        receiver.username AS "receivedBy",
        COUNT(rp.pago_id)::INTEGER AS "paymentCount"
      FROM rendiciones r
      JOIN usuarios u ON u.id = r.cobrador_id
      LEFT JOIN usuarios receiver ON receiver.id = r.recibido_por
      LEFT JOIN rendicion_pagos rp ON rp.rendicion_id = r.id
      WHERE (${collectorId ?? null}::uuid IS NULL OR r.cobrador_id = ${collectorId ?? null})
        AND (${canReview} OR r.cobrador_id = ${authorization.user.id})
      GROUP BY r.id, u.id, receiver.username
      ORDER BY CASE WHEN r.estado = 'presentada' THEN 0 ELSE 1 END, r.presentado_en DESC
    `;

    return NextResponse.json({ collectors, unreportedPayments, renditions });
  } catch (error) {
    console.error("No se pudieron consultar las rendiciones:", error);
    return NextResponse.json({ error: "No se pudieron consultar las rendiciones." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authorization = await authorize(request, ["administrador", "cobrador"]);
  if (!authorization.authorized) return authorization.response;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body) ||
    Object.keys(body).some((field) => field !== "paymentIds")) {
    return NextResponse.json({ error: "Los datos de la rendición no son válidos." }, { status: 400 });
  }
  const paymentIds: unknown[] = Array.isArray(body.paymentIds) ? body.paymentIds : [];
  if (!paymentIds.length || paymentIds.length > 500 ||
    paymentIds.some((id) => typeof id !== "string" || !uuidPattern.test(id)) ||
    new Set(paymentIds).size !== paymentIds.length) {
    return NextResponse.json({ error: "Seleccioná entre 1 y 500 pagos válidos, sin repetirlos." }, { status: 400 });
  }

  const ids = paymentIds as string[];
  const renditionId = randomUUID();
  try {
    const db = getDb();
    const placeholders = ids.map((_, index) => `$${index + 1}`).join(", ");
    const selected = await db.query(
      `SELECT p.id, p.importe,
         SUM(p.importe) OVER () AS "expectedAmount"
       FROM pagos p
       JOIN recibos rec ON rec.id = p.recibo_id
       LEFT JOIN rendicion_pagos rp ON rp.pago_id = p.id
       WHERE p.id IN (${placeholders}) AND rec.creado_por = $${ids.length + 1}
         AND rp.pago_id IS NULL`,
      [...ids, authorization.user.id],
    );
    if (selected.length !== ids.length) {
      return NextResponse.json({
        error: "Algún pago ya fue rendido o no pertenece a tu cuenta. Actualizá la lista e intentá nuevamente.",
      }, { status: 409 });
    }

    const renditionNumber = await db.transaction([
      db`
        INSERT INTO rendiciones (id, cobrador_id, total_esperado)
        VALUES (${renditionId}, ${authorization.user.id}, ${selected[0].expectedAmount})
      `,
      db.query(
        `INSERT INTO rendicion_pagos (rendicion_id, pago_id)
         SELECT $1, p.id
         FROM pagos p JOIN recibos rec ON rec.id = p.recibo_id
         WHERE p.id IN (${ids.map((_, index) => `$${index + 2}`).join(", ")})
           AND rec.creado_por = $${ids.length + 2}`,
        [renditionId, ...ids, authorization.user.id],
      ),
      db`SELECT numero AS number FROM rendiciones WHERE id = ${renditionId}`,
    ]);

    return NextResponse.json({
      id: renditionId,
      number: String(renditionNumber[2][0]?.number ?? ""),
      expectedAmount: String(selected[0].expectedAmount),
    }, { status: 201 });
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? error.code : null;
    if (code === "23505") {
      return NextResponse.json({
        error: "Otro usuario ya incluyó uno de esos pagos en una rendición. Actualizá la lista antes de continuar.",
      }, { status: 409 });
    }
    console.error("No se pudo presentar la rendición:", error);
    return NextResponse.json({ error: "No se pudo presentar la rendición." }, { status: 500 });
  }
}
