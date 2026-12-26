"use client";

import { useActionState } from "react";
import { sendCode, verifyCode } from "@/app/actions";

export function LoginForm() {
  const [sent, send, sending] = useActionState(sendCode, {});
  const [verified, verify, verifying] = useActionState(verifyCode, {});
  const error = sent.error ?? verified.error;
  return (
    <div className="space-y-4">
      {sent.email ? (
        <>
          <form action={verify} className="space-y-3">
            <input type="hidden" name="email" value={sent.email} />
            <label className="block font-bold" htmlFor="code">Code envoyé à {sent.email}</label>
            <div className="flex gap-2">
              <input className="field tracking-widest" id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,12}" required autoFocus />
              <button className="button shrink-0" disabled={verifying}>Se connecter</button>
            </div>
            <p>Si tu reçois un lien plutôt qu&apos;un code, ouvre-le dans ce navigateur.</p>
          </form>
          <form action={send}>
            <input type="hidden" name="email" value={sent.email} />
            <button className="min-h-11 cursor-pointer underline" disabled={sending}>Envoyer un nouveau code</button>
          </form>
        </>
      ) : (
        <form action={send} className="space-y-3">
          <label className="block font-bold" htmlFor="email">Courriel</label>
          <div className="flex gap-2">
            <input className="field" id="email" name="email" type="email" autoComplete="email" required />
            <button className="button shrink-0" disabled={sending}>Recevoir un code</button>
          </div>
        </form>
      )}
      <p role="alert" className="font-bold text-obi">{error}</p>
    </div>
  );
}
