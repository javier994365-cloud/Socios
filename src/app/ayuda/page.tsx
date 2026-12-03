import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, CircleHelp } from "lucide-react";
import { AccountIdentity } from "@/app/account-identity";

function HelpScreenshot({ src, alt, caption, width, height }: {
  src: string;
  alt: string;
  caption: string;
  width: number;
  height: number;
}) {
  return (
    <figure className="help-screenshot">
      <Image src={src} alt={alt} width={width} height={height} sizes="(max-width: 760px) 100vw, 900px" />
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

const faqSections = [
  {
    id: "acceso",
    title: "Acceso y cuenta",
    questions: [
      {
        question: "¿Cómo ingreso al sistema?",
        answer: (
          <>
            <ol>
              <li>En la pantalla de inicio, escribí tu usuario y contraseña.</li>
              <li>Presioná <strong>Ingresar</strong>. Si te asignaron una clave temporal, el sistema te pedirá cambiarla.</li>
            </ol>
            <p>Si no podés ingresar, revisá que no haya espacios antes o después del usuario. Si el problema continúa, contactá a Administración.</p>
          </>
        ),
      },
      {
        question: "¿Cómo cambio o restablezco mi contraseña?",
        answer: (
          <p>Para cambiarla, usá <strong>Cambiar clave</strong> en la barra superior e ingresá la contraseña actual y la nueva dos veces. La clave nueva debe tener al menos 12 caracteres. Si la olvidaste, pedile a Administración que asigne una clave temporal; tendrás que cambiarla al ingresar.</p>
        ),
      },
    ],
  },
  {
    id: "padron",
    title: "Padrón de socios",
    questions: [
      {
        question: "¿Cómo busco a una persona?",
        answer: (
          <>
            <ol>
              <li>En el padrón, escribí el número de socio, DNI, apellido o nombre en el buscador.</li>
              <li>Elegí <strong>Todos</strong>, <strong>Activos</strong> o <strong>Bajas</strong> para filtrar.</li>
              <li>Seleccioná una fila para abrir la ficha. Para volver a ver todos los resultados, borrá la búsqueda.</li>
            </ol>
            <HelpScreenshot
              src="/ayuda/buscar-socio-demo.png"
              alt="Padrón filtrado para mostrar solo un socio ficticio de demostración"
              caption="Ejemplo de búsqueda con un registro ficticio de demostración."
              width={696}
              height={269}
            />
          </>
        ),
      },
      {
        question: "¿Cómo agrego o corrijo una ficha?",
        answer: (
          <>
            <p>Secretaría y Administración pueden crear fichas. Cobradores también pueden editarlas, pero no crear nuevas.</p>
            <ol>
              <li>Para crear una ficha, presioná <strong>Nuevo socio</strong> y completá el número de socio y el DNI, que son obligatorios. El teléfono empieza con <strong>3446-</strong>; completá el resto o cambiá la característica si corresponde. Marcá <strong>Imprimir ficha al crear</strong> si también querés descargar el PDF.</li>
              <li>Después de crear el socio, el formulario queda abierto y limpio para cargar el siguiente. Para volver a descargar una ficha existente, abrila y presioná <strong>Ficha PDF</strong>.</li>
              <li>Para corregir una ficha, buscá a la persona y abrila.</li>
              <li>Completá o corregí los datos y presioná <strong>Guardar cambios</strong>.</li>
            </ol>
            <p>El sistema no permite repetir un número de socio o DNI que ya esté registrado.</p>
            <HelpScreenshot
              src="/ayuda/crear-socio-demo.png"
              alt="Formulario de alta de un socio ficticio"
              caption="Formulario de ejemplo con datos ficticios."
              width={680}
              height={864}
            />
          </>
        ),
      },
      {
        question: "¿Cómo registro una baja?",
        answer: (
          <p>Abrí la ficha del socio, completá la <strong>Fecha de baja</strong> y, si corresponde, el motivo. Presioná <strong>Guardar cambios</strong>. La ficha se conserva en el historial y podés encontrarla con el filtro <strong>Bajas</strong>.</p>
        ),
      },
      {
        question: "¿Cómo exporto o importo socios?",
        answer: (
          <>
            <p><strong>Exportar:</strong> Secretaría y Administración pueden aplicar una búsqueda o filtro y presionar <strong>Exportar</strong>. Se descargan los registros visibles en un archivo CSV.</p>
            <p><strong>Importar:</strong> solo Administración puede cargar un archivo XLSX o CSV desde <strong>Importar Planilla</strong>. La primera fila debe tener encabezados y cada registro necesita número de socio y DNI. Revisá la vista previa antes de confirmar; la importación no modifica fichas existentes.</p>
          </>
        ),
      },
      {
        question: "¿Cómo consulto o imprimo el listado de socios activos?",
        answer: (
          <p>Secretaría y Administración pueden abrir <Link href="/reporte">Listado de Socios Activos</Link> y presionar <strong>Imprimir / Guardar PDF</strong>. El informe incluye todos los socios activos, independientemente de la búsqueda del padrón.</p>
        ),
      },
    ],
  },
  {
    id: "cobranza",
    title: "Cobranza y cuotas",
    questions: [
      {
        question: "¿Cómo configuro el importe de las cuotas?",
        answer: (
          <p>Administración debe entrar en <Link href="/cobranza">Cobranza</Link>, elegir el año, indicar el importe por bimestre y presionar <strong>Guardar importe</strong>. El importe se aplica a los seis períodos del año y queda fijado cuando se registra el primer pago.</p>
        ),
      },
      {
        question: "¿Cómo registro un pago y descargo el recibo?",
        answer: (
          <>
            <ol>
              <li>En <Link href="/cobranza">Cobranza</Link>, buscá y seleccioná al socio.</li>
              <li>Elegí el año y marcá uno o varios períodos pendientes.</li>
              <li>Revisá la fecha y el total, y presioná <strong>Registrar pago</strong>.</li>
              <li>Si preparaste el mensaje, abrí WhatsApp para revisarlo y enviarlo; también podés copiar el texto. En una PC, marcá <strong>Abrir con WhatsApp Web (PC)</strong> antes de registrar el pago.</li>
              <li>Descargá el recibo con el botón correspondiente. Si querés enviarlo, adjuntalo por separado en WhatsApp.</li>
            </ol>
            <HelpScreenshot
              src="/ayuda/registrar-pago-pasos-demo.png"
              alt="Pantalla de cobranza con un período seleccionado para el socio ficticio"
              caption="Ejemplo de selección de un período pendiente para el socio de demostración."
              width={888}
              height={339}
            />
            <HelpScreenshot
              src="/ayuda/pago-registrado-demo.png"
              alt="Aviso de que se generó un recibo ficticio"
              caption="Después de registrar el pago, se confirma la generación del recibo."
              width={888}
              height={65}
            />
          </>
        ),
      },
      {
        question: "¿El recibo se envía automáticamente por WhatsApp?",
        answer: (
          <p>No. El pago se registra primero y el recibo PDF se descarga con su botón. Si marcaste <strong>Preparar mensaje para WhatsApp</strong>, podés abrir WhatsApp con el texto listo o copiar el mensaje; revisá los datos y presioná enviar. El recibo PDF se adjunta por separado.</p>
        ),
      },
      {
        question: "¿Cómo consulto las cuotas pendientes?",
        answer: (
          <>
            <ol>
              <li>Administración, Secretaría y Cobradores pueden abrir <Link href="/informes/deudas">Socios con deuda</Link>.</li>
              <li>Elegí el año y presioná <strong>Consultar año</strong>.</li>
              <li>En el detalle, <strong>_</strong> indica una cuota pendiente y <strong>P</strong> una cuota pagada. Presioná <strong>Descargar PDF</strong> para guardar el informe.</li>
            </ol>
            <HelpScreenshot
              src="/ayuda/cuotas-pendientes-demo.png"
              alt="Informe de cuotas pendientes con un socio ficticio, una cuota pagada y cinco pendientes"
              caption="Vista de demostración: P señala el período pagado y _ los períodos pendientes."
              width={965}
              height={383}
            />
          </>
        ),
      },
    ],
  },
  {
    id: "rendiciones",
    title: "Rendiciones e informes",
    questions: [
      {
        question: "¿Cómo presento una rendición?",
        answer: (
          <>
            <ol>
              <li>Entrá en <Link href="/rendiciones">Mis rendiciones</Link> o <strong>Control de rendiciones</strong>.</li>
              <li>Revisá y marcá los pagos que estás entregando; el sistema calcula el total esperado.</li>
              <li>Presioná <strong>Presentar rendición</strong>. Podés rendir el resto de los pagos más adelante.</li>
            </ol>
            <HelpScreenshot
              src="/ayuda/presentar-rendicion-demo.png"
              alt="Rendición preparada con un pago ficticio seleccionado"
              caption="Ejemplo de una rendición preparada con un pago ficticio; la captura no confirma la entrega."
              width={903}
              height={221}
            />
          </>
        ),
      },
      {
        question: "¿Cómo confirmo el dinero recibido?",
        answer: (
          <p>Secretaría y Administración pueden abrir una rendición pendiente, revisar los pagos, ingresar el importe contado y presionar <strong>Confirmar dinero recibido</strong>. Si hay una diferencia, deben explicar el motivo antes de confirmar.</p>
        ),
      },
      {
        question: "¿Dónde consulto los informes de cobranza?",
        answer: (
          <p>Administración y Secretaría pueden abrir <Link href="/informes/cobranza">Informes de cobranza</Link>, seleccionar un año y consultar los totales por período y cobrador. Desde allí también pueden imprimir o guardar el informe en PDF.</p>
        ),
      },
    ],
  },
  {
    id: "ayuda",
    title: "Administración y solución de problemas",
    questions: [
      {
        question: "¿Cómo creo o desactivo una cuenta de usuario?",
        answer: (
          <>
            <p>Solo Administración tiene acceso a <Link href="/usuarios">Administrar usuarios</Link>. Allí puede crear cuentas, asignar roles, activar o desactivar usuarios y restablecer contraseñas. Las claves temporales deben entregarse directamente a la persona correspondiente.</p>
            <HelpScreenshot
              src="/ayuda/crear-cuenta-demo.png"
              alt="Formulario de creación de una cuenta ficticia de Cobrador"
              caption="Alta de una cuenta ficticia; la contraseña aparece oculta."
              width={903}
              height={168}
            />
            <HelpScreenshot
              src="/ayuda/modificar-cuenta-demo.png"
              alt="Cuenta ficticia con el rol Secretaría seleccionado"
              caption="Ejemplo de cambio de rol en una cuenta de demostración."
              width={903}
              height={145}
            />
            <HelpScreenshot
              src="/ayuda/desactivar-cuenta-demo.png"
              alt="Cuenta ficticia desactivada"
              caption="La cuenta usada para estas capturas quedó desactivada."
              width={903}
              height={145}
            />
          </>
        ),
      },
      {
        question: "¿Qué hago si una operación falla o no encuentro un socio?",
        answer: (
          <ul>
            <li>Si no aparece una persona, borrá la búsqueda y probá con el DNI o número de socio; también revisá el filtro seleccionado.</li>
            <li>Si no podés guardar, leé el mensaje en pantalla y verificá los datos antes de volver a intentar.</li>
            <li>Si registraste un pago o una rendición y aparece un error, comprobá primero si la operación quedó guardada para evitar duplicarla.</li>
            <li>Si el problema continúa, anotá el mensaje y pedí ayuda a la persona encargada del sistema.</li>
          </ul>
        ),
      },
      {
        question: "¿Cómo protejo los datos del padrón?",
        answer: (
          <p>No compartas tu contraseña. Cerrá la sesión al terminar, especialmente si usás una computadora compartida, y guardá los archivos exportados únicamente en lugares autorizados.</p>
        ),
      },
    ],
  },
];

export default function HelpPage() {
  return (
    <main className="help-page">
      <header className="help-toolbar">
        <Link href="/" className="report-back"><ArrowLeft size={16} />Volver al padrón</Link>
        <AccountIdentity />
      </header>
      <section className="help-content">
        <header className="help-heading">
          <p className="eyebrow"><CircleHelp size={14} /> GUÍA DEL SISTEMA</p>
          <h1>Ayuda y preguntas frecuentes</h1>
          <p>Elegí una pregunta para ver los pasos del proceso. Algunas opciones dependen de tu rol.</p>
        </header>
        <nav className="help-category-nav" aria-label="Temas de ayuda">
          {faqSections.map((section) => <a key={section.id} href={`#${section.id}`}>{section.title}</a>)}
        </nav>
        <div className="help-categories">
          {faqSections.map((section) => (
            <section className="help-category" id={section.id} key={section.id}>
              <h2>{section.title}</h2>
              <div className="help-questions">
                {section.questions.map(({ question, answer }) => (
                  <details className="help-question" key={question}>
                    <summary>{question}</summary>
                    <div className="help-answer">{answer}</div>
                  </details>
                ))}
              </div>
            </section>
          ))}
        </div>
        <p className="help-note">Las capturas usan datos ficticios de demostración. No compartas contraseñas ni datos personales por canales no autorizados.</p>
      </section>
    </main>
  );
}
