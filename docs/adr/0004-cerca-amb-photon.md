# ADR-0004: Cerca amb el servei públic de Photon

## Estat

Acceptat, 2026-12-18, com a solució temporal.

## Context

El cercador ha de suggerir mentre s'escriu, i encara no hi ha servidor propi.

## Decisió

Fem servir el servei públic de Photon (komoot). Si falla, es consulta Nominatim una sola vegada i només amb Enter, perquè la seva política prohibeix l'autocompletat. Més endavant, un índex propi estàtic fet amb `ubac-muntanya`, amb spec a part.

## Conseqüències

- Cost zero i sense clau.
- Photon no garanteix la disponibilitat i pot limitar l'ús. Cal revisar-ho abans d'un llançament amb trànsit.
- Un tercer rep el text de la cerca. Hi enviem el centre de la vista arrodonit a 0,1°, sense cookies ni identificadors.

## Alternatives descartades

- Nominatim com a font principal, per la política d'ús.
- L'índex propi des del primer dia: massa feina per a la primera versió.

## Referències

Spec 002, decisió 8 i FR-015 a FR-020, i `specs/002-orientacio/plan.md`, recerca 7.
