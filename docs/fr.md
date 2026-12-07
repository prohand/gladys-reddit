# Reddit

Surveillez des subreddits dans Gladys : chaque nouveau message peut lancer une scène, et un widget de tableau de bord affiche les derniers messages. L'équivalent Gladys de l'intégration « Reddit » de Home Assistant.

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **Reddit** et cliquez sur **Installer**.
3. Attendez que le conteneur démarre : l'intégration apparaît dans la liste.

## Créer une application Reddit

Reddit ne répond qu'aux applications enregistrées. C'est gratuit et ça prend une minute :

1. Connectez-vous à Reddit, puis ouvrez [reddit.com/prefs/apps](https://www.reddit.com/prefs/apps).
2. Cliquez sur **create another app…** (ou **are you a developer? create an app…**).
3. Donnez-lui un nom (par exemple `gladys`), choisissez le type **script** et une URI de redirection quelconque, par exemple `http://localhost:8080`.
4. Cliquez sur **create app**. L'**identifiant client** est la chaîne affichée sous « personal use script », le **secret** est à côté de « secret ».

L'utilisation de l'API Reddit est soumise aux [conditions de l'API de données Reddit](https://support.reddithelp.com/hc/en-us/articles/16160319875092-Reddit-Data-API-Wiki).

## Configuration

Ouvrez l'onglet **Configuration** de l'intégration :

- **Identifiant client** et **Secret client** : ceux de l'application créée ci-dessus.
- **Nom d'utilisateur** et **Mot de passe** (facultatifs) : laissez-les vides pour lire les subreddits publics au nom de l'application seule. Renseignez le compte propriétaire de l'application pour lire en son nom, par exemple un subreddit privé dont vous êtes membre. Les comptes avec double authentification ne sont pas pris en charge.
- **Subreddits** : les noms séparés par des virgules, avec ou sans `r/` (par exemple `homeautomation, france`).
- **Trier les messages par** : `Nouveaux` (par défaut) voit passer chaque message ; `Populaires`, `Meilleurs`, `En progression` et `Controversés` ne voient que les messages qui entrent dans leur liste.
- **Messages lus par subreddit** (1 à 100, 10 par défaut) : augmentez-le pour un subreddit très actif, afin qu'aucun message ne passe entre deux vérifications.
- **Intervalle de vérification** (60 à 3600 secondes, 300 par défaut).

Enregistrez, puis cliquez sur **Tester la connexion** : l'intégration indique les subreddits qu'elle peut lire. Son état s'affiche aussi dans l'écran de configuration (identifiants refusés, Reddit injoignable…).

## Appareils

Allez dans l'onglet **Découverte** : un appareil par subreddit (`r/<nom>`) peut être ajouté. Chacun a trois fonctionnalités texte : le titre du **dernier message**, son **auteur** et son **lien**.

La première vérification d'un subreddit prend seulement note de ses messages actuels : les suivants sont les nouveaux messages. Ce que l'intégration a déjà vu est gardé dans son volume de données : un redémarrage ne rejoue pas les anciens messages et ne manque pas ceux publiés entre-temps.

## Scènes et tableaux de bord

- **Déclencheur « Nouveau message Reddit »** : lance une scène à chaque nouveau message. Filtre facultatif : le subreddit. Variables disponibles pour les actions : subreddit, titre, auteur, lien du message, lien partagé, texte, flair, score, commentaires — par exemple pour vous envoyer « Nouveau message dans r/{{subreddit}} : {{title}} ».
- **Action « Lire le dernier message Reddit »** : lit le message le plus récent d'un subreddit et donne aux actions suivantes son titre, son auteur, ses liens, son score, ses commentaires et sa date, ainsi que « message trouvé » à tester dans une condition.
- **Widget « Derniers messages Reddit »** : les derniers messages de tous vos subreddits (ou de celui choisi dans les réglages du widget), avec leur score ; touchez un message pour lire son texte et l'ouvrir sur Reddit. Le bouton **Vérifier** lit les subreddits immédiatement.

## Aide

Une question ou un problème ? Posez-la sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/prohand/gladys-reddit/issues).
