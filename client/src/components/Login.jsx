import { useState } from "react";
import { api } from "../api.js";
import { Icon, BrandMark, LoginArt } from "../icons.jsx";

export default function Login({ onLoggedIn, onRegistered, toast }) {
  const [mode, setMode] = useState("login");
  const [error, setError] = useState("");
  const [formKey, setFormKey] = useState(0);
  const registering = mode === "register";

  const submit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      if (registering) {
        const result = await api("/api/register", {
          method: "POST",
          body: JSON.stringify({ fullName: form.get("fullName"), email: form.get("email"), password: form.get("password"), company: form.get("company") }),
        });
        await onRegistered(result.user);
      } else {
        const result = await api("/api/login", { method: "POST", body: JSON.stringify({ email: form.get("email"), password: form.get("password") }) });
        await onLoggedIn(result.user);
      }
    } catch (err) {
      if (registering) toast(err.message);
      else { setError(err.message); setFormKey((key) => key + 1); }
    }
  };
  const demoLogin = async (email) => {
    try {
      const result = await api("/api/login", { method: "POST", body: JSON.stringify({ email, password: "PrintFlow2026!" }) });
      await onLoggedIn(result.user);
    } catch (err) { toast(err.message); }
  };
  const switchMode = (next) => { setMode(next); setError(""); setFormKey((key) => key + 1); };

  return (
    <main className="login-screen">
      <section className="login-art">
        <div className="login-brand"><BrandMark /><span className="brand-name">PrintFlow<small>ATELIER D'IMPRESSION</small></span></div>
        <div className="login-copy"><p className="eyebrow">Vos idées, notre papier</p><h1>L'impression bien pensée, du devis à la livraison.</h1><p>Configurez votre projet, obtenez une estimation claire et suivez chaque étape depuis votre espace personnel.</p></div>
        <LoginArt />
        <div className="login-chips"><span><Icon name="zap" /> Estimation instantanée</span><span><Icon name="shield" /> Devis PDF sécurisé</span><span><Icon name="truck" /> Suivi jusqu'à la livraison</span></div>
        <div className="login-foot">Une expérience de démonstration — données locales uniquement.</div>
      </section>
      <section className="login-form-area">
        <form className="login-form" id={registering ? "register-form" : "login-form"} key={`${mode}-${formKey}`} onSubmit={submit}>
          <p className="eyebrow">Bienvenue chez PrintFlow</p>
          <h2>{registering ? "Créer votre compte" : "Connectez-vous"}</h2>
          <p>{registering ? "Créez un espace client pour suivre vos projets." : "Accédez à votre espace de suivi et de commande."}</p>
          {registering && <>
            <div className="field"><label htmlFor="fullName">Nom complet</label><input id="fullName" name="fullName" autoComplete="name" minLength={2} maxLength={100} required /></div>
            <div className="field"><label htmlFor="company">Entreprise (facultatif)</label><input id="company" name="company" autoComplete="organization" maxLength={120} /></div>
          </>}
          <div className="field"><label htmlFor="email">Adresse e-mail</label><input id="email" name="email" type="email" autoComplete="username" placeholder="vous@entreprise.ma" required /></div>
          <div className="field"><label htmlFor="password">Mot de passe</label><input id="password" name="password" type="password" autoComplete={registering ? "new-password" : "current-password"} minLength={registering ? 8 : 1} placeholder={registering ? "8 caractères minimum" : "Votre mot de passe"} required /></div>
          {error && <p className="error-text">{error}</p>}
          <button className="btn btn-primary" type="submit">{registering ? "Créer mon compte" : "Se connecter"} <Icon name="arrow-right" /></button>
          <button className="auth-switch" type="button" onClick={() => switchMode(registering ? "login" : "register")}>{registering ? "Déjà un compte ? Se connecter" : "Nouveau chez PrintFlow ? Créer un compte"}</button>
          {!registering && (
            <div className="demo-access"><strong>COMPTES DE DÉMONSTRATION · mot de passe : PrintFlow2026!</strong>
              <button type="button" onClick={() => demoLogin("client@printflow.demo")}><Icon name="user" /> Client</button>
              <button type="button" onClick={() => demoLogin("equipe@printflow.demo")}><Icon name="printer" /> Équipe</button>
              <button type="button" onClick={() => demoLogin("admin@printflow.demo")}><Icon name="shield" /> Admin</button>
            </div>
          )}
        </form>
      </section>
    </main>
  );
}
