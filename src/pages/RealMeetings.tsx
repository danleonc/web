import { useState } from "react";
import type { FormEvent } from "react";
import { featuredActivities } from "../data";
import { HeroPhoto } from "../HeroPhoto";
import { encountersHeroPhoto } from "../heroPhotos";
import { useAccount } from "../shared/accounts";
import type { Offering } from "../shared/accounts";
import { GroupReunionInbox } from '../shared/GroupReunions';
import "./RealPlaza.css";

const date = (value: string) => new Intl.DateTimeFormat("es-CL", { dateStyle: "full", timeStyle: "short", timeZone: "America/Santiago" }).format(new Date(value));
export function RealMeetings({ onEnter, onAccess, agenda = false, onBrowse }: { onEnter: (meeting: Offering) => void; onAccess: () => void; agenda?: boolean; onBrowse: () => void }) {
  const account = useAccount();
  const meetings = agenda ? account.activities.filter((meeting) => meeting.mine) : account.activities;
  const paged = account.activityOffset > 0 || account.nextActivityOffset !== null;
  const [theme, setTheme] = useState("cafe"); const [startsAt, setStartsAt] = useState(""); const [capacity, setCapacity] = useState(4);
  const [notice, setNotice] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  async function create(e: FormEvent) {
    e.preventDefault(); setNotice("");
    const start = new Date(startsAt).getTime();
    if (!Number.isFinite(start)) { setNotice("Indica una fecha y hora válidas."); return; }
    if (await account.request("/api/meetings", "POST", { themeId: theme, startsAt: start, capacity })) { setNotice("Convocatoria creada."); setStartsAt(""); }
  }
  return <div className="page-content plaza-page real-plaza">
    {agenda ? <header><p className="eyebrow">PILOTO · TUS RESERVAS</p><h1>Mi agenda</h1><p className="page-description">Revisa tus reservas y entra cuando abra la recepción.</p><button className="button secondary" onClick={onBrowse}>Descubrir encuentros</button></header> : <section className="plaza-welcome plaza-photo-hero"><div className="plaza-welcome-copy"><h1>Encuentros para compartir de verdad.</h1><p>Elige una conversación en grupo y participa a tu ritmo.</p></div><HeroPhoto images={encountersHeroPhoto} alt="Personas compartiendo desde sus propios espacios" /></section>}
    {!account.loaded ? <p role="status">Cargando tu sesión…</p> : !account.account?.canParticipate ? <section className="real-plaza-panel"><h2>Entra a tus encuentros</h2><p>Inicia sesión y confirma tu correo para reservar.</p><button className="button primary" onClick={onAccess}>Entrar a mi cuenta</button></section> : <>
      {!agenda && account.account.moderator && <details className="real-plaza-panel"><summary>Programar un encuentro</summary><form className="real-plaza-form" onSubmit={(e) => void create(e)}>
        <label>Tema<select value={theme} onChange={(e) => setTheme(e.target.value)}>{featuredActivities.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <label>Fecha y hora del encuentro<input type="datetime-local" required value={startsAt} onChange={(e) => setStartsAt(e.target.value)} /></label><p>La fecha ingresada usa la zona horaria de tu dispositivo. Las convocatorias se muestran en horario de Santiago de Chile.</p>
        <label>Cupos<select value={capacity} onChange={(e) => setCapacity(Number(e.target.value))}>{[3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <button className="button primary" disabled={account.busy}>Crear convocatoria</button></form>{notice && <p role="status">{notice}</p>}</details>}
      {account.error && (!account.activityLoadError || account.error !== "No se pudieron actualizar tus encuentros.") && <p role="alert">{account.error}</p>}
      {!agenda && account.account.groupReunionsAvailable && <GroupReunionInbox key={account.account.id} accountId={account.account.id} onChanged={account.refresh}/>}
      <section className="real-plaza-panel"><h2>{agenda ? "Mis reservas" : "Próximos encuentros"}</h2><p>Horarios de Santiago de Chile.</p>
        {!agenda && <button className="button secondary" onClick={onBrowse}>Ver mi agenda</button>}
        {account.activityLoadError && <div><p role="alert">No pudimos cargar los encuentros. Inténtalo de nuevo.</p><button className="button secondary" disabled={account.busy} onClick={account.retryActivities}>Reintentar</button></div>}
        {account.activityPageLoading ? <p role="status">Cargando encuentros…</p> : meetings.length === 0 ? (!account.activityLoadError && <p>{agenda ? paged ? "No tienes reservas en esta página." : "Aún no tienes reservas. Puedes buscar un encuentro para participar." : account.activityOffset > 0 ? "No hay encuentros en esta página. Puedes volver a la anterior." : "Por ahora no hay convocatorias programadas."}</p>) : meetings.map((meeting) => <article className="real-plaza-post" key={meeting.id}><h3>{meeting.title}</h3><p>{date(meeting.startsAt)}</p><p>{meeting.reserved} de {meeting.maximum} plazas reservadas · mínimo {meeting.minimum} personas</p>
          {meeting.cancelled && <p role="status">Encuentro cancelado. {meeting.cancellationReason}</p>}
          {!meeting.mine && !meeting.cancelled && (!meeting.bookingOpen || meeting.reserved >= meeting.maximum) && <p>{!meeting.bookingOpen ? "Reservas cerradas" : "Cupos completos"}</p>}
          {meeting.privateReunion && !meeting.cancelled && <p>Reencuentro privado: retirar tu participación cancela el encuentro para todo el grupo.</p>}
          {meeting.reminderAvailable && meeting.mine && !meeting.cancelled && !meeting.ended && <div><label>Recordatorio en la campana<select aria-label={`Recordatorio de ${meeting.title}`} disabled={account.busy} value={meeting.reminderMinutes || 0} onChange={e=>void account.request(`/api/reservations/${meeting.id}/reminder`,"POST",{minutes:Number(e.target.value)})}><option value={0}>Sin recordatorio</option><option value={15} disabled={meeting.reminderMinutes!==15 && new Date(meeting.startsAt).getTime()-Date.now()<=15*60_000}>15 minutos antes</option><option value={60} disabled={meeting.reminderMinutes!==60 && new Date(meeting.startsAt).getTime()-Date.now()<=60*60_000}>1 hora antes</option></select></label><p>Aparece en la campana mientras uses la aplicación; no envía avisos al teléfono.</p></div>}
          <button className="button secondary" disabled={account.busy || (!meeting.mine && (!meeting.bookingOpen || meeting.reserved >= meeting.maximum))} onClick={() => {if(meeting.privateReunion && meeting.mine && !meeting.cancelled && !window.confirm('¿Retirar tu participación? El reencuentro se cancelará para todo el grupo.')) return; void account.request(`/api/reservations/${meeting.id}`, meeting.mine ? "DELETE" : "POST");}}>{meeting.cancelled ? "Quitar aviso" : meeting.mine ? "Cancelar reserva" : "Reservar encuentro"}</button>
          {meeting.mine && !meeting.cancelled && <><p>Reserva confirmada</p>{!meeting.accessible && !meeting.ended && <p>La sala abre cinco minutos antes del inicio. Si el encuentro ya comenzó, el acceso podría estar cerrado.</p>}<button className="button primary" disabled={!meeting.accessible || meeting.ended} onClick={() => onEnter(meeting)}>Entrar al encuentro</button></>}
          {!agenda && account.account?.moderator && !meeting.cancelled && !meeting.ended && <details><summary>Cancelar convocatoria</summary><form className="real-plaza-form" onSubmit={(e) => { e.preventDefault(); void account.request(`/api/meetings/${meeting.id}/cancel`, "POST", { reason: reasons[meeting.id] || "" }); }}><p>Las personas con reserva verán el aviso al entrar. Puedes cancelar hasta cinco minutos antes del comienzo.</p><label>Motivo de cancelación<textarea required minLength={5} maxLength={500} value={reasons[meeting.id] || ""} onChange={(e) => setReasons({ ...reasons, [meeting.id]: e.target.value })} /></label><button className="button secondary" disabled={account.busy}>Confirmar cancelación</button></form></details>}
        </article>)}
        {(account.activityOffset > 0 || account.nextActivityOffset !== null) && <nav aria-label="Páginas de encuentros"><p>La lista puede cambiar si se crean o cancelan encuentros.</p><div className="session-actions">{account.activityOffset > 0 && <button className="button secondary" disabled={account.busy} onClick={() => account.changeActivityPage(Math.max(0, account.activityOffset - 200))}>Encuentros anteriores</button>}{account.nextActivityOffset !== null && <button className="button secondary" disabled={account.busy} onClick={() => account.changeActivityPage(account.nextActivityOffset!)}>Más encuentros</button>}</div></nav>}
      </section>
    </>}
  </div>;
}
