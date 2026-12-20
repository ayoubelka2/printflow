import { useEffect, useState } from "react";
import { api } from "../api.js";
import { Icon, HeroArt } from "../icons.jsx";
import { money } from "../utils.js";
import { Counter, OrderTable } from "./Common.jsx";

const Heading = ({ eyebrow, title, sub, children }) => (
  <div className="page-heading"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="subheading">{sub}</p></div>{children}</div>
);
const Reserved = () => <div className="empty">Cette page est réservée à l'administrateur.</div>;

const Stat = ({ label, icon, value, foot, isMoney }) => (
  <article className="stat-card">
    <div className="stat-label">{label} <span className="stat-icon"><Icon name={icon} /></span></div>
    <div className="stat-value"><Counter value={value} isMoney={isMoney} /></div>
    <div className="stat-foot">{foot}</div>
  </article>
);

export function Overview({ me, orders, onPage, onDetail }) {
  const isClient = me.role === "CLIENT";
  const [analytics, setAnalytics] = useState(null);
  useEffect(() => { if (me.role === "ADMIN") api("/api/admin/dashboard").then(setAnalytics).catch(() => {}); }, [me.role]);
  const pending = orders.filter((o) => ["RECEIVED", "QUOTE_SENT"].includes(o.status)).length;
  const active = orders.filter((o) => ["ACCEPTED", "IN_PRODUCTION", "READY"].includes(o.status)).length;
  return (
    <>
      <section className="hero">
        <div>
          <p className="eyebrow">{isClient ? "Votre atelier" : "Pilotage de l'activité"}</p>
          <h1>{isClient ? `Bonjour ${me.fullName.split(" ")[0]} 👋` : "Bonjour, l'équipe"}</h1>
          <p className="subheading">{isClient ? "Retrouvez ici l'avancement de vos projets d'impression." : "Voici un aperçu des demandes et commandes PrintFlow."}</p>
          <div className="hero-actions">
            {isClient ? <>
              <button className="btn btn-primary" onClick={() => onPage("new-order")}><Icon name="plus" /> Créer une demande</button>
              <button className="btn btn-secondary" onClick={() => onPage("orders")}><Icon name="orders" /> Mes commandes</button>
            </> : <button className="btn btn-primary" onClick={() => onPage("orders")}><Icon name="orders" /> Voir les commandes</button>}
          </div>
        </div>
        <HeroArt />
      </section>
      {isClient ? (
        <div className="stats-grid">
          <Stat label="Demandes en attente" icon="clock" value={pending} foot="Devis à consulter ou en préparation" />
          <Stat label="Projets en cours" icon="printer" value={active} foot="Commandes en production ou à venir" />
          <Stat label="Total de vos projets" icon="sparkle" value={orders.length} foot="Votre historique PrintFlow" />
        </div>
      ) : (
        <div className="stats-grid">
          <Stat label="Devis à traiter" icon="clock" value={pending} foot="Demandes reçues ou devis envoyés" />
          <Stat label="Commandes en cours" icon="printer" value={active} foot="Acceptées, en production ou prêtes" />
          {me.role === "ADMIN"
            ? <Stat label="Chiffre d'affaires confirmé" icon="trend" value={analytics ? analytics.revenue : 0} isMoney foot="Montants TTC des commandes confirmées" />
            : <Stat label="Dossiers suivis" icon="sparkle" value={orders.length} foot="Toutes les demandes clients" />}
        </div>
      )}
      <div className="layout-two">
        <article className="panel">
          <div className="panel-head"><h2><Icon name="clock" /> {isClient ? "Activité récente" : "Dernières commandes"}</h2><button className="btn btn-secondary btn-sm" onClick={() => onPage("orders")}>Voir tout <Icon name="arrow-right" /></button></div>
          <OrderTable items={orders.slice(0, 5)} role={me.role} onDetail={onDetail} />
        </article>
        <article className="panel">
          <div className="panel-head"><h2><Icon name="layout" /> Les étapes de votre projet</h2></div>
          <div className="panel-body"><div className="steps">
            <div className="step"><span className="step-dot"><Icon name="file" /></span><div><h3>Votre demande</h3><p>Décrivez le support, le format et la quantité souhaités.</p></div></div>
            <div className="step"><span className="step-dot"><Icon name="tag" /></span><div><h3>Votre devis</h3><p>Notre équipe vérifie votre demande et vous transmet son offre.</p></div></div>
            <div className="step"><span className="step-dot"><Icon name="truck" /></span><div><h3>Impression & livraison</h3><p>Suivez l'avancement jusqu'à la réception de vos impressions.</p></div></div>
          </div></div>
        </article>
      </div>
    </>
  );
}

const KANBAN = [["RECEIVED", "Reçu"], ["QUOTE_SENT", "Devis envoyé"], ["ACCEPTED", "Accepté"], ["IN_PRODUCTION", "En production"], ["READY", "Prêt"], ["DELIVERED", "Livré"]];
export function Orders({ me, orders, onPage, onDetail, onSendQuote }) {
  const isClient = me.role === "CLIENT";
  return (
    <>
      <Heading eyebrow={isClient ? "Tout au même endroit" : "Gestion de production"} title={isClient ? "Mes commandes" : "Suivi des commandes"}
        sub={isClient ? "Consultez vos devis et suivez les étapes de production." : "Gérez les demandes, devis et statuts de production."}>
        {isClient && <button className="btn btn-primary" onClick={() => onPage("new-order")}><Icon name="plus" /> Nouvelle demande</button>}
      </Heading>
      {isClient ? (
        <article className="panel"><div className="panel-head"><h2><Icon name="orders" /> Tous vos projets</h2><span>{orders.length} commande(s)</span></div><OrderTable items={orders} role={me.role} onDetail={onDetail} /></article>
      ) : (
        <>
          <article className="panel">
            <div className="panel-head"><h2><Icon name="layout" /> Vue Kanban</h2><span>Les transitions se font dans l'ordre du workflow</span></div>
            <div className="panel-body"><div className="kanban">
              {KANBAN.map(([status, label]) => {
                const cards = orders.filter((o) => o.status === status);
                return (
                  <div key={status} className={`kanban-col col-${status}`}>
                    <div className="kanban-title">{label}<span>{cards.length}</span></div>
                    {cards.map((order) => (
                      <article key={order.id} className="kanban-card">
                        <strong>{order.order_number} · {order.client_name}</strong>
                        <p>{order.service_name} · {Number(order.quantity).toLocaleString("fr-FR")} unités<br />{money(order.amount_ttc)} TTC</p>
                        <div className="quote-actions">
                          {(status === "RECEIVED" || order.quote_decision === "REVISION_REQUESTED") && <button className="btn btn-primary btn-sm" onClick={() => onSendQuote(order.id)}>{status === "RECEIVED" ? "Envoyer le devis" : "Envoyer la révision"}</button>}
                          <button className="btn btn-secondary btn-sm" onClick={() => onDetail(order.id)}>Ouvrir</button>
                        </div>
                      </article>
                    ))}
                    {!cards.length && <div className="empty">Aucun dossier</div>}
                  </div>
                );
              })}
            </div></div>
          </article>
          <article className="panel" style={{ marginTop: 16 }}>
            <div className="panel-head"><h2><Icon name="orders" /> Liste complète</h2><span>{orders.length} dossier(s)</span></div>
            <OrderTable items={orders} role={me.role} onDetail={onDetail} />
          </article>
        </>
      )}
    </>
  );
}

export function Analytics({ me, orders, onDetail }) {
  const [data, setData] = useState(null);
  useEffect(() => { if (me.role === "ADMIN") api("/api/admin/dashboard").then(setData).catch(() => {}); }, [me.role]);
  if (me.role !== "ADMIN") return <Reserved />;
  if (!data) return null;
  return (
    <>
      <Heading eyebrow="Votre activité en chiffres" title="Analytiques" sub="Vue synthétique des commandes de démonstration." />
      <div className="stats-grid">
        <Stat label="Devis en attente" icon="clock" value={data.quoteCount} foot="Demandes reçues ou envoyées" />
        <Stat label="Commandes en cours" icon="printer" value={data.activeCount} foot="Hors demandes non acceptées" />
        <Stat label="Chiffre d'affaires confirmé" icon="trend" value={data.revenue} isMoney foot="Total TTC simulé" />
      </div>
      <article className="panel"><div className="panel-head"><h2>Commandes et demandes</h2><span>Environnement de démonstration</span></div><OrderTable items={orders} role={me.role} onDetail={onDetail} /></article>
    </>
  );
}

export function Profile({ me, onSaved, toast }) {
  const submit = async (event) => {
    event.preventDefault();
    try {
      const result = await api("/api/profile", { method: "PATCH", body: JSON.stringify(Object.fromEntries(new FormData(event.target).entries())) });
      onSaved(result.user); toast("Votre profil a été mis à jour.");
    } catch (error) { toast(error.message); }
  };
  return (
    <>
      <Heading eyebrow="Vos informations" title="Mon profil" sub="Ces informations sont associées à votre compte client." />
      <article className="panel">
        <div className="panel-head"><h2>Informations personnelles et entreprise</h2><span>{me.email}</span></div>
        <div className="panel-body"><form id="profile-form" onSubmit={submit}>
          <div className="form-grid">
            <div className="field"><label htmlFor="profile-name">Nom complet</label><input id="profile-name" name="fullName" defaultValue={me.fullName} minLength={2} maxLength={100} required /></div>
            <div className="field"><label htmlFor="profile-company">Entreprise</label><input id="profile-company" name="company" defaultValue={me.company} maxLength={120} /></div>
            <div className="field"><label htmlFor="profile-ice">ICE / SIRET</label><input id="profile-ice" name="iceSiret" defaultValue={me.iceSiret} maxLength={60} /></div>
            <div className="field"><label htmlFor="profile-phone">Téléphone</label><input id="profile-phone" name="phone" type="tel" defaultValue={me.phone} maxLength={40} /></div>
          </div>
          <div className="field"><label htmlFor="profile-address">Adresse de facturation</label><textarea id="profile-address" name="address" defaultValue={me.address} maxLength={240} /></div>
          <button className="btn btn-primary" type="submit">Enregistrer mon profil</button>
        </form></div>
      </article>
    </>
  );
}

export function Catalog({ me, onChanged, toast }) {
  const [catalog, setCatalog] = useState(null);
  const load = () => api("/api/admin/services").then(setCatalog).catch((e) => toast(e.message));
  useEffect(() => { if (me.role === "ADMIN") load(); }, [me.role]); // eslint-disable-line react-hooks/exhaustive-deps
  if (me.role !== "ADMIN") return <Reserved />;
  if (!catalog) return null;
  const add = async (event) => {
    event.preventDefault(); const form = event.target;
    try { await api("/api/admin/services", { method: "POST", body: JSON.stringify(Object.fromEntries(new FormData(form).entries())) }); form.reset(); await load(); onChanged(); toast("Prestation ajoutée au catalogue."); }
    catch (error) { toast(error.message); }
  };
  const save = (id) => async (event) => {
    event.preventDefault(); const form = new FormData(event.target);
    try { await api(`/api/admin/services/${id}`, { method: "PATCH", body: JSON.stringify({ ...Object.fromEntries(form.entries()), active: form.has("active") ? 1 : 0 }) }); await load(); onChanged(); toast("Tarif et prestation mis à jour."); }
    catch (error) { toast(error.message); }
  };
  return (
    <>
      <Heading eyebrow="Tarification de démonstration" title="Catalogue & tarifs" sub="Configurez les prestations, le prix de base et la TVA appliquée." />
      <article className="panel">
        <div className="panel-head"><h2>Ajouter une prestation</h2><span>Prix de base à l'unité · MAD</span></div>
        <div className="panel-body"><form id="new-service-form" className="form-grid" onSubmit={add}>
          <div className="field"><label htmlFor="service-name-new">Nom</label><input id="service-name-new" name="name" maxLength={80} required /></div>
          <div className="field"><label htmlFor="service-description-new">Description</label><input id="service-description-new" name="description" maxLength={300} /></div>
          <div className="field"><label htmlFor="service-price-new">Prix de base (MAD)</label><input id="service-price-new" name="basePrice" type="number" min="0" max="10000000" step="0.01" required /></div>
          <div className="field"><label htmlFor="service-vat-new">TVA (%)</label><input id="service-vat-new" name="vatRate" type="number" min="0" max="100" step="0.01" defaultValue="20" required /></div>
          <div><button className="btn btn-primary" type="submit">Ajouter au catalogue</button></div>
        </form></div>
      </article>
      <div className="service-admin-list">
        {catalog.map((service) => (
          <article key={`${service.id}-${service.name}-${service.basePrice}-${service.vatRate}-${service.active}`} className="panel service-admin-card">
            <div className="panel-head"><h2>{service.name}</h2><span className={`status ${service.active ? "status-ACCEPTED" : ""}`.trim()}>{service.active ? "Actif" : "Inactif"}</span></div>
            <div className="panel-body"><form className="service-edit-form" onSubmit={save(service.id)}>
              <div className="form-grid">
                <div className="field"><label>Nom</label><input name="name" defaultValue={service.name} maxLength={80} required /></div>
                <div className="field"><label>Description</label><input name="description" defaultValue={service.description} maxLength={300} /></div>
                <div className="field"><label>Prix de base (MAD)</label><input name="basePrice" type="number" min="0" max="10000000" step="0.01" defaultValue={service.basePrice} required /></div>
                <div className="field"><label>TVA (%)</label><input name="vatRate" type="number" min="0" max="100" step="0.01" defaultValue={service.vatRate} required /></div>
              </div>
              <label className="inline-check"><input name="active" type="checkbox" defaultChecked={Boolean(service.active)} /> Disponible aux clients</label>
              <button className="btn btn-secondary btn-sm" type="submit">Enregistrer les modifications</button>
            </form></div>
          </article>
        ))}
      </div>
    </>
  );
}

export function Users({ me, toast }) {
  const [users, setUsers] = useState(null);
  const [roles, setRoles] = useState({});
  const load = () => api("/api/admin/users").then((list) => { setUsers(list); setRoles(Object.fromEntries(list.map((u) => [u.id, u.role]))); }).catch((e) => toast(e.message));
  useEffect(() => { if (me.role === "ADMIN") load(); }, [me.role]); // eslint-disable-line react-hooks/exhaustive-deps
  if (me.role !== "ADMIN") return <Reserved />;
  if (!users) return null;
  const saveRole = async (id) => {
    try { await api(`/api/admin/users/${id}`, { method: "PATCH", body: JSON.stringify({ role: roles[id] }) }); toast("Rôle utilisateur mis à jour."); await load(); }
    catch (error) { toast(error.message); }
  };
  return (
    <>
      <Heading eyebrow="Accès à PrintFlow" title="Utilisateurs" sub="Comptes démo et rôles. Le rôle d'administrateur est protégé." />
      <article className="panel">
        <div className="panel-head"><h2>Comptes enregistrés</h2><span>{users.length} compte(s)</span></div>
        <div className="table-wrap"><table>
          <thead><tr><th>Nom</th><th>E-mail</th><th>Entreprise</th><th>Rôle</th><th></th></tr></thead>
          <tbody>{users.map((account) => (
            <tr key={account.id}>
              <td><strong>{account.fullName}</strong></td><td>{account.email}</td><td>{account.company || "—"}</td>
              <td><form className="user-role-form" onSubmit={(e) => e.preventDefault()}>
                <select name="role" aria-label={`Rôle de ${account.fullName}`} disabled={account.id === me.id} value={roles[account.id] || account.role} onChange={(e) => setRoles({ ...roles, [account.id]: e.target.value })}>
                  <option value="CLIENT">Client</option><option value="EMPLOYEE">Employé</option><option value="ADMIN">Administrateur</option>
                </select></form></td>
              <td>{account.id === me.id ? <span className="status status-ACCEPTED">Votre compte</span> : <button className="btn btn-secondary btn-sm" onClick={() => saveRole(account.id)}>Enregistrer</button>}</td>
            </tr>))}</tbody>
        </table></div>
      </article>
    </>
  );
}
