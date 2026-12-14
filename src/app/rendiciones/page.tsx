"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, CircleAlert, Download, FileCheck2, HandCoins } from "lucide-react";
import { AccountIdentity } from "@/app/account-identity";

type Summary = {
  id: string;
  username: string;
  role: string;
  unreportedAmount: string;
  awaitingConfirmationAmount: string;
  receivedAmount: string;
  differenceAmount: string;
};

type UnreportedPayment = {
  id: string;
  year: number;
  period: number;
  amount: string;
  paymentDate: string;
  receiptNumber: string;
  memberNumber: number;
  apellido: string | null;
  nombre: string | null;
  dni: string;
};

type RenditionRow = {
  id: string;
  number: string;
  status: "presentada" | "recibida";
  expectedAmount: string;
  receivedAmount: string | null;
  difference: string | null;
  differenceReason: string | null;
  submittedAt: string;
  receivedAt: string | null;
  collectorId: string;
  collector: string;
  receivedBy: string | null;
  paymentCount: number;
};

type RenditionDetail = Omit<RenditionRow, "paymentCount"> & {
  payments: Array<{
    year: number;
    period: number;
    periodLabel: string;
    amount: string;
    paymentDate: string;
    receiptNumber: string;
    memberNumber: number;
    apellido: string | null;
    nombre: string | null;
    dni: string;
  }>;
};

type UserRole = "administrador" | "secretaria" | "cobrador";

function money(value: string | number | null) {
  if (value === null || !Number.isFinite(Number(value))) return "—";
  return new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(Number(value));
}

function dateLabel(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Fecha inválida"
    : new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone: "UTC" }).format(date);
}

async function responseJson(response: Response) {
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error ?? "No se pudo completar la operación.");
  return result;
}

function safeFilename(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "cobrador";
}

async function downloadRendition(detail: RenditionDetail) {
  const { jsPDF } = await import("jspdf");
  const document = new jsPDF({ unit: "mm", format: "a4" });
  const left = 15;
  const right = 195;
  document.setTextColor(33, 54, 43);
  document.setFont("helvetica", "bold");
  document.setFontSize(18);
  document.text("COMPROBANTE DE RENDICIÓN", left, 20);
  document.setFont("helvetica", "normal");
  document.setFontSize(10);
  document.text(`Rendición N.º ${detail.number}`, left, 29);
  document.text(`Cobrador: ${detail.collector}`, left, 36);
  document.text(`Presentada: ${dateLabel(detail.submittedAt)}`, left, 43);
  document.text(`Estado: ${detail.status === "recibida" ? "Recibida" : "Pendiente de recepción"}`, left, 50);
  document.text(`Total esperado: ${money(detail.expectedAmount)}`, right, 29, { align: "right" });
  if (detail.status === "recibida") {
    document.text(`Importe recibido: ${money(detail.receivedAmount)}`, right, 36, { align: "right" });
    document.text(`Diferencia: ${money(detail.difference)}`, right, 43, { align: "right" });
    document.text(`Recibida por: ${detail.receivedBy ?? "—"}`, right, 50, { align: "right" });
  }
  if (detail.differenceReason) {
    document.text(`Motivo de diferencia: ${detail.differenceReason}`, left, 58, { maxWidth: right - left });
  }

  const headerY = detail.differenceReason ? 72 : 65;
  document.setFillColor(241, 245, 240);
  document.rect(left, headerY, right - left, 9, "F");
  document.setFont("helvetica", "bold");
  document.setFontSize(8);
  document.text("Socio", left + 2, headerY + 6);
  document.text("DNI", 49, headerY + 6);
  document.text("Año / período", 75, headerY + 6);
  document.text("Fecha", 117, headerY + 6);
  document.text("Importe", 146, headerY + 6);
  document.text("Recibo", 177, headerY + 6);

  let y = headerY + 9;
  document.setFont("helvetica", "normal");
  for (const payment of detail.payments) {
    if (y > 278) {
      document.addPage();
      y = 18;
    }
    document.setDrawColor(232, 236, 232);
    document.line(left, y + 8, right, y + 8);
    document.setFontSize(7.5);
    const memberName = [payment.apellido, payment.nombre].filter(Boolean).join(", ") || "Sin nombre";
    document.text(`${String(payment.memberNumber).padStart(3, "0")} ${memberName}`.slice(0, 31), left + 2, y + 5);
    document.text(payment.dni.slice(0, 14), 49, y + 5);
    document.text(`${payment.year} ${payment.periodLabel}`.slice(0, 23), 75, y + 5);
    document.text(dateLabel(payment.paymentDate), 117, y + 5);
    document.text(money(payment.amount), 146, y + 5);
    document.text(String(payment.receiptNumber), 177, y + 5);
    y += 9;
  }
  document.setFontSize(8);
  document.setTextColor(105, 119, 108);
  document.text("Comprobante interno de entrega de cobranzas.", left, Math.min(y + 8, 287));
  document.save(`rendicion-${detail.number}-${safeFilename(detail.collector)}.pdf`);
}

export default function RenditionsPage() {
  const [role, setRole] = useState<UserRole | null>(null);
  const [loading, setLoading] = useState(true);
  const [summaries, setSummaries] = useState<Summary[]>([]);
  const [availablePayments, setAvailablePayments] = useState<UnreportedPayment[]>([]);
  const [renditions, setRenditions] = useState<RenditionRow[]>([]);
  const [selectedPayments, setSelectedPayments] = useState<string[]>([]);
  const [selectedRendition, setSelectedRendition] = useState<RenditionDetail | null>(null);
  const [receivedAmount, setReceivedAmount] = useState("");
  const [differenceReason, setDifferenceReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const canReview = role === "administrador" || role === "secretaria";
  const selectedPaymentSet = useMemo(() => new Set(selectedPayments), [selectedPayments]);
  const selectedCount = useMemo(
    () => availablePayments.filter((payment) => selectedPaymentSet.has(payment.id)).length,
    [availablePayments, selectedPaymentSet],
  );
  const allPaymentsSelected = availablePayments.length > 0 && selectedCount === availablePayments.length;
  const somePaymentsSelected = selectedCount > 0 && selectedCount < availablePayments.length;
  const selectedTotal = useMemo(() => availablePayments
    .filter((payment) => selectedPaymentSet.has(payment.id))
    .reduce((sum, payment) => sum + Number(payment.amount), 0), [availablePayments, selectedPaymentSet]);

  async function loadData(showLoading = false) {
    if (showLoading) setLoading(true);
    try {
      const result = await responseJson(await fetch("/api/renditions"));
      setSummaries(result.collectors);
      setAvailablePayments(result.unreportedPayments);
      setRenditions(result.renditions);
      setSelectedPayments((current) => current.filter((id) =>
        result.unreportedPayments.some((payment: UnreportedPayment) => payment.id === id),
      ));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "No se pudieron cargar las rendiciones.");
    } finally {
      if (showLoading) setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const session = await responseJson(await fetch("/api/auth/session"));
        if (!session.authenticated || !["administrador", "secretaria", "cobrador"].includes(session.user?.role)) {
          throw new Error("No tenés permiso para consultar las rendiciones.");
        }
        if (active) setRole(session.user.role);
        const result = await responseJson(await fetch("/api/renditions"));
        if (active) {
          setSummaries(result.collectors);
          setAvailablePayments(result.unreportedPayments);
          setRenditions(result.renditions);
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudieron cargar las rendiciones.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void initialize();
    return () => { active = false; };
  }, []);

  async function openRendition(id: string) {
    setError("");
    setSelectedRendition(null);
    try {
      const detail = await responseJson(await fetch(`/api/renditions/${encodeURIComponent(id)}`));
      setSelectedRendition(detail);
      setReceivedAmount(String(detail.expectedAmount));
      setDifferenceReason("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "No se pudo abrir la rendición.");
    }
  }

  async function submitRendition(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedPayments.length) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await responseJson(await fetch("/api/renditions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentIds: selectedPayments }),
      }));
      setSelectedPayments([]);
      setNotice(`Rendición N.º ${result.number} presentada. Queda pendiente la confirmación de recepción.`);
      await loadData();
      await openRendition(result.id);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "No se pudo presentar la rendición.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmReceipt(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedRendition) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await responseJson(await fetch(`/api/renditions/${encodeURIComponent(selectedRendition.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ receivedAmount, differenceReason }),
      }));
      setNotice(`Rendición N.º ${selectedRendition.number} confirmada como recibida.`);
      await loadData();
      await openRendition(selectedRendition.id);
    } catch (confirmError) {
      setError(confirmError instanceof Error ? confirmError.message : "No se pudo confirmar la recepción.");
    } finally {
      setBusy(false);
    }
  }

  async function downloadSelectedRendition() {
    if (!selectedRendition) return;
    try {
      await downloadRendition(selectedRendition);
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : "No se pudo generar el comprobante PDF.");
    }
  }

  function togglePayment(id: string, checked: boolean) {
    setSelectedPayments((current) => {
      if (checked) return current.includes(id) ? current : [...current, id];
      return current.filter((paymentId) => paymentId !== id);
    });
  }

  function toggleAllPayments(checked: boolean) {
    setSelectedPayments(checked ? availablePayments.map((payment) => payment.id) : []);
  }

  return (
    <main className="renditions-page">
      <header className="renditions-toolbar">
        <Link href="/" className="report-back"><ArrowLeft size={16} />Volver al padrón</Link>
        <Link href="/informes/cobranza" className="report-back">Informes anuales</Link>
        <AccountIdentity />
      </header>
      <section className="renditions-content">
        <div className="renditions-heading">
          <div className="collection-mark"><HandCoins size={20} /></div>
          <p className="eyebrow">CONTROL DE EFECTIVO</p>
          <h1>Rendición de cobranzas</h1>
          <p>Los pagos presentados quedan pendientes hasta que Secretaría o Administración confirme la recepción.</p>
        </div>

        {error && <p className="collection-message collection-error" role="alert"><CircleAlert size={17} />{error}</p>}
        {notice && !error && <p className="collection-message collection-notice"><Check size={16} />{notice}</p>}

        <section className="collector-summary-section">
          <div className="renditions-section-heading"><div><h2>Control por Cobrador</h2>
            <p>Los importes pendientes incluyen pagos sin rendir y rendiciones presentadas que aún no fueron confirmadas.</p>
          </div></div>
          {loading && <p className="collection-empty">Cargando control de cobranzas…</p>}
          {!loading && summaries.length === 0 && <p className="collection-empty">Todavía no hay Cobradores con movimientos.</p>}
          {summaries.length > 0 && <div className="rendition-summary-table-wrap">
            <table className="rendition-summary-table">
              <thead><tr><th>Usuario</th><th>Sin rendir</th><th>A confirmar</th><th>Recibido</th><th>Diferencia</th></tr></thead>
              <tbody>{summaries.map((summary) => <tr key={summary.id}>
                <td>{summary.username}{summary.role === "administrador" ? " (Administrador)" : ""}</td>
                <td>{money(summary.unreportedAmount)}</td>
                <td>{money(summary.awaitingConfirmationAmount)}</td>
                <td>{money(summary.receivedAmount)}</td>
                <td>{money(summary.differenceAmount)}</td>
              </tr>)}</tbody>
            </table>
          </div>}
        </section>

        <section className="unreported-section">
          <div className="renditions-section-heading">
            <div>
              <h2>Pagos cobrados por tu cuenta</h2>
              <p>Seleccioná los pagos que estás entregando. Cada pago puede incluirse en una sola rendición.</p>
            </div>
            {availablePayments.length > 0 && (
              <button
                type="button"
                className="button button-outline"
                onClick={() => toggleAllPayments(!allPaymentsSelected)}
              >
                {allPaymentsSelected ? "Deseleccionar todos" : "Seleccionar todos los pagos"}
              </button>
            )}
          </div>
          {availablePayments.length === 0 && <p className="collection-empty">No tenés pagos pendientes de rendir.</p>}
          {availablePayments.length > 0 && <>
            <form onSubmit={submitRendition}>
              <div className="rendition-payments-wrap">
                <table className="rendition-payments-table">
                  <thead>
                    <tr>
                      <th>
                        <label className="rendition-select-all-label">
                          <input
                            type="checkbox"
                            checked={allPaymentsSelected}
                            ref={(element) => {
                              if (element) element.indeterminate = somePaymentsSelected;
                            }}
                            onChange={(event) => toggleAllPayments(event.target.checked)}
                            aria-label="Seleccionar todos los pagos"
                          />
                          <span>Incluir</span>
                        </label>
                      </th>
                      <th>Socio</th>
                      <th>DNI</th>
                      <th>Año / período</th>
                      <th>Fecha cobro</th>
                      <th>Recibo</th>
                      <th>Importe</th>
                    </tr>
                  </thead>
                  <tbody>{availablePayments.map((payment) => <tr key={payment.id}>
                    <td><input type="checkbox" checked={selectedPaymentSet.has(payment.id)}
                      onChange={(event) => togglePayment(payment.id, event.target.checked)} aria-label={`Incluir pago de ${payment.apellido ?? ""} ${payment.nombre ?? ""}`} /></td>
                    <td>{String(payment.memberNumber).padStart(3, "0")} · {[payment.apellido, payment.nombre].filter(Boolean).join(", ") || "Sin nombre"}</td>
                    <td>{payment.dni}</td>
                    <td>{payment.year} · {payment.period}° bimestre</td>
                    <td>{dateLabel(payment.paymentDate)}</td>
                    <td>{payment.receiptNumber}</td>
                    <td>{money(payment.amount)}</td>
                  </tr>)}</tbody>
                </table>
              </div>
              <div className="rendition-submit-bar">
                <span>{selectedCount} {selectedCount === 1 ? "pago seleccionado" : "pagos seleccionados"} · Total esperado <strong>{money(selectedTotal)}</strong></span>
                <button className="button button-primary" type="submit" disabled={busy || !selectedCount}>
                  {busy ? "Presentando…" : <><FileCheck2 size={16} />Presentar rendición</>}
                </button>
              </div>
            </form>
          </>}
        </section>

        <section className="rendition-list-section">
          <div className="renditions-section-heading"><div><h2>{canReview ? "Rendiciones de todos los usuarios" : "Mis rendiciones"}</h2>
            <p>Las presentadas esperan confirmación; las recibidas ya están cerradas.</p>
          </div></div>
          {!loading && renditions.length === 0 && <p className="collection-empty">Todavía no hay rendiciones presentadas.</p>}
          {renditions.length > 0 && <div className="rendition-list-wrap">
            <table className="rendition-list-table">
              <thead><tr><th>N.º</th>{canReview && <th>Cobrador</th>}<th>Presentada</th><th>Pagos</th><th>Esperado</th><th>Recibido</th><th>Diferencia</th><th>Estado</th><th></th></tr></thead>
              <tbody>{renditions.map((rendition) => <tr key={rendition.id}>
                <td>{rendition.number}</td>
                {canReview && <td>{rendition.collector}</td>}
                <td>{dateLabel(rendition.submittedAt)}</td>
                <td>{rendition.paymentCount}</td>
                <td>{money(rendition.expectedAmount)}</td>
                <td>{money(rendition.receivedAmount)}</td>
                <td>{money(rendition.difference)}</td>
                <td><span className={`rendition-status ${rendition.status}`}>{rendition.status === "recibida" ? "Recibida" : "A confirmar"}</span></td>
                <td><button type="button" className="button button-quiet"
                  onClick={() => void openRendition(rendition.id)}>
                  {canReview && rendition.status === "presentada" ? "Revisar" : "Ver / PDF"}
                </button></td>
              </tr>)}</tbody>
            </table>
          </div>}
        </section>

        {selectedRendition && <section className="rendition-detail-panel">
          <div className="renditions-section-heading">
            <div><p className="eyebrow">RENDICIÓN N.º {selectedRendition.number}</p>
              <h2>{selectedRendition.collector} · {selectedRendition.status === "recibida" ? "Recibida" : "Pendiente de recepción"}</h2>
            </div>
            <button type="button" className="button button-outline" onClick={() => void downloadSelectedRendition()}>
              <Download size={15} />Descargar comprobante PDF
            </button>
          </div>
          <p className="rendition-detail-total">Total esperado: <strong>{money(selectedRendition.expectedAmount)}</strong>
            {selectedRendition.status === "recibida" && <> · Recibido: <strong>{money(selectedRendition.receivedAmount)}</strong> · Diferencia: <strong>{money(selectedRendition.difference)}</strong></>}
          </p>
          {selectedRendition.differenceReason && <p className="rendition-difference-reason">Motivo: {selectedRendition.differenceReason}</p>}
          <div className="rendition-detail-wrap">
            <table className="rendition-detail-table">
              <thead><tr><th>Socio</th><th>DNI</th><th>Año / período</th><th>Fecha de cobro</th><th>Importe</th><th>Recibo</th></tr></thead>
              <tbody>{selectedRendition.payments.map((payment, index) => <tr key={`${payment.receiptNumber}-${payment.period}-${index}`}>
                <td>{String(payment.memberNumber).padStart(3, "0")} · {[payment.apellido, payment.nombre].filter(Boolean).join(", ") || "Sin nombre"}</td>
                <td>{payment.dni}</td>
                <td>{payment.year} · {payment.periodLabel}</td>
                <td>{dateLabel(payment.paymentDate)}</td>
                <td>{money(payment.amount)}</td>
                <td>{payment.receiptNumber}</td>
              </tr>)}</tbody>
            </table>
          </div>

          {canReview && selectedRendition.status === "presentada" && <form className="rendition-confirm-form" onSubmit={confirmReceipt}>
            <h3>Confirmar recepción del efectivo</h3>
            <label className="field">
              <span>Importe efectivamente recibido ($)</span>
              <input inputMode="decimal" value={receivedAmount} onChange={(event) => setReceivedAmount(event.target.value)} required />
            </label>
            <label className="field">
              <span>Motivo de diferencia (obligatorio si no coincide)</span>
              <textarea value={differenceReason} onChange={(event) => setDifferenceReason(event.target.value)}
                maxLength={500} rows={3} />
            </label>
            <button type="submit" className="button button-primary" disabled={busy}>
              {busy ? "Confirmando…" : <><Check size={16} />Confirmar dinero recibido</>}
            </button>
          </form>}
          {selectedRendition.status === "recibida" && <p className="collection-message collection-notice">
            Recibió {selectedRendition.receivedBy ?? "—"} el {dateLabel(selectedRendition.receivedAt)}.
          </p>}
        </section>}
      </section>
    </main>
  );
}
