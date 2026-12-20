import { useCallback, useEffect, useRef, useState } from "react";
import { api, setUnauthorizedHandler } from "./api.js";
import { BrandMark } from "./icons.jsx";
import Login from "./components/Login.jsx";
import Shell from "./components/Shell.jsx";
import { Toast } from "./components/Common.jsx";
import { Overview, Orders, Analytics, Profile, Catalog, Users } from "./components/Pages.jsx";
import Wizard from "./components/Wizard.jsx";
import OrderDetail from "./components/OrderDetail.jsx";

export default function App() {
  const [booting, setBooting] = useState(true);
  const [me, setMe] = useState(null);
  const [services, setServices] = useState([]);
  const [orders, setOrders] = useState([]);
  const [page, setPageState] = useState("overview");
  const [detailId, setDetailId] = useState(null);
  const [toastState, setToastState] = useState({ show: false, message: "" });
  const [installPrompt, setInstallPrompt] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const timer = useRef(null);

  const toast = useCallback((message) => {
    setToastState({ show: true, message });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToastState((s) => ({ ...s, show: false })), 2800);
  }, []);

  const refreshData = useCallback(async () => {
    const [s, o] = await Promise.all([api("/api/services"), api("/api/orders")]);
    setServices(s); setOrders(o); setRefreshKey((k) => k + 1);
    return { s, o };
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => { setMe(null); setServices([]); setOrders([]); });
    (async () => {
      try { const result = await api("/api/me"); setMe(result.user); await refreshData(); } catch { setMe(null); }
      setBooting(false);
    })();
  }, [refreshData]);

  useEffect(() => {
    const onPrompt = (event) => { event.preventDefault(); setInstallPrompt(event); };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener("beforeinstallprompt", onPrompt); window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  const install = async () => {
    if (!installPrompt) return;
    try { await installPrompt.prompt(); await installPrompt.userChoice; setInstallPrompt(null); }
    catch (error) { toast("L'installation de PrintFlow n'a pas pu démarrer."); console.error("Échec de l'installation PrintFlow.", error); }
  };

  const setPage = async (next) => {
    setDetailId(null);
    try { setOrders(await api("/api/orders")); } catch (error) { toast(error.message); }
    setPageState(next);
  };
  const openOrder = async (id) => {
    try { setOrders(await api("/api/orders")); } catch { /* garde la liste actuelle */ }
    setPageState("orders"); setDetailId(Number(id));
  };
  const onLoggedIn = async (user) => { setMe(user); setPageState("overview"); setDetailId(null); await refreshData(); };
  const onRegistered = async (user) => { await onLoggedIn(user); toast("Votre compte client est créé."); };
  const logout = async () => {
    try { await api("/api/logout", { method: "POST", body: "{}" }); } catch { /* ignoré */ }
    setMe(null); setServices([]); setOrders([]); setPageState("overview"); setDetailId(null);
  };
  const sendQuote = async (orderId) => {
    try { await api(`/api/orders/${orderId}/quote`, { method: "POST", body: "{}" }); await refreshData(); toast("Devis préparé et envoyé au client."); }
    catch (error) { toast(error.message); }
  };
  const wizardDone = async (orderId, message, openDetail) => {
    await refreshData(); toast(message);
    if (openDetail) { setPageState("orders"); setDetailId(orderId); } else { setPageState("orders"); setDetailId(null); }
  };

  if (booting) return <div className="boot-screen"><BrandMark /><p>Préparation de votre atelier…</p></div>;
  if (!me) return <><Login onLoggedIn={onLoggedIn} onRegistered={onRegistered} toast={toast} /><Toast toast={toastState} /></>;

  const titles = { overview: "Vue d'ensemble", orders: me.role === "CLIENT" ? "Mes commandes" : "Commandes", "new-order": "Nouvelle demande", analytics: "Analytiques", profile: "Mon profil", catalog: "Catalogue & tarifs", users: "Utilisateurs" };
  const allowed = { CLIENT: ["overview", "orders", "new-order", "profile"], EMPLOYEE: ["overview", "orders"], ADMIN: ["overview", "orders", "analytics", "catalog", "users"] }[me.role];
  const current = allowed.includes(page) ? page : "overview";
  const detailOrder = detailId ? orders.find((o) => o.id === detailId) : null;

  let content;
  if (detailOrder) content = <OrderDetail key={detailOrder.id} me={me} order={detailOrder} onBack={() => { setDetailId(null); }} onChanged={refreshData} onSendQuote={sendQuote} toast={toast} />;
  else if (current === "overview") content = <Overview me={me} orders={orders} onPage={setPage} onDetail={openOrder} />;
  else if (current === "orders") content = <Orders me={me} orders={orders} onPage={setPage} onDetail={openOrder} onSendQuote={sendQuote} />;
  else if (current === "new-order") content = <Wizard key="wizard" services={services} onDone={wizardDone} toast={toast} />;
  else if (current === "analytics") content = <Analytics me={me} orders={orders} onDetail={openOrder} />;
  else if (current === "profile") content = <Profile me={me} onSaved={setMe} toast={toast} />;
  else if (current === "catalog") content = <Catalog me={me} onChanged={refreshData} toast={toast} />;
  else content = <Users me={me} toast={toast} />;

  return (
    <>
      <Shell me={me} page={detailOrder ? "orders" : current} title={titles[detailOrder ? "orders" : current]} refreshKey={refreshKey} installPrompt={installPrompt} onInstall={install} onPage={setPage} onLogout={logout} toast={toast} onOpenOrder={openOrder}>{content}</Shell>
      <Toast toast={toastState} />
    </>
  );
}
