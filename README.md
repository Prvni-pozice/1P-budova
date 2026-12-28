# 1P — 3D koncept firemní budovy

Nástroj na hledání dispozice, ne architektonický projekt. Model se **generuje
ze specu** — geometrie, plochy i dimenze rozvodů. Když se změní číslo ve spec,
přepočítá se všechno ostatní.

Verze se přepínají v panelu vlevo nahoře (a drží se v adrese za `#`).
**Aktuální směr je F**, otevírá se jako výchozí:

| | verze | spec | co je uvnitř |
|---|---|---|---|
| **A** | firemní budova | `src/spec.js` | jump aréna, bar, fitness a sim racing v patře |
| **B** | s 5 jednotkami | `src/spec-byty.js` | 4 byty 2+kk + jednotka 5 (byt/kancelář), sport v přízemí |
| **C** | nudle 3+kk | `src/spec-nudle.js` | přízemí jako B, patro = 3 nudle 84 m² přes celý rozpon |
| **D** | vesnička | `src/spec-vesnice.js` | žádná hala — kontejnerové buňky kolem návsi na celém pozemku |
| **E** | sklad + kanceláře | `src/spec-sklad.js` | kanceláře ve 2 podlažích na východě, zbytek sklad; hala usazená na pozemek s dokovými rampami |
| **F** | celá hala s dokem | `src/spec-hala.js` | 18 × 56 m najednou: kanceláře, 5 bytů, sklad a venkovní rampa pro kamion z čela |

```bash
npm install
npm run dev          # http://116.203.103.27:5186/       (verze F)
                     # http://116.203.103.27:5186/#firma (verze A)
                     # http://116.203.103.27:5186/#byty  (verze B)
                     # http://116.203.103.27:5186/#nudle (verze C)
                     # http://116.203.103.27:5186/#vesnice (verze D)
                     # http://116.203.103.27:5186/#sklad (verze E)
npm test             # všechny testy souběžně + audit (pár vteřin)
node test_spec.mjs   # kontrola varianty A (151 kontrol)
node test_byty.mjs   # kontrola varianty B (byty, pavlač, požární úseky)
node test_nudle.mjs  # kontrola varianty C (nudle, chodba, střešní okna)
node test_vesnice.mjs # kontrola varianty D (modularita, rozestupy, chodníky)
node test_sklad.mjs  # kontrola varianty E (odstupy na pozemku, doky, rampa,
                     # hloubka manipulační plochy, otočka, průchodnost)
node test_hala.mjs   # kontrola varianty F (dok, zacouvání soupravy, byty, sklad)
node audit.mjs       # projektantský audit všech verzí: kolize předmětů,
                     # přesahy přes stěny, věci zapuštěné v obvodové zdi,
                     # sloupy rámů ve dveřích, věci ve vstupech, rozvody
                     # v prostupech (0 nálezů)
node plans.mjs       # 2D výkresy hal → plans/, plans/byty/, plans/nudle/, plans/sklad/, plans/hala/
                     # půdorysy, 2 řezy, situace a 4 pohledy (fasády)
                     # (verze D výkresy zatím nemá)
node export.mjs nudle # ZIP ke stažení → export/budova-1P-nudle-vykresy.zip
```

Výkresy se před zabalením převádějí na PNG a renderují se k nim 3D pohledy
(obojí potřebuje headless Chromium, viz `review-tools/`):

```bash
node svg2png.mjs /data/bot/budova/plans/nudle 2          # SVG → PNG 2×
node shot-iso-hala.mjs http://…:5186/#nudle .../3d       # izometrie + kolmé pohledy
```

Rozcestník verzí je v `src/variants.js`. Generátory (`building.js`, `mep.js`,
`fitout.js`, `walk.js`) jsou společné a berou spec parametrem — přidat třetí
verzi znamená napsat nový spec a přidat řádek do `variants.js`.

## Zadání (společné pro všechny verze)

Celkový půdorys 18 × 56 m = 1 008 m², stavěno ve dvou etapách po 18 × 28 m.
Okap ~6 m, typizovaná montovaná hala, rastr 7 m (28 = 4×7, 56 = 8×7).
Cíl: z 504 m² půdorysu etapy 1 dostat vestavěnými patry 750–850 m² podlahové
plochy.

| | verze A | verze B | verze C |
|---|---|---|---|
| Podlahová plocha | 812 m² | 861 m² | 917 m² |
| Koeficient | 1,61× | 1,71× | 1,82× |
| Hrubá rezerva | 41 m² | 78 m² | 78 m² |
| Jednotky k pronájmu | — | 294 m² | 448 m² |

Verze E z tohohle zadání vystupuje: hala je jen 14 × 35 m, protože ji svírá
pozemek a hloubka dvora před doky (viz níž).

Verze B a C překračují horní mez záměrně: zastropení středu přidává
pronajímatelnou plochu.

## Verze A — program (počty, ze kterých se vybavení odvozuje)

```
Kanceláře 1P      8 lidí, výhled 10 → 10 pracovních míst
Jump aréna        40 osob ve špičce → 9 trampolín + airbag + dunk lane
Bar               nápoje a jednoduchá příprava, bez fritézy → 32 míst
Fitness           2 klece, lavičky, činky, zbytek volná plocha
Sim racing        2 rigy
Dílna             zvedák na auta + 3 ponky + 2 3D tiskárny
```

## Souřadnice

```
x = 0 na VÝCHODNÍM průčelí, roste na ZÁPAD   (etapa 1 = 0–28, etapa 2 = 28–56)
z = 0 na JIŽNÍ stěně (vstupy), roste na SEVER (rozpon 18 m)
y = výška nad podlahou přízemí
```

Znaménka nejsou libovolná: východ = −x, sever = +z, takže **východ × sever = +y**.
Kdyby platilo z+ = jih, byl by celý model zrcadlově převrácený — hlídá to test
v sekci KOMPAS.

## Verze A — řídicí princip dispozice

Sever je hranice pozemku (soused) → **slepá stěna**. Proto tam sedí servisní
pruh hloubky 6 m: provozy, které okna nechtějí (strojovna, sprchy, sklad,
sim racing), a celá páteř rozvodů. Jih má **všechny vstupy a vrata** a světlo
pro kanceláře, lobby a fitness. Východní štít je celoprosklený.

### Přízemí — 504 m²

```
Kanceláře 1P             x 0–7    z 0–12    84 m²   jih + prosklený východní štít
Kuchyňka + WC            x 0–7    z 12–18   42 m²   servisní pruh
Lobby / recepce / bar    x 7–14   z 0–12    84 m²   hlavní vstup z jihu
Šatny + sprchy + WC      x 7–14   z 12–18   42 m²   servisní pruh
Jump aréna (plná výška)  x 14–21  z 0–18   126 m²   přes celou hloubku
Sdílená dílna            x 21–28  z 0–13    91 m²   vrata z jihu
Strojovna                x 21–28  z 13–18   35 m²   u hranice etapy 2
```

### Patro — 308 m²

```
Chodba                   x 5,8–7  z 0–18    22 m²   propojuje schodiště se všemi
Klidové místnosti        x 0–5,8  z 0–5     29 m²
Rezerva k pronájmu       x 0–5,8  z 5–12    41 m²   hrubá stavba
Zasedačka / školicí      x 0–5,8  z 12–18   35 m²   sever = bez oslnění projekce
Fitness                  x 7–14   z 0–12    84 m²   jih = světlo
Sim racing               x 7–14   z 12–18   42 m²   sever = tma, bez oslnění
Dětské atrakce (galerie) x 14–21  z 15–18   21 m²   vykonzolovaná ze severní stěny
Sklad nad dílnou         x 21–28  z 6–13    49 m²   nad vjezdovou dráhou nesmí být
```

## Verze B — s pěti jednotkami

Zadání 23. 8. 2026: aréna se ruší, na jejím místě a na části lobby vznikají
**4 byty 2+kk, dva v přízemí a dva v patře, každý s vlastním vstupem zvenku**.
Kanceláře vepředu a dílna vzadu zůstávají. Bydlení je v této zóně podle
územního plánu **přípustné** — ověřeno na stavebním úřadě.
Revize 24. 8. 2026 přidala pátou jednotku a proběhla v pěti iteracích
(viz níž).

### Co dispozici určilo

**Světlo je jen z jihu.** Severní stěna je na hranici pozemku a zůstává slepá,
západní štít jednou zmizí v etapě 2, východní průčelí patří kancelářím. Obytná
místnost musí mít okno, takže se ložnice i obývák každého bytu musí vejít na
jižní fasádu — na to je potřeba nejmíň 6 m průčelí na byt. Čtyři byty ve dvou
podlažích tedy zaberou 14 m jižní fasády, a přesně 14 m je mezi kancelářemi
(x 0–7) a dílnou (x 21–28). **Na vstup do firmy tam nezbude ani metr.**

Proto se recepce stěhuje do východního pole (x 0–7, z 0–3,2) i s portálem —
vchod tedy zůstává z jihu, jak velí zbytek konceptu.

### Pět iterací revize 24. 8.

1. **Vnitřní jádro za recepcí.** Schodiště bývalo hluboko ve středu dispozice
   a chodilo se k němu přes komunitní prostor. Teď stojí s výtahem přímo za
   pultem (x 3,2–7, z 3,2–9), otevřené do vstupní haly: vejdeš a vidíš schody.
   Kanceláře se kolem jádra složily do L (pruh u okna + pracovní zóna za
   jádrem), sanita patra sedí hned vedle podesty.
2. **Jednotka 5 — 98 m² byt/kancelář.** Za byty v patře zela díra dolů do
   fitness. Střed se zastropil (x 7–21, z 7–14) a vznikla pátá jednotka:
   velký byt 3+kk, nebo kancelář — podle nájemce. Fasádu nemá žádnou, denní
   světlo dává **sedm střešních oken** (nad jednotkou už je jen střecha,
   světlíky jsou levné a pro obytnou místnost normově stačí). Vstup z chodby
   u vnitřního schodiště — pro kancelář přirozené, pro byt je to totéž co
   vstup bytového domu. Koupelna sedí na stoupačce koupelny bytu 3.
3. **Venkovní schodiště podél fasády.** Kolmé dvouramenné vyčnívalo 5,6 m do
   předpolí. Teď jde jedno přímé ocelové rameno rovnoběžně s jižní stěnou
   v pásu 1,2 m hned za pavlačí (běh 5,3 m, sklon ~32°), nahoře podesta
   a vstup mezerou v zábradlí pavlače. Otevřené stupně a odstup 1,5 m od
   fasády nechávají oknům přízemí světlo. Nejlevnější možná konstrukce —
   žádná mezipodesta, žádné zalomení.
4. **Střed přízemí bez vysokého skladu.** Sklad zůstává jen u dílny
   (store-gf). Fitness 49 m² hned u jádra, sim racing 28 m² za ním, šatna se
   sprchami a bezbariérovým WC u severní stěny. Zbylých **61 m² je hrubá
   rezerva** — nestaví se do ní nic, dokud není nájemce nebo potřeba růstu
   (nejblíž má k rozšíření fitness nebo sim centra).
5. **Ekonomika a požární úseky.** Jednotka 5 je vlastní požární úsek; nájem
   4 × 12 000 Kč (byty) + 13 000 Kč (jednotka 5, odhad).

### Byt 7 × 7 m = 49 m²

```
 v=7  ┌──────────┬──────┬──────────┐
      │ koupelna │ před-│ kuchyňský│   sever (vnitřní stěna)
 v=4,6├──────────┤ síň  ├──────────┤
      │ ložnice  │      │ obývák   │
 v=0  └──────────┴──────┴──────────┘   jih — okna a vstupní dveře
      u=0      2,7    4,1          7
```

Obývák s kuchyňským koutem 20 m², ložnice 12 m², koupelna s WC a pračkou
6,5 m², předsíň 10 m². Ložnice i obývák mají okno na jih, předsíň mezi nimi
nese vstupní dveře. **Koupelny bytů leží nad sebou** → dvě stoupačky (a třetí
sdílená s jednotkou 5). Byty 2 a 4 jsou zrcadlené, aby obývací pokoje
sousedily s venkovním schodištěm a pavlač běžela před obývákem, ne před
ložnicí.

### Přístup k jednotkám

Byty v přízemí mají dveře přímo z terénu. Byty v patře obsluhuje pavlač
x 9,7–18,3 s venkovním schodištěm podél fasády (iterace 3). Byty 1–4 se
s provozem firmy nikde nepotkají — ověřuje to walk test v obou směrech.
Jednotka 5 je vědomá výjimka: sdílí vnitřní schodiště s firmou, což jí
zároveň umožňuje fungovat jako kancelář.

### Sport na terénu, nad ním jednotka 5

Fitness a sim racing jsou v bezokenním středu přízemí: posilovna nad byty by
byla akustický průšvih a na terénu odpadá dimenzování stropu na 5 kN/m².
Nad fitness a simem teď bydlí jednotka 5 → fitness má těžkou plovoucí
podlahu (kročejový hluk) a jednotka je primárně nabízená jako kancelář;
jako byt s tím nájemce musí počítat (večerní provoz posilovny pod podlahou).

### Bilance verze B

```
Přízemí            504 m²      Byty 1–4        4 × 49 = 196 m²
Patro              357 m²      Jednotka 5               98 m²
Celkem             861 m²      Fitness                  49 m²
Koeficient          1,71×      Sim racing               28 m²
Hrubá rezerva       78 m²      Dílna + sklad           126 m²
```

Ekonomika v `spec-byty.js`: nájem **12 000 Kč/měs bez energií za byt**
(Zdeněk, 23. 8. 2026) = 576 tis. Kč/rok, jednotka 5 za 13 000 Kč/měs
(odhad) = 156 tis. Kč/rok. Provozní náklady bez arény a baru 1,18 mil.
Kč/rok jsou pořád jen odhad k ověření — provozní výsledek vychází na
~730 tis. Kč/rok, ale spolehlivá je zatím jen výnosová půlka.

### Rozhodnuto

- **Územní plán bydlení dovoluje** — nájemní byty v této zóně projdou
  (23. 8. 2026).
- **Nájem 12 000 Kč/měs** bez energií za byt (23. 8. 2026).
- **Hluk se zatím neřeší.** U verze A to plynulo z průmyslové zóny, teď je to
  vědomý odklad: až se projekt pohne dál, hygienické limity pro chráněný
  venkovní prostor, TČ, VZT dílny i zvedák budou téma.
- **Pavlač před oknem obýváku zůstává, jak je.** Kdyby to vadilo, řeší se to
  zvýšeným parapetem nebo odsazením pavlače od fasády.
- **Vysoký sklad zrušen, sklad jen u dílny; rozcestník verzí v modelu**
  (24. 8. 2026).

### Otevřené otázky verze B

- **Provozní náklady jsou odhad.** 1,18 mil. Kč/rok bez arény a baru je jen
  hrubý odhad — výnosová strana je zadaná, nákladová ne. Stejně tak nájem
  jednotky 5 (13 tis.) je odhad.
- **Jednotka 5 jako byt = kolaudace na zkoušku.** Střešní okna normově na
  denní osvětlení stačí, ale byt bez jediného svislého okna je na hraně
  komfortu; jako kancelář je jednotka bez diskuse. Nabízet primárně jako
  kancelář.
- **Předpolí a stání.** Řada stání je na z = −9. Skutečný počet stání pro
  5 jednotek + firmu a tvar příjezdu je věc situace, ne tohoto modelu.
- **Bez sklepů a kolárny.** Úložné prostory bytů jsou zatím jen komora
  v bytě. Kolárnu/kočárkárnu by šlo dodělat jako přístavek u schodiště,
  nebo vyčlenit kus hrubé rezervy středu.
- 61 m² hrubé rezervy středu čeká na obsah — nejblíž má k rozšíření fitness
  nebo sim centra, případně na kóje pro nájemníky.

## Verze C — nudle 3+kk přes rozpon

Zadání 26. 8. 2026: byty v patře jako „nudle" napříč celou hloubkou haly
(18 m). Přízemí zůstává jako ve verzi B (2 byty 2+kk s okny na jih, fitness,
sim, rezerva) — nudle funguje **jen v patře**: v přízemí je nad ložnicí
a dětským pokojem strop, střešní okno tam nedosáhne.

### Jedna nudle: ~4,67 × 18 m = 84 m² (3+kk)

Chodbový pruh 1,8 m (0,6 m skříně + 1,2 m průchod) + pokojový pruh ~2,87 m.
Od jihu: předsíň se vstupem z pavlače | obývák s KK přes oba pruhy
(průchozí), kuchyň zády k WC a koupelně → jedna stoupačka na byt | WC |
koupelna s pračkou | šatna | ložnice ⌂ | dětský pokoj ⌂⌂ přes celou šířku
u severní stěny.

**Sever je slepá stěna (hranice pozemku), okno tam nejde.** Ložnice
a dětský pokoj mají střešní okna v severní rovině střechy: stálé difuzní
světlo bez oslnění a žádná kolize s FVE (ta je jen na jižní rovině).

### Tři nudle v poli x 7–21

Byty A a C jsou zrcadlené, aby se koupelnové pruhy A|B potkaly zády k sobě
→ **dvě stoupačky na tři byty** (C má vlastní u stěny dílny). Všechny tři
vstupy z pavlače (x ~7,9 / 15,4 / 17,2), venkovní schodiště podél fasády
jako ve verzi B. Žádný vnitřní vstup — bydlení a firma se nepotkají nikde,
odpadá i kompromis jednotky 5 z verze B.

### Bilance a srovnání s verzí B (patro)

```
                       verze B         verze C
Jednotky nahoře        2× 2+kk + 98 m² 3× 3+kk 84 m²
Plocha pronájmu patra  196 m²          252 m²
Nájem patra (odhad)    444 tis. Kč/rok 558 tis. Kč/rok  (3× 15 500 Kč/měs)
Vstupy                 pavlač + vnitřní jen pavlač
```

Celkem verze C: 5 jednotek, 917 m² podlahové plochy, výnos jednotek
846 tis. Kč/rok (2× 144 + 3× 186 tis.).

### Slabá místa verze C

- **Ložnice 9,2 m²** — na dvoulůžko úsporný standard (postel 1,8 m
  + průchod po jedné straně).
- **Jediné fasádní okno na byt** (obývák) — zbytek světla jde střechou.
  V patře plnohodnotné, ale jiný charakter bydlení než klasický byt.
- **Fitness pod ložnicemi.** Pod byty A a B leží fitness (x 7–14, z 7–14)
  — těžká plovoucí podlaha zůstává nutností, večerní provoz je slyšet.
- Nájem 15 500 Kč/měs za 3+kk je ODHAD k ověření.

## Verze D — kontejnerová vesnička (zadání 29. 8.)

Úplně jiný přístup: žádná hala 18 × 56 m, ale **samostatné modulární buňky
z lodních kontejnerů** rozeseté po celém pozemku 2360/110 (~2 850 m²).
Vjezd v SV rohu od kruhového objezdu.

Model drží osový obdélník **72 × 40 m** (2 880 m²), odhadnutý 29. 8. z obrázku
katastrální mapy. **Přesný tvar parcely (28. 12.) je jiný** — jih 78,5 m, západ
42,2 m, sever rovně jen 47,7 m a severovýchodní roh ukusuje točna. Má ho zatím
jen varianta F; D a E stojí pořád na obdélníku. U varianty E se na sever nevejde
zároveň hala 35 m a otočka 22 m za ní, takže by se musela přeskládat.

- **Buňka = 2× 40' kontejner podélně vedle sebe**, uvnitř propojený bez
  příčky: 12,19 × 4,88 m ≈ 59 m². K tomu sólo 40' (30 m²) a 20' (15 m²).
- **Kontejnery na severní hranici stojí přímo na hraně pozemku a dělají
  plot** — sklad a technika okna nepotřebují, zády tvoří souvislou stěnu
  k sousedovi 2360/111. Zbytek hranice má lehké oplocení s bránou u vjezdu.
- **Náves** ~14 × 20 m uprostřed; na ni se otvírají vstupy kanceláří
  a prosklení baru. Parkování (8 stání vč. 1 bezbariérového) hned u vjezdu,
  auta dovnitř vesničky nejezdí.

Etapy — **etapa 1 je vymodelovaná naplno, 2 a 3 jen naznačené obrysy**
(`spec.future`), všechno na finálních pozicích, nic se pak nestěhuje:

| etapa | buňky | kontejnery |
|---|---|---|
| **1** | kanceláře A, bar/komunita, bydlení 2+kk, technika, sanita | 6× 40' + 2× 20' |
| 2 | fitness, sim racing, recepce | 3× 40' + 1× 20' |
| 3 | kanceláře B, dílna, sklad (3× 40' = plot) | 7× 40' |
| **celkem** | 11 buněk | **16× 40' + 3× 20' = 19 ks** |

Bydlení je 2+kk v jedné duo buňce: předsíň se vstupem z východního štítu,
koupelna, obývák s KK (jižní prosklení na terasu) a průchozí ložnice.
Přípojky se v etapě 1 dimenzují a pokládají na celou vesničku — kope se
jednou; technika proto sedí na severní hraně hned u vjezdu.

Co z programu haly ve verzi D není a proč: **jump aréna** (kontejnery nemají
výšku), **zvedák v dílně** (4,2 m se do 2,6 m nevejde — max nůžkový).
Otevřené: souhlas souseda / výjimka pro stavbu na hranici, kapacita stání,
nacenění buněk (odhad 12–15 mil. Kč za finál, etapa 1 ~5 mil.).

Model: `src/village.js` staví obálky buněk ze `spec.units` (stěny s otvory
z `openings`, plochá střecha, limetkové ostění vstupů = brand 1P jako
u haly), vybavení jde přes společný `fitout.js` (layouty `ves-*`), příčky
a vnitřní dveře bytu přes `partitionsFor`/`doorsFor`. Postava chodí po
vesničce (pláště buněk jsou pevné, dveřmi se prochází, hranice pozemku
drží jako plot). Editace tažením je u verze D vypnutá — buňky se editují
ve spec.

## Verze E — sklad s kancelářemi na pozemku (zadání 7. 9. 2026)

Zadání: nechat z firemní budovy **jen kanceláře, ve dvou podlažích na
východním konci**, všechno za nimi udělat jako jeden sklad — a poprvé
u haly ji **usadit na skutečný pozemek** (parcela 2360/110, stejná jako
u verze D, osový obdélník 72 × 40 m = 2 880 m²). K tomu odstupy: ~2 m od
severní hranice, začátek ~15 m od příjezdové silnice, za budovou místo na
otočení kamionu. Podél haly víc vrat než dosavadní dvoje, a to **dokových**
— proto se příjezdová cesta zapouští.

### Co z odstupů vyšlo

```
pozemek   72 × 40 m       x −15…57, z −24…16   (x = 0 je východní průčelí haly)
hala      35 × 14 m       x 0…35,  z 0…14      490 m² zastavěné
sever     2,0 m           slepá, požárně dělicí stěna na hranici
východ   15,0 m           parkoviště, chodník a vstup do kanceláří
západ    22,0 m           otočka kamionů ZA budovou (navazuje na dvůr → 22 × 40 m)
jih      24,0 m           manipulační plocha před doky
```

**Hala je 14 m hluboká, ne 18 jako A–C, a to je hlavní důsledek zadání.**
Souprava 16,5 m couvá kolmo do doku a při rozteči vrat 7 m na to potřebuje
zhruba 24 m dvora. Pozemek má 40 m, dva padnou na odstup od souseda —
na budovu tedy zbývá 14. S osmnáctimetrovou halou by před vraty zůstalo
20 m a kolmé couvání by nevyšlo.

Délka 35 m = 5 rámů rastru 7 m. Delší hala by ukrojila z otočky.

### Dokové rampy a zapuštěný dvůr

Podlaha skladu je na ±0,000, manipulační plocha je **zapuštěná o 1,20 m**.
To je běžná výška ložné plochy návěsu: vrata vycházejí rovnou do návěsu
přes vyrovnávací můstek a uvnitř skladu není žádná rampa. Zadání mluvilo
o „zapustit cca 1 m"; 1,20 je kóta, na kterou se dělají můstky.

- **3 dokovací vrata** 3,0 × 3,2 m v osách x 17,5 / 24,5 / 31,5 — rozteč 7 m
  = rastr haly, každá vrata v polovině pole (ne na rámu). K tomu nárazníky,
  vyrovnávací můstek, těsnicí límec a vodicí pruhy na desce.
- **Sjezd z ulice** rampou 15,5 m dlouhou, spád 7,7 % (pod 8 %, vyjede se
  i s nákladem a v zimě).
- **Únik ze skladu** je samostatnými dveřmi s venkovním schodištěm do dvora.
  Dokovací vrata únikovou cestou nejsou — pod nimi je 1,20 m sráz.
- Uličky mezi regály míří **přesně do os vrat**, takže vozík vyjede
  z uličky rovnou do návěsu.

**K prověření (levnější varianta):** místo hloubení celého dvora o 1,20 m
postavit podlahu haly na +0,30 nad rostlý terén a dvůr zapustit jen o 0,90.
Dokovací výška zůstane 1,20 m, ale ubude třetina výkopu a opěrných zdí.
Model drží horší variantu („podlaha = terén"), protože když vyjde ta,
vyjde i druhá.

**Kde je to těsné:** otočka za budovou má 22 m na šířku; plný oblouk
soupravy 16,5 m chce ~24 m. Navazuje ale přímo na 24 m hlubokou
manipulační plochu, takže se točí ve tvaru L — na jeden zátah je to těsné,
s jedním couvnutím pohodlné. Vlečná kružnice Ø 22 m je v modelu i v situaci
nakreslená.

### Dispozice

Kancelářský blok 10,5 × 14 m ve dvou podlažích (2 × 147 m²), sklad
24,5 × 14 m = 343 m² přes plnou výšku. Podlahová plocha celkem 637 m².

```
přízemí   Zádveří a recepce  0–6,3   × 0–6,5     Technická místnost 6,3–10,5 × 0–3,5
          Kuchyňka a denní   0–6,3   × 6,5–10,5  Schodišťová hala   6,3–10,5 × 3,5–10
          Kancelář expedice  0–6,3   × 10,5–14   Šatna a WC         6,3–10,5 × 10–14
patro     Kanceláře 1P       0–6,3   × 0–7       WC patra           6,3–10,5 × 0–4
          Zasedačka          0–6,3   × 7–10,5    Chodba a podesta   6,3–10,5 × 4–14
          Klidová m. a archiv 0–6,3  × 10,5–14
sklad     x 10,5–35, z 0–14, level 'full'
```

Pás x 0–6,3 je u světla (jižní fasáda + prosklený východní štít), pás
x 6,3–10,5 je servisní. **Servisní pruh je 4,2 m, ne 3,5** — do 3,5 m se
schodiště, výtah a průchod kolem nich nevejdou; walk test to našel jako
„od vstupu se nedá dojít nikam". Strojovna sedí u jižní stěny, protože
severní je slepá a zbylé dvě stěny bloku jsou vnitřní — jinam by se VZT
nenadechla.

Sklad je vlastní požární úsek: dovnitř vede zevnitř jediné propojení
(požární dveře ze schodišťové haly), všechny stěny mezi skladem
a kancelářemi jsou požární.

### Areál v modelu

Venkovní část u verze E není kulisa jako u A–C, takže má vlastní modul
`src/yard.js` řízený `spec.site`: hranice pozemku s plotem a dvěma branami,
zpevněné plochy a parkování na kótě terénu, zapuštěná betonová deska dvora
s opěrnými zdmi, rampa, doky s výbavou, obrys soupravy zacouvané do
prostředního doku a vlečná kružnice otočky. Trávník se kolem dvora rozpadne
na dlaždice (`groundPatches`) — celistvá rovina by manipulační plochu pod
sebou zakryla.

## Verze F — celá hala s čelním dokem (zadání 28. 12. 2026)

Zadání: stavět rovnou celých ~1 000 m², vepředu kanceláře, za nimi (zatím na
zkoušku) byty, zbytek normální sklad. K tomu **druhý vjezd do skladu z čela
budovy podél severní stěny**: kamion stojí níž, takže ložná plocha návěsu je
v rovině s podlahou skladu. Upřesnění téhož dne: couvá se **ze silnice od začátku
točny**, návěs zajede asi 2 m pod střechu, kabina smí stát na hraně pozemku,
budova má být co nejblíž ulici a pruh za dokem slouží k chystání zásilek.

```
hala        56 × 18 m    1 008 m² zastavěné, 1 256 m² podlah
pozemek     2 864 m²     skutečný tvar parcely 2360/110, k. ú. Pelhřimov
kanceláře   x 0–7        2 podlaží (kuchyňka, zázemí a chodba zasahují za byty)
byty        x 7–21       2× 2+kk v přízemí, 3× 2+kk v patře s pavlačí
sklad       x 21–56      587 m² přes plnou výšku, 2 vrata 4,0 × 4,2 m ze dvora
chystání    x 0–28, z 11,8–18   174 m², 33 palet (celý návěs) a ulička 3,1 m
čelní dok   vrata 3,6 × 3,4 m, návěs 2,2 m uvnitř, rampa 7,1 %, hrana −1,20 m
dvůr        sever, hloubka 21 m, vjezd z točny, 14 stání; 5 stání před kancelářemi
```

### Pozemek a umístění

Lomové body parcely, silnice a točny jsou z **RÚIAN (ČÚZK)**, staženo 28. 12. 2026
z veřejné služby `ags.cuzk.cz/arcgis/rest/services/RUIAN`. Jih 78,5 m, západ
42,2 m, sever rovně 47,7 m, výměra 2 864 m². Pás silnice má mezi parcelami 13,4 m,
točna Ø 31,3 m a leží přímo u severovýchodního rohu. Osa budovy jde podél jižní
hranice, „sever“ modelu míří asi 22° na západ od skutečného.

**Polohu haly určuje délka kamionu.** Souprava 16,65 m s návěsem 2,2 m uvnitř
potřebuje před vraty 14,45 m, blíž k silnici budova nemůže. Dalších 56 m haly
a 2 m od západní hranice se tam vejde, jen když hala stojí **3 m od jižní
hranice**. Severněji se pozemek zužuje:

| odstup od jihu | nejdelší hala |
|---|---|
| 3 m | 56 m (1 008 m²) — tak je to v modelu |
| 8 m | 53,8 m |
| 12 m | 49,8 m, tedy 49 m po rastru (882 m²) |
| u severní hranice (22 m) | 33,8 m |

### Rampa a couvání

Kamion přijede po silnici k začátku točny a odtud couvá obloukem 107° rovnou do
doku, na stranu řidiče. Po nakládce vyjede do točny a otočí se v ní. Stopa vede
jen po silnici, točně a vlastním pozemku, k protější straně silnice zbývá 5,8 m.
Počítá to `src/truck.js`; stejný výpočet kreslí žlutou plochu ve 3D i v situaci.
Rozšíření rampy kopíruje stopu soupravy s odstupem 0,4 m.

V modelu je terén rovina, takže návěs při nakládce **stojí ve sklonu 7,1 %**, zádí
dolů. Výrobci doků uvádějí jako strop 10 %; pro ruční paletový vozík se
u novostaveb počítá nejvýš 6 %.

**Skutečný terén doku nahrává.** Podle vrstevnic ZTM 5 (po 1 m) je u kabiny asi
512,6 m, u průčelí 513–514 m a na západním konci haly 515,5 m. S podlahou kolem
513,8 m by silnice u doku ležela o těch 1,2 m níž sama, rampa by byla skoro
vodorovná a voda by netekla k vratům. Cenou je zářez do 1,7 m na západě. Platí
to, jen když silnice půjde po terénu — rozhodne její projekt a zaměření.

### Otevřené otázky

- **Tři metry od jižní hranice.** Vede tam chodník, schodiště na pavlač a okna
  bytů. Požárně nebezpečný prostor ani odstupy obytných oken od souseda
  2360/109 nejsou ověřené. Kdyby nevyšly, řeší to hala 49 m se 12 m odstupem.
- **Výšky.** Kóta podlahy proti silnici, viz výš.
- **Vozovka.** Katastr zná jen pás 13,4 m, ne obrubníky, chodník ani ostrůvek
  v točně. Souprava z pásu potřebuje 7,6 m od naší hranice.
- **Dráha kamionu** je ideální výpočet (rejd 40°, rezerva 0,3 m na stranu).
  Projektant ji musí ověřit normovou šablonou vlečných křivek.
- **Voda a led.** Dokud rampa klesá k budově, teče déšť k hraně skladu: žlab,
  jímka s čerpadlem, vyhřívání nebo posyp.
- **Ze dvora ke vchodům bytů** se jde kolem celé haly, proto mají stání před
  kancelářemi.
- **Byty vedle chystání**: požární a hluková stěna, provoz v noci.
- **Ložnice bytů v patře** mají jen střešní okna, zázemí v přízemí je bez
  denního světla.
- **Ekonomika** (náklady, nájmy) se pro F zatím nepočítala.

## Investiční náklady

Model počítá jen PROVOZ (`spec.economy` — roční tržby a náklady). Investice
v modelu není. Orientační sazby, ze kterých vycházejí čísla zmiňovaná
v debatě (vesnička ~13 mil., hala etapa 1 ~22 mil.), jsou sepsané
v [docs/naklady-odhad.md](docs/naklady-odhad.md) — **jsou to odhady, ne
nabídky.** Kapex model do specu má smysl přidat až nad reálnými sazbami,
jinak by dodával falešnou přesnost.

## Výkresy a export ke stažení

`node plans.mjs <verze>` generuje devět SVG: dva půdorysy, dva řezy, situaci
a **čtyři pohledy (fasády)**. Pohledy berou otvory ze stejného `openingsFor`
jako 3D model, takže výkres nemůže lhát o oknech — a kreslí navíc portál
vstupu, pavlač s venkovním schodištěm, fasádní FVE (kde na ni mezi otvory
zbylo místo) a střešní okna severní roviny v průmětu.

POZOR NA ZRCADLENÍ (spletl jsem ho už dvakrát): pohled ukazuje to, co divák
vidí, když stojí venku proti té stěně — jižní má **východ vpravo**, severní
východ vlevo, východní **jih vlevo**, západní jih vpravo.

`node export.mjs <verze>` sbalí složku výkresů do jednoho ZIPu v `export/`
včetně `CTI-MNE.txt` (co je co, jak si to otevřít, odkaz na živý model).
Balí se přes `python3 -m zipfile` — na serveru není `zip`.

Kompletní balíček se dělá ve třech krocích:

```bash
node plans.mjs nudle                                    # SVG
node ../review-tools/svg2png.mjs plans/nudle 2          # PNG náhledy
node ../review-tools/shot-iso-hala.mjs URL#nudle plans/nudle/3d   # 3D pohledy
node export.mjs nudle                                   # ZIP
```

## Co se dopočítává samo

- **Otvory v plášti** z bloků, které se stěny dotýkají — dílna si nese vrata,
  lobby vstup, aréna prosklení. Stěny v `spec.blindWalls` zůstanou slepé.
  Při kolizi otvorů ustoupí okno, ne dveře.
- **Trasy rozvodů** z pozice strojovny a bloků: páteř podél servisní stěny
  v každém podlaží, odbočka ke každému bloku, stoupačka u strojovny.
  Páteř vždycky dojede zaslepená až na hranici etapy 2.
- **Dimenze**: průměr VZT z průtoku (5 m/s), tepelná ztráta, chlazení,
  hlavní jistič ze soudobého příkonu. Sazby na m² jsou v `TYPES` ve `spec.js`.
- **FVE**: jižní střešní rovina celá, fasáda jen do volných polí mezi otvory
  (doplněk otvorů, takže se panely nikdy nepotkají s oknem). Přepínače
  `roofSouth` / `roofNorth` / `facadeSouth` v `spec.pv`.
- **Vnitřní dveře** ze seznamu `spec.links`. Co tam není, není propojené —
  dílna, strojovna a sklad tvoří samostatnou technickou zónu přístupnou jen
  vlastními dveřmi a vraty z jihu; jediné propojení dovnitř zóny jsou servisní
  dveře dílna–strojovna. Test ověřuje, že se z každé místnosti dá dojít ven,
  že před dveřmi nestojí nábytek a že z dílny nikam neuniknou dveře do
  veřejné části.
- **Prostupy ve stropě** nad každým schodištěm — bez nich schodiště končí
  u stropu, což se v jedné verzi stalo a nikdo si toho nevšiml. Kolem prostupu
  i po všech volných hranách mezipater jde zábradlí; volné hrany se počítají
  jako doplněk sousedních bloků a obvodových stěn (`openEdges`).
- **Osvětlení a bezpečnost**: svítidla podle ČSN EN 12464-1 (500 lx kanceláře
  a dílna, 300 lx sport, 150 lx sklad), nouzová svítidla, detektory kouře
  1 na 60 m², hasicí přístroje, hydrant, podlahové vpusti.
- **Rozvody ke koncovkám**: každý zařizovací předmět má v `SVC` napsáno, co
  potřebuje, a `mep.js` k němu vede větev. O tom, jestli do místnosti jde voda,
  rozhoduje předmět, ne typ provozu — bar a strojovna nejsou „mokré provozy",
  ale dřez i výlevka v nich stojí.
- **Vybavení** (`src/fitout.js`): počty stolů, skříněk, WC a umyvadel se
  odvozují z `spec.program`. Sanita podle NV 361/2007 a ČSN 73 4108, jedno
  bezbariérové WC podle vyhl. 398/2009. Rozmístění je relativní k rohu bloku,
  takže jde s ním; co se po zmenšení bloku nevejde, se zahodí a nahlásí
  v souhrnu jako „nevešlo se“ — model radši přizná díru, než aby lhal.

## Grafika a výkon

Obraz se dokončuje podle Windflightu (`src/postfx.js`): zastínění koutů, záře
svítidel, doladění barev a vyhlazení hran. Denní doba i kvalita se přepínají
v panelu, nebo adresou: `?svetlo=zlata|den|vecer&grafika=nizka|vysoka#hala`.

- `src/batch.js` po vygenerování slučuje nehybné díly. Nudle klesla z 3 689
  na 257 kreslicích příkazů na snímek, sklad z 1 889 na 138.
- Kreslí se jen při změně; stíny se přepočítají, jen když se změní model.
- V režimu Auto se kvalita sníží, když zařízení nestíhá, a zpátky už neskáče.

## Soubory

```
src/spec.js      zadání verze A — jediný zdroj pravdy, tohle se edituje
src/spec-byty.js zadání verze B (byty + jednotka 5); obálku bere ze spec.js
src/spec-nudle.js zadání verze C (nudle) — přízemí přebírá ze spec-byty.js
src/spec-vesnice.js zadání verze D (vesnička) — vlastní generátor village.js
src/spec-sklad.js zadání verze E (sklad + kanceláře) včetně celého areálu
src/spec-hala.js zadání verze F (celá hala s čelním dokem)
src/yard.js      areál verzí E a F: pozemek, doky, rampa, plot, auta, čelní dok
src/truck.js     zacouvání soupravy 16,65 m do čelního doku (bez Three)
src/variants.js  rozcestník verzí pro model, testy, audit i výkresy
src/mep.js       přepočet rozvodů (bez závislosti na Three → jde testovat v Node)
src/building.js  geometrie: plášť, otvory, střecha, bloky, potrubí
src/cutaway.js   otevírání obálky podle kamery
src/env.js       obloha, světlo a krajina ve třech denních dobách
src/haze.js      opar do dálky (z Windflightu)
src/postfx.js    dokončení obrazu (z Windflightu)
src/textures.js  povrchy s reliéfem, generují se v prohlížeči
src/batch.js     slučování nehybných dílů kvůli výkonu
src/quality.js   adaptivní kvalita
src/fitout.js    vybavení místností + normové počty (taky bez Three)
                 židle se umísťují přes seat(), rotaci nikdy nepiš ručně
src/walk.js      mřížkový pathfinder — průchodnost patra pro walk test
src/ui.js        textový souhrn
src/main.js      scéna, ovládání, editace
```

## Požární úseky a příčky

Příčky se generují z sousednosti bloků (`partitionsFor`): kde je v `links`
dveřní propojení, je otvor s nadpražím; `wallGaps` přidává průchod výtahu.
Ve verzi A jsou tři požární úseky (`spec.compartments`): kanceláře, veřejná
část (shromažďovací prostor arény), technická zóna. Ve verzi B k nim přibývají
**čtyři úseky bytů** — každý byt vlastní. Stěny mezi úseky jsou tlustší
a tónované, takže je na modelu vidět, kudy vede požární dělení. Postava v GTA režimu prochází jen dveřmi.

## Otevřené otázky verze A

- **Program je menší než půdorys.** 2 rigy do 42 m², 2 klece do 84 m²,
  10 lidí do 126 m² kanceláří. Buď se rezerva nechá v hrubé stavbě
  (teď 49 m²), nebo se etapa 1 zkrátí, nebo se část pronajme.
- Přípojku elektro dimenzovat na celých 56 m, ne jen na etapu 1.
- Zapnout i severní střešní rovinu FVE? Při sklonu 10° je skoro vodorovná a
  přidala by dalších ~39 kWp při zhruba 80 % měrného výnosu.
- Retenci dešťové vody počítat na celých 1 008 m² střechy.

Rozhodnuto: okap zůstává 6,0 m (v patře 2,70 m světlé výšky). Hluk venkovních
jednotek TČ se neřeší — průmyslová zóna.
