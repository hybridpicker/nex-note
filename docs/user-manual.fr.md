# Manuel utilisateur nex-note

Mis a jour le 2027-01-02. Ce manuel decrit les fonctions utilisateur actuellement disponibles dans nex-note. Les raccourcis clavier et souris sont documentes separement dans [keyboard-shortcuts.md](./keyboard-shortcuts.md).

Langues: [Deutsch](./user-manual.md), [English](./user-manual.en.md), [Français](./user-manual.fr.md), [Español](./user-manual.es.md), [中文](./user-manual.zh.md).

## Definition

nex-note est un editeur MusicXML concu pour des flux proches de MuseScore. Vous pouvez importer une partition, modifier la notation dans le navigateur, demander des changements a l'assistant AI, ecouter le resultat et exporter en MXL, ABC, pack de pratique ou projet nex-note.

## Demarrage et fichiers

| Fonction | Description |
| --- | --- |
| Nouvelle partition | Cree une partition vide. |
| Choisir un modele | Ouvre le dialogue avec instruments, modeles et metadonnees. |
| Ouvrir un fichier | Importe un fichier local. |
| Glisser-deposer | Charge un fichier dans la zone d'import. |
| Fichiers recents | Rouvre les derniers fichiers importes. |
| Bibliotheque | Ouvre les partitions stockees localement. |

Formats pris en charge: `.musicxml`, `.xml`, `.mxl`, `.abc`, `.pdf`, `.mscz` et `.mscx`, fichiers GuitarPro (`.gp`, `.gp3`, `.gp4`, `.gp5`, `.gp6`, `.gpx`, `.gtp`), Capella (`.cap`, `.capx`), Power Tab (`.ptb`), MEI, Overture (`.ove`) et projets `.nxn`. L'import PDF necessite Audiveris; un PDF de plusieurs pages est lu en entier, et en cas d'echec la premiere page est importee avec un avertissement. Les pages sans portees, comme une page de titre, sont ignorees et nommees dans l'avertissement. Les fichiers Sibelius, Finale et Dorico doivent d'abord etre exportes en MusicXML. Les imports MSCZ/GuitarPro et plusieurs exports avancés utilisent MuseScore CLI.

## Nouvelle partition

Le dialogue de creation contient trois onglets:

| Zone | Fonctions |
| --- | --- |
| Instruments | Rechercher, filtrer par famille, ajouter, supprimer et reordonner. |
| Modeles | Demarrer avec des ensembles predefinis. |
| Informations | Titre, sous-titre, compositeur, auteur des paroles, copyright, tonalite, mesure et unite de pulsation. |

L'ordre des instruments devient l'ordre des portees.

Sans la souris: tapez un nom et `Enter`, une fois par instrument. `Enter` dans le champ vide passe au titre, `Tab` va de champ en champ, `Cmd/Ctrl+Enter` cree la partition. Dans la fenetre des instruments d'une partition ouverte, les fleches choisissent une ligne, `Enter` la remplace, un nom tape ajoute un instrument apres elle, `Alt` et une fleche la deplacent, `Cmd/Ctrl+Enter` applique.

La liste comprend claviers, cordes, bois du piccolo au contrebasson, quatre saxophones, cuivres, voix, guitares et basses avec ou sans tablature, cordes pincées et percussions, dont clavecin, célesta, harpe, cor anglais, clarinette basse, bugle, euphonium, timbales, vibraphone et marimba. **Voix** est un chanteur sans tessiture précise ; la lead sheet l'utilise. Les instruments transpositeurs sonnent juste dès la première note, et une nouvelle partition se termine par une double barre finale.

Une levée est la mesure 0 : elle n'a pas de numéro sur la page, et la première mesure complète est la mesure 1, sur la page, dans la barre d'état, dans les dialogues, dans la recherche et pour l'assistant AI.

La ligne **Copyright** du dialogue figure au pied de la première page, en affichage par pages, à l'impression et dans le PDF. Elle se modifie ensuite en mode Layout, sous **Titre et en-tête**, ou dans l'Inspector, avec les informations de la partition. Elle est écrite dans le fichier MusicXML.

## Espace principal

| Zone | Role |
| --- | --- |
| Vue partition | Notation rendue, selection, navigation, cibles fantomes et curseur de lecture. |
| Barre notation | Undo/redo, lecture, tempo, metronome, saisie de notes, mode lead, transposition par glisser, nettoyage de mise en page. |
| Barre de saisie | Durees, alterations, articulations, voix, insertion/remplacement, symboles d'accord, silences, copier/coller/supprimer. |
| Palette d'edition | Selection, transposition, articulations, nuances, liaisons et barres de mesure. |
| Panneau lateral | AI, Bibliotheque et Inspector; repliable. |
| Pied de page | Navigateur, Find/Go to, zoom et mode d'affichage. Deux doigts sur le pavé tactile, ou `Cmd/Ctrl` et la molette, zooment à l'endroit du pointeur. `Cmd/Ctrl` avec `+`, `-` et `0` fonctionne partout ou rien n'est tape. |

## Modes, panneaux et reglages

- **Ecran d'accueil**: nouvelle partition, ouverture de fichiers (aussi par glisser-deposer), et la bibliotheque avec les partitions recentes, toutes les partitions, les favoris (etoile), les modeles et la corbeille.
- **Ecrire** montre les palettes. **Mise en page** montre les pages, a gauche le navigateur avec une image de chaque page, a droite papier, orientation, marges, taille des portees, espacement des portees et en-tete. La barre d'outils affiche ou masque les marges et les sauts. `Supprimer tous les sauts` retire tous les sauts de ligne et de page ; une annulation les retablit. A 100 %, la partition a la taille de l'impression, comme dans MuseScore.
- **Lecture** montre la table de mixage: muet, solo et volume en dB par partie, un indicateur de niveau et le volume general. Le bouton de boucle repete les mesures selectionnees, ou toute la partition. **Sortie MIDI**, a la fin de la table de mixage, fait jouer les parties par un sequenceur ou un synthetiseur, avec un canal et une expression map par partie: [midi-output.md](./midi-output.md) (en anglais).
- **Exporter** reunit impression et PDF, MusicXML, ABC, pack de travail et sauvegarde. L'application de bureau ecrit le PDF elle-meme; dans le navigateur et sur l'iPad, la boite d'impression l'enregistre.
- La **roue dentee** ouvre les reglages: general (langue, clavier), saisie des notes, lecture, raccourcis et assistant IA (connexion, fournisseur, cles, modeles). Une modification s'applique aussitot.

## Langue et aide

Le selecteur de langue se trouve dans les reglages, sous **General**. nex-note prend en charge Deutsch, English, Francais, Espanol et 中文. La langue choisie est enregistree localement, restauree au prochain lancement et met a jour l'interface sans rechargement. Le lien **Manual** ouvre le manuel correspondant a la langue selectionnee.

Toutes les fenetres, les infobulles et les messages de l'editeur s'affichent dans la langue choisie. C'est aussi le cas de la barre de menus de l'app de bureau et des noms des parties d'une nouvelle partition. Une partition ouverte garde ses noms.

Au meme endroit se trouve le selecteur **Raccourcis clavier** pour ceux qui viennent d'un autre logiciel: `Nex Note` (par defaut, proche de MuseScore), `MuseScore 4`, `Sibelius (keypad)`, `Sibelius (laptop)`, `Finale (Simple Entry)` et `Finale (Speedy Entry)`. Un preset donne aux touches de la saisie et des commandes courantes le sens qu'elles ont dans l'autre logiciel; tous les autres raccourcis restent. Avec les presets Sibelius, `F8` a `F12` passent le pave numerique a d'autres signes et `F7` revient aux valeurs; avec Finale, une lettre apres `Alt/Option+A` pose l'articulation. Un petit panneau en bas a droite montre alors ce que fait chaque touche. `MuseScore 4` donne a `I` (instruments), `Cmd/Ctrl+D` (nuances), `Shift+ArrowUp/ArrowDown` (selection vers la portee voisine) et `F10` (mixage) le sens qu'ils y ont. Le choix est enregistre par appareil; les infobulles affichent les touches du preset choisi. Detail des touches: [keyboard-shortcuts.md](./keyboard-shortcuts.md).

## Selection et navigation

Les fleches gauche et droite vont d'accord en accord ; `Alt/Option+Fleche haut/bas` parcourt les notes d'un accord.

Un clic sur une note selectionne et joue tout ce qui commence a cet endroit de la portee, l'autre voix comprise; un nouveau clic sur l'une de ces notes ne selectionne qu'elle. Un double clic sur un symbole d'accord, une syllabe, le titre, le sous-titre ou le compositeur ouvre un champ sur place. Un clic sur un texte, une syllabe, un doigte, un repere, un tempo, un segno ou une coda ne selectionne que ce signe, et `Delete` l'enleve. Un double clic sur un texte, une expression, un repere ou un tempo, ou `Enter` quand il est selectionne, l'ouvre pour d'autres mots; un champ vide l'enleve. Cliquez dans le vide pour vider la selection. `Shift+Click` marque tout depuis la derniere note jusqu'a celle-ci, `Cmd/Ctrl+Click` ajoute ou retire une note. Les fleches gauche/droite naviguent entre notes; `Shift+Fleche` etend la selection; `Cmd/Ctrl+Fleche gauche/droite` saute par mesure; `Alt/Option+Fleche haut/bas` navigue verticalement entre voix ou portees au meme instant.

Un clic entre les notes d’une mesure, ou sur une ligne de la portee, selectionne la mesure. Une note tiree vers le haut ou le bas prend la hauteur de la ligne, avec l’alteration qui y vaut.

`Édition > Sélectionner jusqu’à…`, aussi dans le menu contextuel et sur l’iPad a cote de la note choisie, selectionne une plage sans touche: cliquez ensuite sur la derniere note ou mesure. `Escape` annule.

Find/Go to s'ouvre depuis le pied de page ou `Cmd/Ctrl+F` et accepte des cibles comme un numero de mesure ou `p2`.

**Mises a jour** (Mac et Linux): si vous acceptez la recherche de mises a jour, une barre en bas de la fenetre signale une nouvelle version. Elle reste jusqu'a la mise a jour ou jusqu'a **Plus tard**, qui la masque un jour ou jusqu'au prochain demarrage. Rien n'est telecharge sans votre clic.

## Saisie de notes

Activez la saisie avec `N` ou le bouton Note Input.

### Ecran tactile et iPad

Sans crayon, deux chemins menent a la note, avec la duree choisie au-dessus des touches:

- **Touches**: le piano sous la partition ecrit au curseur et sonne aussitot. Des doigts poses ensemble jouent un accord; **Accord** ajoute chaque touche suivante a la derniere note. `♭`, `♮` et `♯` valent pour la touche suivante: ils nomment une touche noire et alterent une touche blanche. Les fleches a cote des touches changent d'octave, celles du dessus deplacent le curseur et **Dernière note** retire la derniere saisie.
- **Doigt sur la portee**: maintenez-le un instant, une loupe au-dessus du doigt montre la note. Glissez jusqu'a la hauteur et au temps voulus et levez le doigt: la note n'est ecrite qu'a ce moment. Un second doigt la relache.

**Manuscrit** dans la meme barre (sur un ordinateur dans le Command Center: **Écrire à la main**) ouvre sous la partition une fenetre d'ecriture avec de grandes mesures qui ne bougent pas pendant que vous ecrivez. Les mesures avec de la musique la montrent, les autres sont vides.

- Ecrivez avec le crayon, la souris ou un doigt tant qu'aucun crayon n'est utilise. Apres une courte pause, les notes lues apparaissent sur votre encre. Chaque mesure est toujours lue en entier: vous pouvez ajouter plus tard une hampe, un point ou une ligature. Les traits rouges n'ont pas pu etre lus.
- **Dans une mesure avec de la musique**, un point, un trait a travers une note ou une note ecrite change ce qui s'y trouve, comme decrit plus bas pour la page. Le point prend son temps sur la note ou le silence suivant.
- **Touchez une note**, ecrite ou deja presente, pour changer sa duree, sa hauteur ou son alteration, en faire un slash ou un silence, ou la supprimer. Touchez un symbole d'accord pour le saisir.
- **Automatique**, **Notes** et **Slashs** indiquent ce que vous ecrivez. Avec **Slashs**, tout ce qui a une tete est un slash rythmique.
- La fleche retire le dernier trait ou changement, et un long zigzag sur l'encre l'efface.
- **Insérer** ecrit vos changements dans la partition en une seule etape. Une mesure trop longue est signalee et doit d'abord etre corrigee; une mesure courte est completee par des silences, et les mesures sans encre restent. La derniere mesure reste visible, et de nouvelles mesures s'ajoutent a la fin de la partition.

**Écrire sur la page** dans cette fenetre ecrit directement dans la partition et sert aux corrections. Les portees sont agrandies pendant ce temps, un doigt fait defiler, deux doigts zooment. Une courte pause termine la saisie, qui forme une seule etape d'annulation.

- **Dans une mesure vide**, ecrivez des notes avec hampes, crochets ou ligatures, des silences, des alterations, des points et des slashs rythmiques. Les accords comme `Bb7` se placent au-dessus de la portee; `(#11)` derriere un accord le complete, et `C△7` ou `Cj7` devient `Cmaj7`. Vous pouvez aussi ecrire d'abord les tetes, puis les hampes, crochets ou ligatures. Ce que vous ecrivez a la suite se suit, meme apres un silence ecrit a la main. Restez entre les barres de mesure.
- **Dans une musique existante**, un trait ou un griffonnage sur une note, une alteration ou un accord le supprime. Une tete a une autre hauteur deplace la note, une note ou un groupe ecrit remplace ce qui s'y trouve, une ligature entre deux hampes raccourcit les notes.
- **Un point** prend son temps sur la note suivante, qui devient plus courte et reste. En fin de mesure, la valeur continue dans la mesure suivante avec une liaison et y remplace la musique des premiers temps.

`Escape` efface ce qui n'est pas encore lu, sinon il quitte le mode. Les tablatures, les portees de batterie et le rythme des n-olets ne sont pas encore pris en charge. Tout est lu sur l'appareil; rien n'est envoye.

Un toucher place le curseur sur la note ou le silence le plus proche, un balayage fait defiler, deux doigts zooment ou deplacent la page; rien de cela n'ecrit. Des qu'un crayon est utilise, lui seul ecrit et les doigts font defiler; **Écrire avec les doigts** revient en arriere. **Signes** quitte la saisie et ouvre les palettes.

L'application iPad fonctionne sans l'ordinateur. Chaque export ouvre le menu de partage: enregistrer dans Fichiers, AirDrop, Mail. L'impression ouvre sa boite de dialogue avec le papier de la partition. Elle ouvre `.musicxml`, `.xml`, `.mxl`, `.abc` et `.nxn`; les PDF, les images, les fichiers MuseScore et les autres sont convertis par nex-note sur l'ordinateur. L'assistant execute les consignes simples comme "transposer en sol majeur", "supprimer toutes les nuances" ou "tempo 90"; ce qui demande un fournisseur d'IA demande l'ordinateur.

### Clavier et souris

| Fonction | Description |
| --- | --- |
| Durees | `1` a `9` choisissent 64e a longa; `8` est breve/double ronde et `9` est longa. |
| Point | `.` active/desactive la duree pointee. |
| Hauteurs | `A` a `G` entrent ou changent les notes. |
| Silences | `R` ou `0` insere un silence. |
| Repetition | `R` repete la derniere note si une note vient d'etre saisie. |
| Voix | Barre d'outils ou `Cmd/Ctrl+Alt/Option+1...4`. |
| Standard ou Remplacer | `I` ou le bouton de la barre change le mode de saisie ; `Cmd/Ctrl+I` choisit Standard, `Cmd/Ctrl+Shift+I` Remplacer. |
| Accords | Mode Chord Input ou `Shift+A...G`. |
| Alterations | Bemol, becarre, diese, double bemol et double diese ne s'appliquent qu'a la prochaine hauteur saisie avec succes. |
| Enharmonie | `J` parcourt les graphies enharmoniques usuelles sans changer le son. |
| Insertion au curseur | `Cmd/Ctrl+Shift+A...G` insère une note au curseur ; la musique qui suit avance avec ses accords et ses signes. |
| Octaves | `Shift+Fleche haut/bas` ou `Cmd/Ctrl+Fleche haut/bas`. |

La note fantome montre la position de la prochaine saisie. Un clic sur une tete de note donne a la note, ou a tout l'accord, la valeur choisie; la hauteur reste. `Shift` favorise l'insertion; `Alt/Option` favorise l'ajout dans un accord.

Ampli guitare en USB : `MIC REC` detecte la hauteur depuis n'importe quelle entree audio. Un ampli branche en USB, comme le Positive Grid Spark MINI ou le REACTOR 50, apparait comme une entree audio ordinaire. Pendant que `MIC REC` tourne, choisissez a cote le profil d'entree `Ampli guitare · USB`. Le profil coupe le controle automatique du gain pour le signal ligne, choisit `Guitar · written +8va` et entend jusqu'au si1 (B1) pour les accordages droppes et les guitares a sept cordes. Si exactement une entree porte "Spark" dans son nom, elle est choisie automatiquement et la barre affiche `Ampli trouvé` ; sinon choisissez l'ampli une fois dans la liste des entrees. Ce choix et le profil sont memorises. Avec ce profil, chaque attaque ecrit une note : la meme note rejouee est ecrite a nouveau sans silence, un hammer-on, un pull-off ou un slide vers une autre note est ecrit aussi, et une note tenue n'est ecrite qu'une fois. Les sons a l'octave, a la douzieme ou a la quinte de la note qui sonne comptent comme ses harmoniques jusqu'a la prochaine attaque ; un pas legato d'exactement une quinte ou une octave doit donc etre attaque. Une reprise douce qui ne double pas au moins le niveau, surtout avec des presets tres compresses ou satures, et les notes qui montent sans attaque (volume swells) ne sont pas ecrites. Les indications de niveau jugent la note la plus forte des 1,5 dernieres secondes : `Input too low` signifie que les notes restent sous −60 dBFS, `Input too high` que le signal USB atteint la pleine echelle. `Concert pitch` reste disponible, et `Guitar · written +8va` fonctionne aussi avec le profil micro.

Accords par l'ampli : avec le profil `Guitar amp · USB`, le selecteur de reconnaissance propose `Strummed chord` a cote de `Single notes` et `Build chord` ; `Alt/Option+C` passe de l'un a l'autre. Dans ce mode, un accord gratte de six notes au plus est ecrit d'un coup et le curseur avance ; les notes seules restent ecrites une a une. La detection attend environ un quart de seconde apres l'attaque. La basse et toute note qui n'est pas un harmonique d'une corde plus grave sont lues de facon fiable ; un doublement a l'octave ou a la douzieme peut manquer, et dans un accord complet un harmonique peut apparaitre comme note supplementaire a l'octave superieure. Un son clair se lit mieux qu'un son sature. Verifie uniquement avec des signaux synthetiques, pas sur un ampli reel.

Quand la saisie de notes est active, le panneau de saisie se trouve en haut de l'inspecteur : voix, hauteur (les fleches la changent d'un demi-ton), valeur, articulation et trille de la note au curseur. La ligne **MIDI** indique si un clavier est connecte et ouvre ses reglages et l'enregistrement. **Clavier** au pied de la fenetre (aussi dans le menu `Affichage`) montre des touches de piano sous la partition. Les touches des notes selectionnees sont colorees ; un clic ecrit la note, et hors saisie on l'entend seulement.

## Hauteur, alterations et duree

Selectionnez une note et utilisez `A` a `G`, les boutons de hauteur, les fleches ou la palette. `Fleche haut/bas` transpose par demi-ton. `Q/W` divisent ou doublent la duree; `Shift+Q/W` le font avec les valeurs pointees. Les alterations sont dans la barre; `-` = bemol, `=` = becarre, `+` = diese, `Alt/Option+-` = double bemol et `Alt/Option+=` = double diese.

En Note Input, une alteration armee n'est consommee qu'apres la prochaine saisie de hauteur reussie. L'alteration sonore reste valable pour la meme lettre et la meme octave sur cette portee jusqu'a la barre de mesure, meme entre les voix; une autre octave et la mesure suivante gardent leur propre contexte. Le signe ecrit est conserve separement dans MusicXML, Copy/Paste, notation/TAB et Undo/Redo.

Une note garde la valeur saisie, ou qu'elle commence, comme dans MuseScore : une noire apres une croche reste une noire. Elle n'est divisee et liee qu'a la barre de mesure ou a la fin d'un n-olet. Un silence saisi garde aussi sa valeur ; les silences qui completent la mesure suivent les temps.

Appuyez plusieurs fois sur `J` pour parcourir les graphies enharmoniques d'une note, d'un accord ou d'une plage sans modifier MIDI, identite, selection, liaisons de tenue ni doigté TAB. Quand le clavier QWERTY est actif, `J` reste sa touche La diese. Pour une alteration explicitement ecrite, utilisez Edit Palette → Accidentals ou l'Inspector afin de la marquer comme precaution et de choisir aucune enclosure, des parentheses rondes ou des crochets. La hauteur ne change pas et MusicXML, Copy/Paste, notation/TAB et Undo/Redo conservent cette presentation. La detection automatique reste ouverte.

À l'écran, les notes qu'un instrument ne peut pas jouer sont rouges, celles que seul un bon musicien atteint sont vert olive, avec les étendues et les couleurs de MuseScore. La barre d'état indique `trop grave` ou `trop aigu` à côté de la hauteur de la note sélectionnée. L'impression et le PDF restent noirs. Seules les parties qui portent le nom d'un instrument de la liste sont jugées ; les cordes à vide d'une tablature comptent dans l'étendue. **Colorer les notes hors de l’étendue** dans les réglages, sous **Saisie des notes**, désactive les couleurs.

## Articulations, nuances, liaisons

| Zone | Fonctions |
| --- | --- |
| Articulations | Staccato, staccatissimo, accent, marcato, tenuto, point d'orgue. |
| Nuances | `pp`, `p`, `mp`, `mf`, `f`, `ff`, `fff`, `sfz`. |
| Tie | Lie a la prochaine note de meme hauteur. Raccourci: `T`. |
| Slur | Liaison d'expression sur la selection ou la note suivante. Raccourci: `S`. |
| Petites notes (cue) | La commande correspondante du Command Center réduit les notes sélectionnées. Elles ne sont pas jouées et figurent dans la partition comme dans la partie séparée : les deux montrent la même musique. |
| Grace note | `/` insere une appoggiature distincte sans duree avant l'ancrage, sans modifier la note principale; plusieurs appoggiatures breves devant une note ont une ligature commune, et les fleches `←`/`→` les parcourent dans l'ordre ou elles sonnent; les debuts de mesure et notation/TAB appairee sont pris en charge. |
| Tuplets | Selectionnez une seule note, un accord ou un silence, puis divisez sa duree avec les rapports 2:3 a 9:8 ou `Cmd/Ctrl+2...9`; les unites restantes sont des silences modifiables. |

Certains signes peuvent etre seulement visuels selon le moteur de lecture.

Une nuance posée sur une sélection apparaît une fois par portée, à la première note, qu'elle soit tapée, prise dans la palette ou posée par une touche ; un soufflet est dessiné une fois par portée. Une articulation va sur chaque note sélectionnée et laisse les silences ; seul le point d'orgue va aussi sur les silences.

Une ligne d'octave ne change pas le son. Sous `8va`, les notes sont écrites une octave plus bas qu'elles ne sonnent : elles descendent sur la portée quand la ligne est posée et remontent quand elle est supprimée. `8vb` et les lignes de deux octaves (`15ma`, `15mb`) font de même.

Un clic sélectionne une ligne d'octave, de pédale ou de texte. Ses extrémités se tirent vers une autre note ou se déplacent avec `Shift+Gauche/Droite` ; `Suppr` enlève la ligne entière et laisse les notes. Une nouvelle ligne au même temps remplace l'ancienne.

## Barres, reprises et slashs

La palette applique les barres regular, double, final, repeat start et repeat end a la mesure selectionnee. L'Inspector ajoute aussi les reprises et premieres/deuxiemes fins. La barre de saisie peut inserer un slash rythmique ou remplir la mesure avec des slashs (`Cmd/Ctrl+/`).

## Accords, paroles et texte

Les diagrammes d'accords d'un fichier MusicXML ouvert sont places sous le nom de leur accord, a l'ecran, a l'impression et dans le PDF, et restent dans le fichier. Renommer ou transposer un accord supprime son diagramme, qui appartenait a l'ancien accord. Dans la tablature, un petit cercle se trouve au-dessus d'une harmonique naturelle.

Avec une note selectionnee, `Cmd/Ctrl+K` ouvre un curseur d'harmonie directement sur la partition. `Enter` applique l'accord et `Escape` annule. Sans selection de note, `Cmd/Ctrl+K` ouvre toujours le Command Center. L'Inspector ajoute repere de repetition, texte de portee, expression et paroles. Pour les paroles, selectionnez une note, entrez le texte et le numero de couplet, puis attachez la ligne.

## Inspector

| Section | Fonctions |
| --- | --- |
| Selection | Transposer une plage, effacer articulations, staccato/accent, ajouter `mf`, slur. |
| Score Setup | Titre, sous-titre, compositeur, arrangeur. |
| Key | Presets C, G, D, A, F et Bb majeur. |
| Repeats & Endings | Debut/fin de reprise, 1re et 2e fin. |
| Time & Clef | 4/4, 3/4, 6/8, 2/2; clefs de sol, fa, alto. |
| Measure | Inserer/supprimer mesure, saut de systeme/page, espacement. |
| Text & Rehearsal | Reperes et textes de portee. |
| Lyrics | Paroles sur notes selectionnees. |
| Parts & Instruments | Nom, abreviation, instrument, transposition, extraction de partie, presets de mise en page. |

Le champ de clef (`Alt/Option+Shift+C`) accepte aussi `treble 8vb`, `bass 8va` ou `treble 15ma`; la palette a neuf clefs.

L'extraction de partie ouvre une partie separee comme partition de travail.

## Palette d'edition

La palette peut etre etendue, repliee ou affichee en rail d'icones. Elle contient selection, transposition par octave/demi-ton/ton/quinte, articulations, nuances, ties/slurs et barres de mesure. Les outils restent desactives jusqu'a une selection compatible.

## Lecture

La lecture fournit play/pause (`Space`), stop, tempo, metronome, recherche via barre de progression et curseur dans la partition. Si une note est selectionnee et que la lecture est arretee, Play commence a cette note. Le premier chargement MIDI/soundfont peut prendre un moment.

Son : chaque partie a sa place dans l'image stereo et une part d'une reverberation de salle commune. Le volume suit les nuances ecrites ; accent, staccato, marcato et sforzato sont joues, ainsi que la pedale forte. Les notes longues des cordes, des vents et de l'orgue tiennent leur duree ecrite. Les portees de percussion sonnent avec une batterie integree (notes General MIDI 35 a 81) et le clic du metronome est un wood-block. Une note cliquee sonne aussitot, en hauteur reelle dans les parties transpositrices. Il y a 22 sons d'instrument ; un instrument sans son propre recoit le plus proche. La guitare electrique joue des enregistrements d'une vraie Gretsch en trois intensites ; une note cliquee a encore le son plus simple.

En haut de la table de mixage, vous choisissez le **Jeu**. **Interprété** joue comme un musicien : des phrases qui ont un but, des temps forts et faibles, de petits ecarts de timing et du vibrato sur les notes longues de la guitare, de la basse, de la trompette et du trombone. Le tempo ne change pas, la partition non plus. **Comme écrit** joue chaque note exactement comme elle est notee. Le choix vaut pour toutes les partitions de cet appareil et pour l'export audio ; il se trouve aussi dans les reglages, sous la lecture.

## Assistant AI

L'onglet AI ouvre le chat pour travailler sur la partition en langage naturel. Vous pouvez decrire une modification directement ou utiliser des workflows slash comme `/arrange`, `/analyze`, `/practice`, `/layout`, `/repair` et les demandes de nettoyage MIDI/import. Si une note, une plage, une mesure ou une partie est selectionnee, l'assistant recoit ce contexte et peut limiter sa proposition a la musique courante.

Les demandes d'arrangement utilisent maintenant l'assistant d'arrangement. Les plans venant d'un fournisseur sont controles par le critic puis materialises, quand le contexte le permet, sous forme de voix ecrites et de symboles d'accord. Le resultat apparait comme une preview avec les operations preparees, par exemple vider la plage de voix cible, inserer les notes realisees et ajouter les accords; les portees TAB de guitare appariees sont reproduites quand les notes sont jouables.

Des actions rapides d'arrangement apparaissent au-dessus du champ de saisie quand une partition est ouverte: ecriture a quatre voix, voicing jazz, basse chiffree, reharmonisation, accompagnement de piano, symboles d'accord et verification de tessiture (libelles en anglais). Un clic envoie la demande; `Alt/Option`+clic place le texte dans le champ pour le modifier. Limite: l'assistant ecrit dans les parties et portees existantes et n'en cree pas encore de nouvelles.

Les arrangements, changements de mise en page et autres lots a risque restent soumis a confirmation. La partition n'est pas modifiee quand la preview apparait. Cliquez **Apply** ou tapez `apply` pour ecrire les operations dans la partition; cliquez **Cancel** ou tapez `cancel` pour les rejeter. La preview liste les mesures affectees, les risques, les diagnostics et le resume des commandes preparees.

La configuration des fournisseurs se trouve dans **Reglages → Assistant IA**. Claude et Gemini demandent leurs cles API; Ollama utilise votre serveur Ollama local et peut employer les modeles detectes ou un `model:tag` personnalise. Le fournisseur et le modele choisis sont visibles dans l'en-tete et dans les reponses de l'assistant.

Avec une cle Ollama, les demandes vont a ollama.com ; sans cle, a Ollama sur cet ordinateur. Si ollama.com refuse la cle, l'assistant le dit. Un ordre simple pour toute la partition, comme « Transposer en si bémol majeur », ne demande aucun fournisseur : notes, accords, armures et cases suivent, et une seule annulation retablit tout. Il en va de meme pour supprimer les accords, les nuances ou les paroles: "supprime tous les accords", "supprime les nuances des mesures 5 a 8". Il ecrit aussi les accords que vous nommez, une deuxieme voix ("ajoute une deuxieme voix a la tierce") et, sous une melodie avec accords, un accompagnement de piano. Les questions sur la partition elle-meme (tonalite, tempo, longueur, accords ou notes d'une mesure, tessiture d'un instrument) recoivent leur reponse de la partition. Les petits ordres du quotidien se font aussi sans fournisseur, plusieurs dans une phrase: tempo, titre, compositeur, nuances, soufflets, articulations, points d'orgue, reperes, reprises, "rit." ou "pizz." a un endroit, mesures ajoutees ou supprimees, une partie ou une main a l'octave ("ajoute un crescendo mesures 3 a 4"). Si des notes sont selectionnees, "staccato" vaut pour la selection. "Annule ca" revient d'un pas en arriere.

Si aucun fournisseur n'est configure, si l'appel echoue ou si la demande correspond a un workflow local deterministe, nex-note utilise des aides locales. Elles peuvent analyser la partition, proposer des versions de pratique, preparer des apercus d'accords ou d'expression, traiter des arrangements simples et lancer un nettoyage de mise en page sans envoyer la partition a un fournisseur cloud. Les fallbacks locaux qui modifient la partition utilisent le meme modele preview/apply/cancel.

## Claude Desktop

L’application Claude de votre ordinateur peut travailler pour vous dans Nex Note, avec votre compte Claude et sans clé API : chercher, ouvrir et créer des partitions, écrire et modifier des notes, regarder les pages finies, jouer et exporter.

1. Ouvrez `nex-note.mcpb` d’un double clic et installez l’extension dans Claude Desktop.
2. Dans l’application de bureau Nex Note, ouvrez **Réglages > Assistant IA** et activez **Les agents IA peuvent travailler dans Nex Note**. L’option est désactivée au départ.
3. Demandez à Claude, par exemple : « Ouvre ma valse, fais-en une copie un ton plus haut, vérifie les pages et donne-moi un PDF. »

Chaque modification apparaît aussitôt dans la fenêtre ouverte, et un seul **Annuler** la retire. Claude n’ouvre que des partitions de la bibliothèque ; la partition ouverte y est d’abord enregistrée. Les exports (PDF, MusicXML, MIDI, audio, ABC, parties) vont dans le dossier Téléchargements et ne remplacent jamais un fichier. Claude ne remplace le fichier choisi avec Enregistrer sous que si vous le demandez. Ce que Claude lit d’une partition, les images de ses pages et les noms de votre bibliothèque sont envoyés à Anthropic avec votre conversation. **Aide > Demander à Claude…** (`Cmd/Ctrl+Alt+C`) ouvre une nouvelle conversation dans Claude Desktop où les mesures sélectionnées sont déjà nommées ; c’est vous qui envoyez le message. Nex Note doit être lancé ; si seule sa fenêtre est fermée, elle s’ouvre de nouveau dès que Claude en a besoin. Option désactivée, Claude ne reçoit plus rien de Nex Note. Les versions navigateur et iPad n’ont pas cette option.

## Autres agents IA

Codex, Gemini CLI, Kimi CLI, Claude Code, opencode et tout autre programme MCP peuvent faire la même chose que Claude Desktop. Activez le réglage ci-dessus ; **Connecter un programme** donne ensuite le texte à copier. Un modèle seul fonctionne aussi : la ligne avec `ask --model <nom> "…"` utilise Ollama sur cet ordinateur ; `--url` et la variable `NEX_NOTE_MODEL_KEY` servent pour DeepSeek, Kimi, Gemini ou un autre service compatible OpenAI. Ce qu’un agent lit est envoyé au fournisseur de son modèle ; seul un modèle exécuté sur cet ordinateur garde tout ici.

## Fournisseurs AI et benchmarks

nex-note prend en charge Ollama, Claude, Gemini et Benchmark. Les modeles Ollama peuvent etre choisis ou ajoutes sous forme `model:tag`. Benchmark compare resultat, latence, validite XML et operations. Les benchmarks CLI sont `npm run benchmark` et `npm run benchmark:quick`.

## Bibliotheque et recents

La bibliotheque stocke les partitions dans le stockage local du navigateur. Vous pouvez ouvrir, marquer en favori, filtrer, consulter les statistiques, supprimer une partition ou tout effacer. Recent Files donne un acces rapide aux fichiers recents.

## Les memes partitions sur tous les appareils

L'app iPad et les apps pour Mac, Windows et Linux peuvent synchroniser leurs bibliotheques par un dossier commun. La version navigateur ne le peut pas.

1. Sur le premier appareil, choisissez **Les mêmes partitions sur tous les appareils …** dans la bibliotheque ou sur l'ecran d'accueil, puis un dossier, par exemple un nouveau dossier dans iCloud Drive.
2. Faites de meme sur chaque autre appareil avec **le meme dossier**.

Nex Note synchronise ensuite tout seul: a l'ouverture, peu apres chaque modification et toutes les dix secondes. Le delai depend du fournisseur du dossier. Une partition ouverte est aussi mise a jour, mais pas pendant que vous ecrivez ou ecoutez.

- Si vous modifiez une partition sur deux appareils a la fois, **les deux versions** restent. La plus ancienne porte le nom de son appareil, par exemple `Valse (iPad)`.
- Corbeille et favoris valent partout. Seul ce que vous supprimez definitivement est supprime ailleurs.
- Les partitions se trouvent dans le dossier `Nex Note Sync`, donc aussi chez son fournisseur. **Arrêter** laisse tout en place.

## Export et sauvegarde

| Fonction | Resultat |
| --- | --- |
| Save as library score | Sauvegarde dans la bibliotheque locale. |
| Save project `.nxn` | Telecharge un projet nex-note editable. |
| Exporter → MusicXML | Telecharge `.mxl`. Avec une partie sur la page, le menu a deux entrees : la partie seule, dans un fichier a elle, et la partition complete. |
| Exporter → Notation ABC | Telecharge `.abc` avec tous les instruments et toutes les voix. |
| Ouvrir un texte ABC | Transforme en partition une melodie ecrite en texte, par exemple par un chat. Sur l'ecran d'accueil, il suffit de la coller. |
| Noter un enregistrement | Transforme en partition une melodie a une voix jouee au metronome : un enregistrement d'AmpBench ou un fichier WAV avec son tempo. |
| Exporter → Pack de travail | Cree un pack JSON. |
| Print view / Print score | Ouvre l'aperçu page ou l'impression navigateur. |

`Cmd/Ctrl+P` imprime les pages; `Echap` ou **Retour à l’édition** quitte la vue d'impression. La vue continue remplit la fenetre et coupe donc les lignes a d'autres mesures que la page; la vue de page et le mode Layout montrent les lignes de l'impression.

Une blanche sur le temps 2 d'un 4/4 reste une blanche, comme dans MuseScore. `Cmd/Ctrl+Shift+Fleche gauche/droite` etend la selection par mesures, avec toutes les voix de ces mesures. Dans les paroles, chaque syllabe est une etape d'annulation; un champ vide la supprime. Le texte de systeme figure une fois, au-dessus de la premiere portee, et dans chaque partie. Si une copie de deux portees est collee sur la portee inferieure d'un piano, la portee inferieure de la copie n'a pas de place : elle est laissee de cote et la barre d'etat le dit. Une syllabe deja presente s'affiche dans le champ et reste si vous passez avec `Space`, `-` ou `_`. L'horloge et le tempo affiches suivent les indications de tempo; le curseur les change toutes dans la meme proportion. Les noms allemands d'accords (`H7`, `Es7`) sont ecrits `B7` et `Eb7`. Une mesure supprimee laisse sa volta et sa reprise a la mesure voisine. Un clic sur une cle, une armure, une indication de mesure, une barre de reprise ou une volta selectionne ce signe seul et `Delete` l'enleve; la musique continue avec la cle, l'armure ou la mesure precedente. `Delete` et `Cmd/Ctrl+X` sur une plage ou des mesures entieres emportent les accords chiffres, les nuances et les textes de la portee; le tempo, les reperes et les renvois restent. Les silences entre les notes de replique sont petits eux aussi. `_` dans le champ des paroles, meme sous une note plus loin sans syllabe, prolonge la derniere syllabe jusque-la. Une volta `1.2.` avant `3.` est jouee autant de fois. `Shift+Delete` ne comble pas de vide dans un n-olet, seulement avec le n-olet entier. `Cmd/Ctrl+D` repete la selection juste apres elle, comme `R`. `ArrowUp`/`ArrowDown` deplacent un silence selectionne d'un interligne; dans l'inspecteur, **Hauteur** fait de meme et **Auto** rend sa place a la page. Un silence invisible reste pale a l'ecran, meme selectionne. Les barres de `Cmd/Ctrl+/` sont muettes. Une ligne qui passe d'une portee du piano a l'autre reste une seule voix pour les fleches, la copie, les paroles et `Delete`.

Une lettre tapee sur une note selectionnee prend l'octave la plus proche de cette note. Une nouvelle hauteur vaut pour toutes les notes liees a la note selectionnee. `Delete` sur les silences de la voix 2, 3 ou 4 retire cette voix de la mesure si elle n'y a pas de notes. `/` sur une appoggiature en ajoute une autre devant la meme note principale. Un changement de mesure va jusqu'au prochain chiffrage; la musique qui suit reste dans ses mesures. Une valeur trop longue pour la derniere mesure ajoute une mesure et continue avec une liaison. Le swing vaut aussi pour le fichier MIDI; **Straight** le retire.

MXL est le format principal pour MuseScore, Finale, Dorico et Sibelius.

## Mise en page et affichage

**Mode scène** dans le menu `Affichage` ou le Command Center montre seulement la partition en plein ecran, a sa propre taille. Les fleches, les touches de page, une pedale ou un clic tournent par systemes entiers (tiers gauche : retour), Espace lance la lecture, `+` et `-` changent la taille, `Escape` quitte. Rien ne peut y etre modifie.

Zoom, mode d'affichage, Navigator, Find/Go to, Layout Cleanup, sauts de systeme/page, espacement de portee et presets `Compact`, `Balanced`, `Roomy`, `Choir` aident a preparer les pages.

`Deux pages côte à côte` dans la barre d'outils du mode Mise en page place deux pages par rangee. **Distance entre les systèmes** (a droite et dans la mise en page du menu Fichier) fixe en millimetres l'ecart entre la derniere ligne d'un systeme et la premiere du suivant ; les signes entre les deux peuvent demander plus de place. `Automatique` laisse la page decider. La valeur est ecrite dans le fichier MusicXML, et celle d'un fichier d'un autre programme compte aussi. A partir de la deuxieme page, le numero de page figure en bas, du cote exterieur.

Une partie séparée a la taille de portée habituelle de 7 mm, même si la partition en a une petite. Le papier, les marges, la taille de portée et les sauts réglés pendant qu'une partie est affichée ne valent que pour elle.

## Undo, Redo et historique

Undo: `Cmd/Ctrl+Z`. Redo: `Cmd/Ctrl+Shift+Z` ou `Cmd/Ctrl+Y`. L'historique garde jusqu'à 1000 étapes, et au moins 100 dans une très longue partition.

## Debug et rapports

En mode debug, `Report bug` exporte un bundle avec partition, etat runtime, actions recentes et rapports Markdown/JSON. Doctor Mode et les outils visuels aident a diagnostiquer saisie, rythme, mise en page et grille semantique.

## Limites connues

La qualite AI depend du fournisseur et du modele. Le PDF depend d'Audiveris. MSCZ, GuitarPro et MIDI dependent de MuseScore CLI. Certains signes sont visuels pour la lecture. Les presets Sibelius et Finale ne couvrent pas toutes les touches de ces logiciels, par exemple celles des filtres et des tetes de note; voir [keyboard-shortcuts.md](./keyboard-shortcuts.md).
