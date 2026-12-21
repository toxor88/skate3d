# Görkorcsolyás hajtás – referenciaelemzés és implementáció

## Referencia és mérési korlátok

Forrás: `-70-2nd-Regime---Sell-Your-Soul-to-Roll-Full-Skate-Video---YouTube.webm` (26,312 s, 1280 × 720 képernyőfelvétel). A beépített videóelemző a kezdő rész után dekódolási hibát adott; helyben 776 képkockát sikerült visszaolvasni. A videó által jelzett 1000 fps nem tényleges mozgásmintavétel: az ellenőrzött képek időbélyegei körülbelül 33 ms-onként követik egymást. A beágyazott videó ennél kisebb felbontású, a kamera mozog, a széles látószög torzít, és a lábak néhol takarják egymást.

Három vizuális bizonyossági szintet használunk:

- **Megfigyelés:** a ténylegesen látható kerék- és korcsolyamozgás.
- **Becslés:** képkockák alapján határolható időtartam, vetületi irány, látható dőlés és talajkontaktus. Az időpontok a melléklet kezdetétől értendők.
- **Modellparaméter:** a játékban használt méter, radián, erő és terhelési arány. Ezek nem hitelesített háromdimenziós kinematikai mérések.

## Megfigyelt hajtások

| Időablak (s) | Megfigyelés | Következtetés |
|---|---|---|
| 3,03–3,53 | Grind utáni érkezés, a korcsolyák szétválnak; a testsúly átkerül az egyik lábra. | Az érkezési beállás nem állandó ciklus. |
| 3,73–4,23 | Egyik korcsolya támaszt, a másik oldalra-hátra nyúlik (3,93), majd magasabb sarokkal elemelkedik (4,03–4,13), és visszazár (4,23). | A visszahúzás íves és a támasz folyamatosan gördül. |
| 4,33–4,73 | Ellentétes hajtás, nyújtás 4,43 körül, emelt visszahúzás 4,53–4,63, új kontaktus 4,73 körül. | Külön hajtás nagyjából 0,4–0,5 s; nem mereven szimmetrikus. |
| 6,532–6,632 | Közel párhuzamos korcsolyák, enyhe súlyáthelyezés. | Előkészítési és kettős támaszfázis. |
| 6,665–6,765 | Közelebbi korcsolya oldalra-hátra távolodik, bedől, a sarok emelkedni kezd. | Terhelt elrugaszkodás, fokozatos kerékélváltás. |
| 6,799–6,899 | A hajtó korcsolya orra lefelé mutat, a sarok magasan van; a másik gördül. | Egyértelmű egylábas támasz, erőteljes korai visszahúzó pitch. |
| 6,932–7,066 | A szabad korcsolya visszafordul a támasz mellé, leér; a következő láb már nyit. | Folyamatos váltás, rövid kettős támasz. |
| 7,166–8,267 | Több egymást követő, váltott hajtás, eltérő szélesség, gyors visszahúzás; később inkább gurulás/kanyar. | A ritmus és amplitúdó nem konstans. |
| 18,144–18,344 | Váltott terhelés, széles oldalirányú nyújtás; a hajtó korcsolya a végén orra billen. | Terhelt tolófázis és sarokemelés. |
| 18,378–18,578 | Láthatóan elemelkedett, erősen orra forduló korcsolya, a támasz a talajon marad. | A visszahúzó pitch nagysága fontos vizuális jel. |
| 18,611–18,778 | A szabad láb előre-befelé visszatér a támasz mellé, leér és terhelést vesz át. | A visszatérés alatt nincs hajtóimpulzus. |

A kiválasztott tiszta hajtásokban a váltás jellemzően **0,4–0,6 s** közötti, vagyis egy láb teljes ciklusa hozzávetőleg 0,8–1,2 s. A kameramozgás, kanyarok és trükkök miatt ez nem egységes periodikus mérés. A lábsorrend a közeli és távoli korcsolya takarásakor nem mindig dönthető el megbízhatóan, ezért a ciklus két oldalát egymás váltott megfelelőjeként modellezzük, enyhe ciklusvariációval, nem állítjuk, hogy a videó pontos bal/jobb térbeli koordinátái visszaállíthatók.

## Állapot és normalizált fázisok

A normalizált idő egyetlen váltott hajtást jelent (0–1). A fázishatárok a vizuális megfigyeléseket követő **modellparaméterek**, nem egzakt mért értékek.

| Fázis | Idő / hajtás | Hajtó korcsolya | Támaszkodó korcsolya |
|---|---:|---|---|
| Gurulás, átadás | 0–12% | Talajon, láb alatti pozíció, fokozatosan nyit | Talajon, átveszi a terhelést |
| Elrugaszkodás | 12–30% | Oldalra-hátra terjedő pálya, belső él, talajkontaktus | Közel a tömegközéppont alatt, enyhe ellenirányú korrekció |
| Nyújtás és leterhelés | 30–48% | Maximális kitérés felé halad, sarok emelkedik, erő lecseng | Folyamatos gördülés |
| Elemelkedés | 48–64% | Emelkedik, orra lefelé fordul, nincs hajtóerő | Teljes támasz |
| Visszahúzás | 64–90% | Íves, gyors befelé-előre húzás, fokozatosan visszafordul | Gördül, kis súlyponti korrekció |
| Kontaktus előkészítése | 90–96% | Pálya és rotáció visszatér a semleges álláshoz | Támasz |
| Leérkezés és lábváltás | 96–100% | Ismét talajon, átveszi a következő támaszfázis terhelését | Készen áll a következő hajtásra |

## Játékmodell

- Játékkoordináták: +X előre, +Y fel, +Z jobbra. A két talajpozíció és három rotációtengely folyamatos célpózt alkot. Az amplitúdó sebességfüggő és az egyes hajtások kissé eltérnek.
- Egy hajtás időtartama kb. 0,43–0,53 s (kis ciklusonkénti eltéréssel). Oldalirányú relatív kitérés kb. 0,06–0,35 m; hátirányú kitérés kb. 0,025–0,34 m. A visszahúzás keréktalaj-rése kb. 0,012–0,13 m. A kiindulási és maximális kitérések, nem a teljes világkoordinátás úthosszak.
- Kerékél: a hajtó korcsolya becsült belső bankja kb. 16–22°, a támaszé kicsi. A vízszintes elfordulás a tényleges lokális sebességből és az oldalmozgásból következik (felső határ 70°); a visszahúzáskor a korcsolya orra a részletes referencia alapján átmenetileg kb. 50° körüli modellértékkel lefelé fordul.
- Az elrugaszkodás impulzusa csak a kontaktus első 48%-ában él; a visszahúzás alatt nulla. A sebességintegráció egyetlen gyorsítóerőt kap, a módváltáskor a két modell között súlyozott átmenet van, nem két külön hajtóerő összeadása.
- A kerék geometriai sugara az FBX-ből 0,0290006 m, nyolc kerékprofilból számított támasz. A kerékforgás az adott tengely elmozdulásának gördülési irányba vetített komponense / sugár. Levegőben a forgás fokozatosan csökken.
- Terhelés: becsült, 0–1 közötti arány az IK-célokhoz. A levegőben lévő láb terhelése nulla; a másiké átveszi a súlyt. Ez nem teljes emberi erő- vagy tömegmodell.
- W elengedésekor a megkezdett mozdulat visszatér semleges állásba, új impulzus nem indul. Space, fék, ugrás és grind a meglévő prioritást használják. A videós előremeneti hajtás nem változtatja meg a fakie C-cut mozgást.
- Csak korcsolyamodellek jelennek meg. A `SkateStride` tiszta célpózokat, kontaktus- és terhelési állapotot ad; későbbi csontváz/IK integráció számára ez használható. A geometriai illesztés és a kerékforgás külön komponensek.

## Fájlok és használat

- `skate-stride.js`: hajtásprofil, állapotkezelés, póz, kerékgeometria és forgás.
- `dallas.js`, `game.js`: meglévő mozgási/fizikai rendszerhez csatlakozás.
- `dallas.html`, `game.html`: önálló Hajtás választó, J gyorsbillentyű. A választás helyben megmarad. T továbbra is csak a Dallas Topsoul-változatot kapcsolja.
- `server.mjs`: az új modul kiszolgálása.
- `stride-check.mjs`, `dallas-check.mjs`: automatizált ellenőrzések.

Indítás: `node server.mjs 5174`. Alapértelmezés a videós hajtás új felhasználónál. Élő játék: `http://127.0.0.1:5174/dallas.html` vagy `http://127.0.0.1:5174/game.html`.

Determinista, befagyasztott teszt (az időpont a W nyomás kezdetétől értendő):

- `http://127.0.0.1:5174/dallas.html?pushTest=1.35&cam=5&stride=video&quality=medium`
- `http://127.0.0.1:5174/dallas.html?pushTest=1.35&cam=5&stride=orig&quality=medium`
- `pushTest=2.15` közepes sebességű elrugaszkodás; `&dbg` kijelzi a pózértékeket. Az Enter feloldja a szünetet. Az azonos időpont azonos vezérlési próbát jelent, nem azonos fázist, hiszen a ritmus és a gyorsulás különbözik.

## Validáció és korlátok

`node stride-check.mjs`: a valós FBX nyolc kerékprofilja; hat sebesség (0, 0,5, 2, 4,5, 7, 9 m/s); ciklikus folytonosság; legalább egy érintkező láb; talajsíkba nem süllyedő gumi a modell szerint; impulzus csak kontaktusban; megállás, újraindulás, levegőbeli pörgés, módváltás és időlépcső teszt. 120 és 240 szimulációs lépés/másodperc mellett három másodperc után a sebességkülönbség 0,05 m/s, a távolságkülönbség kb. 0,02 m.

`node dallas-check.mjs`: 2981 eredeti és 2981 videós szimulációs lépés, beleértve a demo topsoult, a Q/E fordulást, fakie-ből fékezést/újraindulást, kanyarodást és az eredeti minőségi profilokat. A módosítás előtti Dallas forrással végzett összehasonlításban az eredeti mód nyomvonala pontosan egyezett.

Böngészős vizsgálat: Dallas normál és pillanatkép mód, videós/eredeti választás és fékezés; MACBA betöltése, módváltása és hajtása. A megvizsgált futásoknál nem volt konzolhiba. A részletes képi ellenőrzés után a korai visszahúzó pitch erősebb lett, és a két modell közötti különbség látható.

Korlát: a videó nem alkalmas milliméteres 3D mozgásrekonstrukcióra, az erőprofil és testsúlyarány modellbecslés. Az útburkolat menti illesztés a meglévő központi ütközésmodellhez tartozik, nem teljes kerék- és lábszintű ütközésfizika éles padka- vagy lépcsőéleken. Nincs teljes emberi csontváz, biomechanikai erőmérés vagy minden grindhez külön kézi ellenőrzés; a finomhangolás következő lépése a hosszabb, különböző nézetű referenciával történő játékosi teszt.

### Sarokemelés sebességfüggő finomhangolása

A hajtás elején és a levegőbeli visszahúzásban a pitch erőssége fokozatosan nő a hajtás kezdetén mért haladási sebességgel. A maximális pitch 0, 1, 2, 3, 4, 5,5 és 9 m/s mellett rendre közel 10°, 12°, 20°, 32°, 44°, 53° és 53°. Ugyanez a görbe határozza meg a kitolás oldalirányú és hátrafelé történő hosszát, valamint a kisebb támaszláb- és visszahúzási eltolásokat. Egy hajtás kezdetén mért 0, 1, 2, 3, 4 és 5,5 m/s mellett a maximális oldal/hátra kitérés modellértéke rendre körülbelül 7/3, 8/4, 14/10, 21/19, 29/28 és 35/34 cm. A fizikai erőprofil változatlan.

### Visszahúzás függőleges magassága

Lassú hajtásnál a kerék talajsíktól mért elemelkedése is a közös intenzitási görbéhez igazodik. A 0, 1, 2, 3, 4, 5,5 és 9 m/s hajtáskezdeti sebességhez tartozó csúcsmagasság jellemzően 1,5; 2,0; 4,3; 7,6; 10,7; 13,0 és 10,9 cm. A nagy sebességű korábbi magasság megmarad, a kitolás, sarokbillentés és hajtóerő nem változott. A számított távolság a legalacsonyabb kerék talaj feletti rése, nem a teljes korcsolya középpontjának magassága.
