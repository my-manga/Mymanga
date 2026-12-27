"use client";

import { useEffect, useRef, useState } from "react";
import { toIsbn13 } from "@/lib/isbn";

const MESSAGES: Record<string, string> = {
  NotAllowedError: "L'accès à la caméra est refusé. Autorise-la dans les réglages du navigateur, ou entre l'ISBN plus bas.",
  NotFoundError: "Aucune caméra trouvée sur cet appareil. Entre l'ISBN plus bas.",
  NotReadableError: "La caméra est utilisée par une autre app. Ferme-la et réessaie, ou entre l'ISBN plus bas.",
};
const FALLBACK = "La caméra n'a pas démarré. Entre l'ISBN plus bas.";

/** Safari n'a pas de lecteur de codes-barres : on charge le nôtre, servi par l'app et non par un CDN. */
async function loadDetector() {
  const { BarcodeDetector, prepareZXingModule } = await import("barcode-detector/ponyfill");
  const wasm = new URL("zxing-wasm/reader/zxing_reader.wasm", import.meta.url).href;
  prepareZXingModule({ overrides: { locateFile: () => wasm } });
  return new BarcodeDetector({ formats: ["ean_13"] });
}

export function Camera({ onIsbn }: { onIsbn: (isbn: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [message, setMessage] = useState("Autorise la caméra si le navigateur le demande. Sans caméra, entre l'ISBN plus bas.");

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout>;
    const release = () => stream?.getTracks().forEach((t) => t.stop());

    (async () => {
      try {
        if (!navigator.mediaDevices) throw new Error("contexte non sécurisé");
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false, video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        if (stopped) return release();
        const el = video.current!;
        el.srcObject = stream;
        await el.play();
        const detector = await loadDetector();
        if (stopped) return;
        setMessage("Vise le code-barres au dos du tome");

        const tick = async () => {
          if (stopped) return;
          const codes = await detector.detect(el).catch(() => []);
          if (stopped) return;
          const isbn = codes.map((c) => toIsbn13(c.rawValue)).find(Boolean);
          if (isbn) return onIsbn(isbn);
          if (codes.length) setMessage("Ce code n'est pas un ISBN. Cherche celui qui commence par 978 ou 979.");
          timer = setTimeout(tick, 150);
        };
        tick();
      } catch (e) {
        release();
        if (!stopped) setMessage(MESSAGES[(e as Error).name] ?? FALLBACK);
      }
    })();
    return () => { stopped = true; clearTimeout(timer); release(); };
  }, [onIsbn]);

  return (
    <div>
      <video ref={video} muted playsInline aria-label="Image de la caméra" className="aspect-[4/3] w-full rounded-2xl bg-sheet object-cover" />
      <p role="status" className="mt-2 font-bold">{message}</p>
    </div>
  );
}
