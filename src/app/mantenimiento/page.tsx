"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft, CircleAlert, Download, FileArchive, ShieldCheck, Upload, Wrench,
} from "lucide-react";
import { AccountIdentity } from "@/app/account-identity";

type TableReport = {
  name: string;
  label: string;
  total: number;
  newCount: number;
  existingCount: number;
  duplicateCount: number;
  invalidCount: number;
  insertedCount?: number;
};

type MaintenanceError = {
  table?: string;
  row?: number;
  message: string;
};

type MaintenanceReport = {
  manifest: {
    formatVersion: number;
    schemaVersion: number;
    createdAt: string;
  };

  tables: TableReport[];
  errors: MaintenanceError[];
  canConfirm: boolean;
};

const chunkSize = 2 * 1024 * 1024;
const maxBackupSize = 64 * 1024 * 1024;

function numberLabel(value: number) {
  return new Intl.NumberFormat("es-AR").format(value);
}

export default function MaintenancePage() {
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<MaintenanceReport | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [exporting, setExporting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [uploadId, setUploadId] = useState("");
  const [uploadProgress, setUploadProgress] = useState(0);

  useEffect(() => {
    void fetch("/api/auth/session")
      .then(async (response) => {
        const session = await response.json();
        if (!response.ok || !session.authenticated || session.user?.role !== "administrador") {
          setError("Esta pantalla es exclusiva para administradores.");
          return;
        }
        setAuthorized(true);
      })
      .catch(() => setError("No se pudo verificar la sesión."))
      .finally(() => setLoading(false));
  }, []);

  async function exportBackup() {
    setError("");
    setNotice("");
    setExporting(true);
    try {
      const response = await fetch("/api/maintenance/export");
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error ?? "No se pudo crear el respaldo.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `respaldo-socios-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setNotice("Respaldo descargado. Guardalo en un lugar seguro.");
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "No se pudo crear el respaldo.");
    } finally {
      setExporting(false);
    }
  }

  async function runImport(action: "preview" | "confirm") {
    if (action === "preview" && !file) return;
    if (!uploadId && action === "confirm") return;
    setError("");
    setNotice("");
    if (action === "preview") {
      setChecking(true);
      setConfirmed(false);
    } else {
      setConfirming(true);
    }
    try {
      let currentUploadId = uploadId;
      if (action === "preview") {
        if (!file) return;
        currentUploadId = await uploadBackup(file);
        setUploadId(currentUploadId);
        setUploadProgress(0);
      }
      const formData = new FormData();
      formData.set("action", action);
      formData.set("uploadId", currentUploadId);
      const response = await fetch("/api/maintenance/import", { method: "POST", body: formData });
      const result = await response.json();
      if (result.report) setReport(result.report);
      if (!response.ok) throw new Error(result.error ?? "No se pudo analizar el respaldo.");
      if (action === "preview") {
        setNotice("Control terminado. Revisá el informe antes de confirmar.");
      } else {
        setNotice(`Importación terminada. Se insertaron ${numberLabel(result.insertedCount ?? 0)} registros.`);
        if (result.cleanupWarning) setNotice(`${result.cleanupWarning} Se insertaron ${numberLabel(result.insertedCount ?? 0)} registros.`);
        setConfirmed(true);
      }

      async function uploadBackup(selectedFile: File) {
        if (selectedFile.size < 1 || selectedFile.size > maxBackupSize) {
          throw new Error("El respaldo debe tener entre 1 byte y 64 MiB.");
        }
        const chunkCount = Math.ceil(selectedFile.size / chunkSize);
        const startForm = new FormData();
        startForm.set("action", "start");
        startForm.set("fileName", selectedFile.name);
        startForm.set("fileSize", String(selectedFile.size));
        startForm.set("chunkCount", String(chunkCount));
        const startResponse = await fetch("/api/maintenance/import", { method: "POST", body: startForm });
        const startResult = await startResponse.json();
        if (!startResponse.ok) throw new Error(startResult.error ?? "No se pudo iniciar la carga.");

        setUploadProgress(0);
        for (let index = 0; index < chunkCount; index += 1) {
          const chunk = selectedFile.slice(index * chunkSize, (index + 1) * chunkSize);
          const chunkForm = new FormData();
          chunkForm.set("action", "chunk");
          chunkForm.set("uploadId", startResult.uploadId);
          chunkForm.set("chunkIndex", String(index));
          chunkForm.set("chunk", chunk, `fragmento-${index}.part`);
          const chunkResponse = await fetch("/api/maintenance/import", { method: "POST", body: chunkForm });
          const chunkResult = await chunkResponse.json();
          if (!chunkResponse.ok) throw new Error(chunkResult.error ?? "No se pudo cargar un fragmento.");
          setUploadProgress(Math.round(((index + 1) / chunkCount) * 100));
        }
        return String(startResult.uploadId);
      }
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : "No se pudo procesar el respaldo.");
    } finally {
      setChecking(false);
      setConfirming(false);
    }
  }

  function selectFile(selected: File | null) {
    setFile(selected);
    setReport(null);
    setConfirmed(false);
    setUploadId("");
    setUploadProgress(0);
    setError("");
    setNotice("");
  }

  return (
    <main className="maintenance-page">
      <header className="maintenance-toolbar">
        <Link href="/" className="report-back"><ArrowLeft size={16} />Volver al padrón</Link>
        <AccountIdentity />
      </header>
      <section className="maintenance-content">
        <div className="maintenance-heading">
          <div className="maintenance-mark"><Wrench size={20} /></div>
          <p className="eyebrow">ADMINISTRACIÓN DEL SISTEMA</p>
          <h1>Mantenimiento</h1>
          <p>Exportá un respaldo completo de todas las estructuras o importalo con control previo.</p>
        </div>

        {!authorized && !loading && error && (
          <p className="maintenance-message maintenance-error" role="alert">
            <CircleAlert size={17} />{error}
          </p>
        )}

        {authorized && <>
          <div className="maintenance-actions">
            <article className="maintenance-card">
              <div className="maintenance-card-icon"><Download size={21} /></div>
              <div>
                <h2>Exportar respaldo completo</h2>
                <p>Descarga un ZIP con todas las tablas, relaciones, fechas e importes.</p>
                <p className="maintenance-security">Archivo confidencial: contiene datos personales y hashes de contraseñas.</p>
              </div>
              <button className="button button-primary" onClick={() => void exportBackup()} disabled={exporting}>
                {exporting ? "Creando respaldo…" : <><Download size={16} />Descargar ZIP</>}
              </button>
            </article>

            <article className="maintenance-card">
              <div className="maintenance-card-icon"><Upload size={21} /></div>
              <div>
                <h2>Importar respaldo</h2>
                <p>El sistema analiza dependencias y conflictos antes de modificar la base.</p>
              </div>
              <label className="maintenance-file">
                <FileArchive size={17} />
                <span>{file ? file.name : "Elegir archivo ZIP"}</span>
                <input
                  type="file"
                  accept=".zip,application/zip"
                  onChange={(event) => selectFile(event.target.files?.[0] ?? null)}
                />
              </label>
              <button
                className="button button-outline"
                onClick={() => void runImport("preview")}
                disabled={!file || checking || confirming}
              >
                {checking
                  ? uploadProgress ? `Cargando ${uploadProgress}%…` : "Analizando…"
                  : <><ShieldCheck size={16} />Analizar respaldo</>}
              </button>
            </article>
          </div>

          {error && <p className="maintenance-message maintenance-error" role="alert"><CircleAlert size={17} />{error}</p>}
          {notice && !error && <p className="maintenance-message maintenance-notice">{notice}</p>}

          {report && <section className="maintenance-report">
            <div className="maintenance-report-heading">
              <div>
                <p className="eyebrow">INFORME DE CONTROL</p>
                <h2>
                  {confirmed
                    ? "Importación terminada"
                    : report.canConfirm
                      ? "El respaldo se puede importar"
                      : "Hay errores bloqueantes"}
                </h2>
                <p>Formato {report.manifest.formatVersion} · Esquema {report.manifest.schemaVersion} · {new Date(report.manifest.createdAt).toLocaleString("es-AR")}</p>
              </div>
              <span className={report.canConfirm || confirmed ? "maintenance-ready" : "maintenance-blocked"}>
                {confirmed ? "Importación realizada" : report.canConfirm ? "Listo para confirmar" : "No confirmar"}
              </span>
            </div>

            <div className="maintenance-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Tabla</th>
                    <th>Total</th>
                    <th>Se insertarían</th>
                    <th>Ya existen</th>
                    <th>Duplicados</th>
                    <th>Errores</th>
                    {report.tables.some((table) => table.insertedCount !== undefined) && <th>Insertados</th>}
                  </tr>
                </thead>
                <tbody>
                  {report.tables.map((table) => <tr key={table.name}>
                    <td><strong>{table.label}</strong><small>{table.name}</small></td>
                    <td>{numberLabel(table.total)}</td>
                    <td>{numberLabel(table.newCount)}</td>
                    <td>{numberLabel(table.existingCount)}</td>
                    <td>{numberLabel(table.duplicateCount)}</td>
                    <td className={table.invalidCount ? "maintenance-error-cell" : ""}>{numberLabel(table.invalidCount)}</td>
                    {table.insertedCount !== undefined && <td>{numberLabel(table.insertedCount)}</td>}
                  </tr>)}
                </tbody>
              </table>
            </div>

            {!!report.errors.length && <div className="maintenance-errors">
              <h3>Errores que deben corregirse</h3>
              <ul>
                {report.errors.slice(0, 100).map((item, index) =>
                  <li key={`${item.table ?? "backup"}-${item.row ?? index}-${index}`}>
                    <strong>{item.table ?? "Archivo"}{item.row ? ` · fila ${item.row}` : ""}</strong>
                    <span>{item.message}</span>
                  </li>,
                )}
              </ul>
              {report.errors.length > 100 && <p>Se muestran los primeros 100 errores.</p>}
            </div>}

            {report.canConfirm && !confirmed && <div className="maintenance-confirm">
              <p>
                Se insertarán solamente los registros nuevos. Los existentes se omitirán y no se actualizarán.
              </p>
              <button
                className="button button-primary"
                onClick={() => void runImport("confirm")}
                disabled={!file || checking || confirming}
              >
                {confirming ? "Importando…" : <><Upload size={16} />Confirmar importación</>}
              </button>
            </div>}
          </section>}
        </>}
      </section>
    </main>
  );
}
