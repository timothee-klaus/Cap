# Activer la connexion Google de Cap

Cap s’ouvre sur une page de connexion avec un seul bouton **Continuer avec Google**. Il n’y a plus de démonstration ni de formulaire technique dans le parcours utilisateur. Le code utilise les véritables API Google. Le Client ID public a été configuré en local et le chargement du vrai script Google a été vérifié. La connexion avec consentement et les échanges Sheets sur ton compte restent à valider ; les tests automatisés utilisent des réponses explicitement simulées.

## 1. Configuration Google Cloud, une seule fois

1. Ouvre [Google Cloud Console](https://console.cloud.google.com/) et crée un projet **Cap**.
2. Active **Google Sheets API** et **Google Drive API** dans la bibliothèque des API.
3. Dans **Google Auth Platform**, renseigne le nom Cap, une adresse d’assistance et une adresse de contact.
4. Configure l’audience : pour un compte personnel, choisis **Externe**, garde le statut **Test** et ajoute ton adresse Google aux utilisateurs de test.
5. Configure les autorisations `openid`, `email`, `profile` et `https://www.googleapis.com/auth/drive.file`. Les trois premières permettent de vérifier ton identité ; la dernière limite les fichiers accessibles à ceux autorisés pour Cap.
6. Dans **Clients**, crée un client OAuth de type **Application Web**.
7. Ajoute les origines JavaScript autorisées correspondant à ton installation :

   ```text
   http://localhost
   http://localhost:5173
   https://stark-cap.vercel.app
   https://cap.klaus.software
   ```

   Si tu utilises `http://127.0.0.1:5173`, ajoute aussi cette origine exacte. Aucun chemin ni barre finale. Ajoute l’origine HTTPS lors du déploiement.

8. Copie le **Client ID public**, terminé par `.apps.googleusercontent.com`. Aucun secret client n’est utilisé dans Cap. Ce flux par fenêtre Google ne nécessite pas de redirection backend.

Consulte la [configuration officielle du client Google](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid) si les libellés de la console changent.

## 2. Configuration de l’installation

Crée `.env.local` à la racine du projet, à partir de `.env.example` :

```dotenv
VITE_GOOGLE_CLIENT_ID=ton-client-id.apps.googleusercontent.com
```

Redémarre `npm run dev`, puis ouvre `http://localhost:5173`. Pour un déploiement, définis cette variable dans l’hébergement **avant de construire** l’application. Le Client ID est public ; ne place jamais de secret ni de jeton dans une variable `VITE_`.

Pour le projet Vercel **stark-cap**, ouvre **Settings → Environment Variables** et ajoute `VITE_GOOGLE_CLIENT_ID` avec la même valeur publique que dans `.env.local`. Sélectionne **Production**, ainsi que **Preview** si tu utilises cet environnement, puis enregistre. Ouvre ensuite **Deployments** et relance le déploiement concerné avec **Redeploy**. Une variable ajoutée après un build ne modifie pas le JavaScript déjà déployé.

Dans Google Cloud, ajoute les deux domaines ci-dessus aux **origines JavaScript autorisées** du même client OAuth, sans chemin `/login` ni barre finale. Le domaine personnalisé doit aussi être associé au projet Vercel et disposer des enregistrements DNS indiqués par Vercel avant d’être utilisable.

Sans cette configuration, la page indique que la connexion n’est pas activée et son bouton reste désactivé. Aucun succès fictif n’est affiché. Un Client ID public saisi dans l’ancienne version est accepté pour faciliter la migration.

## 3. Parcours utilisateur

1. Clique sur **Continuer avec Google**, choisis ton compte et autorise les accès demandés.
2. Cap vérifie l’identité avec le service Google `userinfo`, puis recherche les documents Cap compatibles appartenant à ce compte et accessibles à l’application.
3. Un espace existant s’ouvre automatiquement. S’il y en a plusieurs, choisis son nom. S’il n’y en a aucun, Cap crée un tableur privé **Cap — espace personnel**, avec les onglets `Projects`, `Tasks`, `Sessions`, `Metadata` et `PlanningBlocks`, puis vérifie son contenu par relecture. Cette création transmet la copie initiale de l’espace.
4. Si des données de l’ancienne version existent sur cet appareil, choisis explicitement de les conserver ou de commencer sans importer. L’original reste conservé et téléchargeable. Il n’est proposé qu’au premier compte qui effectue ce choix.
5. Si des données locales et distantes existent sans base commune connue, un aperçu demande de vérifier la fusion. Tu peux continuer localement sans modifier Google.

Le lien du tableur est dans **Réglages & données → Compte et synchronisation**. Cap ne rend pas le fichier public et ne change pas son partage. Les fichiers non autorisés pour ce client `drive.file` ne sont pas accessibles simplement en collant leur URL.

## Migration v2

Les documents v1 sont lus sans perte et migrés lors de la prochaine synchronisation vérifiée. Cap duplique les quatre onglets d’origine en sauvegardes nommées `Cap v1 …`, ajoute `PlanningBlocks` et met le marqueur de version à 2 dans une seule requête atomique. Les sauvegardes et les autres onglets restent conservés. Les créneaux existants sous un marqueur v1 incompatible bloquent la migration pour éviter tout écrasement. La sauvegarde locale JSON avant migration est téléchargeable dans les réglages. Le [contrat v2](data-format.md) détaille le format et les règles de planification.

## 4. Synchroniser et se déconnecter

Les modifications sont enregistrées localement puis envoyées automatiquement à Google environ une seconde après la dernière modification. Cap vérifie aussi les changements distants toutes les trente secondes pendant que la page est ouverte et que l’autorisation Google est valide. Les erreurs réseau entraînent des tentatives espacées jusqu’à une minute ; le retour de la connexion relance l’envoi des données locales. Les conflits interrompent l’automatisme et exigent un choix dans les réglages, pour l’enregistrement complet. Le bouton **Synchroniser** reste disponible pour demander immédiatement une comparaison.

L’envoi relit le document avant écriture, met les cinq onglets à jour en une requête puis vérifie le résultat. Les modifications faites pendant un envoi sont fusionnées avec le résultat vérifié et restent en attente du prochain envoi si nécessaire. Les autres onglets sont préservés. La suppression confirmée d’une tâche supprime aussi ses sessions liées, localement puis dans Sheets.

La synchronisation automatique fonctionne pendant que Cap est ouvert. Elle ne continue pas après fermeture de la page. Sheets ne fournit pas de verrou compare-and-swap pour ce parcours : une modification concurrente entre la dernière lecture et l’écriture reste possible. Évite les éditions simultanées et termine une session avant de changer d’appareil. L’historique de versions de Google peut aider à récupérer une modification écrasée.

**Se déconnecter** revient à la page de connexion et masque l’espace. Les copies locales restent disponibles pour la prochaine connexion au même compte. Elles sont séparées par l’identifiant Google `sub`, ainsi que l’association du document et la base de comparaison.

L’identité et le jeton restent uniquement en mémoire : un rechargement demande une nouvelle connexion. Quand le jeton expire dans une page déjà ouverte, le travail local peut continuer ; **Reconnecter Google** rétablit la synchronisation. Il n’y a ni session serveur ni coffre local chiffré : la page de connexion ne protège pas les fichiers du navigateur contre une personne ayant accès au même profil système. N’utilise pas un profil navigateur partagé pour des données confidentielles.

## 5. Premier essai sur ton compte

1. Connecte-toi et vérifie la création des cinq onglets dans le document privé.
2. Ajoute une tâche et vérifie que sa ligne apparaît automatiquement dans Sheets.
3. Coupe le réseau, ajoute une tâche puis rétablis la connexion : son envoi doit reprendre. Modifie ensuite un titre dans Sheets et attends le prochain passage de synchronisation pour vérifier sa récupération dans Cap.
4. Modifie le même titre des deux côtés ; vérifie que le choix de conflit est demandé et respecté.
5. Recharge Cap : la page de connexion doit revenir et les données doivent réapparaître après connexion.
6. Déconnecte-toi, utilise un autre compte et vérifie que ses données sont distinctes.

## Dépannage

- **Connexion non activée** : vérifier `.env.local`, puis redémarrer Vite ou reconstruire le déploiement.
- **origin_mismatch** : vérifier le type Application Web, le port et l’origine exacte dans Google Cloud.
- **Compte refusé** : ajouter cette adresse aux utilisateurs de test du bon projet.
- **Fenêtre bloquée** : autoriser les fenêtres Google pour Cap puis recliquer.
- **Erreur 403** : vérifier l’activation des API et les autorisations du compte.
- **Association illisible ou document déplacé** : utiliser **Rechercher mon espace Google** sur l’écran d’ouverture. Les projets locaux restent conservés.
- **Création interrompue** : rechercher de nouveau le document avant de réessayer pour éviter les doublons.

La connexion de Cap ne donne aucun accès à ChatGPT. Autorise séparément le même document dans ChatGPT, sans le rendre public. Le [contrat de données](data-format.md) décrit les règles à respecter.

Références : [GIS token model](https://developers.google.com/identity/oauth2/web/guides/use-token-model), [drive.file](https://developers.google.com/workspace/drive/api/guides/api-specific-auth), [création Sheets](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/create).
