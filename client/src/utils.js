export const STATUS = {
  RECEIVED: "Reçu", QUOTE_SENT: "Devis envoyé", ACCEPTED: "Accepté",
  IN_PRODUCTION: "En production", READY: "Prêt", DELIVERED: "Livré",
};
const moneyFormat = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "MAD" });
export const money = (value) => moneyFormat.format(value || 0);
export const initials = (name) => String(name || "").split(" ").map((word) => word[0]).slice(0, 2).join("").toUpperCase();

// Accepte les dates SQLite ("YYYY-MM-DD HH:MM:SS", UTC sans fuseau) et ISO 8601 ("...T...Z").
export function parseDate(value) {
  if (value instanceof Date) return value;
  const text = String(value ?? "");
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(text)) return new Date(`${text.replace(" ", "T")}Z`);
  return new Date(text);
}
export const formatDate = (value) => parseDate(value).toLocaleDateString("fr-FR");
export const formatDateTime = (value) => parseDate(value).toLocaleString("fr-FR");

export const ALLOWED_EXTENSIONS = new Set(["pdf", "png", "jpeg", "ai", "psd"]);
export function validateFiles(files) {
  if (files.length > 10) return "Vous pouvez joindre jusqu'à 10 fichiers par commande.";
  for (const file of files) {
    const extension = file.name.split(".").pop().toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(extension)) return `${file.name} : format refusé. Formats autorisés : PDF, PNG, JPEG, AI et PSD.`;
    if (file.size > 8 * 1024 * 1024) return `${file.name} dépasse la limite de 8 Mo.`;
  }
  return "";
}
export async function fileToBase64(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}
