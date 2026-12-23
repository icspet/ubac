# Ubac: guia d'ús de la marca (v1)

**Llibre de marca:** https://claude.ai/artifact/6b83WZEitpzwSvik7VEK8c

## Nom

- S'escriu **Ubac** en text (majúscula inicial) i **ubac** en minúscules només al logotip.
- Lema provisional: «Llegeix la muntanya abans de sortir.»
- Pendent: cerca de marques (hi ha un «UBAC» d'Hipra, vacuna veterinària, classe 5) i dominis.

## Logotip

- **Símbol**: un cim amb l'obaga (cara nord) en grafit i la solana en neu. Silueta tret d'un cim modelat en 3D, no d'un cim real.
- **Logotip**: «ubac» dibuixat, d'un sol gruix, amb tots els talls a 35°. No el reescriguis amb cap font.
- Versions: `horizontal` (per defecte), `stacked` (espais quadrats), `symbol`, `wordmark`. Cadascuna en `dark` (sobre fons fosc), `light` (sobre fons clar), `black` i `white` (una tinta).
- **Espai lliure**: al voltant de tot el logotip, com a mínim l'alçada de la «u».
- **Mida mínima**: símbol 16 px (millor el favicon); horitzontal 96 px d'ample.
- **No**: canviar els colors de les cares, posar l'obaga a la dreta, girar, estirar, afegir ombres o contorns, posar el logotip a sobre del mapa sense fons.

## Icona d'app

- El símbol amb llum: degradats suaus, un fil de llum a la carena i ombra al peu, sobre negre (Nit).
- iOS: fitxers quadrats (el sistema arrodoneix). Android: capa de fons + capa frontal. Web: `manifest.webmanifest`, icones `maskable`.

## Color (Nit polar)

| Nom        | Hex                     | Ús                            |
| ---------- | ----------------------- | ----------------------------- |
| Nit        | #0E0F12                 | Fons fosc, text sobre clar    |
| Neu        | #F5F5F2                 | Fons clar, text sobre fosc    |
| Boira      | #E6E6E3                 | Panells, neu del símbol       |
| Grafit     | #3A3F4A                 | Obaga del símbol, superfícies |
| Blau dades | #7C93FF (clar: #4B5BD7) | Línies i controls, res més    |

### Escales (de fosc a clar)

| Pas | Grafit  | Blau    |
| --- | ------- | ------- |
| 950 | #0E0F12 | #0F153F |
| 900 | #191A1D | #1B2261 |
| 800 | #292E37 | #2A3388 |
| 700 | #3A3F4A | #3946B1 |
| 600 | #565B64 | #4B5BD7 |
| 500 | #70757D | #657AEB |
| 400 | #90969D | #7C93FF |
| 300 | #B7B7B6 | #9AAFFF |
| 200 | #D4D4D2 | #BCCBFF |
| 100 | #E8E8E5 | #DAE3FF |
| 50  | #F5F5F2 | #ECF1FF |

- Text sobre clar: grafit 600 o més fosc. Text sobre fosc: grafit 400 o més clar.
- Blau sobre fosc: 300–400. Blau sobre clar: 600–700.

Regla: **la marca no fa servir colors càlids.** Groc, taronja, vermell i lila són només per a dades de pendent i d'allaus.

## Tipografia

- **Atkinson Hyperlegible Next** per a tot; **Atkinson Hyperlegible Mono** per a xifres (tabulars). Llicència OFL.

| Estil        | Mida / interlineat | Pes      | Ús                               |
| ------------ | ------------------ | -------- | -------------------------------- |
| Display      | 56/1.0             | 800      | Titulars de pantalla, pàgina web |
| Títol 1      | 40/1.05            | 800      | Títol de pantalla                |
| Títol 2      | 28/1.1             | 700      | Seccions                         |
| Títol 3      | 21/1.2             | 700      | Fitxes i targetes                |
| Text         | 17/1.55            | 400      | Text corrent                     |
| Text petit   | 15/1.5             | 400      | Notes, ajuda                     |
| Etiqueta     | 13/1.4             | 700      | Etiquetes de dades (mínim 13 px) |
| Xifra gran   | 40/1.0             | 500 mono | Altitud, pendent a la fitxa      |
| Xifra        | 22/1.1             | 500 mono | Dades a sobre del mapa           |
| Xifra petita | 15/1.2             | 500 mono | Taules, llegendes                |

- Mínim 13 px. Etiquetes en majúscula inicial, mai en versaletes ni espaiades.
- **Excepció a la norma de les xifres**: el grau de perill d'allaus (1 a 5) va en Atkinson Hyperlegible Next Bold al mapa, a la llegenda i a la fitxa. És un senyal de l'escala, no una mesura (#247). La resta de xifres continua en Mono.
- Només els gruixos carregats: Next 400, 700 i 800; Mono 500.

## Veu

- Com un guia que et cau bé: precís, tranquil, honest amb el risc. Dades abans que adjectius.
- Mai prometre seguretat. Sense emojis, sense «èpic», sense «Ups!».

## Fitxers

- `logo/`: SVG i PNG. `icon/ios`, `icon/android` i `icon/web`: icones. `tokens/tokens.json` (format W3C) i `tokens/tokens.css`: colors i tipografia.
- Fonts de treball: `../mark.svg`, `../wordmark.svg`, `../icon-nit.svg`
