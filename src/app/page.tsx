"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowDownToLine, ArrowLeft, ArrowRight, BadgePlus, Check, CircleAlert, CircleHelp, CreditCard,
  FileSpreadsheet, Filter, KeyRound, LogOut, Menu, Plus, Printer, Search, ShieldCheck, UserRound, Users, Wrench, X,
} from "lucide-react";
import { blankMember, type Member, type MemberInput, type UserRole } from "@/lib/types";
import { ThemeSelector } from "@/app/theme-selector";

type SessionState = "loading" | "setup" | "login" | "ready" | "error";
type Dialog = "member" | "import" | null;
type SessionUser = { username: string; role: UserRole; mustChangePassword: boolean };

function roleLabel(role: UserRole) {
  if (role === "administrador") return "Administrador";
  if (role === "cobrador") return "Cobrador";
  if (role === "secretaria") return "Secretaría";
  return "Consulta";
}

function displayName(member: Member | MemberInput) {
  return [member.apellido, member.nombre].filter(Boolean).join(", ") || "Sin nombre cargado";
}

function dateOnlyValue(date: string | null) {
  const datePart = date?.trim().match(/^(\d{4}-\d{2}-\d{2})(?:$|T)/)?.[1];
  if (!datePart) return null;
  const parsedDate = new Date(`${datePart}T00:00:00Z`);
  if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== datePart) return null;
  return datePart;
}

function dateLabel(date: string | null) {
  if (!date) return "—";
  const datePart = dateOnlyValue(date);
  if (!datePart) return "Fecha inválida";
  const parsedDate = new Date(`${datePart}T00:00:00Z`);
  return new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone: "UTC" }).format(parsedDate);
}

function filenamePart(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "sin-apellido";
}

async function downloadMemberSheet(member: MemberInput) {
  const { jsPDF } = await import("jspdf");
  const document = new jsPDF({ unit: "mm", format: "a4" });
  const card = { x: 20, y: 8, width: 170, height: 140 };
  const left = card.x + 10;
  const right = card.x + card.width - 10;
  const columnGap = 10;
  const columnWidth = (card.width - 20 - columnGap) / 2;
  const rightColumn = left + columnWidth + columnGap;

  document.setDrawColor(73, 91, 79);
  document.setLineWidth(0.5);
  document.roundedRect(card.x, card.y, card.width, card.height, 2, 2);
  document.setTextColor(33, 54, 43);
  document.setFont("helvetica", "bold");
  document.setFontSize(28);
  document.text("Compartir", 105, card.y + 16, { align: "center" });
  document.setFont("helvetica", "normal");
  document.setFontSize(11);
  document.text("Centro Jubilados y Pensionados", 105, card.y + 25, { align: "center" });
  document.text("Provinciales de Urdinarrain", 105, card.y + 31, { align: "center" });
  document.setDrawColor(175, 186, 177);
  document.line(left, card.y + 37, right, card.y + 37);

  const memberName = [member.apellido, member.nombre].filter(Boolean).join(", ") || "—";
  document.setFont("helvetica", "bold");
  document.setTextColor(33, 54, 43);
  document.setFontSize(27);
  while (document.getFontSize() > 17 && document.getTextWidth(memberName) > card.width - 20) {
    document.setFontSize(document.getFontSize() - 0.5);
  }
  document.text(memberName, left, card.y + 49, { maxWidth: card.width - 20 });

  document.setFont("helvetica", "bold");
  document.setFontSize(7);
  document.setTextColor(105, 119, 108);
  document.text("N.º DE SOCIO", left, card.y + 57);
  document.text("DNI", rightColumn, card.y + 57);
  document.setTextColor(33, 54, 43);
  document.setFontSize(16);
  document.text(member.numeroSocio ? String(member.numeroSocio).padStart(3, "0") : "—", left, card.y + 66);
  document.text(member.dni || "—", rightColumn, card.y + 66, { maxWidth: columnWidth });
  document.setDrawColor(175, 186, 177);
  document.line(left, card.y + 71, right, card.y + 71);

  function drawField(label: string, value: string | null, x: number, y: number, width: number) {
    document.setTextColor(105, 119, 108);
    document.setFont("helvetica", "bold");
    document.setFontSize(7);
    document.text(label.toLocaleUpperCase("es-AR"), x, y);
    document.setTextColor(33, 54, 43);
    document.setFont("helvetica", "normal");
    document.setFontSize(13);
    const text = value?.trim() || "—";
    while (document.getFontSize() > 10 && document.getTextWidth(text) > width) {
      document.setFontSize(document.getFontSize() - 0.5);
    }
    document.text(text, x, y + 4, { maxWidth: width });
  }

  drawField("Tipo", member.tipoSocio, left, card.y + 82, columnWidth);
  drawField("Fecha de nacimiento", member.fechaNacimiento ? dateLabel(member.fechaNacimiento) : null,
    rightColumn, card.y + 82, columnWidth);
  drawField("Domicilio", member.domicilio, left, card.y + 97, card.width - 20);
  drawField("Teléfono", member.telefono, left, card.y + 112, columnWidth);
  drawField("Localidad", member.localidad, rightColumn, card.y + 112, columnWidth);
  drawField("Legajo", member.numeroLegajo, left, card.y + 127, columnWidth);
  const signatureWidth = 35;
  const signatureX = right - signatureWidth;
  drawField("Acta", member.numeroActa, rightColumn, card.y + 127, signatureX - rightColumn - 5);
  document.setDrawColor(105, 119, 108);
  for (let x = signatureX; x < right; x += 2) {
    document.line(x, card.y + 133, Math.min(x + 1, right), card.y + 133);
  }
  document.setFont("helvetica", "normal");
  document.setFontSize(8);
  document.setTextColor(105, 119, 108);
  document.text("Firma Socio", signatureX + signatureWidth / 2, card.y + 137, { align: "center" });

  document.save(`ficha-socio-${String(member.numeroSocio || 0).padStart(3, "0")}-${filenamePart(member.apellido ?? "")}.pdf`);
}

function dateInputValue(date: string | null) {
  return dateOnlyValue(date) ?? "";
}

function newMemberForm(): MemberInput {
  return {
    ...blankMember,
    sexo: "Femenino",
    tipoSocio: "Jubilado",
    localidad: "Urdinarrain",
    telefono: "3446-",
  };
}

function csvEscape(value: unknown) {
  const text = value === null || value === undefined ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function LoginScreen({ onLogin }: { onLogin: (user: SessionUser) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    const result = await response.json();
    setBusy(false);
    if (!response.ok) {
      setError(result.error ?? "No se pudo iniciar sesión.");
      return;
    }
    onLogin(result.user);
  }

  return (
    <main className="gate-screen">
      <div className="gate-mark"><Users size={22} strokeWidth={1.8} /></div>
      <p className="eyebrow">CENTRO DE JUBILADOS</p>
      <h1>El padrón,<br />en orden.</h1>
      <p className="gate-copy">Administración de socios</p>
      <form className="login-form" onSubmit={submit}>
        <label htmlFor="login-username">Usuario</label>
        <input id="login-username" type="text" autoComplete="username" value={username}
          onChange={(event) => setUsername(event.target.value)} required autoFocus />
        <label htmlFor="admin-password">Contraseña</label>
        <input id="admin-password" type="password" autoComplete="current-password" value={password}
          onChange={(event) => setPassword(event.target.value)} required />
        {error && <p className="form-error">{error}</p>}
        <button className="button button-primary full-button" type="submit" disabled={busy}>
          {busy ? "Ingresando…" : "Ingresar"}<ArrowRight size={17} />
        </button>
      </form>
      <Link href="/ayuda" className="gate-help-link"><CircleHelp size={15} />Ayuda y preguntas frecuentes</Link>
      <p className="gate-foot"><ShieldCheck size={14} /> Acceso privado para la comisión</p>
    </main>
  );
}

function PasswordChangeForm({ user, forced, onClose, onChanged, onLogout }: {
  user: SessionUser;
  forced: boolean;
  onClose?: () => void;
  onChanged: () => void;
  onLogout?: () => void;
}) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (newPassword !== confirmation) {
      setError("Las contraseñas nuevas no coinciden.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo cambiar la contraseña.");
      onChanged();
    } catch (changeError) {
      setError(changeError instanceof Error ? changeError.message : "No se pudo cambiar la contraseña.");
    } finally {
      setBusy(false);
    }
  }

  const form = (
    <form className="password-change-form" onSubmit={submit}>
      <label className="field">
        <span>Contraseña actual</span>
        <input type="password" autoComplete="current-password" value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)} minLength={1} maxLength={256} required />
      </label>
      <label className="field">
        <span>Nueva contraseña (mínimo 12 caracteres)</span>
        <input type="password" autoComplete="new-password" value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)} minLength={12} maxLength={256} required />
      </label>
      <label className="field">
        <span>Repetir nueva contraseña</span>
        <input type="password" autoComplete="new-password" value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)} minLength={12} maxLength={256} required />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="modal-actions">
        {!forced && <button type="button" className="button button-quiet" onClick={onClose}>Cancelar</button>}
        <button type="submit" className={`button button-primary${forced ? " full-button" : ""}`} disabled={busy}>
          {busy ? "Guardando…" : forced ? "Cambiar contraseña y continuar" : "Guardar contraseña"}
        </button>
      </div>
    </form>
  );

  if (forced) {
    return (
      <main className="gate-screen">
        <div className="gate-mark"><KeyRound size={22} /></div>
        <p className="eyebrow">SEGURIDAD DE LA CUENTA</p>
        <h1>Cambiá tu contraseña</h1>
        <p className="gate-copy">Hola, {user.username} ({roleLabel(user.role)}). La clave temporal debe cambiarse antes de continuar.</p>
        {form}
        <button type="button" className="button button-quiet password-logout" onClick={onLogout}>Cerrar sesión</button>
      </main>
    );
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose?.()}>
      <section className="modal password-change-modal" role="dialog" aria-modal="true" aria-labelledby="password-change-title">
        <div className="modal-head">
          <div><p className="eyebrow">SEGURIDAD DE LA CUENTA</p><h2 id="password-change-title">Cambiar contraseña</h2></div>
          <button className="icon-button" onClick={onClose} aria-label="Cerrar"><X size={19} /></button>
        </div>
        <p className="password-change-identity">Usuario: <strong>{user.username}</strong> · {roleLabel(user.role)}</p>
        {form}
      </section>
    </div>
  );
}

function SetupScreen() {
  return (
    <main className="setup-screen">
      <div className="gate-mark"><Users size={22} /></div>
      <p className="eyebrow">CENTRO DE JUBILADOS</p>
      <h1>Un último paso<br />antes de empezar.</h1>
      <p className="setup-copy">Configurá Neon y el acceso de administración para habilitar el padrón.</p>
      <div className="setup-list">
        <p><span>01</span> Copiá <code>.env.example</code> como <code>.env.local</code>.</p>
        <p><span>02</span> Completá la URL de Neon, la contraseña inicial de <code>admin</code> y el secreto de sesión.</p>
        <p><span>03</span> Ejecutá <code>db/schema.sql</code> en el SQL Editor de Neon.</p>
      </div>
      <p className="gate-foot"><ShieldCheck size={14} /> La URL de la base queda solo en el servidor</p>
    </main>
  );
}

function MemberDialog({ member, canEdit, onClose, onSaved, onCreated }: {
  member: Member | null;
  canEdit: boolean;
  onClose: () => void;
  onSaved: () => void;
  onCreated: () => void;
}) {
  const [form, setForm] = useState<MemberInput>(() => member ? { ...member } : newMemberForm());
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [pdfError, setPdfError] = useState("");
  const [printAfterCreate, setPrintAfterCreate] = useState(false);

  function update(field: keyof MemberInput, value: string) {
    const nextValue = field === "numeroSocio" ? (value ? Number(value) : 0) : value || null;
    setForm((current) => ({ ...current, [field]: nextValue }) as MemberInput);
  }

  async function printMemberSheet() {
    setPdfError("");
    setPrinting(true);
    try {
      await downloadMemberSheet(form);
    } catch (cause) {
      setPdfError(cause instanceof Error ? cause.message : "No se pudo generar la ficha en PDF.");
    } finally {
      setPrinting(false);
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setPdfError("");
    const changedFields: Partial<MemberInput> = {};
    if (member) {
      for (const field of Object.keys(form) as (keyof MemberInput)[]) {
        if (form[field] !== member[field]) Object.assign(changedFields, { [field]: form[field] });
      }
      if (!Object.keys(changedFields).length) {
        onSaved();
        return;
      }
    }
    setBusy(true);
    try {
      const newMemberData = {
        ...form,
        numeroSocio: Number(form.numeroSocio),
        telefono: form.telefono?.trim() === "3446-" ? null : form.telefono,
      };
      const response = await fetch(member ? `/api/members/${member.id}` : "/api/members", {
        method: member ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(member ? changedFields : newMemberData),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error ?? "No se pudo guardar el socio.");
        return;
      }
      if (member) {
        onSaved();
        return;
      }

      const shouldPrint = printAfterCreate;
      setForm(newMemberForm());
      setPrintAfterCreate(false);
      onCreated();
      if (shouldPrint) {
        setPrinting(true);
        try {
          await downloadMemberSheet(form);
          setSuccess("Socio creado y ficha generada. El formulario está listo para cargar otro socio.");
        } catch (cause) {
          const reason = cause instanceof Error ? `: ${cause.message}` : "";
          setPdfError(`El socio se guardó, pero no se pudo generar la ficha en PDF${reason}`);
        } finally {
          setPrinting(false);
        }
      } else {
        setSuccess("Socio creado. El formulario está listo para cargar otro socio.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo guardar el socio.");
    } finally {
      setBusy(false);
    }
  }

  const textField = (field: keyof MemberInput, label: string, required = false, type = "text") => (
    <label className="field" key={field}>
      <span>{label}{required && canEdit && <b> *</b>}</span>
      <input type={type} required={canEdit && required && (!member || form[field] !== member[field])} disabled={!canEdit}
        value={type === "date" ? dateInputValue(typeof form[field] === "string" ? form[field] : null) : String(form[field] ?? "")}
        onChange={(event) => update(field, event.target.value)} />
    </label>
  );

  const selectField = (field: "sexo" | "tipoSocio", label: string, options: string[]) => (
    <label className="field" key={field}>
      <span>{label}</span>
      <select disabled={!canEdit} value={form[field] ?? ""} onChange={(event) => update(field, event.target.value)}>
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>
  );

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal member-modal" role="dialog" aria-modal="true" aria-labelledby="member-title">
        <div className="modal-head">
        <div><p className="eyebrow">FICHA DE SOCIO</p><h2 id="member-title">{member ? (canEdit ? "Editar registro" : "Consultar ficha") : "Nuevo socio"}</h2></div>
          <button className="icon-button" onClick={onClose} aria-label="Cerrar"><X size={19} /></button>
        </div>
        <form onSubmit={canEdit ? submit : (event) => event.preventDefault()}>
          <div className="form-section-title">Identificación</div>
          <div className="form-grid">
            {textField("numeroSocio", "N.º de socio", true, "number")}
            {textField("dni", "DNI", true)}
            {textField("numeroLegajo", "N.º de legajo")}
            {textField("numeroActa", "N.º de acta")}
          </div>
          <div className="form-section-title">Datos personales</div>
          <div className="form-grid">
            {textField("apellido", "Apellido")}
            {textField("nombre", "Nombre")}
            {selectField("sexo", "Sexo", ["Femenino", "Masculino"])}
            {textField("fechaNacimiento", "Fecha de nacimiento", false, "date")}
            {selectField("tipoSocio", "Tipo de socio", ["Jubilado", "Pensionado"])}
            {textField("telefono", "Teléfono", false, "tel")}
            {textField("domicilio", "Domicilio")}
            {textField("localidad", "Localidad")}
          </div>
          <div className="form-section-title">Vigencia</div>
          <div className="form-grid">
            {textField("fechaAlta", "Fecha de alta", false, "date")}
            {textField("fechaBaja", "Fecha de baja", false, "date")}
            <div className="field field-wide">{textField("motivoBaja", "Motivo de baja")}</div>
          </div>
          {canEdit && <p className="required-note">* Datos obligatorios</p>}
          {error && <p className="form-error">{error}</p>}
          {success && <p className="form-success" role="status">{success}</p>}
          {pdfError && <p className="form-error">{pdfError}</p>}
          {!member && canEdit && <label className="print-option">
            <input type="checkbox" checked={printAfterCreate} onChange={(event) => setPrintAfterCreate(event.target.checked)} />
            Imprimir ficha al crear
          </label>}
          <div className="modal-actions">
            {member && <button type="button" className="button button-outline" onClick={() => void printMemberSheet()} disabled={printing}>
              <Printer size={16} />{printing ? "Generando…" : "Ficha PDF"}
            </button>}
            <button type="button" className="button button-quiet" onClick={onClose}>{canEdit ? "Cancelar" : "Cerrar"}</button>
            {canEdit && <button type="submit" className="button button-primary" disabled={busy}>
              {busy ? "Guardando…" : <>{member ? "Guardar cambios" : "Crear socio"}<Check size={16} /></>}
            </button>}
          </div>
        </form>
      </section>
    </div>
  );
}

type ImportResult = {
  members: MemberInput[];
  valid: number;
  duplicates: number;
  rejected: number;
  errors: { rowNumber: number; message: string; fields: { column: string; value: string }[] }[];
};

function ImportDialog({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function chooseFile(file?: File) {
    if (!file) return;
    setBusy(true);
    setError("");
    setSuccess("");
    setPreview(null);
    const formData = new FormData();
    formData.set("file", file);
    const response = await fetch("/api/import", { method: "POST", body: formData });
    const result = await response.json();
    setBusy(false);
    if (!response.ok) {
      setError(result.error ?? "No se pudo leer la planilla.");
      return;
    }
    setPreview(result);
  }

  async function confirmImport() {
    if (!preview) return;
    setBusy(true);
    setError("");
    const response = await fetch("/api/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "confirm", members: preview.members }),
    });
    const result = await response.json();
    setBusy(false);
    if (!response.ok) {
      setError(result.error ?? "No se pudo completar la importación.");
      return;
    }
    setSuccess(`Se importaron ${result.inserted} socios${result.duplicates ? `; ${result.duplicates} ya existían y se omitieron` : ""}.`);
    setPreview(null);
    onImported();
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal import-modal" role="dialog" aria-modal="true" aria-labelledby="import-title">
        <div className="modal-head">
          <div><p className="eyebrow">CARGA DE DATOS</p><h2 id="import-title">Importar planilla</h2></div>
          <button className="icon-button" onClick={onClose} aria-label="Cerrar"><X size={19} /></button>
        </div>
        <p className="modal-intro">Cargá un archivo XLSX o CSV separado por coma o punto y coma. La primera fila debe contener los encabezados.</p>
        <input ref={inputRef} className="visually-hidden" type="file" accept=".xlsx,.csv" onChange={(event) => chooseFile(event.target.files?.[0])} />
        <button className="drop-zone" onClick={() => inputRef.current?.click()} disabled={busy}>
          <FileSpreadsheet size={24} strokeWidth={1.5} />
          <strong>{busy ? "Procesando planilla…" : "Elegir archivo"}</strong>
          <span>Formato .xlsx o .csv · Hasta 5 MB</span>
        </button>
        <p className="import-columns">Columnas reconocidas: N.º Socio, N.º Legajo, N.º Acta, Apellido, Nombre, DNI, Sexo, Fecha Nacimiento, Tipo Socio, Domicilio, Localidad, Teléfono, Fecha Alta, Fecha Baja y Motivo Baja.</p>
        {preview && <div className="preview-summary">
          <div><Check size={16} /><strong>{preview.valid}</strong><span>listas para importar</span></div>
          <div><Filter size={16} /><strong>{preview.duplicates}</strong><span>duplicadas / existentes</span></div>
          <div><CircleAlert size={16} /><strong>{preview.rejected}</strong><span>filas con errores</span></div>
          {preview.members.length > 0 && <div className="preview-table-wrap">
            <p>Primeras filas incluidas</p>
            <table><thead><tr><th>N.º</th><th>APELLIDO Y NOMBRE</th><th>DNI</th><th>LOCALIDAD</th></tr></thead>
              <tbody>{preview.members.slice(0, 5).map((member) => <tr key={`${member.numeroSocio}-${member.dni}`}>
                <td>{member.numeroSocio}</td><td>{displayName(member)}</td><td>{member.dni}</td><td>{member.localidad || "—"}</td>
              </tr>)}</tbody>
            </table>
          </div>}
          {preview.errors.length > 0 && <div className="import-error-log">
            <strong>Detalle de filas con error</strong>
            <ul>{preview.errors.map((item) => <li key={item.rowNumber}>
              <b>Fila {item.rowNumber}:</b> {item.message}
              <p>{item.fields.map((field) => `${field.column}: ${field.value}`).join(" | ")}</p>
            </li>)}</ul>
            {preview.rejected > preview.errors.length && <span>Se muestran las primeras {preview.errors.length} de {preview.rejected} filas rechazadas.</span>}
          </div>}
        </div>}
        {error && <p className="form-error">{error}</p>}
        {success && <p className="success-message"><Check size={16} />{success}</p>}
        <div className="modal-actions">
          <button className="button button-quiet" onClick={onClose}>Cerrar</button>
          {preview && <button className="button button-primary" onClick={confirmImport} disabled={busy || preview.valid === 0}>
            Confirmar importación <ArrowRight size={16} />
          </button>}
        </div>
      </section>
    </div>
  );
}

function SessionErrorScreen({ message }: { message: string }) {
  return (
    <main className="setup-screen">
      <div className="gate-mark"><CircleAlert size={22} /></div>
      <p className="eyebrow">VERIFICACIÓN DE ACCESO</p>
      <h1>No se pudo verificar la sesión.</h1>
      <p className="setup-copy">{message}</p>
      <p className="setup-copy">Si la aplicación se actualizó recientemente, verificá que el esquema actualizado esté aplicado en Neon y que el servicio tenga sus variables de entorno configuradas.</p>
      <button className="button button-primary" onClick={() => window.location.reload()}>Volver a intentar</button>
    </main>
  );
}

export default function Home() {
  const [session, setSession] = useState<SessionState>("loading");
  const [sessionError, setSessionError] = useState("");
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [membersLoaded, setMembersLoaded] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "inactive">("all");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [selected, setSelected] = useState<Member | null>(null);
  const [loadError, setLoadError] = useState("");
  const [mobileNav, setMobileNav] = useState(false);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);

  async function loadMembers() {
    setLoadError("");
    const response = await fetch("/api/members");
    if (response.status === 401) {
      setCurrentUser(null);
      setSession("login");
      setMembersLoaded(true);
      return;
    }
    const result = await response.json();
    if (!response.ok) {
      setLoadError(result.error ?? "No se pudo cargar el padrón.");
      setMembersLoaded(true);
      return;
    }
    setMembers(result);
    setMembersLoaded(true);
  }

  useEffect(() => {
    let active = true;
    fetch("/api/auth/session").then(async (response) => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo verificar la sesión.");
      return result;
    }).then(async (result) => {
      if (!active) return;
      if (!result.configured) {
        setSession("setup");
      } else if (result.authenticated && result.user) {
        setCurrentUser(result.user);
        setSession("ready");
        if (!result.user.mustChangePassword) await loadMembers();
      } else {
        setCurrentUser(null);
        setSession("login");
      }
    }).catch((error: unknown) => {
      if (active) {
        setSessionError(error instanceof Error ? error.message : "No se pudo verificar la sesión.");
        setSession("error");
      }
    });
    return () => { active = false; };
  }, []);

  const activeCount = members.filter((member) => !member.fechaBaja).length;
  const inactiveCount = members.length - activeCount;
  const isAdministrator = currentUser?.role === "administrador";
  const isCashier = currentUser?.role === "cobrador";
  const canReviewRenditions = isAdministrator || currentUser?.role === "secretaria";
  const canCharge = isAdministrator || currentUser?.role === "cobrador" || currentUser?.role === "secretaria";
  const canImportMembers = isAdministrator;
  const canCreateMembers = isAdministrator || currentUser?.role === "secretaria";
  const canEditMembers = canCreateMembers || currentUser?.role === "cobrador";
  const canExportMembers = canCreateMembers;
  const canSeeReport = canExportMembers;
  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("es-AR");
    return members.filter((member) => {
      const matchesStatus = filter === "all" || (filter === "active" ? !member.fechaBaja : Boolean(member.fechaBaja));
      const haystack = [member.numeroSocio, member.dni, member.apellido, member.nombre, member.localidad]
        .join(" ").toLocaleLowerCase("es-AR");
      return matchesStatus && (!needle || haystack.includes(needle));
    });
  }, [members, query, filter]);

  function openNew() {
    setSelected(null);
    setDialog("member");
  }

  function openEdit(member: Member) {
    setSelected(member);
    setDialog("member");
  }

  useEffect(() => {
    if (session !== "ready" || !membersLoaded || loadError) return;
    const url = new URL(window.location.href);
    const memberId = url.searchParams.get("editMember");
    if (!memberId) return;
    window.history.replaceState(null, "", url.pathname);
    const member = members.find((item) => item.id === memberId);
    if (member) {
      openEdit(member);
    } else {
      setLoadError("No se encontró el socio que querías modificar.");
    }
  }, [session, members, membersLoaded, loadError]);

  useEffect(() => {
    if (session !== "ready" || !currentUser || currentUser.mustChangePassword) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("changePassword") !== "1") return;
    window.history.replaceState(null, "", url.pathname);
    setPasswordDialogOpen(true);
  }, [session, currentUser]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setCurrentUser(null);
    setSession("login");
    setMembers([]);
    setPasswordDialogOpen(false);
  }

  function exportMembers() {
    const headers = ["N° Socio", "N° Legajo", "N° Acta", "Apellido", "Nombre", "DNI", "Sexo", "Fecha Nacimiento", "Tipo Socio", "Domicilio", "Localidad", "Teléfono", "Fecha Alta", "Fecha Baja", "Motivo Baja"];
    const rows = filtered.map((member) => [member.numeroSocio, member.numeroLegajo, member.numeroActa,
      member.apellido, member.nombre, member.dni, member.sexo, member.fechaNacimiento, member.tipoSocio,
      member.domicilio, member.localidad, member.telefono, member.fechaAlta, member.fechaBaja, member.motivoBaja]);
    const content = [headers, ...rows].map((row) => row.map(csvEscape).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", content], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "padron-socios.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  if (session === "loading") return <main className="loading-screen"><span className="loading-dot" />Cargando padrón</main>;
  if (session === "setup") return <SetupScreen />;
  if (session === "error") return <SessionErrorScreen message={sessionError} />;
  if (session === "login") return <LoginScreen onLogin={(user) => {
    setCurrentUser(user);
    setSession("ready");
    if (!user.mustChangePassword) loadMembers();
  }} />;
  if (currentUser?.mustChangePassword) return <PasswordChangeForm user={currentUser} forced
    onChanged={() => {
      setCurrentUser((current) => current ? { ...current, mustChangePassword: false } : current);
      void loadMembers();
    }} onLogout={logout} />;

  return (
    <main className="app-shell">
      {mobileNav && <button type="button" className="sidebar-backdrop" aria-label="Cerrar menú" onClick={() => setMobileNav(false)} />}
      <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
        <div className="brand-lockup"><div className="brand-icon"><Users size={20} /></div><div><strong>Centro de Jubilados</strong><span>Administración</span></div></div>
        <div className="side-label">GESTIÓN</div>
        <button className="nav-item nav-item-active" onClick={() => setMobileNav(false)}><Users size={17} />Padrón de socios<span className="nav-count">{members.length}</span></button>
        {canImportMembers && <button className="nav-item" onClick={() => { setDialog("import"); setMobileNav(false); }}><ArrowDownToLine size={17} />Importar Planilla</button>}
        {canCharge && <Link className="nav-item" href="/cobranza" onClick={() => setMobileNav(false)}><CreditCard size={17} />Cobranza</Link>}
        {(canCharge || canReviewRenditions) && <Link className="nav-item" href="/rendiciones" onClick={() => setMobileNav(false)}><FileSpreadsheet size={17} />{canReviewRenditions ? "Control de rendiciones" : "Mis rendiciones"}</Link>}
        {canReviewRenditions && <Link className="nav-item" href="/informes/cobranza" onClick={() => setMobileNav(false)}><Printer size={17} />Informes de cobranza</Link>}
        {canCharge && <Link className="nav-item" href="/informes/deudas" onClick={() => setMobileNav(false)}><Printer size={17} />Socios con deuda</Link>}
        {canSeeReport && <Link className="nav-item" href="/reporte" onClick={() => setMobileNav(false)}><Printer size={17} />Listado de Socios Activos</Link>}
        {isAdministrator && <Link className="nav-item" href="/usuarios" onClick={() => setMobileNav(false)}><UserRound size={17} />Administrar usuarios</Link>}
        {isAdministrator && <Link className="nav-item" href="/mantenimiento" onClick={() => setMobileNav(false)}><Wrench size={17} />Mantenimiento</Link>}
        <Link className="nav-item" href="/ayuda" onClick={() => setMobileNav(false)}><CircleHelp size={17} />Ayuda y preguntas frecuentes</Link>
        <div className="sidebar-bottom">
          <div className="sidebar-appearance">
            <ThemeSelector location="sidebar" />
          </div>
          <div className="privacy-note"><ShieldCheck size={17} /><span>Acceso privado<br />Datos protegidos</span></div>
          <button className="nav-item logout-item" onClick={logout}><LogOut size={17} />Cerrar sesión</button>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={() => setMobileNav((value) => !value)}
            aria-label={mobileNav ? "Cerrar menú" : "Abrir menú"} aria-expanded={mobileNav}>
            {mobileNav ? <X size={20} /> : <Menu size={20} />}
          </button>
          <div className="breadcrumb"><span>Gestión</span><span className="breadcrumb-separator">/</span><strong>Socios</strong></div>
          <div className="topbar-user">
            <span className="user-avatar"><UserRound size={16} /></span>
            <span className="topbar-user-info"><strong>{currentUser?.username}</strong><small>{currentUser ? roleLabel(currentUser.role) : ""}</small></span>
            <button type="button" className="topbar-password-button" aria-label="Cambiar clave"
              onClick={() => setPasswordDialogOpen(true)}>
              <KeyRound size={15} />Cambiar clave
            </button>
          </div>
        </header>

        <section className="content-area">
          <div className="page-heading">
            <div><p className="eyebrow">REGISTRO INSTITUCIONAL</p><h1>Padrón de socios</h1><p className="page-subtitle">{canEditMembers ? "Altas, datos y estado de membresía en un solo lugar." : "Consulta del padrón de socios en modo solo lectura."}</p></div>
            <div className="heading-actions">
              {canExportMembers && <button className="button button-outline" onClick={exportMembers} disabled={!filtered.length}><ArrowDownToLine size={16} />Exportar</button>}
              {canCreateMembers && <button className="button button-primary" onClick={openNew}><Plus size={17} />Nuevo socio</button>}
            </div>
          </div>

          <div className="stats-row">
            <div className="stat-block"><span className="stat-label">TOTAL EN PADRÓN</span><div className="stat-value">{members.length}<span>registros</span></div></div>
            <div className="stat-block"><span className="stat-label">SOCIOS ACTIVOS</span><div className="stat-value">{activeCount}<span>sin fecha de baja</span></div></div>
            <div className="stat-block"><span className="stat-label">DADOS DE BAJA</span><div className="stat-value">{inactiveCount}<span>con historial</span></div></div>
            <div className="stat-aside"><BadgePlus size={19} /><span>El número de socio y el DNI son los únicos datos requeridos.</span></div>
          </div>

          <section className="directory-section">
            <div className="directory-heading"><div><h2>Directorio</h2><p>{filtered.length} {filtered.length === 1 ? "registro" : "registros"}{query ? " encontrados" : " en esta vista"}</p></div></div>
            <div className="table-toolbar">
              <label className="search-box"><Search size={17} /><input placeholder="Buscar por socio, DNI o nombre" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
              <div className="filter-tabs" role="group" aria-label="Filtrar socios">
                <button className={filter === "all" ? "filter-active" : ""} onClick={() => setFilter("all")}>Todos <span>{members.length}</span></button>
                <button className={filter === "active" ? "filter-active" : ""} onClick={() => setFilter("active")}>Activos</button>
                <button className={filter === "inactive" ? "filter-active" : ""} onClick={() => setFilter("inactive")}>Bajas</button>
              </div>
            </div>
            {loadError && <div className="error-banner"><CircleAlert size={17} />{loadError}<button onClick={loadMembers}>Reintentar</button></div>}
            <div className="table-wrap">
              <table className="member-table">
                <thead><tr><th>N.º</th><th>APELLIDO Y NOMBRE</th>{isCashier && <th>COBRAR</th>}<th>DNI</th><th>LOCALIDAD</th><th>TELÉFONO / DIRECCIÓN</th><th>FECHA DE ALTA</th><th>ESTADO</th><th><span className="visually-hidden">Acción</span></th></tr></thead>
                <tbody>
                  {filtered.map((member) => <tr key={member.id} onClick={() => openEdit(member)} tabIndex={0} onKeyDown={(event) => event.key === "Enter" && openEdit(member)}>
                    <td className="member-number" data-label="N.º">{String(member.numeroSocio).padStart(3, "0")}</td>
                    <td data-label="Apellido y nombre"><div className="member-name">{displayName(member)}</div><div className="member-sub">{member.tipoSocio || "Tipo sin informar"}</div></td>
                    {isCashier && <td data-label="Cobrar">
                      <Link className="button button-primary collection-action"
                        href={`/cobranza?memberId=${encodeURIComponent(member.id)}`}
                        onClick={(event) => event.stopPropagation()}>
                        Cobrar
                      </Link>
                    </td>}
                    <td className="member-dni" data-label="DNI">{member.dni}</td>
                    <td data-label="Localidad">{member.localidad || <span className="muted-value">Sin informar</span>}</td>
                    <td className="member-contact-cell" data-label="Teléfono / dirección">
                      <div>{member.telefono || <span className="muted-value">Sin teléfono</span>}</div>
                      <div className="member-contact-address">{member.domicilio || <span className="muted-value">Sin dirección</span>}</div>
                    </td>
                    <td data-label="Fecha de alta">{dateLabel(member.fechaAlta)}</td>
                    <td data-label="Estado"><span className={`status-pill ${member.fechaBaja ? "status-inactive" : "status-active"}`}><i />{member.fechaBaja ? "Baja" : "Activo"}</span></td>
                    <td className="member-row-action" data-label="Acción"><button className="row-action" aria-label={`${canEditMembers ? "Editar" : "Consultar"} ${displayName(member)}`} onClick={(event) => { event.stopPropagation(); openEdit(member); }}><ArrowRight size={16} /></button></td>
                  </tr>)}
                </tbody>
              </table>
              {!filtered.length && <div className="empty-state"><div className="empty-icon"><Users size={21} /></div><h3>{query || filter !== "all" ? "No hay resultados" : "El padrón empieza acá"}</h3><p>{query || filter !== "all" ? "Probá con otro término o cambiá el filtro." : canImportMembers ? "Agregá un socio o importá los datos de tu planilla." : canCreateMembers ? "Agregá un socio para completar el padrón." : "No hay socios para mostrar."}</p>{canCreateMembers && !query && filter === "all" && <button className="button button-primary" onClick={openNew}><Plus size={16} />Nuevo socio</button>}</div>}
            </div>
            <div className="table-footer"><span>Mostrando {filtered.length} de {members.length} socios</span><div className="pagination"><button disabled aria-label="Página anterior"><ArrowLeft size={15} /></button><span>1</span><button disabled aria-label="Página siguiente"><ArrowRight size={15} /></button></div></div>
          </section>
          <footer className="page-footer"><span>Centro de Jubilados</span><span>PADRÓN DIGITAL · {new Date().getFullYear()}</span></footer>
        </section>
      </div>
      {dialog === "member" && <MemberDialog member={selected} canEdit={canEditMembers}
        onClose={() => setDialog(null)}
        onSaved={() => { setDialog(null); loadMembers(); }}
        onCreated={() => { void loadMembers(); }} />}
      {dialog === "import" && canImportMembers && <ImportDialog onClose={() => setDialog(null)} onImported={loadMembers} />}
      {passwordDialogOpen && currentUser && <PasswordChangeForm user={currentUser} forced={false}
        onClose={() => setPasswordDialogOpen(false)}
        onChanged={() => {
          setCurrentUser((user) => user ? { ...user, mustChangePassword: false } : user);
          setPasswordDialogOpen(false);
        }} />}
    </main>
  );
}