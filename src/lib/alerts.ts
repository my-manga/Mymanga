export type AlertItem = { volume_id: number; title: string; number: number | null; label: string | null; edition_name: string; confirmed: boolean };
export type DueAlert = { user_id: string; email: string; token: string; items: AlertItem[] };
export type AlertConfig = { apiKey: string; from: string; address: string; siteUrl: string; apiUrl: string };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
export const volumeName = (v: { title: string; number: number | null; label: string | null; edition_name: string }) =>
  `${v.title}${v.edition_name === "Simple" ? "" : `, édition ${v.edition_name}`}, ${v.label ?? `tome ${v.number}`}`;

/** null si un réglage manque : la LCAP exige un expéditeur identifié et joignable. */
export function alertConfig(env: Record<string, string | undefined>): AlertConfig | null {
  const { RESEND_API_KEY: apiKey, ALERT_FROM: from, ALERT_ADDRESS: address, SITE_URL: siteUrl } = env;
  if (!apiKey || !from || !address || !siteUrl) return null;
  return { apiKey, from, address, siteUrl: siteUrl.replace(/\/$/, ""), apiUrl: env.RESEND_BASE_URL ?? "https://api.resend.com" };
}

export function buildAlert(alert: DueAlert, cfg: AlertConfig) {
  const names = alert.items.map((i) => ({ ...i, name: volumeName(i) + (i.confirmed ? "" : " (date annoncée, à confirmer en librairie)") }));
  const subject = names.length === 1 ? `${volumeName(alert.items[0]!)} est sorti` : `${names.length} de tes tomes sont sortis`;
  const off = `${cfg.siteUrl}/desabonnement?jeton=${alert.token}`;
  return {
    from: cfg.from, to: [alert.email], subject,
    headers: { "List-Unsubscribe": `<${cfg.siteUrl}/api/desabonnement?jeton=${alert.token}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    text: `Sortis au Québec :\n\n${names.map((n) => `- ${n.name}\n  ${cfg.siteUrl}/tome/${n.volume_id}`).join("\n")}\n\nTu reçois ce courriel parce que tu as activé les alertes MyManga.\nLes arrêter : ${off}\n${cfg.address}\n`,
    html: `<p>Sortis au Québec :</p><ul>${names.map((n) => `<li><a href="${cfg.siteUrl}/tome/${n.volume_id}">${esc(n.name)}</a></li>`).join("")}</ul>` +
      `<p style="font-size:13px">Tu reçois ce courriel parce que tu as activé les alertes MyManga. <a href="${off}">Les arrêter</a><br>${esc(cfg.address)}</p>`,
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
