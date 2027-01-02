# Auditoria d'accessibilitat

Feta el 2 de gener de 2027 (#458), amb Chromium, a 1440x900 i a 390x844. Cobreix les nou vistes amb els detalls oberts i tancats, la llista de vistes, els llocs, una línia oberta i la targeta d'un punt.

## Què s'ha mirat

| Prova | Com | Resultat |
| --- | --- | --- |
| Regles WCAG 2.2 A i AA i bones pràctiques | axe, a cada estat | Una barrera, arreglada |
| Ordre i anell del focus | Tabulador de cap a cap: Slope, Sun, Avalanche, els llocs i una línia, a les dues mides, i Filter al mòbil | Una barrera, arreglada |
| Zoom del 200 % | Finestra de 720x450 | Tot hi cap |
| Zoom del 400 % | Finestra de 320x256, a Slope | Una barrera, arreglada |
| Text més separat (WCAG 1.4.12) | Estils de la norma, a Slope, Avalanche i Filter | Res tallat |
| Lector de pantalla | L'arbre que dona el navegador, no un lector real | Títols, avisos i estats en ordre |

## Barreres trobades

1. Els enllaços del crèdit només es distingien del text pel color, amb un contrast d'1,35 a 1. Ara van subratllats.
2. Amb el zoom al 400 %, la llegenda de Slope sortia del seu quadre i el crèdit tapava «45° and over». Ara és d'una columna i es desplaça.
3. Al mòbil, amb el panell aixecat, el tabulador arribava al crèdit del mapa, que quedava tapat. Ara el panell baixa quan el teclat va al mapa.

`apps/web/e2e/accessibility.spec.ts` ho repeteix a cada PR: axe a totes les vistes, el zoom del 400 % i el teclat al crèdit.

## Avisos d'axe que no són barreres

- El nom de la brúixola no inclou les lletres N, E, S i W: són un dibuix, i el nom diu què fa el botó.
- L'agafador del panell fa 22 px d'alt, però l'àrea que respon en fa 48.

## Què queda

- Provar-ho amb un lector real: VoiceOver a l'iPhone i NVDA a Windows.
- Les classes de pendent amb daltonisme (#389) i les dreceres de teclat (#379).
- A l'ordinador, el tabulador passa pel cercador i els botons del mapa abans d'arribar al panell. Es pot fer servir, però no segueix l'ordre de la pantalla.
