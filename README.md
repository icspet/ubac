<p align="center">
  <img src="apps/web/src/ui/ubac-horizontal-dark.svg" alt="Ubac" width="220" />
</p>

<p align="center"><strong>Llegeix la muntanya abans de sortir.</strong><br/>
Mapa 3D per planificar freeride i esquí de muntanya a Europa.</p>

---

## Engegar-ho

Primer cop? Mira [docs/SETUP.md](docs/SETUP.md).

```sh
pnpm install
pnpm dev          # http://localhost:5173
```

### Dades de pendent

Els arxius de pendent (`slope-6-X-Y.pmtiles`, de `pnpm slope:build`) no són al repositori. `pnpm dev`
i `pnpm preview` serveixen la carpeta `UBAC_SLOPE_DIR` a `/slope-data/`, amb peticions de rang. Si
no la defineixes, és `~/ubac-data/slope`, la mateixa que fa servir la construcció. Sense arxius,
l'app funciona igual i el servidor respon 404. Només se serveixen fitxers `.pmtiles` de dins la
carpeta. Les proves e2e fan servir la carpeta de l'arxiu de prova, `apps/web/e2e/fixtures/slope`.
A Windows, atura `pnpm dev` mentre corre `pnpm slope:build`: no es pot reanomenar un fitxer per
sobre d'un arxiu obert, i la construcció acaba amb aquest canvi de nom.

```sh
UBAC_SLOPE_DIR=/una/altra/carpeta pnpm dev
```

El client llegeix els arxius de `VITE_SLOPE_BASE_URL` (per defecte `/slope-data/`). Quan les dades
siguin a R2 només caldrà canviar aquesta URL.

### Dades de noms

Els arxius de noms (`basemap.pmtiles` de `pnpm basemap:extract` i `ubac-muntanya-<regió>.pmtiles` de
`pnpm basemap:muntanya --region pyrenees|alps`) tampoc són al repositori. `pnpm dev` i `pnpm preview`
serveixen la carpeta `UBAC_BASEMAP_DIR` a `/basemap-data/`, igual que el pendent: peticions de rang,
només fitxers `.pmtiles`, 404 si no hi són. Per defecte és `~/ubac-data/basemap`, on escriuen les
dues ordres. Les proves e2e fan servir `apps/web/e2e/fixtures/basemap`.

```sh
UBAC_BASEMAP_DIR=/una/altra/carpeta pnpm dev
```

El client llegeix els arxius de `VITE_BASEMAP_BASE_URL` (per defecte `/basemap-data/`).

Fonts i llicència: els arxius de noms contenen dades d'OpenStreetMap (ODbL 1.0, © OpenStreetMap
contributors, https://www.openstreetmap.org/copyright). `basemap.pmtiles` ve del mapa base de Protomaps
(https://protomaps.com) i `ubac-muntanya-<regió>.pmtiles` el construïm nosaltres amb Planetiler. Els arxius
de prova comesos a `apps/web/e2e/fixtures/basemap/` en porten l'atribució al seu README.

Per construir-los calen eines que no són al repositori: el CLI `pmtiles` de Protomaps (variable
`PMTILES_BIN` si no és al PATH) per a l'extracte, i Java 25 o posterior amb `planetiler.jar` 0.11
(variable `PLANETILER_JAR`, per defecte `<carpeta>/tools/planetiler.jar`) per a la capa de muntanya.
La capa dels Pirineus llegeix l'extracte d'Europa de Geofabrik (uns 36 GB) i triga uns 12 minuts; la dels
Alps, un minut.

`pnpm basemap:extract` només deixa a `basemap.pmtiles` les capes que l'estil dibuixa (`places`, `roads`,
`water`): uns 760 MB per a les dues regions. Amb `--restrip` fa aquest pas sobre l'arxiu que ja hi ha, sense
tornar-lo a baixar, i deixa l'original a `<carpeta>/work/extract/unstripped.pmtiles`.

## Ordres

| Ordre                            | Què fa                                               |
| -------------------------------- | ---------------------------------------------------- |
| `pnpm dev`                       | App web en local                                     |
| `pnpm check`                     | Lint, tipus i proves unitàries                       |
| `pnpm e2e`                       | Proves Playwright: e2e, captures visuals i rendiment |
| `pnpm build && pnpm perf:budget` | Build i pressupost de mida del bundle                |
| `pnpm perf`                      | Mesura fotogrames i càrrega amb la GPU d'aquest PC (`--phone`: des d'un mòbil) |

## Estructura

```text
apps/web                 App React + Vite
packages/map-engine      Estil, fonts de dades i capes de MapLibre
packages/design-tokens   Colors i tipografia de la marca (Nit polar)
specs/                   Specs de Spec Kit: spec, pla i tasques per funció
.claude/                 Agents (creador, revisor), skills i hooks de Claude Code
docs/                    Guia de marca i forma de treballar
```

## Com es treballa

Specs → backlog d'issues → un agent creador obre una PR per tasca → un agent revisor (Sonnet) la revisa → tu fas el merge. Detalls a [docs/WORKFLOW.md](docs/WORKFLOW.md).

## Dades i crèdits

- Relleu: [Mapterhorn](https://mapterhorn.com/attribution) (Copernicus GLO-30 i LiDAR nacionals).
- Tipografia: Atkinson Hyperlegible Next i Mono (OFL), del Braille Institute.

Ubac és una ajuda per planificar. No diu mai que una pala sigui segura: consulta sempre el butlletí d'allaus oficial.
