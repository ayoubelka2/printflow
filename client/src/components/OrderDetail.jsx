import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { Icon, EmptyArt } from "../icons.jsx";
import { STATUS, money, formatDate, formatDateTime, validateFiles } from "../utils.js";
import { StatusPill, Tracker } from "./Common.jsx";
import { uploadFiles } from "./Wizard.jsx";

const DECISION_LABEL = { PENDING: "En attente", ACCEPTED: "Accepté", REFUSED: "Refusé", REVISION_REQUESTED: "Modification demandée" };
const Detail = ({ icon, label, children }) => <div className="detail-item"><span className="detail-ic"><Icon name={icon} /></span><div><p className="eyebrow">{label}</p><p>{children}</p></div></div>;

const statusKeys = Object.keys(STATUS);
export default function OrderDetail({ me, order, onBack, onChanged, onSendQuote, toast }) {
  const [quotes, setQuotes] = useState([]);
  const [files, setFiles] = useState([]);
  const [messages, setMessages] = useState([]);
  const [nextStatus, setNextStatus] = useState(order.status);
  const [decision, setDecision] = useState(null); // { quoteId, kind }
  const [decisionText, setDecisionText] = useState("");
  const [signed, setSigned] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (order.quote_number) { try { setQuotes(await api(`/api/orders/${order.id}/quote-details`)); } catch { /* optionnel */ } } else setQuotes([]);
    try { setFiles(await api(`/api/orders/${order.id}/files`)); } catch (error) { toast(error.message); }
    try { setMessages(await api(`/api/orders/${order.id}/messages`)); } catch { setMessages([]); }
  }, [order.id, order.quote_number, order.quote_decision, order.status]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); setNextStatus(statusKeys[Math.min(statusKeys.indexOf(order.status) + 1, statusKeys.length - 1)]); }, [load, order.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const statusChoices = Object.entries(STATUS);
  const currentIndex = statusChoices.findIndex(([key]) => key === order.status);

  const updateStatus = async () => {
    try { await api(`/api/orders/${order.id}/status`, { method: "PATCH", body: JSON.stringify({ status: nextStatus }) }); await onChanged(); toast("Le statut de la commande a été mis à jour."); }
    catch (error) { toast(error.message); }
  };
  const sendDecision = async () => {
    const { quoteId, kind } = decision;
    const payload = { decision: kind };
    if (kind === "accept") payload.signed = signed;
    if (kind === "refuse") payload.reason = decisionText;
    if (kind === "revise") payload.comment = decisionText;
    try {
      await api(`/api/quotes/${quoteId}/decision`, { method: "POST", body: JSON.stringify(payload) });
      setDecision(null); setDecisionText(""); setSigned(false);
      await onChanged(); toast("Votre réponse au devis a été enregistrée.");
    } catch (error) { toast(error.message); }
  };
  const openDecision = (quoteId, kind) => { setDecision({ quoteId, kind }); setDecisionText(""); setSigned(false); };
  const sendMessage = async (event) => {
    event.preventDefault(); const form = event.target; const body = new FormData(form).get("body");
    try { await api(`/api/orders/${order.id}/messages`, { method: "POST", body: JSON.stringify({ body }) }); form.reset(); await load(); }
    catch (error) { toast(error.message); }
  };
  const upload = async (event) => {
    event.preventDefault(); const form = event.target;
    const selected = [...form.querySelector('input[type="file"]').files];
    const problem = validateFiles(selected); if (problem) { toast(problem); return; }
    setBusy(true);
    try { await uploadFiles(order.id, selected); form.reset(); await load(); toast(`${selected.length} fichier(s) ajouté(s) au dossier.`); }
    catch (error) { toast(error.message); } finally { setBusy(false); }
  };

  return (
    <>
      <div className="page-heading"><div><p className="eyebrow">Dossier {order.order_number}</p><h1>{order.service_name}</h1><p className="subheading"><StatusPill status={order.status} /> {"\u00a0"} · {"\u00a0"} Demande du {formatDate(order.created_at)}</p></div><button className="btn btn-secondary" onClick={onBack}><Icon name="arrow-left" /> Retour</button></div>
      <Tracker status={order.status} />
      <div className="layout-two">
        <div>
          <article className="panel">
            <div className="panel-head"><h2><Icon name="file" /> Détails du projet</h2><span>{money(order.amount_ttc)} TTC</span></div>
            <div className="panel-body"><div className="form-grid">
              <Detail icon="layers" label="Format & quantité">{order.format} · {Number(order.quantity).toLocaleString("fr-FR")} exemplaires</Detail>
              <Detail icon="printer" label="Impression">{order.color}</Detail>
              <Detail icon="file" label="Papier">{order.paper} · {order.grammage} g/m²</Detail>
              <Detail icon="sparkle" label="Finition">{order.finish}</Detail>
              <Detail icon="clock" label="Délai">{order.deadline}</Detail>
              <Detail icon="truck" label="Livraison">{order.delivery}</Detail>
              <Detail icon="palette" label="Création graphique">{order.design_requested ? "Demandée" : "Non demandée"}</Detail>
              <Detail icon="tag" label="Estimation HT">{money(order.amount_ht)} + {money(order.amount_vat)} TVA</Detail>
            </div>{order.notes ? <p style={{ margin: "15px 0 0" }}><strong>Note :</strong> {order.notes}</p> : null}</div>
          </article>
          {quotes.map((quote) => {
            const isLatest = quote.id === order.quote_id;
            return (
              <article className="panel" style={{ marginTop: 15 }} key={quote.id}>
                <div className="panel-head"><h2>Devis {quote.quoteNumber} · V{quote.version}</h2><span className="status">{DECISION_LABEL[quote.decision] || "En attente"}</span></div>
                <div className="panel-body">
                  <p>Émis le {formatDate(quote.issuedAt)} · valable jusqu'au {formatDate(quote.validUntil)}</p>
                  <p>Montant HT : <strong>{money(quote.amountHt)}</strong></p>
                  <p>TVA ({quote.vatRate}%) : <strong>{money(quote.amountVat)}</strong></p>
                  <p>Total TTC : <strong>{money(quote.amountTtc)}</strong></p>
                  <div className="quote-actions">
                    <a className="btn btn-secondary btn-sm" href={`/api/quotes/${quote.id}/pdf`} target="_blank" rel="noopener noreferrer"><Icon name="download" /> Télécharger le PDF</a>
                    {me.role === "CLIENT" && isLatest && quote.decision === "PENDING" && <>
                      <button className="btn btn-primary btn-sm" onClick={() => openDecision(quote.id, "accept")}><Icon name="check" /> Accepter le devis</button>
                      <button className="btn btn-secondary btn-sm" onClick={() => openDecision(quote.id, "revise")}>Demander une modification</button>
                      <button className="btn btn-secondary btn-sm" onClick={() => openDecision(quote.id, "refuse")}>Refuser</button>
                    </>}
                    {me.role !== "CLIENT" && isLatest && quote.decision === "REVISION_REQUESTED" && <button className="btn btn-primary btn-sm" onClick={() => onSendQuote(order.id)}>Envoyer une version révisée</button>}
                  </div>
                  {decision && decision.quoteId === quote.id && (
                    <div className="field" style={{ marginTop: 14 }}>
                      {decision.kind === "accept" ? (
                        <label className="inline-check"><input type="checkbox" checked={signed} onChange={(e) => setSigned(e.target.checked)} /> Je signe numériquement et j'accepte ce devis.</label>
                      ) : (<>
                        <label htmlFor="decision-text">{decision.kind === "refuse" ? "Motif du refus" : "Modification souhaitée"}</label>
                        <textarea id="decision-text" maxLength={500} value={decisionText} onChange={(e) => setDecisionText(e.target.value)} />
                      </>)}
                      <div className="quote-actions" style={{ marginTop: 10 }}>
                        <button className="btn btn-primary btn-sm" onClick={sendDecision}>Confirmer</button>
                        <button className="btn btn-secondary btn-sm" onClick={() => setDecision(null)}>Annuler</button>
                      </div>
                    </div>
                  )}
                  {quote.refusalReason ? <p style={{ marginTop: 10 }}><strong>Motif :</strong> {quote.refusalReason}</p> : null}
                  {quote.revisionComment ? <p style={{ marginTop: 10 }}><strong>Modification demandée :</strong> {quote.revisionComment}</p> : null}
                </div>
              </article>
            );
          })}
        </div>
        <div>
          {me.role !== "CLIENT" && (
            <article className="panel">
              <div className="panel-head"><h2><Icon name="printer" /> Faire avancer le dossier</h2></div>
              <div className="panel-body">
                <div className="field"><label htmlFor="status-select">Statut suivant</label>
                  <select id="status-select" value={nextStatus} onChange={(e) => setNextStatus(e.target.value)}>
                    {statusChoices.map(([key, label], index) => <option key={key} value={key} disabled={index !== currentIndex + 1}>{label}</option>)}
                  </select></div>
                <button className="btn btn-primary" onClick={updateStatus}>Mettre à jour le statut</button>
              </div>
            </article>
          )}
          <article className="panel" style={{ marginTop: 15 }}>
            <div className="panel-head"><h2><Icon name="file" /> Fichiers du projet</h2><span>{files.length} / 10</span></div>
            <div className="panel-body">
              <div className="attached-files">
                {files.map((file) => (
                  <a className="attached-file" key={file.id} href={`/api/files/${file.id}/download`} target="_blank" rel="noopener noreferrer">
                    <span className="file-type">{file.originalName.split(".").pop().toUpperCase()}</span>
                    <span><strong>{file.originalName}</strong><small>{(file.sizeBytes / 1024 / 1024).toFixed(2)} Mo · Aperçu ou téléchargement</small></span>
                    <span><Icon name="external" /></span>
                  </a>
                ))}
                {!files.length && <p className="empty">Aucun fichier ajouté pour cette commande.</p>}
              </div>
              <form className="order-upload-form" onSubmit={upload}>
                <div className="field"><label htmlFor="order-files">Ajouter des fichiers · PDF, PNG, JPEG, AI, PSD · 8 Mo maximum par fichier</label><input id="order-files" name="files" type="file" accept=".pdf,.png,.jpeg,.ai,.psd" multiple required /></div>
                <button className="btn btn-secondary btn-sm" type="submit" disabled={busy}>Ajouter au dossier</button>
              </form>
            </div>
          </article>
          <article className="panel" style={{ marginTop: 15 }}>
            <div className="panel-head"><h2><Icon name="message" /> Messages</h2><span>Fil de commande</span></div>
            <div className="message-list" id="message-list">
              {messages.map((m) => <div key={m.id} className={`message ${m.senderRole === me.role ? "mine" : ""}`.trim()}>{m.body}<small>{m.senderName} · {formatDateTime(m.createdAt)}</small></div>)}
              {!messages.length && <div className="empty"><EmptyArt />Aucun message. Posez votre question à l'équipe.</div>}
            </div>
            <form className="message-form" onSubmit={sendMessage}><input name="body" placeholder="Écrire un message…" maxLength={2000} required /><button className="btn btn-primary btn-sm" type="submit">Envoyer <Icon name="send" /></button></form>
          </article>
        </div>
      </div>
    </>
  );
}
