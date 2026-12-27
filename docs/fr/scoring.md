# Comment le score est décidé

🇬🇧 [Read in English](../scoring.md) · 🇫🇷 Français

`area-core score` applique les règles d'AREA au catalogue d'events et au plan, et à l'inventaire de l'audit quand il y en a un. Chaque règle ci-dessous est dans [`src/score.ts`](../../src/score.ts) et couverte par des tests. Aucun verdict ne dépend d'un LLM. Le score est entièrement public : rien n'est réservé à un autre produit.

## 1. Quelles mécaniques l'app contient

Pour chaque mécanique d'AREA (onboarding, autorisations, notifications, parrainage…), la présence vient de la première source qui répond :

1. **Le plan** (`mechanics.<id>.present`) : ce que l'app contient, tel qu'écrit avec son propriétaire.
2. **L'inventaire de l'audit** : ce que montre le code, avec des preuves.
3. **Le catalogue** : la mécanique est déduite présente quand l'un de ses events est défini.
4. **Le code** : un appel en prouve trois. L'app demande une autorisation (`permissions`), traite une notification (`notifications`) ou demande un avis sur le store (`review_prompt`). Le fichier et la ligne sont enregistrés comme preuve.

Quand aucune ne répond, la mécanique est **non connue** (`present: null`), ce qui ne veut pas dire absente. Ses events restent hors du score, le diagnostic liste `mechanics` sous `unchecked`, et `score` nomme les mécaniques à trancher dans le plan.

`consent` est un cas à part : il veut dire que la réglementation exige un consentement, et aucun code ne le montre. Seul le plan peut dire qu'il n'est pas requis.

Chaque diagnostic enregistre quelle source a répondu pour chaque mécanique (`mechanics[].source`).

## 2. Quels events sont attendus

| Event | Attendu quand |
| --- | --- |
| Le socle : `app_opened`, `aha_moment_reached`, `core_action_completed` | Toujours. |
| `analytics_consent_granted` | La mécanique `consent` est présente, c'est-à-dire que la réglementation exige un consentement. |
| `invite_shared` | L'app permet de la partager, ou on sait qu'elle ne le permet pas : AREA l'attend de toutes les apps. |
| `feature_used` | La mécanique `features` est présente, sauf si le plan dit que le propriétaire ne suit pas les features de l'app (`followed: false`). |
| Les autres events d'une mécanique | La mécanique est présente, sauf si le plan écarte l'un de ses events à condition, avec sa raison. |

Un event qui n'est pas attendu est `not_applicable`, et sort du score. L'event d'une mécanique non connue aussi ; sa raison le dit.

## 3. Le verdict de chaque event attendu

L'app remplit un event AREA soit sous son nom AREA, soit par un event legacy. Un event legacy compte comme l'event AREA qu'il remplit, avec ses propriétés et ses valeurs traduites. Un event listé avec `own: true` n'en remplit aucun, et ne change aucun verdict. La première règle qui s'applique donne le verdict :

| Verdict | Quand | Compte comme |
| --- | --- | --- |
| `missing` | Aucun event ne le remplit, ou l'inventaire dit qu'aucun code ne l'envoie (`sent: false`). C'est aussi le cas d'`invite_shared` quand le plan ou l'inventaire dit que l'app ne permet pas de la partager. | un manque |
| `wrong` | Une valeur hors de la liste fermée d'AREA, une propriété du mauvais type, ou un problème sémantique relevé par l'audit (il part avant le résultat, une annulation envoyée à la simple fermeture, un doublon…). Un `aha_moment_reached` répété n'en est pas un : les KPI ne lisent que le premier. | un manque |
| `incomplete` | Une propriété requise manque. | un manque |
| `coverage_gap` | L'audit a trouvé des surfaces de l'action qui ne l'envoient pas. Les chemins que l'utilisateur ne déclenche pas, comme une synchronisation en arrière-plan, sont laissés de côté. | un manque |
| `correct` | Aucun des cas ci-dessus. | correct |

Le **Minimum Viable Tracking** est le nombre d'events attendus `correct` sur l'ensemble des events attendus. La commande et la page donnent le total avec son détail, le nombre d'events de chaque autre verdict, parce que le travail diffère : un event manquant est à écrire, un event incomplet n'a pas une propriété. Une app qui ne permet pas de la partager perd un point : `invite_shared` est `missing`, et la raison dit que c'est la feature elle-même qu'il faut ajouter. C'est la seule mécanique qui compte quand elle est absente. Quand on ne sait pas si l'app l'a, `invite_shared` reste hors du score, comme les events de toute mécanique non connue.

## 4. Les Fondations

Elles viennent de l'inventaire de l'audit. Un champ laissé à `null` n'a pas été observé, et n'est jamais lu comme manquant.

| Fondation | `missing` | `incomplete` |
| --- | --- | --- |
| Identité | — | L'utilisateur est identifié par un email ; l'identifiant ne vient pas du système d'authentification ; un identifiant qui change n'est pas relié au précédent ; pas de réinitialisation à la déconnexion. Une app sans compte n'est jugée que sur l'email. |
| Propriétés communes | Aucune de `app_version`, `platform`, `environment` n'est définie. | L'une d'elles manque (`environment` n'est pas attendue quand chaque environnement envoie vers son propre projet) ; `user_plan` (quand l'app a des paliers payants) ou `is_trial` (quand elle a un essai) manque ou n'est jamais mis à jour. |
| Consentement, quand il est requis | Aucune barrière de consentement. | La barrière est ouverte par défaut ; les events d'avant le consentement sont mis en file d'attente au lieu d'être jetés ; un chemin envoie avant le consentement. |
| Données de test | Ni environnement séparé, ni détection à l'exécution. | Pas de propriété `environment` ni de projet séparé ; l'environnement est fixé à la compilation, donc une build TestFlight envoie comme la production ; l'équipe n'est pas marquée avec `is_internal`. |

Chaque Fondation est `met`, `incomplete`, `missing` ou `unchecked`. Sans inventaire, les quatre sont `unchecked`.

Le consentement n'est `met` que dans deux cas : le plan dit qu'il n'est pas requis, ou la barrière de l'app tient. Quand le plan ne le dit pas et que l'app n'a pas de barrière, il est `unchecked`. Une barrière que l'app a est jugée même si le plan ne dit rien.

## 5. Le verdict de chaque KPI

AREA donne à chaque KPI ses entrées, ses propriétés requises, et parfois les mécaniques dont il a besoin. area-core tire le verdict d'un KPI du premier cas qui s'applique :

1. **Les mécaniques.** Si le KPI a besoin de mécaniques et que l'app n'en a aucune, le KPI est `not_applicable`. De même quand le propriétaire a choisi de ne pas suivre les features que l'app contient. Pour le KPI de référence d'un pilier, il est plutôt `not_measurable` : l'Advocacy demande que l'app permette de la partager (la mécanique `referral`). AREA l'attend dans toutes les apps, et la raison dit ce qui suffit : un bouton « Partager l'app » qui envoie le lien de la fiche du store. Quand on ne sait pas si l'app les a, le verdict est le même et la raison le dit.
2. **Les entrées.** Une entrée qui vient d'une mécanique que l'app n'a pas est une alternative, pas une exigence. Aucun KPI d'AREA 0.5.0 n'en a. Si une entrée dont le KPI a besoin est écartée dans le plan, le KPI est `not_applicable`.
3. **`not_measurable`.** Une entrée dont le KPI a besoin est `missing`.
4. **`partial`.** Au moins une de ces conditions est vraie, et le diagnostic liste chacune de celles qui le sont :
   - il n'y a pas de plan : l'event part, mais l'aha moment ou l'action cœur qu'il représente n'est écrit nulle part ;
   - un event que lit le KPI n'a pas une propriété dont le KPI a besoin, ou y envoie une mauvaise valeur. Un event dont une propriété manque ou est fausse ne fait passer en `partial` que les KPI qui ont besoin de cette propriété ;
   - un event que lit le KPI part au mauvais moment, ou pas depuis toutes les surfaces, même si son verdict est `incomplete` pour une autre raison ;
   - une Fondation est `incomplete` ou `missing`.
5. **`measurable`.** Aucune des conditions ci-dessus n'est vraie.

Chaque KPI indique aussi le **volume** avec lequel il se lit, comme le demande AREA : un taux ne voyage jamais sans le nombre d'utilisateurs qu'il compte. Quand l'app n'a pas de compte, chaque KPI dit aussi qu'il compte des installations (`counts` dans le diagnostic), et son verdict n'en souffre pas : c'est la limite d'une telle app, pas un défaut de tracking.

## 6. Le score par pilier

Chaque pilier reçoit deux choses :

- le verdict de son **KPI de référence** : `activation_rate`, `core_retention`, `core_usage_rate` ou `recommendation_rate` ;
- le nombre de ses KPI mesurables, partiels, non mesurables et non applicables.

Aucun nombre unique ne fusionne les piliers. Un pilier qui ne peut pas être lu n'est pas compensé par un autre.

## 7. La projection

Une app qui tracke déjà envoie souvent les events qu'attend AREA sous ses propres noms. Tant qu'aucune liste legacy ne dit quel rôle joue chacun, ils comptent comme `missing`. Le skill `area-audit` propose cette liste dans `.area/legacy.draft.yaml`, et le propriétaire la valide ensuite avec `area-plan`. En attendant, `score` montre les deux :

- **Quand :** l'app a un `.area/legacy.draft.yaml` et pas de `.area/legacy.yaml`, ou `--legacy <file>` nomme une liste.
- **Comment :** la liste passe d'abord par le validateur d'AREA ; une liste qu'il refuse donne un avertissement et aucune projection. Puis chaque règle ci-dessus s'applique une seconde fois, avec cette liste comme liste legacy. Le catalogue, le plan et l'inventaire restent les mêmes.
- **Ce qu'elle donne** (`projection` dans le diagnostic) : le Minimum Viable Tracking et le verdict de chaque pilier avec la liste, les KPI dont le verdict change, et les events AREA attendus qui manquent encore avec elle.
- **Ce qu'elle ne fait jamais :** remplacer les verdicts d'aujourd'hui. Le score, les events et les KPI du diagnostic restent ceux de l'app telle qu'elle est ; la projection se place à côté.

Un event mappé est jugé comme tout event legacy. Un event mappé vers `core_action_completed` qui n'envoie pas `core_action_type` rend `core_action_completed` `incomplete`, et la projection le dit avant que le propriétaire ait rien validé. Aucun verdict de KPI ne change : aucun ne se calcule avec cette propriété.

## Le score d'un audit est indicatif

Les règles ci-dessus tournent sans modèle, à partir de fichiers. Sans inventaire, elles ne lisent que le catalogue et le plan : le score est déterministe, et rien de plus n'est dit. Avec un inventaire, elles lisent aussi ce qu'un agent de code a vu dans le code : les surfaces, la sémantique, les Fondations. Leurs verdicts dépendent alors de cette lecture, et le score est **indicatif**, quel que soit le modèle :

- le bloc `agent` du diagnostic nomme le modèle que nomme l'inventaire (`agent.model`), ou `null` ;
- `score` et la page présentent le score comme indicatif, et nomment le modèle.

Le modèle ne change jamais un verdict.

## Ce que veut dire `unchecked`

| Listé | Parce que | Alors |
| --- | --- | --- |
| `plan` | Il n'y a pas de `.area/plan.yaml`. | Les mécaniques viennent des autres sources du §1, et les définitions de l'action cœur et de l'aha moment sont inconnues. |
| `mechanics` | Aucune source ne dit si l'app a certaines d'entre elles. | Leurs events restent hors du score, qui ne peut être qu'incomplet. |
| `foundations`, `surfaces`, `semantics` | Aucun inventaire n'a été donné. | Les verdicts ci-dessus ne valent que pour ce que montrent le catalogue et le plan. |

Lancez le skill `area-audit` pour tous les contrôler.
