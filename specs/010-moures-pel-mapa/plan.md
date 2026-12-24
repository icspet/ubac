# Pla: Moure's pel mapa

Spec: [spec.md](spec.md). Cap dependència nova, cap dada nova i cap límit apujat.

## Peces

- **Càmera desada**: `formatCamera` (`packages/map-engine/src/camera.ts`) escriu la càmera com un hash. `viewState.ts` la desa i la llegeix, `openAt` la posa a l'adreça si no en porta cap, i els límits els comproven `clampLocationHash` i MapLibre, com en un enllaç.
- **Línia oberta**: mentre `holdHash` reté l'adreça, no es desa res. Compara només centre i zoom.
- **2D/3D**: `MapTools.tsx`. Si el mapa es mou, la inclinació espera.
- **On soc**: `useLocation.ts` fa una lectura per toc. `packages/map-engine/src/location/` pinta el punt i el cercle i calcula la càmera arrodonida. `map/inset.ts`, compartit amb el panell de la línia, aparta el punt de llegendes i panells.

## Privadesa

La posició exacta només viu a la memòria del mapa. `window.__ubacMap` existeix només en desenvolupament i en les compilacions de proves i de mesura.

## Proves

Unitàries a `packages/map-engine` i `apps/web/src`; `apps/web/e2e/find-your-way.spec.ts` per a la càmera, els dos botons, la privadesa i les mides de pantalla.

## Pressupost

JS al límit: 419,4 de 420 KB gzip.
