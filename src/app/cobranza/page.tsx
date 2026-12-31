"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CircleAlert, Copy, CreditCard, Download, MessageCircle, Pencil, Search } from "lucide-react";
import { AccountIdentity } from "@/app/account-identity";
import { SidebarMenuButton } from "@/app/site-shell";
import { paymentPeriods } from "@/lib/payments";
import { normalizeWhatsappPhone } from "@/lib/whatsapp";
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
type WhatsappDraft = { phone: string; displayPhone: string; message: string; useWeb: boolean };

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
  return `${phone}-${filenamePart(surname, "sin-apellido")}-${filenamePart(givenNames.join(" "), "sin-nombre")}-${date}-recibo-${filenamePart(receipt.number, "sin-numero")}.pdf`;
}

async function responseJson(response: Response) {
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error ?? "No se pudo completar la operación.");
  return result;
}

async function downloadReceipt(receipt: PaymentReceipt) {
  const { jsPDF } = await import("jspdf");
  const document = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  const pageWidth = 210;
  const left = 14;
  const cardWidth = 182;
  const right = left + cardWidth;

  document.setFillColor(248, 249, 246);
  document.rect(0, 0, pageWidth, 297, "F");
  document.setFillColor(32, 59, 49);
  document.rect(0, 0, pageWidth, 48, "F");
  document.setFillColor(211, 177, 113);
  document.rect(0, 0, pageWidth, 3, "F");

  document.setFillColor(65, 111, 82);
  document.circle(20, 20, 7, "F");
  document.setTextColor(255, 255, 255);
  document.setFont("helvetica", "bold");
  document.setFontSize(11);
  document.text("CJ", 20, 23.5, { align: "center" });
  document.setFontSize(20);
  document.text("RECIBO DE PAGO", 31, 19);
  document.setFont("helvetica", "normal");
  document.setFontSize(10);
  document.setTextColor(220, 231, 223);
  document.text("Centro de Jubilados Provinciales de Urdinarrain", 31, 28);
  document.setFontSize(11);
  document.setTextColor(255, 255, 255);
  document.text(`Fecha de pago: ${dateLabel(receipt.paymentDate)}`, 31, 38);

  document.setFillColor(247, 241, 226);
  document.roundedRect(145, 10, 51, 29, 3, 3, "F");
  document.setTextColor(111, 79, 34);
  document.setFont("helvetica", "bold");
  document.setFontSize(9);
  document.text(`RECIBO N.º ${receipt.number}`, 170.5, 19, { align: "center" });
  document.setFontSize(14);
  document.text(`AÑO ${receipt.year}`, 170.5, 31, { align: "center" });

  const nameLines = document.splitTextToSize(receipt.member.name || "Sin nombre cargado", cardWidth - 14);
  const phoneLines = document.splitTextToSize(receipt.member.phone || "Sin informar", cardWidth - 32);
  const memberTop = 57;
  const nameY = 108;
  const phoneY = nameY + nameLines.length * 7 + 7;
  const memberBottom = phoneY + phoneLines.length * 5 + 6;

  document.setFillColor(255, 255, 255);
  document.setDrawColor(174, 193, 179);
  document.setLineWidth(0.5);
  document.roundedRect(left, memberTop, cardWidth, memberBottom - memberTop, 3, 3, "FD");
  document.setFillColor(38, 100, 79);
  document.roundedRect(left, memberTop, cardWidth, 12, 3, 3, "F");
  document.rect(left, memberTop + 8, cardWidth, 4, "F");
  document.setTextColor(255, 255, 255);
  document.setFont("helvetica", "bold");
  document.setFontSize(11);
  document.text("DATOS DEL SOCIO", left + 7, memberTop + 8);

  const detailTop = memberTop + 17;
  const detailWidth = (cardWidth - 21) / 2;
  const detailCards = [
    { x: left + 7, label: "N.º DE SOCIO", value: String(receipt.member.memberNumber).padStart(3, "0") },
    { x: left + 14 + detailWidth, label: "DNI", value: receipt.member.dni },
  ];
  for (const card of detailCards) {
    document.setFillColor(239, 245, 240);
    document.roundedRect(card.x, detailTop, detailWidth, 22, 2, 2, "F");
    document.setTextColor(88, 108, 94);
    document.setFont("helvetica", "bold");
    document.setFontSize(8);
    document.text(card.label, card.x + 4, detailTop + 7);
    document.setTextColor(33, 54, 43);
    document.setFontSize(14);
    document.text(card.value, card.x + 4, detailTop + 17);
  }

  document.setTextColor(88, 108, 94);
  document.setFont("helvetica", "bold");
  document.setFontSize(8);
  document.text("APELLIDO Y NOMBRE", left + 7, 103);
  document.setTextColor(33, 54, 43);
  document.setFontSize(15);
  document.setFont("helvetica", "bold");
  document.text(nameLines, left + 7, nameY);
  document.setTextColor(88, 108, 94);
  document.setFont("helvetica", "bold");
  document.setFontSize(8);
  document.text("TELÉFONO", left + 7, phoneY);
  document.setTextColor(52, 69, 58);
  document.setFont("helvetica", "normal");
  document.setFontSize(11);
  document.text(phoneLines, left + 31, phoneY);

  const totalTop = memberBottom + 8;
  document.setFillColor(38, 100, 79);
  document.roundedRect(left, totalTop, cardWidth, 32, 3, 3, "F");
  document.setTextColor(220, 231, 223);
  document.setFont("helvetica", "bold");
  document.setFontSize(9);
  document.text("TOTAL RECIBIDO", left + 8, totalTop + 10);
  document.setTextColor(255, 255, 255);
  document.setFontSize(23);
  document.text(money(receipt.totalReceived), left + 8, totalTop + 25);
  document.setTextColor(220, 231, 223);
  document.setFontSize(9);
  document.text("IMPORTE POR BIMESTRE", right - 8, totalTop + 10, { align: "right" });
  document.setTextColor(255, 255, 255);
  document.setFontSize(13);
  document.text(money(receipt.bimonthlyAmount), right - 8, totalTop + 23, { align: "right" });

  const detailHeadingY = totalTop + 46;
  document.setTextColor(33, 54, 43);
  document.setFont("helvetica", "bold");
  document.setFontSize(13);
  document.text("DETALLE DE CUOTAS", left, detailHeadingY);
  document.setTextColor(88, 108, 94);
  document.setFont("helvetica", "normal");
  document.setFontSize(10);
  document.text(`Períodos correspondientes al año ${receipt.year}`, right, detailHeadingY, { align: "right" });

  const tableTop = detailHeadingY + 6;
  const headerHeight = 12;
  document.setFillColor(231, 240, 233);
  document.roundedRect(left, tableTop, cardWidth, headerHeight, 2, 2, "F");
  document.setTextColor(48, 73, 56);
  document.setFont("helvetica", "bold");
  document.setFontSize(9);
  document.text("PERÍODO", left + 5, tableTop + 8);
  document.text("ESTADO", left + 53, tableTop + 8);
  document.text("IMPORTE", left + 91, tableTop + 8);
  document.text("FECHA", right - 5, tableTop + 8, { align: "right" });

  receipt.periods.forEach((period, index) => {
    const rowTop = tableTop + headerHeight + index * 12;
    document.setFillColor(index % 2 === 0 ? 255 : 246, index % 2 === 0 ? 255 : 249, index % 2 === 0 ? 255 : 246);
    document.roundedRect(left, rowTop + 1, cardWidth, 11, 1.5, 1.5, "F");
    document.setTextColor(33, 54, 43);
    document.setFont("helvetica", "normal");
    document.setFontSize(10);
    document.text(period.label, left + 5, rowTop + 8.5);
    document.setTextColor(period.status === "pagado" ? 24 : 180, period.status === "pagado" ? 116 : 35, period.status === "pagado" ? 62 : 24);
    document.setFont("helvetica", "bold");
    document.text(period.status === "pagado" ? "Pagado" : "Pendiente", left + 53, rowTop + 8.5);
    document.setTextColor(33, 54, 43);
    document.setFont("helvetica", "bold");
    document.text(money(period.amount), left + 91, rowTop + 8.5);
    document.setFont("helvetica", "normal");
    document.setFontSize(9);
    document.text(dateLabel(period.paymentDate), right - 5, rowTop + 8.5, { align: "right" });
  });

  const footerY = Math.min(287, tableTop + headerHeight + receipt.periods.length * 12 + 11);
  document.setDrawColor(211, 177, 113);
  document.setLineWidth(0.7);
  document.line(left, footerY - 5, right, footerY - 5);
  document.setTextColor(90, 106, 94);
  document.setFont("helvetica", "normal");
  document.setFontSize(9);
  document.text("Comprobante interno del Centro de Jubilados.", left, footerY);
  document.setFont("helvetica", "bold");
  document.text(`Recibo N.º ${receipt.number}`, right, footerY, { align: "right" });
  document.save(receiptFilename(receipt));
}

function CollectionPageContent() {
  const searchParams = useSearchParams();
  const requestedMemberId = searchParams.get("memberId");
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
  const [phoneText, setPhoneText] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [phoneNotice, setPhoneNotice] = useState("");
  const [savingPhone, setSavingPhone] = useState(false);
  const [checkedPeriods, setCheckedPeriods] = useState<number[]>([]);
  const [paymentDate, setPaymentDate] = useState(todayValue);
  const [savingPayment, setSavingPayment] = useState(false);
  const [receipt, setReceipt] = useState<PaymentReceipt | null>(null);
  const [prepareWhatsapp, setPrepareWhatsapp] = useState(false);
  const [useWhatsappWeb, setUseWhatsappWeb] = useState(false);
  const [whatsappDraft, setWhatsappDraft] = useState<WhatsappDraft | null>(null);
  const [whatsappCopyStatus, setWhatsappCopyStatus] = useState<"copied" | "error" | null>(null);
  const [feeRecords, setFeeRecords] = useState<AnnualFee[]>([]);
  const [feeAmount, setFeeAmount] = useState("");
  const [savingFee, setSavingFee] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [downloadingReceiptId, setDownloadingReceiptId] = useState<string | null>(null);
  const [downloadingCurrentReceipt, setDownloadingCurrentReceipt] = useState(false);

  useEffect(() => {
    const mobileViewport = window.matchMedia("(max-width: 760px)");
    const clearWebPreferenceOnMobile = () => {
      if (mobileViewport.matches) setUseWhatsappWeb(false);
    };
    clearWebPreferenceOnMobile();
    mobileViewport.addEventListener("change", clearWebPreferenceOnMobile);
    return () => mobileViewport.removeEventListener("change", clearWebPreferenceOnMobile);
  }, []);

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
  const memberSearchResults = filteredMembers.slice(0, 5);

  useEffect(() => {
    if (requestedMemberId && members.some((member) => member.id === requestedMemberId)) {
      setSelectedMemberId(requestedMemberId);
    }
  }, [members, requestedMemberId]);

  const selectedFee = feeRecords.find((fee) => fee.year === Number(feeYearText));
  const uniqueReceipts = useMemo(() => {
    const seen = new Set<string>();
    return (account?.history ?? []).filter((item) => {
      if (seen.has(item.receiptId)) return false;
      seen.add(item.receiptId);
      return true;
    });
  }, [account]);
  const normalizedPhone = normalizeWhatsappPhone(phoneText);
  const phoneChanged = Boolean(account && phoneText.trim() !== (account.member.telefono ?? ""));

  useEffect(() => {
    let active = true;
    async function initialize() {
      setLoadingMembers(true);
      try {
        const session = await responseJson(await fetch("/api/auth/session"));
        if (!session.authenticated || !["administrador", "cobrador", "secretaria"].includes(session.user?.role)) {
          throw new Error("Esta pantalla es exclusiva para Administración, Secretaría y Cobradores.");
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

  useEffect(() => {
    setPhoneText(account?.member.telefono ?? "");
    setPhoneError("");
  }, [account?.member.id, account?.member.telefono]);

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
    setWhatsappDraft(null);
    setUseWhatsappWeb(false);
    setWhatsappCopyStatus(null);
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

  async function saveMemberPhone() {
    if (!account) return;
    const telefono = phoneText.trim();
    if (!normalizeWhatsappPhone(telefono)) {
      setPhoneError("Ingresá un número argentino con código de área y formato válido para WhatsApp.");
      return;
    }

    setPhoneError("");
    setPhoneNotice("");
    setSavingPhone(true);
    try {
      const saved = await responseJson(await fetch(
        `/api/members/${encodeURIComponent(account.member.id)}/phone`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ telefono }),
        },
      ));
      const savedPhone = String(saved.telefono);
      setPhoneText(savedPhone);
      setAccount((current) => current && current.member.id === account.member.id
        ? { ...current, member: { ...current.member, telefono: savedPhone } }
        : current);
      setMembers((current) => current.map((member) => member.id === account.member.id
        ? { ...member, telefono: savedPhone }
        : member));
      setWhatsappDraft(null);
      setUseWhatsappWeb(false);
      setWhatsappCopyStatus(null);
      setPrepareWhatsapp(false);
      setPhoneNotice("Teléfono actualizado en el registro del socio.");
    } catch (saveError) {
      setPhoneError(saveError instanceof Error ? saveError.message : "No se pudo actualizar el teléfono.");
    } finally {
      setSavingPhone(false);
    }
  }

  async function savePayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedMemberId || !checkedPeriods.length) return;
    const paidPeriods = [...checkedPeriods];
    const shouldPrepareWhatsapp = prepareWhatsapp;
    const shouldUseWhatsappWeb = shouldPrepareWhatsapp && useWhatsappWeb;
    const whatsappPhone = shouldPrepareWhatsapp && account
      ? normalizeWhatsappPhone(account.member.telefono)
      : null;
    setError("");
    setNotice("");
    setWhatsappCopyStatus(null);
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
      setFeeRecords((current) => current.map((fee) =>
        fee.year === year ? { ...fee, locked: true } : fee,
      ));
      setNotice(`Pago registrado. Recibo N.º ${result.receipt.number}.`);
      setWhatsappDraft(whatsappPhone && account
        ? {
          phone: whatsappPhone,
          displayPhone: account.member.telefono ?? whatsappPhone,
          useWeb: shouldUseWhatsappWeb,
          message: [
            `Apellido y nombre: ${[account.member.apellido, account.member.nombre].filter(Boolean).join(", ") || "Sin nombre cargado"}`,
            `Cuota(s) pagada(s): ${paidPeriods.map((period) => paymentPeriods[period - 1]?.label ?? `Período ${period}`).join(", ")}`,
            `Importe recibido: ${money(paidPeriods.length * Number(account.bimonthlyAmount))}`,
            "Saludos y Gracias",
          ].join("\n"),
        }
        : null);
      setPrepareWhatsapp(false);
      setUseWhatsappWeb(false);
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

  async function downloadCurrentReceipt() {
    if (!receipt) return;
    setError("");
    setDownloadingCurrentReceipt(true);
    try {
      await downloadReceipt(receipt);
    } catch (downloadError) {
      setError(downloadError instanceof Error
        ? `El pago ya está registrado, pero no se pudo descargar el recibo. Volvé a intentarlo. ${downloadError.message}`
        : "El pago ya está registrado, pero no se pudo descargar el recibo. Volvé a intentarlo.");
    } finally {
      setDownloadingCurrentReceipt(false);
    }
  }

  async function copyWhatsappMessage() {
    if (!whatsappDraft) return;
    try {
      await navigator.clipboard.writeText(whatsappDraft.message);
      setWhatsappCopyStatus("copied");
    } catch {
      setWhatsappCopyStatus("error");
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

  function selectMember(memberId: string) {
    setSelectedMemberId(memberId);
    setMemberSearch("");
    setReceipt(null);
    setWhatsappDraft(null);
    setUseWhatsappWeb(false);
    setWhatsappCopyStatus(null);
    setPrepareWhatsapp(false);
    setPhoneError("");
    setPhoneNotice("");
    setNotice("");
  }

  const isYearFeeLocked = Boolean(selectedFee?.locked);
  const pendingSelectedPeriods = account?.periods.filter((period) =>
    period.status === "pendiente" && checkedPeriods.includes(period.number),
  ) ?? [];
  const whatsappUrl = whatsappDraft
    ? whatsappDraft.useWeb
      ? `https://web.whatsapp.com/send?phone=${whatsappDraft.phone}&text=${encodeURIComponent(whatsappDraft.message)}`
      : `https://wa.me/${whatsappDraft.phone}?text=${encodeURIComponent(whatsappDraft.message)}`
    : null;

  return (
    <main className="collection-page">
      <header className="collection-toolbar">
        <SidebarMenuButton />
        <AccountIdentity />
      </header>
      <section className="collection-content">
        <div className="collection-heading">
          <div className="collection-mark"><CreditCard size={20} /></div>
          <p className="eyebrow">CUOTAS SOCIALES</p>
          <h1>Cobranza</h1>
          <p>Consultá los períodos, registrá pagos y descargá los recibos.</p>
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
              <input value={memberSearch}
                onChange={(event) => {
                  setMemberSearch(event.target.value);
                  if (selectedMemberId) setSelectedMemberId("");
                }}
                placeholder="Ej.: 025, 12345678 o Juan Pérez" />
            </div>
          </label>
          <div className="collection-search-results" aria-live="polite">
            {loadingMembers && <p className="collection-search-hint">Cargando socios…</p>}
            {!loadingMembers && !authorized && <p className="collection-search-hint">Iniciá sesión para buscar socios.</p>}
            {!loadingMembers && authorized && !memberSearch.trim() && !selectedMemberId &&
              <p className="collection-search-hint">Escribí arriba para ver hasta cinco socios.</p>}
            {!loadingMembers && authorized && memberSearch.trim() && memberSearchResults.length > 0 && (
              <>
                <p className="collection-search-count">
                  {filteredMembers.length > 5 ? "Mostrando los primeros 5 resultados" : `${filteredMembers.length} ${filteredMembers.length === 1 ? "socio encontrado" : "socios encontrados"}`}
                </p>
                <div className="collection-search-list" role="group" aria-label="Resultados de búsqueda de socios">
                  {memberSearchResults.map((member) => (
                    <button
                      type="button"
                      className="collection-search-result"
                      key={member.id}
                      aria-pressed={selectedMemberId === member.id}
                      disabled={savingPayment || savingPhone}
                      onClick={() => selectMember(member.id)}
                    >
                      <strong>{String(member.numeroSocio).padStart(3, "0")}</strong>
                      <span className="collection-search-result-name">
                        {[member.apellido, member.nombre].filter(Boolean).join(", ") || "Sin nombre cargado"}
                      </span>
                      <span className="collection-search-result-dni">DNI {member.dni}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
            {!loadingMembers && authorized && memberSearch.trim() && !filteredMembers.length &&
              <p className="collection-search-hint">No se encontraron socios. Revisá el número, DNI o nombre ingresado.</p>}
          </div>
          {account?.member && <div className="collection-member-summary">
            <strong>{[account.member.apellido, account.member.nombre].filter(Boolean).join(", ") || "Sin nombre cargado"}</strong>
            <span>N.º {String(account.member.numeroSocio).padStart(3, "0")} · DNI {account.member.dni}</span>
            <span>{[account.member.domicilio, account.member.localidad].filter(Boolean).join(", ") || "Domicilio sin informar"}</span>
            <div className="collection-phone-editor">
              <label className="field">
                <span>Teléfono para WhatsApp</span>
                <input type="tel" inputMode="tel" autoComplete="tel" maxLength={50}
                  value={phoneText} placeholder="Ej.: 03446 480700"
                  aria-invalid={Boolean(phoneText.trim()) && !normalizedPhone}
                  aria-describedby="collection-phone-help"
                  disabled={savingPhone || savingPayment || loadingAccount}
                  onChange={(event) => {
                    setPhoneText(event.target.value);
                    setPhoneError("");
                    setPhoneNotice("");
                  }} />
              </label>
              <button type="button" className="button button-outline"
                onClick={() => void saveMemberPhone()}
                disabled={!phoneChanged || !normalizedPhone || savingPhone || savingPayment || loadingAccount}>
                {savingPhone ? "Guardando…" : "Guardar teléfono"}
              </button>
              <p id="collection-phone-help" className="collection-phone-hint">
                {normalizedPhone
                  ? "Formato válido para abrir WhatsApp; no confirma que el número esté registrado allí."
                  : "Ingresá un número argentino con código de área y 10 dígitos. Se admite 0/15 o +54 9."}
              </p>
              {phoneError && <p className="collection-phone-feedback collection-error" role="alert">{phoneError}</p>}
              {phoneNotice && <p className="collection-phone-feedback collection-notice" role="status">{phoneNotice}</p>}
            </div>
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
                  <span className={`period-status period-status-${period.status}`}>
                    {period.status === "pagado" ? "Pagado" : "Pendiente"}
                  </span></span>
                <span className="period-card-detail">{money(period.amount)}
                  {period.status === "pagado" && <small>Fecha: {dateLabel(period.paymentDate)}</small>}</span>
              </label>)}
            </div>
            <div className="payment-actions">
              <label className="field">
                <span>Fecha del pago</span>
                <input type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} required />
              </label>
              <p className="payment-total">
                <span>{pendingSelectedPeriods.length} {pendingSelectedPeriods.length === 1 ? "período seleccionado" : "períodos seleccionados"}</span>
                <strong>Total <span>{money(pendingSelectedPeriods.length * Number(account.bimonthlyAmount ?? 0))}</span></strong>
              </p>
              <div className="whatsapp-options">
                <label className="whatsapp-opt-in">
                  <input type="checkbox" checked={prepareWhatsapp}
                    disabled={savingPayment || savingPhone || !normalizeWhatsappPhone(account.member.telefono)}
                    onChange={(event) => {
                      setPrepareWhatsapp(event.target.checked);
                      if (!event.target.checked) setUseWhatsappWeb(false);
                    }} />
                  <span><strong>Preparar mensaje para WhatsApp</strong>
                    <small>{normalizeWhatsappPhone(account.member.telefono)
                      ? "El mensaje incluirá los períodos e importe cobrados."
                      : "El socio necesita un teléfono válido para WhatsApp."}</small>
                  </span>
                </label>
                <label className="whatsapp-web-option">
                  <input type="checkbox" checked={useWhatsappWeb}
                    disabled={!prepareWhatsapp || savingPayment || savingPhone || !normalizeWhatsappPhone(account.member.telefono)}
                    onChange={(event) => setUseWhatsappWeb(event.target.checked)} />
                  <span>Abrir con WhatsApp Web (PC)
                    <small>{!normalizeWhatsappPhone(account.member.telefono)
                      ? "El socio necesita un teléfono válido para WhatsApp."
                      : prepareWhatsapp
                        ? "Requiere una sesión iniciada en WhatsApp Web."
                        : "Marcá primero Preparar mensaje para WhatsApp."}</small>
                  </span>
                </label>
              </div>
              <button type="submit" className="button button-primary"
                disabled={savingPayment || savingPhone || !checkedPeriods.length || !account.bimonthlyAmount}>
                {savingPayment ? "Registrando…" : "Registrar pago"}
              </button>
            </div>
          </form>
        </section>}

        {whatsappDraft && whatsappUrl && <div className="whatsapp-message-actions">
          <div className="whatsapp-message-copy">
            <p>El mensaje para {whatsappDraft.displayPhone} está preparado. Revisalo en WhatsApp antes de enviarlo.</p>
            <pre className="whatsapp-draft-text">{whatsappDraft.message}</pre>
            {whatsappCopyStatus === "copied" && <p className="whatsapp-copy-feedback" role="status">Mensaje copiado. Ya podés pegarlo en WhatsApp.</p>}
            {whatsappCopyStatus === "error" && <p className="whatsapp-copy-feedback whatsapp-copy-error" role="alert">
              No se pudo copiar. Mantené presionado el mensaje para seleccionarlo y copiarlo.
            </p>}
          </div>
          <div className="whatsapp-action-buttons">
            <button type="button" className="button button-outline" onClick={() => void copyWhatsappMessage()}>
              <Copy size={16} />Copiar mensaje
            </button>
            <a className="button button-outline" href={whatsappUrl}
              target={whatsappDraft.useWeb ? "_blank" : undefined}
              rel={whatsappDraft.useWeb ? "noopener noreferrer" : undefined}>
              <MessageCircle size={16} />{whatsappDraft.useWeb ? "Abrir WhatsApp Web" : "Abrir WhatsApp con el mensaje"}
            </a>
          </div>
        </div>}
        {receipt && <div className="receipt-download">
          <span>Recibo N.º {receipt.number} generado. Podés descargarlo cuando quieras.</span>
          <button type="button" className="button button-outline" onClick={() => void downloadCurrentReceipt()}
            disabled={downloadingCurrentReceipt}>
            <Download size={16} />{downloadingCurrentReceipt ? "Generando…" : "Descargar recibo PDF"}
          </button>
        </div>}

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

export default function CollectionPage() {
  return (
    <Suspense fallback={<main className="loading-screen"><span className="loading-dot" />Cargando cobranza</main>}>
      <CollectionPageContent />
    </Suspense>
  );
}
