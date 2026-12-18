# Specification Quality Checklist: Orientació (noms, bruixola i cercador)

**Purpose**: Validar que la spec és completa abans de `/speckit-tasks`
**Created**: 2026-12-18
**Feature**: [spec.md](../spec.md)

## Content Quality

- [x] Centrada en el valor per a l'usuari (situar-se, anar a un lloc, saber cap a on mira)
- [x] Totes les seccions obligatòries fetes
- [ ] Sense detalls d'implementació: la spec nomena MapLibre, PMTiles, Photon i Nominatim perquè la constitució VI demana dir a la spec quins tercers es criden i per què; la resta del com és a `plan.md`

## Requirement Completeness

- [x] Cap marca [NEEDS CLARIFICATION]: les preguntes obertes les va respondre l'Alex el 2026-12-18 (Decisions de `spec.md`)
- [x] Requisits comprovables
- [x] Criteris d'èxit mesurables (SC-001 a SC-012)
- [x] Escenaris d'acceptació per a les tres històries
- [x] Casos límit identificats
- [x] Abast delimitat ("Fora d'abast")
- [x] Dependències i suposicions (T028 i T034 de la spec 001, servei Photon)

## Feature Readiness

- [x] Cada requisit té un criteri o un escenari
- [x] Les històries cobreixen els tres fluxos que l'Alex ha demanat
- [x] Llindars de densitat i franges: decidits com a proposta (decisió 9); es fixen a la sessió amb l'Alex (T013)

## Notes

- El punt sense marcar és intencionat (constitució VI) i no bloqueja `/speckit-tasks`.
