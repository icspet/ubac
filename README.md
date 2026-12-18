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

## Ordres

| Ordre                            | Què fa                                               |
| -------------------------------- | ---------------------------------------------------- |
| `pnpm dev`                       | App web en local                                     |
| `pnpm check`                     | Lint, tipus i proves unitàries                       |
| `pnpm e2e`                       | Proves Playwright: e2e, captures visuals i rendiment |
| `pnpm build && pnpm perf:budget` | Build i pressupost de mida del bundle                |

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
