/**
 * The texts area-core writes in a diagnostic (reasons, findings), each with its French. The
 * diagnostic holds the English text only: `report --lang fr` finds the message a text comes from
 * and renders its French, so any diagnostic can be read in both languages. A text no message
 * matches was written by the audit or the owner, or by a schema validator: it is shown as written.
 *
 * In `fr`, `{x|tr}` is itself a message and must be one, or the whole text stays as written;
 * `{x|try}` is translated when it is one.
 */

interface Message {
  readonly en: string;
  readonly fr: string;
}

export const MESSAGES = {
  // AREA's own texts, from the registry (English only there). The French is the spec's. Texts of
  // earlier versions stay, so that reports of older diagnostics are translated too.
  question_activation: { en: 'Do new users reach the moment where the app proves its value?', fr: "Les nouveaux utilisateurs atteignent-ils le moment où l'app prouve sa valeur ?" },
  question_retention: { en: 'Do they come back to do what the app is for?', fr: "Reviennent-ils faire ce pour quoi l'app existe ?" },
  question_engagement: { en: 'When they are here, do they use the app for its core purpose?', fr: "Quand ils sont là, utilisent-ils l'app pour ce qu'elle sait faire de mieux ?" },
  question_advocacy: { en: 'Are they willing to recommend it?', fr: 'Sont-ils prêts à la recommander ?' },
  volume_activation: { en: 'Number of activated users in the cohort.', fr: "Le nombre d'utilisateurs activés de la cohorte." },
  volume_retention: { en: 'Number of retained users at each reading point.', fr: "Le nombre d'utilisateurs retenus à chaque point de lecture." },
  volume_engagement: { en: 'Number of users who completed the core action in the period.', fr: "Le nombre d'utilisateurs qui ont réalisé l'action cœur dans la période." },
  volume_advocacy: { en: 'Number of users who expressed an intent in the period.', fr: "Le nombre d'utilisateurs qui ont exprimé une intention dans la période." },
  volume_recommendation: { en: 'Number of activated users of the cohort who started sharing the app in the window.', fr: "Le nombre d'utilisateurs activés de la cohorte qui ont commencé à partager l'app dans la fenêtre." },
  condition_steps: { en: 'The onboarding has several steps.', fr: "L'onboarding a plusieurs étapes." },
  condition_links: { en: 'The app has referral links.', fr: "L'app a des liens de parrainage." },
  condition_code: { en: 'The app has a referral code or link.', fr: "L'app a un code ou un lien de parrainage." },
  mechanic_consent: { en: 'consent required', fr: 'consentement requis' },
  mechanic_onboarding: { en: 'onboarding', fr: 'onboarding' },
  mechanic_permissions: { en: 'permissions', fr: 'autorisations' },
  mechanic_navigation: { en: 'navigation', fr: 'navigation' },
  mechanic_features: { en: 'features beyond the core action', fr: "features distinctes de l'action cœur" },
  mechanic_notifications: { en: 'notifications', fr: 'notifications' },
  mechanic_deep_links: { en: 'incoming links', fr: 'liens entrants' },
  mechanic_satisfaction: { en: 'satisfaction question', fr: 'question de satisfaction' },
  mechanic_nps: { en: 'nps', fr: 'NPS' },
  mechanic_review: { en: 'review prompt', fr: 'demande de note' },
  mechanic_referral: { en: 'invitation or referral', fr: 'invitation ou parrainage' },
  mechanic_app_sharing: { en: 'app sharing, invitation or referral', fr: "partage de l'app, invitation ou parrainage" },
  mechanic_sharing: { en: 'content sharing', fr: 'partage de contenu' },
  mechanic_co_creation: { en: 'co-creation', fr: 'co-création' },
  mechanic_rewards: { en: 'rewards', fr: 'récompenses' },

  // Glue between messages.
  enumerated: { en: '{first}, {rest}', fr: '{first|tr}, {rest|tr}' },
  about: { en: '{subject}: {message}', fr: '{subject|try} : {message|tr}' },

  // Events (score).
  mechanic_absent: { en: 'the app has no {mechanic} mechanic', fr: "l'app n'a pas la mécanique « {mechanic|try} »" },
  no_app_sharing: {
    en: 'the app does not let users share it, which AREA expects of every app: a "Share the app" button that sends the link to the store page is enough',
    fr: "l'app ne permet pas de la partager, ce qu'AREA attend de toutes les apps : un bouton « Partager l'app » qui envoie le lien de la fiche du store suffit",
  },
  mechanic_unknown: {
    en: 'not known whether the app has the {mechanic} mechanic: the plan does not say, and neither the events nor the code show it',
    fr: "on ne sait pas si l'app a la mécanique « {mechanic|try} » : le plan ne le dit pas, et ni les events ni le code ne la montrent",
  },
  consent_unknown: { en: 'not known whether consent is required: only the plan can say', fr: 'on ne sait pas si le consentement est requis : seul le plan peut le dire' },
  skipped: { en: 'skipped in the plan: {why}', fr: 'écarté dans le plan : {why}' },
  not_followed: {
    en: 'the app has the {mechanic} mechanic, and its owner chose not to follow it: {why}',
    fr: "l'app a la mécanique « {mechanic|try} », et son propriétaire a choisi de ne pas la suivre : {why}",
  },
  not_expected: { en: 'not expected', fr: 'non attendu' },
  core_not_sent: { en: 'a core event the app does not send', fr: "un event du socle que l'app n'envoie pas" },
  mechanic_not_sent: { en: 'required by the {mechanic} mechanic, not sent', fr: 'exigé par la mécanique {mechanic}, non envoyé' },
  mechanic_not_sent_seen: { en: 'required by the {mechanic} mechanic, seen in the code at {where}, not sent', fr: 'exigé par la mécanique {mechanic}, vue dans le code ({where}), non envoyé' },
  defined_not_sent: { en: '{event} is defined but no code sends it', fr: "{event} est défini, mais aucun code ne l'envoie" },
  issue: { en: '{kind} at {where}', fr: '{kind|tr} ({where})' },
  issue_note: { en: '{kind} at {where}: {note}', fr: '{kind|tr} ({where}) : {note}' },
  kind_before_outcome: { en: 'fires before outcome', fr: 'part avant le résultat' },
  kind_non_user: { en: 'fires on non user path', fr: "part sans action de l'utilisateur" },
  kind_cancel: { en: 'cancel on dismiss', fr: 'annulation envoyée sur une simple fermeture' },
  kind_duplicate: { en: 'duplicate', fr: 'doublon' },
  kind_value: { en: 'wrong property value', fr: 'mauvaise valeur de propriété' },
  kind_other: { en: 'other', fr: 'autre défaut' },
  properties_missing: { en: 'required properties missing: {names}', fr: 'propriétés requises absentes : {names}' },
  surfaces_missing: { en: 'not sent from {gaps} of {total} surfaces: {files}', fr: 'non envoyé depuis {gaps} surface(s) sur {total} : {files}' },

  // Foundations (score).
  not_observed: { en: 'not observed: {what}', fr: 'non observé : {what|tr}' },
  no_inventory: { en: 'no inventory: run the area-audit skill', fr: "pas d'inventaire : lancez le skill area-audit" },
  identity_email: { en: 'the user is identified by an email', fr: "l'utilisateur est identifié par un email" },
  identity_email_unknown: { en: 'whether an email serves as identifier', fr: "si un email sert d'identifiant" },
  identity_auth: { en: 'the user id does not come from the authentication system', fr: "l'identifiant utilisateur ne vient pas du système d'authentification" },
  identity_auth_unknown: { en: 'where the user id comes from', fr: "d'où vient l'identifiant utilisateur" },
  identity_link: { en: 'a changed identifier is not linked to the previous one', fr: "un identifiant qui change n'est pas relié au précédent" },
  identity_reset: { en: 'the identity is not reset on sign-out', fr: "l'identité n'est pas réinitialisée à la déconnexion" },
  common_unknown: { en: 'the common properties', fr: 'les propriétés communes' },
  common_unset: { en: '{property} is not set on events', fr: "{property} n'est pas renseignée sur les events" },
  common_stale: { en: '{property} is never updated when the state changes', fr: "{property} n'est jamais mise à jour quand l'état change" },
  consent_required_unknown: { en: 'whether consent is required', fr: 'si le consentement est requis' },
  consent_gate_unknown: { en: 'the consent gate', fr: 'la barrière de consentement' },
  consent_open: { en: 'the consent gate is open by default', fr: 'la barrière de consentement est ouverte par défaut' },
  consent_queued: { en: 'events before consent are queued; they must be dropped', fr: "les events d'avant le consentement sont mis en attente ; ils doivent être jetés" },
  consent_bypass: { en: 'sends before consent ({kind}) at {file}', fr: 'envoie avant le consentement ({kind|try}) : {file}' },
  bypass_sdk: { en: 'direct sdk call', fr: 'appel direct au SDK' },
  bypass_init: { en: 'emits at init', fr: "envoi à l'initialisation" },
  bypass_property: { en: 'property before consent', fr: 'propriété posée avant le consentement' },
  bypass_third_party: { en: 'third party sdk', fr: 'SDK tiers' },
  test_separation: {
    en: 'test builds and production data are not separated (no environment property or project per environment)',
    fr: 'les données de test et de production ne sont pas séparées (ni propriété environment, ni projet par environnement)',
  },
  test_separation_unknown: { en: 'how test data is separated', fr: 'comment les données de test sont séparées' },
  test_build_time: { en: 'the environment is set at build time: a TestFlight build sends as production', fr: "l'environnement est fixé à la compilation : une build TestFlight envoie en production" },
  test_build_time_unknown: { en: 'how the environment is detected', fr: "comment l'environnement est détecté" },
  test_internal: { en: 'the team is not flagged with is_internal', fr: "l'équipe n'est pas marquée avec is_internal" },
  test_internal_unknown: { en: 'whether the team is flagged with is_internal', fr: "si l'équipe est marquée avec is_internal" },

  // KPIs (score).
  kpi_no_mechanic: { en: 'the app has none of these mechanics: {mechanics}', fr: "l'app n'a aucune de ces mécaniques : {mechanics}" },
  kpi_unknown_mechanic: { en: 'not known whether the app has one of these mechanics: {mechanics}', fr: "on ne sait pas si l'app a une de ces mécaniques : {mechanics}" },
  kpi_not_sent: { en: '{event} is not sent', fr: "{event} n'est pas envoyé" },
  kpi_no_aha: { en: 'no plan: the aha moment and its aha_version are not written down', fr: "pas de plan : l'aha moment et son aha_version ne sont écrits nulle part" },
  kpi_no_core: { en: 'no plan: the core action is not written down', fr: "pas de plan : l'action cœur n'est écrite nulle part" },
  kpi_property: { en: '{event} does not carry {property}', fr: '{event} ne porte pas {property}' },
  kpi_foundation_incomplete: { en: 'Foundations: {name} incomplete', fr: 'Fondation « {name|tr} » incomplète' },
  kpi_foundation_missing: { en: 'Foundations: {name} missing', fr: 'Fondation « {name|tr} » absente' },
  foundation_identity: { en: 'identity', fr: 'identité' },
  foundation_common: { en: 'common properties', fr: 'propriétés communes' },
  foundation_consent: { en: 'consent', fr: 'consentement' },
  foundation_test: { en: 'test data', fr: 'données de test' },

  // check names.
  name_duplicate: { en: '"{name}" appears twice in the catalog', fr: '« {name} » apparaît deux fois dans le catalogue' },
  name_advice: {
    en: '{issue}. If the app already sent it when it adopted AREA, list it in .area/legacy.yaml: "as: <AREA event>" when it fills one, "own: true" when it fills none. If it is new, rename it.',
    fr: "{issue|tr}. Si l'app l'envoyait déjà en adoptant AREA, inscrivez-le dans .area/legacy.yaml : « as: <event AREA> » s'il en remplit un, « own: true » s'il n'en remplit aucun. S'il est nouveau, renommez-le.",
  },
  property_advice: {
    en: '{issue}. If the app already sent this event when it adopted AREA, list the event in .area/legacy.yaml: "as: <AREA event>" when it fills one, "own: true" when it fills none. If the property is new, rename it.',
    fr: "{issue|tr}. Si l'app envoyait déjà cet event en adoptant AREA, inscrivez l'event dans .area/legacy.yaml : « as: <event AREA> » s'il en remplit un, « own: true » s'il n'en remplit aucun. Si la propriété est nouvelle, renommez-la.",
  },
  // Before 0.8.0.
  name_advice_before: {
    en: '{issue}. Rename it, or list it in .area/legacy.yaml if the app already sent it when it adopted AREA.',
    fr: "{issue|tr}. Renommez-le, ou inscrivez-le dans .area/legacy.yaml si l'app l'envoyait déjà en adoptant AREA.",
  },
  name_too_many: { en: '"{name}" has {count} properties, more than {max}', fr: '« {name} » a {count} propriétés, plus que {max}' },
  name_reserved: { en: '"{name}" is reserved by the analytics tools', fr: "« {name} » est réservé par les outils d'analytics" },
  name_prefix: { en: '"{name}" starts with the reserved prefix "{prefix}"', fr: '« {name} » commence par le préfixe réservé « {prefix} »' },
  name_pattern: { en: '"{name}" does not match {pattern} (lowercase snake_case)', fr: '« {name} » ne suit pas {pattern} (snake_case en minuscules)' },
  name_length: { en: '"{name}" has {count} characters, more than {max}', fr: '« {name} » a {count} caractères, plus que {max}' },
  name_length_event: { en: '"{name}" has {count} characters, more than {max} for an event property', fr: "« {name} » a {count} caractères, plus que {max} pour une propriété d'event" },
  name_length_user: { en: '"{name}" has {count} characters, more than {max} for a user property', fr: '« {name} » a {count} caractères, plus que {max} pour une propriété utilisateur' },
  name_grammar: { en: '"{name}" does not end with an object then a verb of the vocabulary ({verbs})', fr: '« {name} » ne se termine pas par un objet puis un verbe du vocabulaire ({verbs})' },
  name_grammar_group: {
    en: '{count} event names do not end with an object then a verb of the vocabulary ({verbs}). List each one the app already sent when it adopted AREA in .area/legacy.yaml: "as: <AREA event>" when it fills one, "own: true" when it fills none. Rename the new ones:',
    fr: "{count} noms d'event ne se terminent pas par un objet puis un verbe du vocabulaire ({verbs}). Inscrivez dans .area/legacy.yaml ceux que l'app envoyait déjà en adoptant AREA : « as: <event AREA> » pour celui qui en remplit un, « own: true » pour celui qui n'en remplit aucun. Renommez les nouveaux :",
  },
  // Before 0.8.0.
  name_grammar_group_before: {
    en: '{count} event names do not end with an object then a verb of the vocabulary ({verbs}). Rename each one, or list it in .area/legacy.yaml if the app already sent it when it adopted AREA:',
    fr: "{count} noms d'event ne se terminent pas par un objet puis un verbe du vocabulaire ({verbs}). Renommez chacun, ou inscrivez-le dans .area/legacy.yaml si l'app l'envoyait déjà en adoptant AREA :",
  },
  name_boolean: { en: 'boolean "{name}" does not start with {prefixes}', fr: 'le booléen « {name} » ne commence pas par {prefixes|try}' },
  name_boolean_prefixes: { en: 'is_ or has_', fr: 'is_ ou has_' },
  value_length: { en: 'value "{value}" has {count} characters, more than {max}', fr: 'la valeur « {value} » a {count} caractères, plus que {max}' },

  // check plan.
  legacy_label: { en: '{event} (legacy, fills {area})', fr: '{event} (legacy, remplit {area})' },
  sent_as: { en: '{sent} (as {area})', fr: '{sent} (pour {area})' },
  property_missing: { en: 'required property {property} is missing', fr: 'la propriété requise {property} est absente' },
  property_optional: { en: '{sent} is required by AREA but optional in the code', fr: '{sent|try} est requise par AREA mais facultative dans le code' },
  property_type: { en: '{sent} is a {type}, AREA defines a {expected}', fr: '{sent|try} est de type {type}, AREA attend {expected}' },
  list_open_area: { en: '{sent} accepts any value; AREA closes it to {values}', fr: "{sent|try} accepte n'importe quelle valeur ; AREA la limite à {values}" },
  list_open_plan: { en: '{sent} accepts any value; the plan closes it to {values}', fr: "{sent|try} accepte n'importe quelle valeur ; le plan la limite à {values}" },
  value_outside: { en: '{sent} sends "{value}", outside AREA\'s list ({values})', fr: "{sent|try} envoie « {value} », hors de la liste d'AREA ({values})" },
  list_unwritten: { en: 'the plan writes no closed list for {property}', fr: "le plan n'écrit pas de liste fermée pour {property}" },
  list_differs: { en: "{sent} differs from the plan's list ({parts})", fr: '{sent|try} diffère de la liste du plan ({parts|tr})' },
  only_in_code: { en: 'in the code only: {values}', fr: 'dans le code seulement : {values}' },
  only_in_plan: { en: 'in the plan only: {values}', fr: 'dans le plan seulement : {values}' },
  no_plan: {
    en: "no tracking plan (.area/plan.yaml): the core action and the aha moment are unknown, and mechanics come from the audit's inventory or, without one, from the events the catalog defines",
    fr: "pas de plan de tracking (.area/plan.yaml) : l'action cœur et l'aha moment sont inconnus, et les mécaniques viennent de l'inventaire de l'audit ou, sans lui, des events que le catalogue définit",
  },
  area_version_differs: { en: 'the plan follows AREA {plan}; area-core checks against AREA {area}', fr: 'le plan suit AREA {plan} ; area-core vérifie avec AREA {area}' },
  unknown_mechanic: { en: 'the plan declares "{id}", which is not an AREA mechanic', fr: "le plan déclare « {id} », qui n'est pas une mécanique d'AREA" },
  invalid_skip: {
    en: 'the plan skips "{event}", which is not a conditional event of {id}; only an event with a condition can be skipped',
    fr: "le plan écarte « {event} », qui n'est pas un event conditionnel de {id} ; seul un event soumis à une condition peut être écarté",
  },
  mechanic_undeclared: { en: 'the plan does not say whether the app has the {id} mechanic', fr: "le plan ne dit pas si l'app a la mécanique {id}" },
  mechanic_undeclared_sent: { en: 'the plan does not say whether the app has the {id} mechanic (its events are sent)', fr: "le plan ne dit pas si l'app a la mécanique {id} (ses events sont envoyés)" },
  event_missing: { en: '{event} is not sent: {why}', fr: "{event} n'est pas envoyé : {why|tr}" },
  event_missing_condition: {
    en: '{event} is not sent: {why} (condition: {condition} Skip it in the plan if it does not hold.)',
    fr: "{event} n'est pas envoyé : {why|tr} (condition : {condition|try} Écartez-le dans le plan si elle n'est pas remplie.)",
  },
  why_core: { en: 'a core event', fr: 'un event du socle' },
  why_mechanic: { en: 'required by the {id} mechanic', fr: 'exigé par la mécanique {id}' },
  invalid_followed: {
    en: 'the plan sets followed: false on {id}: only {only} can be present and not followed. A mechanic the app has is owed its events',
    fr: 'le plan met followed: false sur {id} : seule {only} peut être présente et non suivie. Une mécanique que l\'app contient doit ses events',
  },
  // Before 0.8.0.
  absent_but_sent_before: { en: '{event} is sent, but {reason}: one of the two is wrong', fr: "{event} est envoyé, mais {reason|tr} : l'un des deux est faux" },
  absent_but_sent: {
    en: '{event} is sent, but the plan says the app has no {id} mechanic. If the app has it, set present: true in the plan; otherwise remove the event. Its properties are not checked until then.',
    fr: "{event} est envoyé, mais le plan dit que l'app n'a pas la mécanique {id}. Si l'app l'a, mettez present: true dans le plan ; sinon, retirez l'event. Ses propriétés ne sont pas contrôlées d'ici là.",
  },
  unfollowed_but_sent: {
    en: '{event} is sent, but the plan says the app does not follow its {id} mechanic. Remove followed: false from the plan, or remove the event. Its properties are not checked until then.',
    fr: "{event} est envoyé, mais le plan dit que l'app ne suit pas sa mécanique {id}. Retirez followed: false du plan, ou retirez l'event. Ses propriétés ne sont pas contrôlées d'ici là.",
  },
  app_event_undocumented: { en: "{event} is the app's own event, and the plan writes no question it answers", fr: "{event} est un event propre à l'app, et le plan n'écrit aucune question à laquelle il répond" },
  app_event_undocumented_group: {
    en: "{count} of the app's own events have no question written in the plan. Write the question each one answers, or remove the event:",
    fr: "{count} events propres à l'app n'ont aucune question écrite dans le plan. Écrivez la question à laquelle chacun répond, ou retirez l'event :",
  },
  app_event_not_sent: { en: 'the plan lists {event}, which the catalog does not define', fr: 'le plan liste {event}, que le catalogue ne définit pas' },

  // The legacy list: mapping, draft, closure.
  filled_twice: {
    en: '{area} is sent twice: as "{first}" and as "{second}". A legacy event replaces its AREA entry, the app does not send both.',
    fr: "{area} est envoyé deux fois : sous le nom « {first} » et sous le nom « {second} ». Un event legacy remplace son entrée AREA, l'app n'envoie pas les deux.",
  },
  legacy_not_sent: {
    en: '"{event}" is in the legacy list but not in the event catalog: the app no longer sends it, or the catalog misses it.',
    fr: "« {event} » est dans la liste legacy mais pas dans le catalogue d'events : l'app ne l'envoie plus, ou le catalogue l'a manqué.",
  },
  proposed: { en: 'In {file}, {status}: {message}', fr: 'Dans {file}, {status|tr} : {message|tr}' },
  status_draft: { en: 'not yet validated', fr: 'pas encore validée' },
  status_projected: { en: 'projected', fr: 'projetée' },
  rename_rule: {
    en: 'AREA allows an addition after adopted_at only as the old name of an entry it renamed; it does not publish its renames as data yet, so check this one by hand',
    fr: "Après adopted_at, AREA n'accepte un ajout que s'il est l'ancien nom d'une entrée qu'elle a renommée ; elle ne publie pas encore ses renommages en données, donc vérifiez celui-ci à la main",
  },
  closure_area_version: { en: 'area_version changed from {before} to {now}: it records the version of adoption and never changes', fr: "area_version est passé de {before} à {now} : il note la version d'adoption et ne change jamais" },
  closure_adopted_at: { en: 'adopted_at changed from {before} to {now}: the list closed on {before2}', fr: 'adopted_at est passé de {before} à {now} : la liste a fermé le {before2}' },
  closure_value_added: { en: 'value "{value}" of {subject} was added after {date}. {rule}.', fr: 'la valeur « {value} » de {subject} a été ajoutée après le {date}. {rule|tr}.' },
  closure_added: { en: '{subject} was added after {date}. {rule}.', fr: '{subject} a été ajouté après le {date}. {rule|tr}.' },
  closure_target: { en: '{subject} now fills {now} instead of {before}. {rule}.', fr: '{subject} remplit maintenant {now} au lieu de {before}. {rule|tr}.' },
  closure_now_own: { en: "{subject} is now marked as the app's own event, and no longer fills {before}. {rule}.", fr: "{subject} est maintenant marqué comme propre à l'app, et ne remplit plus {before}. {rule|tr}." },
  closure_now_fills: { en: "{subject} now fills {now}; it was marked as the app's own event. {rule}.", fr: "{subject} remplit maintenant {now} ; il était marqué comme propre à l'app. {rule|tr}." },
  closure_own_batch: {
    en: 'own events added after {date}: {events}. A list closed before AREA 0.5.0 could not hold them, so AREA lets it add them once, if the app already sent them before that date: check it in the history of the code',
    fr: "events propres à l'app ajoutés après le {date} : {events}. Une liste fermée avant AREA 0.5.0 ne pouvait pas les contenir : AREA permet de les ajouter une fois, si l'app les envoyait déjà avant cette date. Vérifiez-le dans l'historique du code",
  },
  closure_own_again: {
    en: '{subject} was added as an own event after the list had already added its own events. AREA allows that addition once, so check this one by hand',
    fr: "{subject} a été ajouté comme event propre à l'app alors que la liste avait déjà ajouté les siens. AREA ne permet cet ajout qu'une fois, donc vérifiez celui-ci à la main",
  },
  closure_own_closed: {
    en: '{subject} was added as an own event after {date}. The list is closed: an event the app did not send at adoption follows the names of AREA. Remove the line, and rename the event',
    fr: "{subject} a été ajouté comme event propre à l'app après le {date}. La liste est fermée : un event que l'app n'envoyait pas à l'adoption suit les noms d'AREA. Retirez la ligne, et renommez l'event",
  },
  closure_value_target: { en: 'value "{value}" of {subject} now maps to "{now}" instead of "{before}". {rule}.', fr: 'la valeur « {value} » de {subject} correspond maintenant à « {now} » au lieu de « {before} ». {rule|tr}.' },
  closure_value_removed: { en: 'value "{value}" of {subject} was removed from the list', fr: 'la valeur « {value} » de {subject} a été retirée de la liste' },
  closure_property_removed: { en: '{subject} was removed from the list', fr: '{subject} a été retirée de la liste' },
  closure_event_removed: { en: '{event} was removed from the list: the app no longer sends it, or now sends its AREA name', fr: "{event} a été retiré de la liste : l'app ne l'envoie plus, ou envoie maintenant son nom AREA" },
  closure_no_git: { en: '{root} is not a git repository: the closure of {file} cannot be proven', fr: "{root} n'est pas un dépôt git : la fermeture de {file} ne peut pas être prouvée" },
  closure_shallow: {
    en: 'the clone is shallow: the history of {file} is incomplete. Fetch the whole history (in CI, actions/checkout with fetch-depth: 0).',
    fr: "le clone est superficiel : l'historique de {file} est incomplet. Récupérez tout l'historique (en CI, actions/checkout avec fetch-depth: 0).",
  },
  closure_uncommitted: { en: '{file} closed on {date} and is not in the history: commit it', fr: "{file} a fermé le {date} et n'est pas dans l'historique : commitez-le" },
  closure_to_commit: { en: '{file} is not committed yet: commit it before it closes on {date}', fr: "{file} n'est pas encore commité : commitez-le avant qu'il ferme le {date}" },
  closure_late: { en: '{file} was first committed on {date}, after it closed on {adopted}: that first commit is the reference', fr: '{file} a été commité pour la première fois le {date}, après sa fermeture le {adopted} : ce premier commit sert de référence' },

  // Files, scan, versions.
  unparsed: { en: '{file} cannot be parsed: {error}', fr: '{file} est illisible : {error}' },
  not_found: { en: '{file} does not exist', fr: "{file} n'existe pas" },
  sdk_outside: { en: '{where} imports {package} outside the analytics adapter: every event should go through one place', fr: "{where} importe {package} hors de l'adaptateur analytics : tous les events devraient passer par un seul endroit" },
  manual_screen: {
    en: "{where} sends a screen view by hand: screen_view is reserved by the analytics tools, and AREA's screen_viewed is sent from the navigation, in one place",
    fr: "{where} envoie une vue d'écran à la main : screen_view est réservé par les outils d'analytics, et le screen_viewed d'AREA part de la navigation, à un seul endroit",
  },
  versions_differ: {
    en: "area-core versions differ for this app: {parts}. The plugin's skills follow their own version and run the app's command line: align them, {fix}.",
    fr: "les versions d'area-core diffèrent pour cette app : {parts|tr}. Les skills du plugin suivent leur propre version et lancent la ligne de commande de l'app : alignez-les, {fix|tr}.",
  },
  version_cli: { en: 'this command line is {version}', fr: 'cette ligne de commande est en {version}' },
  version_plugin: { en: 'the area-core plugin is {version}', fr: 'le plugin area-core est en {version}' },
  version_pin: { en: 'package.json pins {package} {version}', fr: 'package.json épingle {package} {version}' },
  version_fix_pin: { en: 'run the version the app pins', fr: "lancez la version que l'app épingle" },
  version_fix_plugin: {
    en: "either pin the devDependency on the plugin's version ({spec}), or update the plugin (claude plugin update {id}) then pin the devDependency on the version it installs. A plugin disabled in Claude Code runs no skill: its version then does not matter",
    fr: "soit en épinglant la devDependency sur la version du plugin ({spec}), soit en mettant à jour le plugin (claude plugin update {id}) puis en épinglant la devDependency sur la version installée. Un plugin désactivé dans Claude Code ne lance aucun skill : sa version ne compte alors pas",
  },
} as const satisfies Record<string, Message>;

export type MessageKey = keyof typeof MESSAGES;
type ParamsOf<S extends string> = S extends `${string}{${infer P}}${infer Rest}` ? P | ParamsOf<Rest> : never;
type Args<K extends MessageKey> = [ParamsOf<(typeof MESSAGES)[K]['en']>] extends [never] ? [] : [params: Record<ParamsOf<(typeof MESSAGES)[K]['en']>, string | number>];

/** The English text of a message: what a diagnostic holds. */
export function say<K extends MessageKey>(key: K, ...args: Args<K>): string {
  const params = (args[0] ?? {}) as Record<string, string | number>;
  return MESSAGES[key].en.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name]));
}

/** French puts a non-breaking space before ":", ";", "?" and "»", and after "«". */
const spaced = (text: string) => text.replace(/ (?=[:;?»])/g, '\u00a0').replace(/« /g, '«\u00a0');

interface Pattern {
  readonly match: RegExp;
  readonly names: string[];
  /** Literal text and parameters of the French, in turn. */
  readonly fr: (string | { name: string; mode?: 'tr' | 'try' })[];
}

const patterns: Pattern[] = Object.values(MESSAGES as Record<string, Message>)
  .map(({ en, fr }) => ({ en, fr, literal: en.replace(/\{\w+\}/g, '').length }))
  // The most specific message wins: "{first}, {rest}" matches almost anything.
  .sort((a, b) => b.literal - a.literal)
  .map(({ en, fr }) => {
    const names = [...en.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!);
    const source = en
      .split(/\{\w+\}/)
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('([\\s\\S]+?)');
    const parts = fr.split(/(\{\w+(?:\|\w+)?\})/).map((part) => {
      const param = /^\{(\w+)(?:\|(tr|try))?\}$/.exec(part);
      return param ? { name: param[1]!, mode: param[2] as 'tr' | 'try' | undefined } : spaced(part);
    });
    return { match: new RegExp(`^${source}$`), names, fr: parts };
  });

/**
 * The French of a text area-core wrote; undefined when no message matches it. Several messages
 * joined by "; ", or one said about an event ("app_opened: …"), are taken apart first: otherwise
 * the last parameter of the first message would swallow the others, left in English.
 */
export function toFrench(text: string): string | undefined {
  return translate(text, new Map());
}

/** `seen`: the texts already tried. Without it, each "; " of a long note would double the time. */
function translate(text: string, seen: Map<string, string | undefined>): string | undefined {
  if (!seen.has(text)) seen.set(text, find(text, (part) => translate(part, seen)));
  return seen.get(text);
}

function find(text: string, toFrench: (part: string) => string | undefined): string | undefined {
  for (let i = text.indexOf('; '); i > 0; i = text.indexOf('; ', i + 1)) {
    const first = toFrench(text.slice(0, i));
    const rest = first && toFrench(text.slice(i + 2));
    if (rest) return `${first}\u00a0; ${rest}`;
  }
  const about = /^([\w.]+(?: \(legacy, fills \w+\))?): ([\s\S]+)$/.exec(text);
  const message = about && toFrench(about[2]!);
  if (message) return `${toFrench(about[1]!) ?? about[1]}\u00a0: ${message}`;
  candidates: for (const pattern of patterns) {
    const found = pattern.match.exec(text);
    if (!found) continue;
    let out = '';
    for (const part of pattern.fr) {
      if (typeof part === 'string') {
        out += part;
        continue;
      }
      const value = found[pattern.names.indexOf(part.name) + 1]!;
      const translated = part.mode ? toFrench(value) : value;
      if (translated === undefined && part.mode === 'tr') continue candidates;
      out += translated ?? value;
    }
    return out;
  }
  return undefined;
}
