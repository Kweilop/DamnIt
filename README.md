# DamnIt (bêta)

Studio Windows pour créer des tracks rawstyle, hardcore et uptempo entières.

## Les deux modules

**Bande-son**
- 8 bandes sélectionnables et superposables, avec clips à déplacer, couper, dupliquer et allonger.
- Kicks : une quarantaine de kicks par famille ou par style, écoutables, à glisser sur une bande ou à remplacer d'un clic.
- Gestion du son : volume, égaliseur, distorsion, filtre, modulation calée au tempo, écho, réverbération, pompage au kick.
- Enregistrement au micro, en entrée ligne ou au synthé (clavier d'ordinateur ou MIDI).
- « Assembler » mélange plusieurs bandes en un seul son.
- Repères pour nommer les parties (intro, break, drop). Export en WAV ou MP3.

DamnIt ne compose rien à ta place : les bandes et les motifs sont vides au départ.

**Son**
- Créer un son numérique : synthé (deux oscillateurs, FM, bruit, filtre, distorsions, modulation) et générateur de kicks.
- Modifier un enregistrement : prise, découpe, hauteur, durée, distorsion, hachage, écho et autres effets.

F1 dans l'application affiche les raccourcis.

## Développer

```
npm install
npm start                 # lancer l'application
npm test                  # moteur audio, fichiers
npm run test:interface    # parcours complet de l'interface
npm run dist              # fabriquer l'installateur dans dist/
```

À chaque envoi sur `main`, GitHub fabrique l'installateur, l'installe sur Windows et teste l'interface.

| Fichier | Rôle |
|---|---|
| `src/js/dsp.js` | Calcul des kicks et effets de l'éditeur |
| `src/js/engine.js` | Table de mixage, synthé, séquenceur, enregistrement, export |
| `src/js/presets.js` | Sons d'usine |
| `src/js/bande.js`, `src/js/son.js` | Les deux modules |
| `src/js/state.js` | Projet, annulation, fichier `.damnit` |

Pour remplacer les kicks échantillonnés : `node tools/build-kicks.mjs <dossier Kicks_originaux> <dossier Kicks_signature>`. Pour les synthés originaux : `node tools/build-synths.mjs <dossier>`.

## Origine des sons

- Boîtes à rythmes : MckSamplePacks (CC0).
- Formes d'onde : Adventure Kid Waveforms, AKWF (CC0).
- Kicks et synthés originaux, kicks et synthés réglables : calculés pour ce projet, sans sample extérieur.
- Polices Chakra Petch et Saira (OFL). Encodage MP3 : lamejs (LGPL-3.0).
