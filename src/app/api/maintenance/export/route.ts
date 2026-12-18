import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  createMaintenanceBackup,
  maintenanceTableNames,
  type MaintenanceTableName,
} from "@/lib/maintenance";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const authorization = await authorize(request, ["administrador"]);
  if (!authorization.authorized) return authorization.response;

  try {
    const db = getDb();
    const data = {} as Record<MaintenanceTableName, Record<string, unknown>[]>;
    for (const tableName of maintenanceTableNames) {
      data[tableName] = await db.query(`SELECT * FROM ${tableName} ORDER BY 1`);
    }
    const backup = await createMaintenanceBackup(data);
    const date = new Date().toISOString().slice(0, 10);
    return new NextResponse(new Uint8Array(backup), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="respaldo-socios-${date}.zip"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("No se pudo crear el respaldo:", error);
    return NextResponse.json({ error: "No se pudo crear el respaldo completo." }, { status: 500 });
  }
}
