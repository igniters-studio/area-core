# Les fichiers d'une app

🇬🇧 [Read in English](../files.md) · 🇫🇷 Français

Tout ce qu'area-core lit ou écrit vit dans `.area/`, à la racine du repo de l'app, et est versionné avec le code. Chaque format a un JSON Schema dans [`schemas/`](../../schemas) et un exemple complet dans [`schemas/examples/`](../../schemas/examples). Les exemples suivent Runlog, une app de course fictive. `npx area-core validate <file>` vérifie un fichier par rapport à son schéma.

```
.area/
├── plan.yaml            the tracking plan                       written by area-plan, validated by the owner
├── context.yaml         what the code cannot show               written by area-plan
├── legacy.yaml          the events sent before AREA, once       written by area-plan, AREA's format
├── legacy.draft.yaml    the proposed legacy list, until valid   written by area-audit, validated by area-plan
├── sources/             the documents the context comes from    a PRD, notes (often a link)
├── catalog.json         the events the code defines             generated from the code (or another path)
└── audit/
    ├── inventory.json   what the code does: facts only          scan, then area-audit
    ├── diagnostic.json  what the tracking can measure           score, then area-audit
    └── report.html      the diagnostic as a page                area-core report
```

Les schémas des fichiers propres à area-core sont versionnés avec le package (`0.6.0` aujourd'hui). Chaque fichier porte la version de son schéma dans `version`. Les fichiers écrits avec les schémas 0.1 à 0.5 restent valides : les règles plus strictes de la 0.6.0 (les numéros du plan d'action, ce qu'enregistre `validation`) ne s'appliquent qu'aux fichiers qui la nomment. `legacy.yaml` est au format d'AREA lui-même, et c'est le validateur d'AREA qui le vérifie.

## `plan.yaml`

[Schéma](../../schemas/plan.schema.json) · [exemple](../../schemas/examples/plan.yaml)

| Clé | Contient |
| --- | --- |
| `version`, `area_version` | La version du schéma, et la version d'AREA que suit l'app. |
| `catalog` | Le chemin du catalogue d'events, depuis la racine du repo. Par défaut : `.area/catalog.json`. |
| `adapter` | Les chemins où le SDK d'analytics peut être importé. Par défaut : tout dossier nommé `analytics`. |
| `goals` | L'objectif business de chaque pilier, écrit pour l'app. |
| `core_action` | Sa description et la liste fermée des `core_action_type`. Requis. |
| `aha_moment` | Sa description, son `aha_version` et l'historique des définitions précédentes. Requis. |
| `windows` | La fenêtre d'activation et celle de recommandation (`recommendation_days`, 30 par défaut), en jours, la période de l'usage cœur et celle de l'Advocacy, les points de lecture de la rétention, le seuil des utilisateurs intensifs. |
| `mechanics` | Chaque mécanique d'AREA, `present: true` ou `false` : un fait sur l'app. `followed: false`, sur `features` seulement et avec une `note`, est le choix du propriétaire de ne pas suivre les features que l'app contient : `feature_used` sort du score. `skip` nomme un event à condition qui ne s'applique pas, avec la raison : `onboarding_step_completed` pour un onboarding en une seule étape, par exemple. Requis. |
| `closed_lists` | Les listes propres à l'app pour les propriétés dont AREA laisse les valeurs à l'app : `feature_name`, `screen_name`, `step_name`, `content_type`, `user_plan`. |
| `app_events` | Les events propres à l'app, chacun avec la `question` à laquelle il répond et, en option, son `kpi`. |
| `setup_changes` | Les changements de dispositif datés qui touchent un KPI, comme l'endroit où l'app propose de la partager, ou la fréquence de la question de satisfaction. |

## `context.yaml`

[Schéma](../../schemas/context.schema.json) · [exemple](../../schemas/examples/context.yaml)

- **`app` :** le nom de l'app, sa plateforme, son secteur et sa persona, plus `frequency` (`daily`, `weekly` ou `occasional`), qui fixe les fenêtres par défaut.
- **`business_model` :** un résumé, les valeurs de `user_plan` (`paid_tiers`) et la présence ou non d'un essai.
- **`objectives` et `questions` :** ceux du propriétaire de l'app. Le diagnostic répond à chaque question.
- **`validation` :** ce que le propriétaire de l'app a relu, partie par partie.
  - `validated` liste les parties qu'il a lues en entier et approuvées, parmi `app`, `business_model`, `objectives`, `questions`, `goals`, `core_action`, `aha_moment`, `windows`, `mechanics`, `closed_lists`, `app_events` et `legacy`.
  - `not_reviewed` liste les parties écrites sans sa relecture, comme les questions des events propres à l'app.
  - `by_owner: true` signifie que tout a été relu : il exige `validated` et `date`, et refuse un `not_reviewed` qui n'est pas vide. `by_owner: false` sans `validated` signifie que le contenu est une proposition, à lire comme des hypothèses.
- **`sources` :** chaque fichier dont le contexte a été distillé, avec son `sha256`. Un hash qui change appelle une nouvelle distillation.

## `legacy.yaml`

C'est le [format d'AREA](https://github.com/igniters-studio/area-framework/blob/main/spec/fr/mvt.md), écrit une fois quand une app existante adopte AREA :

```yaml
area_version: 0.5.0      # the version of AREA at adoption
adopted_at: 2026-11-01   # the day the list closes
events:
  workout_saved:                       # the name the app already sends
    as: core_action_completed          # the AREA event it fills
    properties:
      workout_kind: core_action_type   # same values: the name is enough
  session_began:
    as: app_opened
    properties:
      first_run: is_first_launch
      origin:                          # different values: the name and the values
        as: entry_point
        values: { push: notification, home_icon: icon }
  account_logout:                      # an event of the app's own
    own: true                          # it keeps its name and its properties
```

Chaque event prend l'une de deux formes, jamais les deux :

- **`as` :** l'event joue un rôle d'AREA, même sous un nom qui n'y ressemble pas. Il compte comme cet event AREA.
- **`own: true` :** l'event ne joue aucun rôle d'AREA, et son nom ou l'une de ses propriétés ne suit pas les conventions d'AREA. Il les garde tous, et ne compte dans aucun KPI d'AREA. Un event propre à l'app qui suit partout les conventions n'a pas besoin de ligne.

Cherchez d'abord le rôle : un event marqué `own` par erreur rend son KPI non mesurable. Un event propre à l'app a aussi sa question dans les `app_events` du plan ; celui qui ne répond à aucune n'a pas de raison d'être envoyé.

`npx area-core validate legacy` lui applique le validateur d'AREA. `npx area-core check legacy-closure` prouve que la liste est restée fermée ([cli.md](cli.md#check-legacy-closure)).

## `legacy.draft.yaml`

La liste legacy que propose le skill `area-audit`, avant que le propriétaire de l'app la valide. Elle n'existe que tant que l'app n'a pas de `.area/legacy.yaml`.

- **Le format :** celui d'AREA, le même que `legacy.yaml`. Le validateur d'AREA refuse toute clé qu'il ne connaît pas : la raison de chaque correspondance est donc un commentaire YAML.
- **`adopted_at` :** la date de la proposition. Le skill `area-plan` la remplace par le jour où le propriétaire valide la liste.
- **Pas de fermeture :** `check legacy-closure` ne la lit pas, et elle ne change aucun statut dans `check`. Une erreur dans la liste est un avertissement (`invalid_legacy_draft`), jamais une erreur.
- **Qui la lit :** `score`, qui la projette : les verdicts qu'aurait l'app avec la liste ([cli.md](cli.md#la-projection)).
- **Sa fin :** `area-plan` la présente au propriétaire event par event, écrit `.area/legacy.yaml` avec les entrées validées, et la supprime.

```yaml
# Proposed by the area-audit skill: not the app's list until the owner validates it (area-plan).
area_version: 0.5.0
adopted_at: 2026-12-04            # the day of the proposal
events:
  # The core action: saving a run. Sent after the insert succeeds, src/features/workouts/save.ts:42.
  workout_saved:
    as: core_action_completed
```

## Le catalogue d'events

[Schéma](../../schemas/catalog.schema.json) · [exemple](../../schemas/examples/catalog.json)

```json
{
  "version": 1,
  "events": [
    {
      "name": "app_opened",
      "params": [
        { "name": "entry_point", "type": "string", "required": true, "enum": ["icon", "notification", "link", "widget", "shortcut", "other"] },
        { "name": "is_first_launch", "type": "boolean", "required": true }
      ]
    }
  ]
}
```

- **`type` :** `string`, `number`, `integer` ou `boolean`.
- **`enum` :** présent quand le code ferme les valeurs. Sans lui, la propriété accepte n'importe quelle valeur.
- **Les autres clés :** un `$comment` ou le `source` d'un event, par exemple, sont ignorés.
- **`extraction` :** écrit par `area-core catalog`, comme indices pour l'audit, jamais comme verdicts :
  - `sinks` : les `--sink` avec lesquels il a été extrait, que `catalog --check` reprend ;
  - `sources` : les appels qui envoient chaque event ;
  - `unreferenced` : les events envoyés seulement depuis des fonctions qu'aucun code n'appelle ;
  - `untyped` : les propriétés écrites en `string` parce que le code ne montre jamais leur type ;
  - `mixed` : les propriétés que des appels envoient avec des types différents, écrites avec l'un d'eux ;
  - `unresolved` : les appels dont le code ne fixe pas le nom d'event ou les propriétés, en tout ou en partie.
- **Ce qu'il liste :** les events que le code **définit**. Savoir si un site d'appel envoie vraiment chacun d'eux, c'est le travail de l'audit (`sent` dans l'inventaire).

Générez le catalogue à partir du code, jamais à la main : sinon, il est périmé dès le premier changement. Sans générateur, extrayez-le avec `area-core catalog`, et gardez-le à jour avec `area-core catalog --check` en CI. Le skill `area-plan` peut aussi proposer un générateur.

## `audit/inventory.json`

[Schéma](../../schemas/inventory.schema.json) · [exemple](../../schemas/examples/inventory.json)

L'inventaire contient des faits et aucun verdict. `scan --inventory` en écrit la partie déterministe ; le skill `area-audit` complète le reste. Quand un champ vaut `null`, ce fait n'a pas été observé, et le score le lit comme `unchecked`.

- **`agent` :** le modèle de l'agent de code qui a complété l'inventaire, son id tel que l'agent le nomme. Le squelette le laisse à `null`, comme un agent qui ne peut pas le dire.
- **`app` :** le commit, la branche et la stack.
- **`mechanics` :** chacune présente ou absente, avec sa preuve, ou `null` quand rien ne la montre.
- **`events` :** chaque event que l'app définit, avec :
  - son statut (`area`, `legacy`, `app_defined` ou `error`) et l'event AREA qu'il remplit ;
  - `sent` ;
  - ses propriétés ;
  - ses `surfaces` : chaque action, où elle s'exécute, si elle envoie l'event, et si c'est un chemin que l'utilisateur déclenche ;
  - ses `semantic_issues`.
- **`screens` :** les écrans déclarés et les noms d'écran envoyés.
- **`sdk_imports` :** les imports d'un SDK d'analytics hors de l'adaptateur.
- **`foundations` :**
  - l'identité : si l'app a des comptes, la source de l'identifiant, l'usage d'un email, les réinitialisations ;
  - les propriétés communes, et si elles restent à jour ;
  - le consentement : la barrière, et les contournements qui envoient avant le consentement ;
  - les données de test : la propriété `environment` ou un projet par environnement, si l'environnement est détecté à l'exécution, et `is_internal`.
- **`divergences` :** là où le plan ou le propriétaire de l'app dit une chose et le code en montre une autre.

## `audit/diagnostic.json`

[Schéma](../../schemas/diagnostic.schema.json) · [exemple](../../schemas/examples/diagnostic.json)

`score` écrit :

- `basis` et `unchecked` ;
- `agent`, avec un inventaire : le modèle qui l'a écrit. Le score est alors indicatif, quel que soit le modèle ;
- le verdict de chaque Fondation ;
- le score : le ratio du Minimum Viable Tracking, et le KPI de référence de chaque pilier avec son verdict et ses décomptes ;
- les mécaniques, présentes, absentes ou non connues (`null`), avec la source de chaque réponse ;
- le verdict de chaque event AREA ;
- le verdict de chaque KPI, avec ses raisons ;
- les events propres à l'app, avec leur question ;
- `catalog_events` : chaque event du catalogue avec son statut (`area`, `legacy`, `proposed`, `app_defined`, `error`) et l'event AREA qu'il remplit ou remplirait (`null` pour un event propre à l'app) ;
- `extraction`, quand `area-core catalog` a écrit le catalogue : combien d'appels, d'events et de propriétés il n'a pas pu lire entièrement ;
- `projection`, tant qu'il existe une liste legacy proposée : le score et les verdicts des piliers qu'elle donnerait, les KPI qu'elle change, et les events AREA attendus qui manquent encore avec elle ;
- chaque constat des contrôles.

Le skill `area-audit` ajoute `summary`, `action_plan`, `questions` et `notes`. Chaque point du plan d'action a son numéro comme `id` (`A1`, `A2`…), utilisé une seule fois et gardé d'un audit à l'autre, et ne liste dans `kpis` que des KPI aujourd'hui non mesurables ou partiels. `area-core report` rend le tout en `.area/audit/report.html`, avec les divergences de l'inventaire. Comment chaque verdict est décidé : [scoring.md](scoring.md).
