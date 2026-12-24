# Pla: foto aèria d'estiu

Spec: [spec.md](spec.md). Cap dependència nova.

1. `packages/map-engine/src/aerial/services.ts`: els tres serveis, amb adreça, zona, nivells i crèdit, en un sol lloc. Afegir-ne un és afegir una entrada.
2. `packages/map-engine/src/aerial/`: funció pura que diu quins serveis toquen una tessel·la. Si només n'hi ha un, la imatge passa tal com arriba. Si n'hi ha més d'un, es retallen per la frontera i s'ajunten en un worker, amb un protocol propi com els que ja hi ha.
3. **Frontera**: un contorn simplificat d'Espanya, França i Andorra dins dels Pirineus. PNOA i l'IGN francès passen una mica de la ratlla, i això dona marge. Primer es prova amb les zones d'`eaws-regions` (CC0), que l'app ja coneix. Si no serveixen, cal una altra font oberta i dir-la al PR.
4. La vista s'afegeix a `views/index.ts`. La capa i la font es creen en triar-la, com la d'allaus. L'ombrejat s'amaga mentre és activa.
5. La llegenda i els estats van a `apps/web/src/ui/`, amb les peces que ja hi ha. El crèdit passa per `credit.ts`.

**Proves**: unitàries per a la tria de serveis i el retall. Al navegador, amb tessel·les gravades: cap prova depèn dels serveis de fora. Les captures dels llocs reals es fan a mà i van al PR.

**Risc principal**: el cost de retallar les tessel·les de frontera en un mòbil. Es mesura abans d'acabar la vista.

**Revisió**: `reviewer` amb Sonnet per al codi, i Opus per als textos de la llegenda, que parlen de neu.
