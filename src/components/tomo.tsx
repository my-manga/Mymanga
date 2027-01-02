/**
 * Tomo, un par page. Pour lui donner une autre pose quelque part, déposer l'image dans public/marque/tomo et changer sa ligne ici :
 * WebP à fond transparent, 640 × 640 px, le renard appuyé sur le bas du cadre.
 * Remplacer un fichier du même nom : augmenter « ?v= », sinon les téléphones gardent l'ancien.
 */
const pose = <T extends string>(name: T) => `/marque/tomo/${name}.webp?v=1` as const;
const LIT = "/marque/tomo.webp?v=1";
export const TOMO = {
  accueil: LIT,
  catalogue: pose("catalogue"),
  nouveautes: pose("nouveautes"),
  "a-venir": pose("a-venir"),
  populaires: pose("populaires"),
  serie: pose("serie"),
  tome: pose("tome"),
  connexion: pose("connexion"),
  collection: pose("collection"),
  lecture: pose("lecture"),
  envies: pose("envies"),
  cadeaux: pose("cadeaux"),
  achats: pose("achats"),
  commandes: pose("commandes"),
  prets: pose("prets"),
  suggestions: pose("suggestions"),
  alertes: pose("alertes"),
  compte: pose("compte"),
  scanner: pose("scanner"),
  application: pose("application"),
  confidentialite: pose("confidentialite"),
  desabonnement: pose("prets"), // il salue
  "hors-ligne": LIT,
  introuvable: pose("catalogue"), // il cherche
  erreur: pose("compte"), // il répare
} as const;
export type TomoPage = keyof typeof TOMO;

/** Décoratif partout sauf à l'accueil : il n'ajoute rien pour qui écoute la page. */
export const Tomo = ({ page, alt = "", className = "size-24 sm:size-32" }: { page: TomoPage; alt?: string; className?: string }) => (
  // eslint-disable-next-line @next/next/no-img-element -- déjà réduite, et la transparence doit rester
  <img src={TOMO[page]} alt={alt} width={640} height={640} className={`shrink-0 object-contain object-bottom drop-shadow-[0_0_1px_rgb(247_242_232/0.7)] ${className}`} />
);

/** Titre d'une page, avec Tomo à droite. La phrase d'introduction va dedans : il occupe sa hauteur au lieu d'en ajouter. */
export const PageTitle = ({ tomo, children }: { tomo: TomoPage; children: React.ReactNode }) => (
  <div className="flex items-end justify-between gap-1 sm:gap-6">
    <div className="min-w-0 flex-1 self-center">{children}</div>
    <Tomo page={tomo} />
  </div>
);
