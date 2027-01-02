import { coverPath, type Volume } from "@/lib/covers";
import { CoverFace } from "./cover-face";

/** Couverture du tome. Plusieurs tomes : le premier qui a une image sert de couverture à la série. Composant serveur : la liste des fichiers ne part pas au navigateur. */
export const Cover = ({ volume, version, large = false, ...face }: {
  volume?: Volume; version?: number | null; title: string; number?: number | string | null; large?: boolean; eager?: boolean; className?: string;
}) => <CoverFace {...face} src={coverPath(volume, version, large)} />;

/** Fond de page tiré de la couverture, comme la lumière d'une vitrine. */
export function Backdrop({ volume, version }: { volume?: Volume; version?: number | null }) {
  const src = coverPath(volume, version, false);
  return src && (
    <span aria-hidden className="backdrop">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" />
    </span>
  );
}
