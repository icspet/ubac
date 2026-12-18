# Arxiu de pendents de prova

`slope-6-32-23.pmtiles` és un tros de l'arxiu real `slope-6-32-23.pmtiles` construït per
`pnpm slope:build --region pyrenees` (T025). CI i l'e2e el fan servir en lloc de les dades del
portàtil (T027, SC-008). Les tessel·les són còpies byte a byte de les reals, i les metadades són
les de l'arxiu real (`name`, `attribution`, `boxes`, `sources`...) més una clau `fixture` que diu
d'on surten. Els límits i el centre de la capçalera també són els reals: el client veu un arxiu de
la regió sencera on gairebé totes les tessel·les falten.

## Les tessel·les

| Tessel·la | Què és | Per què |
| --- | --- | --- |
| `13/4110/3021` | Cim de l'Aneto, la glacera i la cara nord | Té les cinc classes, un 12% dels píxels a 45° o més |
| `13/4109/3021`, `13/4111/3021` | La Maladeta a l'oest i la tessel·la de l'est | Una tessel·la z13 fa 1024 px d'ample a z14 i la finestra de l'e2e en fa 1440 |
| `12/2054/1510` i `12/2055/1510`, i d'aquí `11/1027/755` a `8/128/94` | Els pares de les tres fins a Zp (z8) | Prova la piràmide: cada píxel és la classe més alta dels 2x2 fills |
| `13/4097/3002` | Centre de Tarbes, a la plana de l'Adour | Tota de classe 0: hi ha dades però no hi ha pendent de 30° o més |

La tessel·la de Tarbes no té pares a l'arxiu de prova: mirada per sota de z13, aquella zona es veu
com a fora de cobertura. Les tessel·les z13 que toquen aquestes quatre tampoc hi són.

## Com es torna a fer

```sh
pnpm slope:build --region pyrenees   # si cal, unes hores la primera vegada
pnpm slope:fixture
```

`pnpm slope:fixture` llegeix `UBAC_SLOPE_DIR` (per defecte `~/ubac-data/slope`) i el seu
`manifest.json`, no fa cap petició de xarxa, escriu aquest arxiu i reescriu la secció de sota. Amb
la mateixa construcció dona els mateixos bytes. Falla si la carpeta no existeix, si el manifest no
correspon a l'arxiu, si l'arxiu es va construir amb un codi diferent de l'actual (llavors cal
`pnpm slope:build --region pyrenees --force`, o `--allow-stale` per fer-lo igualment), si falta una
tessel·la, si la de Tarbes deixa de ser plana o si l'arxiu passa de 500 000 bytes. El test
`packages/slope-build/src/fixture-committed.test.ts` comprova la mida, les tessel·les, les classes
i que aquest README porti la versió de la font que hi ha a les metadades.

## Versió de la font

Aquesta secció la reescriu `pnpm slope:fixture`.

- Arxiu de prova: 488020 bytes, 10 tessel·les.
- Arxiu d'origen `slope-6-32-23.pmtiles`, construït el `2026-12-18T17:15:39.323Z` amb node `v24.14.0`.
- Hash del codi i dels llindars: `f7b84ba857ff4f462e1f02b25e054d64ea1eaa49f8ca0acbfed5c9c3d29df090`.
- Mapterhorn `6-32-23.pmtiles`: ETag `"02727c2912042b120694175173b99f02-2339"`, modificat el `Sat, 12 Sep 2026 19:48:27 GMT`.
