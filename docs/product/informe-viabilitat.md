> Còpia del document viu https://claude.ai/artifact/SLkckK5FypGibS3aiwHfoY, exportada el 2026-12-14. Si no coincideixen, mana el document viu.

# Una alternativa a FATMAP: viabilitat, dades i producte

14 de desembre de 2026, Alex

## Resum

Fer una web 3D de muntanya per a freeride i esquí de muntanya (skimo) a Europa és factible amb Claude Code i dades obertes, sempre que es comenci per unes poques zones de muntanya amb dades públiques d'alta qualitat (Alps i Pirineus).

- **Viabilitat:** alta per a la web i el 3D; baixa per igualar FATMAP a tot el món, pel cost de la imatge i del contingut.
- **Dades de FATMAP:** imatge comercial WorldView-3 de 40–50 cm, relleu propi de menys de 2 m i guies locals. Avui, als Alps i als Pirineus, les ortofotos i el relleu públics s'hi acosten gratuïtament.
- **Alternatives:** cap substitueix FATMAP sencer. Outmap és la més propera i té el fundador de FATMAP com a assessor.
- **Abast inicial:** freeride i skimo a Europa, començant per 3–4 zones (per exemple Pirineu català, Chamonix–Mont Blanc, Valais, Tirol).
- **Stack:** React + TypeScript + MapLibre GL JS + PMTiles a Cloudflare.
- **Mètode:** spec-driven amb GitHub Spec Kit sobre Claude Code, amb skills, subagents i hooks que fan complir les normes.
- **Primera fita:** una zona en 3D amb pendent, orientació i classes de terreny d'allaus, i una línia de freeride o skimo que es veu volar.

## Què era FATMAP i què va passar

FATMAP era un mapa 3D de muntanya amb imatge satèl·lit d'alta resolució, capes de pendent i orientació, i milers de rutes d'esquí de muntanya, alpinisme, BTT i trekking descrites per guies locals. [Strava el va comprar el gener de 2023 i el va tancar l'1 d'octubre de 2024](https://techcrunch.com/2024/06/26/strava-to-shutter-3d-mapping-platform-fatmap-18-months-after-acquisition).

- Strava va integrar el mapa 3D satèl·lit dins la seva subscripció Premium, però no les guies, graus, fotos ni waypoints de les rutes.
- El motiu declarat va ser el cost de mantenir dos productes.
- El forat que queda és sobretot el de **planificació** (mirar la línia en 3D, pendent, exposició, ressenya de guia), no el de seguiment GPS, que ja cobreixen molts altres.

## D'on treia les dades FATMAP

FATMAP comprava imatge de satèl·lit comercial d'altíssima resolució i en derivava el seu propi relleu; el contingut de rutes el feia una comunitat de professionals de muntanya. És a dir, el seu avantatge eren dades de pagament i feina humana, no codi.

| Capa | Què feien servir | Font |
| --- | --- | --- |
| Imatge | Satèl·lit WorldView-3 de DigitalGlobe (avui Maxar), 40–50 cm | [Eurisy](https://www.eurisy.eu/stories/fatmap-changing-outdoor-mapping-by-combining-satellite-technology-and-local-expertise_198/) |
| Relleu | Models propis de menys de 2 m a les zones de muntanya, fets a partir d'imatge tri-estereoscòpica | [Eurisy](https://www.eurisy.eu/stories/fatmap-changing-outdoor-mapping-by-combining-satellite-technology-and-local-expertise_198/), [Geo Week News](https://www.geoweeknews.com/articles/tech-news-strava-acquires-3d-mapping-platform-fatmap/) |
| Camins, pistes, remuntadors, corbes | Capes vectorials pròpies sobre el 3D (no consta la font exacta; probablement OSM i dades de les estacions) | [Geo Week News](https://www.geoweeknews.com/articles/tech-news-strava-acquires-3d-mapping-platform-fatmap/) |
| Allaus, meteo, condicions | Butlletins d'allaus, meteo històrica i satèl·lits meteorològics, dins un projecte cofinançat per l'ESA (FATMAP Live) | [ESA Business Applications](https://business.esa.int/projects/fatmap-live) |
| Rutes i guies | Guies i professionals locals que escrivien ressenyes i graus | [Eurisy](https://www.eurisy.eu/stories/fatmap-changing-outdoor-mapping-by-combining-satellite-technology-and-local-expertise_198/) |

Avui, a Europa, les ortofotos públiques nacionals (10–50 cm) i els models de relleu de 0,5–2 m són gratuïts en molts països, així que es pot arribar a una qualitat semblant sense comprar imatge, almenys als Alps i al Pirineu.

## Alternatives reals avui

Cap app substitueix FATMAP sencer: l'experiència s'ha fragmentat entre apps que fan bé una part. La més propera en esperit és Outmap, amb l'assessorament del fundador de FATMAP.

| App | El que fa millor | El que li falta | Preu (aprox.) | Plataformes |
| --- | --- | --- | --- | --- |
| [Outmap](https://www.outmap.pro/blog/fatmap-replacement) | 3D, pendent i orientació, imatge d'hivern, rutes d'esquí. Assessorat per Dave Cowell, fundador de FATMAP ([SnowBrains](https://snowbrains.com/the-outmap-app-is-the-clear-successor-to-fatmap-for-backcountry-planning/)) | Cobertura d'hivern limitada, cerca fluixa | Gratuït o Pro 4,99 $/mes (anual) | Web, iOS, Android |
| [Strava](https://techcrunch.com/2024/06/26/strava-to-shutter-3d-mapping-platform-fatmap-18-months-after-acquisition) | Mapa 3D heretat de FATMAP, heatmaps, xarxa social | Feble per a fora pista: sense guies, sense imatge d'hivern ni offline satèl·lit | \~100 $/any | Web, iOS, Android |
| [PeakVisor](https://peakvisor.com/en/news/FATMAP-replacement.html) | El millor 3D mòbil, identificació de cims, offline | Client web dèbil, imatge mediocre | \~32 CAD/any | iOS, Android, web |
| [onX Backcountry](https://www.onxmaps.com/insights/fatmap-alternatives) | Pendent, butlletins d'allaus, 4.000 línies de Beacon Guidebooks | Només Nord-amèrica | Freemium, 30–100 $/any | iOS, Android, web |
| CalTopo | Planificació professional a l'escriptori, moltes capes | Complicat, 3D lent | 20–100 $/any | Web, mòbil |
| Gaia GPS | Interfície agradable, moltes capes | Sense 3D a iOS, car | \~60 $/any | Web, mòbil |
| Relief Maps / RealityMaps | Motor 3D bonic, AR, Sentinel-2 | UI poc polida, focus europeu | Freemium | iOS, Android |
| [AltiMap](https://apps.apple.com/app/id6796680018) | App nova (2025–26): 3D, pendent, sol, offline | Desenvolupador individual, fonts de dades no declarades | Pro 40 $/any | iOS |

Preus i valoracions de [la comparativa de Matt Ruta (des. 2024)](https://mattruta.com/2024/12/07/replacing-fatmap/), excepte on s'indica una altra font.

**Lectura per al projecte:** el mercat té bones peces però cap té alhora 3D web fluid, imatge d'hivern, contingut de rutes curat i un disseny de nivell "Flighty". Aquest és l'espai lliure, i és més petit del que sembla: Outmap ja hi juga amb gent de l'antic FATMAP.

## Viabilitat del projecte

És factible fer una web 3D de muntanya molt bonica amb dades obertes i Claude Code; el que no és factible és igualar FATMAP a escala global. FATMAP tenia un equip de desenes de persones, imatge satèl·lit comprada i anys de contingut de guies. Un projecte personal pot arribar molt lluny si redueix l'abast a una regió.

- **Fàcil avui:** terreny 3D al navegador amb MapLibre, ombrejat, corbes de nivell, pendent i orientació calculats del relleu, traces GPX, perfils d'elevació. Tot això ja existeix com a peces obertes.
- **Mitjà:** un disseny de nivell Flighty (animacions de càmera, tipografia, estats, transicions), mode offline, planificador de rutes que s'enganxa als camins.
- **Difícil:** imatge satèl·lit d'alta resolució i d'hivern a escala mundial (és cara i té llicències restrictives), contingut de rutes curat (és feina humana, no codi) i una app mòbil nativa amb 3D fluid.

**Recomanació:** començar només per la web, centrada en freeride i skimo a Europa. En lloc de cobrir tot el continent alhora, obrir 3–4 zones aparador amb dades públiques excel·lents (Pirineu català, Chamonix–Mont Blanc, Valais, Tirol) i afegir zones a mesura que el pipeline de dades estigui automatitzat. Fora d'aquestes zones, el mapa funciona igualment amb relleu de 30 m i Sentinel-2.

## Fonts de dades i llicències

Amb dades obertes es cobreix gairebé tot per a Catalunya i el Pirineu; el punt feble és la imatge satèl·lit global i d'hivern, que per a ús comercial es paga.

| Capa | Font recomanada | Resolució | Llicència | Ús comercial |
| --- | --- | --- | --- | --- |
| Relleu global | [Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/) | 30 m | Llicència Copernicus, gratuïta | Sí, amb atribució |
| Relleu global en tessel·les a punt per a MapLibre | [Mapterhorn](https://protomaps.com/blog/mapterhorn-terrain/) (PMTiles, codificació Terrarium) | 30 m global, fins a 0,5 m en països europeus ([tutorial](https://dev.to/mierune/building-a-3d-map-application-using-mapterhorn-terrain-data-elo)) | Dades obertes, cal atribuir "© Mapterhorn" | Probablement sí; cal confirmar la llicència de cada font |
| Relleu de Catalunya | [ICGC, models d'elevacions](https://www.icgc.cat/en/Geoinformation-and-Maps/Data-and-products/Elevations/Territorial-elevations/Elevation-models) | 0,5 m, 1 m i 5 m | CC BY 4.0 | Sí, amb atribució |
| Ortofoto Espanya | [PNOA (IGN)](https://wiki.openstreetmap.org/wiki/PNOA) | 25–50 cm | CC BY 4.0 | Sí, amb atribució |
| Ortofoto Catalunya | [ICGC ortofoto](https://www.icgc.cat/en/Geoinformation-and-Maps/Data-and-products/Image/Local-orthophoto) | Fins a 25 cm | CC BY 4.0 | Sí |
| Satèl·lit global sense núvols | [EOX Sentinel-2 cloudless](https://cloudless.eox.at/documentation/license) | 10 m | CC BY-NC-SA 4.0 | Només amb llicència comercial de pagament |
| Satèl·lit global d'alta resolució | [MapTiler Cloud](https://www.maptiler.com/cloud/pricing/), Mapbox o [Cesium ion](https://cesium.com/platform/cesium-ion/pricing/) (Bing/Google) | Submètrica | Propietària, per sessions | Pla de pagament (MapTiler des de 30 $/mes; Cesium des de 149 $/mes) |
| Camins, refugis, pistes, cims | OpenStreetMap | Vectorial | ODbL | Sí; les dades derivades han de quedar obertes |
| Butlletí d'allaus | ICGC (Pirineu català) i [EAWS en format CAAML v6](https://avalanche.report/bulletins/2026-02-25/2026-02-25_EUREGIO_en_CAAMLv6.xml) (Alps) | Per zona | Varia per servei | Cal demanar-ho a cada servei |
| Meteo i neu | Open-Meteo, AEMET, Meteocat, cobertura de neu de Copernicus | Varia | Varia (Open-Meteo és gratuït només per a ús no comercial, aproximat) | Varia |
| Rutes curades | Pròpies o de la comunitat | No aplica | Teves | El valor real del producte |

**Pendent i orientació:** no cal cap proveïdor. Es calculen del relleu, al navegador amb un shader o prèviament com a raster. És la capa més valuosa per a l'esquí de muntanya i és gratis.

**Imatge d'hivern:** és el que més es trobava a faltar de FATMAP. Les opcions són ortofotos d'hivern puntuals (ICGC en té de vols concrets) o composicions Sentinel-2 hivernals pròpies (10 m, gratuïtes, però cal processar-les).

**Europa, país per país:** les ortofotos nacionals obertes cobreixen les zones clau de freeride i skimo amb resolució de 10–50 cm.

| País | Ortofoto | Resolució | Llicència |
| --- | --- | --- | --- |
| Suïssa | [swisstopo SWISSIMAGE](https://www.swisstopo.admin.ch/en/orthoimage-swissimage-10) | 10 cm a les valls, 20–25 cm als Alps | Dades obertes de swisstopo (cal confirmar les condicions d'ús comercial) |
| França | [IGN BD ORTHO](https://www.data.gouv.fr/datasets/bd-ortho-r) | 20 cm | Licence Ouverte 2.0 (Etalab), permet reutilització comercial |
| Espanya | [PNOA](https://wiki.openstreetmap.org/wiki/PNOA) | 25–50 cm | CC BY 4.0 |
| Catalunya | [ICGC](https://www.icgc.cat/en/Geoinformation-and-Maps/Data-and-products/Image/Local-orthophoto) | Fins a 25 cm | CC BY 4.0 |
| Àustria, Itàlia, Noruega i altres | Serveis nacionals i regionals ([llista de l'OSM wiki](https://wiki.openstreetmap.org/wiki/Aerial_Imagery)) | Varia | Varia per país i regió; cal revisar-ho una a una |

El relleu d'alta resolució europeu ja ve unificat a [Mapterhorn](https://protomaps.com/blog/mapterhorn-terrain/), que prioritza els models nacionals europeus (fins a 0,5 m a Suïssa).

## Capes clau per a freeride i skimo

Per a freeride i skimo, el valor no és el mapa bonic sinó llegir el terreny d'allaus; quasi totes aquestes capes es poden calcular a partir del relleu i dades obertes.

| Capa | Per a què serveix | Com obtenir-la |
| --- | --- | --- |
| Pendent (graus, amb trams de 30°, 35°, 40°, 45°) | Saber on es pot desencadenar una allau | Calculada del relleu, en shader |
| Orientació | Creuar-la amb la rosa d'orientacions del butlletí | Calculada del relleu |
| Classes de terreny ATES (simple, exigent, complex) | Exposició global d'una línia | [AutoATES v2](https://nhess.copernicus.org/articles/24/1779/2024/), codi obert, amb relleu i densitat de bosc; cal validar-lo localment |
| Butlletí d'allaus per zona i orientació | Perill del dia | Serveis EAWS en [CAAML v6](https://avalanche.report/bulletins/2026-02-25/2026-02-25_EUREGIO_en_CAAMLv6.xml), ICGC, Météo-France, SLF |
| Remuntadors i pistes | Accés al freeride des d'estacions | OpenStreetMap (`aerialway`, `piste:type`) |
| Sol i ombra per hora | Qualitat de la neu, transformació, finestra horària | Calculat de la posició del sol i el relleu |
| Imatge d'hivern | Veure cornises, roca, canals | Composicions Sentinel-2 hivernals pròpies |
| Línies curades (descens, pujada, grau, ressenya) | El contingut que diferencia l'app | Pròpies, de guies o de la comunitat |

Tot el que és seguretat ha de citar la font oficial i deixar clar que és una ajuda a la planificació, no una decisió.

## Stack tècnic recomanat

La base recomanada és MapLibre GL JS sobre React i TypeScript, amb tessel·les estàtiques PMTiles en un emmagatzematge barat: és obert, sense pagar per visita i prou potent per a terreny 3D. MapLibre GL JS ja és a la versió 6.x i suporta globus, terreny, cel i relleu en color ([newsletter d'agost de 2026](https://maplibre.org/news/2026-09-02-maplibre-newsletter-august-2026/)).

| Peça | Tria | Per què |
| --- | --- | --- |
| Llenguatge i build | TypeScript + Vite + React | Ràpid, tipat, l'ecosistema que Claude Code domina millor |
| Motor de mapa | MapLibre GL JS | Codi obert, terreny 3D i globus, sense cost per càrrega. Alternativa: Mapbox GL JS (més efectes, però de pagament per càrrega) |
| Capes analítiques | Shaders propis o deck.gl | Pendent, orientació i traces animades |
| Mapa base | Protomaps (OSM en PMTiles) amb estil propi | Un sol fitxer, sense servidor de tessel·les |
| Relleu | Mapterhorn + ICGC 1–5 m per a Catalunya | Gratuït i d'alta qualitat on importa |
| Allotjament | Cloudflare Pages + R2 (o Vercel) | Les tessel·les són fitxers estàtics; cost gairebé zero al principi |
| Interfície | Tailwind + Radix UI + Motion | Components accessibles i animacions amb molles, clau per a l'efecte "Flighty" |
| Dades d'usuari (més endavant) | Supabase (Postgres + PostGIS + auth) | Rutes, favorits i comptes sense muntar backend |
| Qualitat | ESLint, Prettier, Vitest, Playwright, GitHub Actions | Proves automàtiques a cada PR |
| Mòbil (fase 2) | Capacitor per reutilitzar la web, o Expo + MapLibre React Native | Capacitor és el camí curt; natiu dona més fluïdesa |

**Com treballar amb Claude Code:** un `CLAUDE.md` amb les normes del projecte (estil, estructura, com provar), un sistema de disseny escrit (colors, tipografia, espais, moviment) des del primer dia, PRs petites amb proves, i les skills de disseny que ja tens disponibles (frontend-design, impeccable, apple-motion) per mantenir el llistó visual.

## Metodologia: spec-driven amb Claude Code

La proposta és fer servir [GitHub Spec Kit](https://github.github.com/spec-kit/upgrade.html) amb la integració de Claude, i embolcallar-lo amb skills, subagents i hooks propis del projecte. Spec Kit defineix el cicle; Claude Code fa complir les normes.

1. **Constitució:** principis del producte i del codi (`.specify/memory/constitution.md`): rendiment 3D, accessibilitat, seguretat en la informació d'allaus, llicències de dades, sistema de disseny.
2. **Especificar** (`/speckit.specify`): què i per què, amb històries d'usuari i criteris d'acceptació, una carpeta per funcionalitat a `specs/NNN-nom/`.
3. **Aclarir:** llistar ambigüitats abans de dissenyar.
4. **Planificar** (`/speckit.plan`): arquitectura, model de dades, decisions (ADR).
5. **Tasques:** passos petits, cadascun lligat a un criteri de la spec.
6. **Implementar i verificar:** una PR per tasca, amb proves que comproven els criteris.
7. **Analitzar:** revisar que spec, pla, tasques i codi encara diuen el mateix.

Les fonts sobre SDD adverteixen de dos riscos: convertir-ho en burocràcia i escriure specs tan detallades que són pseudocodi ([resum de l'ecosistema 2026](https://dev.to/krlz/spec-driven-development-in-2026-what-it-is-the-tooling-and-how-teams-actually-use-it-2fk2)). La regla pràctica: specs curtes per a funcionalitats, i prototips ràpids sense spec quan cal explorar (per exemple, provar un shader).

**El "harness" de Claude Code** ([guia oficial d'extensions](https://code.claude.com/docs/en/features-overview.md)):

| Peça | Què hi posaríem |
| --- | --- |
| `CLAUDE.md` (menys de 200 línies) | Ordres de build i test, estructura del repo, normes que s'apliquen sempre |
| `.claude/rules/` | Normes per carpeta: estil dels shaders, de la UI, del pipeline de dades |
| Skills del projecte | `design-system` (tokens, motion, estil Flighty), `map-style` (com afegir capes), `data-licensing` (com afegir una font i la seva atribució), `release` |
| Subagents | `spec-reviewer`, `ui-critic` (fa captures i revisa el disseny), `perf-auditor` (FPS i memòria del 3D), `data-pipeline` |
| Hooks | Lint i typecheck després de cada edició, bloquejar edicions a `.env` i a dades de tercers, executar les proves abans d'acabar |
| MCP | Playwright o navegador per veure la UI de veritat; GitHub |
| CI (GitHub Actions) | Proves, proves visuals de captures, pressupost de mida del bundle i de rendiment |

Les instruccions a `CLAUDE.md` o a una skill són peticions; el que s'ha de complir sempre va en un hook o a la CI.

## Estructura del repo

Un monorepo amb pnpm i Turborepo, pensat des del primer dia per tenir web, app mòbil i pipeline de dades com a peces separades que comparteixen el motor de mapa i el sistema de disseny.

```
freeride-map/
├─ apps/
│  ├─ web/                 # React + Vite, la web pública
│  └─ mobile/              # més endavant: Capacitor o Expo
├─ packages/
│  ├─ map-engine/          # MapLibre, capes, shaders de pendent/orientació/ATES
│  ├─ geo/                 # càlculs purs: perfils, desnivell, sol, GPX
│  ├─ ui/                  # components (Radix + Motion)
│  └─ design-tokens/       # colors, tipografia, espais, corbes de moviment
├─ data-pipeline/          # Python + GDAL: DEM, ortofotos, PMTiles, AutoATES
│  └─ sources/             # una fitxa per font: URL, llicència, atribució
├─ specs/                  # Spec Kit: 001-terreny-3d/, 002-linies/ ...
├─ docs/
│  ├─ adr/                 # decisions d'arquitectura
│  └─ design/              # sistema de disseny, referències visuals
├─ .specify/               # constitució i plantilles de Spec Kit
├─ .claude/
│  ├─ skills/  agents/  rules/
│  └─ settings.json        # hooks i permisos
├─ .github/workflows/      # CI: lint, tests, proves visuals, rendiment
└─ CLAUDE.md
```

- **Separació clara:** la lògica geogràfica pura (`geo`) es prova amb tests unitaris ràpids; el mapa (`map-engine`) amb proves visuals; la UI amb Playwright.
- **Dades fora del codi:** les tessel·les no van al repo, es generen al pipeline i es pugen a R2. El repo només guarda com generar-les i les llicències.
- **El nom `freeride-map` és provisional.**

## Per on començar: primera fita i roadmap

La primera fita és una web que obre una zona aparador (per exemple Chamonix–Mont Blanc o el Pirineu català) en 3D, amb pendent, orientació i classes ATES, on una línia de freeride o skimo es veu volar per sobre del terreny. És petita, es pot ensenyar a qualsevol i posa a prova el que és difícil (rendiment 3D i qualitat visual) abans d'invertir en la resta.

1. **Fonaments (1–2 setmanes).** Monorepo, `CLAUDE.md`, Spec Kit amb la constitució, skills, hooks i CI, i el document del sistema de disseny (paleta, tipografia, motion).
2. **Fita 1: el terreny (2–3 setmanes).** Una zona en 3D amb ortofoto nacional, ombrejat, corbes, pendent i orientació, càrrega de GPX amb perfil i flyover animat. Desplegada en una URL pública.
3. **Fita 2: línies (3–4 setmanes).** Fitxa de línia molt cuidada (estil Flighty: desnivell, pendent màxim, orientació, ATES, millor hora), 20–30 línies de freeride i skimo curades a mà, cerca de cims i remuntadors.
4. **Fita 3: condicions.** Butlletí d'allaus del dia per zona i orientació, meteo de muntanya i sol per hora.
5. **Fita 4: més zones.** Pipeline automatitzat per afegir zones d'Europa d'una en una.
6. **Fita 5: comptes i planificador.** Dibuixar línies, desar-les i compartir-les.
7. **Fita 6: mòbil.** Offline i GPS, primer amb Capacitor.

Les durades són estimacions per a una persona amb Claude Code a temps parcial; no estan basades en cap dada.

## Limitacions i riscos

El risc principal no és tècnic: és el cost de la imatge satèl·lit global i la feina de crear contingut de rutes.

| Limitació | Impacte | Com mitigar-ho |
| --- | --- | --- |
| Imatge satèl·lit global de qualitat | Els plans gratuïts són només per a ús no comercial; els comercials cobren per sessió ([MapTiler](https://www.maptiler.com/cloud/pricing/), [Cesium](https://cesium.com/platform/cesium-ion/pricing/)) | Començar amb ortofotos públiques (ICGC, PNOA) i ampliar regió a regió |
| Imatge d'hivern | Gairebé ningú la té; era el gran valor de FATMAP | Composicions Sentinel-2 hivernals pròpies, vols d'hivern puntuals |
| Rendiment 3D al mòbil | El terreny 3D consumeix bateria i memòria; MapLibre Native encara no té globus ([newsletter](https://maplibre.org/news/2026-09-02-maplibre-newsletter-august-2026/)) | Limitar exageració i nivell de detall, provar en mòbils modestos des del principi |
| Contingut de rutes | Sense rutes, és un mapa bonic més | Curar poques rutes molt bé; més endavant, rutes d'usuaris i guies |
| Llicència ODbL d'OSM | Les bases de dades derivades d'OSM han de ser obertes | Mantenir les rutes pròpies separades de les dades d'OSM |
| Responsabilitat en seguretat | Un mapa de pendent o allaus pot induir a error en terreny perillós | Avisos clars, citar sempre la font oficial del butlletí, no inventar riscos |
| Abast | La temptació és fer-ho tot | Una regió, un esport (esquí de muntanya) i una fita alhora |

## Producte: clients i mercat

El mercat d'entrada és el freeride i l'esquí de muntanya als Alps i als Pirineus, en anglès, francès, alemany, castellà i català: és on FATMAP era més estimat i on els usuaris ja paguen per eines de planificació. Aquesta secció és qualitativa; no he trobat xifres fiables de mida de mercat.

| Segment | Què valora | Disposició a pagar |
| --- | --- | --- |
| Esquiadors de muntanya i splitboarders | Pendent, orientació, allaus, imatge d'hivern, línies curades | Alta: ja paguen 30–100 $/any per Outmap, onX o CalTopo |
| Alpinistes i trekkers | Ruta en 3D, refugis, desnivell, temps | Mitjana |
| Corredors de muntanya i BTT | Perfil, flyover per compartir, comparar curses | Mitjana; Strava ja els cobreix en part |
| Guies i escoles de muntanya | Preparar sortides, ensenyar el terreny als clients | Alta, en format professional |
| Curses i esdeveniments (trail, skimo) | Visualització 3D del recorregut per a la web de la cursa | Alta, per projecte |
| Turisme i estacions | Mapes 3D d'una vall o comarca per a webs i pantalles | Alta, B2B |
| Refugis i federacions (FEEC) | Mapes de la xarxa de refugis i itineraris | Mitjana, potser via subvenció |

Si no es vol monetitzar, un projecte obert i gratuït per al Pirineu, sostingut per donacions o una petita col·laboració institucional, és perfectament viable i encaixa amb les llicències obertes de les dades.

## Altres idees

La idea que més diferenciaria el projecte és convertir el mapa en una eina per decidir "on vaig demà", no només per mirar el terreny.

- **"On hi ha bona neu demà":** creuar orientació, altitud, sol i meteo per suggerir vessants. Cap app ho fa bé.
- **Simulació de sol i ombra per hora:** veure quan una canal rep sol o quan es transforma la neu.
- **Flyover compartible com a vídeo:** la teva activitat de Garmin o Strava convertida en un vídeo 3D bonic per a xarxes. Tens Garmin connectat aquí, així que es podria provar amb les teves pròpies activitats.
- **Fitxes de ruta estil Flighty:** una vista "live" mentre fas la ruta, amb temps fins al cim, desnivell que falta i hora de posta de sol.
- **Imatge d'hivern pròpia:** composicions Sentinel-2 de cada hivern, com a capa diferencial.
- **Comparar anys:** la mateixa vall amb la neu de fa cinc hivernades.
- **Mode guia:** compartir un enllaç de sortida amb clients, amb la ruta i el pla B.
- **Codi obert:** publicar el visor com a projecte obert atrauria col·laboradors i encaixa amb les dades.

## Fonts

- [TechCrunch: Strava tanca FATMAP (juny 2024)](https://techcrunch.com/2024/06/26/strava-to-shutter-3d-mapping-platform-fatmap-18-months-after-acquisition)
- [Matt Ruta: Replacing FATMAP (des. 2024)](https://mattruta.com/2024/12/07/replacing-fatmap/)
- [SnowBrains: Outmap com a successor de FATMAP (nov. 2025)](https://snowbrains.com/the-outmap-app-is-the-clear-successor-to-fatmap-for-backcountry-planning/)
- [Outmap: preus i funcions](https://www.outmap.pro/blog/fatmap-replacement)
- [onX: alternatives a FATMAP](https://www.onxmaps.com/insights/fatmap-alternatives)
- [AltiMap a l'App Store](https://apps.apple.com/app/id6796680018)
- [MapLibre newsletter, agost 2026](https://maplibre.org/news/2026-09-02-maplibre-newsletter-august-2026/)
- [Protomaps: Mapterhorn](https://protomaps.com/blog/mapterhorn-terrain/)
- [Tutorial MapLibre + Mapterhorn](https://dev.to/mierune/building-a-3d-map-application-using-mapterhorn-terrain-data-elo)
- [Copernicus DEM a AWS](https://registry.opendata.aws/copernicus-dem/)
- [ICGC: models d'elevacions](https://www.icgc.cat/en/Geoinformation-and-Maps/Data-and-products/Elevations/Territorial-elevations/Elevation-models)
- [OSM wiki: PNOA](https://wiki.openstreetmap.org/wiki/PNOA)
- [EOX Sentinel-2 cloudless: llicència](https://cloudless.eox.at/documentation/license)
- [MapTiler Cloud: preus](https://www.maptiler.com/cloud/pricing/)
- [Cesium ion: preus](https://cesium.com/platform/cesium-ion/pricing/)
- [Butlletí EAWS en CAAML v6 (exemple)](https://avalanche.report/bulletins/2026-02-25/2026-02-25_EUREGIO_en_CAAMLv6.xml)
- [Eurisy: com FATMAP combinava satèl·lit i coneixement local](https://www.eurisy.eu/stories/fatmap-changing-outdoor-mapping-by-combining-satellite-technology-and-local-expertise_198/)
- [Geo Week News: Strava compra FATMAP](https://www.geoweeknews.com/articles/tech-news-strava-acquires-3d-mapping-platform-fatmap/)
- [ESA: projecte FATMAP Live](https://business.esa.int/projects/fatmap-live)
- [swisstopo SWISSIMAGE](https://www.swisstopo.admin.ch/en/orthoimage-swissimage-10)
- [IGN BD ORTHO a data.gouv.fr](https://www.data.gouv.fr/datasets/bd-ortho-r)
- [AutoATES v2.0 (NHESS, 2024)](https://nhess.copernicus.org/articles/24/1779/2024/)
- [GitHub Spec Kit: guia d'actualització](https://github.github.com/spec-kit/upgrade.html)
- [Spec-driven development el 2026](https://dev.to/krlz/spec-driven-development-in-2026-what-it-is-the-tooling-and-how-teams-actually-use-it-2fk2)
- [Claude Code: extensions (skills, subagents, hooks)](https://code.claude.com/docs/en/features-overview.md)
