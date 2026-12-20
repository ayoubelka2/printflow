import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { Icon, BrandMark } from "../icons.jsx";
import { initials, formatDateTime } from "../utils.js";

function Sidebar({ me, page, onPage, onLogout }) {
  const items = me.role === "CLIENT"
    ? [["overview", "home", "Vue d'ensemble"], ["orders", "orders", "Mes commandes"], ["new-order", "plus", "Nouveau devis"], ["profile", "user", "Mon profil"]]
    : [["overview", "home", "Vue d'ensemble"], ["orders", "orders", "Commandes"], ...(me.role === "ADMIN" ? [["analytics", "chart", "Analytiques"], ["catalog", "layers", "Catalogue"], ["users", "users", "Utilisateurs"]] : [])];
  return (
    <aside className="sidebar">
      <div className="brand"><BrandMark /><span className="brand-name">PrintFlow<small>ATELIER D'IMPRESSION</small></span></div>
      <p className="nav-caption">{me.role === "CLIENT" ? "Espace client" : "Espace équipe"}</p>
      <nav id="nav">
        {items.map(([id, iconName, label]) => (
          <button key={id} className={`nav-item ${page === id ? "active" : ""}`.trim()} onClick={() => onPage(id)}><span className="nav-icon"><Icon name={iconName} /></span>{label}</button>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <div className="help-card"><span className="help-ico"><Icon name="help" /></span><strong>Besoin d'un conseil ?</strong><p>Notre équipe vous accompagne dans votre projet d'impression.</p><span className="help-link">Parler à l'équipe <Icon name="arrow-right" /></span></div>
        <div className="user-mini"><span className="avatar">{initials(me.fullName)}</span><span className="user-info"><strong>{me.fullName}</strong><small>{me.role === "CLIENT" ? "Compte client" : me.role === "ADMIN" ? "Administrateur" : "Équipe PrintFlow"}</small></span><button className="logout" onClick={onLogout} title="Déconnexion" aria-label="Déconnexion"><Icon name="logout" /></button></div>
      </div>
    </aside>
  );
}

function Topbar({ me, title, refreshKey, installPrompt, onInstall, onLogout, toast, onOpenOrder }) {
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);

  const refreshCount = useCallback(async () => {
    try { const result = await api("/api/notifications"); setUnread(result.unreadCount); return result; }
    catch { return null; /* la page reste utilisable sans notifications */ }
  }, []);
  useEffect(() => { refreshCount(); }, [refreshCount, refreshKey]);

  const toggle = async () => {
    if (open) { setOpen(false); return; }
    try {
      const result = await api("/api/notifications");
      setItems(result.items); setUnread(result.unreadCount); setOpen(true);
    } catch (error) { toast(error.message); }
  };
  const readAll = async () => {
    try {
      await api("/api/notifications/read-all", { method: "POST", body: "{}" });
      setOpen(false); await refreshCount();
      toast("Toutes les notifications ont été marquées comme lues.");
    } catch (error) { toast(error.message); }
  };
  const openItem = async (item) => {
    try {
      await api(`/api/notifications/${item.id}/read`, { method: "PATCH", body: "{}" });
      setOpen(false); refreshCount();
      if (item.orderId) onOpenOrder(item.orderId); else toast("Notification marquée comme lue.");
    } catch (error) { toast(error.message); }
  };

  return (
    <header className="topbar">
      <span className="breadcrumb"><span>PrintFlow</span><Icon name="chevron" /><strong>{title}</strong></span>
      <div className="top-right">
        <span className="demo-chip">MODE DÉMO</span>
        <button className="btn btn-secondary btn-sm install-app" title="Installer PrintFlow" aria-label="Installer PrintFlow" hidden={!installPrompt} onClick={onInstall}><Icon name="download" /></button>
        <button className="bell" title="Notifications" aria-label="Notifications" onClick={toggle}><Icon name="bell" /><span className="notification-count" hidden={unread === 0}>{unread > 99 ? "99+" : String(unread)}</span></button>
        <button className="btn btn-secondary btn-sm mobile-logout" onClick={onLogout}>Quitter</button>
      </div>
      {open && (
        <section className="notification-popover">
          <div className="notification-head"><strong>Notifications</strong><button className="text-button" onClick={readAll}>Tout marquer comme lu</button></div>
          {items.length ? items.map((item) => (
            <button key={item.id} className={`notification-item ${item.readAt ? "" : "unread"}`.trim()} onClick={() => openItem(item)}>
              <strong>{item.title}</strong><span>{item.body}</span><small>{formatDateTime(item.createdAt)}</small>
            </button>
          )) : <p className="empty">Aucune notification.</p>}
        </section>
      )}
    </header>
  );
}

export default function Shell({ me, page, title, refreshKey, installPrompt, onInstall, onPage, onLogout, toast, onOpenOrder, children }) {
  return (
    <div className="shell">
      <Sidebar me={me} page={page} onPage={onPage} onLogout={onLogout} />
      <main className="main-area">
        <Topbar me={me} title={title} refreshKey={refreshKey} installPrompt={installPrompt} onInstall={onInstall} onLogout={onLogout} toast={toast} onOpenOrder={onOpenOrder} />
        <section className="page">{children}</section>
      </main>
    </div>
  );
}
