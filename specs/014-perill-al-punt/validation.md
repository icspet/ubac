# Validació: 20 punts amb butlletins del 24 de desembre de 2026 (SC-001)

Fets amb l'app (servidor local, DEM i butlletins reals) el 24 de desembre entre les 14:30 i les 14:45. L'alçada i l'orientació són les que diu la targeta.

**Qui ho ha comprovat**: només Claude. L'Alex no n'ha repetit cap.

**Contra què**: les files CAAML que `static.avalanche.report` publica per a cada servei, llegides a part del codi de l'app. Per a Andorra, també la [pàgina oficial](https://www.meteo.ad/en/snowstate). Per al Tirol la font oficial és la mateixa. No he comparat els altres serveis amb la seva pàgina: la de l'ICGC i la d'Aragó no donen els graus sense navegador, i la de Baviera em va tornar una pàgina antiga.

| #   | Punt (lat, lng)                    | Alçada, orientació | Zona             | Files publicades                 | La targeta diu                        |
| --- | ---------------------------------- | ------------------ | ---------------- | -------------------------------- | ------------------------------------- |
| 1   | Pic du Midi (42.936, 0.142)        | 2806 m, SW         | FR-66            | 2 sota 1600, 3 sobre             | 3, sobre 1600 m                       |
| 2   | Vignemale (42.774, -0.147)         | 3265 m, E          | ES-AR-10 i FR-66 | 3; 2 sota 1600, 3 sobre          | 3 Aragón i 3 Météo-France             |
| 3   | Carlit (42.571, 1.931)             | 2876 m, W          | FR-73            | 2 sota 1800, 3 sobre             | 3, sobre 1800 m                       |
| 4   | Aiguilles Rouges (45.960, 6.868)   | 2206 m, NE         | FR-03            | 2 sota 2000, 3 sobre             | 3, sobre 2000 m                       |
| 5   | La Meije (45.005, 6.307)           | 3786 m, N          | FR-15            | 3                                | 3                                     |
| 6   | Puigmal (42.383, 2.117)            | 2902 m, S          | ES-CT-TF         | 1                                | 1, «Danger 1 is not zero danger»      |
| 7   | Pedraforca (42.240, 1.704)         | 2338 m, N          | ES-CT-PR         | 1 i 2, sense alçada              | 2 (el més alt)                        |
| 8   | Besiberri (42.598, 0.822)          | 2701 m, SW         | ES-CT-RF         | 2 sobre 2100, 1 sota             | 2, sobre 2100 m                       |
| 9   | Pica d'Estats (42.667, 1.398)      | 3137 m, NE         | ES-CT-L-04       | 3                                | 3, ICGC                               |
| 10  | Aneto (42.631, 0.657)              | 3389 m, NE         | ES-AR-17 i 18    | 3                                | 3                                     |
| 11  | Monte Perdido (42.676, 0.034)      | 3306 m, NW         | ES-AR-11 i 12    | 3                                | 3                                     |
| 12  | Anayet (42.781, -0.444)            | 2214 m, NW         | ES-AR-04         | 3                                | 3                                     |
| 13  | Coma Pedrosa (42.592, 1.444)       | 2925 m, NE         | AD-01            | 3 i 2, sense alçada              | 3 (oficial: 3 sobre 2200 m)           |
| 14  | Pas de la Casa (42.540, 1.730)     | 2178 m, NE         | AD-01            | 3 i 2, sense alçada              | 3 (el més alt; a 22 m del límit)      |
| 15  | Stubai (46.990, 11.120)            | 2746 m, E          | AT-07-22         | 2 sota el bosc, 3 sobre          | 3, «Treeline not placed»              |
| 16  | Ötztal (46.910, 10.870)            | 3088 m, E          | AT-07-20         | 2 sota el bosc, 3 sobre          | 3, «Treeline not placed»              |
| 17  | Kitzbühel (47.380, 12.350)         | 1720 m, E          | AT-07-17-02      | 1 sota el bosc, 2 sobre          | 2, «Treeline not placed»              |
| 18  | Zugspitze (47.421, 10.985)         | 2947 m, SE         | AT-07-03 i DE-BY | 1 i 2 (Tirol); 2 i 3 (Baviera)   | 3 Baviera, després 2 Tirol            |
| 19  | Marmolada (46.435, 11.850)         | 3312 m, NW         | IT-32-TN-16      | 2 sota el bosc, 3 sobre; METEOMONT 3 | 3 Trentino i 3 METEOMONT          |
| 20  | Zermatt (46.020, 7.750)            | 1609 m, W          | CH-4222          | resum del dia: 3                 | 3, només grau regional i enllaç       |

En els 20 el grau és el publicat per a la franja, o el més alt quan no es pot saber la franja. Serveis: Météo-France, ICGC, Aragón, Andorra, Tirol, Baviera, Trentino, METEOMONT i SLF (nou).

## El que no s'ha pogut fer

- El fitxer del Centre de Lauegi d'Aran no existia aquell dia (404).
- Cap punt amb matí i tarda diferents: no n'hi havia en els butlletins baixats. Ho cobreixen les proves amb el butlletí de Météo-France del 22 de desembre.

## Per repetir

Els punts 13 i 14: el fitxer d'Andorra no porta les alçades que sí que diu la pàgina oficial (3 sobre 2200 m a la zona nord). La targeta dona el més alt a qualsevol alçada i diu «Elevation not given, highest shown». El mateix passa a l'ICGC al Prepirineu.

## Cost de trobar la zona

Primer punt: 16 KB de capçalera i índex, i una tessel·la de 1,5 a 17 KB. Els punts següents només la tessel·la. Uns 45 ms per petició amb la connexió oberta, uns 450 ms la primera. El fitxer sencer fa 9,7 MB i no es baixa mai.
