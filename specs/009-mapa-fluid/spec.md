# Feature Specification: Mapa fluid

**Created**: 2026-12-22
**Input**: Targeta #240. Petició de l'Alex: en canviar de vista o de regió els colors surten tard i a trossos, l'entrada a Avalanche s'encalla i el relleu es veu borrós.

## Què ha de veure l'Alex

- En canviar de vista o de regió, els colors de Slope, Elevation i Avalanche surten tots alhora amb una fosa suau.
- Mentre no hi són, la llegenda diu que es carreguen.
- El relleu és més nítid a la pantalla de l'ordinador, i una mica més contrastat a tot arreu.

## Requirements

- **FR-001**: En triar una vista de color, una regió, un lloc al cercador, un GPX o el dia del butlletí, els colors MUST amagar-se fins que la vista té totes les tessel·les, i llavors entrar amb una fosa de 300 ms. Elegir una regió MUST demanar ja les tessel·les de pendent o d'altitud del destí.
- **FR-002**: L'espera MUST tenir un límit: 2 s amb el mapa quiet. Després es mostra el que hi ha i la resta apareix quan arriba (excepció: FR-009).
- **FR-003**: Mentre falten colors, la llegenda MUST dir-ho sense moure cap control (constitució I: un terreny sense pintar no es pot llegir com a planer). Un error es continua dient com fins ara. Si falla una tessel·la dels colors, la llegenda MUST dir «Colours incomplete» («Incomplete» a Avalanche), a qualsevol zoom, mentre la tessel·la no hagi arribat ni hagi sortit de la vista (#245). MapLibre no torna a demanar una tessel·la fallida: es torna a demanar en moure el mapa amb la mà, en tornar la connexió (`online`) i en triar la vista. A Slope, si no es pot llegir l'índex de l'arxiu, també diu «Colours incomplete», i «No slope data here yet» queda només per al terreny que l'arxiu no té. Un error que no és d'una tessel·la (el GeoJSON del butlletí) es diu fins al vol següent o fins que es torni a triar la vista.
- **FR-004**: Moure el mapa amb la mà MUST NOT amagar res (excepció: FR-009).
- **FR-005**: Amb `prefers-reduced-motion` no hi ha fosa: els colors surten alhora i prou.
- **FR-006**: Les capes del butlletí s'afegeixen el primer cop que es tria la vista i després només s'amaguen. Amagades, no responen a cap toc i no es demana res del butlletí (spec 007, FR-007).
- **FR-007**: En pantalles de més d'un píxel per píxel CSS, l'ombrejat (no la forma 3D ni els colors d'altitud) MUST llegir un nivell més fi amb el mapa quiet. Durant un vol es dibuixa el d'abans. Als mòbils (punter gruixut o menys de 721 px d'ample) no canvia res fins que es mesuri en un telèfon de debò.
- **FR-008**: L'ombrejat a partir del zoom 9 MUST tenir `hillshade-exaggeration` 0,55 (abans 0,38), a tots els dispositius; al zoom 5 continua a 0,9. El 2026-12-22 l'Alex va triar la captura del mig entre 0,38, 0,55 i 0,75 sobre l'Aneto.
- **FR-009** (#259, constitució I): quan canvia el que pinta una vista (el dia del butlletí, o tornar a Avalanche), els colors d'abans MUST continuar amagats fins que la font s'ha tornat a llegir un cop, encara que passin els 2 s o es mogui el mapa amb la mà. Mentrestant la llegenda diu «Loading». Una tessel·la que no es pot llegir no dibuixa res i la llegenda diu «Incomplete». Mentre les regions es llegeixen no s'hi aplica cap altre canvi: MapLibre dona la font per llegida amb la primera de dues respostes. Quan acaba s'aplica només l'últim estat. La primera vegada que s'obre la vista no hi ha cap dia vell per amagar i el límit de 2 s val, però la llegenda no s'acaba fins que les regions tenen el dia.
- **FR-010** (#259): amb el mapa quiet es llegeixen la capçalera i els directoris de l'arxiu de relleu per als dos nivells de zoom següents sota el centre, i cap tessel·la. Són uns 36 KB com a molt la primera vegada en una regió i uns 20 KB en una zona nova; les mateixes tessel·les no es tornen a llegir, i una regió sense arxiu (404) queda apuntada. Si el navegador demana estalviar dades (`navigator.connection.saveData`) no es llegeix res. Safari i Firefox no ho diuen, o sigui que a l'iPhone es llegeix sempre.
- **FR-011**: La roda del ratolí MUST fer un sol moviment continu al voltant del punter, sense aturar-se entre osques. Quatre osques són un nivell de zoom. Girar-la al revés respon a l'instant, i prémer el mapa l'atura. El trackpad, el pessic i qui demana menys moviment queden com a MapLibre.
- **FR-012**: La llum de l'ombrejat MUST venir sempre del nord-oest del terreny, i no de la pantalla: una cara manté el to en girar el mapa.

## Límit conegut

MapLibre no fa cap fosa de tessel·les ràster sobre el terreny 3D, i no redibuixa el terreny durant una transició de pintura. Per això la fosa és una còpia del mapa que s'esvaeix sobre el canvi. Els trossos nous que entren en moure el mapa a mà, o després del límit de 2 s, apareixen sense fosa, com fins ara. La proposta de la targeta demanava que també hi entressin amb fosa: queda per fer.
