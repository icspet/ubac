# Ubac · Product

Read this before designing or building anything user-facing. Full context:
`docs/product/pla-empresa.md` (business plan) and `docs/product/informe-viabilitat.md`
(research: data sources, licences, stack, competitors).

## What it is

A 3D mountain map for planning freeride and ski touring (skimo) in Europe. Web first, mobile
with offline later. Tagline: «Llegeix la muntanya abans de sortir.»

## Who it is for

1. Freeriders who leave the piste from lifts: slope, aspect, avalanche terrain, exits.
2. Ski tourers: up and down routes, vertical, sun timing, winter imagery.
3. Later: mountain guides and avalanche schools (group planning), races and resorts (embeds).

They already juggle the avalanche bulletin, a topo map, a 3D viewer and scattered photos. Since
FATMAP closed (October 2024) no single app does 3D, winter imagery, avalanche terrain and curated
lines together. The direct competitor is Outmap.

## What makes it different

- **Condicions per pala** (flagship, later): per slope, today's avalanche danger (EAWS bulletin ×
  elevation × aspect × steepness, by problem type) and expected snow quality (weather, wind,
  sun on the terrain, Copernicus snow cover, community observations).
- Finish and clarity at the level of Flighty: calm, precise, readable at a glance in glare.
- Open European data (Mapterhorn relief, national orthophotos), running cost under 50 €/month.

## Principles for the product

- Never promise safety. Every risk layer shows source and date, says when it is an estimate,
  and links the official bulletin.
- Data before adjectives. Numbers in mono, units always shown.
- Planning aid, not a decision. The user stays responsible; the copy says so without nagging.

## Context

- Owner: Alex, about 5 hours a week, Claude Pro. Small, polished increments over breadth.
- Business model: free beta, Pro subscription (about 30–40 €/year) at v1, plans for guides later.
- Timeline: web beta for the 2027–28 season, full product (web with offline) about 2028–29.
- UI language: Catalan first. Market: Europe, starting with the Pyrenees and the Alps.
