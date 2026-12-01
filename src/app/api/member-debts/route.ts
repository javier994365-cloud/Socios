import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { isPaymentYear } from "@/lib/payments";

export async function GET(request: NextRequest) {
  const authorization = await authorize(request, ["administrador", "secretaria", "cobrador"]);
  if (!authorization.authorized) return authorization.response;

  const year = Number(request.nextUrl.searchParams.get("year"));
  if (!isPaymentYear(year)) {
    return NextResponse.json({ error: "Seleccioná un año válido." }, { status: 400 });
  }

  try {
    const rows = await getDb()`
      SELECT s.numero_socio AS "memberNumber", s.apellido, s.nombre, s.telefono,
        ARRAY_AGG(due.period_number ORDER BY due.period_number) AS "unpaidPeriods"
      FROM socios s
      CROSS JOIN generate_series(1, 6) AS due(period_number)
      LEFT JOIN pagos p ON p.socio_id = s.id
        AND p.anio = ${year} AND p.periodo = due.period_number
      WHERE s.fecha_baja IS NULL AND p.id IS NULL
      GROUP BY s.id
      ORDER BY s.numero_socio
    `;
    return NextResponse.json({
      year,
      debtors: rows.map((row) => ({
        memberNumber: Number(row.memberNumber),
        apellido: row.apellido,
        nombre: row.nombre,
        telefono: row.telefono,
        unpaidPeriods: row.unpaidPeriods.map(Number),
      })),
    });
  } catch (error) {
    console.error("No se pudo consultar el informe de cuotas adeudadas:", error);
    return NextResponse.json({ error: "No se pudo consultar el informe de cuotas adeudadas." }, { status: 500 });
  }
}
