# ADR-0005: Neu de Copernicus en arxius PMTiles diaris

## Estat

Aparcat, 2026-12-24. L'Alex l'havia acceptat el mateix dia, i la prova amb dades reals no ha passat el límit del 25 % sense dades: als Pirineus, 7 dies de 10 de l'hivern passat; als Alps, 2 de 5 ([mesures](https://github.com/icspet/ubac/issues/176#issuecomment-8028101257)). A més, en ple hivern gairebé tot el que es veu per sobre de 2.000 m té neu. El primer bloc és ara la previsió al punt (ADR-0006). La capa pot tornar per ensenyar on comença la neu a la tardor i a la primavera.

## Context

Volem ensenyar on hi ha neu als Pirineus i als Alps. És la primera dada d'Ubac que canvia cada dia i que cobreix tot el terreny.

El que ha de complir:

- Cada lloc diu la font i de quin dia és l'observació (constitució I).
- «No ho sabem» no es pot confondre mai amb «no hi ha neu».
- Va fluid en un mòbil de gamma mitjana i costa menys de 50 EUR al mes, amb la resta de l'app inclosa (constitució V i VI).
- Si un dia falla la feina diària, el mapa continua funcionant i la data ho deixa clar.

No hem trobat cap font oberta de gruix de neu que cobreixi les dues serralades. Aquesta decisió és sobre on hi ha neu, no quanta n'hi ha.

## Decisió

Fem servir la [coberta de neu diària de Copernicus amb els forats omplerts](https://land.copernicus.eu/en/products/snow/high-resolution-gap-filled-fractional-snow-cover) (GFSC, 60 m). Un programa la baixa un cop al dia, en fa un arxiu PMTiles per regió i el navegador només en llegeix trossos, com ja fa amb el pendent (ADR-0002).

```mermaid
graph LR
    C["Copernicus: GFSC, 60 m"] -->|"un cop al dia"| B["Programa diari: uneix, reprojecta i comprova"]
    B --> P["Un PMTiles per regió i dia"]
    B --> L["Índex petit: últim dia bo"]
    P --> N["Navegador"]
    L --> N
```

- **Cada píxel porta dues coses**: el percentatge de neu i de quin dia és l'observació. El producte ja dona totes dues.
- **Publicar en dos passos**: primer els arxius amb la data al nom, després l'índex que diu quin és l'últim bo. Un dia fallit deixa el d'abans.
- **On s'executa**: al principi a mà, a l'ordinador de l'Alex, amb els arxius a la carpeta de dades. Quan hi hagi allotjament (#66), cada dia amb GitHub Actions i els arxius a Cloudflare R2. El programa és el mateix.

## Per què aquesta font

Consulta al catàleg de Copernicus el 2026-12-24:

| | Pirineus | Alps |
|---|---|---|
| Fitxers per dia, del 17 al 23 de desembre | de 14 a 19 | de 39 a 62 |
| MB per dia | de 16 a 26 | de 62 a 99 |
| Publicació del dia 23 | 24 de desembre, 00:46 UTC | 24 de desembre, 00:43 UTC |

Són uns 125 MB el dia més gros, menys de 4 GB al mes. El [límit gratuït de baixada](https://documentation.dataspace.copernicus.eu/Quotas.html) és de 12 TB cada 30 dies.

La [política de dades](https://land.copernicus.eu/en/data-policy) és oberta. Demana citar la font i dir que l'hem modificada.

## Conseqüències

A favor:

- El navegador no parla amb cap servei nou: ningú de fora veu quina zona es mira.
- Reaprofita la lectura de PMTiles i l'allotjament previst per al pendent.
- És la mateixa font a banda i banda de cada frontera.

En contra:

- Una dada pot tenir fins a 7 dies. Si ha nevat o s'ha fos després, el mapa no ho sap.
- Encara hi queden forats quan fa més de 7 dies que hi ha núvols.
- 60 m no distingeixen una canal estreta. De prop es veuran quadrats.
- Sota bosc és menys fiable. Els píxels vistos amb radar compten com a 100 % de neu encara que en tinguin menys.
- Segons el [manual](https://land.copernicus.eu/en/technical-library/hrsi-snow-pum/@@download/file), va encertar un 89 % en comparar-la amb estacions, en 34 zones d'Europa i la temporada 2017-2018. Els encerts als Pirineus i als Alps no els sabem.
- Cal un compte gratuït de Copernicus. La clau viu fora del repositori, que és públic.
- La feina diària es pot aturar sense que ningú ho noti: cal un avís si l'últim dia bo és massa vell.

## Riscos i com es tracten

| Risc | Què fem |
|---|---|
| Es llegeix «hi ha neu» com a «es pot esquiar» | La llegenda diu que no indica ni gruix ni estabilitat, i enllaça el butlletí |
| Es llegeix un forat com a terra sense neu | Trama i text propis per a «sense dades», també en els zooms allunyats |
| Es mostra neu vella com si fos d'avui | L'edat surt al píxel i a la llegenda, no només la data de l'arxiu |
| Falten fitxers un dia (del 17 al 23 han baixat de 19 a 14 als Pirineus) | Es mira cada zona per separat i es conserva l'última bona fins a 7 dies |
| Es descobreix tard que la font ha canviat de format | El programa s'atura si no reconeix la versió, i no publica |

## Alternatives

- **Neu de Copernicus a 20 m, sense omplir.** Més fina, però del 18 al 23 de desembre als Pirineus només hi ha 16 fitxers, amb els núvols buits. Pot venir després, per al detall de prop.
- **El navegador demana la imatge a Copernicus.** Sense feina diària, però el límit és de 10.000 peticions al mes per a tots els usuaris junts. A unes 20 per pantalla, són 500 pantalles.
- **Neu de la NASA (VIIRS), directa al navegador.** Sense clau ni allotjament, però el servei de tessel·les s'atura al zoom 8, uns 450 m per píxel. No serveix per mirar una pala.
- **Open-Meteo.** Dona nevada, gruix i previsió, tot calculat amb models d'1 a 11 km. Per a ús comercial cal [subscripció](https://open-meteo.com/en/pricing). Encaixa com a segon bloc, en números a la targeta del punt i no com a colors sobre el terreny.

## Què hem de comprovar abans del pla

1. Amb dos dies reals: quin percentatge dels Pirineus i dels Alps queda sense dades, i quina edat tenen els píxels.
2. Quant pesen els arxius un cop fets, i quant triga el programa.
3. Si el resultat s'entén: una captura de l'Aneto i una de Chamonix, comparades amb la imatge de satèl·lit del mateix dia.

Si més d'una quarta part del terreny per sobre de 1.500 m queda sense dades de 7 dies o menys, tornem a mirar la decisió. El llindar és una proposta.

## Què ha triat l'Alex (2026-12-24)

1. Primer, on hi ha neu. La previsió per punt, després i a part.
2. Es pinten dades de fins a 7 dies, i més fluixes a partir de 3.
3. És una vista més del desplegable, «Snow», sense barrejar-la amb els colors del pendent.
4. Al principi s'actualitza a mà. La feina diària arriba quan hi hagi allotjament (#66).

## Referències

Targeta #176, ADR-0002 (PMTiles estàtics) i tasca #66 (R2).
