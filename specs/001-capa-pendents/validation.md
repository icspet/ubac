# Validació de la capa de pendent: resum

Què s'ha mesurat, què en va sortir i què es va decidir. Les taules, els mètodes i els límits sencers són a [validation-detall.md](validation-detall.md), amb els mateixos títols. Les decisions són a [spec.md](spec.md).

## Com està avui

- **La capa compleix SC-002**: 53 de 53 punts de Catalunya són a menys de 3° de la classe de la tessel·la, i cap es llegeix més pla que l'ICGC (2026-12-21).
- **Val per a l'escala de 21 m.** Amb una finestra de 15 m, sis dels 53 punts es llegeixen una classe per sota de l'ICGC. El pitjor és Montsent de Pallars: 35,0° que es pinten com a menys de 30°. Una cara dreta i curta es pot llegir més plana del que és, i la llegenda ho diu.
- **Només s'ha comparat amb l'ICGC a Catalunya.** Per triar el zoom (T011) es van mesurar també l'Aragó, els Pirineus i els Alps francesos i Suïssa. Àustria, Itàlia i Andorra no s'han mesurat.
- **Tots els arxius són dins del límit de 512 MB** (SC-010, apujat el 2026-12-28). Els més grans: `6-33-22`, 343 MB, i `6-34-22`, 278 MB.

## Estudis

| Estudi | Pregunta | Resultat | Decisió |
| --- | --- | --- | --- |
| T010, 2026-12-17 | El pendent a z12 coincideix amb l'ICGC? | No. Quatre dels cinc punts de control hi passen; Pedraforca difereix 4,0° | Passar a dades més fines |
| T011, 2026-12-17 | A quin zoom es calcula? | A escala de 5 m, error mitjà de 2,7° a z12, 1,1° a z13 i 1,7° a z14. A escala de 15 m guanya z12 | z13 a tot arreu |
| T014, 2026-12-18 | Es calcula al navegador o abans? | Al navegador, de 2 a 15 MB i de 0,18 a 6,4 s de CPU per tessel·la. Precalculat, de 48 a 63 KB i de 2 a 5 ms | Precalculat |
| T025, 2026-12-18 | Què costa construir-ho? | Pirineus, 165 MB i 13 minuts. Alps, 892 MB i 41 minuts, amb la memòria cau en part plena | Caixes ajustades a la graella z8 |
| T026, 2026-12-18 | Des de quin zoom es mostra? | En quatre blocs d'alta muntanya, l'àrea de 45° o més pintada és de 2,7 a 3,8 vegades la real a z10 i de 5,5 a 10,2 a z8 | Es mostra des de z10 i es construeix des de z8 |
| T019, 2026-12-19 | Què costa al client? | Canviar els colors, 0,1 ms de mediana per tessel·la, amb un pic de 7,7 ms al mòbil emulat | Cap canvi |
| T018, 2026-12-19 | Les classes a z13 coincideixen amb l'ICGC? | 48 de 53 punts, amb una referència de 15 m | Investigar els cinc que fallen |
| #128, 2026-12-21 | Per què en fallen cinc? | La referència feia servir una altra finestra i un altre punt. Amb la de 21 m passen tots | SC-002 es mesura amb 21 m |
| #128, 2026-12-21 | Val la pena z14? | Afegiria uns 400 MB als Pirineus i no arreglava els cinc punts | Es queda z13 |
| #128, 2026-12-21 | Es poden suavitzar les vores? | MapLibre no ho sap fer, i una cresta de 47° d'un píxel d'ample es quedaria amb el 15 % de l'àrea | Es queden les classes |

Una altra xifra útil de T014: desar els graus en passos de 0,5° en lloc de les classes fa la tessel·la z13 unes quatre vegades més gran (152 KB contra 37).

## Tornar-ho a mesurar

Cal xarxa i, si es llegeix la capa, els arxius construïts a `UBAC_SLOPE_DIR`.

- `pnpm validate:slope` repeteix la comprovació de SC-002. És la que cal passar després de reconstruir les dades.
- `pnpm validate:slope-report` compara uns 220.000 punts fixos: vuit massissos catalans amb el model de 5 m de l'ICGC i vuit dels Alps francesos amb el LiDAR HD de l'IGN. Escriu l'[informe](informe.md): resultats per classe i per massís, cobertura i versió de cada arxiu. S'atura si alguna cosa és pitjor que a l'informe anterior.
- `pnpm slope:seams` busca salts d'altitud a les vores de les tessel·les i on s'ajunten dos models nacionals, i escriu l'[informe](costures.md). Al desembre del 2026 en surten sobretot a les tessel·les ampliades de Croàcia i Bòsnia (7 % dels trams on se'n toquen dues, 4 % on una toca dades fines).
- `pnpm validate:zc`, `validate:hires`, `validate:zmin`, `validate:scan` i `pnpm --filter @ubac/web validate:zmin-pyramid` repeteixen estudis tancats. Només calen si es torna a obrir la decisió. `validate:zc` triga uns 35 minuts.
