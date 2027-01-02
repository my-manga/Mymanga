/**
 * Tomo, un par page. Pour lui donner une autre pose quelque part, déposer l'image dans public/marque et changer sa ligne ici :
 * WebP à fond transparent, 640 × 640 px, le renard appuyé sur le bas du cadre.
 * Remplacer un fichier du même nom : augmenter « ?v= », sinon les téléphones gardent l'ancien.
 */
const LIT = "/marque/tomo.webp?v=1";
export const TOMO = {
  accueil: LIT,
  catalogue: LIT,
  nouveautes: LIT,
  "a-venir": LIT,
  populaires: LIT,
  serie: LIT,
  tome: LIT,
  connexion: LIT,
  collection: LIT,
  lecture: LIT,
  envies: LIT,
  cadeaux: LIT,
  achats: LIT,
  commandes: LIT,
  prets: LIT,
  suggestions: LIT,
  alertes: LIT,
  compte: LIT,
  scanner: LIT,
  application: LIT,
  confidentialite: LIT,
  desabonnement: LIT,
  "hors-ligne": LIT,
  introuvable: LIT,
  erreur: LIT,
} as const;
export type TomoPage = keyof typeof TOMO;

/** Décoratif partout sauf à l'accueil : il n'ajoute rien pour qui écoute la page. */
export const Tomo = ({ page, alt = "", className = "size-20 sm:size-28" }: { page: TomoPage; alt?: string; className?: string }) => (
  // eslint-disable-next-line @next/next/no-img-element -- déjà réduite, et la transparence doit rester
  <img src={TOMO[page]} alt={alt} width={640} height={640} className={`shrink-0 object-contain object-bottom ${className}`} />
);

/** Titre d'une page, avec Tomo à droite. La phrase d'introduction va dedans : il occupe sa hauteur au lieu d'en ajouter. */
export const PageTitle = ({ tomo, children }: { tomo: TomoPage; children: React.ReactNode }) => (
  <div className="flex items-end justify-between gap-3 sm:gap-6">
    <div className="min-w-0 flex-1 self-center">{children}</div>
    <Tomo page={tomo} />
  </div>
);
