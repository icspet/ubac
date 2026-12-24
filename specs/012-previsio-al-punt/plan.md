# Pla: previsió de neu al punt

Spec: [spec.md](spec.md). Arquitectura: ADR-0006. Cap dependència nova.

1. `packages/map-engine/src/forecast/`: funcions pures per arrodonir el lloc, fer l'adreça de la petició, comprovar la resposta, sumar per hores i donar l'interval. La resposta ve de fora: es valida camp per camp.
2. `apps/web/src/ui/useForecast.ts`: demana, cancel·la, limita l'espera i guarda la resposta 30 minuts a la memòria. No en desa res al dispositiu.
3. La línia i el detall van a la targeta del punt (`PointReadout.tsx`), amb la peça de detall que ja hi ha (`Info.tsx`).
4. Hora de cada model: `https://api.open-meteo.com/data/<model>/static/meta.json`. El d'ECMWF respon al navegador; el d'ICON-EU redirigeix (307, amb CORS) i el navegador el segueix. Si no es pot llegir, FR-006.
5. Es demanen 74 hores: la que acaba de passar, 72 i una més per a una resposta reaprofitada quan ja ha canviat l'hora.
6. Les variables són `snowfall`, `precipitation` i `freezing_level_height`; la pluja es calcula (FR-004b). Les peticions van amb `cache: 'no-store'`.
7. La caducitat es mira cada minut i a `visibilitychange` (`whileVisible.ts`, compartit amb el butlletí).
8. Els crèdits se sumen a `setCredit` (`credit.ts`), cadascun amb el seu nom, sense substituir el de la vista.

**Proves**: unitàries amb respostes gravades (completa, amb buits, amb un model sense dades, malmesa). Al navegador, amb la petició simulada: cap prova depèn d'Open-Meteo. Mapa `light` per a la disposició.

**Revisió**: Opus, per la seguretat i per les dades que venen de fora.
