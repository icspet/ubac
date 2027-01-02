# Auditoria d'accessibilitat

Feta el 2 de gener de 2027 (#458), amb Chromium, a 1440x900 i a 390x844. Cobreix les nou vistes amb els detalls oberts i tancats, la llista de vistes, els llocs, una línia oberta i la targeta d'un punt.

## Què s'ha mirat

| Prova | Com | Resultat |
| --- | --- | --- |
| Regles WCAG 2.0, 2.1 i 2.2, A i AA, i bones pràctiques | axe, a cada vista i a cada estat dels formularis | Tres barreres, arreglades |
| Ordre i anell del focus | Tabulador de cap a cap: Slope, Sun, Avalanche, els llocs i una línia, a les dues mides, i Filter al mòbil | Una barrera, arreglada |
| Zoom del 200 % | Finestra de 720x450 | Tot hi cap |
| Zoom del 400 % | Finestra de 320x256, a totes les vistes menys Filter, amb la «i» i el calendari oberts | Una barrera, arreglada |
| Text més separat (WCAG 1.4.12) | Estils de la norma, a Slope, Avalanche i Filter | Res tallat |
| Moviment reduït | Les animacions que corren en obrir quatre vistes, la cerca i els llocs i, al mòbil, un GPX i el panell | Cap moviment. Queden fosos de color de 180 ms en alguns botons |
| Formularis | La cerca (amb resultats i sense), el nom d'un lloc i, al mòbil, un GPX que no ho és | Una barrera, arreglada. Els camps tenen nom i els errors s'anuncien |
| Lector de pantalla | L'arbre que dona el navegador, no un lector real | Títols, avisos i estats en ordre |

Dels camps del nom d'un enllaç i dels textos d'una imatge només se n'ha llegit el codi: tots dos tenen etiqueta.

## Barreres trobades

1. **Enllaços del crèdit sense distingir.** Obre el crèdit del mapa. Els enllaços només es distingien del text pel color, amb un contrast d'1,35 a 1. Ara van subratllats.
2. **Llegendes tallades al 400 %.** Obre una vista en una finestra de 320x256. La llegenda de Slope sortia del seu quadre i el crèdit tapava «45° and over», la data de Sun no hi cabia i el botó «Tomorrow» d'Avalanche quedava tallat. Ara són d'una columna i es desplacen, i el que obren ocupa tota l'amplada.
3. **Focus sota el panell.** Al mòbil, puja el panell del tot i ves amb el tabulador al crèdit o a «Show my location». El control quedava tapat. Ara el panell baixa quan el teclat va a un control que tapa.
4. **Nansa petita.** Al mòbil feia 22 px d'alt, i a Sun el botó de la data n'hi prenia 10. Ara en fa 24, lliures a totes les vistes.
5. **Llista que no hi és.** Cerca «zzqqxx». El camp deia que tenia una llista oberta quan només hi havia «No places found». Ara diu que no n'hi ha cap.
6. **Focus robat.** Toca un punt del mapa i, abans que arribin les xifres, obre la llista de vistes. Quan arribaven, el focus saltava a la targeta del punt i la llista es tancava. Ara el focus es queda on és.

`apps/web/e2e/accessibility.spec.ts` repeteix a cada PR axe a totes les vistes, el zoom del 400 % i el teclat al crèdit i a «Show my location». La llista que no hi és la mira `search.spec.ts`, i el focus robat, `point-readout.spec.ts`. La resta de la taula es va fer a mà.

## Avisos d'axe que no són barreres

- El nom de la brúixola no inclou les lletres N, E, S i W: són un dibuix, i el nom diu què fa el botó.
- Amb el panell aixecat, axe veu el botó del crèdit mig tapat. És a sota del panell, que baixa quan el teclat hi va.

## Què queda

- Provar-ho amb un lector real: VoiceOver a l'iPhone i NVDA a Windows.
- Al 400 %, les llegendes de Slope, Elevation i Sun es desplacen sense la línia «More below» que tenen les altres.
- Les classes de pendent amb daltonisme (#389) i les dreceres de teclat (#379).
- A l'ordinador, el tabulador passa pel cercador i els botons del mapa abans d'arribar al panell. Es pot fer servir, però no segueix l'ordre de la pantalla.
