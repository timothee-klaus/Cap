# Calendrier des échéances

Le calendrier de Cap présente les dates de l’espace existant : `Task.dueDate`, `Project.deadline` et le dernier `Interruption.checkDate` pour les tâches en pause ou bloquées. Les éléments sans date et les éléments annulés ou abandonnés sont exclus. Les éléments terminés peuvent être affichés avec une option dédiée. Les dates se synchronisent par le parcours Sheets habituel ; aucun nouveau format de stockage ni accès Google n’est nécessaire.

La vue Mois commence le lundi et utilise toute la largeur disponible. Les titres figurent dans les jours sur ordinateur ; sur mobile, des repères indiquent les jours occupés. Cliquer sur un jour ou une échéance ouvre un panneau animé avec ses éléments et l’action d’ajout d’une tâche. Sur ordinateur, il occupe une troisième colonne ; sur mobile, il apparaît sous la grille. Sa hauteur ne dépasse jamais celle du calendrier, et les éléments supplémentaires défilent à l’intérieur. Le panneau se ferme avec son bouton ou Échap lorsqu’il contient le focus. La vue Agenda regroupe les échéances du mois par date. Les retards restent accessibles même lorsqu’ils sont antérieurs au mois affiché. Depuis le panneau, cliquer sur une tâche ouvre son détail et cliquer sur un projet ouvre sa page. Une nouvelle tâche reprend la date sélectionnée. Le bouton Aujourd’hui ramène au mois et au jour courants.

Les flèches du clavier changent le jour, Début/Fin parcourent la semaine et Page précédente/Page suivante changent le mois. Les calculs utilisent des dates locales sans conversion UTC, avec limitation au dernier jour valide lors d’un changement de mois.

## Références examinées

- [Fantastical, vues de calendrier](https://flexibits.com/blog/2022/07/hows-the-view-from-here-getting-the-most-out-of-fantasticals-calendar-views/) : capture officielle de la vue Mois, grille avec événements et liste de détails, retour à aujourd’hui.
- [Fantastical iOS](https://flexibits.com/fantastical-ios/help/calendar-views) : repères d’occupation dans le mois et liste liée au jour sélectionné.
- [Event Calendar, Shadcn Studio sur 21st.dev](https://21st.dev/@clevision/components/shadcn-studio-event-calendar-01) : aperçu d’un calendrier applicatif et commandes de changement de vue. Aucun code copié ni dépendance ajoutée.

Les skills `frontend-design` et `ui-ux-pro-max` ont servi à examiner la hiérarchie, le clavier et les cibles tactiles. Les suggestions automatiques de palette et de landing page ne correspondaient pas au produit : la police Manrope, les surfaces vitrées et les couleurs de Cap sont conservées. Les repères de type utilisent le vert existant, le safran et le mauve.
