# Statut

**Une page publique et légère avec les liens et l'état de tes services auto-hébergés.**

> Version alpha 0.1 : en cours de développement, des changements sont encore possibles.

![Page publique](docs/page.png)

- **État des services** : en ligne, hors ligne, en maintenance ou en panne
- **Maintenances programmées** annoncées à l'avance, et pannes signalées en un clic
- **Administration dans le navigateur** : aucun fichier à éditer
- **En-tête personnalisable** : titre, texte et icône
- **10 thèmes** sombres et clairs, avec un bouton clair / sombre pour les visiteurs
- **Légère** : environ 14 Ko avec les logos, aucune dépendance, aucun appel à un autre site
- **Statistiques Umami** en option : le script n'est ajouté que si tu le configures

| Administration | Téléphone |
|---|---|
| ![Administration](docs/admin.png) | <img src="docs/mobile.png" alt="Page sur téléphone" width="260"> |

## Installer

1. Récupère `compose.yaml` et adapte le port et le dossier de données.
2. Démarre le container et affiche ses logs :

   ```bash
   docker compose up -d
   docker logs statut
   ```

3. Ouvre `http://IP-DU-SERVEUR:3040/admin`, saisis le code affiché dans les logs et crée ton mot de passe.
4. Dans l'onglet **Services**, renseigne l'adresse publique de chaque service. Un service sans adresse n'apparaît pas sur la page.
5. Place la page derrière ton reverse proxy, en HTTPS. Il doit transmettre `X-Real-IP` et `X-Forwarded-Proto` (Nginx Proxy Manager le fait déjà).

Installe-la de préférence sur une autre machine que celle des services : la page reste ainsi en ligne quand ils tombent.

| Variable | Rôle | Défaut |
|---|---|---|
| `TZ` | Fuseau horaire des maintenances | `Europe/Paris` |
| `PUID` / `PGID` | Propriétaire des données | `99` / `100` (Unraid) ; souvent `1000` sur Debian |

Pour construire l'image toi-même : `docker build -t statut .`

## Statistiques Umami (facultatif)

Dans l'onglet **Réglages**, section **Statistiques Umami**, renseigne :

- l'**adresse du script**, par exemple `https://umami.exemple.fr/script.js` ;
- l'**identifiant du site** (`data-website-id`), visible dans Umami.

Le script est alors ajouté dans le `<head>` de la page publique, et la politique de sécurité (CSP) autorise l'envoi des visites vers l'adresse de ton Umami. Laisse les deux champs vides pour ne rien charger : la page ne fait alors aucun appel à un autre site.

## Comment l'état est calculé

- **En ligne** : le service répond, même s'il demande une connexion (401 ou 403).
- **Hors ligne** : erreur, ou aucune réponse en 10 secondes, deux fois de suite.
- **Maintenance** et **En panne** : ce que tu déclares dans l'admin passe avant la vérification automatique.

## Mettre à jour

```bash
docker compose pull && docker compose up -d
```

## Mot de passe oublié

```bash
docker exec statut node server.js reinitialiser-mot-de-passe
docker restart statut
docker logs statut
```

Les services, maintenances et réglages sont conservés.

## Sauvegarde

Tout est dans le dossier `data` : `statut.json`, `acces.json` et `icones/`.

## Logos

Les logos viennent de [dashboard-icons](https://github.com/homarr-labs/dashboard-icons). Ce sont des marques de leurs propriétaires, utilisées uniquement pour identifier les services.
