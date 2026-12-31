"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CircleAlert, Download } from "lucide-react";
import { paymentPeriods } from "@/lib/payments";
import { AccountIdentity } from "@/app/account-identity";
import { SidebarMenuButton } from "@/app/site-shell";

type DebtMember = {
  memberNumber: number;
  apellido: string | null;
  nombre: string | null;
  telefono: string | null;
  unpaidPeriods: number[];
};

type DebtReport = {
  year: number;
  debtors: DebtMember[];
};

function memberName(member: DebtMember) {
  return [member.apellido, member.nombre].filter(Boolean).join(", ") || "Sin nombre cargado";
}

function compareDebtors(a: DebtMember, b: DebtMember) {
  const bySurname = (a.apellido ?? "").localeCompare(b.apellido ?? "", "es-AR", { sensitivity: "base" });
  const byName = (a.nombre ?? "").localeCompare(b.nombre ?? "", "es-AR", { sensitivity: "base" });
  return bySurname || byName || a.memberNumber - b.memberNumber;
}

async function responseJson(response: Response) {
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error ?? "No se pudo completar la operación.");
  return result;
}

async function downloadDebtReport(report: DebtReport) {
  const { jsPDF } = await import("jspdf");
  const document = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = document.internal.pageSize.getWidth();
  const pageHeight = document.internal.pageSize.getHeight();
  const margin = 10;
  const tableWidth = pageWidth - margin * 2;
  const fixedWidths = [28, 70, 42];
  const periodWidth = (tableWidth - fixedWidths.reduce((sum, width) => sum + width, 0)) / 6;
  const columnWidths = [...fixedWidths, ...Array.from({ length: 6 }, () => periodWidth)];
  const headerY = 31;
  const headerHeight = 15;
  const rowHeight = 8;
  const cellTextBaselineOffset = 5;
  const footerHeight = 12;

  function drawPageHeader() {
    document.setFillColor(40, 93, 70);
    document.roundedRect(margin, 5, tableWidth, 21, 2, 2, "F");
    document.setTextColor(255, 255, 255);
    document.setFont("helvetica", "bold");
    document.setFontSize(15);
    document.text("INFORME DE CUOTAS PENDIENTES", margin + 4, 14);
    document.setTextColor(240, 217, 159);
    document.setFont("helvetica", "normal");
    document.setFontSize(9);
    const unpaidPeriodCount = report.debtors.reduce((total, debtor) => total + debtor.unpaidPeriods.length, 0);
    document.text(
      `Socios activos · Año ${report.year} · ${report.debtors.length} socios · ${unpaidPeriodCount} cuotas pendientes`,
      margin + 4,
      21,
    );

    document.setDrawColor(154, 167, 157);
    document.setFont("helvetica", "bold");
    document.setFontSize(7.5);
    let x = margin;
    const fixedHeadings = ["N.º de socio", "Apellido y nombre", "Teléfono"];
    fixedHeadings.forEach((heading, index) => {
      document.setFillColor(230, 239, 232);
      document.rect(x, headerY, columnWidths[index], headerHeight, "FD");
      document.setTextColor(32, 59, 49);
      document.text(heading, x + 2, headerY + 9);
      x += columnWidths[index];
    });
    paymentPeriods.forEach(({ label }, index) => {
      const width = columnWidths[index + fixedHeadings.length];
      document.setFillColor(230, 239, 232);
      document.rect(x, headerY, width, headerHeight, "FD");
      document.setTextColor(32, 59, 49);
      const [firstMonth, secondMonth] = label.split(" - ");
      document.text(firstMonth, x + width / 2, headerY + 6, { align: "center" });
      document.text(secondMonth, x + width / 2, headerY + 11, { align: "center" });
      x += width;
    });
    return headerY + headerHeight;
  }

  function drawCellText(value: string, x: number, y: number, width: number, align: "left" | "center") {
    document.setTextColor(33, 54, 43);
    document.setFont("helvetica", "normal");
    let fontSize = 9;
    document.setFontSize(fontSize);
    while (fontSize > 7 && document.getTextWidth(value) > width - 4) {
      fontSize -= 0.5;
      document.setFontSize(fontSize);
    }
    let visibleValue = value;
    if (document.getTextWidth(visibleValue) > width - 4) {
      while (visibleValue.length > 1 && document.getTextWidth(`${visibleValue}…`) > width - 4) {
        visibleValue = visibleValue.slice(0, -1);
      }
      visibleValue = `${visibleValue}…`;
    }
    const textX = align === "center" ? x + width / 2 : x + 2;
    document.text(visibleValue, textX, y + cellTextBaselineOffset, { align });
  }

  let y = drawPageHeader();
  if (!report.debtors.length) {
    document.setFont("helvetica", "normal");
    document.setFontSize(10);
    document.text(`No hay socios activos con cuotas pendientes en ${report.year}.`, margin, y + 9);
  }
  for (const [rowIndex, debtor] of report.debtors.entries()) {
    if (y + rowHeight > pageHeight - margin - footerHeight) {
      document.addPage();
      y = drawPageHeader();
    }
    const rowValues = [
      String(debtor.memberNumber).padStart(3, "0"),
      memberName(debtor),
      debtor.telefono || "—",
    ];
    let x = margin;
    document.setDrawColor(154, 167, 157);
    rowValues.forEach((value, index) => {
      const width = columnWidths[index];
      document.setFillColor(rowIndex % 2 === 0 ? 239 : 248, rowIndex % 2 === 0 ? 246 : 251, rowIndex % 2 === 0 ? 240 : 248);
      document.rect(x, y, width, rowHeight, "FD");
      drawCellText(value, x, y, width, "left");
      x += width;
    });
    paymentPeriods.forEach(({ number }, index) => {
      const width = columnWidths[index + rowValues.length];
      const isDue = debtor.unpaidPeriods.includes(number);
      document.setFillColor(rowIndex % 2 === 0 ? 239 : 248, rowIndex % 2 === 0 ? 246 : 251, rowIndex % 2 === 0 ? 240 : 248);
      document.rect(x, y, width, rowHeight, "FD");
      if (isDue) {
        document.setTextColor(166, 75, 68);
      } else {
        document.setTextColor(59, 118, 87);
      }
      document.setFont("helvetica", "bold");
      document.setFontSize(8);
      document.text(isDue ? "_" : "P", x + width / 2, y + cellTextBaselineOffset, { align: "center" });
      x += width;
    });
    y += rowHeight;
  }

  const generatedDate = new Intl.DateTimeFormat("es-AR", {
    dateStyle: "long",
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date());
  const pageCount = document.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    document.setPage(page);
    document.setFont("helvetica", "normal");
    document.setFontSize(8);
    document.setTextColor(105, 119, 108);
    document.text(`Fecha: ${generatedDate}`, margin, pageHeight - 5);
    document.text(`Página ${page} de ${pageCount}`, pageWidth - margin, pageHeight - 5, { align: "right" });
  }

  document.save(`cuotas-pendientes-${report.year}.pdf`);
}

export default function MemberDebtsPage() {
  const [yearText, setYearText] = useState(String(new Date().getFullYear()));
  const [year, setYear] = useState(new Date().getFullYear());
  const [report, setReport] = useState<DebtReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pdfError, setPdfError] = useState("");
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadReport() {
      setLoading(true);
      setError("");
      try {
        const session = await responseJson(await fetch("/api/auth/session"));
        if (!session.authenticated || !["administrador", "secretaria", "cobrador"].includes(session.user?.role)) {
          throw new Error("No tenés permiso para consultar este informe.");
        }
        const result: DebtReport = await responseJson(await fetch(`/api/member-debts?year=${year}`));
        if (active) {
          setReport({ ...result, debtors: [...result.debtors].sort(compareDebtors) });
        }
      } catch (loadError) {
        if (active) {
          setReport(null);
          setError(loadError instanceof Error ? loadError.message : "No se pudo cargar el informe.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadReport();
    return () => { active = false; };
  }, [year]);

  function consultYear(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextYear = Number(yearText);
    if (!Number.isInteger(nextYear) || nextYear < 1900 || nextYear > 2200) {
      setError("Ingresá un año entre 1900 y 2200.");
      return;
    }
    setError("");
    setYear(nextYear);
  }

  async function downloadPdf() {
    if (!report) return;
    setPdfError("");
    setDownloadingPdf(true);
    try {
      await downloadDebtReport(report);
    } catch (downloadError) {
      setPdfError(downloadError instanceof Error ? downloadError.message : "No se pudo generar el PDF.");
    } finally {
      setDownloadingPdf(false);
    }
  }

  const debtorCount = report?.debtors.length ?? 0;
  const unpaidPeriodCount = report?.debtors.reduce((total, debtor) => total + debtor.unpaidPeriods.length, 0) ?? 0;

  return (
    <main className="collection-report-page debt-report-page">
      <header className="collection-report-toolbar">
        <SidebarMenuButton />
        <button type="button" className="report-print-button" onClick={() => void downloadPdf()} disabled={loading || !report || Boolean(error) || downloadingPdf}>
          <Download size={16} />{downloadingPdf ? "Generando PDF…" : "Descargar PDF"}
        </button>
        <AccountIdentity />
      </header>
      <section className="collection-report-content">
        <header className="collection-report-heading">
          <p className="eyebrow">CONTROL ANUAL · SOCIOS ACTIVOS</p>
          <h1>Informe de cuotas pendientes</h1>
          {!loading && !error && <p>{debtorCount} {debtorCount === 1 ? "socio con deuda" : "socios con deuda"} · {unpaidPeriodCount} cuotas pendientes en {report?.year}</p>}
        </header>

        <form className="collection-report-filter debt-report-filter" onSubmit={consultYear}>
          <label className="field">
            <span>Año de las cuotas</span>
            <input type="number" min="1900" max="2200" value={yearText}
              onChange={(event) => setYearText(event.target.value)} required />
          </label>
          <button type="submit" className="button button-outline" disabled={loading}>Consultar año</button>
        </form>

        {error && <p className="collection-message collection-error" role="alert"><CircleAlert size={17} />{error}</p>}
        {loading && <p className="collection-empty">Cargando informe…</p>}
        {report && !loading && !error && (report.debtors.length === 0
          ? <p className="collection-empty">No hay socios activos con cuotas pendientes en {report.year}.</p>
          : <section className="collection-report-section">
            <div className="renditions-section-heading"><div>
              <h2>Detalle de cuotas pendientes</h2>
              <p>Se incluyen los períodos sin pagos registrados para socios activos durante {report.year}.</p>
            </div></div>
            <div className="collection-report-table-wrap">
              <table className="collection-report-table debt-report-table">
                <thead><tr>
                  <th>N.º de socio</th><th>Apellido y nombre</th><th>Teléfono</th>
                  {paymentPeriods.map(({ number, label }) => {
                    const [firstMonth, secondMonth] = label.split(" - ");
                    return <th key={number} aria-label={label}>
                      <span>{firstMonth}</span>
                      <span>{secondMonth}</span>
                    </th>;
                  })}
                </tr></thead>
                <tbody>{report.debtors.map((debtor) => <tr key={debtor.memberNumber}>
                  <td>{String(debtor.memberNumber).padStart(3, "0")}</td>
                  <td>{memberName(debtor)}</td>
                  <td>{debtor.telefono || "—"}</td>
                  {paymentPeriods.map(({ number }) => {
                    const isDue = debtor.unpaidPeriods.includes(number);
                    return <td key={number} className={isDue ? "debt-period-due" : "debt-period-paid"}>
                      {isDue ? "_" : "P"}
                    </td>;
                  })}
                </tr>)}</tbody>
              </table>
            </div>
          </section>)}
        {pdfError && <p className="collection-message collection-error" role="alert"><CircleAlert size={17} />{pdfError}</p>}
      </section>
    </main>
  );
}
