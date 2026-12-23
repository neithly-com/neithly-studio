/** The tool the captures are taken from, and the example account and project made on it. */
export const WEB = process.env.DOCS_WEB_URL ?? "http://localhost:5173";
export const API = process.env.DOCS_API_URL ?? "http://localhost:3000";

export const ACCOUNT = {
  name: "Camille Martin",
  email: "camille@example.com",
  password: "exemple-docs-2026",
};

export const PROJECT = { name: "Boutique Lumen", slug: "boutique-lumen" };

export const LANGUAGES = ["en", "fr"] as const;
export type Language = (typeof LANGUAGES)[number];
