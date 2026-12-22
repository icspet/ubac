# FATMAP: què tenia i què en té Ubac

Inventari del 2026-12-21, per decidir què fem igual, què fem millor i què deixem. El context (tancament, competència, dades) és a [l'informe de viabilitat](informe-viabilitat.md).

**Fins on arriben les fonts.** La web, l'ajuda i les fitxes de les botigues de FATMAP ja no es poden llegir. L'inventari surt de ressenyes, d'una fitxa de descàrrega i de projectes públics. Les funcions marcades amb (cerca) només les hem vist en el resum d'un cercador, no a la pàgina.

## Funció per funció

| Funció | FATMAP | Ubac avui | On és al backlog |
| --- | --- | --- | --- |
| Relleu 3D | Model propi de menys de 2 m a les zones de muntanya ([Eurisy, 2016][eurisy]) | Uns 14 m per píxel als Pirineus | #139 |
| Imatge aèria d'estiu | Satèl·lit de 40 a 50 cm ([Eurisy, 2016][eurisy]) | No | Spec pròpia, sense número ni targeta |
| Imatge d'hivern | Sí ([Uptodown][upto]), i és el que més es troba a faltar ([Matt Ruta][ruta]) | No | Sense targeta |
| Mapes topogràfics | Suïssa, Àustria, Espanya, Alemanya, França i EUA ([Backdrop, 2020][backdrop]) | Noms, camins i aigua; sense corbes de nivell | Corbes a la spec 003, sense targeta |
| Pendent | Tots els angles, en color ([Backdrop][backdrop]) | Quatre classes a partir de 30°, uns 7 m per píxel, amb els graus en tocar un punt | #154; falta el detall de prop |
| Capa d'allaus | Només els angles de 25 a 50° ([Backdrop][backdrop]) | La capa de pendent fa aquesta funció des de 30° | Sense targeta |
| Orientació | Sí ([Backdrop][backdrop]) | No | #156 |
| Zones planes | Sí ([ESA][esa]) | No | Sense targeta |
| Filtre propi | Altitud, pendent i orientació alhora, pintat en verd ([Backdrop][backdrop]) | No | #156 |
| Altitud d'un punt | En tocar-lo ([Backdrop][backdrop]) | Sí, amb el pendent | Fet |
| Mesurar distàncies | Sí ([Backdrop][backdrop]) | No | Sense targeta |
| Dibuixar rutes | Al web i al mòbil, «bastant detallat» ([Matt Ruta][ruta]) | No | Sense targeta |
| GPX | Importar i exportar, de pagament (cerca) | No | #161 i #134 |
| Vol sobre la ruta | Sí ([Uptodown][upto]) | No | #162 |
| Rutes publicades | Més de 10.000, d'experts i d'usuaris ([Uptodown][upto]) | No | Línies curades al full de ruta, sense targeta |
| Neu | Gruix, neu nova i previsió ([Backdrop][backdrop]), a 72 hores (cerca) | No | Condicions per pala, sense targeta |
| Butlletí i meteo | Previstos al projecte de l'[ESA][esa]; no hem pogut confirmar com van quedar | No | L'enllaç al butlletí, a #153 |
| Estacions | Remuntadors i pistes oberts en directe, i fitxa de cada pista ([Backdrop][backdrop]) | Remuntadors i pistes dibuixats, sense estat | Color per dificultat, #144 |
| Sense connexió | Sí, de pagament ([Backdrop][backdrop]) | No | Fase mòbil, sense targeta |
| Gravar l'activitat | Sí, amb una app a part ([Backdrop][backdrop]) | No | Fase mòbil, sense targeta |
| Noms de muntanya | Punt feble ([Matt Ruta][ruta]) | Cims, colls, refugis i glaceres, amb cerca | Fet |

No hem trobat cap font que digui que FATMAP tingués ombra per hora, esquerdes de glacera o posició dels amics en directe. L'ESA cita aquesta última només com a pla.

## Què en deien els usuaris

- El trobaven molt bo sobre el terreny, i passar una ruta del web al mòbil no costava res ([Matt Ruta][ruta]).
- El filtre propi es perdia en obrir una altra capa i s'havia de tornar a aplicar ([Backdrop][backdrop]).
- S'havien de treure els guants per fer-lo servir ([Backdrop][backdrop]).
- Els graus de les rutes els posava cada usuari i eren subjectius ([Backdrop][backdrop]).

## On podem ser millors

1. **Detall del terreny.** On hi ha LiDAR públic, la dada és tan fina com la de FATMAP o més. Avui no l'aprofitem de prop.
2. **Filtre que no es perd**, que es combina amb les altres capes i es pot compartir amb un enllaç.
3. **Dir d'on surt cada dada**: font, resolució i data a la vista.
4. **Noms i cerca.**
5. **Ús amb guants**: botons grans i poques passes.
6. **Condicions per pala**: butlletí, terreny, meteo i neu en una sola lectura. FATMAP els mostrava com a capes separades.

## On no els podem igualar ara

- **Cobertura mundial.** Anem per regions, amb els Pirineus i els Alps primer.
- **Més de 10.000 rutes.** Millor poques línies molt ben fetes.
- **Estat de les estacions en directe.** Depèn de les dades de cada estació; no hem trobat cap font oberta per a tot Europa.
- **Imatge d'hivern de 50 cm.** L'opció gratuïta general és Sentinel-2, de 10 m. Més fina, només on hi hagi vols d'hivern públics.

## Ordre proposat

1. Detall de prop del relleu i del pendent (#139).
2. Orientació, zones planes i filtre propi (#156).
3. Imatge aèria.
4. Rutes: obrir un GPX, dibuixar, perfil, distància i exportar (#161, #134).
5. Vol i vídeo de la baixada (#162).
6. Imatge d'hivern, neu, butlletí i meteo.
7. Línies curades.
8. Mòbil: sense connexió i gravar.

[eurisy]: https://www.eurisy.eu/stories/fatmap-changing-outdoor-mapping-by-combining-satellite-technology-and-local-expertise_198/
[esa]: https://business.esa.int/projects/fatmap-live
[backdrop]: https://www.backdropjournal.com/kit-junkies/fatmap-review
[ruta]: https://mattruta.com/2024/12/07/replacing-fatmap/
[upto]: https://fatmap.en.uptodown.com/android
