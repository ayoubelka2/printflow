// Crée les tables (database/schema.sql) et insère les données de démonstration si la base est vide.
const fs = require("node:fs");
const path = require("node:path");
const bcrypt = require("bcryptjs");
const { pool, one } = require("./db");

async function initDb() {
  await pool.query(fs.readFileSync(path.join(__dirname, "..", "..", "database", "schema.sql"), "utf8"));
  const { count } = await one("SELECT COUNT(*)::int AS count FROM users");
  if (count > 0) return false;

  const demoHash = await bcrypt.hash("PrintFlow2026!", 10);
  for (const [email, name, role, company] of [
    ["client@printflow.demo", "Amine Client", "CLIENT", "Atelier Atlas"],
    ["equipe@printflow.demo", "Sara Équipe", "EMPLOYEE", "PrintFlow"],
    ["admin@printflow.demo", "Nadia Admin", "ADMIN", "PrintFlow"],
  ]) {
    await pool.query("INSERT INTO users (email, password_hash, full_name, role, company) VALUES ($1,$2,$3,$4,$5)", [email, demoHash, name, role, company]);
  }
  for (const s of [
    ["Cartes de visite", "Impression professionnelle recto-verso", 0.8, 20],
    ["Flyers", "Flyers personnalisés, plusieurs formats disponibles", 0.35, 20],
    ["Documents", "Impression de documents et brochures", 0.12, 20],
    ["Création graphique", "Accompagnement créatif par notre studio", 350, 20],
  ]) await pool.query("INSERT INTO services (name, description, base_price, vat_rate) VALUES ($1,$2,$3,$4)", s);

  const client = await one("SELECT id FROM users WHERE role = 'CLIENT'");
  const service = await one("SELECT id, base_price, vat_rate FROM services WHERE name = 'Flyers'");
  const subtotal = 0.35 * 1000;
  const tax = (subtotal * service.vat_rate) / 100;
  const order = await one(`INSERT INTO orders (order_number, client_id, service_id, format, quantity, color, paper, grammage, finish, deadline, delivery, notes, unit_price, amount_ht, vat_rate, amount_vat, amount_ttc, status)
    VALUES ('PF-2026-0001',$1,$2,'A5',1000,'Couleur recto-verso','Couché mat',135,'Aucun','Standard (5-7 jours)','Retrait atelier','Exemple de demande pour la démonstration.',$3,$4,$5,$6,$7,'QUOTE_SENT') RETURNING id`,
    [client.id, service.id, service.base_price, subtotal, service.vat_rate, tax, subtotal + tax]);
  const now = new Date();
  await pool.query(`INSERT INTO quotes (order_id, quote_number, issued_at, valid_until, amount_ht, vat_rate, amount_vat, amount_ttc) VALUES ($1,'DEV-2026-0001',$2,$3,$4,$5,$6,$7)`,
    [order.id, now, new Date(now.getTime() + 14 * 86400000), subtotal, service.vat_rate, tax, subtotal + tax]);
  for (const status of ["RECEIVED", "QUOTE_SENT"]) await pool.query("INSERT INTO status_history (order_id, actor_id, status) VALUES ($1,2,$2)", [order.id, status]);
  return true;
}
module.exports = { initDb };

if (require.main === module) {
  initDb().then((seeded) => { console.log(seeded ? "Base initialisée avec les données de démonstration." : "Base déjà initialisée."); return pool.end(); })
    .catch((error) => { console.error(error); process.exit(1); });
}
