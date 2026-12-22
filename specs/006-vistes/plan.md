# Implementation Plan: Vistes del mapa

**Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

1. **Llista de vistes.** `packages/map-engine/src/views/` té una llista amb l'identificador i les capes que cada vista mostra, i una funció `setView(map, id)`. El pendent hi entra tal com és. Ja existeix un `views` amb càmeres inicials: el nom nou ha de ser diferent, per exemple `mapViews`.
2. **Altitud.** Una capa `color-relief` de MapLibre sobre la font que ja fa servir l'ombrejat, per sota del pendent i dels noms. Cal comprovar amb captures que l'ombrejat s'hi llegeix. Els graons surten d'una expressió `step` amb els límits de 500 m, si la capa l'accepta. Si no, parelles de parades molt juntes en una interpolació.
3. **Colors.** Una escala nova als tokens, feta de `blau` i `grafit`, que va de fosc a clar quan puja l'altitud. Blau fins a 2500 m i gris a partir d'aquí: amb tot blau les franges altes no es distingien de l'ombrejat i la línia GPX es perdia.
4. **Estat.** Una sola clau `ubac:view`. Si no hi és, es llegeix l'antiga `ubac:layer:slope`.
5. **Selector.** Substitueix `LayerToggle` al mateix lloc. A totes les amplades, un botó amb el nom de la vista activa que obre la llista, amb lloc per a cinc vistes. Per sota de 480 px la marca es redueix al símbol: amb el logotip sencer la cerca quedava tallada.
6. **Llegendes.** Cada vista té la seva, al lloc on ara hi ha la del pendent.

**Constitució**: cap dada, dependència ni petició nova (VI, VII). Es desfà revertint la PR.
