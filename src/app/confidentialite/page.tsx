import type { Metadata } from "next";
import { PageTitle } from "@/components/tomo";
import { Logo } from "@/components/logo";

export const metadata: Metadata = { title: "Confidentialité" };

export default function PrivacyPage() {
  const contact = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  return (
    <main id="contenu" className="mx-auto max-w-2xl space-y-6 px-4 py-12 text-lg [&_h2]:text-xl [&_h2]:font-bold [&_h2]:mb-1">
      <Logo />
      <PageTitle tomo="confidentialite">
        <h1 className="title">Confidentialité</h1>
      </PageTitle>
      <section><h2>Ce qu&apos;on garde</h2><p>Ton courriel, les séries que tu suis, tes tomes, tes lectures, tes envies, tes commandes et leurs notes, tes notes, les suggestions que tu écartes, tes prêts, les dates que tu notes, les séries que tu demandes, les codes-barres que tu associes à un tome, ton choix pour les alertes et, si tu actives les notifications, l&apos;adresse que ton appareil nous donne pour les recevoir. On compte aussi les codes-barres inconnus, sans noter qui les a scannés. Une date de sortie notée par deux personnes s&apos;affiche pour tous, sans leur nom.</p></section>
      <section><h2>Pourquoi</h2><p>Pour te connecter, afficher ta collection, te suggérer des séries et t&apos;écrire si tu actives les alertes. Les suggestions sont calculées par notre propre site, d&apos;après tes séries et tes notes. Tes données ne sont pas vendues et l&apos;app n&apos;utilise aucun outil publicitaire ni de mesure d&apos;audience.</p></section>
      <section><h2>La caméra</h2><p>Le code-barres est lu sur ton appareil. L&apos;image n&apos;est ni envoyée ni enregistrée.</p></section>
      <section><h2>Témoins</h2><p>Les témoins servent seulement à ta connexion. Sans eux, tu devrais entrer un code à chaque page. Si tu touches « Suivre » avant d&apos;avoir un compte, un témoin retient ton choix pendant une heure au plus.</p></section>
      <section><h2>Partage de tes envies</h2><p>Ta liste d&apos;envies est privée. Si tu crées un lien de partage, toute personne qui a ce lien voit tes envies et le prénom que tu as choisi d&apos;afficher, rien d&apos;autre. Tu peux arrêter le partage quand tu veux : le lien cesse alors de fonctionner.</p></section>
      <section><h2>Sans réseau</h2><p>Une copie de ta collection reste sur ton appareil pour la consulter au magasin. Elle est effacée quand tu te déconnectes.</p></section>
      <section><h2>Nos fournisseurs</h2><p>Supabase héberge les comptes et les données, Vercel fait fonctionner le site et Resend envoie les courriels d&apos;alerte. Les notifications passent, chiffrées, par le service de ton appareil : Apple, Google, Mozilla ou Microsoft. Certains peuvent traiter des données à l&apos;extérieur du Québec.</p></section>
      <section><h2>Liens d&apos;achat</h2><p>Les boutons d&apos;achat mènent à leslibraires.ca, à Amazon.ca et à Kobo, qui peuvent y placer leurs propres témoins pour savoir que tu viens de MyManga. On ne leur transmet ni ton courriel ni ta collection. MyManga peut recevoir une redevance sur tes achats.</p></section>
      <section><h2>Tes droits</h2><p>Dans ton compte, tu peux exporter ta collection ou tout supprimer. La suppression est immédiate; une copie peut rester environ 30 jours dans nos sauvegardes.</p></section>
      <section><h2>Responsable</h2><p>{contact ? <>Pour une question, une correction ou une plainte, écris à la personne responsable des renseignements personnels : <a className="underline" href={`mailto:${contact}`}>{contact}</a>.</> : "Les coordonnées de la personne responsable seront affichées ici."}</p></section>
      <section><h2>Sources du catalogue</h2><p>Les ISBN proviennent en partie du catalogue général de la Bibliothèque nationale de France, sous Licence Ouverte, récupérés à partir de décembre 2026. La fiche de chaque tome donne la date de récupération des informations et de la couverture. La plupart des couvertures viennent du même catalogue, les autres d&apos;<a className="underline" href="https://inventaire.io">Inventaire</a> et d&apos;<a className="underline" href="https://openlibrary.org">Open Library</a>, deux catalogues libres. Quelques-unes, absentes des trois, viennent des pages publiques de libraires comme Archambault. Elles sont hébergées ici et restent la propriété de leur éditeur; on les retire sur demande. Les résumés viennent des éditeurs, par ce même catalogue. Le type, les genres et les années des séries viennent de <a className="underline" href="https://www.wikidata.org">Wikidata</a>. Le classement des séries populaires vient des consultations de Wikipédia en français, publiées par Wikimedia. Les dates de sortie en France viennent d&apos;Inventaire et d&apos;Open Library. Les dates et les prix au Québec viennent des pages publiques d&apos;<a className="underline" href="https://interforumcanada.com">Interforum Canada</a>, d&apos;<a className="underline" href="https://www.archambault.ca">Archambault</a> et de la <a className="underline" href="https://www.librairieduportage.com">Librairie du Portage</a>. Les couvertures passent par notre serveur : ces sources ne voient ni ton adresse ni ta collection.</p></section>
    </main>
  );
}
