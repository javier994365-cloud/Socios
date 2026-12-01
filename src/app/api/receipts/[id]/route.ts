import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { paymentPeriods } from "@/lib/payments";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const authorization = await authorize(request, ["administrador", "secretaria", "cobrador"]);
  if (!authorization.authorized) return authorization.response;
  const { id } = await context.params;
  if (!uuidPattern.test(id)) return NextResponse.json({ error: "El recibo solicitado no es válido." }, { status: 400 });

  try {
    const headers = await getDb()`
      SELECT r.id, r.numero AS number, r.anio AS year, r.fecha_pago AS "paymentDate",
        r.importe_bimestre AS "bimonthlyAmount", r.numero_socio AS "memberNumber",
        r.dni, r.nombre_socio AS "memberName", r.telefono AS "memberPhone",
        COALESCE((SELECT SUM(p.importe)::text FROM pagos p WHERE p.recibo_id = r.id), '0') AS "totalReceived"
      FROM recibos r WHERE r.id = ${id} LIMIT 1
    `;
    if (!headers.length) return NextResponse.json({ error: "No se encontró el recibo." }, { status: 404 });
    const rows = await getDb()`
      SELECT periodo AS number, estado AS status, importe AS amount, fecha_pago AS "paymentDate"
      FROM recibo_periodos WHERE recibo_id = ${id} ORDER BY periodo
    `;
    if (rows.length !== 6) {
      console.error(`El recibo ${id} no tiene sus seis períodos registrados.`);
      return NextResponse.json({ error: "El recibo está incompleto y no se puede descargar." }, { status: 500 });
    }
    const header = headers[0];
    return NextResponse.json({
      id: header.id,
      number: String(header.number),
      year: Number(header.year),
      paymentDate: header.paymentDate,
      bimonthlyAmount: String(header.bimonthlyAmount),
      totalReceived: String(header.totalReceived),
      member: {
        memberNumber: Number(header.memberNumber),
        dni: String(header.dni),
        name: String(header.memberName),
        phone: String(header.memberPhone),
      },
      periods: rows.map((period) => ({
        number: Number(period.number),
        label: paymentPeriods[Number(period.number) - 1].label,
        status: period.status,
        amount: String(period.amount),
        paymentDate: period.paymentDate,
      })),
    });
  } catch (error) {
    console.error("No se pudo consultar el recibo:", error);
    return NextResponse.json({ error: "No se pudo consultar el recibo." }, { status: 500 });
  }
}
