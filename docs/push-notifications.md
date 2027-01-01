# Notifications quand Cap est fermé

## Ce qui est implémenté et ce qui reste à activer

Le code inclut un serveur Vercel, une file durable Redis, un déclencheur QStash signé, l’abonnement Web Push du navigateur et un service worker qui affiche les notifications sans page Cap ouverte. Rien ne dépend d’un `setTimeout` dans un onglet pour l’envoi système. Le compteur de session reste contrôlé par l’utilisateur ; une notification ne modifie pas automatiquement le temps de travail ni Google Sheets.

**Ce service n’est pas activé par la seule présence du code.** Il faut configurer les comptes Redis/QStash, les variables Vercel, déployer les fonctions et créer la planification. Sans ces éléments, Cap refuse l’activation et explique que le service n’est pas configuré. Aucun compte, abonnement payant, déploiement ou changement de production n’est créé par ces scripts tant qu’ils ne sont pas exécutés avec les accès correspondants.

## Fonctionnement

1. Dans les réglages, l’utilisateur active les notifications hors app pour cet appareil. Le navigateur demande son autorisation. Sur iPhone/iPad, ouvrir d’abord Cap après l’avoir ajouté à l’écran d’accueil.
2. Le serveur vérifie le jeton d’accès auprès de Google : audience du client OAuth, expiration et identifiant du compte. Seuls les comptes explicitement autorisés par `PUSH_ALLOWED_GOOGLE_SUB` sont acceptés. Il ne conserve pas le jeton Google ; un cache mémoire temporaire contient seulement son empreinte, le sujet et une échéance.
3. Cap transmet l’abonnement push et une liste de rappels, séparée de Google Sheets. Chaque appareil conserve sa propre liste. Une session ouverte programme un rappel après l’intervalle choisi ; « Je continue » programme le suivant. Un créneau programme son heure réelle, résolue dans le fuseau de l’appareil. Une échéance de tâche ne devient jamais un horaire de rappel.
4. Une modification remplace atomiquement les rappels de cet appareil. Une pause, une suppression, une annulation ou un déplacement retire donc les anciens rappels **une fois la mise à jour confirmée par le serveur**. Les versions et révisions périmées sont refusées. Les données d’un autre compte ne peuvent pas être lues ou modifiées avec un UUID d’appareil deviné.
5. QStash appelle `/api/push-dispatch` toutes les deux minutes, y compris sans client ouvert. Le serveur trouve les rappels arrivés à échéance et les envoie via la bibliothèque standard `web-push`. Seuls les callbacks valablement signés pour l’URL de production sont acceptés.
6. Le service worker traite `push` et affiche la notification du système. Un clic ouvre Cap sur Aujourd’hui ou Planning. Il demande une reconnexion Google si nécessaire ; la notification ne transporte aucun jeton d’accès.

Il n’y a qu’un rappel de session tant que l’utilisateur n’a pas répondu : pas de spam périodique indéfini. Les rappels de créneau expirent après quinze minutes au maximum, ou à la fin d’un créneau plus court. Les rappels de session expirent après vingt-quatre heures. Une erreur de livraison temporaire est retentée ; un abonnement expiré (404/410) est supprimé. Le tag de notification est stable pour limiter les doublons lors d’une livraison incertaine. Il n’existe pas de garantie « exactement une fois » entre Redis et un service push externe.

## Configuration

1. Créer une base **Upstash Redis** et récupérer son URL REST et son jeton REST. Créer/ouvrir le service **QStash** et récupérer ses deux clés de signature ainsi que son jeton d’administration.
2. Générer une seule paire VAPID depuis le dépôt :

   ```sh
   node scripts/generate-push-keys.mjs
   ```

   Les clés vont dans `.env.push.local`, ignoré par Git. Le script refuse d’écraser un fichier existant et n’affiche pas la clé privée. Garder cette paire stable ; une rotation exige de réabonner les appareils. Ne jamais utiliser de préfixe `VITE_` pour une clé privée.

   Une paire a déjà été générée dans le workspace local pendant l’implémentation. Si le fichier existe, conserver ses clés et passer à la configuration ; ne pas relancer la génération.

3. Renseigner les variables **serveur Vercel** suivantes, décrites aussi dans `.env.example` :

   | Variable | Valeur |
   | --- | --- |
   | `PUSH_APP_ORIGIN` | `https://cap.klaus.software`, sans `/` final ; choisir une origine canonique |
   | `GOOGLE_CLIENT_ID` | Le même client public que `VITE_GOOGLE_CLIENT_ID` |
   | `PUSH_ALLOWED_GOOGLE_SUB` | Sujet Google de ton compte, ou liste séparée par des virgules ; présent dans le nom de ta clé locale `cap.workspace.v1:<sub>` après connexion |
   | `UPSTASH_REDIS_REST_URL` | URL REST Redis |
   | `UPSTASH_REDIS_REST_TOKEN` | Jeton REST Redis privé |
   | `QSTASH_CURRENT_SIGNING_KEY` | Clé de signature actuelle |
   | `QSTASH_NEXT_SIGNING_KEY` | Clé de signature suivante |
   | `PUSH_VAPID_PUBLIC_KEY` | Clé publique générée |
   | `PUSH_VAPID_PRIVATE_KEY` | Clé privée générée |
   | `PUSH_VAPID_SUBJECT` | Contact `mailto:ton-adresse@example.com` valide, ou URL HTTPS de contact |

   Ne pas coller les secrets dans une conversation, un commit, un document Sheets ou le code client. Les deux alias de déploiement ne partagent ni les permissions ni les abonnements du navigateur : activer depuis l’origine canonique. Les écritures venant d’une autre origine sont refusées.

4. Déployer l’application et ses deux fonctions `api/`. Vérifier que `GET /api/push` renvoie `enabled: true` et une clé publique. `enabled: false` indique une configuration serveur incomplète. Un POST non signé à `/api/push-dispatch` doit retourner 401, jamais envoyer un rappel.
5. Ajouter localement `QSTASH_TOKEN` et `PUSH_APP_ORIGIN` au fichier ignoré `.env.push.local`, puis exécuter :

   ```sh
   node --env-file=.env.push.local scripts/configure-push-schedule.mjs
   ```

   **Cette commande crée ou actualise réellement une planification externe** nommée `cap-push-dispatch`. Ne l’exécuter qu’après avoir vérifié le déploiement et les limites du compte. La cadence de deux minutes représente environ 720 déclenchements par jour, auxquels s’ajoutent les retries. Vérifier les quotas et tarifs courants avant activation. Le jeton d’administration QStash n’est pas nécessaire aux fonctions déployées.
6. Depuis Cap en production, activer les notifications hors app et attendre la confirmation de l’actualisation. Tester avant de s’y fier.

Le Vite de développement seul ne sert pas les fonctions `api/`. Pour tester la configuration serveur localement, utiliser `vercel dev` avec les variables privées ; les appels QStash et les services push demandent un déploiement HTTPS accessible. Les tests automatisés injectent des adaptateurs explicites ; aucun contournement de connexion n’existe en production.

## Vérification réelle après déploiement

- Programmer un créneau quelques minutes plus tard et attendre sa confirmation serveur dans les réglages.
- Fermer tous les onglets Cap, attendre l’horaire plus la marge de deux minutes, et vérifier la réception système.
- Cliquer sur la notification et vérifier l’ouverture du Planning.
- Refaire le test après déplacement/annulation : l’ancien horaire ne doit plus notifier.
- Démarrer une session, choisir quinze minutes et fermer Cap ; vérifier le rappel. Revenir, interrompre sans note, puis vérifier qu’aucun ancien rappel de session n’est renvoyé.
- Désactiver les notifications ou se déconnecter ; vérifier le désabonnement et l’absence de nouveaux envois à cet appareil.
- Vérifier les logs QStash pour les livraisons refusées et les erreurs de quotas, sans journaliser les abonnements, titres ou jetons.

## Limites à comprendre

- Les notifications ne constituent pas une alarme garantie à la seconde : cadence du serveur, réseau, mise en veille, réglages de batterie, mode concentration et service push de l’OS peuvent les retarder ou les bloquer. Un navigateur totalement arrêté ou des notifications désactivées au niveau système peuvent empêcher la livraison.
- Les rappels sont ceux **déjà transmis par cet appareil**. Les modifications hors connexion, après expiration du jeton Google ou depuis un autre appareil ne changent pas automatiquement cette liste tant que cet appareil ne s’est pas resynchronisé. Il n’y a pas de lecture serveur permanente de Google Sheets et aucun refresh token Google n’est stocké.
- Les mises à jour rapprochées sont regroupées pendant 700 ms. Fermer immédiatement une page ou couper sa connexion avant la confirmation peut laisser l’ancienne liste serveur en place. Une erreur d’actualisation est visible dans les réglages.
- La file conserve les titres et horaires nécessaires à l’envoi, l’abonnement de l’appareil et des identifiants pseudonymisés ; elle ne copie ni descriptions de tâches ni données complètes des projets. Les enregistrements expirent après trente jours sans actualisation. Les titres peuvent être visibles sur l’écran verrouillé selon les réglages de l’appareil.
- La désactivation supprime l’abonnement navigateur, même si le serveur ne répond pas ; celui-ci supprimera un endpoint devenu invalide lors d’un envoi ultérieur. Une déconnexion suit le même chemin. Une copie locale effacée sans désactivation peut laisser une inscription serveur jusqu’à expiration.

Références : [Vercel Functions](https://vercel.com/docs/functions/configuring-functions/runtime), [QStash : planifications](https://upstash.com/docs/qstash/api-reference/schedules/create-a-schedule), [vérification des signatures](https://upstash.com/docs/qstash/howto/signature), [Web Push sur iOS/iPadOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/), [bibliothèque web-push](https://github.com/web-push-libs/web-push).
