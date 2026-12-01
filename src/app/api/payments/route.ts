import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { isDateOnly, isPaymentYear, paymentPeriods } from "@/lib/payments";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const authorization = await authorize(request, ["administrador", "secretaria", "cobrador"]);
  if (!authorization.authorized) return authorization.response;

  const memberId = request.nextUrl.searchParams.get("memberId") ?? "";
  const year = Number(request.nextUrl.searchParams.get("year"));
  if (!uuidPattern.test(memberId) || !isPaymentYear(year)) {
    return NextResponse.json({ error: "Seleccioná un socio y un año válidos." }, { status: 400 });
  }

  try {
    const db = getDb();
    const members = await db`
      SELECT id, numero_socio AS "numeroSocio", apellido, nombre, dni,
        localidad, telefono, domicilio
      FROM socios WHERE id = ${memberId} LIMIT 1
    `;
    if (!members.length) return NextResponse.json({ error: "No se encontró el socio." }, { status: 404 });

    const fees = await db`SELECT importe AS amount FROM cuotas_anuales WHERE anio = ${year} LIMIT 1`;
    const payments = await db`
      SELECT periodo AS period, importe AS amount, fecha_pago AS "paymentDate",
        recibo_id AS "receiptId"
      FROM pagos WHERE socio_id = ${memberId} AND anio = ${year}
      ORDER BY periodo
    `;
    const history = await db`
      SELECT p.anio AS year, p.periodo AS period, p.importe AS amount,
        p.fecha_pago AS "paymentDate", p.recibo_id AS "receiptId",
        r.numero AS "receiptNumber"
      FROM pagos p JOIN recibos r ON r.id = p.recibo_id
      WHERE p.socio_id = ${memberId}
      ORDER BY p.anio DESC, p.periodo
    `;
    const paidByPeriod = new Map(payments.map((payment) => [Number(payment.period), payment]));
    const amount = fees[0] ? String(fees[0].amount) : null;
    const periods = paymentPeriods.map(({ number, label }) => {
      const payment = paidByPeriod.get(number);
      return {
        number,
        label,
        status: payment ? "pagado" : "pendiente",
        amount: payment ? String(payment.amount) : amount,
        paymentDate: payment?.paymentDate ?? null,
        receiptId: payment?.receiptId ?? null,
      };
    });
    const totalPaid = history.reduce((total, payment) => total + Number(payment.amount), 0);
    return NextResponse.json({
      member: members[0],
      year,
      bimonthlyAmount: amount,
      periods,
      history,
      totalPaid: totalPaid.toFixed(2),
    });
  } catch (error) {
    console.error("No se pudo consultar la cuenta de pagos:", error);
    return NextResponse.json({ error: "No se pudo consultar la cuenta de pagos." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authorization = await authorize(request, ["administrador", "secretaria", "cobrador"]);
  if (!authorization.authorized) return authorization.response;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body) ||
    Object.keys(body).some((field) => !["memberId", "year", "periods", "paymentDate"].includes(field))) {
    return NextResponse.json({ error: "Los datos del pago no son válidos." }, { status: 400 });
  }
  const memberId = typeof body.memberId === "string" ? body.memberId : "";
  const year = Number(body.year);
  const selectedPeriods: unknown[] = Array.isArray(body.periods) ? body.periods : [];
  const paymentDate = body.paymentDate;
  if (!uuidPattern.test(memberId) || !isPaymentYear(year) || !isDateOnly(paymentDate) ||
    !selectedPeriods.length ||
    selectedPeriods.some((period) => !Number.isInteger(period) || Number(period) < 1 || Number(period) > 6) ||
    new Set(selectedPeriods).size !== selectedPeriods.length) {
    return NextResponse.json({ error: "Elegí un año, una fecha y al menos un período válido." }, { status: 400 });
  }

  const periods = selectedPeriods as number[];
  const receiptId = randomUUID();
  try {
    const db = getDb();
    const members = await db`
      SELECT id FROM socios WHERE id = ${memberId} LIMIT 1
    `;
    if (!members.length) return NextResponse.json({ error: "No se encontró el socio." }, { status: 404 });
    const fees = await db`SELECT importe FROM cuotas_anuales WHERE anio = ${year} LIMIT 1`;
    if (!fees.length) {
      return NextResponse.json({ error: `Todavía no se configuró el importe de la cuota para ${year}.` }, { status: 409 });
    }
    const periodParameters = periods.map((_, index) => `$${index + 3}`).join(", ");
    const existing = await db.query(
      `SELECT periodo FROM pagos
       WHERE socio_id = $1 AND anio = $2 AND periodo IN (${periodParameters})`,
      [memberId, year, ...periods],
    );
    if (existing.length) {
      return NextResponse.json({
        error: "Uno o más períodos seleccionados ya figuran pagados. Actualizá la consulta antes de continuar.",
      }, { status: 409 });
    }

    const queries = [
      db`SELECT pg_advisory_xact_lock(8942, ${year})`,
      db`SELECT anio FROM cuotas_anuales WHERE anio = ${year} FOR UPDATE`,
      db`
        INSERT INTO recibos
          (id, socio_id, anio, fecha_pago, importe_bimestre, numero_socio, dni, nombre_socio, telefono, creado_por)
        SELECT ${receiptId}, id, ${year}, ${paymentDate}, importe, numero_socio, dni,
          COALESCE(NULLIF(BTRIM(CONCAT_WS(', ', apellido, nombre)), ''), 'Sin nombre cargado'),
          COALESCE(telefono, ''),
          ${authorization.user.id}
        FROM socios CROSS JOIN cuotas_anuales
        WHERE socios.id = ${memberId} AND cuotas_anuales.anio = ${year}
      `,
      ...periods.map((period) => db`
        INSERT INTO pagos (socio_id, anio, periodo, importe, fecha_pago, recibo_id)
        SELECT ${memberId}, ${year}, ${period}, importe, ${paymentDate}, ${receiptId}
        FROM cuotas_anuales WHERE anio = ${year}
      `),
      db`
        INSERT INTO recibo_periodos (recibo_id, periodo, estado, fecha_pago, importe)
        SELECT ${receiptId}, periodos.periodo,
          CASE WHEN pagos.id IS NULL THEN 'pendiente' ELSE 'pagado' END,
          pagos.fecha_pago, COALESCE(pagos.importe, cuotas_anuales.importe)
        FROM generate_series(1, 6) AS periodos(periodo)
        JOIN cuotas_anuales ON cuotas_anuales.anio = ${year}
        LEFT JOIN pagos ON pagos.socio_id = ${memberId}
          AND pagos.anio = ${year} AND pagos.periodo = periodos.periodo
      `,
    ];
    await db.transaction(queries);

    const headers = await db`
      SELECT r.id, r.numero AS number, r.anio AS year, r.fecha_pago AS "paymentDate",
        r.importe_bimestre AS "bimonthlyAmount", r.numero_socio AS "memberNumber",
        r.dni, r.nombre_socio AS "memberName", r.telefono AS "memberPhone",
        COALESCE((SELECT SUM(p.importe)::text FROM pagos p WHERE p.recibo_id = r.id), '0') AS "totalReceived"
      FROM recibos r WHERE r.id = ${receiptId} LIMIT 1
    `;
    const receiptPeriods = await db`
      SELECT periodo AS number, estado AS status, importe AS amount, fecha_pago AS "paymentDate"
      FROM recibo_periodos WHERE recibo_id = ${receiptId} ORDER BY periodo
    `;
    if (!headers.length || receiptPeriods.length !== 6) {
      throw new Error("El pago se guardó, pero no se pudo recuperar el recibo completo.");
    }
    return NextResponse.json({
      receipt: {
        id: headers[0].id,
        number: String(headers[0].number),
        year: Number(headers[0].year),
        paymentDate: headers[0].paymentDate,
        bimonthlyAmount: String(headers[0].bimonthlyAmount),
        totalReceived: String(headers[0].totalReceived),
        member: {
          memberNumber: Number(headers[0].memberNumber),
          dni: String(headers[0].dni),
          name: String(headers[0].memberName),
          phone: String(headers[0].memberPhone),
        },
        periods: receiptPeriods.map((period) => ({
          number: Number(period.number),
          label: paymentPeriods[Number(period.number) - 1].label,
          status: period.status,
          amount: String(period.amount),
          paymentDate: period.paymentDate,
        })),
      },
    });
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? error.code : null;
    if (code === "23505") {
      return NextResponse.json({
        error: "Otro cobro registró uno de esos períodos al mismo tiempo. Actualizá la consulta y revisá los estados.",
      }, { status: 409 });
    }
    console.error("No se pudo registrar el pago:", error);
    return NextResponse.json({ error: "No se pudo registrar el pago." }, { status: 500 });
  }
}
