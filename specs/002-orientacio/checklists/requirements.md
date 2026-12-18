# Specification Quality Checklist: Orientació (noms, bruixola i cercador)

**Purpose**: Validar que la spec és completa abans de `/speckit-tasks`
**Created**: 2026-12-18
**Feature**: [spec.md](../spec.md)

## Content Quality

- [x] Centrada en el valor per a l'usuari (situar-se, anar a un lloc, saber cap a on mira)
- [x] Totes les seccions obligatòries fetes
- [ ] Sense detalls d'implementació: la spec nomena MapLibre, PMTiles, Photon i Nominatim perquè la constitució VI demana dir a la spec quins tercers es criden i per què; la resta del com és a `plan.md`

## Requirement Completeness

- [x] Cap marca [NEEDS CLARIFICATION]: els dubtes són a "Preguntes obertes", amb proposta
- [x] Requisits comprovables
- [x] Criteris d'èxit mesurables (SC-001 a SC-012)
- [x] Escenaris d'acceptació per a les tres històries
- [x] Casos límit identificats
- [x] Abast delimitat ("Fora d'abast")
- [x] Dependències i suposicions (T028 i T034 de la spec 001, servei Photon)

## Feature Readiness

- [x] Cada requisit té un criteri o un escenari
- [x] Les històries cobreixen els tres fluxos que l'Alex ha demanat
- [ ] Llindars de densitat i franges: provisionals fins a la sessió amb l'Alex (Pregunta oberta 1)

## Notes

- Els dos punts sense marcar són intencionats i no bloquegen `/speckit-tasks` un cop l'Alex respongui les preguntes obertes.
