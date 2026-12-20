import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api.js";
import { Icon } from "../icons.jsx";
import { money, validateFiles, fileToBase64 } from "../utils.js";

const INITIAL = (services) => ({ serviceId: services[0]?.id, quantity: 1000, format: "A5", color: "Couleur recto-verso", paper: "Couché mat", grammage: 135, finish: "Aucun", deadline: "Standard (5-7 jours)", delivery: "Retrait atelier", designRequested: false, notes: "" });

export async function uploadFiles(orderId, files) {
  for (const file of files) {
    await api(`/api/orders/${orderId}/files`, { method: "POST", body: JSON.stringify({ name: file.name, data: await fileToBase64(file) }) });
  }
}

export function FilePreviews({ files }) {
  const items = useMemo(() => files.map((file) => {
    const extension = file.name.split(".").pop().toLowerCase();
    const previewable = ["png", "jpeg", "pdf"].includes(extension);
    return { file, extension, previewable, url: previewable ? URL.createObjectURL(file) : "" };
  }), [files]);
  useEffect(() => () => items.forEach((item) => item.url && URL.revokeObjectURL(item.url)), [items]);
  return (
    <div id="wizard-file-preview" className="file-preview-grid">
      {items.map(({ file, extension, previewable, url }, index) => (
        <article className="file-preview" key={`${file.name}-${index}`}>
          {["png", "jpeg"].includes(extension) ? <img src={url} alt={`Aperçu de ${file.name}`} />
            : extension === "pdf" ? <a className="pdf-preview" href={url} target="_blank" rel="noopener noreferrer">Ouvrir l'aperçu PDF ↗</a> : null}
          <div><strong>{file.name}</strong><small>{(file.size / 1024 / 1024).toFixed(2)} Mo · {previewable ? "Aperçu disponible" : "Aperçu navigateur indisponible"}</small></div>
        </article>
      ))}
    </div>
  );
}

const SummaryBox = ({ icon, title, children }) => (
  <div className="quote-box"><span className="detail-item" style={{ background: "none", padding: 0 }}><span className="detail-ic"><Icon name={icon} /></span><span><strong>{title}</strong><p>{children}</p></span></span></div>
);

export default function Wizard({ services, onDone, toast }) {
  const [step, setStep] = useState(1);
  const [values, setValues] = useState(() => INITIAL(services));
  const [files, setFiles] = useState([]);
  const [estimate, setEstimate] = useState({ amountHt: 0, amountVat: 0, amountTtc: 0 });
  const formRef = useRef(null);
  const ticket = useRef(0);

  const refreshEstimate = async (next) => {
    const id = ++ticket.current;
    try { const result = await api("/api/pricing/estimate", { method: "POST", body: JSON.stringify(next) }); if (id === ticket.current) setEstimate(result); }
    catch (error) { toast(error.message); }
  };
  useEffect(() => { refreshEstimate(values); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (name, transform = (v) => v) => (event) => {
    const next = { ...values, [name]: transform(event.target.type === "checkbox" ? event.target.checked : event.target.value) };
    setValues(next);
    if (step < 3 && name !== "notes") refreshEstimate(next);
  };
  const num = (v) => (v === "" ? "" : Number(v));
  const next = async () => { if (!formRef.current.reportValidity()) return; if (step === 1) await refreshEstimate(values); setStep(step + 1); };
  const submit = async (event) => {
    event.preventDefault();
    try {
      const result = await api("/api/orders", { method: "POST", body: JSON.stringify(values) });
      try { await uploadFiles(result.id, files); }
      catch (error) { onDone(result.id, `Demande créée, mais un fichier n'a pas été transféré : ${error.message}`, true); return; }
      onDone(result.id, `Demande ${result.orderNumber} envoyée avec succès.`, false);
    } catch (error) { toast(error.message); }
  };
  const onFiles = (event) => {
    const selected = [...event.target.files];
    const problem = validateFiles(selected);
    if (problem) { event.target.value = ""; toast(problem); return; }
    setFiles(selected);
  };
  const serviceName = services.find((s) => s.id === Number(values.serviceId))?.name || "Impression";

  return (
    <>
      <div className="page-heading"><div><p className="eyebrow">On passe à l'action</p><h1>Créer une demande de devis</h1><p className="subheading">Quelques détails suffisent pour démarrer votre projet.</p></div></div>
      <div className="wizard-layout">
        <article className="panel"><div className="panel-body">
          <div className="wizard-progress">{["Prestation", "Précisions", "Validation"].map((label, index) => <span key={label} className={step >= index + 1 ? "active" : ""}>{index + 1}. {label}</span>)}</div>
          <form id="wizard-form" ref={formRef} onSubmit={submit}>
            {step === 1 && <>
              <h2 className="wizard-step-title">Que souhaitez-vous imprimer ?</h2><p className="wizard-step-sub">Choisissez une prestation et les caractéristiques de votre support.</p>
              <div className="field"><label htmlFor="serviceId">Type de prestation</label><select name="serviceId" id="serviceId" value={values.serviceId} onChange={set("serviceId", Number)}>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
              <div className="form-grid">
                <div className="field"><label htmlFor="format">Format</label><select id="format" name="format" value={values.format} onChange={set("format")}><option>A5</option><option>A6</option><option>A4</option><option>A3</option></select></div>
                <div className="field"><label htmlFor="quantity">Quantité</label><input id="quantity" name="quantity" type="number" min="1" max="1000000" value={values.quantity} onChange={set("quantity", num)} required /></div>
                <div className="field"><label htmlFor="color">Impression</label><select id="color" name="color" value={values.color} onChange={set("color")}><option>Noir et blanc</option><option>Couleur recto</option><option>Couleur recto-verso</option></select></div>
                <div className="field"><label htmlFor="paper">Papier</label><select id="paper" name="paper" value={values.paper} onChange={set("paper")}><option>Couché mat</option><option>Couché brillant</option><option>Recyclé</option></select></div>
                <div className="field"><label htmlFor="grammage">Grammage</label><select id="grammage" name="grammage" value={values.grammage} onChange={set("grammage", Number)}>{[90, 135, 170, 250, 300].map((g) => <option key={g} value={g}>{g} g/m²</option>)}</select></div>
                <div className="field"><label htmlFor="finish">Finition</label><select id="finish" name="finish" value={values.finish} onChange={set("finish")}><option>Aucun</option><option>Pelliculage mat</option><option>Vernis sélectif</option></select></div>
              </div>
            </>}
            {step === 2 && <>
              <h2 className="wizard-step-title">Quelques précisions</h2><p className="wizard-step-sub">Indiquez le délai, la livraison et vos besoins de création.</p>
              <div className="form-grid">
                <div className="field"><label htmlFor="deadline">Délai souhaité</label><select id="deadline" name="deadline" value={values.deadline} onChange={set("deadline")}><option>Standard (5-7 jours)</option><option>Express (2-3 jours)</option><option>Flexible</option></select></div>
                <div className="field"><label htmlFor="delivery">Mode de livraison</label><select id="delivery" name="delivery" value={values.delivery} onChange={set("delivery")}><option>Retrait atelier</option><option>Livraison en ville</option><option>Livraison nationale</option></select></div>
              </div>
              <label className="quote-box"><span><strong>J'ai besoin d'une création graphique</strong><p>Notre studio peut concevoir votre support (+350 MAD estimés).</p></span><input type="checkbox" name="designRequested" checked={values.designRequested} onChange={set("designRequested")} style={{ width: 18, height: 18, accentColor: "#23755b" }} /></label>
              <div className="field" style={{ marginTop: 15 }}><label htmlFor="notes">Informations complémentaires</label><textarea id="notes" name="notes" maxLength={1000} placeholder="Précisez votre projet, vos préférences ou vos contraintes…" value={values.notes} onChange={set("notes")} /></div>
              <div className="field" style={{ marginTop: 15 }}><label htmlFor="artwork-files">Vos fichiers (PDF, PNG, JPEG, AI, PSD · 8 Mo maximum par fichier)</label><input id="artwork-files" type="file" accept=".pdf,.png,.jpeg,.ai,.psd" multiple onChange={onFiles} /><FilePreviews files={files} /></div>
            </>}
            {step === 3 && <>
              <h2 className="wizard-step-title">Vérifiez votre demande</h2><p className="wizard-step-sub">Votre estimation est indicative. Le devis définitif sera confirmé par notre équipe.</p>
              <SummaryBox icon="printer" title="Votre prestation">{serviceName} · {values.format}</SummaryBox>
              <SummaryBox icon="layers" title="Configuration">{Number(values.quantity || 1000).toLocaleString("fr-FR")} exemplaires · {values.paper} · {values.finish}</SummaryBox>
              <SummaryBox icon="palette" title="Création graphique">{values.designRequested ? "Demandée" : "Non demandée"}</SummaryBox>
              <SummaryBox icon="file" title="Fichiers joints">{files.length ? files.map((f) => f.name).join(", ") : "Aucun fichier ajouté"}</SummaryBox>
              <p className="price-note" style={{ color: "#71808a" }}>En envoyant cette demande, vous autorisez PrintFlow à vous contacter au sujet de ce projet.</p>
            </>}
            <div className="wizard-actions">
              {step > 1 ? <button type="button" className="btn btn-secondary" onClick={() => setStep(step - 1)}><Icon name="arrow-left" /> Retour</button> : <span></span>}
              {step < 3 ? <button key="next" type="button" className="btn btn-primary" onClick={next}>Continuer <Icon name="arrow-right" /></button> : <button key="submit" type="submit" className="btn btn-primary">Envoyer ma demande <Icon name="send" /></button>}
            </div>
          </form>
        </div></article>
        <aside className="price-card">
          <p className="eyebrow">Estimation en direct</p><h2>Votre budget indicatif</h2>
          <span className="price-sub">À partir de</span><div className="price-total">{money(estimate.amountTtc)}</div><span className="price-sub">TTC · TVA incluse ({estimate.vatRate || 20}%)</span>
          <div className="price-separator"></div>
          <div className="price-row"><span>Montant HT estimé</span><strong>{money(estimate.amountHt)}</strong></div>
          <div className="price-row"><span>TVA</span><strong>{money(estimate.amountVat)}</strong></div>
          <p className="price-note">Estimation indicative basée sur votre configuration. Le tarif final sera confirmé dans le devis de l'équipe PrintFlow.</p>
        </aside>
      </div>
    </>
  );
}
