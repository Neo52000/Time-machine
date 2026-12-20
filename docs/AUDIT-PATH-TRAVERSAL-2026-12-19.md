# Audit path traversal (CWE-22, CWE-23, CWE-36) du 19/12/2026

Dépôt : `time-machine` (monorepo pnpm/turbo : `apps/web` et `apps/admin` en Next 15, paquets TypeScript). Mission PATH TRAVERSAL SHIELD, lot 2. Audit statique, budget 0 €, Semgrep 1.190.0 (`--metrics=off`).

## Verdict

Aucune traversée de chemin confirmée : 0 vulnérabilité. Le seul point d'entrée qui écrit un fichier depuis une requête (`POST /api/assets`) assainit le nom par liste blanche et le préfixe d'un horodatage.

## Cartographie des entrées

| Entrée                                                         | Source du chemin                | Contrôle                                                                                                             | Verdict           |
| -------------------------------------------------------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------- |
| `apps/admin/app/api/assets/route.ts` (POST)                    | `file.name` d'un formulaire     | `replace(/[^a-zA-Z0-9._-]/g, "_")` (aucun `/` ni `\\`), préfixe `${Date.now()}-`, dossier fixe `CONTENT_ROOT/assets` | sûr (`nosemgrep`) |
| `apps/admin/lib/apiHandlers.ts` (`GET/PUT/DELETE /api/*/[id]`) | `params.id`                     | sert à chercher un enregistrement dans un tableau JSON ; le fichier lu est `config.file`, constante par collection   | sûr               |
| `apps/admin/lib/contentStore.ts`                               | `config.file`, `CONTENT_ROOT`   | constantes serveur ; `TIME_MACHINE_CONTENT_ROOT` est une variable d'environnement (opérateur)                        | sûr               |
| `apps/web/app/era/[eraId]/*`, `museum/[eraId]`                 | `params.eraId`                  | comparé à une liste fermée (`museum.getGallery`), aucun accès fichier ; aucun `fs` dans `apps/web`                   | sûr               |
| `packages/*`                                                   | n/a                             | aucun import `fs`, `path`, `Deno` (recherche exhaustive)                                                             | non exposé        |
| `playwright.config.ts`                                         | chemins du dépôt, `mkdtempSync` | test local                                                                                                           | non exposé        |
| `packages/browser-engine/src/url.ts`                           | `searchParams`                  | analyse d'URL simulée en mémoire, aucun accès fichier                                                                | non exposé        |

## Vulnérabilités confirmées

0. Aucun correctif de code, donc aucun test de régression à ajouter.

## Exceptions annotées (`nosemgrep`)

- `apps/admin/app/api/assets/route.ts:23` : `fs.writeFile(path.join(assetsDir, assetId), …)`. Justification : nom assaini par liste blanche `[a-zA-Z0-9._-]` (aucun séparateur) et préfixé par `Date.now()`, donc ni `..` seul ni chemin absolu possibles.

## Prévention ajoutée

- `.semgrep/path-traversal.yml` : deux règles en mode taint, bloquantes.
  - `request-input-to-filesystem-path` : entrée de requête vers `fs.*`, `path.join`, `path.resolve`, `Deno.*`.
  - `request-input-to-storage-object-key` : entrée de requête vers une clé Supabase Storage.
  - `import.meta.url` n'est pas une source (référence au module lui-même).
- `.semgrep/tests/path-traversal.ts` : fixture (`ruleid` et `ok`). Exclue d'ESLint ou de Prettier selon le dépôt, pour garder les annotations ligne pour ligne.
- `.github/workflows/ci.yml`, job `semgrep` (conteneur `semgrep/semgrep`, `--metrics=off`, sans dépendance au build) : `p/secrets` bloquant, `semgrep --test` bloquant, scan maison `--error` bloquant. Les autres workflows ne sont pas modifiés.

## Vérifications exécutées

| Commande                                                                                             | Résultat                         |
| ---------------------------------------------------------------------------------------------------- | -------------------------------- |
| `semgrep --test --metrics=off --config .semgrep/path-traversal.yml .semgrep/tests/path-traversal.ts` | 2/2 tests passés                 |
| `semgrep scan --metrics=off --config=.semgrep/path-traversal.yml --error apps/ packages/`            | exit 0, 0 constat (206 fichiers) |
| Chargement YAML de `.github/workflows/ci.yml`                                                        | OK                               |

Non exécuté : lint, typecheck et tests du dépôt (`node_modules` absent, installation non tentée). Les changements ne touchent aucun code applicatif hors un commentaire.

## Limites et risques résiduels

- `p/secrets` (registre semgrep.dev) n'est pas joignable depuis l'environnement d'audit (proxy, 403) : l'étape n'est vérifiée qu'en CI.
- Règles par motifs : elles couvrent les sources de requête connues (URL, paramètres, corps, formulaire, argv). Une source nouvelle ou indirecte peut leur échapper. Elles ne remplacent ni la revue ni les policies Storage.
- Audit statique, aucun test dynamique, aucune conclusion « application sécurisée ».

## Lot 3 (20/12/2026) : défense en profondeur sur `POST /api/assets`

Correctif (`apps/admin/lib/assetUpload.ts`, branché dans `apps/admin/app/api/assets/route.ts`) :

- taille : fichier vide refusé (400), au-delà de 20 Mio refusé (413), `Content-Length` déclaré trop grand refusé avant lecture du corps ;
- type : extension en liste fermée (`png jpg jpeg gif webp avif pdf mp4 webm mp3 ogg wav`), refus 415 sinon. SVG, HTML et scripts exclus (contenu actif) ;
- nom : même liste blanche `[a-zA-Z0-9._-]` qu'avant, préfixe `Date.now()` conservé ;
- écriture en `flag: "wx"` : aucun fichier existant écrasé.

Avant correctif : tout fichier, de toute taille et de toute extension (`.html`, `.svg`, `.js`), était écrit. Aucun appelant dans le dépôt (vérifié par recherche de `api/assets`), donc aucun usage existant cassé.

| Commande (`apps/admin`)                   | Résultat                                           |
| ----------------------------------------- | -------------------------------------------------- |
| `npx vitest run`                          | 2 fichiers, 29 tests passés, dont `assetUpload` 18 |
| `npx eslint .`                            | 0 erreur                                           |
| `npx tsc --noEmit`                        | 0 erreur                                           |
| `npx next build`                          | OK                                                 |
| `semgrep --test` (règles maison)          | 2/2                                                |
| `semgrep scan … --error apps/ packages/`  | exit 0                                             |
| `npx prettier --check` (fichiers touchés) | OK                                                 |

## Risques résiduels propres au dépôt

- `POST /api/assets` n'a toujours **aucune authentification** : l'admin ne doit pas être exposé sur un réseau non maîtrisé. Ajouter une authentification est une décision de l'humain.
- Contrôle de type par extension seulement (pas de lecture des octets magiques) : un fichier mal nommé reste écrit, sans exécution côté serveur.
