"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CircleAlert, Printer } from "lucide-react";
import { paymentPeriods } from "@/lib/payments";
import { AccountIdentity } from "@/app/account-identity";

type PeriodSummary = {
  period: number;
  paymentCount: number;
  collectedAmount: string;
  unreportedAmount: string;
  awaitingConfirmationAmount: string;
  confirmedNetAmount: string;
};

type CollectorSummary = {
  collectorId: string;
  collector: string;
  paymentCount: number;
  collectedAmount: string;
  unreportedAmount: string;
  awaitingConfirmationAmount: string;
  confirmedNetAmount: string;
};

type PaymentDetail = {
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
  collector: string;
  renditionNumber: string | null;
  renditionStatus: "presentada" | "recibida" | null;
};

type ConfirmedRendition = {
  renditionNumber: string;
  collector: string;
  receivedAmount: string;
  difference: string;
  receivedAt: string;
};

type RenditionDifference = {
  renditionNumber: string;
  collector: string;
  receivedAt: string;
  yearPaymentAmount: string;
  expectedAmount: string;
  receivedAmount: string;
  difference: string;
  differenceReason: string;
};

type ReportData = {
  year: number;
  details: PaymentDetail[];
  periodSummary: PeriodSummary[];
  collectorSummary: CollectorSummary[];
  receiptsConfirmed: ConfirmedRendition[];
  renditionDifferences: RenditionDifference[];
};

type UserRole = "administrador" | "secretaria" | "cobrador";
type DetailOrder = "memberNumber" | "memberName";

function money(value: string | number) {
  return new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(Number(value));
}

function dateLabel(value: string) {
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

export default function CollectionReportsPage() {
  const [role, setRole] = useState<UserRole | null>(null);
  const [yearText, setYearText] = useState(String(new Date().getFullYear()));
  const [year, setYear] = useState(new Date().getFullYear());
  const [report, setReport] = useState<ReportData | null>(null);
  const [detailOrder, setDetailOrder] = useState<DetailOrder>("memberNumber");
  const [includeDetailsInPdf, setIncludeDetailsInPdf] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const session = await responseJson(await fetch("/api/auth/session"));
        if (!session.authenticated || !["administrador", "secretaria", "cobrador"].includes(session.user?.role)) {
          throw new Error("No tenés permiso para consultar estos informes.");
        }
        if (active) setRole(session.user.role);
        const result = await responseJson(await fetch(`/api/collection-reports?year=${year}`));
        if (active) setReport(result);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudo cargar el informe.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [year]);

  const periodSummary = useMemo(() => paymentPeriods.map(({ number, label }) => {
    const row = report?.periodSummary.find((item) => item.period === number);
    return {
      period: number,
      label,
      paymentCount: row?.paymentCount ?? 0,
      collectedAmount: row?.collectedAmount ?? "0",
      unreportedAmount: row?.unreportedAmount ?? "0",
      awaitingConfirmationAmount: row?.awaitingConfirmationAmount ?? "0",
      confirmedNetAmount: row?.confirmedNetAmount ?? "0",
    };
  }), [report]);

  const sortedDetails = useMemo(() => {
    const details = [...(report?.details ?? [])];
    details.sort((a, b) => {
      if (detailOrder === "memberName") {
        const bySurname = (a.apellido ?? "").localeCompare(b.apellido ?? "", "es-AR", { sensitivity: "base" });
        const byName = (a.nombre ?? "").localeCompare(b.nombre ?? "", "es-AR", { sensitivity: "base" });
        return bySurname || byName || a.memberNumber - b.memberNumber || a.period - b.period;
      }
      return a.memberNumber - b.memberNumber || a.period - b.period;
    });
    return details;
  }, [report?.details, detailOrder]);

  function consultYear(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextYear = Number(yearText);
    if (!Number.isInteger(nextYear) || nextYear < 1900 || nextYear > 2200) {
      setError("Ingresá un año entre 1900 y 2200.");
      return;
    }
    setError("");
    setYear(nextYear);
  }

  const isCashier = role === "cobrador";
  const reportRoleLabel = isCashier ? "Mis cobranzas" : "Control general";
  const totalCollected = periodSummary.reduce((sum, item) => sum + Number(item.collectedAmount), 0);
  const unreported = periodSummary.reduce((sum, item) => sum + Number(item.unreportedAmount), 0);
  const awaiting = periodSummary.reduce((sum, item) => sum + Number(item.awaitingConfirmationAmount), 0);
  const confirmedNet = periodSummary.reduce((sum, item) => sum + Number(item.confirmedNetAmount), 0);
  const periodTotalPayments = periodSummary.reduce((sum, item) => sum + item.paymentCount, 0);
  const collectorTotals = report?.collectorSummary.reduce((totals, item) => ({
    paymentCount: totals.paymentCount + item.paymentCount,
    collectedAmount: totals.collectedAmount + Number(item.collectedAmount),
    unreportedAmount: totals.unreportedAmount + Number(item.unreportedAmount),
    awaitingConfirmationAmount: totals.awaitingConfirmationAmount + Number(item.awaitingConfirmationAmount),
    confirmedNetAmount: totals.confirmedNetAmount + Number(item.confirmedNetAmount),
  }), {
    paymentCount: 0,
    collectedAmount: 0,
    unreportedAmount: 0,
    awaitingConfirmationAmount: 0,
    confirmedNetAmount: 0,
  });
  const detailTotal = sortedDetails.reduce((sum, item) => sum + Number(item.amount), 0);
  const receiptsTotals = report?.receiptsConfirmed.reduce((totals, item) => ({
    receivedAmount: totals.receivedAmount + Number(item.receivedAmount),
    difference: totals.difference + Number(item.difference),
  }), { receivedAmount: 0, difference: 0 });
  const renditionDifferenceTotals = report?.renditionDifferences.reduce((totals, item) => ({
    yearPaymentAmount: totals.yearPaymentAmount + Number(item.yearPaymentAmount),
    expectedAmount: totals.expectedAmount + Number(item.expectedAmount),
    receivedAmount: totals.receivedAmount + Number(item.receivedAmount),
    difference: totals.difference + Number(item.difference),
  }), { yearPaymentAmount: 0, expectedAmount: 0, receivedAmount: 0, difference: 0 });

  return (
    <main className="collection-report-page">
      <header className="collection-report-toolbar">
        <Link href="/" className="report-back"><ArrowLeft size={16} />Volver al padrón</Link>
        <button type="button" className="report-print-button" onClick={() => window.print()} disabled={loading || !report}>
          <Printer size={16} />Imprimir / Guardar PDF
        </button>
        <AccountIdentity />
      </header>
      <section className="collection-report-content">
        <header className="collection-report-heading">
          <p className="eyebrow">CONTROL ANUAL · {reportRoleLabel.toUpperCase()}</p>
          <h1>Informes de cobranza</h1>
          <p>Detalle de los pagos registrados y resumen de rendiciones del año seleccionado.</p>
        </header>

        <form className="collection-report-filter" onSubmit={consultYear}>
          <label className="field">
            <span>Año de los pagos</span>
            <input type="number" min="1900" max="2200" value={yearText}
              onChange={(event) => setYearText(event.target.value)} required />
          </label>
          <button type="submit" className="button button-outline" disabled={loading}>Consultar año</button>
        </form>

        {error && <p className="collection-message collection-error" role="alert"><CircleAlert size={17} />{error}</p>}
        {loading && <p className="collection-empty">Cargando informe…</p>}
        {report && !loading && <>
          <div className="collection-report-stats">
            <div><span>COBRADO EN {report.year}</span><strong>{money(totalCollected)}</strong></div>
            <div><span>SIN RENDIR</span><strong>{money(unreported)}</strong></div>
            <div><span>A CONFIRMAR</span><strong>{money(awaiting)}</strong></div>
            <div><span>RENDIDO NETO</span><strong>{money(confirmedNet)}</strong></div>
          </div>

          <section className="collection-report-section">
            <div className="renditions-section-heading"><div><h2>Resumen por bimestre</h2>
              <p>Importes de los pagos registrados en el año {report.year}.</p>
            </div></div>
            <div className="collection-report-table-wrap">
              <table className="collection-report-table">
                <thead><tr><th>Período</th><th>Pagos</th><th>Total cobrado</th><th>Sin rendir</th><th>A confirmar</th><th>Rendido neto</th></tr></thead>
                <tbody>{periodSummary.map((item) => <tr key={item.period}>
                  <td>{item.label}</td><td>{item.paymentCount}</td>
                  <td>{money(item.collectedAmount)}</td><td>{money(item.unreportedAmount)}</td>
                  <td>{money(item.awaitingConfirmationAmount)}</td><td>{money(item.confirmedNetAmount)}</td>
                </tr>)}</tbody>
                <tfoot><tr>
                  <td>Totales</td><td>{periodTotalPayments}</td>
                  <td>{money(totalCollected)}</td><td>{money(unreported)}</td>
                  <td>{money(awaiting)}</td><td>{money(confirmedNet)}</td>
                </tr></tfoot>
              </table>
            </div>
          </section>

          <section className="collection-report-section">
            <div className="renditions-section-heading"><div><h2>Resumen por Cobrador</h2>
              <p>El detalle respeta los permisos: cada Cobrador ve solamente sus propios movimientos.</p>
            </div></div>
            {!report.collectorSummary.length && <p className="collection-empty">No hay pagos registrados en este año.</p>}
            {report.collectorSummary.length > 0 && <div className="collection-report-table-wrap">
              <table className="collection-report-table">
                <thead><tr><th>Cobrador</th><th>Pagos</th><th>Total cobrado</th><th>Sin rendir</th><th>A confirmar</th><th>Rendido neto</th></tr></thead>
                <tbody>{report.collectorSummary.map((item) => <tr key={item.collectorId}>
                  <td>{item.collector}</td><td>{item.paymentCount}</td>
                  <td>{money(item.collectedAmount)}</td><td>{money(item.unreportedAmount)}</td>
                  <td>{money(item.awaitingConfirmationAmount)}</td><td>{money(item.confirmedNetAmount)}</td>
                </tr>)}</tbody>
                <tfoot><tr>
                  <td>Totales</td><td>{collectorTotals?.paymentCount ?? 0}</td>
                  <td>{money(collectorTotals?.collectedAmount ?? 0)}</td>
                  <td>{money(collectorTotals?.unreportedAmount ?? 0)}</td>
                  <td>{money(collectorTotals?.awaitingConfirmationAmount ?? 0)}</td>
                  <td>{money(collectorTotals?.confirmedNetAmount ?? 0)}</td>
                </tr></tfoot>
              </table>
            </div>}
          </section>

          <section className={`collection-report-section collection-report-detail-section${includeDetailsInPdf ? "" : " collection-report-detail-excluded"}`}>
            <div className="renditions-section-heading collection-report-detail-heading"><div><h2>Pagos detallados</h2>
              <p>{sortedDetails.length} períodos cobrados en {report.year}, ordenados por {detailOrder === "memberNumber" ? "número de socio" : "apellido y nombre"}.</p>
            </div>
              <div className="collection-report-detail-controls">
                <label className="collection-report-pdf-option">
                  <input type="checkbox" checked={includeDetailsInPdf}
                    onChange={(event) => setIncludeDetailsInPdf(event.target.checked)} />
                  <span>Incluir detalle en el PDF</span>
                </label>
                <label className="field collection-report-sort">
                  <span>Ordenar por</span>
                  <select value={detailOrder} onChange={(event) => {
                    const value = event.target.value;
                    if (value === "memberNumber" || value === "memberName") setDetailOrder(value);
                  }}>
                    <option value="memberNumber">Número de socio</option>
                    <option value="memberName">Apellido y nombre</option>
                  </select>
                </label>
              </div>
            </div>
            {!sortedDetails.length && <p className="collection-empty">No hay pagos registrados en este año.</p>}
            {sortedDetails.length > 0 && <div className="collection-report-table-wrap">
              <table className="collection-report-table collection-report-detail-table">
                <thead><tr><th>Socio</th><th>DNI</th><th>Período</th><th>Fecha cobro</th><th>Importe</th><th>Cobrador</th><th>Recibo</th><th>Rendición</th></tr></thead>
                <tbody>{sortedDetails.map((item) => <tr key={item.id}>
                  <td>{String(item.memberNumber).padStart(3, "0")} · {[item.apellido, item.nombre].filter(Boolean).join(", ") || "Sin nombre"}</td>
                  <td>{item.dni}</td><td>{paymentPeriods[item.period - 1]?.label}</td>
                  <td>{dateLabel(item.paymentDate)}</td><td>{money(item.amount)}</td>
                  <td>{item.collector}</td><td>{item.receiptNumber}</td>
                  <td>{item.renditionStatus === "recibida" ? `Recibida · N.º ${item.renditionNumber}`
                    : item.renditionStatus === "presentada" ? `A confirmar · N.º ${item.renditionNumber}` : "Sin rendir"}</td>
                </tr>)}</tbody>
                <tfoot><tr>
                  <td colSpan={4}>Total de pagos</td><td>{money(detailTotal)}</td><td colSpan={3}></td>
                </tr></tfoot>
              </table>
            </div>}
          </section>

          <section className="collection-report-section">
            <div className="renditions-section-heading"><div><h2>Dinero recibido por fecha de confirmación</h2>
              <p>Se agrupa por el año en que Secretaría o Administración confirmó la recepción, aunque la rendición incluya pagos de distintos años.</p>
            </div></div>
            {!report.receiptsConfirmed.length && <p className="collection-empty">No hay rendiciones confirmadas durante {report.year}.</p>}
            {report.receiptsConfirmed.length > 0 && <div className="collection-report-table-wrap">
              <table className="collection-report-table">
                <thead><tr><th>Rendición</th><th>Cobrador</th><th>Fecha recibida</th><th>Dinero recibido</th><th>Diferencia</th></tr></thead>
                <tbody>{report.receiptsConfirmed.map((item) => <tr key={item.renditionNumber}>
                  <td>{item.renditionNumber}</td><td>{item.collector}</td><td>{dateLabel(item.receivedAt)}</td>
                  <td>{money(item.receivedAmount)}</td><td>{money(item.difference)}</td>
                </tr>)}</tbody>
                <tfoot><tr>
                  <td colSpan={3}>Totales</td>
                  <td>{money(receiptsTotals?.receivedAmount ?? 0)}</td>
                  <td>{money(receiptsTotals?.difference ?? 0)}</td>
                </tr></tfoot>
              </table>
            </div>}
          </section>
          <p className="collection-report-note">El rendido neto distribuye proporcionalmente la diferencia justificada entre los bimestres y años incluidos en cada rendición, según el importe esperado. La sección de dinero recibido muestra el efectivo real informado en cada confirmación.</p>

          <section className="collection-report-section">
            <div className="renditions-section-heading"><div><h2>Resumen de diferencias del año {report.year}</h2>
              <p>Rendiciones confirmadas con pagos del año consultado. Los importes esperado, recibido y diferencia corresponden a la rendición completa, que puede incluir pagos de otros años.</p>
            </div></div>
            {!report.renditionDifferences.length && <p className="collection-empty">No hay diferencias en rendiciones asociadas a pagos de {report.year}.</p>}
            {report.renditionDifferences.length > 0 && <div className="collection-report-table-wrap">
              <table className="collection-report-table">
                <thead><tr>
                  <th>Rendición</th><th>Cobrador</th><th>Fecha recibida</th><th>Pagos de {report.year}</th>
                  <th>Total esperado</th><th>Importe recibido</th><th>Diferencia</th><th>Motivo</th>
                </tr></thead>
                <tbody>{report.renditionDifferences.map((item) => <tr key={item.renditionNumber}>
                  <td>{item.renditionNumber}</td><td>{item.collector}</td><td>{dateLabel(item.receivedAt)}</td>
                  <td>{money(item.yearPaymentAmount)}</td><td>{money(item.expectedAmount)}</td>
                  <td>{money(item.receivedAmount)}</td><td>{money(item.difference)}</td>
                  <td>{item.differenceReason}</td>
                </tr>)}</tbody>
                <tfoot><tr>
                  <td colSpan={3}>Totales ({report.renditionDifferences.length} rendiciones)</td>
                  <td>{money(renditionDifferenceTotals?.yearPaymentAmount ?? 0)}</td>
                  <td>{money(renditionDifferenceTotals?.expectedAmount ?? 0)}</td>
                  <td>{money(renditionDifferenceTotals?.receivedAmount ?? 0)}</td>
                  <td>{money(renditionDifferenceTotals?.difference ?? 0)}</td><td></td>
                </tr></tfoot>
              </table>
            </div>}
          </section>
        </>}
      </section>
    </main>
  );
}
