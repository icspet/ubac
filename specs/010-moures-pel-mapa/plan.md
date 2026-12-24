# Pla: Moure's pel mapa

Spec: [spec.md](spec.md). Cap dependència nova ni cap dada nova.

## Peces

- **Càmera desada**: `formatCamera` (`packages/map-engine/src/camera.ts`) escriu la càmera com un hash. `viewState.ts` la desa i la llegeix, `openAt` la posa a l'adreça si no en porta cap, i els límits els comproven `clampLocationHash` i MapLibre, com en un enllaç.
- **Línia oberta**: mentre `holdHash` reté l'adreça, no es desa res. Compara només centre i zoom.
- **2D/3D**: `MapTools.tsx`. Si el mapa es mou, la inclinació espera.
- **On soc**: `useLocation.ts` fa una lectura per toc. `packages/map-engine/src/location/` pinta el punt i el cercle i calcula la càmera arrodonida. `map/inset.ts`, compartit amb el panell de la línia, aparta el punt de llegendes i panells.

## Targeta del punt (història 4)

- **Format**: `views/address.ts` llegeix i escriu `point`, escriu el text de les coordenades i diu la càmera d'un enllaç sense hash.
- **Estat**: `App.tsx` guarda el punt fixat. `PointReadout.tsx` l'informa, `useAddress.ts` i «Copy link» l'escriuen. Mentre la targeta no hi és (avalanche, dibuix), no hi ha punt.
- **Obrir**: `MapView.tsx` obre sobre el punt si l'adreça no diu cap lloc, i l'aparta de la llegenda amb `map/inset.ts`, com «on soc».
- **Color i còpia**: `SlopeSwatch.tsx` (també a la llegenda) i `CopyButton.tsx` (també a «Copy link»).
- La targeta es torna a col·locar a cada dibuix del mapa en què el punt canvia de píxel, perquè el relleu d'un enllaç arriba després de la targeta.

## Privadesa

La posició exacta només viu a la memòria del mapa. `window.__ubacMap` existeix només en desenvolupament i en les compilacions de proves i de mesura.

## Proves

Unitàries a `packages/map-engine` i `apps/web/src`; `apps/web/e2e/find-your-way.spec.ts` per a la càmera, els dos botons, la privadesa i les mides de pantalla.

## Pressupost

L'Alex va apujar el límit de JS de 420 a 450 KB gzip: després de #273 l'app era a 419,5 KB i no hi cabia cap feature. CSS continua a 30 KB.
