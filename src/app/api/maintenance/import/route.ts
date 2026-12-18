import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import type { NeonQueryPromise } from "@neondatabase/serverless";
import { authorize } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  maintenanceTables,
  maintenanceTableNames,
  readMaintenanceBackup,
  validateMaintenanceRow,
  type MaintenanceError,
  type MaintenanceTableName,
  type ParsedMaintenanceBackup,
} from "@/lib/maintenance";

export const runtime = "nodejs";

const maxFileSize = 64 * 1024 * 1024;
const maxChunks = 32;

type ExistingData = {
  sets: Record<MaintenanceTableName, Set<string>>;
  receiptSocio: Map<string, string>;
};

type TableReport = {
  name: MaintenanceTableName;
  label: string;
  total: number;
  newCount: number;
  existingCount: number;
  duplicateCount: number;
  invalidCount: number;
  insertedCount?: number;
};

type ImportReport = {
  manifest: {
    formatVersion: number;
    schemaVersion: number;
    createdAt: string;
  };
  tables: TableReport[];
  errors: MaintenanceError[];
  canConfirm: boolean;
};

type ReportResult = {
  report: ImportReport;
  newRows: Record<MaintenanceTableName, Record<string, unknown>[]>;
};

function rowNumber(row: Record<string, unknown>) {
  return Number(row.__maintenanceRow ?? 0);
}

function idKey(id: unknown) {
  return `id:${String(id ?? "").toLowerCase()}`;
}

function identityKeys(tableName: MaintenanceTableName, row: Record<string, unknown>) {
  const keys = row.id ? [idKey(row.id)] : [];
  if (tableName === "socios") {
    keys.push(`numero_socio:${String(row.numero_socio ?? "")}`, `dni:${String(row.dni ?? "").trim()}`);
  }
  if (tableName === "usuarios") keys.push(`username:${String(row.username ?? "").trim().toLowerCase()}`);
  if (tableName === "cuotas_anuales") keys.push(`anio:${String(row.anio ?? "")}`);
  if (tableName === "pagos") {
    keys.push(`payment:${String(row.socio_id ?? "").toLowerCase()}:${String(row.anio ?? "")}:${String(row.periodo ?? "")}`);
  }
  if (tableName === "recibo_periodos") {
    keys.push(`receipt_period:${String(row.recibo_id ?? "").toLowerCase()}:${String(row.periodo ?? "")}`);
  }
  if (tableName === "rendicion_pagos") {
    keys.push(`rendition_payment:${String(row.rendicion_id ?? "").toLowerCase()}:${String(row.pago_id ?? "").toLowerCase()}`);
  }
  return keys;
}

async function loadExistingData(): Promise<ExistingData> {
  const db = getDb();
  const [socios, usuarios, cuotas, recibos, pagos, periodos, rendiciones, rendicionPagos] =
    await Promise.all([
      db`SELECT id, numero_socio AS "numero_socio", dni FROM socios`,
      db`SELECT id, username FROM usuarios`,
      db`SELECT anio FROM cuotas_anuales`,
      db`SELECT id, socio_id AS "socio_id" FROM recibos`,
      db`SELECT id, socio_id AS "socio_id", anio, periodo FROM pagos`,
      db`SELECT recibo_id AS "recibo_id", periodo FROM recibo_periodos`,
      db`SELECT id FROM rendiciones`,
      db`SELECT rendicion_id AS "rendicion_id", pago_id AS "pago_id" FROM rendicion_pagos`,
    ]);

  const sets = {} as Record<MaintenanceTableName, Set<string>>;
  for (const tableName of maintenanceTableNames) sets[tableName] = new Set<string>();
  socios.forEach((row) => {
    sets.socios.add(idKey(row.id));
    sets.socios.add(`numero_socio:${String(row.numero_socio ?? "")}`);
    sets.socios.add(`dni:${String(row.dni ?? "").trim()}`);
  });
  usuarios.forEach((row) => {
    sets.usuarios.add(idKey(row.id));
    sets.usuarios.add(`username:${String(row.username ?? "").trim().toLowerCase()}`);
  });
  cuotas.forEach((row) => sets.cuotas_anuales.add(`anio:${String(row.anio ?? "")}`));
  recibos.forEach((row) => sets.recibos.add(idKey(row.id)));
  pagos.forEach((row) => {
    sets.pagos.add(idKey(row.id));
    sets.pagos.add(`payment:${String(row.socio_id ?? "").toLowerCase()}:${String(row.anio ?? "")}:${String(row.periodo ?? "")}`);
  });
  periodos.forEach((row) => {
    sets.recibo_periodos.add(`receipt_period:${String(row.recibo_id ?? "").toLowerCase()}:${String(row.periodo ?? "")}`);
  });
  rendiciones.forEach((row) => sets.rendiciones.add(idKey(row.id)));
  rendicionPagos.forEach((row) => {
    sets.rendicion_pagos.add(`rendition_payment:${String(row.rendicion_id ?? "").toLowerCase()}:${String(row.pago_id ?? "").toLowerCase()}`);
  });

  const receiptSocio = new Map<string, string>();
  recibos.forEach((row) => receiptSocio.set(String(row.id).toLowerCase(), String(row.socio_id).toLowerCase()));
  return { sets, receiptSocio };
}

function addError(
  errors: MaintenanceError[],
  errorRows: Set<string>,
  tableName: MaintenanceTableName,
  row: Record<string, unknown>,
  message: string,
) {
  const number = rowNumber(row);
  errors.push({ table: tableName, row: number, message });
  errorRows.add(`${tableName}:${number}`);
}

function filterValidRows(
  rows: Record<string, unknown>[],
  tableName: MaintenanceTableName,
  errorRows: Set<string>,
) {
  return rows.filter((row) => !errorRows.has(`${tableName}:${rowNumber(row)}`));
}

async function buildImportReport(parsed: ParsedMaintenanceBackup): Promise<ReportResult> {
  const existing = await loadExistingData();
  const errors = [...parsed.errors];
  const errorRows = new Set<string>();
  parsed.errors.forEach((error) => {
    if (error.table && error.row) errorRows.add(`${error.table}:${error.row}`);
  });

  const validRows = {} as Record<MaintenanceTableName, Record<string, unknown>[]>;
  for (const tableName of maintenanceTableNames) {
    validRows[tableName] = parsed.tables[tableName].filter((row) => {
      const validationErrors = validateMaintenanceRow(tableName, row);
      validationErrors.forEach((message) => addError(errors, errorRows, tableName, row, message));
      return validationErrors.length === 0;
    });
  }

  const knownSocios = new Set(existing.sets.socios);
  const knownUsers = new Set(existing.sets.usuarios);
  const knownPayments = new Set(existing.sets.pagos);
  const knownRenditions = new Set(existing.sets.rendiciones);
  const knownReceipts = new Set(existing.sets.recibos);
  const receiptSocio = new Map(existing.receiptSocio);

  validRows.socios.forEach((row) => identityKeys("socios", row).forEach((key) => knownSocios.add(key)));
  validRows.usuarios.forEach((row) => identityKeys("usuarios", row).forEach((key) => knownUsers.add(key)));

  validRows.recibos.forEach((row) => {
    if (!knownSocios.has(idKey(row.socio_id))) {
      addError(errors, errorRows, "recibos", row, `El socio ${String(row.socio_id)} no existe.`);
    }
    if (!knownUsers.has(idKey(row.creado_por))) {
      addError(errors, errorRows, "recibos", row, `El usuario creador ${String(row.creado_por)} no existe.`);
    }
  });
  validRows.recibos = filterValidRows(validRows.recibos, "recibos", errorRows);
  validRows.recibos.forEach((row) => {
    knownReceipts.add(idKey(row.id));
    receiptSocio.set(String(row.id).toLowerCase(), String(row.socio_id).toLowerCase());
  });

  validRows.pagos.forEach((row) => {
    if (!knownSocios.has(idKey(row.socio_id))) {
      addError(errors, errorRows, "pagos", row, `El socio ${String(row.socio_id)} no existe.`);
    }
    const receiptId = String(row.recibo_id ?? "").toLowerCase();
    if (!knownReceipts.has(idKey(row.recibo_id))) {
      addError(errors, errorRows, "pagos", row, `El recibo ${String(row.recibo_id)} no existe.`);
    } else if (receiptSocio.get(receiptId) !== String(row.socio_id).toLowerCase()) {
      addError(errors, errorRows, "pagos", row, "El recibo no pertenece al socio indicado.");
    }
  });
  validRows.pagos = filterValidRows(validRows.pagos, "pagos", errorRows);
  validRows.pagos.forEach((row) => identityKeys("pagos", row).forEach((key) => knownPayments.add(key)));

  validRows.recibo_periodos.forEach((row) => {
    if (!knownReceipts.has(idKey(row.recibo_id))) {
      addError(errors, errorRows, "recibo_periodos", row, `El recibo ${String(row.recibo_id)} no existe.`);
    }
  });
  validRows.recibo_periodos = filterValidRows(validRows.recibo_periodos, "recibo_periodos", errorRows);

  validRows.rendiciones.forEach((row) => {
    if (!knownUsers.has(idKey(row.cobrador_id))) {
      addError(errors, errorRows, "rendiciones", row, `El cobrador ${String(row.cobrador_id)} no existe.`);
    }
    if (row.recibido_por && !knownUsers.has(idKey(row.recibido_por))) {
      addError(errors, errorRows, "rendiciones", row, `El usuario receptor ${String(row.recibido_por)} no existe.`);
    }
  });
  validRows.rendiciones = filterValidRows(validRows.rendiciones, "rendiciones", errorRows);
  validRows.rendiciones.forEach((row) => knownRenditions.add(idKey(row.id)));

  validRows.rendicion_pagos.forEach((row) => {
    if (!knownRenditions.has(idKey(row.rendicion_id))) {
      addError(errors, errorRows, "rendicion_pagos", row, `La rendición ${String(row.rendicion_id)} no existe.`);
    }
    if (!knownPayments.has(idKey(row.pago_id))) {
      addError(errors, errorRows, "rendicion_pagos", row, `El pago ${String(row.pago_id)} no existe.`);
    }
  });
  validRows.rendicion_pagos = filterValidRows(validRows.rendicion_pagos, "rendicion_pagos", errorRows);

  const newRows = {} as Record<MaintenanceTableName, Record<string, unknown>[]>;
  const tables: TableReport[] = [];
  for (const tableName of maintenanceTableNames) {
    const seen = new Set<string>();
    let existingCount = 0;
    let duplicateCount = 0;
    const candidates: Record<string, unknown>[] = [];
    for (const row of validRows[tableName]) {
      const keys = identityKeys(tableName, row);
      if (keys.some((key) => seen.has(key))) {
        duplicateCount += 1;
        continue;
      }
      keys.forEach((key) => seen.add(key));
      if (keys.some((key) => existing.sets[tableName].has(key))) {
        existingCount += 1;
      } else {
        candidates.push(row);
      }
    }
    newRows[tableName] = candidates;
    const manifestTable = parsed.manifest.tables.find((entry) => entry.name === tableName);
    const invalidCount = [...errorRows].filter((key) => key.startsWith(`${tableName}:`)).length;
    tables.push({
      name: tableName,
      label: maintenanceTables[tableName].label,
      total: manifestTable?.rowCount ?? 0,
      newCount: candidates.length,
      existingCount,
      duplicateCount,
      invalidCount,
    });
  }

  return {
    report: {
      manifest: {
        formatVersion: parsed.manifest.formatVersion,
        schemaVersion: parsed.manifest.schemaVersion,
        createdAt: parsed.manifest.createdAt,
      },
      tables,
      errors,
      canConfirm: errors.length === 0,
    },
    newRows,
  };
}

function insertQuery(
  db: ReturnType<typeof getDb>,
  tableName: MaintenanceTableName,
  rows: Record<string, unknown>[],
): NeonQueryPromise<false, false, Record<string, unknown>[]> {
  const columns = maintenanceTables[tableName].columns.map((columnDefinition) => columnDefinition.name);
  const values: unknown[] = [];
  const placeholders = rows.map((row) => `(${columns.map((name) => {
    values.push(row[name] ?? null);
    return `$${values.length}`;
  }).join(", ")})`);
  const overriding = tableName === "recibos" || tableName === "rendiciones"
    ? " OVERRIDING SYSTEM VALUE"
    : "";
  return db.query(
    `INSERT INTO ${tableName} (${columns.join(", ")})
     VALUES ${placeholders.join(", ")}${overriding}
     ON CONFLICT DO NOTHING RETURNING 1`,
    values,
  );
}

async function confirmImport(newRows: Record<MaintenanceTableName, Record<string, unknown>[]>) {
  const db = getDb();
  const queries: NeonQueryPromise<false, false, Record<string, unknown>[]>[] = [];
  const queryIndexes = {} as Record<MaintenanceTableName, number>;
  for (const tableName of maintenanceTableNames) {
    if (!newRows[tableName].length) continue;
    queryIndexes[tableName] = queries.length;
    queries.push(insertQuery(db, tableName, newRows[tableName]));
  }
  if (newRows.recibos.length) {
    queries.push(db.query(
      `SELECT setval(pg_get_serial_sequence('recibos', 'numero'),
       GREATEST(COALESCE(MAX(numero), 1), 1), MAX(numero) IS NOT NULL)
       FROM recibos`,
      [],
    ));
  }
  if (newRows.rendiciones.length) {
    queries.push(db.query(
      `SELECT setval(pg_get_serial_sequence('rendiciones', 'numero'),
       GREATEST(COALESCE(MAX(numero), 1), 1), MAX(numero) IS NOT NULL)
       FROM rendiciones`,
      [],
    ));
  }
  if (!queries.length) {
    const inserted = {} as Record<MaintenanceTableName, number>;
    for (const tableName of maintenanceTableNames) inserted[tableName] = 0;
    return inserted;
  }
  const results = await db.transaction(queries);
  const inserted = {} as Record<MaintenanceTableName, number>;
  for (const tableName of maintenanceTableNames) {
    const index = queryIndexes[tableName];
    inserted[tableName] = index === undefined ? 0 : results[index]?.length ?? 0;
  }
  return inserted;
}

async function ensureUploadTables() {
  const db = getDb();
  await db.transaction([
    db`
      CREATE TABLE IF NOT EXISTS maintenance_uploads (
        id UUID PRIMARY KEY,
        created_by UUID NOT NULL REFERENCES usuarios(id),
        file_name TEXT NOT NULL,
        file_size BIGINT NOT NULL CHECK (file_size > 0),
        chunk_count INTEGER NOT NULL CHECK (chunk_count > 0),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `,
    db`
      CREATE TABLE IF NOT EXISTS maintenance_upload_chunks (
        upload_id UUID NOT NULL REFERENCES maintenance_uploads(id) ON DELETE CASCADE,
        chunk_index INTEGER NOT NULL CHECK (chunk_index >= 0),
        data BYTEA NOT NULL,
        PRIMARY KEY (upload_id, chunk_index)
      )
    `,
  ]);
}

async function getUploadBuffer(uploadId: string, userId: string) {
  const db = getDb();
  const uploads = await db`
    SELECT file_size AS "fileSize", chunk_count AS "chunkCount"
    FROM maintenance_uploads
    WHERE id = ${uploadId} AND created_by = ${userId}
    LIMIT 1
  `;
  if (!uploads.length) throw new Error("La carga temporal no existe o expiró.");
  const chunks = await db`
    SELECT chunk_index AS "chunkIndex", encode(data, 'hex') AS "hexData"
    FROM maintenance_upload_chunks
    WHERE upload_id = ${uploadId}
    ORDER BY chunk_index
  `;
  const chunkCount = Number(uploads[0].chunkCount);
  if (chunks.length !== chunkCount) {
    throw new Error("La carga temporal está incompleta.");
  }
  const parts = chunks.map((chunk) => {
    if (Number(chunk.chunkIndex) < 0 || Number(chunk.chunkIndex) >= chunkCount) {
      throw new Error("La carga temporal contiene índices inválidos.");
    }
    return Buffer.from(String(chunk.hexData), "hex");
  });
  const buffer = Buffer.concat(parts);
  if (buffer.length !== Number(uploads[0].fileSize)) {
    throw new Error("El tamaño de la carga temporal no coincide.");
  }
  return buffer;
}

export async function POST(request: NextRequest) {
  const authorization = await authorize(request, ["administrador"]);
  if (!authorization.authorized) return authorization.response;

  const formData = await request.formData();
  const action = formData.get("action");
  if (action !== "start" && action !== "chunk" && action !== "preview" && action !== "confirm") {
    return NextResponse.json({ error: "La acción de mantenimiento no es válida." }, { status: 400 });
  }

  if (action === "start") {
    const fileName = String(formData.get("fileName") ?? "").trim();
    const fileSize = Number(formData.get("fileSize"));
    const chunkCount = Number(formData.get("chunkCount"));
    if (!fileName || !Number.isInteger(fileSize) || fileSize < 1 || fileSize > maxFileSize ||
      !Number.isInteger(chunkCount) || chunkCount < 1 || chunkCount > maxChunks) {
      return NextResponse.json({ error: "Los datos de la carga no son válidos." }, { status: 400 });
    }
    try {
      await ensureUploadTables();
      const db = getDb();
      const uploadId = randomUUID();
      await db.transaction([
        db`
          DELETE FROM maintenance_uploads
          WHERE created_by = ${authorization.user.id}
            AND created_at < NOW() - INTERVAL '1 hour'
        `,
        db`
          INSERT INTO maintenance_uploads (id, created_by, file_name, file_size, chunk_count)
          VALUES (${uploadId}, ${authorization.user.id}, ${fileName}, ${fileSize}, ${chunkCount})
        `,
      ]);
      return NextResponse.json({ uploadId });
    } catch (error) {
      console.error("No se pudo iniciar la carga del respaldo:", error);
      return NextResponse.json({ error: "No se pudo iniciar la carga del respaldo." }, { status: 500 });
    }
  }

  if (action === "chunk") {
    const uploadId = String(formData.get("uploadId") ?? "");
    const chunkIndex = Number(formData.get("chunkIndex"));
    const chunk = formData.get("chunk");
    if (!uploadId || !Number.isInteger(chunkIndex) || chunkIndex < 0 || !(chunk instanceof File)) {
      return NextResponse.json({ error: "El fragmento de carga no es válido." }, { status: 400 });
    }
    try {
      const db = getDb();
      const uploads = await db`
        SELECT chunk_count AS "chunkCount"
        FROM maintenance_uploads
        WHERE id = ${uploadId} AND created_by = ${authorization.user.id}
        LIMIT 1
      `;
      if (!uploads.length || chunkIndex >= Number(uploads[0].chunkCount)) {
        return NextResponse.json({ error: "La carga temporal no existe o expiró." }, { status: 404 });
      }
      const chunkBuffer = Buffer.from(await chunk.arrayBuffer());
      await db.query(
        `INSERT INTO maintenance_upload_chunks (upload_id, chunk_index, data)
         VALUES ($1, $2, decode($3, 'hex'))
         ON CONFLICT (upload_id, chunk_index)
         DO UPDATE SET data = EXCLUDED.data`,
        [uploadId, chunkIndex, chunkBuffer.toString("hex")],
      );
      return NextResponse.json({ uploaded: chunkIndex + 1 });
    } catch (error) {
      console.error("No se pudo guardar el fragmento:", error);
      return NextResponse.json({ error: "No se pudo guardar el fragmento." }, { status: 500 });
    }
  }

  const uploadId = String(formData.get("uploadId") ?? "");
  if (!uploadId) {
    return NextResponse.json({ error: "Falta el identificador de la carga temporal." }, { status: 400 });
  }
  let parsed: ParsedMaintenanceBackup;
  try {
    parsed = await readMaintenanceBackup(await getUploadBuffer(uploadId, authorization.user.id));
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo leer el respaldo.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  let result: ReportResult;
  try {
    result = await buildImportReport(parsed);
  } catch (error) {
    console.error("No se pudo controlar el respaldo:", error);
    return NextResponse.json({ error: "No se pudo controlar el respaldo contra la base actual." }, { status: 500 });
  }

  if (action === "preview") {
    return NextResponse.json({ mode: "preview", report: result.report });
  }
  if (!result.report.canConfirm) {
    return NextResponse.json({
      error: "El respaldo tiene errores bloqueantes.",
      mode: "confirm",
      report: result.report,
    }, { status: 400 });
  }

  try {
    const inserted = await confirmImport(result.newRows);
    const tables = result.report.tables.map((table) => ({
      ...table,
      insertedCount: inserted[table.name],
    }));
    let cleanupWarning = "";
    try {
      await getDb()`DELETE FROM maintenance_uploads WHERE id = ${uploadId} AND created_by = ${authorization.user.id}`;
    } catch (cleanupError) {
      console.error("No se pudo eliminar la carga temporal:", cleanupError);
      cleanupWarning = "La importación terminó, pero no se pudo eliminar la carga temporal.";
    }
    return NextResponse.json({
      mode: "confirm",
      report: { ...result.report, tables },
      insertedCount: Object.values(inserted).reduce((total, count) => total + count, 0),
      cleanupWarning,
    });
  } catch (error) {
    console.error("No se pudo confirmar la importación:", error);
    return NextResponse.json({
      error: "No se pudo confirmar la importación. La base no recibió cambios parciales.",
    }, { status: 409 });
  }
}
