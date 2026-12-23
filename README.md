# Jaskyňa

Úlohy, denník a zdravie v rytme slnka. Farby sa menia podľa skutočného slnka nad Breznom, v noci bez modrého svetla.

**Appka:** https://flochmaros.github.io/Jaskyna/

## Na iPhone
1. Otvor adresu v Safari.
2. Zdieľať → **Pridať na plochu**.
3. Otvor Jaskyňu z plochy → dole v zozname **Nastavenia** → **Vložiť kód** a vlož kód Jaskyne.
4. Tam isto zapni **Upozornenia** a povoľ ich (iOS 16.4 a novší, iba z ikony na ploche).

Na počítači stačí otvoriť adresu v Chrome, rozloženie sa prispôsobí samo.

## Čo vie
- **Úlohy:** termín a čas píšeš rovno do textu („nemčina zajtra o 16“, „basket v piatok 18:30“), výkričník = dôležité.
- **Opakované úlohy:** napíš „25 klikov každé ráno“ alebo „voda každý deň“, prípadne zvoľ Opakovať v úprave úlohy. Každý deň príde nový kus, nesplnený z včera sa stratí a nie je po termíne.
- **Prázdniny:** školské prázdniny (Banskobystrický kraj, zoznam `PRAZD` v `index.html`, raz za rok ho doplň) sa zapnú samy a škola, klavír a tréningy z kalendára sa v úlohách neukážu. Čo má voľno a dokedy sa mení v Nastaveniach → Prázdniny, kde sa dá zapnúť aj vlastné voľno. V Google Kalendári sa nič nemení.
- **Pod dnešným zoznamom:** zajtrajšok v jednom riadku a „Ako sa máš“ (nálada, zdravie, prechod na nahrávanie). Píše sa do toho istého zápisu ako v Denníku.
- **Google Kalendár:** udalosti na dnes a 7 dní sa samy objavia v úlohách (aj opakované, napr. škola). Zrušená udalosť zmizne, nič sa nezdvojí.
- **Denník:** jeden zápis na deň, nálada, zdravie (v poriadku, niečo na mňa lezie, chorý a príznaky; dá sa doplniť aj spätne), hlasový záznam a tri krátke otázky. Záznam má najviac 5 minút a môže ich byť viac. Ostáva v zariadení, cez synchronizáciu ide aj na server (akcie `aput`/`aget`/`adel` vo Workeri, treba ho nasadiť znova) a v záložnom súbore nie je.
- **Séria:** deň sa ráta, keď splníš úlohu alebo píšeš denník. Jeden voľný deň za týždeň ju nezruší.
- **Ušiak**, netopier, ktorý reaguje na to, ako ti ide, a posiela upozornenia (najviac dve všeobecné denne, v noci ticho).
- **Zdravie:** denná správa od Claude, jedna veta o tom, ako na tom dnes si (pravidlá sú pri funkcii `verdikt` v `zdravie.js`), dnešný spánok (plný kruh = 8 hodín), Body Battery, pokojový tep, stres a kroky z hodiniek, vývoj spánku, tepu, stresu, Body Battery a tréningov za 7 a 30 dní a posledné tréningy s týždenným súčtom. Čísla sa porovnávajú s tvojím zvykom (medián predošlých 28 dní, aspoň 7 nameraných), nie s normou. Farba znamená iba stav: zelená lepšie, jantárová pozor, červená mimo tvojej normy, bežné je tlmené; vždy je pri nej aj slovo alebo ikona. Kroky nikdy nie sú zlé a nízky dnešný stres či Body Battery sa nehodnotí, kým deň beží. Dni, keď si zapísal, že na teba niečo lezie alebo si chorý, sú v grafoch vyšrafované.
- **Nábeh na chorobu:** keď je pokojový tep výrazne nad zvykom a k nemu ešte niečo (stres, Body Battery, spánok), alebo si zapíšeš „niečo na mňa lezie“ a sedí aspoň jeden údaj, Zdravie aj Úlohy to ukážu. Nie je to diagnóza. Pravidlo je pri funkcii `nabeh` v `zdravie.js`, prahy v `PR` v `stats.js`; to isté má `worker/worker.js` a denná správa, meň ich naraz.
- **Prehľad:** ako to spolu súvisí. Hodnotenie od Claude, porovnanie dní po dlhšom a kratšom spánku, čísla, posledných 7 alebo 30 dní deň po dni (spánok, nálada, tréningy, úlohy) a aktivita.
- **Synchronizácia** mobilu a počítača, funguje aj offline (dobehne, keď je internet).

## Ako funguje synchronizácia
Malý server na Cloudflare Workers ([worker/worker.js](worker/worker.js)) drží dáta v Cloudflare KV
a sprostredkuje Google Kalendár z jeho tajnej iCal adresy. Appka sa naň pripája tajným kódom.
Pri každej položke vyhrá novšia zmena, zmazané položky sa nevrátia.

Denné súčty z hodiniek Garmin posiela domáci ThinkPad akciou `gput` a appka ich číta cez `gget`. Sú pod vlastným kľúčom `garmin`, mimo úloh a denníka. Chýbajúce pole znamená nenamerané, nie nulu.

Texty od Claude sú v poli `notes` (`t` nadpis, `b` text), synchronizujú sa a zálohujú: `r-RRRR-MM-DD` týždeň, `rm-RRRR-MM` mesiac, `rd-RRRR-MM-DD` denná správa (krátky nadpis, 1 až 3 krátke odseky). Týždeň a mesiac ukazuje Prehľad, dennú správu Zdravie, najviac 3 dni starú. Odkaz `#poznamka=<id>` otvorí to správne. Bežné poznámky appka už neukazuje, staré však v údajoch a v zálohe ostávajú. V `notes` sú aj nastavenia s údajmi v poli `v`: `op-<základ>` opakovaná úloha a `prazdniny`. Úloha z opakovania má pole `op` a id podľa dňa.

Nastavenie Workera (Cloudflare → Workers & Pages → jaskyna → Settings):
- `KLUC` (Secret): tajný kód, ten istý vkladáš do appky
- `ICAL` (Secret): Google Kalendár → Nastavenia → tvoj kalendár → *Tajná adresa vo formáte iCal*
- `DATA` (KV binding): namespace `jaskyna`
- Cron Trigger `*/5 * * * *` (upozornenia); texty upozornení sú v [spravy.json](spravy.json), nové pridávaj na koniec zoznamu

Kód ani iCal adresu nikdy nedávaj do GitHubu.

Zdravie v denníku sú polia zápisu `zs` (1 v poriadku, 2 niečo lezie, 3 chorý) a `pr` (príznaky: hrdlo, nadcha, kasel, teplota, hlava, brucho, unava, boli). Zápis, ktorý ich nemá, ich na inom zariadení nezmaže.

## iPhone z plochy
iOS dáva appke z plochy výšku menšiu o stavový riadok a spodný pás displeja sa nedá vykresliť. Appka to spozná (trieda `kratky`, funkcia `vyska`), nepridá dole ďalší okraj a pás splynie s pozadím. Spodný okraj píš preto vždy cez `var(--dole)`, nie cez `env()`. Skutočné rozmery sú úplne dole v Nastaveniach.

## Súbory
`index.html` appka, `seria.js` séria, `bat.js` netopier, `fx.js` zvuky a oslavy, `stats.js` Prehľad a spoločné grafy, `zdravie.js` Zdravie (potrebuje `stats.js`), `audio.js` hlasový denník, `sw.js` offline režim a upozornenia, `worker/worker.js` server.
Pravidlá série sú v `seria.js` aj vo `worker/worker.js`, meň ich naraz.

## Úpravy
Po každej zmene súborov zvýš `VERZIA` v `sw.js` a rovnaké číslo `?v=` pri skriptoch v `index.html`, inak mobil môže chvíľu miešať starú a novú verziu.
