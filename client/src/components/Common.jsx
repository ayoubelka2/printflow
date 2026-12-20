import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Icon, EmptyArt } from "../icons.jsx";
import { STATUS, money, formatDate } from "../utils.js";

export function Toast({ toast }) {
  return createPortal(
    <div id="toast" className={`toast ${toast.show ? "show" : ""}`} role="status" aria-live="polite">
      {toast.message ? <><Icon name="check" /><span>{toast.message}</span></> : null}
    </div>,
    document.body
  );
}

export function Counter({ value, isMoney = false }) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    const target = Number(value);
    if (!Number.isFinite(target)) return undefined;
    let frame;
    const start = performance.now();
    const tick = (now) => {
      const progress = Math.min(1, (now - start) / 900);
      setShown(target * (1 - Math.pow(1 - progress, 3)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return isMoney ? money(shown) : String(Math.round(shown));
}

export const StatusPill = ({ status }) => <span className={`status status-${status}`}>{STATUS[status] || status}</span>;

const TRACK = [["RECEIVED", "inbox"], ["QUOTE_SENT", "send"], ["ACCEPTED", "check"], ["IN_PRODUCTION", "printer"], ["READY", "package"], ["DELIVERED", "truck"]];
export function Tracker({ status }) {
  const index = TRACK.findIndex(([key]) => key === status);
  return (
    <div className="tracker">
      {TRACK.map(([key, name], position) => (
        <div key={key} className={`track-step ${position < index ? "done" : position === index ? "current" : ""}`.trim()}>
          <span className="track-dot"><Icon name={position < index ? "check" : name} /></span>{STATUS[key]}
        </div>
      ))}
    </div>
  );
}

export function OrderTable({ items, role, onDetail }) {
  if (!items.length) return <div className="empty"><EmptyArt />Aucune commande pour le moment.</div>;
  const isClient = role === "CLIENT";
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Référence</th>{!isClient && <th>Client</th>}<th>Prestation</th><th>Date</th><th>Montant TTC</th><th>Statut</th><th></th></tr></thead>
        <tbody>
          {items.map((order) => (
            <tr key={order.id}>
              <td><strong>{order.order_number}</strong></td>
              {!isClient && <td>{order.client_name}</td>}
              <td>{order.service_name}</td>
              <td>{formatDate(order.created_at)}</td>
              <td><strong>{money(order.amount_ttc)}</strong></td>
              <td><StatusPill status={order.status} /></td>
              <td><button className="btn btn-secondary btn-sm" onClick={() => onDetail(order.id)}>Détails <Icon name="arrow-right" /></button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
