import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Bell, BellOff } from "lucide-react";
import { Modal } from "../components";

type Notice = { id: string; kind: "reply" | "message" | "invitation" | "acceptance" | "group_invitation" | "group_confirmed" | "group_cancelled" | "group_expired" | "meeting_reminder"; targetId: string; title: string; actor: string; readAt: number | null };
type Mute = { kind: "post" | "connection"; targetId: string };
export function useRealNotices(accountId: string | null) {
  const currentAccount = useRef(accountId); currentAccount.current = accountId;
  const refreshVersion = useRef(0);
  const [owner, setOwner] = useState(accountId);
  const [items, setItems] = useState<Notice[]>([]); const [unread, setUnread] = useState(0); const [mutes, setMutes] = useState<Mute[]>([]); const [error, setError] = useState(""); const [loaded, setLoaded] = useState(false);
  const refresh = useCallback(async () => {
    if (!accountId) return;
    const version = ++refreshVersion.current;
    try {
      const r = await fetch("/api/plaza/notifications", { credentials: "same-origin" });
      if (!r.ok) throw Error("No pudimos actualizar las notificaciones.");
      const result = await r.json(); if (currentAccount.current !== accountId || version !== refreshVersion.current) return; setItems(result.items); setUnread(result.unread); setMutes(result.mutes); setError(""); setLoaded(true);
    } catch (error) {
      if (currentAccount.current !== accountId || version !== refreshVersion.current) return;
      setError("No pudimos actualizar las notificaciones.");
      throw error;
    }
  }, [accountId]);
  useEffect(() => {
    let stopped = false; setOwner(accountId); setItems([]); setUnread(0); setMutes([]); setError(""); setLoaded(false);
    if (!accountId) return;
    const update = () => { if (!stopped && document.visibilityState === "visible") void refresh().catch(() => {}); };
    update(); const timer = window.setInterval(update, 10000); document.addEventListener("visibilitychange", update);
    return () => { stopped = true; window.clearInterval(timer); document.removeEventListener("visibilitychange", update); };
  }, [accountId, refresh]);
  const post = async (path: string, body: object) => { const r = await fetch(path, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); if (!r.ok) throw Error("No pudimos guardar el cambio."); await refresh(); };
  const matchesAccount = owner === accountId;
  return { items: matchesAccount ? items : [], unread: matchesAccount ? unread : 0, mutes: matchesAccount ? mutes : [], error: matchesAccount ? error : "", loaded: matchesAccount && loaded, refresh, read: (id: string) => post("/api/plaza/notifications/read", { id }), readAll: () => post("/api/plaza/notifications/read-all", {}), mute: (kind: Mute["kind"], targetId: string, muted: boolean) => post("/api/plaza/notifications/mute", { kind, targetId, muted }) };
}
export function ConversationMute({ notices, kind, id }: { notices: ReturnType<typeof useRealNotices>; kind: Mute['kind']; id: string }) {
  const [busy,setBusy] = useState(false); const [error,setError] = useState('');
  const muted = notices.mutes.some(item => item.kind === kind && item.targetId === id);
  return <div><button type="button" className="button text" disabled={!notices.loaded || busy} onClick={() => { setBusy(true); setError(''); void notices.mute(kind,id,!muted).catch(() => setError('No pudimos cambiar tus avisos. Inténtalo nuevamente.')).finally(() => setBusy(false)); }}>{muted ? <Bell size={16} aria-hidden="true" /> : <BellOff size={16} aria-hidden="true" />}{muted ? 'Reactivar avisos de esta conversación' : 'Silenciar avisos de esta conversación'}</button>{error && <p role="alert">{error}</p>}</div>;
}
export function RealNoticeCenter({ notices, signedIn, onClose, onAccess, onOpen, children }: { children?: ReactNode; notices: ReturnType<typeof useRealNotices>; signedIn: boolean; onClose: () => void; onAccess: () => void; onOpen: (kind: Notice["kind"], id: string) => void }) {
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  return <Modal title="Notificaciones" wide onClose={onClose}><div className="notice-center">
    {!signedIn ? <div className="notice-empty"><p>Entra a tu cuenta para ver tus avisos.</p><button className="button primary" onClick={onAccess}>Entrar</button></div> : <>
      <p className="notice-scope">Aquí aparecen respuestas, mensajes y novedades de tus conexiones.</p>
      {(error || notices.error) && <p role="alert">{error || notices.error}</p>}
      {!notices.loaded && !notices.error && <p role="status">Cargando notificaciones…</p>}
      {notices.unread > 0 && <button type="button" className="button text" disabled={reading} onClick={() => { setReading(true); setError(''); void notices.readAll().catch(() => setError('No pudimos marcar los avisos. Inténtalo nuevamente.')).finally(() => setReading(false)); }}>Marcar todos como leídos</button>}
      {notices.items.length ? <ul className="notice-list">{notices.items.map(item => { const kind = item.kind === "reply" ? "post" : "connection"; const muted = notices.mutes.some(m => m.kind === kind && m.targetId === item.targetId); return <li key={item.id} className={item.readAt ? "" : "notice-unread"}>
        <button className="notice-open" onClick={() => { void notices.read(item.id).then(() => onOpen(item.kind, item.targetId)).catch(() => setError("No pudimos abrir el aviso. Inténtalo de nuevo.")); }}><span className="notice-kind">{item.kind === "reply" ? "Nueva respuesta" : item.kind === "message" ? "Nuevo mensaje" : item.kind === "group_invitation" ? "Propuesta grupal" : item.kind === "group_confirmed" ? "Reencuentro confirmado" : item.kind === "meeting_reminder" ? "Recordatorio de encuentro" : item.kind === "group_expired" ? "Propuesta caducada" : item.kind === "group_cancelled" ? "Reencuentro cancelado" : item.kind === "invitation" ? "Nueva solicitud" : "Solicitud aceptada"}{!item.readAt && <span className="notice-dot" aria-label="Sin leer" />}</span><strong>{(item.kind.startsWith('group_') || item.kind === 'meeting_reminder') ? 'Encuentros' : item.kind === "invitation" || item.kind === "acceptance" ? "Conexiones" : item.title}</strong><span>{item.kind === 'meeting_reminder' ? 'Tu encuentro comienza pronto.' : item.kind === 'group_expired' ? 'El plazo de la propuesta terminó.' : item.kind === 'group_cancelled' ? 'El reencuentro ya no está disponible.' : item.kind === 'group_confirmed' ? 'Todas las personas aceptaron el reencuentro.' : item.kind === 'group_invitation' ? `${item.actor} propuso un reencuentro grupal.` : `${item.actor} ${item.kind === "reply" ? "respondió una conversación" : item.kind === "message" ? "te envió un mensaje" : item.kind === "invitation" ? "quiere seguir conversando contigo" : "aceptó tu solicitud"}.`}</span><span className="notice-link">{item.kind === 'meeting_reminder' ? 'Ver encuentros' : item.kind.startsWith('group_') ? 'Ver reencuentros' : item.kind === "invitation" ? "Ver solicitud →" : "Ver conversación →"}</span></button>
        {(item.kind === "reply" || item.kind === "message") && <button className="button text" onClick={() => void notices.mute(kind, item.targetId, !muted).catch(() => setError("No pudimos guardar tu preferencia."))}>{muted ? <Bell size={15} /> : <BellOff size={15} />}{muted ? "Reactivar" : "Silenciar"}</button>}
      </li>; })}</ul> : notices.loaded && !notices.error ? <div className="notice-empty"><Bell size={25}/><p>Aún no tienes avisos.</p></div> : null}
    </>}
    {children}
  </div></Modal>;
}
