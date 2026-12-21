# Forma de treballar

Pensat per a unes 5 hores a la setmana amb Claude Pro: tasques petites, una per sessió, i el que és repetitiu (format, proves, rendiment) a hooks i CI, que no gasten límits de Claude.

## El cicle

```text
idea ──/speckit-specify──▶ spec.md ──/speckit-plan──▶ plan.md ──/speckit-tasks──▶ tasks.md
                                                                                  │
                                                                         /backlog-sync
                                                                                  ▼
                                                                    issues amb etiqueta backlog
                                                                                  │
                                                                            /next-task
                                                                                  ▼
                      agent creador (Sonnet, worktree) ──▶ PR ──▶ CI ──▶ agent revisor (Sonnet)
                                                                                  │
                                                                        la sessió principal fusiona
```

## Una sessió típica (30–60 min)

1. Obre Claude Code al repo: `claude`.
2. `/next-task` (o `/next-task 12` per triar una issue). Agafa la següent tasca desbloquejada, la implementa en una branca a part, obre la PR, espera la CI i la fa revisar.
3. Llegeix el resum i la revisió a GitHub. Prova-ho en local si toca la UI: `gh pr checkout N && pnpm dev`.
4. La sessió principal fusiona quan la revisió està aplicada i la CI és verda. Si la revisió troba una cosa seriosa o queda una decisió de producte oberta, para i t'ho pregunta. Els subagents no fusionen mai.

## Una funció nova

1. Sessió amb Opus (`/model opus`): `/speckit-specify <què vols>`, després `/speckit-clarify` si hi ha dubtes.
2. `/speckit-plan`, `/speckit-tasks`. Revisa els tres fitxers i fes-ne una PR.
3. Quan estigui al `main`: `/backlog-sync specs/NNN-nom`.

## Qui fa què

| Peça                                     | On                           | Model                                      |
| ---------------------------------------- | ---------------------------- | ------------------------------------------ |
| Specs i pla                              | sessió principal             | Opus                                       |
| `creator`                                | `.claude/agents/creator.md`  | Sonnet, en un worktree                     |
| `reviewer`                               | `.claude/agents/reviewer.md` | Sonnet, només lectura                      |
| Format en desar                          | hook `PostToolUse`           | cap                                        |
| Lint, tipus, proves, captures, rendiment | GitHub Actions               | cap                                        |
| Revisió a la CI (opcional)               | comentari `/review` a la PR  | Sonnet amb el token de la teva subscripció |

## Captures visuals

Les proves visuals comparen la UI amb imatges de referència a `apps/web/e2e/__screenshots__`. Si canvies la UI a propòsit, executa el workflow **Update screenshots** des de la pestanya Actions sobre la branca de la PR.

## Revisió a la CI (opcional)

Per tenir la revisió de Sonnet també a GitHub: executa `claude setup-token` al teu ordinador, desa el valor com a secret `CLAUDE_CODE_OAUTH_TOKEN` del repo i escriu `/review` en un comentari de la PR. Gasta quota de Claude Pro, per això només s'executa quan ho demanes.

## Skills externes

| Skill                                                                                                  | Com s'instal·la                                                                                                                              | Per a què                                                                                                                      |
| ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **Superpowers** ([obra/superpowers](https://github.com/obra/superpowers), MIT)                         | Activat a `.claude/settings.json`. La primera vegada que obris Claude Code al repo et demanarà instal·lar el plugin del marketplace oficial. | Disciplina mentre es programa: TDD, depuració sistemàtica, verificar abans de dir "fet". Spec Kit continua decidint què es fa. |
| **Karpathy Guidelines** ([forrestchang/andrej-karpathy-skills](https://github.com/forrestchang/andrej-karpathy-skills), MIT) | Copiat a `.claude/skills/karpathy-guidelines` i carregat als agents creador i revisor. | Quatre regles contra els vicis típics dels models: pensar abans, la solució més simple, canvis quirúrgics, objectius verificables. |
| **Architecture Designer** ([jeffallan/claude-skills](https://github.com/jeffallan/claude-skills), MIT) | Copiat a `.claude/skills/architecture-designer`.                                                                                             | Decisions d'arquitectura i ADRs a `docs/adr/`, amb diagrames Mermaid.                                                          |
| **Graphify** ([safishamsi/graphify](https://github.com/safishamsi/graphify), Apache-2.0)               | Al teu ordinador: `uv tool install graphifyy && graphify install`. Després, a Claude Code, `/graphify .`                                     | Mapa del codi com a graf perquè Claude busqui menys. Val la pena quan el repo creixi; ara és petit.                            |

Graphify no es puja al repo perquè necessita el seu programa instal·lat a cada màquina i afegeix hooks a cada cerca; als agents de la CI fallaria. La seva skill és llarga (uns 13.000 tokens de context quan s'activa), i passar-hi documents gasta quota de Claude Pro: fes-lo servir amb `--update` i no a cada sessió.
