require("dotenv").config();
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const express = require("express");
const cookieParser = require("cookie-parser");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const PDFDocument = require("pdfkit");
const { query, one, withTransaction } = require("./db");
const { initDb } = require("./initDb");

const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-a-changer";
if (!process.env.JWT_SECRET) console.warn("⚠ JWT_SECRET absent : un secret de développement est utilisé. Définissez-le dans .env.");
const SESSION_MS = 8 * 60 * 60 * 1000;
const COOKIE = "printflow_session";
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, "..", "uploads"));
const CLIENT_DIST = path.resolve(__dirname, "..", "..", "client", "dist");
const MAX_FILE_BYTES = 8 * 1024 * 1024;
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const statusOrder = ["RECEIVED", "QUOTE_SENT", "ACCEPTED", "IN_PRODUCTION", "READY", "DELIVERED"];
const statusLabels = { RECEIVED: "Reçu", QUOTE_SENT: "Devis envoyé", ACCEPTED: "Accepté", IN_PRODUCTION: "En production", READY: "Prêt", DELIVERED: "Livré", CANCELLED: "Annulé" };
const pricingOptions = {
  formats: ["A6", "A5", "A4", "A3"], papers: ["Couché mat", "Couché brillant", "Recyclé"],
  colors: ["Noir et blanc", "Couleur recto", "Couleur recto-verso"], finishes: ["Aucun", "Pelliculage mat", "Vernis sélectif"],
  grammages: [90, 135, 170, 250, 300],
};
const calculatePrice = (service, options) => {
  const quantity = Number(options.quantity);
  const formatFactor = ({ A6: 0.65, A5: 1, A4: 1.7, A3: 2.8 })[options.format];
  const paperFactor = options.paper === "Couché brillant" ? 1.12 : options.paper === "Recyclé" ? 1.08 : 1;
  const grammage = Number(options.grammage);
  const grammageFactor = grammage >= 250 ? 1.35 : grammage >= 170 ? 1.18 : 1;
  const colorFactor = options.color === "Couleur recto-verso" ? 1.45 : options.color === "Couleur recto" ? 1.25 : 1;
  const finishFactor = options.finish === "Pelliculage mat" ? 1.2 : options.finish === "Vernis sélectif" ? 1.32 : 1;
  const quantityFactor = quantity >= 5000 ? 0.78 : quantity >= 1000 ? 0.88 : 1;
  const designFee = options.designRequested ? 350 : 0;
  const unitPrice = Math.round(service.base_price * formatFactor * paperFactor * grammageFactor * colorFactor * finishFactor * quantityFactor * 100) / 100;
  const amountHt = Math.round((unitPrice * quantity + designFee) * 100) / 100;
  const amountVat = Math.round(amountHt * service.vat_rate) / 100;
  return { unitPrice, amountHt, amountVat, amountTtc: amountHt + amountVat, vatRate: service.vat_rate, designFee };
};
const fileTypes = {
  ".pdf": { mediaType: "application/pdf", signature: (b) => b.subarray(0, 5).toString() === "%PDF-" },
  ".png": { mediaType: "image/png", signature: (b) => b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) },
  ".jpeg": { mediaType: "image/jpeg", signature: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  ".psd": { mediaType: "image/vnd.adobe.photoshop", signature: (b) => b.subarray(0, 4).toString() === "8BPS" },
  ".ai": { mediaType: "application/postscript", signature: (b) => b.subarray(0, 4).toString() === "%PDF" || b.subarray(0, 4).toString() === "%!PS" },
};
const safeFileName = (name) => path.basename(String(name || "").replace(/\\/g, "/")).replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 180);
const formatDate = (value) => new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" }).format(new Date(value));
const fail = (status, message) => Object.assign(new Error(message), { statusCode: status });
const str = (v, max) => String(v || "").trim().slice(0, max);

const USER_COLUMNS = `id, email, full_name AS "fullName", role, company, ice_siret AS "iceSiret", address, phone`;
const notify = (db, userId, orderId, title, body) => db.query("INSERT INTO notifications (user_id, order_id, title, body) VALUES ($1,$2,$3,$4)", [userId, orderId || null, title, body]);
const notifyTeam = async (db, orderId, title, body) => {
  for (const member of (await db.query("SELECT id FROM users WHERE role IN ('EMPLOYEE','ADMIN')")).rows) await notify(db, member.id, orderId, title, body);
};
const orderAccess = async (user, orderId) => {
  const order = await one(`SELECT orders.*, services.name AS service_name, users.full_name AS client_name, users.email AS client_email
    FROM orders JOIN services ON services.id = orders.service_id JOIN users ON users.id = orders.client_id WHERE orders.id = $1`, [orderId]);
  if (!order || (user.role === "CLIENT" && order.client_id !== user.id)) return null;
  return order;
};
const history = (db, orderId, actorId, status) => db.query("INSERT INTO status_history (order_id, actor_id, status) VALUES ($1,$2,$3)", [orderId, actorId, status]);

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(cookieParser());
// Les envois de fichiers (base64 en JSON) ont une limite plus large que le reste de l'API.
app.use("/api/orders/:id/files", express.json({ limit: Math.ceil(MAX_FILE_BYTES * 4 / 3) + 32 * 1024 }));
app.use(express.json({ limit: "1mb" }));
const wrap = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
const setSession = (res, userId) => {
  const token = jwt.sign({ sub: userId }, JWT_SECRET, { expiresIn: Math.floor(SESSION_MS / 1000) });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/", maxAge: SESSION_MS, secure: process.env.COOKIE_SECURE === "true" });
};

// --- Authentification JWT (cookie HttpOnly) + protection contre les requêtes inter-sites
app.use("/api", wrap(async (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (["POST", "PATCH", "DELETE"].includes(req.method) && req.headers.origin) {
    if (new URL(req.headers.origin).host !== req.headers.host) return res.status(403).json({ error: "Origine de requête invalide." });
  }
  req.user = null;
  const token = req.cookies[COOKIE];
  if (token) {
    try {
      const { sub } = jwt.verify(token, JWT_SECRET);
      req.user = await one(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [sub]);
    } catch { req.user = null; }
  }
  next();
}));
const needUser = (req, res, next) => (req.user ? next() : res.status(401).json({ error: "Connectez-vous pour continuer." }));
const role = (...roles) => (req, res, next) => (roles.includes(req.user.role) ? next() : res.status(403).json({ error: roles.length === 1 && roles[0] === "ADMIN" ? "Accès réservé à l'administrateur." : roles.length === 1 && roles[0] === "CLIENT" ? "Cette fonction est réservée aux clients." : "Accès réservé à l'équipe." }));

app.post("/api/register", wrap(async (req, res) => {
  const body = req.body;
  const fullName = str(body.fullName, 1000);
  const email = String(body.email || "").trim().toLowerCase();
  const password = body.password;
  if (fullName.length < 2 || fullName.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof password !== "string" || password.length < 8 || password.length > 128) {
    return res.status(400).json({ error: "Indiquez un nom, un e-mail valide et un mot de passe de 8 à 128 caractères." });
  }
  if (await one("SELECT id FROM users WHERE email = $1", [email])) return res.status(409).json({ error: "Un compte utilise déjà cette adresse e-mail." });
  let account;
  try {
    account = await one(`INSERT INTO users (email, password_hash, full_name, role, company, ice_siret, address, phone) VALUES ($1,$2,$3,'CLIENT',$4,$5,$6,$7) RETURNING ${USER_COLUMNS}`,
      [email, await bcrypt.hash(password, 10), fullName, str(body.company, 120), str(body.iceSiret, 60), str(body.address, 240), str(body.phone, 40)]);
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "Un compte utilise déjà cette adresse e-mail." });
    throw error;
  }
  setSession(res, account.id);
  res.status(201).json({ user: account });
}));
const DUMMY_HASH = bcrypt.hashSync("dummy-password", 10);
app.post("/api/login", wrap(async (req, res) => {
  const account = await one("SELECT * FROM users WHERE email = $1", [String(req.body.email || "").trim().toLowerCase()]);
  const ok = await bcrypt.compare(typeof req.body.password === "string" ? req.body.password : "", account ? account.password_hash : DUMMY_HASH);
  if (!account || !ok) return res.status(401).json({ error: "Adresse e-mail ou mot de passe incorrect." });
  setSession(res, account.id);
  res.json({ user: await one(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [account.id]) });
}));
app.post("/api/logout", (req, res) => { res.clearCookie(COOKIE, { httpOnly: true, sameSite: "lax", path: "/" }); res.json({ ok: true }); });
app.get("/api/me", (req, res) => (req.user ? res.json({ user: req.user }) : res.status(401).json({ error: "Connexion requise." })));

app.use("/api", needUser);
app.param("id", (req, res, next, value) => (/^\d+$/.test(value) ? next() : res.status(404).json({ error: "Route API introuvable." })));

app.route("/api/profile").all(role("CLIENT"))
  .get((req, res) => res.json({ user: req.user }))
  .patch(wrap(async (req, res) => {
    const b = req.body; const fullName = str(b.fullName, 1000);
    if (fullName.length < 2 || fullName.length > 100) return res.status(400).json({ error: "Le nom doit contenir entre 2 et 100 caractères." });
    const user = await one(`UPDATE users SET full_name=$1, company=$2, ice_siret=$3, address=$4, phone=$5 WHERE id=$6 RETURNING ${USER_COLUMNS}`,
      [fullName, str(b.company, 120), str(b.iceSiret, 60), str(b.address, 240), str(b.phone, 40), req.user.id]);
    res.json({ user });
  }));

const SERVICE_COLUMNS = `id, name, description, base_price AS "basePrice", vat_rate AS "vatRate"`;
app.get("/api/services", wrap(async (req, res) => res.json(await query(`SELECT ${SERVICE_COLUMNS} FROM services WHERE active = 1 ORDER BY id`))));

const validService = (b) => {
  const name = String(b.name || "").trim(), description = String(b.description || "").trim(), basePrice = Number(b.basePrice), vatRate = Number(b.vatRate);
  const ok = !(name.length < 2 || name.length > 80 || description.length > 300 || !Number.isFinite(basePrice) || basePrice < 0 || basePrice > 10000000 || !Number.isFinite(vatRate) || vatRate < 0 || vatRate > 100);
  return { ok, name, description, basePrice, vatRate };
};
app.get("/api/admin/services", role("ADMIN"), wrap(async (req, res) => res.json(await query(`SELECT ${SERVICE_COLUMNS}, active FROM services ORDER BY id`))));
app.post("/api/admin/services", role("ADMIN"), wrap(async (req, res) => {
  const s = validService(req.body);
  if (!s.ok) return res.status(400).json({ error: "Vérifiez le nom, le descriptif, le tarif (0–10 000 000) et la TVA (0–100 %)." });
  const row = await one("INSERT INTO services (name, description, base_price, vat_rate) VALUES ($1,$2,$3,$4) RETURNING id", [s.name, s.description, s.basePrice, s.vatRate]);
  res.status(201).json({ id: row.id });
}));
app.patch("/api/admin/services/:id", role("ADMIN"), wrap(async (req, res) => {
  const s = validService(req.body);
  if (!s.ok || (req.body.active !== 0 && req.body.active !== 1)) return res.status(400).json({ error: "Vérifiez les données du service et son statut actif." });
  const r = await query("UPDATE services SET name=$1, description=$2, base_price=$3, vat_rate=$4, active=$5 WHERE id=$6 RETURNING id", [s.name, s.description, s.basePrice, s.vatRate, req.body.active, Number(req.params.id)]);
  if (!r.length) return res.status(404).json({ error: "Service introuvable." });
  res.json({ ok: true });
}));
app.get("/api/admin/users", role("ADMIN"), wrap(async (req, res) => res.json(await query(`SELECT ${USER_COLUMNS} FROM users ORDER BY id`))));
app.patch("/api/admin/users/:id", role("ADMIN"), wrap(async (req, res) => {
  const targetId = Number(req.params.id);
  if (!["CLIENT", "EMPLOYEE", "ADMIN"].includes(req.body.role)) return res.status(400).json({ error: "Rôle utilisateur invalide." });
  if (targetId === req.user.id && req.body.role !== "ADMIN") return res.status(409).json({ error: "Vous ne pouvez pas retirer votre propre rôle administrateur." });
  const r = await query("UPDATE users SET role=$1 WHERE id=$2 RETURNING id", [req.body.role, targetId]);
  if (!r.length) return res.status(404).json({ error: "Utilisateur introuvable." });
  res.json({ ok: true });
}));

app.get("/api/notifications", wrap(async (req, res) => {
  const items = await query(`SELECT id, order_id AS "orderId", title, body, read_at AS "readAt", created_at AS "createdAt" FROM notifications WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 30`, [req.user.id]);
  res.json({ items, unreadCount: items.filter((i) => !i.readAt).length });
}));
app.post("/api/notifications/read-all", wrap(async (req, res) => { await query("UPDATE notifications SET read_at = NOW() WHERE user_id = $1 AND read_at IS NULL", [req.user.id]); res.json({ ok: true }); }));
app.patch("/api/notifications/:id/read", wrap(async (req, res) => {
  const r = await query("UPDATE notifications SET read_at = NOW() WHERE id = $1 AND user_id = $2 RETURNING id", [Number(req.params.id), req.user.id]);
  if (!r.length) return res.status(404).json({ error: "Notification introuvable." });
  res.json({ ok: true });
}));

const validOptions = (b, quantity) => pricingOptions.formats.includes(b.format) && pricingOptions.papers.includes(b.paper) && pricingOptions.colors.includes(b.color) && pricingOptions.finishes.includes(b.finish) && Number.isInteger(quantity) && quantity >= 1 && quantity <= 1000000;
app.post("/api/pricing/estimate", wrap(async (req, res) => {
  const b = req.body; const service = await one("SELECT * FROM services WHERE id = $1 AND active = 1", [Number(b.serviceId)]); const quantity = Number(b.quantity);
  if (!service || !validOptions(b, quantity) || !pricingOptions.grammages.includes(Number(b.grammage))) return res.status(400).json({ error: "Vérifiez les options et choisissez une quantité comprise entre 1 et 1 000 000." });
  res.json(calculatePrice(service, b));
}));
app.post("/api/orders", role("CLIENT"), wrap(async (req, res) => {
  const b = req.body; const service = await one("SELECT * FROM services WHERE id = $1 AND active = 1", [Number(b.serviceId)]); const quantity = Number(b.quantity);
  if (!service || !validOptions(b, quantity)) return res.status(400).json({ error: "Vérifiez les options de votre demande et la quantité." });
  const grammage = Number(b.grammage);
  if (!pricingOptions.grammages.includes(grammage)) return res.status(400).json({ error: "Grammage non pris en charge." });
  const designRequested = Boolean(b.designRequested);
  const price = calculatePrice(service, { ...b, quantity, grammage, designRequested });
  const created = await withTransaction(async (db) => {
    const { id } = (await db.query("SELECT nextval(pg_get_serial_sequence('orders','id')) AS id")).rows[0];
    const orderNumber = `PF-${new Date().getFullYear()}-${String(id).padStart(4, "0")}`;
    await db.query(`INSERT INTO orders (id, order_number, client_id, service_id, format, quantity, color, paper, grammage, finish, deadline, delivery, design_requested, notes, unit_price, amount_ht, vat_rate, amount_vat, amount_ttc, status)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,'RECEIVED')`,
      [id, orderNumber, req.user.id, service.id, b.format, quantity, b.color, b.paper, grammage, b.finish, String(b.deadline || "Standard (5-7 jours)"), String(b.delivery || "Retrait atelier"), designRequested ? 1 : 0, String(b.notes || "").slice(0, 1000), price.unitPrice, price.amountHt, service.vat_rate, price.amountVat, price.amountTtc]);
    await history(db, id, req.user.id, "RECEIVED");
    await notifyTeam(db, Number(id), "Nouvelle demande de devis", `Une nouvelle demande ${orderNumber} a été reçue.`);
    return { id: Number(id), orderNumber };
  });
  res.status(201).json(created);
}));

app.route("/api/orders/:id/files")
  .get(wrap(async (req, res) => {
    const order = await orderAccess(req.user, Number(req.params.id));
    if (!order) return res.status(404).json({ error: "Commande introuvable." });
    res.json(await query(`SELECT id, original_name AS "originalName", media_type AS "mediaType", size_bytes AS "sizeBytes", created_at AS "createdAt" FROM order_files WHERE order_id = $1 ORDER BY created_at DESC, id DESC`, [order.id]));
  }))
  .post(wrap(async (req, res) => {
    const order = await orderAccess(req.user, Number(req.params.id));
    if (!order) return res.status(404).json({ error: "Commande introuvable." });
    const body = req.body;
    const originalName = safeFileName(body.name); const extension = path.extname(originalName).toLowerCase(); const type = fileTypes[extension];
    if (!type) return res.status(400).json({ error: "Format refusé. Formats autorisés : PDF, PNG, JPEG, AI et PSD." });
    if (typeof body.data !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(body.data)) return res.status(400).json({ error: "Le fichier transmis n'est pas valide." });
    if (body.data.length > Math.ceil(MAX_FILE_BYTES * 4 / 3) + 4) return res.status(413).json({ error: "Le fichier dépasse la limite de 8 Mo." });
    const buffer = Buffer.from(body.data, "base64");
    if (!buffer.length || buffer.length > MAX_FILE_BYTES) return res.status(413).json({ error: "La taille maximale autorisée est de 8 Mo par fichier." });
    if (buffer.toString("base64") !== body.data || !type.signature(buffer)) return res.status(400).json({ error: "Le contenu du fichier ne correspond pas à son format." });
    if ((await one("SELECT COUNT(*)::int AS count FROM order_files WHERE order_id = $1", [order.id])).count >= 10) return res.status(409).json({ error: "La limite de 10 fichiers par commande est atteinte." });
    const storedName = `${crypto.randomBytes(20).toString("hex")}${extension}`; const storedPath = path.join(UPLOAD_DIR, storedName);
    try {
      fs.writeFileSync(storedPath, buffer, { flag: "wx", mode: 0o600 });
      const row = await withTransaction(async (db) => {
        const r = (await db.query("INSERT INTO order_files (order_id, uploader_id, original_name, stored_name, media_type, size_bytes) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id", [order.id, req.user.id, originalName, storedName, type.mediaType, buffer.length])).rows[0];
        if (req.user.role === "CLIENT") await notifyTeam(db, order.id, "Nouveau fichier client", `Un fichier a été ajouté à la commande ${order.order_number}.`);
        else await notify(db, order.client_id, order.id, "Fichier ajouté au projet", `L'équipe a ajouté un fichier à la commande ${order.order_number}.`);
        return r;
      });
      res.status(201).json({ id: row.id, originalName, sizeBytes: buffer.length });
    } catch (error) { if (fs.existsSync(storedPath)) fs.unlinkSync(storedPath); throw error; }
  }));
app.get("/api/files/:id/download", wrap(async (req, res) => {
  const file = await one("SELECT * FROM order_files WHERE id = $1", [Number(req.params.id)]);
  if (!file || !(await orderAccess(req.user, file.order_id))) return res.status(404).json({ error: "Fichier introuvable." });
  const storedPath = path.join(UPLOAD_DIR, file.stored_name);
  if (!fs.existsSync(storedPath)) return res.status(404).json({ error: "Le fichier n'est plus disponible." });
  const inline = ["application/pdf", "image/png", "image/jpeg"].includes(file.media_type);
  res.set({ "Content-Type": file.media_type, "Content-Length": file.size_bytes, "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.original_name)}`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; frame-ancestors 'self'" });
  fs.createReadStream(storedPath).pipe(res);
}));

app.get("/api/orders", wrap(async (req, res) => {
  const client = req.user.role === "CLIENT";
  res.json(await query(`SELECT orders.*, services.name AS service_name, users.full_name AS client_name,
      (SELECT id FROM quotes WHERE order_id = orders.id ORDER BY version DESC LIMIT 1) AS quote_id,
      (SELECT quote_number FROM quotes WHERE order_id = orders.id ORDER BY version DESC LIMIT 1) AS quote_number,
      (SELECT decision FROM quotes WHERE order_id = orders.id ORDER BY version DESC LIMIT 1) AS quote_decision
    FROM orders JOIN services ON services.id = orders.service_id JOIN users ON users.id = orders.client_id
    ${client ? "WHERE orders.client_id = $1" : ""} ORDER BY orders.created_at DESC, orders.id DESC`, client ? [req.user.id] : []));
}));
app.get("/api/orders/:id/quote-details", wrap(async (req, res) => {
  const order = await orderAccess(req.user, Number(req.params.id));
  if (!order) return res.status(404).json({ error: "Commande introuvable." });
  res.json(await query(`SELECT id, quote_number AS "quoteNumber", version, issued_at AS "issuedAt", valid_until AS "validUntil", amount_ht AS "amountHt", vat_rate AS "vatRate", amount_vat AS "amountVat", amount_ttc AS "amountTtc", decision, refusal_reason AS "refusalReason", revision_comment AS "revisionComment", signed, decided_at AS "decidedAt" FROM quotes WHERE order_id = $1 ORDER BY version DESC`, [order.id]));
}));
app.get("/api/admin/dashboard", role("ADMIN"), wrap(async (req, res) => {
  const quoteCount = (await one("SELECT COUNT(*)::int AS c FROM orders WHERE status IN ('RECEIVED','QUOTE_SENT')")).c;
  const activeCount = (await one("SELECT COUNT(*)::int AS c FROM orders WHERE status IN ('ACCEPTED','IN_PRODUCTION','READY')")).c;
  const revenue = (await one("SELECT COALESCE(SUM(amount_ttc), 0)::float8 AS t FROM orders WHERE status IN ('ACCEPTED','IN_PRODUCTION','READY','DELIVERED')")).t;
  res.json({ quoteCount, activeCount, revenue });
}));

app.patch("/api/orders/:id/status", role("EMPLOYEE", "ADMIN"), wrap(async (req, res) => {
  const order = await orderAccess(req.user, Number(req.params.id));
  if (!order) return res.status(404).json({ error: "Commande introuvable." });
  const next = req.body.status;
  if (order.status === "CANCELLED") return res.status(409).json({ error: "Cette commande est annulée." });
  if (next === "ACCEPTED") return res.status(409).json({ error: "Le client doit accepter le devis avant le lancement de la production." });
  if (statusOrder.indexOf(next) !== statusOrder.indexOf(order.status) + 1) return res.status(409).json({ error: `Transition invalide. Étape actuelle : ${statusLabels[order.status]}.` });
  await withTransaction(async (db) => {
    await db.query("UPDATE orders SET status = $1 WHERE id = $2", [next, order.id]);
    await history(db, order.id, req.user.id, next);
    await notify(db, order.client_id, order.id, "Statut de commande mis à jour", `Votre commande ${order.order_number} est maintenant « ${statusLabels[next]} ».`);
  });
  res.json({ ok: true, status: next });
}));
app.post("/api/orders/:id/quote", role("EMPLOYEE", "ADMIN"), wrap(async (req, res) => {
  const order = await orderAccess(req.user, Number(req.params.id));
  if (!order) return res.status(404).json({ error: "Commande introuvable." });
  const latest = await one("SELECT decision, version FROM quotes WHERE order_id = $1 ORDER BY version DESC LIMIT 1", [order.id]);
  if (!(order.status === "RECEIVED" || (order.status === "QUOTE_SENT" && latest && latest.decision === "REVISION_REQUESTED"))) return res.status(409).json({ error: "Le devis ne peut être émis ou révisé dans cet état." });
  const result = await withTransaction(async (db) => {
    const { id } = (await db.query("SELECT nextval(pg_get_serial_sequence('quotes','id')) AS id")).rows[0];
    const issuedAt = new Date(); const quoteNumber = `DEV-${issuedAt.getFullYear()}-${String(id).padStart(4, "0")}`;
    await db.query(`INSERT INTO quotes (id, order_id, quote_number, version, issued_at, valid_until, amount_ht, vat_rate, amount_vat, amount_ttc) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [id, order.id, quoteNumber, latest ? latest.version + 1 : 1, issuedAt, new Date(issuedAt.getTime() + 14 * 86400000), order.amount_ht, order.vat_rate, order.amount_vat, order.amount_ttc]);
    if (order.status === "RECEIVED") { await db.query("UPDATE orders SET status = 'QUOTE_SENT' WHERE id = $1", [order.id]); await history(db, order.id, req.user.id, "QUOTE_SENT"); }
    await notify(db, order.client_id, order.id, "Votre devis est disponible", `Le devis ${quoteNumber} est prêt à être consulté.`);
    return { quoteNumber };
  });
  res.status(201).json(result);
}));
app.post("/api/quotes/:id/decision", role("CLIENT"), wrap(async (req, res) => {
  const b = req.body;
  const quote = await one(`SELECT quotes.*, orders.client_id, orders.id AS order_id, orders.order_number, orders.status AS order_status,
      (SELECT id FROM quotes latest WHERE latest.order_id = orders.id ORDER BY latest.version DESC LIMIT 1) AS latest_quote_id
    FROM quotes JOIN orders ON orders.id = quotes.order_id WHERE quotes.id = $1`, [Number(req.params.id)]);
  if (!quote || quote.client_id !== req.user.id) return res.status(404).json({ error: "Devis introuvable." });
  if (quote.latest_quote_id !== quote.id || quote.decision !== "PENDING" || quote.order_status !== "QUOTE_SENT") return res.status(409).json({ error: "Seul le devis en attente le plus récent peut recevoir une réponse." });
  const decisions = { accept: "ACCEPTED", refuse: "REFUSED", revise: "REVISION_REQUESTED" };
  if (!decisions[b.decision]) return res.status(400).json({ error: "Choix de réponse invalide." });
  const reason = str(b.reason, 500), comment = str(b.comment, 500);
  if (b.decision === "accept" && b.signed !== true) return res.status(400).json({ error: "La signature numérique est requise pour accepter le devis." });
  if (b.decision === "refuse" && !reason) return res.status(400).json({ error: "Un motif de refus est obligatoire." });
  if (b.decision === "revise" && !comment) return res.status(400).json({ error: "Précisez la modification souhaitée." });
  await withTransaction(async (db) => {
    await db.query("UPDATE quotes SET decision=$1, refusal_reason=$2, revision_comment=$3, signed=$4, decided_at=NOW() WHERE id=$5", [decisions[b.decision], reason, comment, b.decision === "accept" ? 1 : 0, quote.id]);
    if (b.decision === "refuse") { await db.query("UPDATE orders SET status = 'CANCELLED' WHERE id = $1", [quote.order_id]); await history(db, quote.order_id, req.user.id, "CANCELLED"); }
    if (b.decision === "accept") { await db.query("UPDATE orders SET status = 'ACCEPTED' WHERE id = $1 AND status = 'QUOTE_SENT'", [quote.order_id]); await history(db, quote.order_id, req.user.id, "ACCEPTED"); }
    const label = { accept: "accepté", refuse: "refusé", revise: "une modification a été demandée" }[b.decision];
    await notifyTeam(db, quote.order_id, "Réponse client au devis", `Le client a ${label} le devis de la commande ${quote.order_number}.`);
  });
  res.json({ ok: true, decision: decisions[b.decision] });
}));

app.get("/api/quotes/:id/pdf", wrap(async (req, res) => {
  const quote = await one(`SELECT quotes.*, orders.order_number, orders.client_id, orders.format, orders.quantity, orders.color, orders.paper, orders.grammage, orders.finish, orders.deadline, orders.delivery, orders.design_requested, services.name AS service_name, users.full_name AS client_name, users.company AS client_company
    FROM quotes JOIN orders ON orders.id = quotes.order_id JOIN services ON services.id = orders.service_id JOIN users ON users.id = orders.client_id WHERE quotes.id = $1`, [Number(req.params.id)]);
  if (!quote || (req.user.role === "CLIENT" && quote.client_id !== req.user.id)) return res.status(404).json({ error: "Devis introuvable." });
  res.set({ "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${quote.quote_number}.pdf"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
  const doc = new PDFDocument({ size: "A4", margin: 48, info: { Title: `Devis ${quote.quote_number}`, Author: "PrintFlow" } });
  doc.on("error", (error) => { console.error(error); if (!res.destroyed) res.destroy(error); });
  doc.pipe(res);
  doc.fillColor("#23755b").fontSize(23).font("Helvetica-Bold").text("PrintFlow");
  doc.fillColor("#71808a").fontSize(9).font("Helvetica").text("ATELIER D'IMPRESSION");
  doc.moveDown(1.5);
  doc.fillColor("#182b36").fontSize(19).font("Helvetica-Bold").text("DEVIS");
  doc.fontSize(11).font("Helvetica").text(`N° ${quote.quote_number} · Version ${quote.version}`);
  doc.moveDown(0.7);
  doc.fontSize(10).text(`Émis le : ${formatDate(quote.issued_at)}`);
  doc.text(`Valide jusqu'au : ${formatDate(quote.valid_until)}`);
  doc.moveDown();
  doc.font("Helvetica-Bold").text("Client");
  doc.font("Helvetica").text(quote.client_name);
  if (quote.client_company) doc.text(quote.client_company);
  doc.moveDown();
  doc.font("Helvetica-Bold").text("Détail de la prestation");
  doc.moveDown(0.5);
  doc.font("Helvetica").text(`${quote.service_name} · ${quote.format} · ${Number(quote.quantity).toLocaleString("fr-FR")} exemplaires`);
  doc.text(`${quote.color} · ${quote.paper} ${quote.grammage} g/m² · ${quote.finish}`);
  doc.text(`Délai : ${quote.deadline} · Livraison : ${quote.delivery}`);
  if (quote.design_requested) doc.text("Création graphique : incluse");
  doc.moveDown(1.5);
  const totalsX = 340;
  doc.moveTo(totalsX, doc.y).lineTo(547, doc.y).strokeColor("#e8ecef").stroke();
  doc.moveDown(0.6);
  doc.font("Helvetica").text(`Montant HT : ${Number(quote.amount_ht).toFixed(2)} MAD`, totalsX, doc.y, { align: "right" });
  doc.text(`TVA (${quote.vat_rate}%) : ${Number(quote.amount_vat).toFixed(2)} MAD`, totalsX, doc.y + 5, { align: "right" });
  doc.moveDown(1.2);
  doc.fillColor("#23755b").font("Helvetica-Bold").fontSize(14).text(`TOTAL TTC : ${Number(quote.amount_ttc).toFixed(2)} MAD`, totalsX, doc.y, { align: "right" });
  doc.moveDown(3);
  doc.fillColor("#182b36").fontSize(11).font("Helvetica-Bold").text("Conditions générales de vente");
  doc.moveDown(0.4);
  doc.fontSize(9).font("Helvetica").fillColor("#52636c").text("Ce devis est valable 14 jours à compter de sa date d'émission. La production démarre après acceptation du devis par le client. Les délais indiqués sont estimatifs et courent à partir de la validation des fichiers prêts à imprimer. Les montants sont exprimés en dirhams marocains (MAD). Toute modification du projet peut nécessiter un devis révisé.");
  doc.moveDown();
  doc.fontSize(8).fillColor("#89969c").text(`Commande ${quote.order_number} · Document généré par PrintFlow — version démonstration`);
  doc.end();
}));

app.route("/api/orders/:id/messages")
  .get(wrap(async (req, res) => {
    const order = await orderAccess(req.user, Number(req.params.id));
    if (!order) return res.status(404).json({ error: "Commande introuvable." });
    res.json(await query(`SELECT messages.id, messages.body, messages.created_at AS "createdAt", users.full_name AS "senderName", users.role AS "senderRole" FROM messages JOIN users ON users.id = messages.sender_id WHERE messages.order_id = $1 ORDER BY messages.created_at, messages.id`, [order.id]));
  }))
  .post(wrap(async (req, res) => {
    const order = await orderAccess(req.user, Number(req.params.id));
    if (!order) return res.status(404).json({ error: "Commande introuvable." });
    const message = String(req.body.body || "").trim();
    if (!message || message.length > 2000) return res.status(400).json({ error: "Le message doit contenir entre 1 et 2 000 caractères." });
    const row = await withTransaction(async (db) => {
      const r = (await db.query("INSERT INTO messages (order_id, sender_id, body) VALUES ($1,$2,$3) RETURNING id", [order.id, req.user.id, message])).rows[0];
      if (req.user.role === "CLIENT") await notifyTeam(db, order.id, "Nouveau message client", `Un nouveau message a été ajouté à la commande ${order.order_number}.`);
      else await notify(db, order.client_id, order.id, "Nouveau message PrintFlow", `L'équipe a répondu au sujet de la commande ${order.order_number}.`);
      return r;
    });
    res.status(201).json({ id: row.id });
  }));

app.use("/api", (req, res) => res.status(404).json({ error: "Route API introuvable." }));

// --- Interface React (build Vite) servie par Express
const securityHeaders = (res) => res.set({ "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin", "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data: blob:; frame-src 'self' blob:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'" });
if (fs.existsSync(CLIENT_DIST)) {
  app.use((req, res, next) => { securityHeaders(res); next(); });
  app.use(express.static(CLIENT_DIST, { setHeaders: (res, file) => { if (/service-worker\.js$|manifest\.webmanifest$/.test(file)) res.set("Cache-Control", "no-cache"); if (/service-worker\.js$/.test(file)) res.set("Service-Worker-Allowed", "/"); } }));
  app.use((req, res) => (req.method === "GET" ? res.sendFile(path.join(CLIENT_DIST, "index.html")) : res.status(404).json({ error: "Page introuvable." })));
} else {
  app.get("/", (req, res) => res.type("text").send("API PrintFlow active. Construisez l'interface : cd client && npm run build (ou lancez npm run dev dans client/)."));
}

app.use((error, req, res, next) => { // eslint-disable-line no-unused-vars
  let status = error.statusCode || error.status || 500, message = error.statusCode ? error.message : "Une erreur est survenue. Réessayez.";
  if (error.type === "entity.parse.failed") { status = 400; message = "Le contenu envoyé n'est pas un JSON valide."; }
  if (error.type === "entity.too.large") { status = 413; message = "La requête dépasse la taille maximale autorisée."; }
  if (status >= 500) console.error(error);
  if (res.headersSent) return res.destroy();
  res.status(status).json({ error: message });
});

initDb().then(() => app.listen(PORT, () => {
  console.log(`PrintFlow disponible sur http://localhost:${PORT}`);
  console.log("Comptes de démonstration : client@printflow.demo, equipe@printflow.demo, admin@printflow.demo");
})).catch((error) => { console.error("Impossible de démarrer : vérifiez DATABASE_URL et que PostgreSQL est lancé.\n", error.message); process.exit(1); });
