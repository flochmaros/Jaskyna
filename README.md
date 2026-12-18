# Jaskyňa

Úlohy, poznámky a denník v rytme slnka. Farby sa menia podľa skutočného slnka nad Breznom, v noci bez modrého svetla.

**Appka:** https://flochmaros.github.io/Jaskyna/

## Na iPhone
1. Otvor adresu v Safari.
2. Zdieľať → **Pridať na plochu**.
3. Otvor Jaskyňu z plochy → dole v zozname **Synchronizácia a záloha** → **Vložiť kód** a vlož kód Jaskyne.

## Čo vie
- **Úlohy:** termín a čas píšeš rovno do textu („nemčina zajtra o 16“, „basket v piatok 18:30“), výkričník = dôležité.
- **Google Kalendár:** udalosti na dnes a 7 dní sa samy objavia v úlohách (aj opakované, napr. škola). Zrušená udalosť zmizne, nič sa nezdvojí.
- **Poznámky** s vyhľadávaním a pripínaním.
- **Denník:** jeden zápis na deň, nálada a tri krátke otázky. Počíta, koľko dní za sebou píšeš.
- **Synchronizácia** mobilu a počítača, funguje aj offline (dobehne, keď je internet).

## Ako funguje synchronizácia
Malý server na Cloudflare Workers ([worker/worker.js](worker/worker.js)) drží dáta v Cloudflare KV
a sprostredkuje Google Kalendár z jeho tajnej iCal adresy. Appka sa naň pripája tajným kódom.
Pri každej položke vyhrá novšia zmena, zmazané položky sa nevrátia.

Nastavenie Workera (Cloudflare → Workers & Pages → jaskyna → Settings):
- `KLUC` (Secret): tajný kód, ten istý vkladáš do appky
- `ICAL` (Secret): Google Kalendár → Nastavenia → tvoj kalendár → *Tajná adresa vo formáte iCal*
- `DATA` (KV binding): namespace `jaskyna`

Kód ani iCal adresu nikdy nedávaj do GitHubu.

## Úpravy
Po každej zmene súborov zvýš `VERZIA` v `sw.js`, inak mobil môže ukázať starú verziu.
