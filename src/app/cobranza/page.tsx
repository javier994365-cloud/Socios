"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CircleAlert, CreditCard, Download, MessageCircle, Pencil, Search, ShieldCheck } from "lucide-react";
import { paymentPeriods } from "@/lib/payments";
import type { Member, PaymentReceipt } from "@/lib/types";

type AccountPeriod = {
  number: number;
  label: string;
  status: "pagado" | "pendiente";
  amount: string | null;
  paymentDate: string | null;
};

type AccountHistory = {
  year: number;
  period: number;
  amount: string;
  paymentDate: string;
  receiptId: string;
  receiptNumber: string;
};

type Account = {
  member: Pick<Member, "id" | "numeroSocio" | "apellido" | "nombre" | "dni" | "localidad" | "telefono" | "domicilio">;
  year: number;
  bimonthlyAmount: string | null;
  periods: AccountPeriod[];
  history: AccountHistory[];
  totalPaid: string;
};

type AnnualFee = { year: number; amount: string; updatedAt: string; locked: boolean };

const whatsappReceiptMessage = "Envio recibo pago cuota Centro de Jubilados Provinciales de Urdinarrain";

function todayValue() {
  const today = new Date();
  return new Date(today.getTime() - today.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

function dateLabel(value: string | null) {
  if (!value) return "—";
  const datePart = value.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  if (!datePart) return "Fecha inválida";
  const date = new Date(`${datePart}T00:00:00.000Z`);
  return Number.isNaN(date.getTime())
    ? "Fecha inválida"
    : new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone: "UTC" }).format(date);
}

function money(value: string | number | null) {
  if (value === null || !Number.isFinite(Number(value))) return "Sin importe";
  return new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(Number(value));
}

function normalizeSearch(value: unknown) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-AR");
}

function filenamePart(value: string, fallback: string) {
  const normalized = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return normalized || fallback;
}

function receiptFilename(receipt: PaymentReceipt) {
  const [surname = "", ...givenNames] = receipt.member.name.split(",");
  const phone = receipt.member.phone.replace(/\D/g, "").slice(0, 25) || "sin-telefono";
  const date = receipt.paymentDate.slice(0, 10);
  return `${phone}-${filenamePart(surname, "sin-apellido")}-${filenamePart(givenNames.join(" "), "sin-nombre")}-${date}.pdf`;
}

function normalizeWhatsappPhone(value: string | null) {
  let digits = value?.replace(/\D/g, "") ?? "";
  if (digits.startsWith("00")) digits = digits.slice(2);

  const hasCountryCode = digits.startsWith("54");
  let nationalNumber = hasCountryCode ? digits.slice(2) : digits.replace(/^0/, "");
  nationalNumber = nationalNumber.replace(/^0/, "");
  const withoutMobilePrefix = nationalNumber.replace(/^(\d{2,4})15(?=\d{6,8}$)/, "$1");
  const normalized = hasCountryCode
    ? withoutMobilePrefix !== nationalNumber
      ? `549${withoutMobilePrefix}`
      : `54${nationalNumber}`
    : `549${withoutMobilePrefix}`;

  return normalized.length >= 11 && normalized.length <= 15 ? normalized : null;
}

async function responseJson(response: Response) {
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error ?? "No se pudo completar la operación.");
  return result;
}

async function createReceiptFile(receipt: PaymentReceipt) {
  const { jsPDF } = await import("jspdf");
  const document = new jsPDF({ unit: "mm", format: "a4" });
  const left = 18;
  const right = 192;

  document.setTextColor(33, 54, 43);
  document.setFont("helvetica", "bold");
  document.setFontSize(20);
  document.text("RECIBO DE PAGO", left, 24);
  document.setFont("helvetica", "normal");
  document.setFontSize(10);
  document.text("Centro de Jubilados", left, 32);
  document.text(`Recibo N.º ${receipt.number}`, right, 24, { align: "right" });
  document.text(`Fecha de pago: ${dateLabel(receipt.paymentDate)}`, right, 31, { align: "right" });
  document.text(`Año: ${receipt.year}`, right, 38, { align: "right" });

  document.setDrawColor(220, 228, 221);
  document.line(left, 43, right, 43);
  document.setFont("helvetica", "bold");
  document.text("Datos del socio", left, 52);
  document.setFont("helvetica", "normal");
  document.text(`N.º de socio: ${String(receipt.member.memberNumber).padStart(3, "0")}`, left, 60);
  document.text(`DNI: ${receipt.member.dni}`, left, 67);
  document.text(`Apellido y nombre: ${receipt.member.name}`, left, 74);
  document.text(`Teléfono: ${receipt.member.phone || "Sin informar"}`, left, 81);
  document.text(`Importe por bimestre: ${money(receipt.bimonthlyAmount)}`, left, 88);

  const columns = [left, 91, 126, 158, right];
  const headings = ["Período", "Estado", "Importe", "Fecha de pago"];
  document.setFillColor(241, 245, 240);
  document.rect(left, 97, right - left, 10, "F");
  document.setFont("helvetica", "bold");
  document.setFontSize(9);
  headings.forEach((heading, index) => document.text(heading, columns[index] + 2, 103));
  document.setFont("helvetica", "normal");
  document.setFontSize(9);

  receipt.periods.forEach((period, index) => {
    const y = 107 + index * 11;
    document.setDrawColor(232, 236, 232);
    document.line(left, y + 1, right, y + 1);
    document.text(period.label, columns[0] + 2, y + 7);
    document.text(period.status === "pagado" ? "Pagado" : "Pendiente", columns[1] + 2, y + 7);
    document.text(money(period.amount), columns[2] + 2, y + 7);
    document.text(dateLabel(period.paymentDate), columns[3] + 2, y + 7);
  });

  document.setDrawColor(220, 228, 221);
  document.line(left, 180, right, 180);
  document.setTextColor(105, 119, 108);
  document.setFontSize(8);
  document.text("Comprobante interno del Centro de Jubilados.", left, 188);
  document.text(`Recibo N.º ${receipt.number}`, left, 193);
  return new File([document.output("blob")], receiptFilename(receipt), { type: "application/pdf" });
}

function downloadReceiptFile(file: File) {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = file.name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function downloadReceipt(receipt: PaymentReceipt) {
  downloadReceiptFile(await createReceiptFile(receipt));
}

export default function CollectionPage() {
  const [members, setMembers] = useState<Member[]>([]);
  const [memberSearch, setMemberSearch] = useState("");
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [isAdministrator, setIsAdministrator] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [yearText, setYearText] = useState(String(new Date().getFullYear()));
  const [year, setYear] = useState(new Date().getFullYear());
  const [feeYearText, setFeeYearText] = useState(String(new Date().getFullYear()));
  const [account, setAccount] = useState<Account | null>(null);
  const [loadingAccount, setLoadingAccount] = useState(false);
  const [accountError, setAccountError] = useState("");
  const [checkedPeriods, setCheckedPeriods] = useState<number[]>([]);
  const [paymentDate, setPaymentDate] = useState(todayValue);
  const [savingPayment, setSavingPayment] = useState(false);
  const [receipt, setReceipt] = useState<PaymentReceipt | null>(null);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [prepareWhatsapp, setPrepareWhatsapp] = useState(false);
  const [sharingReceipt, setSharingReceipt] = useState(false);
  const [feeRecords, setFeeRecords] = useState<AnnualFee[]>([]);
  const [feeAmount, setFeeAmount] = useState("");
  const [savingFee, setSavingFee] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [downloadingReceiptId, setDownloadingReceiptId] = useState<string | null>(null);

  const filteredMembers = useMemo(() => {
    const terms = normalizeSearch(memberSearch).trim().split(/\s+/).filter(Boolean);
    return members.filter((member) => {
      const haystack = normalizeSearch([
        String(member.numeroSocio).padStart(3, "0"),
        member.numeroSocio,
        member.dni,
        member.apellido,
        member.nombre,
      ].join(" "));
      return terms.every((term) => haystack.includes(term));
    });
  }, [members, memberSearch]);

  const selectedFee = feeRecords.find((fee) => fee.year === Number(feeYearText));
  const uniqueReceipts = useMemo(() => {
    const seen = new Set<string>();
    return (account?.history ?? []).filter((item) => {
      if (seen.has(item.receiptId)) return false;
      seen.add(item.receiptId);
      return true;
    });
  }, [account]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      setLoadingMembers(true);
      try {
        const session = await responseJson(await fetch("/api/auth/session"));
        if (!session.authenticated || !["administrador", "cobrador"].includes(session.user?.role)) {
          throw new Error("Esta pantalla es exclusiva para Cobradores y Administradores.");
        }
        if (active) {
          setAuthorized(true);
          setIsAdministrator(session.user.role === "administrador");
        }
        const [memberResult, feeResult] = await Promise.all([
          responseJson(await fetch("/api/members")),
          session.user.role === "administrador"
            ? responseJson(await fetch("/api/fees"))
            : Promise.resolve([]),
        ]);
        if (active) {
          setMembers(memberResult);
          setFeeRecords(feeResult);
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "No se pudo cargar la cobranza.");
      } finally {
        if (active) setLoadingMembers(false);
      }
    }
    void initialize();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!selectedMemberId) {
      setAccount(null);
      setCheckedPeriods([]);
      return;
    }
    let active = true;
    setLoadingAccount(true);
    setAccountError("");
    setCheckedPeriods([]);
    fetch(`/api/payments?memberId=${encodeURIComponent(selectedMemberId)}&year=${year}`)
      .then(responseJson)
      .then((result) => { if (active) setAccount(result); })
      .catch((loadError: unknown) => {
        if (active) setAccountError(loadError instanceof Error ? loadError.message : "No se pudo cargar la cuenta de pagos.");
      })
      .finally(() => { if (active) setLoadingAccount(false); });
    return () => { active = false; };
  }, [selectedMemberId, year]);

  useEffect(() => {
    setFeeAmount(selectedFee?.amount ?? "");
  }, [selectedFee?.amount]);

  function consultYear(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextYear = Number(yearText);
    if (!Number.isInteger(nextYear) || nextYear < 1900 || nextYear > 2200) {
      setError("Ingresá un año entre 1900 y 2200.");
      return;
    }
    setError("");
    setNotice("");
    setReceipt(null);
    setReceiptFile(null);
    setPrepareWhatsapp(false);
    setYear(nextYear);
  }

  async function saveFee(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setSavingFee(true);
    try {
      const saved = await responseJson(await fetch("/api/fees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ year: Number(feeYearText), amount: feeAmount }),
      }));
      setFeeRecords((current) => [
        saved,
        ...current.filter((fee) => fee.year !== saved.year),
      ].sort((a, b) => b.year - a.year));
      setNotice(`Importe anual de ${saved.year} guardado.`);
      if (selectedMemberId && Number(feeYearText) === year) {
        const result = await responseJson(await fetch(`/api/payments?memberId=${encodeURIComponent(selectedMemberId)}&year=${year}`));
        setAccount(result);
      }
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar el importe anual.");
    } finally {
      setSavingFee(false);
    }
  }

  async function savePayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedMemberId || !checkedPeriods.length) return;
    setError("");
    setNotice("");
    setSavingPayment(true);
    try {
      const result = await responseJson(await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memberId: selectedMemberId,
          year,
          periods: checkedPeriods,
          paymentDate,
        }),
      }));
      setReceipt(result.receipt);
      setCheckedPeriods([]);
      setReceiptFile(null);
      setFeeRecords((current) => current.map((fee) =>
        fee.year === year ? { ...fee, locked: true } : fee,
      ));
      setNotice(`Pago registrado. Recibo N.º ${result.receipt.number}.`);
      try {
        const file = await createReceiptFile(result.receipt);
        setReceiptFile(file);
        downloadReceiptFile(file);
      } catch (downloadError) {
        setError(downloadError instanceof Error
          ? `El pago se guardó, pero no se pudo descargar el PDF. Usá el botón para volver a intentarlo. ${downloadError.message}`
          : "El pago se guardó, pero no se pudo descargar el PDF. Usá el botón para volver a intentarlo.");
      }
      try {
        const refreshed = await responseJson(await fetch(`/api/payments?memberId=${encodeURIComponent(selectedMemberId)}&year=${year}`));
        setAccount(refreshed);
      } catch (refreshError) {
        setAccount(null);
        setAccountError(refreshError instanceof Error
          ? `El pago se guardó, pero no se pudo actualizar la cuenta: ${refreshError.message}`
          : "El pago se guardó, pero no se pudo actualizar la cuenta. Volvé a consultar el año.");
      }
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo registrar el pago.");
    } finally {
      setSavingPayment(false);
    }
  }

  async function shareReceipt() {
    if (!receiptFile) return;
    setError("");
    setSharingReceipt(true);
    try {
      if (typeof navigator.share !== "function" || typeof navigator.canShare !== "function"
        || !navigator.canShare({ files: [receiptFile] })) {
        throw new Error("Este navegador no permite compartir archivos directamente. Usá la opción para descargar el PDF y abrir WhatsApp.");
      }
      await navigator.share({
        files: [receiptFile],
        title: "Recibo de pago",
        text: whatsappReceiptMessage,
      });
    } catch (shareError) {
      if (shareError instanceof DOMException && shareError.name === "AbortError") return;
      setError(shareError instanceof Error ? shareError.message : "No se pudo compartir el recibo.");
    } finally {
      setSharingReceipt(false);
    }
  }

  async function downloadSavedReceipt(receiptId: string) {
    setDownloadingReceiptId(receiptId);
    setError("");
    try {
      const savedReceipt = await responseJson(await fetch(`/api/receipts/${encodeURIComponent(receiptId)}`));
      await downloadReceipt(savedReceipt);
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : "No se pudo descargar el recibo.");
    } finally {
      setDownloadingReceiptId(null);
    }
  }

  const isYearFeeLocked = Boolean(selectedFee?.locked);
  const pendingSelectedPeriods = account?.periods.filter((period) =>
    period.status === "pendiente" && checkedPeriods.includes(period.number),
  ) ?? [];
  const whatsappNumber = normalizeWhatsappPhone(account?.member.telefono ?? null);
  const whatsappUrl = whatsappNumber
    ? `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(whatsappReceiptMessage)}`
    : null;

  return (
    <main className="collection-page">
      <header className="collection-toolbar">
        <Link href="/" className="report-back"><ArrowLeft size={16} />Volver al padrón</Link>
        <span><ShieldCheck size={16} />Cobranza segura</span>
      </header>
      <section className="collection-content">
        <div className="collection-heading">
          <div className="collection-mark"><CreditCard size={20} /></div>
          <p className="eyebrow">CUOTAS SOCIALES</p>
          <h1>Cobranza</h1>
          <p>Consultá los períodos, registrá pagos y descargá el recibo para compartirlo.</p>
        </div>

        {error && <p className="collection-message collection-error" role="alert"><CircleAlert size={17} />{error}</p>}
        {notice && !error && <p className="collection-message collection-notice">{notice}</p>}

        {isAdministrator && <section className="fee-settings">
          <div>
            <h2>Importe de la cuota</h2>
            <p>Configurá un importe por año, común a los seis bimestres. No se puede cambiar después del primer pago.</p>
          </div>
          <form onSubmit={saveFee} className="fee-form">
            <label className="field">
              <span>Año</span>
              <input type="number" min="1900" max="2200" value={feeYearText}
                onChange={(event) => setFeeYearText(event.target.value)} required />
            </label>
            <label className="field">
              <span>Importe por bimestre ($)</span>
              <input inputMode="decimal" value={feeAmount} onChange={(event) => setFeeAmount(event.target.value)}
                placeholder="Ej.: 5000.00" disabled={isYearFeeLocked} required />
            </label>
            <button type="submit" className="button button-primary" disabled={savingFee || isYearFeeLocked}>
              {savingFee ? "Guardando…" : isYearFeeLocked ? "Importe fijado" : "Guardar importe"}
            </button>
          </form>
          {isYearFeeLocked && <p className="fee-locked-note">Este año ya tiene pagos. El importe queda fijado para conservar el historial.</p>}
        </section>}

        <section className="collection-selector">
          <label className="field collection-search">
            <span>Buscar por número de socio, DNI, apellido o nombre</span>
            <div className="collection-search-input"><Search size={17} />
              <input value={memberSearch} onChange={(event) => setMemberSearch(event.target.value)}
                placeholder="Ej.: 025, 12345678 o Juan Pérez" />
            </div>
          </label>
          <label className="field collection-member-select">
            <span>Socio</span>
            <select value={selectedMemberId} onChange={(event) => {
              setSelectedMemberId(event.target.value);
              setReceipt(null);
              setReceiptFile(null);
              setPrepareWhatsapp(false);
              setNotice("");
            }} disabled={loadingMembers || !authorized}>
              <option value="">{loadingMembers ? "Cargando socios…" : "Seleccioná un socio"}</option>
              {filteredMembers.map((member) => <option key={member.id} value={member.id}>
                {String(member.numeroSocio).padStart(3, "0")} · {[member.apellido, member.nombre].filter(Boolean).join(", ") || "Sin nombre"} · DNI {member.dni}
              </option>)}
            </select>
          </label>
          {memberSearch.trim() && !filteredMembers.length &&
            <p className="collection-empty collection-search-empty">No se encontraron socios. Revisá el número, DNI o nombre ingresado.</p>}
          {account?.member && <div className="collection-member-summary">
            <strong>{[account.member.apellido, account.member.nombre].filter(Boolean).join(", ") || "Sin nombre cargado"}</strong>
            <span>N.º {String(account.member.numeroSocio).padStart(3, "0")} · DNI {account.member.dni}</span>
            <span>{[account.member.domicilio, account.member.localidad].filter(Boolean).join(", ") || "Domicilio sin informar"}</span>
            <span>Teléfono: {account.member.telefono || "Sin informar"}</span>
            <Link href={`/?editMember=${encodeURIComponent(account.member.id)}`} className="button button-outline collection-member-edit">
              <Pencil size={15} />Modificar socio
            </Link>
          </div>}
        </section>

        <form className="collection-year-form" onSubmit={consultYear}>
          <label className="field">
            <span>Año a consultar o cobrar</span>
            <input type="number" min="1900" max="2200" value={yearText}
              onChange={(event) => setYearText(event.target.value)} required />
          </label>
          <button type="submit" className="button button-outline">Consultar año</button>
        </form>

        {loadingAccount && <p className="collection-empty">Cargando la cuenta del socio…</p>}
        {accountError && <p className="collection-message collection-error" role="alert"><CircleAlert size={17} />{accountError}</p>}
        {!selectedMemberId && !loadingMembers && <p className="collection-empty">Buscá y seleccioná un socio para consultar su cuenta.</p>}

        {account && !loadingAccount && <section className="account-section">
          <div className="account-heading">
            <div><p className="eyebrow">CUENTA DEL SOCIO</p><h2>Año {account.year}</h2></div>
            <div className="account-fee"><span>Importe por bimestre</span><strong>{money(account.bimonthlyAmount)}</strong></div>
          </div>
          {!account.bimonthlyAmount && <p className="collection-message collection-error" role="alert">
            No hay un importe configurado para {account.year}. {isAdministrator ? "Configurá el importe arriba para habilitar los cobros." : "Solicitá al Administrador que lo configure."}
          </p>}
          <form onSubmit={savePayment}>
            <div className="period-list">
              {account.periods.map((period) => <label className={`period-card ${period.status}`} key={period.number}>
                <input type="checkbox" checked={checkedPeriods.includes(period.number)}
                  disabled={period.status === "pagado" || !account.bimonthlyAmount}
                  onChange={(event) => setCheckedPeriods((current) => event.target.checked
                    ? [...current, period.number]
                    : current.filter((value) => value !== period.number))} />
                <span className="period-card-main"><strong>{period.label}</strong>
                  <span>{period.status === "pagado" ? "Pagado" : "Pendiente"}</span></span>
                <span className="period-card-detail">{money(period.amount)}
                  {period.status === "pagado" && <small>Fecha: {dateLabel(period.paymentDate)}</small>}</span>
              </label>)}
            </div>
            <div className="payment-actions">
              <label className="field">
                <span>Fecha del pago</span>
                <input type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} required />
              </label>
              <p>{pendingSelectedPeriods.length} {pendingSelectedPeriods.length === 1 ? "período seleccionado" : "períodos seleccionados"} · Total {money(pendingSelectedPeriods.length * Number(account.bimonthlyAmount ?? 0))}</p>
              <label className="whatsapp-opt-in">
                <input type="checkbox" checked={prepareWhatsapp} disabled={savingPayment || !whatsappNumber}
                  onChange={(event) => setPrepareWhatsapp(event.target.checked)} />
                <span><strong>Preparar recibo para WhatsApp</strong>
                  <small>{whatsappNumber ? "Después del pago podrás compartir el PDF o abrir el chat." : "El socio necesita un teléfono válido para WhatsApp."}</small>
                </span>
              </label>
              <button type="submit" className="button button-primary"
                disabled={savingPayment || !checkedPeriods.length || !account.bimonthlyAmount}>
                {savingPayment ? "Registrando…" : "Registrar pago y descargar recibo"}
              </button>
            </div>
          </form>
          {receipt && <div className="receipt-download">
            <span>Recibo N.º {receipt.number} generado.</span>
            <button type="button" className="button button-outline" onClick={() => void downloadReceipt(receipt)}>
              <Download size={16} />Descargar recibo PDF
            </button>
          </div>}
          {receipt && prepareWhatsapp && whatsappUrl && <div className="whatsapp-share-actions">
            <p>Elegí cómo compartir el recibo con {account.member.telefono}.</p>
            <div>
              <button type="button" className="button button-primary" onClick={() => void shareReceipt()}
                disabled={!receiptFile || sharingReceipt}>
                <MessageCircle size={16} />{sharingReceipt ? "Abriendo opciones…" : "Compartir PDF"}
              </button>
              <a className="button button-outline" href={whatsappUrl} target="_blank" rel="noopener noreferrer"
                onClick={() => { if (receiptFile) downloadReceiptFile(receiptFile); }}>
                <Download size={16} />Descargar PDF y abrir WhatsApp
              </a>
            </div>
            <small>WhatsApp abrirá el chat con el mensaje preparado. Adjuntá el PDF descargado antes de enviarlo.</small>
          </div>}
        </section>}

        {account && <section className="history-section">
          <div className="history-heading"><div><h2>Historial de pagos</h2><p>Total abonado: <strong>{money(account.totalPaid)}</strong></p></div></div>
          {!account.history.length && <p className="collection-empty">Este socio todavía no tiene pagos registrados.</p>}
          {account.history.length > 0 && <div className="history-table-wrap">
            <table className="history-table">
              <thead><tr><th>Año</th><th>Período</th><th>Fecha de pago</th><th>Importe</th><th>Recibo</th><th></th></tr></thead>
              <tbody>{account.history.map((item, index) => <tr key={`${item.year}-${item.period}-${index}`}>
                <td>{item.year}</td>
                <td>{paymentPeriods[item.period - 1]?.label ?? `Período ${item.period}`}</td>
                <td>{dateLabel(item.paymentDate)}</td>
                <td>{money(item.amount)}</td>
                <td>{item.receiptNumber}</td>
                <td><button type="button" className="history-download"
                  disabled={downloadingReceiptId === item.receiptId}
                  onClick={() => void downloadSavedReceipt(item.receiptId)}>
                  <Download size={14} />PDF
                </button></td>
              </tr>)}</tbody>
            </table>
          </div>}
          {uniqueReceipts.length > 0 && <p className="history-footnote">Los recibos guardan una copia del estado de los seis períodos al momento de cada cobro.</p>}
        </section>}
      </section>
    </main>
  );
}
