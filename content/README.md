# Fichiers de saisie du contenu

Le contenu est saisi ici dans un format compact (une entrée par ligne, champs séparés par `|`),
puis compilé en JSON dans `src/data/<type>/<NIVEAU>.json` :

```
npm run content    # compile + vérifie
npm run validate   # vérifie seulement le JSON
```

- Les fichiers d'un niveau sont lus dans l'ordre alphabétique : `A1-01.txt`, `A1-02.txt`…
  Un fichier = un lot (150 entrées au plus).
- Les lignes vides et celles qui commencent par `#` sont ignorées.
- Plusieurs valeurs dans un champ : séparées par `;`.
- **Les ids sont stables** : à la recompilation, une entrée garde son id tant que sa clé ne change pas
  (mot : anglais + nature ; expression : texte FR ; builder : structure EN ; règle : titre ;
  paire : les deux mots). Une nouvelle entrée prend le numéro libre suivant. Changer la clé
  d'une entrée lui donne donc un nouvel id (la progression de l'ancienne carte est perdue).
- **Ordre = fréquence** : dans un niveau, les mots sont saisis du plus fréquent au moins fréquent ;
  `freqRank` est calculé à partir de cet ordre.

## Mots — `words/A1-01.txt`

```
en | pos | fr | frHint | enAlt | syl | ipa | themes | exampleEn | exampleFr | img | fauxAmi | formeOrale
```

| Champ           | Contenu                                                                                                                                         |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `en`            | traductions acceptées, la première est la référence. Indice côté anglais entre crochets : `right [≠ left]`                                      |
| `pos`           | noun, verb, adj, adv, prep, pron, det, conj, num, interj                                                                                        |
| `fr` / `frHint` | mot français / indice de contexte s'il est ambigu (`louer` / `un appartement`)                                                                  |
| `enAlt`         | autres traductions acceptables, moins courantes                                                                                                 |
| `syl`           | syllabes séparées par `-`, la syllabe accentuée en MAJUSCULES : `PHO-to-graph`. Vide pour un mot d'une syllabe (ou une forme de plusieurs mots) |
| `ipa`           | prononciation américaine entre `/…/`, accent `ˈ` pour les mots de plusieurs syllabes                                                            |
| `themes`        | voir `THEMES` dans `src/content/schemas.ts`                                                                                                     |
| `img`           | `i` si le mot est représentable par une image                                                                                                   |
| `fauxAmi`       | explication courte si faux ami (`≠ actuellement : en fait`)                                                                                     |
| `formeOrale`    | forme orale courante (`gonna`)                                                                                                                  |

## Expressions — `expressions/A1.txt`

```
fr | en1;en2 | kind | register | exampleEn | exampleFr | themes | frHint | formeOrale | fauxAmi
```

`kind` : expr, phrasal, colloc, idiom. `register` : inf, neu, for.

## Sentence builders — `builders/A1.txt`

```
= J'aimerais… / Je voudrais… | I'd like…;I would like… | Plus poli que I want. | formeOrale
- J'aimerais un café. | I'd like a coffee.;I would like a coffee.
```

4 à 6 mini-phrases par structure.

## Grammaire — `grammar/A1.txt`

```
## Titre de la règle
rule: explication en français (plusieurs lignes rule: possibles)
trap: piège des francophones
ex: phrase anglaise | traduction
t: phrase à traduire | traduction1;traduction2        (translate)
c: phrase avec ___ | option1;option2 | bonne option     (choose)
f: phrase fautive | phrase corrigée                     (fix)
rel: I can… ; s_a1_0003                                  (builders liés : structure EN ou id)
```

6 à 10 exercices par règle.

## Paires minimales — `pairs/A1.txt`

```
ship | /ʃɪp/ | sheep | /ʃiːp/ | /ɪ/ vs /iː/
```
