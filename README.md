# Andalousie en famille

Appli web de suivi du séjour familial du 23 au 27 février 2027 (Serranía de Ronda) : décisions à prendre, fil des nouvelles, hébergements, prestataires, participants et plan d'action.

## Fonctionnement

Site statique (HTML, CSS, JavaScript, sans build) hébergé sur GitHub Pages. Les données ne sont pas dans ce dépôt : la page les lit en direct dans une feuille Google Sheets partagée en lecture, dont l'identifiant arrive par le lien d'accès (`?k=<identifiant>`, mémorisé ensuite dans le navigateur).

Onglets lus dans la feuille : `Infos`, `Fil`, `Décisions`, `À faire`, `Hébergements`, `Prestataires`, `Trajets`, `Point du jour`, `Choix`, `Votes`, `Fiches`, `Plan (fichier de Noé)`, `Participants (fichier de Noé)`. Les deux derniers recopient le fichier de suivi de Noé par `IMPORTRANGE`, sans les colonnes santé et régimes. L'onglet `Choix` liste les options du programme à trancher ensemble, une ligne par option (colonnes `Code`, `Vote`, `Report` et `Tout compris` en plus de la description). `Vote` vaut « 2 choix », « 3 choix » ou « sans limite » (créneau facultatif : les après-midi à la carte, qui reprennent les sorties courtes, de 2 h 30 à 4 h environ trajet aller-retour compris). La colonne `Si matin` d'un créneau d'après-midi donne le numéro du créneau du matin dont il dépend : si la sortie retenue ce matin-là est marquée `oui` dans la colonne `Grande journée` (ou a une durée « Journée entière »), l'après-midi devient sans objet. La colonne `Inclut` d'une grande journée liste les codes des sorties qu'elle comprend (par exemple `SET` pour la Journée des villages blancs, `PIL` pour la Journée du Guadiaro) : si une personne a choisi les deux, les tuiles concernées l'avertissent. L'onglet `Fiches` donne, par `Code`, la fiche détaillée ouverte depuis chaque tuile : `Accroche`, `Pourquoi c'est bien`, `Pour notre famille`, `Contraintes`, `Infos pratiques` (une idée par ligne), `Photos` (adresses d'images Wikimedia Commons, une par ligne), `Lieu` (recherche Google Maps) et `Site`. Statut « Retenu » pour l'option choisie : l'activité disparaît aussi des autres créneaux ; « Écarté » la masque.

## Trajets

L'onglet `Trajets` décrit comment chaque foyer arrive et repart (une ligne par foyer : Foyer, Voyageurs, Nb, Statut, Moyen, Arrivée, Aller, Vol aller, Départ, Retour, Vol retour, Sur place, À savoir). `Arrivée` et `Départ` commencent par le lieu, suivi de « · » et du moment : l'appli regroupe les foyers par lieu. `Aller` et `Retour` s'écrivent « Mar. 23 · 6h40 Paris-Orly → 9h15 Málaga ». Les lignes dont le foyer vaut « À savoir » s'affichent en bas.

## Votes et avis

Sur l'accueil, chacun choisit son prénom (mémorisé dans le navigateur), choisit ses options préférées sur chaque créneau (2, ou le nombre indiqué dans la colonne `Vote` de l'onglet `Choix`, par exemple « 3 choix » pour les soirées) et laisse un avis. Pour un créneau dont la colonne `Report` indique un autre créneau (mercredi → jeudi → vendredi matin), les options que la personne n'a pas choisies (qu'elle ait déjà voté ou non) s'ajoutent, pour elle, au créneau suivant. Une activité qu'une personne a choisie dans un créneau n'apparaît plus, pour elle, dans les autres, et ne compte que dans le premier créneau où elle l'a choisie. Le bloc « Les sorties qui plaisent le plus » additionne les voix par activité sur ces créneaux, tous jours confondus (une voix par personne et par activité). L'appli envoie chaque vote ou avis à un script Google Apps Script lié à la feuille (« Votes Andalousie », déployé en application web), qui l'ajoute à l'onglet `Votes` (Date, Qui, Type, Choix, Options, Texte). L'adresse du script est la ligne `vote` de l'onglet `Infos`, la date limite la ligne `vote_fin`. Le dernier vote d'une personne pour un choix remplace les précédents.

## Carnet de voyage

Le dossier `carnet/` est une seconde page, pour toute la famille pendant le séjour : jour par jour (histoire, anecdotes, lectures du jour, défi des enfants, question du soir, programme lu dans l’onglet `Programme`), charte d’engagement (appui long de 6 secondes, enregistré dans l’onglet `Votes` avec le choix `CHARTE`) et prière. Les textes se modifient dans l’onglet `Carnet` de la feuille (colonnes `Clé` et `Texte`) : un texte rempli remplace celui du code, « - » masque l’élément, `*italique*` et `**gras**` sont reconnus.

## Chat avec Claude

Le bouton « Demander à Claude » envoie la question et les données du séjour à un relais Cloudflare Worker (`relais-cloudflare.js`), qui appelle l'API Claude avec la clé Anthropic gardée en secret (`ANTHROPIC_API_KEY`). Le relais n'accepte que les appels venant de ce site avec la clé d'accès du lien partagé. Le bouton n'apparaît que si la ligne `chat` de l'onglet `Infos` contient l'adresse du relais.

## Lancer en local

```
python3 -m http.server 8000
```

puis ouvrir `http://localhost:8000/?k=<identifiant de la feuille>`.
