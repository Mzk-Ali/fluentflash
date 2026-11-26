# FluentFlash — Cahier des charges app d'anglais (iPhone)

Nov 26, 2026 · @al

## 0. Résumé et mode d'emploi

FluentFlash est une app iPhone personnelle d'entraînement à la traduction rapide FR↔EN, niveaux A1 à C2, avec répétition espacée et suivi chronométré du temps de réponse. Objectif : rendre l'accès aux mots, expressions et structures de phrase automatique (réponse en moins de 2 secondes).

**Comment l'utiliser dans Claude Code :** copie tout ce document dans un fichier `SPEC.md` à la racine d'un dépôt vide (ou exporte-le en Markdown), puis colle le prompt de démarrage de la section 8. Claude Code doit développer phase par phase et s'arrêter à la fin de chaque phase pour validation.

**Les 7 modules d'entraînement :**

1. **Mots** — carte en français → trouver l'anglais (ou inverse EN→FR), dans un temps choisi.
2. **Images** — une image → trouver le mot anglais.
3. **Expressions** — expressions courantes par niveau (FR↔EN), y compris phrasal verbs et collocations.
4. **Sentence builders** — structures pour construire des phrases (*I would like*, *I could*, *I'm about to*, *I'd rather*…), avec mini-phrases à traduire.
5. **Écoute** — un son (mot, expression ou phrase) répété périodiquement → trouver le sens ou l'écrire.
6. **Grammaire** — règles par niveau, expliquées simplement, puis exercices rapides dans la répétition espacée.
7. **Prononciation** — paires minimales (*ship / sheep*), syllabe accentuée, formes orales (*gonna*, *wanna*), shadowing.

Chaque niveau A1 à C2 a un programme complet (mots, expressions, builders, grammaire, écoute) et se valide par un **examen de passage**. L'objectif est de couvrir tout ce qu'il faut pour parler et comprendre à ce niveau.

**Principes non négociables :**

- Tirage aléatoire, mais piloté par un algorithme de répétition espacée : un mot raté revient dans les 3 à 6 cartes suivantes, pas après des milliers d'autres.
- Nombre de mots nouveaux limité par session pour pouvoir réellement répéter.
- Le temps de réponse est mesuré et fait partie du score : un mot « su mais lent » n'est pas maîtrisé.
- Tout fonctionne hors ligne, sans API payante, sans compte, sans App Store.

## 1. Choix techniques

**Décision : une PWA (web app installée sur l'écran d'accueil de l'iPhone), avec tout le contenu embarqué et la progression stockée localement.** Aucune API n'est nécessaire pendant l'utilisation.

### Pourquoi une PWA plutôt qu'une app native

| Critère | PWA (recommandé) | App native SwiftUI |
| --- | --- | --- |
| Mac nécessaire | Non | Oui (Xcode) |
| Installation hors App Store | Safari → Partager → Sur l'écran d'accueil | Xcode + câble |
| Durée de validité | Illimitée | 7 jours avec Apple ID gratuit, 1 an avec compte développeur (99 $/an) |
| Hors ligne | Oui (service worker) | Oui |
| Faisable entièrement par Claude Code | Oui, y compris le déploiement | Code oui, compilation et installation sur ton Mac |
| Ressenti | Plein écran, icône, quasi natif | Natif |

Si tu as un Mac et un compte développeur, la version SwiftUI + SwiftData est possible avec exactement la même logique (sections 2 à 6). Sinon, PWA.

### Stack

- **Front :** React 18 + TypeScript + Vite.
- **Style :** Tailwind CSS, design mobile-first, mode sombre, grandes zones tactiles.
- **Hors ligne / installable :** `vite-plugin-pwa` (manifest, icônes, service worker qui pré-cache tout, images comprises).
- **Stockage de la progression :** IndexedDB via `Dexie`. Appeler `navigator.storage.persist()` au démarrage.
- **Répétition espacée :** bibliothèque `ts-fsrs` (algorithme FSRS, celui d'Anki moderne), enrobée dans une file de session maison (section 4).
- **Prononciation (bonus) :** Web Speech API `speechSynthesis` (gratuit, hors ligne sur iOS) pour lire le mot anglais.
- **Tests :** Vitest pour l'algorithme et la file de session.
- **Hébergement :** GitHub Pages (déploiement auto par GitHub Actions) ou Vercel. Gratuit.

### API ou stockage ? La réponse

- **Mots, expressions, sentence builders :** fichiers JSON embarqués dans l'app, générés une seule fois pendant le développement (Claude Code les produit et les vérifie). Pas d'appel API : plus rapide, gratuit, hors ligne, et la répétition espacée exige une liste stable.
- **Images :** téléchargées une seule fois au build via un script (API gratuite Pexels ou Unsplash avec clé gratuite, ou icônes OpenMoji pour A1-A2), compressées en WebP 400×400 (\~25 Ko), puis embarquées. \~800 images ≈ 20 Mo.
- **Progression :** IndexedDB sur le téléphone + export/import JSON pour sauvegarde.
- **API optionnelle plus tard :** une API LLM pour générer de nouvelles phrases d'exemple à la demande. Non nécessaire au départ.

### Audio

**Décision : fichiers audio pré-générés au build avec Piper TTS (open source, gratuit, voix neuronales naturelles), et la voix de l'iPhone en secours.**

- Script `scripts/generate-audio.ts` : pour chaque mot, expression, mini-phrase de builder, exemple de grammaire et phrase d'exemple, génère un fichier `public/audio/<id>.m4a` (AAC mono 32 kb/s, compatible iOS).
- Voix par défaut : anglais américain (`en_US`). Voix britannique (`en_GB`) en option, générée dans un second dossier.
- Poids estimé : \~90 Mo pour tout le contenu A1-C2 dans un accent. Pour ne pas tout télécharger d'un coup, l'audio est découpé en **packs par niveau** (10 à 20 Mo), téléchargés et mis en cache quand tu choisis le niveau, avec un bouton « Télécharger pour hors ligne ».
- Lecture via un unique élément `<audio>` réutilisé (contrainte iOS : le premier son doit suivre un tap).
- Secours : si un fichier manque, `speechSynthesis` avec la meilleure voix anglaise installée. Conseil dans les réglages : télécharger une voix « améliorée » dans Réglages iOS → Accessibilité → Contenu énoncé → Voix.
- Vitesse réglable (0,7×, 1×, 1,2×) via `playbackRate`, sans changer la hauteur de la voix.

## 2. Contenu

Le contenu est la partie la plus importante : environ 5 200 mots, 660 expressions, 150 sentence builders, 117 règles de grammaire et 100 paires minimales, tous en JSON dans `src/data/`, générés par lots de 100-200 entrées et vérifiés par script.

### Volumes cibles (entrées nouvelles par niveau)

| Niveau | Mots | Expressions | Sentence builders | Règles de grammaire | Paires minimales | Images |
| --- | --- | --- | --- | --- | --- | --- |
| A1 | 500 | 60 | 30 | 15 | 30 | 300 |
| A2 | 700 | 100 | 30 | 20 | 30 | 250 |
| B1 | 1 000 | 150 | 30 | 25 | 20 | 150 |
| B2 | 1 200 | 150 | 25 | 25 | 20 | 80 |
| C1 | 1 000 | 120 | 20 | 20 | 0 | 20 |
| C2 | 800 | 80 | 15 | 12 | 0 | 0 |

Chaque entrée (mot, expression, mini-phrase, exemple) a son fichier audio : le module Écoute n'a donc pas besoin de contenu séparé, il réutilise tout le reste.

Les images servent surtout aux mots concrets (A1-B1). Pour B2-C2, le mode Image est désactivé ou limité aux mots « imageables », car un mot abstrait (*nevertheless*, *bias*) ne se dessine pas.

### Règles de qualité du contenu

- Classement CEFR aligné sur les références publiques (English Vocabulary Profile, CEFR-J, listes Oxford 3000/5000 consultées comme repère, sans copier leurs définitions).
- Priorité à la fréquence : dans chaque niveau, trier par fréquence d'usage et apprendre les plus fréquents d'abord.
- Plusieurs traductions acceptées par entrée (`louer` → *rent*, *hire*).
- Un **indice de contexte** court quand le mot français est ambigu : « louer (un appartement) ».
- Une phrase d'exemple EN + sa traduction FR par entrée.
- Aucun doublon entre niveaux (script de vérification).
- Thèmes pour filtrer : travail, voyage, maison, émotions, nourriture, santé, argent, tech…

### Format JSON — mot

```json
{
  "id": "w_b1_0142",
  "level": "B1",
  "type": "word",
  "pos": "verb",
  "fr": "louer",
  "frHint": "un appartement",
  "en": ["rent"],
  "enAlt": ["lease"],
  "exampleEn": "We rented a flat near the station.",
  "exampleFr": "Nous avons loué un appartement près de la gare.",
  "themes": ["maison", "argent"],
  "freqRank": 1840,
  "image": null
}
```

### Format JSON — expression

```json
{
  "id": "x_b1_0031",
  "level": "B1",
  "type": "expression",
  "fr": "Ce n'est pas grave",
  "en": ["It doesn't matter", "No big deal", "Never mind"],
  "register": "neutral",
  "exampleEn": "You forgot? Never mind, I'll do it.",
  "exampleFr": "Tu as oublié ? Pas grave, je m'en occupe."
}
```

### Format JSON — sentence builder

Chaque builder a une carte « structure » et 4 à 6 mini-phrases à traduire. Les mini-phrases sont des cartes à part entière dans la répétition espacée.

```json
{
  "id": "s_a2_0004",
  "level": "A2",
  "type": "builder",
  "fr": "J'aimerais… / Je voudrais…",
  "en": ["I would like…", "I'd like…"],
  "note": "Plus poli que I want.",
  "drills": [
    { "fr": "J'aimerais un café.", "en": ["I'd like a coffee.", "I would like a coffee."] },
    { "fr": "J'aimerais partir tôt.", "en": ["I'd like to leave early."] }
  ]
}
```

Exemples de builders par niveau : A1-A2 *I want to, I can, I have to, I'd like to, Can I…?, There is/are, I'm going to* ; B1 *I could, I should, I used to, I'm about to, I'd rather, I've just, It depends on* ; B2 *I wish I had, If I were you, I'm supposed to, I ended up, It's worth + -ing, I can't help + -ing* ; C1-C2 *Had I known, No sooner had… than, It's high time, Not only… but also, I'd sooner, Be that as it may*.

### Images

- Script `scripts/fetch-images.ts` : pour chaque entrée `imageable: true`, requête à l'API Pexels (clé gratuite dans `.env`, jamais commitée) avec le mot anglais + un mot-clé de précision.
- Redimensionner en 400×400 WebP avec `sharp`, enregistrer dans `public/images/<id>.webp`, noter l'auteur dans `credits.json`.
- Écran de revue dans l'app (mode développeur) pour rejeter une image ambiguë et en tirer une autre.
- Alternative sans clé : icônes OpenMoji (licence CC BY-SA) pour les objets simples A1-A2.

### Champs de prononciation (ajoutés à chaque mot et expression)

```json
{
  "ipa": "/rɛnt/",
  "stress": 0,
  "audio": "audio/en_US/w_b1_0142.m4a",
  "falseFriend": null,
  "spokenForm": null
}
```

- `stress` : index de la syllabe accentuée (affichée en gras : *PHO-to-graph*, *pho-TO-gra-phy*).
- `falseFriend` : texte court si le mot est un faux ami (*actually* ≠ actuellement, *library* ≠ librairie, *eventually* ≠ éventuellement).
- `spokenForm` : forme orale réelle (*going to* → *gonna*, *what do you* → *whaddya*) pour entraîner la compréhension des natifs.

### Grammaire

Environ 117 règles, rangées selon l'inventaire grammatical CEFR (référence : English Grammar Profile). Chaque règle = une fiche courte en français + 6 à 10 exercices qui deviennent des cartes de répétition espacée.

Exemples de règles par niveau :

- **A1** : to be / have got, présent simple, there is/are, a/an/the, pluriels, pronoms, can, questions avec do/does, prépositions de lieu.
- **A2** : prétérit (réguliers et 100 irréguliers), présent continu vs simple, going to, comparatifs/superlatifs, some/any, much/many, adverbes de fréquence.
- **B1** : present perfect vs prétérit, for/since, will vs going to, conditionnels 0-1-2, used to, voix passive simple, verbes + -ing ou to, relatives (who/which/that).
- **B2** : conditionnel 3 et mixtes, present perfect continu, passé parfait, discours indirect, modaux de déduction (must have, can't have), wish / if only, causatif (have something done).
- **C1** : inversions (Never have I…), cleft sentences (What I need is…), passifs avancés, participes, subjonctif (I suggest he go), ellipse et substitution.
- **C2** : nuances des modaux, inversions rares, registre formel/informel, nominalisation, marqueurs de discours avancés.

Priorité aux **pièges des francophones** : *since/for/depuis*, present perfect vs passé composé, *make/do*, *say/tell*, absence d'article (*I love music*), place des adjectifs, *people are* (pluriel), *I am agree* (faux).

```json
{
  "id": "g_b1_0003",
  "level": "B1",
  "type": "grammar",
  "title": "Present perfect ou prétérit ?",
  "rule": "Prétérit = moment fini et précis (yesterday, in 2019). Present perfect = lien avec maintenant, sans moment précis (ever, already, yet, just).",
  "frTrap": "Le passé composé français se traduit souvent par le prétérit : J'ai vu ce film hier = I saw this film yesterday.",
  "examples": [
    { "en": "I've lost my keys.", "fr": "J'ai perdu mes clés (je ne les ai toujours pas)." },
    { "en": "I lost my keys last week.", "fr": "J'ai perdu mes clés la semaine dernière." }
  ],
  "drills": [
    { "kind": "translate", "fr": "Tu as déjà été à Londres ?", "en": ["Have you ever been to London?"] },
    { "kind": "choose", "prompt": "I ___ him yesterday.", "options": ["saw", "have seen"], "answer": "saw" },
    { "kind": "fix", "prompt": "I have seen him yesterday.", "answer": "I saw him yesterday." }
  ],
  "relatedBuilders": ["s_b1_0012"]
}
```

Trois types d'exercices, tous chronométrés : **translate** (traduire une phrase en appliquant la règle), **choose** (choisir la bonne forme, un tap), **fix** (trouver l'erreur).

### Paires minimales (prononciation)

Sons difficiles pour un francophone : *ship/sheep*, *live/leave*, *full/fool*, *hat/hut*, *think/sink*, *this/dis*, *hair/air* (le h), *walk/work*, *bed/bad*. Chaque paire a l'audio des deux mots ; l'exercice fait écouter un des deux et demande lequel.

## 3. Fonctionnalités et écrans

L'app compte 8 écrans ; le cœur est l'écran Session, où chaque carte suit le cycle question → chrono → réponse → auto-évaluation → carte suivante.

### Parcours

1. **Accueil** — choix du niveau A1 à C2 (6 grosses tuiles avec % de maîtrise). Interrupteur « Inclure les niveaux inférieurs ». Bouton principal « Séance du jour » (mélange tous les modules, cartes dues en priorité). Streak et objectif du jour visibles.
2. **Choix du module** — Mots · Images · Expressions · Sentence builders · Écoute · Grammaire · Prononciation · Mix. Chaque tuile affiche : cartes dues, nouvelles disponibles, maîtrisées.
3. **Réglages de séance** (feuille en bas d'écran, valeurs mémorisées) :
   - Sens : FR→EN, EN→FR, ou mixte.
   - Durée du chrono : 2, 3, 5, 8, 10 s ou personnalisée (curseur 1-20 s).
   - Mode « Fluidité » : le chrono raccourcit automatiquement pour une carte au fil de sa maîtrise (ex. 8 s → 2 s).
   - Taille de séance : 20, 50, 100 cartes ou durée (5, 10, 15 min).
   - Nouvelles cartes max par séance (défaut 10).
   - Filtre par thème (optionnel).
4. **Session** (détaillé ci-dessous).
5. **Résumé de fin de séance** — score, temps moyen de réponse, cartes ratées (rejouables immédiatement), cartes passées en « maîtrisé ».
6. **Statistiques** (section 6).
7. **Bibliothèque** — recherche dans toutes les cartes, statut de chacune, possibilité de marquer une carte (étoile), la suspendre, ou la réinitialiser.
8. **Réglages** — export/import de la progression (JSON), objectif quotidien, voix de lecture, vibrations, thème clair/sombre, réinitialisation.

### Écran Session, carte par carte

1. La carte affiche la question : mot FR (+ indice de contexte en gris), mot EN, image, expression ou mini-phrase de builder.
2. Une barre de progression se vide pendant la durée choisie. Petite vibration à 1 s de la fin.
3. Tant que le chrono tourne, bouton plein écran **« Je l'ai »** : un tap = je pense avoir trouvé. Le temps de réponse est enregistré (en ms) et la réponse s'affiche aussitôt.
4. À la fin du chrono sans tap, la réponse s'affiche automatiquement (temps = dépassé).
5. Réponse affichée : traduction(s) principale(s), alternatives, phrase d'exemple, bouton haut-parleur (lecture auto optionnelle).
6. Deux gros boutons pour passer à la suite : **« Raté »** (rouge, gauche) et **« Trouvé »** (vert, droite). Gestes : glisser à gauche ou à droite.
7. La note transmise à l'algorithme combine ce choix et le temps (section 4).
8. Bouton discret « Annuler » pour corriger la dernière note.

### Spécificités par module

- **Images :** sens unique image → EN. Réponse = mot anglais + traduction FR en petit.
- **Expressions :** chrono par défaut plus long (+3 s), plusieurs formulations acceptées affichées.
- **Sentence builders :** la première rencontre d'un builder montre une carte « découverte » (structure + note + 2 exemples, sans chrono). Ensuite seules les mini-phrases sont tirées, en alternant les builders. Option « Dis-le à voix haute » fortement conseillée dans l'interface.

### Module Écoute

1. La carte n'affiche aucun texte, seulement une grande icône de haut-parleur et la barre du chrono (défaut 8 s).
2. Le son se joue automatiquement, puis **se répète toutes les 2,5 s** (réglable de 1,5 à 5 s) jusqu'au tap « Je l'ai » ou la fin du chrono. Un tap sur le haut-parleur le rejoue tout de suite.
3. Réponse : mot ou phrase écrit en anglais, phonétique, syllabe accentuée, traduction FR, et boutons « Réécouter » et « Lent 0,7× ».
4. Raté / Trouvé, comme les autres modules.

Réglages propres au module :

- **Source** : mots, expressions, mini-phrases de builders, phrases d'exemple, ou mix.
- **Variante Dictée** : au lieu de trouver le sens, taper ce qu'on entend (tolérance aux majuscules, à la ponctuation et à une faute de frappe). Très efficace pour les expressions et les formes orales.
- **Accent** : américain, britannique, ou alterné.
- **Vitesse** : 0,7×, 1×, 1,2×. Le mode Fluidité fait passer une carte à 1,2× quand elle est maîtrisée.

### Mode Baladeur (écoute passive)

Lecture en boucle sans toucher l'écran, pour la marche ou les transports : anglais → pause de 3 s → français → anglais encore une fois. Il puise dans les cartes en cours d'apprentissage. Il compte comme « exposition » dans les stats, pas comme une révision (pas de note FSRS). Limite connue : iOS peut couper le son d'une web app quand l'écran se verrouille ; à tester en phase 5, sinon garder l'écran allumé.

### Module Grammaire

- Écran « Règles du niveau » : liste des règles avec statut (non vue, en cours, maîtrisée).
- Première rencontre d'une règle : fiche découverte sans chrono (règle, piège des francophones, 2 exemples avec audio).
- Ensuite, ses exercices (translate, choose, fix) entrent dans la répétition espacée, mélangés avec ceux d'autres règles.
- Sur chaque carte de builder ou d'exemple liée à une règle, un bouton « Voir la règle » ouvre la fiche.
- Les nouvelles règles sont introduites au rythme de 1 à 2 par jour au maximum, dans l'ordre du programme du niveau.

### Module Prononciation

- **Paires minimales** : on entend un mot, on touche lequel des deux on a entendu. Réponse immédiate, enregistrée dans les stats.
- **Syllabe accentuée** : le mot s'affiche découpé en syllabes, on touche celle qui porte l'accent, puis on écoute.
- **Formes orales** : on entend la forme rapide (*gonna*, *wanna*, *lemme*, *whaddya*), on retrouve la forme écrite complète.
- **Shadowing** : écouter une phrase, la répéter en même temps, s'enregistrer (`MediaRecorder`, micro), puis réécouter les deux à la suite pour comparer. Aucune note automatique : on s'auto-évalue.

### Programme et examen de passage par niveau

- **Test de placement** au premier lancement : 40 cartes de tous niveaux, environ 5 min, qui propose un niveau de départ.
- **Écran « Programme du niveau »** : une barre par catégorie (mots, expressions, builders, grammaire, écoute, prononciation) avec le % maîtrisé.
- **Examen de passage** : débloqué quand 80 % du niveau a été vu. 60 cartes tirées dans toutes les catégories, chrono standard, pas de seconde chance. Réussi si au moins 80 % de bonnes réponses **et** temps médian sous 3 s. Réussi : badge et niveau suivant mis en avant. Échoué : liste des points faibles et bouton « Séance ciblée ».
- Les niveaux restent tous accessibles à tout moment : l'examen guide, il ne bloque pas.

### Bonus (phase 6)

- Saisie vocale : reconnaissance vocale pour dire la réponse et la comparer automatiquement (`webkitSpeechRecognition`, fiabilité variable en mode PWA, à tester).
- Saisie clavier optionnelle avec tolérance aux fautes de frappe.
- Notification de rappel quotidien (Web Push supporté par les PWA installées depuis iOS 16.4).

## 4. Algorithme : répétition espacée + file de session

Deux mécanismes travaillent ensemble : FSRS décide **quel jour** une carte revient ; la file de session décide **dans combien de cartes** elle revient pendant la séance. C'est ce qui garantit qu'un mot raté réapparaît très vite, sans être noyé dans des milliers d'autres.

### Unité suivie

Chaque couple *carte × sens* est suivi séparément : « louer → rent » et « rent → louer » ont chacun leur historique. Le sens FR→EN (production) est le plus important pour la fluidité : il est proposé par défaut.

Sens suivis : `fr-en`, `en-fr`, `img-en`, `audio-fr` (écoute → sens), `audio-write` (dictée). Un même mot a donc jusqu'à 5 historiques indépendants : le reconnaître à l'oral et le produire sont deux compétences différentes. Les exercices de grammaire et de prononciation sont des cartes à sens unique.

**Équilibre dans la Séance du jour** (réglable) : environ 40 % mots et images, 20 % expressions et builders, 20 % écoute, 15 % grammaire, 5 % prononciation. Les cartes dues passent toujours avant cet équilibre.

**Ordre d'introduction** : un mot n'entre en Écoute qu'après avoir été vu au moins une fois à l'écrit, sauf si l'on choisit explicitement « Écoute seule ». Les exercices d'une règle n'entrent qu'après sa fiche découverte.

### Note = choix + temps de réponse

Avec `r = temps de réponse / durée du chrono` :

| Action | Condition | Note FSRS |
| --- | --- | --- |
| Raté | — | Again |
| Trouvé | chrono écoulé sans tap | Hard |
| Trouvé | r > 0,7 | Hard |
| Trouvé | 0,35 < r ≤ 0,7 | Good |
| Trouvé | r ≤ 0,35 **et** temps ≤ 2,5 s | Easy |

Les seuils sont des constantes dans `src/srs/config.ts`, faciles à ajuster.

### Planification entre les jours (FSRS)

- Bibliothèque `ts-fsrs`, rétention visée 0,90, intervalle maximum 180 jours.
- Après chaque note : mise à jour de la carte (stabilité, difficulté, date due) et ajout d'une ligne dans le journal des révisions.

### File de session (à l'intérieur d'une séance)

Trois réservoirs :

1. **En réapprentissage** — cartes ratées ou hésitantes pendant cette séance.
2. **Dues** — cartes dont la date FSRS est passée, les plus en retard d'abord, mélangées par paquets de 10 pour garder l'aléatoire.
3. **Nouvelles** — tirées aléatoirement parmi les 30 entrées les plus fréquentes non vues du niveau.

Règles :

- **Raté → réinsérée 3 à 5 cartes plus loin.** Elle doit être réussie **2 fois de suite** dans la séance pour sortir : après la 1re réussite, réinsérée 8 à 12 cartes plus loin.
- **Hard sur une carte nouvelle → réinsérée 10 cartes plus loin**, une fois.
- **Plafond de cartes « en cours » : 12.** Au-delà, aucune nouvelle carte n'entre tant que le réservoir de réapprentissage n'a pas baissé. C'est la règle clé contre la dispersion.
- **Dosage des nouvelles :** au plus 1 nouvelle toutes les 4 cartes, maximum par séance réglable (défaut 10), maximum par jour tous modules (défaut 25).
- **Frein automatique :** si plus de 150 cartes sont dues, les nouvelles sont suspendues jusqu'à ce que le retard baisse.
- Jamais deux fois la même carte d'affilée, ni ses deux sens côte à côte.
- Fin de séance : quand la taille choisie est atteinte **et** que le réservoir de réapprentissage est vide (ou bouton « Terminer »).

```ts
function nextCard(state: SessionState): CardRef {
  const learningDue = state.learning.filter(c => c.reappearAt <= state.position);
  if (learningDue.length) return pickOldest(learningDue);
  const canAddNew =
    state.learning.length < MAX_IN_FLIGHT &&
    state.newToday < DAILY_NEW_LIMIT &&
    state.newThisSession < state.settings.newPerSession &&
    state.position - state.lastNewAt >= 4 &&
    state.dueBacklog < BACKLOG_BRAKE;
  if (canAddNew && (state.due.length === 0 || Math.random() < 0.25)) return takeNew(state);
  if (state.due.length) return state.due.shift()!;
  if (canAddNew) return takeNew(state);
  return pickOldest(state.learning); // vide la file avant de finir
}
```

### Maîtrise et automatisme

- **Maîtrisée** = stabilité FSRS ≥ 21 jours **et** médiane des 3 dernières réussites ≤ 2,5 s (mots, images) ou ≤ 4 s (expressions, builders).
- **Mode Fluidité :** chrono d'une carte = max(2 s, chrono de base × 0,85 ^ nombre de réussites rapides).
- **Carte difficile (leech) :** ratée 6 fois ou plus → badge « difficile », liste dédiée, champ « astuce mémo » personnel.
- **Niveau suivant suggéré** quand 80 % des cartes du niveau ont été vues et 60 % sont maîtrisées.

## 5. Modèle de données

Le contenu (lecture seule) vit dans des JSON embarqués ; la progression (lecture/écriture) vit dans 4 tables IndexedDB. On ne copie jamais le contenu dans IndexedDB : seuls les identifiants y sont référencés, ce qui permet de mettre à jour le contenu sans perdre la progression.

### Fichiers de contenu

```
src/data/
  words/A1.json … C2.json
  expressions/A1.json … C2.json
  builders/A1.json … C2.json
  images/credits.json
public/images/<id>.webp
```

Chargement : un niveau à la fois (import dynamique), index en mémoire `Map<id, Entry>`.

### Tables IndexedDB (Dexie)

```ts
interface CardState {          // clé : `${entryId}|${direction}`
  key: string;
  entryId: string;             // "w_b1_0142" ou "s_a2_0004#2" pour une mini-phrase
  direction: 'fr-en' | 'en-fr' | 'img-en' | 'audio-fr' | 'audio-write' | 'single';
  level: 'A1'|'A2'|'B1'|'B2'|'C1'|'C2';
  module: 'word'|'image'|'expression'|'builder'|'listening'|'grammar'|'pronunciation';
  fsrs: FsrsCard;              // due, stability, difficulty, reps, lapses, state, last_review
  lastLatencies: number[];     // 5 derniers temps de réussite en ms
  lapses: number;
  starred: boolean;
  suspended: boolean;
  note?: string;               // astuce mémo perso
  firstSeen: string;           // ISO date
}

interface ReviewLog {          // auto-incrément
  id?: number;
  key: string;
  ts: string;
  grade: 'again'|'hard'|'good'|'easy';
  latencyMs: number | null;    // null = chrono écoulé
  timerMs: number;
  sessionId: string;
}

interface Session {
  id: string; start: string; end?: string;
  level: string; module: string; direction: string;
  cards: number; correct: number; newCards: number; avgLatencyMs: number;
}

interface Settings {            // une seule ligne, id = 'me'
  id: 'me'; timerMs: number; fluencyMode: boolean; newPerSession: number;
  dailyNewLimit: number; dailyGoalCards: number; includeLowerLevels: boolean;
  autoSpeak: boolean; haptics: boolean; theme: 'system'|'light'|'dark';
}
```

Index Dexie : `cards: key, level, module, fsrs.due, [level+module]` ; `reviews: ++id, key, ts, sessionId` ; `sessions: id, start`.

### Sauvegarde

- Export : un fichier `fluentflash-backup-AAAA-MM-JJ.json` avec `{ version, exportedAt, cards, reviews, sessions, settings }`, via le menu Partager d'iOS (`navigator.share` avec un fichier) ou téléchargement.
- Import : fusion par clé (la révision la plus récente gagne).
- Rappel automatique d'export tous les 7 jours.

## 6. Suivi de progression

L'écran Statistiques répond à trois questions : est-ce que j'apprends (cartes maîtrisées), est-ce que je deviens plus rapide (temps de réponse), est-ce que je suis régulier (streak). Graphiques avec `recharts` ou SVG maison, tous calculés depuis `reviews`.

### Indicateurs

| Indicateur | Calcul | Affichage |
| --- | --- | --- |
| Cartes par statut | Nouvelle / En apprentissage / En révision / Maîtrisée, par niveau et module | Barre empilée par niveau |
| Maîtrise du niveau | maîtrisées ÷ total du niveau | Anneau sur la tuile Accueil |
| Temps de réponse médian | médiane des réussites, par semaine et par module | Courbe sur 12 semaines (doit baisser) |
| Taux de réussite | réussites ÷ révisions, cartes en révision uniquement | Courbe 30 jours (cible \~90 %) |
| Cartes rapides | % des réussites sous 2 s | Chiffre + tendance |
| Régularité | jours avec objectif atteint | Calendrier type GitHub + streak |
| Prévisions | cartes dues par jour sur 14 jours | Barres |
| Vocabulaire actif estimé | total des cartes FR→EN maîtrisées | Grand chiffre en tête |
| Points faibles | 20 cartes au plus fort taux d'échec ou plus lentes | Liste, bouton « Séance ciblée » |

### Vue par compétence

En plus des indicateurs ci-dessus, un radar à 5 branches montre où tu en es pour le niveau courant :

- **Production** (FR→EN, builders) : % maîtrisé + temps médian.
- **Compréhension écrite** (EN→FR, images).
- **Compréhension orale** (écoute, dictée) : % maîtrisé + taux de réussite à vitesse 1× et 1,2×.
- **Grammaire** : règles maîtrisées et règles les plus ratées.
- **Prononciation** : taux de réussite par son (ex. « /ɪ/ vs /iː/ : 72 % »), pour savoir quel son travailler.

L'historique des examens de passage (date, score, temps médian) s'affiche sous le radar.

### Boucles de progrès

- **Séance ciblée « Points faibles »** lançable depuis les stats.
- **Objectif du jour** (défaut 100 cartes) avec jauge sur l'Accueil.
- **Bilan hebdo** le lundi : nouvelles maîtrisées, évolution du temps médian, niveau le plus travaillé.

## 7. Phases de développement

12 phases (0 à 9, plus 5.1 et 5.2) ; l'app est utilisable dès la fin de la phase 3 (mode Mots A1-A2), puis chaque phase ajoute une brique. Claude Code termine chaque phase par un commit, un déploiement et un test sur iPhone avant de passer à la suivante.

### Phase 0 — Socle et déploiement

- Dépôt GitHub, Vite + React + TS + Tailwind, ESLint/Prettier, Vitest.
- `vite-plugin-pwa` : manifest (nom, icône 180×180 et 512×512, `display: standalone`, couleur de thème), service worker.
- Meta iOS : `apple-mobile-web-app-capable`, `apple-touch-icon`, gestion des zones sûres (`env(safe-area-inset-*)`).
- GitHub Actions → GitHub Pages (attention au `base` de Vite).
- **Terminé quand :** page « Hello FluentFlash » installée sur l'écran d'accueil, s'ouvre en plein écran et fonctionne en mode avion.

### Phase 1 — Contenu pilote et outillage

- Schémas `zod` pour mot, expression, builder.
- Script `scripts/validate-content.ts` : schéma, ids uniques, pas de doublon FR ou EN entre niveaux, exemples présents, niveaux cohérents.
- Générer **A1 et A2 complets** (mots + expressions + builders + règles de grammaire + paires minimales, avec IPA, syllabe accentuée, faux amis et formes orales) selon la section 2.
- **Terminé quand :** `npm run validate` passe sans erreur, \~1 200 mots A1-A2.

### Phase 2 — Moteur de répétition

- `src/srs/` : wrapper `ts-fsrs`, calcul de la note (choix + temps), file de session (section 4), règles de maîtrise et de leech.
- Logique pure, sans UI, avec horloge injectable.
- Tests : raté → réapparaît entre 3 et 5 cartes ; 2 réussites pour sortir ; jamais plus de 12 en cours ; plafonds de nouvelles ; frein à 150 dues ; pas de doublon consécutif ; simulation de 30 jours d'usage.
- **Terminé quand :** tous les tests passent, couverture > 90 % sur `src/srs/`.

### Phase 3 — MVP : mode Mots

- Écrans Accueil (niveaux), Choix du module, Réglages de séance, Session, Résumé.
- Carte : chrono animé, « Je l'ai », révélation, Raté/Trouvé, gestes de glissement, annuler, vibrations (`navigator.vibrate` si dispo), lecture audio.
- Sens FR→EN, EN→FR, mixte.
- Persistance Dexie des cartes, révisions, sessions, réglages.
- **Terminé quand :** une séance de 50 cartes se fait d'une main sur iPhone, et la progression survit à la fermeture de l'app.

### Phase 4 — Expressions et sentence builders

- Module Expressions (chrono +3 s, formulations multiples).
- Module Builders : carte découverte puis mini-phrases tirées en alternance.
- Séance du jour (Mix) multi-modules.
- **Terminé quand :** les 4 modules (hors images) tournent pour A1-A2.

### Phase 5 — Images

- Script `fetch-images.ts` (Pexels + `sharp`), crédits, pré-cache par le service worker.
- Mode Image + écran de revue des images (développeur).
- **Terminé quand :** \~550 images A1-A2 validées, mode Image fonctionnel hors ligne.

### Phase 5.1 — Audio, Écoute et Prononciation

- Script `generate-audio.ts` (Piper TTS, voix `en_US`, option `en_GB`), conversion AAC, packs par niveau, téléchargement à la demande et mise en cache.
- Lecteur audio unique avec répétition périodique, vitesse 0,7× / 1× / 1,2×, secours `speechSynthesis`.
- Module Écoute (sens + dictée), mode Baladeur.
- Module Prononciation : paires minimales, syllabe accentuée, formes orales, shadowing avec enregistrement micro.
- Bouton audio sur toutes les cartes existantes.
- **Terminé quand :** une séance d'Écoute de 30 cartes A1 tourne hors ligne, le son se répète bien à l'intervalle choisi, et le comportement écran verrouillé du Baladeur est documenté.

### Phase 5.2 — Grammaire et examens

- Module Grammaire : liste des règles, fiche découverte, exercices translate / choose / fix dans la répétition espacée, liens depuis les builders.
- Équilibre des catégories dans la Séance du jour (section 4).
- Écran Programme du niveau, test de placement, examen de passage.
- **Terminé quand :** les règles A1-A2 sont jouables, le test de placement propose un niveau, et un examen A1 se passe de bout en bout.

### Phase 6 — Contenu B1 à C2

- Génération par lots de 150, validation après chaque lot, relecture d'un échantillon de 20 entrées par lot.
- Images B1-B2 pour les mots imageables, règles de grammaire B1-C2, et audio de tout le nouveau contenu (packs par niveau).
- **Terminé quand :** volumes de la section 2 atteints, `validate` passe.

### Phase 7 — Statistiques et bibliothèque

- Écran Statistiques (section 6), séance ciblée Points faibles, bilan hebdo.
- Bibliothèque : recherche, statut, étoile, suspension, astuce mémo.
- Export/import JSON + rappel hebdo.
- **Terminé quand :** les chiffres affichés correspondent à un calcul manuel sur un jeu de données de test.

### Phase 8 — Fluidité et finitions

- Mode Fluidité (chrono adaptatif), suggestion de niveau suivant.
- Animations légères, mode sombre soigné, accessibilité (taille de police dynamique).
- Performance : démarrage < 1 s, transition entre cartes < 100 ms.
- **Terminé quand :** une semaine d'usage réel sans bug bloquant.

### Phase 9 — Bonus (optionnel)

- Reconnaissance vocale pour valider la réponse.
- Notifications Web Push de rappel quotidien.
- Génération de nouvelles phrases d'exemple via une API LLM (clé personnelle, appel ponctuel, mise en cache).

## 8. Prérequis, installation et lancement

Il te faut seulement un compte GitHub (gratuit), une clé Pexels gratuite pour les images, et Safari sur l'iPhone.

### Prérequis

- [ ] Compte GitHub et dépôt vide `fluentflash` (privé possible ; GitHub Pages sur dépôt privé demande un compte payant, sinon utiliser Vercel ou Netlify gratuits).
- [ ] Clé API Pexels (pexels.com/api) à donner à Claude Code au moment de la phase 5, stockée dans `.env` non commité.
- [ ] Ce document copié dans `SPEC.md` à la racine du dépôt.

### Installer l'app sur l'iPhone

1. Ouvrir l'URL de l'app dans **Safari** (pas Chrome).
2. Bouton Partager → **Sur l'écran d'accueil** → Ajouter.
3. Lancer l'app depuis l'icône une première fois en ligne, pour que tout le contenu soit mis en cache.
4. Dans Réglages de l'app, faire un premier export de sauvegarde.

La progression est stockée dans l'app installée, séparément de Safari : supprimer l'icône supprime la progression. D'où l'export régulier.

### Prompt de démarrage à coller dans Claude Code

```
Tu vas développer FluentFlash, une PWA personnelle d'entraînement à la
traduction rapide FR<->EN pour iPhone. La spécification complète est dans
SPEC.md : lis-la entièrement avant d'écrire du code.

Règles de travail :
- Avance phase par phase (section 7). Ne commence pas une phase avant que
  la précédente soit validée par moi.
- À la fin de chaque phase : tests verts, commit, déploiement, puis donne-moi
  l'URL et une checklist de ce que je dois tester sur mon iPhone.
- Le moteur de répétition (src/srs) est du TypeScript pur et testé : c'est
  la partie la plus critique, respecte exactement les règles de la section 4.
- Contenu : génère-le par lots de 150 entrées max, lance
  `npm run validate` après chaque lot, corrige avant de continuer.
- Interface mobile-first, utilisable d'une main, zones tactiles >= 48 px,
  mode sombre, zones sûres iOS respectées.
- Aucune donnée ne quitte le téléphone. Aucune clé API dans le code commité.
- Si un point de la spec est ambigu, propose une option par défaut et
  signale-la plutôt que de bloquer.

Commence par la phase 0. Présente d'abord l'arborescence prévue du projet,
puis implémente.
```

### Comment l'utiliser pour progresser vite

- 15 à 20 minutes par jour valent mieux qu'1 heure le dimanche : FSRS est conçu pour des révisions quotidiennes.
- Commencer au niveau inférieur à ton niveau estimé pour « automatiser » les bases : la vitesse vient d'abord des mots fréquents.
- Dire la réponse à voix haute avant de toucher « Je l'ai » : c'est ce qui transfère vers l'oral.
- Prioriser FR→EN (production) et les sentence builders : ce sont eux qui donnent la fluidité en conversation.
- Être honnête sur « Raté » : un mot trouvé à moitié est raté, il reviendra 3 cartes plus loin.

* Faire chaque jour un peu d'Écoute **sans regarder l'écran** : comprendre sans lire est la compétence qui manque le plus aux francophones.
* Passer en vitesse 1,2× dès qu'un niveau est confortable : les natifs parlent vite et enchaînent les mots.
* Shadowing 5 minutes par jour sur les phrases d'exemple : c'est la méthode la plus efficace pour l'accent et le rythme.
* Lire la fiche de grammaire, puis laisser les exercices faire le travail : la règle s'assimile par la répétition, pas par la relecture.
* En dehors de l'app : regarder une série en anglais avec sous-titres anglais, et noter les mots inconnus. Une évolution possible (phase 9) : un écran « Mes mots » pour ajouter tes propres cartes.
