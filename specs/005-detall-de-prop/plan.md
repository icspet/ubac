# Implementation Plan: Detall de prop

**Branch**: una per targeta | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Resum

Dues PR independents. #139 fa que el relleu llegeixi z13 a z15 dels arxius regionals de Mapterhorn. #170 pinta el pendent de prop amb els graus de z13 interpolats, en un worker. No cal reconstruir cap arxiu ni cap dependència nova.

## Constitució

- **I**: la fitxa i el color comparteixen la funció que dona els graus. Un error de lectura mostra els trams d'avui, mai terreny sense pintar. Les dues PR porten dades de terreny i passen per una revisió d'Opus.
- **II**: extrems del degradat als tokens, i captures de referència noves. El degradat és dada, no decoració.
- **V**: descodificar, interpolar i codificar es fa en un worker. Al prototip, pintar una tessel·la costava entre 7 i 23 ms.
- **VI**: vegeu «Dades i cost».
- **VII**: cap dependència nova.

## Decisions tècniques

1. **Relleu: un protocol propi.** `ubac-relief://{z}/{x}/{y}` llegeix el planeta fins a z12 i l'arxiu regional de z13 a z15. Les dues fonts del relleu l'usen i comparteixen lectures amb `shareTiles`. Quan la tessel·la existeix, els bytes passen sense descodificar. La forma 3D de MapLibre llegeix dos nivells per sota del zoom del mapa i la seva malla té un vèrtex cada 14 m a zoom 15, així que de z15 només en viu l'ombrejat fins a zoom 17.
2. **On falta dada fina** es puja al pare més fi que hi hagi (z14, z13 o z12) i se'n sobremostreja la part que toca, al worker. Avui `dem-source` només sap baixar fins al planeta. Un 404 vol dir que no hi ha dada; un 5xx o un error de xarxa és una fallada, es registra i no es desa.
3. **Vores entre resolucions.** On una tessel·la fina toca una de sobremostrejada, les altituds poden no coincidir. Es mira amb captures a la frontera de dues fonts abans de decidir si cal suavitzar-ho.
4. **Memòria.** Els 16 MB de tessel·les desades es van triar per a z12. Es torna a mesurar amb z15.
5. **Pendent de prop: des del DEM i no des d'un arxiu nou.** Desar els graus en passos de 0,5° fa la tessel·la unes quatre vegades més gran (152 KB contra 37), i dos arxius ja passaven del límit d'aleshores, 200 MB (#158; des del 2026-12-28 són 512). El DEM z13 és el que ja llegeix la fitxa, i surt de la mateixa font que la construcció. Això canvia les decisions 9 i 12a de la spec 001, només de zoom 13 en amunt: la decisió 9 evitava llegir moltes tessel·les filles de lluny, i de prop cada tessel·la en necessita una i les veïnes.
6. **Una sola funció.** `slopeAt` dona els graus interpolats a partir dels píxels del voltant. La fan servir el worker que pinta i `readPoint`. A la fitxa li cal un marge de dos píxels, un per interpolar i un per a la finestra de Horn.
7. **Nivells.** El valor és el del centre del píxel pintat: a z13 coincideix amb el d'avui. La font del pendent passa de tenir z13 com a màxim a z15. A z13, z14 i z15 es pinta amb graus. Per sobre, MapLibre estira z15: cada píxel de z13 ja s'ha repartit en setze.
8. **Color.** `gradedColour(graus)` és una funció pura. A l'inici del tram, el color és el token `risc`. Al final s'ha mogut un 35 % cap al del tram següent. Amb el 45 % del prototip, el salt a 35° no era més gran que el degradat per a qui té deuteranopia. Un test mesura que el salt a cada llindar és més gran que el canvi dins del tram, també amb simulació de daltonisme.
9. **Fallada.** Si no es poden llegir els graus, la tessel·la es pinta amb la classe de l'arxiu, retallada i ampliada. Si l'arxiu no té la tessel·la, no hi ha cobertura.
10. **Ordre.** Primer #139. Totes dues necessiten el worker de tessel·les; la primera que es faci el crea.

## Dades i cost

- **Llicència**: la [FAQ de Mapterhorn](https://mapterhorn.com/faq) diu que els arxius es poden baixar i allotjar («you can download the PMTiles archives and self-host them»), i que les tessel·les es poden fer servir en productes comercials segons la llicència de cada font. Al seu [catàleg](https://download.mapterhorn.com/attribution.json), cap font dels Pirineus i els Alps hi consta com a no comercial. No hem llegit el text de cada llicència; es fa abans de publicar (#66).
- **Atribució**: moltes fonts demanen crèdit. L'enllaç a la llista de Mapterhorn es manté.
- **Càrrega**: la FAQ diu que avui no hi ha límit de peticions, i no en promet la continuïtat. En desenvolupament llegim del seu servidor. Per publicar, una còpia nostra.
- **Mida de la còpia**: uns 45 a 50 GB de z13 a z15 per als Pirineus i els Alps, estimats amb els índexs dels arxius. L'arxiu `6-33-23` va sortir a zero i no està explicat. A 0,015 dòlars per GB i mes ([preus d'R2](https://developers.cloudflare.com/r2/pricing/)), menys d'un dòlar al mes.

## Risc i com es desfà

- **Fluïdesa al mòbil**: és el risc principal i no s'ha provat en cap mòbil real. Si l'iPhone 13 no arriba a SC-006, es prova z14 als mòbils i es demana a l'Alex.
- **Desfer-ho**: el sostre del relleu i el del pendent són dues constants. Tornar-les a z12 i z13 recupera el mapa d'avui.
