# La ligne de commande

🇬🇧 [Read in English](../cli.md) · 🇫🇷 Français

`area-core` contrôle le tracking d'une app par rapport au framework AREA, sans LLM : la même entrée donne toujours la même sortie. Chaque version contrôle par rapport à une seule version d'AREA, et `area-core --version` nomme les deux.

```bash
npx area-core <command> [options]
```

Ces commandes demandent le package dans l'app : [installez-le avec votre gestionnaire de paquets](getting-started.md#1-installer), puis utilisez sa forme de `npx area-core`. Sans lui, `npx area-core` cherche sur npm un package nommé `area-core`, qui n'est pas le nôtre, et répond 404. Pour la lancer une fois sans rien installer : `npx --yes @igniters/area-core@0.9.2 <command>`.

Les exemples ci-dessous tournent sur Runlog, l'app fictive de la fixture de test ([`test/fixtures/runlog`](../../test/fixtures/runlog)).

## Options communes

| Option | Sens |
| --- | --- |
| `--root <dir>` | Le repo de l'app. Par défaut : le dossier courant. Les fichiers de `.area/` sont lus à partir de là. |
| `--catalog <file>` | Le catalogue d'events, depuis le dossier courant. Par défaut : le `catalog` du plan, lu depuis la racine, sinon `.area/catalog.json`. |
| `--json` | Une sortie lisible par une machine, sur stdout. |
| `-h`, `--help` / `-v`, `--version` | L'aide ; la version d'area-core et celle d'AREA. |

Les chemins donnés en ligne de commande (`--catalog`, `--inventory`, `--legacy`, `--out`, les fichiers de `validate`) sont lus depuis le dossier courant, comme pour toute ligne de commande.

## Codes de sortie

| Code | Sens |
| --- | --- |
| `0` | Aucun contrôle n'a trouvé d'erreur. Les avertissements (`!`) et les points à relire (`?`) ne font pas échouer. |
| `1` | Un contrôle a trouvé une erreur (`✘`). C'est un résultat, pas un plantage. |
| `2` | La commande ne peut pas tourner : mauvais usage, pas de catalogue, un fichier illisible. |

## `catalog`

```bash
npx area-core catalog                         # écrit .area/catalog.json
npx area-core catalog --out docs/catalog.json
npx area-core catalog --sink tracker.send     # un SDK ou une fonction qu'area-core ne connaît pas
npx area-core catalog --check                 # en CI : échoue quand le catalogue ne correspond plus au code
```

Extrait le catalogue d'events du code, pour une app qui n'a pas son propre générateur. La commande lit le code sans l'exécuter, et sans LLM :

- **Les appels d'un SDK d'analytics :** Firebase, Mixpanel, Amplitude, PostHog et Segment, dans leurs packages React Native et web.
- **Les fonctions de l'app :** une fonction qui passe son paramètre comme nom d'event à un tel appel est suivie à son tour. Le suivi traverse les imports, les ré-exports, les alias de `tsconfig.json` et des configs qu'il étend, les objets et les classes. Il va aussi d'une propriété typée par une interface (`this.provider.track`) à chaque classe qui l'implémente.
- **Les noms d'events :** un littéral, une constante, le membre d'une map constante (`EVENTS.shoe_added`), un membre d'enum, ou un template fait de ceux-ci. Un nom calculé à l'exécution n'est jamais deviné : il est listé avec son emplacement.
- **Les propriétés :** les clés de l'objet envoyé avec le nom, leur type, et les valeurs que le code fixe (littéraux, constantes, union de types littéraux). Une propriété est obligatoire quand chaque appel l'envoie.

`--sink <appel>` désigne un appel qui envoie un event, avec le nom en premier et les propriétés en second. Répétez l'option pour chacun. Le catalogue les enregistre, et `--check` les reprend quand vous n'en donnez aucun.

Le bilan compte, pour chaque SDK, les appels trouvés, résolus et non résolus. Il compte aussi les wrappers suivis (les fonctions de l'app qui appellent le SDK), les events, et les appels qui ressemblent à du tracking mais n'ont pas été suivis. Ces lignes ne nomment aucun event ni aucun fichier : elles peuvent être partagées telles quelles. Les emplacements à regarder viennent après.

À côté des events, le catalogue reçoit un bloc `extraction` ([files.md](files.md#le-catalogue-devents)) :
- l'endroit d'où chaque event est envoyé ;
- les events dont chaque appel se trouve dans une fonction qu'aucun code n'appelle ;
- les propriétés dont le code ne montre jamais le type, et celles envoyées avec des types différents ;
- ce qui n'a pas pu être résolu.

`scan --inventory` reporte les deux premiers dans l'inventaire, comme indices pour l'audit.

`--check` compare les events au catalogue présent sur le disque, et n'écrit rien. Il sort avec `1` quand ils diffèrent, et liste les events ajoutés, retirés et modifiés.

## `check`

```bash
npx area-core check                  # names, plan and legacy-closure
npx area-core check names
npx area-core check plan
npx area-core check legacy-closure
```

Chaque constat a une sévérité, le contrôle qui l'a trouvé, un code stable (dans `--json`) et un message qui dit quoi faire.

`--plan-optional` sert à un repo qui n'a pas de `.area/plan.yaml` à dessein, comme un template dont les apps sont créées : il retire l'avertissement `no_plan`, et lui seul. Quand le plan existe, il ne change rien. Passez-le là où le repo est contrôlé, jamais dans un script dont une app hérite : une app sans plan doit garder l'avertissement.

```bash
npx area-core check --plan-optional --catalog docs/analytics/event-catalog.json
```

Tant que l'app n'a pas de `.area/legacy.yaml`, `check` lit aussi la liste proposée `.area/legacy.draft.yaml`, avec le validateur d'AREA. Chaque erreur qu'elle contient est un avertissement (`invalid_legacy_draft`), jamais une erreur : un brouillon est une proposition. De même pour une correspondance que l'app ne pourrait pas suivre : `proposed_filled_twice` (il fait remplir un event AREA que l'app envoie déjà, ou un même event deux fois) et `proposed_legacy_not_sent` (une entrée nomme un event absent du catalogue). Il ne change aucun statut, et `check legacy-closure` ne le lit pas. `area-core validate .area/legacy.draft.yaml` le vérifie seul, avec le même validateur.

### `check names`

Donne à chaque event du catalogue son statut, puis contrôle les noms :

```
$ npx area-core check names
AREA 0.5.0 · .area/catalog.json: 10 events (7 area, 1 legacy, 1 app_defined, 1 error)

✘ [names] paywall_shown: boolean "premium" does not start with is_ or has_
✘ [names] "ShareTapped" does not match ^[a-z][a-z0-9_]*$ (lowercase snake_case). If the app already sent it when it adopted AREA, list it in .area/legacy.yaml: "as: <AREA event>" when it fills one, "own: true" when it fills none. If it is new, rename it.
✘ [names] "ShareTapped" does not end with an object then a verb of the vocabulary (started, completed, …). If the app already sent it when it adopted AREA, list it in .area/legacy.yaml: "as: <AREA event>" when it fills one, "own: true" when it fills none. If it is new, rename it.

3 error(s), 0 warning(s), 0 to review
```

Quand plusieurs noms enfreignent la même règle de vocabulaire, le message est dit une fois, avec les noms en dessous. `--json` garde un constat par nom.

| Statut | Sens |
| --- | --- |
| `area` | Un event défini par AREA. |
| `legacy` | Listé dans `.area/legacy.yaml`. Il garde son nom et ses propriétés, dont les noms ne sont pas contrôlés. Avec `as`, il compte comme l'event AREA qu'il remplit. Avec `own: true`, il est propre à l'app et n'en remplit aucun. |
| `app_defined` | Un event propre à l'app, nommé selon les règles d'AREA. |
| `error` | Un event propre à l'app, hors de la liste legacy, dont le nom enfreint une règle. |

**Une erreur sur un event que l'app envoyait déjà ne demande pas de le renommer.** Inscrivez l'event dans `.area/legacy.yaml` : avec `as` s'il joue un rôle d'AREA, avec `own: true` s'il n'en joue aucun ([files.md](files.md#legacyyaml)). Il en va de même pour un event dont le nom suit les règles, mais pas l'une de ses propriétés. Un event ajouté après l'adoption suit les noms d'AREA.

Ce qu'il contrôle :

- **Les noms d'events :** le motif et la longueur ; la grammaire objet puis verbe, avec un verbe du vocabulaire d'AREA ; les noms et préfixes que réservent les outils d'analytics (`screen_view`, `firebase_…`).
- **Les propriétés :** les noms, `is_` ou `has_` devant un booléen, la longueur des valeurs, 25 propriétés au plus par event.
- **Les doublons :** un event listé deux fois.
- **Les events legacy :** un event AREA envoyé à côté de l'event legacy qui le remplit (l'event legacy le remplace), et un event legacy que le catalogue n'a plus.

### `check plan`

Contrôle le catalogue par rapport au plan et au registre d'AREA :

```
$ npx area-core check plan
✘ [plan] satisfaction_prompt_answered is not sent: required by the satisfaction_prompt mechanic
✘ [plan] invite_shared is not sent: required by the referral mechanic
✘ [plan] permission_denied: required property permission_type is missing
✘ [plan] notification_opened: notification_type sends "weekly_digest", outside AREA's list (reminder, re_engagement, …)
! [plan] ShareTapped is the app's own event, and the plan writes no question it answers
```

| Code | Sévérité | Quand |
| --- | --- | --- |
| `event_missing` | erreur | Un event du socle, ou un event d'une mécanique que le plan déclare présente, n'est pas dans le catalogue. Un event à condition peut être écarté dans le plan, avec sa raison. |
| `required_property_missing` | erreur | Il manque une propriété requise à un event AREA, ou à l'event legacy qui le remplit. |
| `property_type` | erreur | Le type d'une propriété diffère de celui d'AREA. |
| `value_outside_closed_list` | erreur | Une valeur est hors de la liste fermée d'AREA, après la correspondance des valeurs legacy. |
| `unknown_mechanic`, `invalid_skip` | erreur | Le plan nomme une mécanique qu'AREA n'a pas, ou écarte un event qui n'a pas de condition. |
| `property_optional_in_code` | avertissement | AREA exige la propriété, le code la rend facultative. |
| `closed_list_open_in_code` | avertissement | Le code accepte n'importe quelle valeur là où AREA ou le plan ferme la liste. |
| `closed_list_undocumented`, `closed_list_differs` | avertissement | Une liste propre à l'app (`feature_name`, `screen_name`…) manque dans le plan, ou diffère de celle du code. |
| `mechanic_undeclared` | avertissement | Le plan ne dit pas si l'app a une mécanique. |
| `mechanic_absent_but_sent` | avertissement | Le plan dit qu'une mécanique est absente, mais l'un de ses events est envoyé. C'est le seul constat de cet event : ses propriétés et ses valeurs ne sont pas jugées en plus. |
| `invalid_followed` | erreur | Le plan écrit `followed: false` sur une autre mécanique que `features`. |
| `mechanic_unfollowed_but_sent` | avertissement | Le plan dit que le propriétaire ne suit pas les features de l'app, mais `feature_used` est envoyé. |
| `app_sharing_absent` | avertissement | Le plan dit que l'app ne permet pas de la partager. AREA l'attend de toutes les apps, donc `invite_shared` compte comme manquant dans le score. |
| `app_event_undocumented`, `app_event_not_sent` | avertissement | Un event de l'app n'a pas de question dans le plan, ou le plan liste un event que le catalogue n'a pas. |
| `area_version_differs`, `no_plan` | avertissement | Le plan suit une autre version d'AREA, ou il n'y a pas de plan (`--plan-optional` retire `no_plan`). |

### `check legacy-closure`

Prouve par git que la liste legacy est restée fermée depuis `adopted_at` :

```
$ npx area-core check legacy-closure
.area/legacy.yaml, compared with c5b4da5e1662 (2026-10-30)
? [legacy_closure] run_shared was added after 2026-11-01. AREA allows an addition after adopted_at only as the old name of an entry it renamed; it does not publish its renames as data yet, so check this one by hand.

0 error(s), 0 warning(s), 1 to review
```

- **La référence :** la liste telle que commitée le jour d'`adopted_at` ou avant. C'est la première version commitée qui fixe `adopted_at` : changer la date ensuite ne la déplace donc pas.
- **Les erreurs :**
  - un changement d'`area_version` ou d'`adopted_at` ;
  - une liste qui s'est fermée sans avoir été commitée ;
  - un clone superficiel, ou un dossier hors de git. L'historique manque, donc le contrôle échoue plutôt que de passer en silence.
  - un event propre à l'app (`own: true`) ajouté après `adopted_at`, dans une liste fermée sous AREA 0.5.0 ou plus : un nouvel event suit les noms d'AREA.
- **À relire (`?`) :**
  - un event, une propriété ou une valeur ajoutés, ou une correspondance modifiée. AREA ne les permet que pour ses propres renommages, et il ne publie pas encore ses renommages en données : une personne décide ;
  - les events propres à l'app ajoutés à une liste fermée avant AREA 0.5.0, qui ne pouvait pas les contenir. AREA le permet une fois, pour des events que l'app envoyait déjà avant `adopted_at`. Ils sont nommés ensemble, et `adopted_at` ne change pas. Ceux qu'ajoute un commit suivant sont nommés un par un.
- **Les avertissements :** un event, une propriété ou une valeur retirés.

Sans `.area/legacy.yaml`, il n'y a rien à contrôler. Avant `adopted_at`, la liste est encore ouverte, donc aucun constat.

### Les versions

Le `check` complet, et `score`, comparent trois versions d'area-core : la ligne de commande qui tourne, le plugin area-core installé pour l'app dans Claude Code (pour l'utilisateur, ou pour ce projet), et la devDependency exacte `@igniters/area-core` du `package.json` de l'app. Quand elles diffèrent, un avertissement les nomme et dit comment les aligner. Ici, une ligne de commande lancée par `npx --yes` dans une app qui épingle une autre version :

```
! [version] area-core versions differ for this app: this command line is 0.4.0, package.json pins @igniters/area-core 0.3.0. The plugin's skills follow their own version and run the app's command line: align them, run the version the app pins.
```

Quand le plugin diffère, l'avertissement nomme aussi sa version, et les deux façons d'aligner : épingler la devDependency sur la version du plugin, ou mettre le plugin à jour (`claude plugin update area-core@area-core`, qui installe la dernière version) puis épingler la devDependency sur la version installée. L'avertissement compte un plugin même désactivé dans Claude Code : sa version n'a alors pas d'importance. C'est un avertissement (code `versions_differ`), jamais une erreur. En CI, aucun plugin n'est installé et la ligne de commande est la devDependency de l'app : rien ne diffère. Le Stop hook ne compare pas : il lance la version épinglée par le plugin lui-même.

## `score`

```bash
npx area-core score
npx area-core score --inventory .area/audit/inventory.json --out .area/audit/diagnostic.json
```

`score` calcule la partie déterministe du diagnostic et l'affiche :

```
$ npx area-core score --inventory .area/audit/inventory.json
AREA 0.5.0 score · basis: inventory

Indicative score: it starts from the audit's inventory, which a coding agent wrote (model: example-model-1).
area-core computes the verdicts without a model; what the agent read in the code decides them.

Minimum Viable Tracking: 4/10 expected events correct (2 missing, 1 incomplete, 1 with a coverage gap, 2 wrong)

Activation  activation_rate        partial         (0 measurable, 4 partial, 0 not measurable, 1 n/a)
Retention   core_retention         partial         (0 measurable, 4 partial, 0 not measurable, 0 n/a)
Engagement  core_usage_rate        partial         (0 measurable, 3 partial, 0 not measurable, 2 n/a)
Advocacy    recommendation_rate    not measurable  (0 measurable, 0 partial, 3 not measurable, 9 n/a)

Foundations: identity met · common properties incomplete · consent met · test data incomplete

Events to fix:
  core_action_completed (as workout_saved): coverage gap, not sent from 1 of 2 surfaces: src/widgets/quick-log.tsx
  permission_granted: wrong, fires before outcome at src/features/permissions/request.ts:10: …
  permission_denied: incomplete, required properties missing: permission_type
  …
```

| Option | Sens |
| --- | --- |
| `--inventory <file>` | L'inventaire d'un audit : ajoute les Fondations, les surfaces et la sémantique, et rend le score indicatif, avec le modèle de l'agent qui l'a écrit. Sans lui, elles sont listées sous `unchecked`, et le score est déterministe. Quand l'app a un audit, `score` dit alors que son total peut différer de celui du rapport, et affiche la commande qui lit celui de l'audit. |
| `--legacy <file>` | Une liste legacy proposée, pour projeter le score avec elle. Par défaut : `.area/legacy.draft.yaml`, tant que `.area/legacy.yaml` n'existe pas. |
| `--out <file>` | Écrit le diagnostic en JSON, valide selon [`schemas/diagnostic.schema.json`](../../schemas/diagnostic.schema.json). |

À côté du total, le Minimum Viable Tracking dit ce que sont les autres events : manquants (rien n'est envoyé), incomplets (une propriété requise manque), avec un trou de couverture (l'event ne part pas de chaque endroit où l'action se fait) ou faux (envoyés au mauvais moment, ou avec une mauvaise valeur). Les verdicts ne changent pas : un event incomplet n'est pas compté comme correct.

`score` sort toujours avec `0` : un score bas est un résultat. Les règles derrière chaque verdict sont dans [scoring.md](scoring.md).

### La projection

Le skill `area-audit` propose une correspondance des events que l'app envoie déjà, dans `.area/legacy.draft.yaml`. Tant que l'app n'a pas de `.area/legacy.yaml` validé, `score` lit ce brouillon de lui-même, calcule un second score avec lui, et affiche ce qu'il changerait. Ici sur la fixture [`test/fixtures/legacy-app`](../../test/fixtures/legacy-app), après `area-core catalog`, avec un brouillon qui fait remplir `core_action_completed` par `shoe_added` :

```
$ npx area-core score
AREA 0.5.0 score · basis: catalog · unchecked: plan, mechanics, foundations, surfaces, semantics

Minimum Viable Tracking: 1/4 expected events correct (2 missing, 1 incomplete)

Activation  activation_rate        not measurable  (0 measurable, 0 partial, 2 not measurable, 3 n/a)
Retention   core_retention         not measurable  (0 measurable, 2 partial, 2 not measurable, 0 n/a)
Engagement  core_usage_rate        not measurable  (0 measurable, 0 partial, 4 not measurable, 1 n/a)
Advocacy    recommendation_rate    not measurable  (0 measurable, 0 partial, 1 not measurable, 11 n/a)
…

With .area/legacy.draft.yaml, not yet validated:
  Minimum Viable Tracking: 1/4 → 1/4
  Retention: not measurable → partial
  Engagement: not measurable → partial
  3 other KPI(s) change: core_action_frequency not measurable → partial; power_user_ratio not measurable → partial; screen_reach_rate not measurable → partial
  Still missing: aha_moment_reached
```

Les verdicts du haut sont ceux d'aujourd'hui : le brouillon n'est pas la liste de l'app tant que son propriétaire ne l'a pas validé. En dessous, le score qu'il donnerait. Ici, la Rétention et l'Engagement passent de non mesurable à partiel. Le Minimum Viable Tracking ne bouge pas : `shoe_added` n'envoie pas de `core_action_type`, donc `core_action_completed` serait `incomplete`. `Still missing` liste les events AREA attendus qu'aucun event de l'app ne remplit, même avec la correspondance : ce qui manque vraiment à l'app.

`--legacy <file>` projette une autre liste, même à côté d'une liste validée. Un brouillon que refuse le validateur d'AREA donne un avertissement (`invalid_legacy_draft`) et aucune projection ; un fichier `--legacy` qui n'existe pas est une erreur. Les avertissements de correspondance d'une liste `--legacy` sont les mêmes `proposed_*`, dits « projected », sans ceux que donne déjà la liste de l'app.

Dans le diagnostic (`--out`, `--json`), la projection est le bloc `projection` : `legacy` (la liste projetée), `score` (le Minimum Viable Tracking et le verdict de chaque pilier avec elle), `kpis` (seulement les KPI dont le verdict change, chacun avec son `verdict` d'aujourd'hui et son verdict `projected`), et `missing` (les events AREA attendus qui manquent encore avec elle). Deux autres blocs sont là avec ou sans brouillon :

- `catalog_events` : chaque event du catalogue avec son `status` (`area`, `legacy`, `proposed`, `app_defined` ou `error`), l'event AREA qu'il remplit ou remplirait (`fills`), et `unreferenced` quand il n'est envoyé que depuis du code que rien n'appelle ;
- `extraction`, quand `area-core catalog` a écrit le catalogue : l'outil, et combien d'appels il n'a pas pu résoudre, d'events il n'a trouvés que dans du code que rien n'appelle, et de propriétés sans type visible.

## `validate`

```bash
npx area-core validate .area/plan.yaml .area/context.yaml .area/audit/diagnostic.json
npx area-core validate legacy                     # .area/legacy.yaml, with AREA's own validator
npx area-core validate my-file.json --schema inventory
```

Le schéma se déduit du nom du fichier : `plan`, `context`, `inventory`, `diagnostic`, `catalog`, et aussi `event-catalog.json`. Pour d'autres noms, utilisez `--schema`. Un fichier nommé `legacy.yaml` passe par le validateur d'AREA lui-même : area-core ne réimplémente jamais le format d'AREA.

## `scan`

```bash
npx area-core scan
npx area-core scan --inventory .area/audit/inventory.json [--force]
npx area-core scan --changed
```

`scan` lit le code sans l'interpréter. Il signale :

- la stack : Expo ou React Native, Expo Router ou React Navigation, les SDK d'analytics installés ;
- les écrans que déclare Expo Router, avec leurs routes ;
- les imports d'un SDK d'analytics hors de l'adaptateur. L'adaptateur est tout dossier nommé `analytics`, ou les chemins que le plan donne dans `adapter`. Chaque event doit passer par un seul endroit ;
- les vues d'écran envoyées à la main : `screen_view` est réservé par les outils d'analytics, et le `screen_viewed` d'AREA part de la navigation, en un seul endroit ;
- les mécaniques qu'un appel prouve : une autorisation demandée, une notification traitée, un avis demandé sur le store, avec le fichier et la ligne.

`--inventory <file>` écrit le squelette d'un inventaire : les events avec leur statut, les écrans, et les mécaniques du plan ou prouvées par un appel. Une mécanique que ni l'un ni l'autre ne montre vaut `null`. Les champs qui demandent à quelqu'un de lire le code (`sent`, surfaces, sémantique, Fondations) restent vides ou `null`, pour que le skill `area-audit` les remplisse. Ajoutez `--force` pour écraser un fichier existant.

`--changed` liste les écrans de la modification non commitée qui ajoutent une interaction (`onPress`, un lien, une navigation) et ne contiennent aucun appel de tracking. Avec `--hook`, il parle le protocole d'un Stop hook de Claude Code : un avertissement au plus, jamais un échec, et rien du tout quand l'option `analytics_guard` du plugin vaut `false`.

## `report`

```bash
npx area-core report                         # .area/audit/diagnostic.json → .area/audit/report.html
npx area-core report --lang fr
npx area-core report --diagnostic other/diagnostic.json --out other/report.html
```

Rend un diagnostic en une page HTML autonome, à ouvrir depuis le disque dans n'importe quel navigateur, et affiche le plan d'action avec ses numéros :

```
$ npx area-core report
Action plan, 5 item(s):
  A1  Detect the environment at runtime
  A2  Send workout_saved from the quick-log widget
  A3  Map ShareTapped to invite_shared
  A4  Send satisfaction_prompt_answered
  A5  Send the permission events from the system's answer
To apply one, in Claude Code: "Fix A1 of the audit" (the area-fix skill).
```

- **D'abord, le score et quoi faire :** le résumé ; le Minimum Viable Tracking avec son détail et ce que chaque part veut dire ; les piliers avec leur KPI de référence, leur verdict et leur volume ; ce qui n'a pas été contrôlé ; le plan d'action, une ligne numérotée par point, son problème, sa correction, son code et son prompt repliés ; les questions du propriétaire, chacune avec les points qui la débloqueraient.
- **Puis les détails, repliés :** les events à corriger ; les KPI pas entièrement mesurables ; les Fondations ; vos events face à AREA ; les events propres à l'app ; les constats ; les notes de l'audit ; les divergences de l'inventaire.
- **Les numéros du plan d'action :** `A1`, `A2`…, ceux du diagnostic. Le skill `area-fix` les accepte : « Corrige A4 de l'audit ». Un diagnostic écrit avant la 0.8.0 peut avoir d'autres ids : ses points sont alors numérotés dans l'ordre du plan.
- **Vos events face à AREA :** chaque event du catalogue, groupé par statut (AREA, mappé, proposé, propre à l'app, à renommer ou mapper), avec l'event AREA qu'il remplit. La section finit par « Encore manquants » : les events AREA attendus qu'aucun event de l'app ne remplit, avec la correspondance proposée quand il y en a une.
- **Avec une projection qui change un verdict :** un bandeau dit que la correspondance est une proposition que le propriétaire valide. Les cartes des piliers montrent chaque verdict « aujourd'hui → avec le mapping proposé », le Minimum Viable Tracking gagne une ligne avec le mapping, et le tableau des KPI une colonne. Quand la correspondance ne change aucun verdict, une ligne le dit et rien n'est montré deux fois.
- **Avec un catalogue extrait :** un bandeau dit qu'`area-core catalog` l'a écrit, et compte ce qu'il n'a pas pu lire.
- **Avec un inventaire :** un bandeau présente le score comme indicatif (« Score indicatif ») et nomme le modèle de l'agent, repris dans la ligne d'en-tête. Un diagnostic écrit avant la 0.7.0 est indicatif lui aussi, son modèle « non nommé ». Sans inventaire, la page n'a ni l'un ni l'autre.
- **Comment elle est faite :** CSS en ligne, clair et sombre, sans script ni ressource externe. Chaque texte du diagnostic est échappé.
- **Ses entrées :** le diagnostic est d'abord validé contre son schéma. L'inventaire (`--inventory`, par défaut `.area/audit/inventory.json` quand il existe) donne les divergences et le nom de l'app.
- **La langue :** `--lang` fixe la langue de la page, `en` ou `fr` : ses libellés, et chaque raison et constat qu'area-core écrit. Sans elle, la page garde la langue de celle qu'elle remplace : rendre un audit de nouveau ne change pas sa langue. Une première page est en anglais. Les textes des autres (l'audit, le propriétaire, le validateur d'AREA) sont rendus tels quels.

La page ne se modifie jamais à la main : on change le diagnostic et on la rend de nouveau.

## `mcp`

```bash
npx area-core mcp
```

Lance le serveur MCP en lecture seule, sur stdio. Voir [mcp.md](mcp.md).

## En CI

`check` fait échouer le build sur une erreur. `check legacy-closure` a besoin de tout l'historique git :

```yaml
# .github/workflows/tracking.yml
name: Tracking
on: pull_request
jobs:
  area:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0 # check legacy-closure reads the history of .area/legacy.yaml
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      - run: npm ci
      - run: npx area-core catalog --check # quand l'app commite un catalogue extrait par area-core
      - run: npx area-core check
      - run: npx area-core score
```

Régénérez le catalogue d'events avant `check` si la CI ne le commite pas, pour que le contrôle lise le code de la PR.

## En bibliothèque

Les mêmes contrôles tournent sur des données que vous avez déjà chargées :

```ts
import { checkNames, checkPlan, mapCatalog, score } from '@igniters/area-core';

const named = checkNames(catalog, legacy);
const mapping = mapCatalog(catalog, legacy);
const findings = [...named.findings, ...mapping.findings, ...checkPlan(mapping, named.events, plan)];
const diagnostic = score({ mapping, named: named.events, plan, findings });
```

Les types de chaque fichier sont exportés aussi (`Plan`, `Catalog`, `Inventory`, `Diagnostic`…).
