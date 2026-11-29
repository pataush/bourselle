# Bourselle sur l'App Store et le Play Store

La web appli reste la version principale. Les applis des stores sont la même appli, emballée avec **Capacitor**, plus quelques fonctions que seule une vraie appli peut faire. Elles chargent la version en ligne : chaque mise à jour de la web appli arrive aussi dans les applis, sans repasser par les stores.

## Ce que les applis ajoutent

| | iPhone (App Store) | Android (Play Store) |
|---|---|---|
| Connexion Google | Connexion Google du téléphone (Google interdit sa page de connexion dans une appli) | idem |
| Ajouter un achat sans le taper | Raccourci Apple Pay + raccourci de partage (guide dans l'appli : **+ → Mes achats sans les taper**) | **Partager → Bourselle** depuis n'importe quelle appli, et **paiements détectés** dans les notifications (PayPal, Lydia, Revolut, Google Wallet, banques…), sur le téléphone seulement, avec l'accord de l'utilisateur |
| Micro, appareil photo | Autorisation demandée une seule fois | idem |

## Les fichiers

- `capacitor.config.json` : nom, identifiant (`app.bourselle`), adresse de la web appli, connexion Google.
- `android-src/` : les modules natifs Android (notifications de paiement, partage).
- `scripts/` : préparent les projets Android et iOS (ils sont générés à chaque construction, rien à maintenir à la main).
- `../codemagic.yaml` : la construction et l'envoi automatiques aux stores.

## Ce que tu dois créer (une seule fois)

1. **Compte Google Play Console** (25 $ une fois) : https://play.google.com/console
   - Crée l'appli « Bourselle », identifiant `app.bourselle`.
   - Crée un **compte de service** pour l'envoi automatique (Paramètres → Accès à l'API), télécharge son fichier JSON.
2. **Compte Apple Developer** (99 $ par an) : https://developer.apple.com
   - Dans App Store Connect, crée l'appli « Bourselle », identifiant de bundle `app.bourselle`. Note son **Apple ID** (un nombre).
   - Crée une **clé API App Store Connect** (Utilisateurs et accès → Intégrations).
3. **Google Cloud** (le même projet que la connexion Google actuelle) : Identifiants → Créer un ID client OAuth :
   - type **Android** : nom de package `app.bourselle` + l'empreinte SHA-1 de la clé de signature (donnée par Codemagic / Play Console) ;
   - type **iOS** : ID de bundle `app.bourselle`. Garde l'ID client iOS.
4. **Codemagic** (gratuit pour commencer, connexion avec GitHub) : https://codemagic.io
   - Ajoute le dépôt `pataush/bourselle`. Codemagic trouve `codemagic.yaml` tout seul.
   - Android : *Code signing identities* → génère une clé « bourselle_upload ». Groupe de variables `google_play` : `GCLOUD_SERVICE_ACCOUNT_CREDENTIALS` = le JSON du compte de service.
   - iOS : *Integrations* → App Store Connect, nomme-la **Bourselle ASC**. Groupe `ios_google` : `IOS_GOOGLE_CLIENT_ID` = l'ID client iOS, et `APP_STORE_APPLE_ID` = l'Apple ID de l'appli.

Tu saisis toi-même les mots de passe, codes et informations bancaires de ces comptes.

## Construire et envoyer

Il suffit de créer une **étiquette** (tag) `v1.0.0` sur GitHub (Releases → Draft a new release). Codemagic construit les deux applis :
- Android arrive en **test interne** sur le Play Store (brouillon) ;
- iPhone arrive dans **TestFlight**.

Tu testes, puis tu envoies en vérification depuis les deux consoles.

## Raccourcis iPhone en un toucher

Les raccourcis Apple Pay et de partage peuvent s'installer en un toucher depuis l'appli. Pour ça, crée-les une fois sur ton iPhone en suivant le guide de l'appli (+ → Mes achats sans les taper). Ensuite, partage-les (⋯ → Partager → Copier le lien iCloud) et colle les deux liens dans `config.js`, rubrique `shortcuts` : `applePay` et `share`.

## Avant la première soumission

- **Nom de domaine** : remplace `pataush.github.io/bourselle` dans `capacitor.config.json` quand il sera prêt (et dans la console Google).
- **Fiches des stores** : texte long (document « À faire plus tard »), captures d'écran, icône 512 px (`icons/icon-512.png`), politique de confidentialité (`privacy.html`) et page de suppression de compte (`supprimer-compte.html`).
- **Confidentialité déclarée** : budget dans le Drive de l'utilisateur ou sur le téléphone ; serveur Bourselle seulement pour ce qui est partagé (tag, discussions, groupes, demandes de paiement) ; aucune publicité, aucun suivi.
- **Android, notifications** : expliquer dans la fiche Play « Sécurité des données » que la lecture des notifications de paiement est facultative, activée par l'utilisateur, et que rien ne quitte le téléphone.
- **Apple** : l'appli ajoute des fonctions natives (partage, Apple Pay, micro, appareil photo), ce qui aide la vérification (Apple refuse les simples sites emballés). La connexion Google sert seulement à accéder au Drive de l'utilisateur, où son budget est rangé (Apple l'accepte pour une appli cliente d'un service tiers). Si Apple demande « Se connecter avec Apple », il faudra l'ajouter, ou finir le mode « sur ce téléphone uniquement ».
- **Liste des applis de paiement** lues sur Android : `android-src/PaymentCatcher.java` (noms de paquets à vérifier et compléter).
