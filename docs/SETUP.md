# Posar-ho en marxa al teu ordinador

Només cal fer-ho una vegada. Després, tota la feina es fa amb Claude Code dins del repo.

## 1. Programes

| Programa | Per a què | Com |
|---|---|---|
| Node 22 i pnpm 10 | L'app | `brew install node@22` (o nvm), i `corepack enable` |
| uv | Ruff, Spec Kit i Graphify | `brew install uv` o `curl -LsSf https://astral.sh/uv/install.sh \| sh` |
| GitHub CLI | Els agents obren issues i PRs | `brew install gh` i `gh auth login` |
| Claude Code | Tot | `curl -fsSL https://claude.ai/install.sh \| bash`, i `claude` per iniciar sessió amb el teu compte Pro |
| Spec Kit (opcional) | Crear features noves des de zero | `uv tool install specify-cli --from git+https://github.com/github/spec-kit.git` |

## 2. El repo

```sh
git clone https://github.com/icspet/ubac && cd ubac
pnpm install
pnpm --filter @ubac/web exec playwright install chromium
pnpm dev
```

## 3. Primera sessió de Claude Code

```sh
claude
```

1. Confia en la carpeta quan t'ho demani.
2. Accepta instal·lar els marketplaces i plugins del projecte. Són aquests: Superpowers, Frontend Design, Impeccable, Apple Design, Emil (moviment) i Antislop. Si no t'ho proposa, obre `/plugin` i instal·la'ls des de la pestanya de marketplaces.
3. La primera vegada que facis servir Impeccable, et descarregarà el seu programa. Antislop porta un comprovador de contrast que fa servir Python 3.
4. Prova `/next-task`.

## 4. Opcional

- Graphify: `uv tool install graphifyy && graphify install`. Fes-lo servir quan el repo creixi.
- Les teves skills de claude.ai no sempre arriben a Claude Code al terminal. Les que calen per a aquest projecte ja són al repo o als plugins de més amunt.

## Què hi ha al repo i on

| Context | Fitxer |
|---|---|
| Normes que manen sobre tot | `.specify/memory/constitution.md` |
| Instruccions per a Claude | `CLAUDE.md` |
| Producte i usuaris | `PRODUCT.md`, `docs/product/pla-empresa.md` |
| Recerca: dades, llicències, stack, competència | `docs/product/informe-viabilitat.md` |
| Sistema de disseny | `DESIGN.md`, `packages/design-tokens/` |
| Marca | `docs/brand/GUIA.md`, `docs/brand/logo/`, `docs/brand/icon/` |
| Com es treballa | `docs/WORKFLOW.md` |
| Features | `specs/` |
