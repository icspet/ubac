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
                                                                        tu llegeixes i fas merge
```

## Una sessió típica (30–60 min)

1. Obre Claude Code al repo: `claude`.
2. `/next-task` (o `/next-task 12` per triar una issue). Agafa la següent tasca desbloquejada, la implementa en una branca a part, obre la PR, espera la CI i la fa revisar.
3. Llegeix el resum i la revisió a GitHub. Prova-ho en local si toca la UI: `gh pr checkout N && pnpm dev`.
4. Fes el merge tu. Cap agent no pot fer merge (està denegat a `.claude/settings.json`).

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
