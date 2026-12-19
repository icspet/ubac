# Llista abans de llançar

Comprovacions abans de cada pas públic d'Ubac, adaptades d'una llista genèrica per a apps fetes amb IA. Avui Ubac és una web estàtica sense servidor, sense comptes i sense IA a l'app, així que molts punts encara no apliquen. Cada bloc diu quan cal.

## Ara (el repo és públic des del 2026-12-19)

- [x] Cap clau d'API al codi del navegador (comprovat el 2026-12-19).
- [x] `.env` és a `.gitignore` i no s'ha comès mai (comprovat a tot l'historial el 2026-12-19).
- [ ] Si mai es filtra una clau, es revoca i se'n fa una de nova; esborrar-la del repo no n'hi ha prou.
- [ ] Límit de despesa dur al compte d'Anthropic i a qualsevol servei de pagament.

## Abans de la URL pública i la landing

- [ ] CORS de R2 obert només als dominis d'Ubac, no a tothom (T034).
- [ ] Missatges d'error sense traces internes per a l'usuari.
- [ ] Estats de càrrega i de buit a cada pantalla (el mapa sense relleu, sense dades, sense xarxa).
- [ ] Funciona en un Android barat i a Safari d'iPhone, provat en telèfons de veritat, no només en l'emulació de Playwright.
- [ ] Imatges comprimides i carregades quan calen.
- [ ] Títol, descripció i etiquetes `og:` per pàgina; la imatge `og` es veu bé en enganxar l'enllaç a X i a WhatsApp.
- [ ] Pàgines de privacitat, condicions i limitació de responsabilitat (allaus), i "com llegir aquest mapa".
- [ ] Una manera de contactar amb nosaltres.
- [ ] Errors en producció recollits en un lloc que mirem (#132).
- [ ] Avís quan la web cau, abans que ho digui un usuari.
- [ ] Analítica dels tres esdeveniments que importen, per exemple: obrir el mapa, activar el pendent, tornar en una setmana (#133).
- [ ] Desfer un desplegament dolent en menys de cinc minuts (tornar a la versió anterior a Cloudflare Pages).
- [ ] Cost per usuari conegut si hi ha un pic de visites (ample de banda de R2 i peticions de tessel·les).
- [ ] Provat sense sessió, en una finestra privada.
- [ ] La llista d'espera té límit de peticions contra bots, i el clic doble no envia dues vegades.

## Quan hi hagi domini i correu

- [ ] SPF, DKIM i DMARC configurats.
- [ ] Els correus (llista d'espera, restablir contrasenya) no van a correu brossa.

## Quan hi hagi comptes (Supabase)

- [ ] Seguretat a nivell de fila (RLS) activa a cada taula.
- [ ] Ningú no llegeix dades d'un altre canviant un identificador a la URL.
- [ ] Les rutes d'administració comproven el rol al servidor, no només amaguen el botó.
- [ ] Els tokens caduquen i es renoven.
- [ ] Els enllaços de restablir contrasenya serveixen una sola vegada i caduquen.
- [ ] El registre té límit de peticions.
- [ ] L'usuari pot esborrar el seu compte i les seves dades (RGPD).
- [ ] Les dades de l'usuari mai no entren en una consulta SQL sense paràmetres.
- [ ] Les pujades (fotos d'observacions, GPX) comproven tipus i mida al servidor.
- [ ] Còpies de seguretat de la base de dades, i se n'ha restaurat una almenys una vegada.
- [ ] Les migracions s'han aplicat a producció, no només en local.
- [ ] Índexs a les columnes que es consulten (espacials inclosos).

## Quan hi hagi pagaments (Pro)

- [ ] El pagament es confirma amb el webhook, no amb la pàgina d'èxit.
- [ ] Els webhooks comproven la signatura.
- [ ] Devolucions i pagaments fallits treuen l'accés.
- [ ] Provat tot el camí, del registre al pagament, amb una targeta real i un compte nou.

## Si mai hi ha IA a l'app

Avui no n'hi ha cap. Si s'hi afegeix, cal: límit de peticions per usuari, límit de despesa, cap text d'usuari directament al prompt del sistema, respostes en streaming, i que l'app aguanti una resposta lenta, buida o un proveïdor caigut.
