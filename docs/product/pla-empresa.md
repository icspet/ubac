> Còpia del document viu https://claude.ai/artifact/JFgzQVYV4bbQ3xQoq4DbNH, exportada el 2026-12-14. Si no coincideixen, mana el document viu.

# Pla d'empresa: mapa 3D de freeride i skimo

14 de desembre de 2026, Alex

## Resum

Volem ser el mapa 3D de referència a Europa per planificar freeride i esquí de muntanya: més especialitzat que Strava o PeakVisor, més clar i bonic que CalTopo, i amb el nivell d'acabat d'una app com Flighty.

- **Posició:** especialista europeu, de qualitat visual alta. El competidor directe és Outmap.
- **Virtut principal:** acabat i disseny, dades obertes europees gratuïtes i costos de menys de 50 € al mes.
- **Defecte principal:** una sola persona, sense contingut ni comunitat al principi, i el mòbil arriba tard.
- **Model:** híbrid per etapes: gratuït i obert a la beta (subvencions i donacions), subscripció Pro d'uns 30–40 € l'any a la v1 i, més endavant, plans per a guies i escoles.
- **Forma de treballar:** backlog generat de les specs, un agent creador i un agent revisor amb Sonnet, i tu fas el merge.
- **Timeline:** amb unes 5 hores setmanals, beta web en uns 12 mesos (temporada 2027–28) i producte final, web amb offline, en uns 24 mesos (temporada 2028–29).
- **Funció estrella:** condicions per pala. Creua butlletí d'allaus, terreny, meteo, cobertura de neu i observacions per dir quin risc i quina neu hi haurà avui. És el pas més enllà de FATMAP.

## Problema i oportunitat

Des que FATMAP va tancar l'octubre de 2024, cap app ofereix alhora un 3D web fluid, imatge d'hivern, lectura del terreny d'allaus i línies curades de freeride i skimo ([comparativa](https://mattruta.com/2024/12/07/replacing-fatmap/)). Els usuaris ara combinen dues o tres apps, per exemple Outmap i PeakVisor sobre el terreny i CalTopo a l'escriptori.

- **El problema de l'usuari:** planificar una línia de freeride o una travéssa d'skimo vol dir saltar entre el butlletí d'allaus, un mapa topogràfic, un visor 3D i fotos o ressenyes disperses.
- **L'oportunitat:** a Europa hi ha dades públiques de relleu i ortofoto de molta qualitat i gratuïtes, moltes de les quals s'han obert en els darrers anys (swisstopo, per exemple, el 2021). Avui un equip petit pot fer el que a FATMAP li costava comprar imatge comercial.

## Posicionament

El lloc a ocupar és el d'especialista europeu en freeride i skimo amb la millor experiència visual: més enfocat que PeakVisor o Strava, i més polit que CalTopo. Outmap és el competidor directe en aquest espai; la diferència que proposem és la funció de condicions per pala.

*Diagram: El lloc lliure és especialista i amb un 3D excel·lent (posicionament: focus en fora pista × qualitat 3D i disseny)*

Les posicions són una valoració qualitativa a partir de [la comparativa de Matt Ruta](https://mattruta.com/2024/12/07/replacing-fatmap/) i de [la pàgina d'onX](https://www.onxmaps.com/insights/fatmap-alternatives), no una mesura.

**Frase de posicionament:** per a esquiadors de freeride i skimo a Europa que volen entendre el terreny abans de sortir, som el mapa 3D que els diu, pala per pala, quin risc i quina neu hi trobaran avui. A diferència de Strava o PeakVisor, estem fets només per a la neu fora pista; a diferència de CalTopo, s'entenen d'un cop d'ull.

## Proposta de valor i públic objectiu

**Proposta:** "Llegeix la muntanya abans de sortir." El mapa 3D més bonic i clar d'Europa per decidir on fer freeride o skimo demà, amb el terreny d'allaus explicat i línies curades.

| Segment | Qui són | Què necessiten | Prioritat |
| --- | --- | --- | --- |
| Freeriders d'estació | Esquiadors que surten de pista des de remuntadors | Pendent, orientació, ATES, sortides i retorns, butlletí | 1 |
| Esquiadors de muntanya (skimo) | Gent que puja amb pells i baixa fora pista | Línies de pujada i baixada, desnivell, hora de sol, imatge d'hivern | 1 |
| Guies i escoles (UIAGM, cursos d'allaus) | Professionals que preparen sortides i ensenyen | Planificar en grup, compartir amb clients, material didàctic | 2 (B2B) |
| Organitzadors de curses d'skimo i freeride | Curses i competicions (per exemple, el circuit Freeride World Tour o curses d'skimo locals) | Visualització 3D del recorregut per a la web i les retransmissions | 3 (B2B) |
| Estacions i oficines de turisme | Promoció del fora pista i de la muntanya d'hivern | Mapes 3D incrustables a la seva web | 3 (B2B) |

El client inicial són els dos primers segments: són molts, ja paguen per apps similars i es poden trobar en comunitats concretes (fòrums, clubs, Instagram, YouTube).

## Funció estrella: condicions per pala

El "punt més" respecte a FATMAP és respondre cada dia, per a cada pala, dues preguntes: quin risc d'allau té avui i quina neu hi trobaré. FATMAP mostrava la meteo i el butlletí com a capes; ningú no creua avui butlletí, terreny, sol, vent i neu observada en una sola lectura per pala a tot Europa.

**Què fan ja els altres:**

| Eina | Què fa | El que no fa |
| --- | --- | --- |
| [Skitourenguru](https://www.alpenverein.de/artikel/skitourenguru-realitaetscheck-chancen-grenzen-anwendung_38dad1cf-9c2f-476c-a7c4-f338a2cf0508) | Creua el butlletí amb el terreny i dona un indicador de risc per ruta (verd, taronja, vermell) i els punts clau | No distingeix el tipus de problema d'allau (placa de vent, neu vella); només als Alps; no parla de qualitat de neu; disseny poc cuidat |
| [LAWIS](https://cartography.univie.ac.at/lehre/hgex/media/2018-09-P18.2-ISSW-LAWIS.pdf) | Portal públic austríac amb estacions, perfils de neu i accidents, entrats per experts i usuaris | No és un mapa de planificació; centrat a Àustria |
| [onX Backcountry](https://www.onxmaps.com/insights/fatmap-alternatives) | Butlletins d'allaus i dades SNOTEL sobre el mapa | Només Nord-amèrica |
| [Outmap](https://snowbrains.com/the-outmap-app-is-the-clear-successor-to-fatmap-for-backcountry-planning/) | Capes de pendent, orientació i relacionades amb allaus, imatge d'hivern | No consta que creu butlletí, meteo i observacions per pala |
| [RealityMaps](https://www.realitymaps.app/en/alternative-zu-fatmap/) | 3D dels Alps amb fotografia aèria d'alta resolució, capes de pendent i orientació (Alps i Pirineus), rutes en 3D, importació de GPX, sense connexió i GPS, planificador web i app | No consta que creu el butlletí amb el terreny per pala ni que parli de neu; centrat als Alps |

**Com funcionaria (quatre capes que es combinen):**

1. **Risc d'allau per pala.** El butlletí EAWS en format CAAML v6 dona perill, cotes, orientacions i tipus de problema. Es pinta sobre les pales que compleixen alhora la cota, l'orientació i el pendent crític (més de 30°). A diferència de Skitourenguru, separant per tipus de problema.
2. **Qualitat de neu estimada per pala.** Un model propi que combina neu nova, vent (pales de sotavent carregades), temperatura i isoterma, i hores de sol calculades sobre el relleu. En surt una etiqueta probable per pala i hora: pols, crosta, primavera transformada, neu ventada o pesada. Aquesta és la part nova i la més arriscada.
3. **On hi ha neu de veritat.** La cobertura de neu de Copernicus, diària i sense forats, a 60 m a tot Europa ([CLMS](https://land.copernicus.eu/en/products/snow/high-resolution-gap-filled-fractional-snow-cover)).
4. **Observacions de la comunitat.** Informes ràpids des del mòbil (tipus de neu, foto, senyals d'inestabilitat) que caduquen en pocs dies, i que calibren el model de la capa 2.

Amb aquestes capes, cada línia curada té una fitxa del dia estil Flighty: risc, neu esperada a la pujada i a la baixada, millor finestra horària i observacions recents a prop.

**Viabilitat i dades:**

| Peça | Dificultat | Dades | Llicència |
| --- | --- | --- | --- |
| Butlletí per pala | Mitjana | EAWS CAAML v6, ICGC, Météo-France, SLF | Varia per servei; cal demanar-ho a cada un |
| Qualitat de neu | Alta (cal validar-la) | Models meteorològics via [Open-Meteo](https://open-meteo.com/en/pricing) o serveis nacionals | Open-Meteo gratuït només per a ús no comercial; el pla comercial es paga |
| Cobertura de neu | Mitjana | Copernicus, 60 m diària | Dades obertes de Copernicus |
| Observacions | Mitjana (moderació, comptes) | Usuaris; potser LAWIS i altres portals | Pròpies; LAWIS no publica una API documentada |

**Límit important:** tot això és una ajuda per planificar, no una decisió. La capa de qualitat de neu s'ha de presentar com a estimació, mostrar sempre el butlletí oficial i validar-la amb guies abans d'obrir-la a tothom.

## Virtuts i defectes (DAFO)

La gran virtut és la qualitat de producte i el cost gairebé zero de les dades; el gran defecte és ser una sola persona davant de competidors amb equip i contingut.

|  | Positiu | Negatiu |
| --- | --- | --- |
| **Intern** | **Fortaleses:** disseny i acabat de nivell Flighty com a tret diferencial. Focus estret (freeride i skimo a Europa) que permet fer-ho molt bé. Dades obertes europees d'alta qualitat. Cost d'infraestructura baix (tessel·les estàtiques). Claude Code multiplica la capacitat d'una persona. Coneixement propi de la muntanya i, possiblement, de la comunitat local. | **Debilitats:** una sola persona, a temps parcial. Sense contingut de línies al principi. Sense marca ni comunitat. App mòbil i offline, que són el que l'usuari usa a la muntanya, arriben tard. Sense imatge satèl·lit global. Responsabilitat legal en informació d'allaus. |
| **Extern** | **Oportunitats:** el forat de FATMAP encara existeix. Interfícies de dades d'allaus estandarditzades (CAAML v6). Models oberts com AutoATES. Guies i escoles que necessiten eines de planificació i ensenyament. Curses i estacions que volen visualitzacions 3D. Projecte obert que pot atreure col·laboradors. | **Amenaces:** Outmap (amb el fundador de FATMAP com a assessor) ja juga al mateix espai. Strava pot millorar el seu 3D. onX pot venir a Europa. Canvis de llicència de dades. Temporada curta (hivern), que fa l'ús molt estacional. |

## Model de negoci i costos

Hi ha cinc models possibles, i no s'exclouen. La recomanació és un model híbrid per etapes: gratuït i obert durant la beta (amb subvencions i donacions), una subscripció Pro quan la funció de condicions funcioni, i plans per a professionals més endavant.

| Model | Com funciona | A favor | En contra | Quan |
| --- | --- | --- | --- | --- |
| Subscripció freemium | Mapa i capes bàsiques gratis; Pro amb condicions per pala, offline i GPX | És el que el mercat ja paga (Outmap, AltiMap, PeakVisor); ingrés recurrent | Cal gestionar pagaments i suport, i convencer la gent que pagui | Llançament v1 (2028–29) |
| Codi obert amb donacions | Projecte obert; GitHub Sponsors o Open Collective | Atrau col·laboradors i confiança; encaixa amb les dades obertes | Ingressos petits i incerts | Des del principi |
| Subvencions | Fons per a projectes oberts o d'observació de la Terra | Diners sense cedir el projecte. FATMAP va tenir un projecte cofinançat per l'[ESA](https://business.esa.int/projects/fatmap-live) i Mapterhorn té una beca de [NLnet](https://protomaps.com/blog/mapterhorn-terrain/) | Paperassa i terminis; cal encaixar amb les bases | Fase de beta |
| Professionals (B2B) | Pla per a guies i escoles: grups, compartir sortides, material de curs | Clients que paguen més i valoren la funció de condicions | Cal vendre un a un | Després de la v1 |
| Projectes per encàrrec | Mapes 3D de marca per a curses, estacions i turisme | Ingressos alts per projecte | Distreu del producte; feina a mida | Ocasional, si apareix |

No recomano la publicitat: trenca l'experiència visual, que és el tret diferencial, i dona poc amb pocs usuaris.

El model recomanat és freemium: el mapa 3D i les capes bàsiques gratis, i una subscripció Pro d'uns 30–40 € l'any per a les funcions de planificació i el mòbil offline. No cal decidir-ho ara: es pot llançar gratuït i activar el Pro quan hi hagi usuaris.

**Referències de preu de la competència:** Outmap Pro 4,99 $/mes amb pagament anual ([Outmap](https://www.outmap.pro/blog/fatmap-replacement)); AltiMap Pro 39,99 $/any ([App Store](https://apps.apple.com/app/id6796680018)); PeakVisor uns 32 CAD/any; Strava uns 100 CAD/any ([comparativa](https://mattruta.com/2024/12/07/replacing-fatmap/)).

| Pla | Inclou | Preu orientatiu |
| --- | --- | --- |
| Gratuït | Mapa 3D, pendent, orientació, butlletí, línies públiques | 0 € |
| Pro | ATES, sol per hora, imatge d'hivern, offline, GPX, línies il·limitades | 30–40 €/any |
| Professional (guies, escoles) | Grups, compartir amb clients, material de curs | Per definir |
| B2B (curses, estacions) | Mapa 3D incrustable amb la seva marca | Per projecte |

**Costos mensuals estimats durant el desenvolupament** (xifres aproximades, de memòria, excepte Claude):

| Concepte | Cost |
| --- | --- |
| Claude Pro | 20 $/mes, o 17 $/mes amb pagament anual ([guia de costos](https://dev.to/nishilbhave/claude-code-cost-in-2026-honest-pro-vs-max-vs-api-guide-4fef)) |
| Allotjament i tessel·les (Cloudflare Pages + R2) | 0–10 $/mes al principi; R2 no cobra la transferència de sortida |
| Domini | \~15 €/any |
| Comptes de desenvolupador (quan hi hagi app) | Apple \~99 $/any, Google Play \~25 $ una vegada |
| Imatge satèl·lit comercial | 0 € si només s'usen ortofotos públiques; des de 30 $/mes si s'afegeix MapTiler |

La funció de condicions afegeix un cost quan es cobri als usuaris: la meteo d'Open-Meteo és gratuïta només per a ús no comercial, i els preus dels plans comercials no són públics ([Open-Meteo](https://open-meteo.com/en/pricing)). L'alternativa és fer servir directament les dades obertes dels serveis meteorològics nacionals.

La xifra que importa: es pot arribar a un producte públic amb menys de 50 € al mes.

## Què permet Claude Pro i on topa

Claude Pro (20 $/mes) inclou Claude Code i és suficient per fer el projecte a temps parcial, però el límit de 5 hores farà que la feina vagi a sessions, no a jornades seguides.

- **Límits:** una finestra mòbil de 5 hores i un límit setmanal. A la pràctica, el que es toca primer és la finestra de 5 hores ([guia de costos 2026](https://dev.to/nishilbhave/claude-code-cost-in-2026-honest-pro-vs-max-vs-api-guide-4fef)). Des del 14 de setembre de 2026, el límit setmanal de Pro és un 25% més alt que abans ([Anthropic](https://support.claude.com/en/articles/15910845-claude-code-may-july-2026-weekly-limits-promotion)).
- **Ritme realista:** unes 2–4 hores de feina amb Claude Code al dia, fent servir sobretot el model Sonnet. El model Opus gasta la finestra diverses vegades més ràpid; millor reservar-lo per a disseny d'arquitectura i problemes difícils.
- **On es nota:** les tasques que obren molts fitxers alhora o llancen molts subagents (auditories, refactors grans) consumeixen la finestra de cop. Amb Pro convé fer-les poques vegades i ben acotades.
- **Quan pujar a Max (100 $/mes):** si es toca el límit de 5 hores tres o més cops per setmana durant diverses setmanes. Una bona finestra és la fase d'app mòbil, que és la més intensa.

**Com aprofitar Pro al màxim:**

- Specs curtes i tasques petites: cada sessió tanca una tasca de Spec Kit.
- `CLAUDE.md` breu i skills que només es carreguen quan cal, per no gastar context.
- Hooks i CI per a lint, tests i format: són gratuïts en límits perquè no passen pel model.
- Planificar amb Opus, implementar amb Sonnet.
- La feina pesada de dades (generar tessel·les, AutoATES) corre al teu ordinador o a la CI, no dins de Claude.

## Forma de treballar: backlog i dos agents

El backlog es genera a partir de les specs: cada tasca de `tasks.md` es converteix en una issue de GitHub dins d'un tauler (GitHub Projects). Un agent creador agafa la issue i obre una PR; un agent revisor amb Sonnet la revisa contra la spec; tu només fas el merge.

*Diagram: Cada tasca passa per un creador i un revisor abans del teu merge (flux de treball: de la spec al merge, amb un bucle de revisió)*

| Rol | Model | Què fa | Eines |
| --- | --- | --- | --- |
| Planificador (sessió principal) | Opus | Escriu specs i pla, i genera el backlog d'issues | Spec Kit, GitHub |
| Agent creador | Sonnet per defecte, Opus en tasques difícils | Una issue = una branca i una PR, amb proves que cobreixen els criteris | Totes; treballa en un worktree a part |
| Agent revisor | Sonnet (`model: sonnet` al subagent) | Comprova la PR contra la spec, la constitució i el sistema de disseny; deixa comentaris | Només lectura i proves; no pot editar |
| Hooks i CI | Cap model | Lint, tipus, proves, captures visuals, rendiment | Gratuït en límits de Claude |

Això es configura amb subagents de Claude Code a `.claude/agents/`, que accepten un camp `model` i una llista d'eines ([documentació](https://code.claude.com/docs/en/sub-agents.md)). Posar el revisor en Sonnet és també la millor manera d'estalviar la finestra de 5 hores de Pro: la revisió es fa a cada PR i és la part més repetitiva.

## Timeline fins al producte final

Amb unes 5 hores per setmana i Claude Pro, el realista és una beta web en uns 12 mesos (temporada 2027–28) i un producte final en uns 24 mesos (temporada 2028–29). La clau és la temporada d'esquí: cada hivern es prova a la neu el que s'ha construït l'estiu anterior. Per arribar-hi, el producte final és web amb mode offline (PWA) i l'app nativa queda per després.

*Diagram: Beta web en 12 mesos i producte final en 24, al ritme de les temporades (roadmap: 6 fases, 3 portes, gener a desembre de 2027)*

Les durades són una estimació meva, no una dada. Amb 5 hores setmanals, cada fase ha de ser petita i acabar amb alguna cosa visible; si una fase s'allarga, es retalla abast, no la data de la temporada.

- **Claude Pro i 5 hores setmanals encaixen bé:** amb aquest ritme gairebé mai es tocarà el límit setmanal; el que limita és el temps, no Claude.
- **Què caldria per anar més ràpid:** unes 10–15 hores setmanals portarien el producte final a la temporada 2027–28, un any abans.
- **Producte "acabat":** després de la v1 el producte no s'acaba; cada temporada afegeix zones, línies i funcions.

## Riscos i com mesurar l'èxit

El risc més gran és fer un mapa preciós que ningú fa servir; per això cada fase acaba amb usuaris reals, no amb codi.

| Risc | Senyal d'alerta | Resposta |
| --- | --- | --- |
| Ningú el fa servir | Menys de 20 persones tornen després de la demo | Parlar amb 10 esquiadors abans de la fase 2 i ajustar |
| Abast massa gran | Una fase s'allarga més d'un 50% | Retallar funcions, mai la qualitat visual |
| Temporada perduda | La beta no surt abans de març | Prioritzar el que es pot provar a la neu aquell hivern |
| Responsabilitat en allaus | Usuaris que prenen la capa ATES com a veredicte | Avisos clars, fonts oficials, text revisat per un guia |
| Competència (Outmap, Strava) | Llancen el mateix abans | Competir en acabat, Europa i línies curades, no en volum |
| Esgotar Claude Pro | Es toca el límit de 5 h més de 3 cops per setmana | Tasques més petites o pujar a Max en la fase mòbil |

**Mètriques per fase:**

- Fase 1: 50 persones proven la demo; 10 converses amb esquiadors.
- Fase 2: 200 usuaris actius en temporada; 30 línies curades.
- V1: 1.000 usuaris en temporada; 3% passen a Pro (si s'activa).

Aquestes xifres són objectius proposats, no dades de mercat.

## Fonts

- [Informe de viabilitat, dades i stack](https://claude.ai/artifact/SLkckK5FypGibS3aiwHfoY)
- [Matt Ruta: Replacing FATMAP (des. 2024)](https://mattruta.com/2024/12/07/replacing-fatmap/)
- [Outmap: preus i funcions](https://www.outmap.pro/blog/fatmap-replacement)
- [RealityMaps: alternativa a FATMAP (nov. 2024)](https://www.realitymaps.app/en/alternative-zu-fatmap/)
- [SnowBrains: Outmap com a successor de FATMAP](https://snowbrains.com/the-outmap-app-is-the-clear-successor-to-fatmap-for-backcountry-planning/)
- [AltiMap a l'App Store](https://apps.apple.com/app/id6796680018)
- [onX: alternatives a FATMAP](https://www.onxmaps.com/insights/fatmap-alternatives)
- [TechCrunch: Strava tanca FATMAP](https://techcrunch.com/2024/06/26/strava-to-shutter-3d-mapping-platform-fatmap-18-months-after-acquisition)
- [Claude Code: costos Pro vs Max el 2026](https://dev.to/nishilbhave/claude-code-cost-in-2026-honest-pro-vs-max-vs-api-guide-4fef)
- [Anthropic: límits setmanals de Claude Code](https://support.claude.com/en/articles/15910845-claude-code-may-july-2026-weekly-limits-promotion)
- [DAV: Skitourenguru, oportunitats i límits](https://www.alpenverein.de/artikel/skitourenguru-realitaetscheck-chancen-grenzen-anwendung_38dad1cf-9c2f-476c-a7c4-f338a2cf0508)
- [LAWIS (ISSW 2018)](https://cartography.univie.ac.at/lehre/hgex/media/2018-09-P18.2-ISSW-LAWIS.pdf)
- [Copernicus: cobertura de neu diària sense forats](https://land.copernicus.eu/en/products/snow/high-resolution-gap-filled-fractional-snow-cover)
- [Open-Meteo: plans i llicència](https://open-meteo.com/en/pricing)
