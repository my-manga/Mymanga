import type { Metadata } from "next";

export const metadata: Metadata = { title: "Confidentialité" };

export default function PrivacyPage() {
  const contact = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  return (
    <main id="contenu" className="mx-auto max-w-2xl space-y-6 px-4 py-12 text-lg [&_h2]:text-xl [&_h2]:font-bold [&_h2]:mb-1">
      <h1 className="title">Confidentialité</h1>
      <section><h2>Ce qu&apos;on garde</h2><p>Ton courriel, les séries que tu suis, tes tomes, tes lectures, tes prêts, les dates que tu notes, les séries que tu demandes, les codes-barres que tu associes et ton choix pour les alertes. On compte aussi les codes-barres inconnus, sans noter qui les a scannés. Une date de sortie notée par deux personnes s&apos;affiche pour tous, sans leur nom.</p></section>
      <section><h2>Pourquoi</h2><p>Pour te connecter, afficher ta collection et t&apos;écrire si tu actives les alertes. Tes données ne sont pas vendues et l&apos;app n&apos;utilise aucun outil publicitaire ni de mesure d&apos;audience.</p></section>
      <section><h2>La caméra</h2><p>Le code-barres est lu sur ton appareil. L&apos;image n&apos;est ni envoyée ni enregistrée.</p></section>
      <section><h2>Témoins</h2><p>Seuls des témoins de connexion sont utilisés. Sans eux, tu devrais entrer un code à chaque page.</p></section>
      <section><h2>Sans réseau</h2><p>Une copie de ta collection reste sur ton appareil pour la consulter au magasin. Elle est effacée quand tu te déconnectes.</p></section>
      <section><h2>Nos fournisseurs</h2><p>Supabase héberge les comptes et les données, Vercel fait fonctionner le site et Resend envoie les alertes. Certains peuvent traiter des données à l&apos;extérieur du Québec.</p></section>
      <section><h2>Liens d&apos;achat</h2><p>Les boutons d&apos;achat mènent à leslibraires.ca et à Amazon.ca, qui peuvent y placer leurs propres témoins pour savoir que tu viens de MyManga. On ne leur transmet ni ton courriel ni ta collection. MyManga peut recevoir une redevance sur tes achats.</p></section>
      <section><h2>Tes droits</h2><p>Dans ton compte, tu peux exporter ta collection ou tout supprimer. La suppression est immédiate; une copie peut rester environ 30 jours dans nos sauvegardes.</p></section>
      <section><h2>Responsable</h2><p>{contact ? <>Pour une question, une correction ou une plainte : <a className="underline" href={`mailto:${contact}`}>{contact}</a>.</> : "Les coordonnées de la personne responsable seront affichées ici."}</p></section>
      <section><h2>Sources du catalogue</h2><p>Les ISBN proviennent en partie du catalogue général de la Bibliothèque nationale de France, sous Licence Ouverte, récupérés à partir de décembre 2026. La plupart des couvertures viennent du même catalogue : elles passent par notre serveur, donc la BnF ne voit ni ton adresse ni ta collection.</p><p>Quand la BnF n&apos;a pas d&apos;image, la couverture vient d&apos;<a className="underline" href="https://openlibrary.org">Open Library</a>, un projet d&apos;Internet Archive, situé à l&apos;extérieur du Québec. Ton navigateur la charge directement chez eux : ils voient ton adresse IP et l&apos;image demandée, mais ni ton compte ni le site d&apos;où tu viens.</p></section>
    </main>
  );
}
