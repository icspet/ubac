# ADR-0008: Les estacions de neu les llegeix el navegador

## Estat

Proposat, 2026-12-28. S'accepta amb la revisió del PR de la spec 020.

## Context

La vista «Stations» (#176, spec 020) ensenya el gruix mesurat a 95 estacions dels Pirineus i dels Alps francesos. L'aplicació encara no té allotjament (#66) ni cap feina diària.

## Decisió

El navegador demana les dades directament a Météo-France i a Meteocat quan es tria la vista. Totes dues ho permeten (`Access-Control-Allow-Origin: *`).

- **Pes**: 375 KB i 13 KB, un cop cada 30 minuts com a molt.
- **Frescor**: la de la font. Meteocat dona la mitja hora anterior.
- Cada font té una funció que la converteix a un tipus comú. El mapa i la targeta no saben d'on ve cada estació.

## Conseqüències

- Sense servidor, clau ni cost.
- Météo-France (OVH) i Meteocat reben la IP de qui obre la vista, i cap lloc.
- Si una font canvia de format o d'adreça, la seva part falla fins al PR següent. La llegenda ho diu i l'altra continua.
- El fitxer francès porta tot l'any: 375 KB per fer-ne servir 75 files.
- **Suïssa no hi cap així.** L'SLF demana que les aplicacions no hi connectin els usuaris directament. Caldrà una còpia nostra, i on es guarda es decideix abans de començar-la. El tipus comú serveix igual per llegir-la.

## Alternatives

- **Una feina programada que ajunta les fonts en un fitxer nostre.** Un fitxer d'uns pocs KB, i serviria per a Suïssa. Demana allotjament i algú que miri quan falla. És el pas següent quan hi hagi Suïssa o #66.
- **Un servidor intermediari.** El mateix, amb més peces i cost.

## Referències

Spec 020, ADR-0006, #176 i #66.
