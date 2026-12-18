import "server-only";
import { createHash } from "node:crypto";
import ExcelJS from "exceljs";
import JSZip from "jszip";

export const maintenanceFormatVersion = 1;
export const maintenanceSchemaVersion = 1;

export const maintenanceTableNames = [
  "socios",
  "usuarios",
  "cuotas_anuales",
  "recibos",
  "pagos",
  "recibo_periodos",
  "rendiciones",
  "rendicion_pagos",
] as const;

export type MaintenanceTableName = (typeof maintenanceTableNames)[number];
export type MaintenanceValueType = "text" | "number" | "date" | "timestamp" | "boolean" | "uuid";

export type MaintenanceColumn = {
  name: string;
  type: MaintenanceValueType;
  required: boolean;
};

export type MaintenanceTableDefinition = {
  label: string;
  columns: MaintenanceColumn[];
};

export type MaintenanceManifest = {
  formatVersion: number;
  schemaVersion: number;
  createdAt: string;
  tables: {
    name: MaintenanceTableName;
    file: string;
    rowCount: number;
    columns: string[];
    sha256: string;
  }[];
};

export type MaintenanceError = {
  table?: MaintenanceTableName;
  row?: number;
  message: string;
};

export type ParsedMaintenanceBackup = {
  manifest: MaintenanceManifest;
  tables: Record<MaintenanceTableName, Record<string, unknown>[]>;
  errors: MaintenanceError[];
};

const column = (name: string, type: MaintenanceValueType, required = false): MaintenanceColumn =>
  ({ name, type, required });

export const maintenanceTables: Record<MaintenanceTableName, MaintenanceTableDefinition> = {
  socios: {
    label: "Socios",
    columns: [
      column("id", "uuid", true), column("numero_socio", "number", true),
      column("numero_legajo", "text"), column("numero_acta", "text"),
      column("apellido", "text"), column("nombre", "text"), column("dni", "text", true),
      column("sexo", "text"), column("fecha_nacimiento", "date"),
      column("tipo_socio", "text"), column("domicilio", "text"), column("localidad", "text"),
      column("telefono", "text"), column("fecha_alta", "date"), column("fecha_baja", "date"),
      column("motivo_baja", "text"), column("creado_en", "timestamp", true),
      column("actualizado_en", "timestamp", true),
    ],
  },
  usuarios: {
    label: "Usuarios",
    columns: [
      column("id", "uuid", true), column("username", "text", true),
      column("password_hash", "text", true), column("must_change_password", "boolean", true),
      column("role", "text", true), column("active", "boolean", true),
      column("session_version", "number", true), column("created_at", "timestamp", true),
      column("updated_at", "timestamp", true),
    ],
  },
  cuotas_anuales: {
    label: "Cuotas anuales",
    columns: [
      column("anio", "number", true), column("importe", "number", true),
      column("actualizado_en", "timestamp", true),
    ],
  },
  recibos: {
    label: "Recibos",
    columns: [
      column("id", "uuid", true), column("numero", "number", true),
      column("socio_id", "uuid", true), column("anio", "number", true),
      column("fecha_pago", "date", true), column("importe_bimestre", "number", true),
      column("numero_socio", "number", true), column("dni", "text", true),
      column("nombre_socio", "text", true), column("telefono", "text", true),
      column("creado_por", "uuid", true), column("creado_en", "timestamp", true),
    ],
  },
  pagos: {
    label: "Pagos",
    columns: [
      column("id", "uuid", true), column("socio_id", "uuid", true),
      column("anio", "number", true), column("periodo", "number", true),
      column("importe", "number", true), column("fecha_pago", "date", true),
      column("recibo_id", "uuid", true), column("creado_en", "timestamp", true),
    ],
  },
  recibo_periodos: {
    label: "Períodos de recibos",
    columns: [
      column("recibo_id", "uuid", true), column("periodo", "number", true),
      column("estado", "text", true), column("fecha_pago", "date"),
      column("importe", "number", true),
    ],
  },
  rendiciones: {
    label: "Rendiciones",
    columns: [
      column("id", "uuid", true), column("numero", "number", true),
      column("cobrador_id", "uuid", true), column("estado", "text", true),
      column("total_esperado", "number", true), column("importe_recibido", "number"),
      column("diferencia", "number"), column("motivo_diferencia", "text"),
      column("presentado_en", "timestamp", true), column("recibido_por", "uuid"),
      column("recibido_en", "timestamp"),
    ],
  },
  rendicion_pagos: {
    label: "Pagos de rendiciones",
    columns: [
      column("rendicion_id", "uuid", true), column("pago_id", "uuid", true),
    ],
  },
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeHeader(value: unknown) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]/g, "");
}

function cellText(value: unknown): unknown {
  if (value && typeof value === "object" && "text" in value) return value.text;
  if (value && typeof value === "object" && "result" in value) return value.result;
  return value;
}

function dateOnly(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value === "number") {
    const date = new Date(Date.UTC(1899, 11, 30) + value * 86400000);
    return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
  }
  const text = String(value ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const date = new Date(`${text}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text ? text : null;
  }
  return null;
}

function timestamp(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
  const text = String(value ?? "").trim();
  if (!text) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function parseValue(
  raw: unknown,
  type: MaintenanceValueType,
  required: boolean,
): { value: unknown; error?: string } {
  const value = cellText(raw);
  if (value === null || value === undefined || value === "") {
    return { value: type === "text" && required ? "" : null };
  }
  if (type === "text") return { value: String(value).trim() };
  if (type === "uuid") {
    const text = String(value).trim();
    return uuidPattern.test(text) ? { value: text.toLowerCase() } : { value: null, error: "UUID inválido" };
  }
  if (type === "number") {
    const number = typeof value === "number" ? value : Number(String(value).replace(",", "."));
    return Number.isFinite(number) ? { value: number } : { value: null, error: "Número inválido" };
  }
  if (type === "date") {
    const parsed = dateOnly(value);
    return parsed ? { value: parsed } : { value: null, error: "Fecha inválida" };
  }
  if (type === "timestamp") {
    const parsed = timestamp(value);
    return parsed ? { value: parsed } : { value: null, error: "Fecha y hora inválidas" };
  }
  if (type === "boolean") {
    if (typeof value === "boolean") return { value };
    const text = String(value).trim().toLowerCase();
    if (["true", "1", "sí", "si"].includes(text)) return { value: true };
    if (["false", "0", "no"].includes(text)) return { value: false };
    return { value: null, error: "Booleano inválido" };
  }
  return { value: String(value).trim() };
}

function parseTableRows(
  tableName: MaintenanceTableName,
  rows: unknown[][],
): { rows: Record<string, unknown>[]; errors: MaintenanceError[] } {
  const definition = maintenanceTables[tableName];
  if (rows.length < 2) return { rows: [], errors: [] };
  const headers = rows[0];
  const headerMap = new Map<string, number>();
  headers.forEach((header, index) => headerMap.set(normalizeHeader(header), index));
  const parsedRows: Record<string, unknown>[] = [];
  const errors: MaintenanceError[] = [];

  rows.slice(1).forEach((row, rowIndex) => {
    const parsed: Record<string, unknown> = { __maintenanceRow: rowIndex + 2 };
    const rowErrors: string[] = [];
    for (const columnDefinition of definition.columns) {
      const sourceIndex = headerMap.get(normalizeHeader(columnDefinition.name));
      const raw = sourceIndex === undefined ? undefined : row[sourceIndex];
      const parsedValue = parseValue(raw, columnDefinition.type, columnDefinition.required);
      if (parsedValue.error) rowErrors.push(`${columnDefinition.name}: ${parsedValue.error}`);
      if (parsedValue.value === null && columnDefinition.required) {
        rowErrors.push(`${columnDefinition.name}: valor obligatorio`);
      }
      parsed[columnDefinition.name] = parsedValue.value;
    }
    if (rowErrors.length) {
      errors.push({ table: tableName, row: rowIndex + 2, message: rowErrors.join("; ") });
    } else {
      parsedRows.push(parsed);
    }
  });
  return { rows: parsedRows, errors };
}

export function validateMaintenanceRow(tableName: MaintenanceTableName, row: Record<string, unknown>) {
  const errors: string[] = [];
  const number = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : null;
  const text = (value: unknown) => typeof value === "string" ? value : "";
  const year = number(row.anio);
  const period = number(row.periodo);
  const amount = number(row.importe);

  if (tableName === "socios") {
    if (!number(row.numero_socio) || Number(row.numero_socio) < 1) errors.push("numero_socio debe ser mayor que cero");
    if (!text(row.dni).trim()) errors.push("dni es obligatorio");
    if (row.fecha_alta && row.fecha_baja && String(row.fecha_baja) < String(row.fecha_alta)) {
      errors.push("fecha_baja no puede ser anterior a fecha_alta");
    }
  }
  if (tableName === "usuarios") {
    if (!/^[a-z0-9._-]{3,50}$/.test(text(row.username))) errors.push("username no es válido");
    if (!text(row.password_hash).trim()) errors.push("password_hash es obligatorio");
    if (!["consulta", "cobrador", "secretaria", "administrador"].includes(text(row.role))) {
      errors.push("role no es válido");
    }
    const sessionVersion = number(row.session_version);
    if (sessionVersion === null || sessionVersion < 0) errors.push("session_version no es válido");
  }
  if (tableName === "cuotas_anuales") {
    if (!year || year < 1900 || year > 2200) errors.push("anio no es válido");
    if (!amount || amount <= 0) errors.push("importe debe ser mayor que cero");
  }
  if (tableName === "recibos") {
    if (!year || year < 1900 || year > 2200) errors.push("anio no es válido");
    if (!number(row.numero) || Number(row.numero) < 1) errors.push("numero no es válido");
    if (!number(row.importe_bimestre) || Number(row.importe_bimestre) <= 0) errors.push("importe_bimestre no es válido");
    if (!number(row.numero_socio) || Number(row.numero_socio) < 1) errors.push("numero_socio no es válido");
    if (!text(row.nombre_socio).trim()) errors.push("nombre_socio es obligatorio");
  }
  if (tableName === "pagos") {
    if (!year || year < 1900 || year > 2200) errors.push("anio no es válido");
    if (!period || period < 1 || period > 6) errors.push("periodo no es válido");
    if (!amount || amount <= 0) errors.push("importe debe ser mayor que cero");
  }
  if (tableName === "recibo_periodos") {
    if (!period || period < 1 || period > 6) errors.push("periodo no es válido");
    if (!["pagado", "pendiente"].includes(text(row.estado))) errors.push("estado no es válido");
    if (row.estado === "pagado" && !row.fecha_pago) errors.push("pagado requiere fecha_pago");
    if (row.estado === "pendiente" && row.fecha_pago) errors.push("pendiente no puede tener fecha_pago");
    if (!number(row.importe) || Number(row.importe) <= 0) errors.push("importe debe ser mayor que cero");
  }
  if (tableName === "rendiciones") {
    if (!number(row.numero) || Number(row.numero) < 1) errors.push("numero no es válido");
    if (!["presentada", "recibida"].includes(text(row.estado))) errors.push("estado no es válido");
    if (!number(row.total_esperado) || Number(row.total_esperado) <= 0) errors.push("total_esperado no es válido");
    if (row.estado === "presentada" && (row.importe_recibido !== null || row.recibido_por !== null || row.recibido_en !== null)) {
      errors.push("una rendición presentada no puede tener recepción");
    }
    if (row.estado === "recibida" && (row.importe_recibido === null || row.recibido_por === null || row.recibido_en === null)) {
      errors.push("una rendición recibida requiere importe, receptor y fecha");
    }
    if (row.estado === "recibida" && row.diferencia !== null && row.diferencia !== 0 && !text(row.motivo_diferencia).trim()) {
      errors.push("una diferencia requiere motivo");
    }
  }
  return errors;
}

function rowValues(row: Record<string, unknown>, definition: MaintenanceTableDefinition) {
  return definition.columns.map((columnDefinition) => row[columnDefinition.name] ?? null);
}

export async function createMaintenanceBackup(
  data: Record<MaintenanceTableName, Record<string, unknown>[]>,
) {
  const zip = new JSZip();
  const manifestTables: MaintenanceManifest["tables"] = [];

  for (const tableName of maintenanceTableNames) {
    const definition = maintenanceTables[tableName];
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet(definition.label);
    worksheet.addRow(definition.columns.map((columnDefinition) => columnDefinition.name));
    for (const row of data[tableName]) worksheet.addRow(rowValues(row, definition));
    worksheet.getRow(1).font = { bold: true };
    worksheet.views = [{ state: "frozen", ySplit: 1 }];
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const file = `${tableName}.xlsx`;
    zip.file(file, buffer);
    manifestTables.push({
      name: tableName,
      file,
      rowCount: data[tableName].length,
      columns: definition.columns.map((columnDefinition) => columnDefinition.name),
      sha256: createHash("sha256").update(buffer).digest("hex"),
    });
  }

  const manifest: MaintenanceManifest = {
    formatVersion: maintenanceFormatVersion,
    schemaVersion: maintenanceSchemaVersion,
    createdAt: new Date().toISOString(),
    tables: manifestTables,
  };
  zip.file("manifest.json", JSON.stringify(manifest, null, 2));
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 9 } });
}

export async function readMaintenanceBackup(buffer: Buffer): Promise<ParsedMaintenanceBackup> {
  const zip = await JSZip.loadAsync(buffer, { checkCRC32: true });
  const manifestFile = zip.file("manifest.json");
  if (!manifestFile) throw new Error("El archivo ZIP no contiene manifest.json.");
  let manifest: MaintenanceManifest;
  try {
    manifest = JSON.parse(await manifestFile.async("text")) as MaintenanceManifest;
  } catch {
    throw new Error("manifest.json no es JSON válido.");
  }
  if (manifest.formatVersion !== maintenanceFormatVersion) {
    throw new Error(`La versión ${manifest.formatVersion} del formato no es compatible.`);
  }
  if (manifest.schemaVersion !== maintenanceSchemaVersion) {
    throw new Error(`La versión ${manifest.schemaVersion} del esquema no es compatible.`);
  }
  if (!Array.isArray(manifest.tables)) throw new Error("El manifiesto no contiene la lista de tablas.");

  const tables = {} as Record<MaintenanceTableName, Record<string, unknown>[]>;
  const errors: MaintenanceError[] = [];

  for (const tableName of maintenanceTableNames) {
    const matchingTables = manifest.tables.filter((entry) => entry.name === tableName);
    if (matchingTables.length !== 1) {
      throw new Error(`La tabla ${tableName} aparece ${matchingTables.length ? "más de una vez" : "faltante"}.`);
    }
    const manifestTable = matchingTables[0];
    if (manifestTable.file !== `${tableName}.xlsx`) {
      throw new Error(`El archivo de ${tableName} no coincide con el nombre esperado.`);
    }
    const file = zip.file(manifestTable.file);
    if (!file) throw new Error(`Falta el archivo ${manifestTable.file}.`);
    const fileBuffer = await file.async("nodebuffer");
    const actualChecksum = createHash("sha256").update(new Uint8Array(fileBuffer)).digest("hex");
    if (manifestTable.sha256 !== actualChecksum) {
      throw new Error(`El checksum de ${manifestTable.file} no coincide.`);
    }
    const expectedColumns = maintenanceTables[tableName].columns.map((columnDefinition) => columnDefinition.name);
    if (!Array.isArray(manifestTable.columns) ||
      manifestTable.columns.length !== expectedColumns.length ||
      manifestTable.columns.some((name, index) => name !== expectedColumns[index])) {
      throw new Error(`Las columnas de ${tableName} no son compatibles.`);
    }

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(
      Buffer.from(fileBuffer) as unknown as Parameters<typeof workbook.xlsx.load>[0],
    );
    const worksheet = workbook.worksheets[0];
    if (!worksheet) throw new Error(`El archivo ${manifestTable.file} no tiene una hoja.`);
    const rows = worksheet.getSheetValues().slice(1).map((row) =>
      Array.isArray(row) ? row.slice(1).map(cellText) : [],
    );
    const parsed = parseTableRows(tableName, rows);
    tables[tableName] = parsed.rows;
    errors.push(...parsed.errors);
    if (manifestTable.rowCount !== rows.length - 1) {
      errors.push({ table: tableName, message: "La cantidad de filas no coincide con el manifiesto." });
    }
  }

  const unexpected = manifest.tables.filter((entry) => !maintenanceTableNames.includes(entry.name));
  if (unexpected.length) {
    errors.push({ message: `El manifiesto contiene tablas desconocidas: ${unexpected.map((entry) => entry.name).join(", ")}` });
  }
  return { manifest, tables, errors };
}
