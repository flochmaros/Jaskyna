# Jaskyňa

Úlohy, poznámky a denník v rytme slnka. Farby sa menia podľa skutočného slnka nad Breznom, v noci bez modrého svetla.

**Appka:** https://flochmaros.github.io/Jaskyna/

## Na iPhone
1. Otvor adresu v Safari.
2. Zdieľať → **Pridať na plochu**.
3. Otvor Jaskyňu z plochy → dole v zozname **Nastavenia** → **Vložiť kód** a vlož kód Jaskyne.
4. Tam isto zapni **Upozornenia** a povoľ ich (iOS 16.4 a novší, iba z ikony na ploche).

Na počítači stačí otvoriť adresu v Chrome, rozloženie sa prispôsobí samo.

## Čo vie
- **Úlohy:** termín a čas píšeš rovno do textu („nemčina zajtra o 16“, „basket v piatok 18:30“), výkričník = dôležité.
- **Google Kalendár:** udalosti na dnes a 7 dní sa samy objavia v úlohách (aj opakované, napr. škola). Zrušená udalosť zmizne, nič sa nezdvojí.
- **Poznámky** s vyhľadávaním a pripínaním.
- **Denník:** jeden zápis na deň, nálada a tri krátke otázky. K dňu môžeš nahrať aj hlas (do 5 minút, viac záznamov); záznamy sú v zariadení, cez synchronizáciu idú aj na server (akcie `aput`/`aget`/`adel` vo Workeri, treba ho nasadiť znova) a v záložnom súbore nie sú.
- **Séria:** deň sa ráta, keď splníš úlohu alebo píšeš denník. Jeden voľný deň za týždeň ju nezruší.
- **Ušiak**, netopier, ktorý reaguje na to, ako ti ide, a posiela upozornenia (najviac dve všeobecné denne, v noci ticho).
- **Prehľad:** týždeň a mesiac deň po dni (spánok, nálada, tréningy, úlohy), karty z hodiniek, porovnanie dní po dlhšom a kratšom spánku a hodnotenie od Claude.
- **Synchronizácia** mobilu a počítača, funguje aj offline (dobehne, keď je internet).

## Ako funguje synchronizácia
Malý server na Cloudflare Workers ([worker/worker.js](worker/worker.js)) drží dáta v Cloudflare KV
a sprostredkuje Google Kalendár z jeho tajnej iCal adresy. Appka sa naň pripája tajným kódom.
Pri každej položke vyhrá novšia zmena, zmazané položky sa nevrátia.

Denné súčty z hodiniek Garmin posiela domáci ThinkPad akciou `gput` a appka ich číta cez `gget`. Sú pod vlastným kľúčom `garmin`, mimo úloh a denníka. Chýbajúce pole znamená nenamerané, nie nulu.

Nastavenie Workera (Cloudflare → Workers & Pages → jaskyna → Settings):
- `KLUC` (Secret): tajný kód, ten istý vkladáš do appky
- `ICAL` (Secret): Google Kalendár → Nastavenia → tvoj kalendár → *Tajná adresa vo formáte iCal*
- `DATA` (KV binding): namespace `jaskyna`
- Cron Trigger `*/5 * * * *` (upozornenia); texty upozornení sú v [spravy.json](spravy.json), nové pridávaj na koniec zoznamu

Kód ani iCal adresu nikdy nedávaj do GitHubu.

## Súbory
`index.html` appka, `seria.js` séria, `bat.js` netopier, `fx.js` zvuky a oslavy, `stats.js` Prehľad, `audio.js` hlasový denník, `sw.js` offline režim a upozornenia, `worker/worker.js` server.
Pravidlá série sú v `seria.js` aj vo `worker/worker.js`, meň ich naraz.

## Úpravy
Po každej zmene súborov zvýš `VERZIA` v `sw.js`, inak mobil môže ukázať starú verziu.
