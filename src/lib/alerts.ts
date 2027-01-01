import { affiliateId, buyUrl, DISCLOSURE } from "./buy";
import { describeQcDate } from "./dates";
import { siteUrl } from "./site";

export type AlertItem = { volume_id: number; title: string; number: number | null; label: string | null; edition_name: string; confirmed: boolean; month?: string | null; isbn13: string | null };
export type DueAlert = { user_id: string; email: string; token: string; items: AlertItem[] };
export type AlertConfig = { apiKey: string; from: string; address: string; siteUrl: string; apiUrl: string; affiliate: string | null };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
export const volumeName = (v: { title: string; number: number | null; label: string | null; edition_name: string }) =>
  `${v.title}${v.edition_name === "Simple" ? "" : `, édition ${v.edition_name}`}, ${v.label ?? `tome ${v.number}`}`;

/** null si un réglage manque : la LCAP exige un expéditeur identifié et joignable. */
export function alertConfig(env: Record<string, string | undefined>): AlertConfig | null {
  const { RESEND_API_KEY: apiKey, ALERT_FROM: from, ALERT_ADDRESS: address } = env;
  const site = siteUrl(env);
  if (!apiKey || !from || !address || !site) return null;
  return { apiKey, from, address, siteUrl: site, apiUrl: env.RESEND_BASE_URL ?? "https://api.resend.com", affiliate: affiliateId(env) };
}

/** Les réglages absents. Sans CRON_SECRET, Vercel se fait refuser chaque jour sans que rien ne le dise. */
export const missingSettings = (env: Record<string, string | undefined>) =>
  ["CRON_SECRET", "SUPABASE_SECRET_KEY", "RESEND_API_KEY", "ALERT_FROM", "ALERT_ADDRESS"].filter((k) => !env[k]);
export const alertsReady = (env: Record<string, string | undefined>) => !!alertConfig(env) && missingSettings(env).length === 0;

export function buildAlert(alert: DueAlert, cfg: AlertConfig) {
  const names = alert.items.map((i) => ({ ...i, name: volumeName(i) + (i.month ? ` (prévu en ${describeQcDate(i.month, "month")}, jour exact inconnu)` : i.confirmed ? "" : " (date annoncée, à confirmer en librairie)") }));
  const note = cfg.affiliate && alert.items.some((i) => i.isbn13) ? DISCLOSURE : "";
  const subject = names.length === 1 ? `${volumeName(alert.items[0]!)} ${alert.items[0]!.month ? "devrait être en librairie" : "est sorti"}` : `${names.length} de tes tomes sont sortis`;
  const off = `${cfg.siteUrl}/desabonnement?jeton=${alert.token}`;
  return {
    from: cfg.from, to: [alert.email], subject,
    headers: { "List-Unsubscribe": `<${cfg.siteUrl}/api/desabonnement?jeton=${alert.token}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    text: `Sortis au Québec :\n\n${names.map((n) => `- ${n.name}\n  ${cfg.siteUrl}/tome/${n.volume_id}${n.isbn13 ? `\n  Acheter : ${buyUrl(n.isbn13, cfg.affiliate)}` : ""}`).join("\n")}\n\n${note && `${note}\n\n`}Tu reçois ce courriel parce que tu as activé les alertes MyManga.\nLes arrêter : ${off}\n${cfg.address}\n`,
    html: `<p>Sortis au Québec :</p><ul>${names.map((n) => `<li><a href="${cfg.siteUrl}/tome/${n.volume_id}">${esc(n.name)}</a>${n.isbn13 ? `<br><a href="${esc(buyUrl(n.isbn13, cfg.affiliate))}">Acheter sur leslibraires.ca</a>` : ""}</li>`).join("")}</ul>` +
      `<p style="font-size:13px">${note && `${note}<br>`}Tu reçois ce courriel parce que tu as activé les alertes MyManga. <a href="${off}">Les arrêter</a><br>${esc(cfg.address)}</p>`,
  };
}

/** Un échec n'arrête pas les autres; il sera repris au prochain passage. */
export async function sendAlerts(due: DueAlert[], cfg: AlertConfig, markSent: (a: DueAlert) => Promise<void>) {
  let sent = 0, failed = 0;
  for (const alert of due) {
    try {
      const key = `${alert.user_id}/${alert.items.map((i) => i.volume_id).sort((a, b) => a - b).join("-")}`;
      const digest = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key))).toString("hex");
      const res = await fetch(`${cfg.apiUrl}/emails`, {
        method: "POST", signal: AbortSignal.timeout(10_000),
        // Si l'envoi réussit mais pas l'enregistrement, la clé évite un doublon au prochain passage.
        headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json", "Idempotency-Key": digest },
        body: JSON.stringify(buildAlert(alert, cfg)),
      });
      if (!res.ok) throw new Error(`envoi refusé (${res.status})`);
      await markSent(alert);
      sent++;
    } catch (e) {
      console.error("alerte", (e as Error).message);
      failed++;
    }
  }
  return { sent, failed };
}
