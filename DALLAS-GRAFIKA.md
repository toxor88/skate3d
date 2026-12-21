# Dallas Kink – grafikai fejlesztés és mérés

## Jelenlegi változat

A Dallas pályán csak a korcsolyák jelennek meg. A dallas.js fájlban a `showBody` értéke `false`, így a test modulja és modellje sem töltődik be. A kamera ismét a korcsolyákra fókuszál. A grafikai profilok és felületi effektek a materials.js fájlból érkeznek.

### Park és lombárnyék, 2026. december 21.

Az [összehasonlítás](http://127.0.0.1:5174/renders/dallas-review/index.html) első három nézete mutatja a mostani változásokat. A többi öt a korábbi utcafelújítást dokumentálja.

A rézsűre a Poly Haven Rock 09, Shrub 02 és Grass Bermuda 01 modelljei kerültek. Az új hét helyi textúra összesen 2 527 616 bájt. A sziklák és a növények ismétlődő geometriáját a GPU példányosítja. A lejtés a terep helyi magasságkülönbségéből származik. Az új objektumok kizárólag látványelemek. High és magasabb fokozaton a lomb egy része a levéltextúra alakjának megfelelően vet árnyékot. Low és Medium továbbra is egyszerűsített árnyékot használ. A lomb mozgása és a ritkított árnyékot vető geometria között lehet kisebb eltérés.

A játékhoz nincs szükség új letöltésre. A beágyazott geometria újragenerálásához a három forrásmodell 1K glTF, BIN és JPG fájljait, köztük a két növény külön Alpha térképét egy közös könyvtárba kell tenni, almappák nélkül. A `node bake-dallas-park.mjs <könyvtár>` a projektben meglévő Meshopt egyszerűsítőt használja. Frissíti a dallas.html parkMeshes adatblokkját és a hét JPG-t. A forráslinkek az assets/SOURCES.txt fájlban találhatók.

| High, 960 × 540, első képkocka | Hívások előtte → utána | Háromszögek előtte → utána | Geometria / textúra utána |
|---|---:|---:|---:|
| Lépcső, 3 s | 235 → 237 | 805 459 → 872 559 | 80 / 60 |
| Korlát, 4,5 s | 211 → 213 | 798 881 → 865 981 | 70 / 57 |
| Áttekintés, 2 s | 238 → 240 | 813 399 → 880 499 | 80 / 60 |

A Low és Ultra profilokat külön, 640 × 360 felbontáson is ellenőriztem. A dallas-check.mjs a parkfelújítás előtti másolathoz viszonyítva 2981 fizikai lépést és 2981 videóalapú hajtási lépést ellenőrzött. Az F8-as szabad kamera tesztje és mind az öt profil felbontásszabályozása átment.

A rajtnál, High profilon, 1920 × 1080 felbontásban a harmadik képkocka 189 hívást és 872 407 háromszöget igényelt, 81 geometria és 60 textúra mellett. A Chrome SwiftShader szoftveres renderelője 12 képkockaköz alatt 0,22 FPS-t ért el álló demóképpel, a végén a JavaScript-heap 86,2 MB volt. Az RX 580 8 GB tényleges videomemória-használata és a 60 FPS-es cél még hardveres mérést igényel.

### Korábbi utcafelújítás, 2026. december 21.

Indítás a projekt könyvtárából a `node server.mjs 5174` paranccsal. A [játék](http://127.0.0.1:5174/dallas.html) mellett az [öt képpár](http://127.0.0.1:5174/renders/dallas-review/index.html) is elérhető. A korábbi nyolc képpár külön, a `renders/dallas-review/full-body` mappában maradt meg.

1. A korcsolya világos műanyag részein a mélyedések összeolvadtak. A `node bake-dallas-ao.mjs` parancs a helyi FBX modellekből mintánként 64 sugárral számolja ki az árnyékolást. Az előállításhoz Python és Pillow kell, a játékhoz elég a mellékelt `assets/aeon_visibility.jpg`. A fájl a jelenlegi csúcssorrendhez kötött, új modellhez a kiosztást is ellenőrizni kell. Az Aeon modell és a származtatott adatok licence CC BY-NC-SA 4.0.
2. Grind közben a korlát fényeit a két talp távolsága csillapítja. A lépcső melletti támfal letört éleket, hézagokat és visszafogott lefolyásnyomokat kapott. A sárga festék fedése és fényessége változik a kopással.
3. Az utcát lakóházak, erkélyek, növények és részletesebb parkoló autók szegélyezik. A háttér egyszerűsített, az új látványelemeknek nincs ütközési geometriája.

Azonos demóidőpont, High profil, 960 × 540. A táblázat az első renderelés összes menetét tartalmazza, a kezdeti előkészítéssel együtt. A geometria és a textúra darabszám, nem memóriafoglalás.

| Kamera és idő | Hívások előtte → utána | Háromszögek előtte → utána | Geometria / textúra utána |
|---|---:|---:|---:|
| 0 · 0 s | 231 → 235 | 761 997 → 805 883 | 79 / 53 |
| 1 · 3 s | 231 → 235 | 761 573 → 805 459 | 78 / 53 |
| 3 · 4 s | 208 → 212 | 758 795 → 802 681 | 68 / 50 |
| 5 · 4,5 s | 207 → 211 | 754 995 → 798 881 | 68 / 50 |
| 7 · 2 s | 209 → 212 | 680 159 → 714 929 | 77 / 51 |

A `node dallas-check.mjs` teszt a módosítás előtti dallas.js másolatával második argumentumként futott. Mind a 2981 szimulációs lépés egyezett. A teszt többek között a Q/E fordulatokat, a fakie hajtást, a fékezést és a demót vizsgálja. Az öt profil felbontásszabályozása szintetikus időbélyegekkel is átment. Ez nem fed le minden kézi trükkkombinációt.

Full HD, High, Chrome headless, ANGLE SwiftShader, 0. kamera, álló demó a rajtnál, folyamatos újrarajzolással. A harmadik képkockán 187 hívás, 805 307 háromszög, 79 geometria és 53 textúra szerepelt. A képernyőkép után 12 böngészőbeli képkockaköz átlaga 0,32 FPS-nek felelt meg. A használt JavaScript-heap a harmadik képkockán 101,1 MB, a végén 86,6 MB volt. A szemétgyűjtés miatt ez ingadozik. A videomemória és a hardveres, mozgás közbeni 60 FPS ezzel a szoftveres teszttel nem mérhető. Helyben a [statisztikás játék](http://127.0.0.1:5174/dallas.html?quality=high&stats) mutatja az aktuális belső felbontást és képsebességet.

## Korábbi, teljes alakos változat és mérései

A projekt gyökeréből a `node server.mjs 5218` indítja a helyi kiszolgálót. A játék a [Dallas](http://127.0.0.1:5218/dallas.html) oldalon, a nyolc képpár a [csúszkás összehasonlításban](http://127.0.0.1:5218/renders/dallas-review/index.html) érhető el. A korábban indított kiszolgáló csak újraindítás után ismeri fel az új modulokat.

## Változások fontossági sorrendben

1. A korábban önmagukban megjelenő korcsolyákhoz teljes test készült. A lábak a már meglévő trükkpózokból kapják a célpontjukat. A csípőmagasságot a két láb elérési távolsága korlátozza. A nadrág a bélés helyzetéhez és a térdhez igazodik. A kerekek a levegőben lassulnak, a talajon a haladási sebesség és a 29 mm-es sugár szabja meg a forgásukat.
2. A követő-, oldal- és rögzített kamerák a teljes testhez igazodnak. A korcsolyaközeli és áttekintő kamerák megmaradtak. A K billentyű vált a játék közbeni nézetek között, a B elindítja a demót.
3. A meglévő Poly Haven felületekre világkoordinátákban mintavett repedések, keréknyomok, javítások és fényességkülönbségek kerültek. Bővült az utcai részletezés, megváltozott az égbolt, a közvetlen és a visszavert fény aránya. A felső felhőzet mozog, az ellenfényben porszemcsék látszanak, érkezéskor kis porfelhő jelenhet meg. A műanyag soul plate csúszása nem indokol folyamatos szikrázást.
4. A profilok csökkentik a távoli ágak, az árnyékok és a növényzet költségét. A két összehasonlító nézet ugyanazokat a betöltött korcsolyageometriákat használja. Az egyszerűsített árnyékgeometria csak a fizikai érintkezések illesztése után kapcsolódik be.
5. A szimuláció, a profilok és a kamerák ellenőrzése után módosult a ruházat szegélye, a felső kamera távolsága és a dinamikus felbontás visszaállási sebessége.

## Használat

A bal felső választó újratölti a pályát. A kiválasztott profil az URL-ben marad. A pixelkeret a belső renderelés felső határa.

| Profil | Megapixel | Fő árnyéktérkép | Közeli árnyék | AO minták | Fű távolsága |
|---|---:|---:|---:|---:|---:|
| Low | 1,05 | 1024 | – | – | 12 m |
| Medium | 1,65 | 2048 | – | 8 | 21 m |
| High | 2,4 | 3072 | – | 12 | 32 m |
| Ultra | 3,7 | 4096 | 1024 | 16 | 45 m |
| Cinematic | 8,3 | 4096 | 2048 | 24 | 90 m |

A High az alapértelmezés. A Cinematic legfeljebb másfélszeres mintavételezést kér a kijelző pixelsűrűségéhez képest, a teljes pixelsűrűség legfeljebb 2. A többi profil a normál játék alatt 70–100% között változtatja a belső kép szélességét és magasságát. Az időzített képeknél és a mérőprofilban ez ki van kapcsolva.

- [Élő számlálók, High, rögzített felbontás, képkockakorlát nélkül](http://127.0.0.1:5218/dallas.html?quality=high&stats&dynamic=0&fps=0)
- [A demó korlátközeli képe](http://127.0.0.1:5218/dallas.html?quality=high&cam=5&t=4.5&clean)
- [A teljes alak grind közben](http://127.0.0.1:5218/dallas.html?quality=high&cam=0&t=4.5&clean)

## Ellenőrzés és korlátok

A `node dallas-check.mjs` a játék eredeti szimulációs függvényeit futtatja fej nélküli tesztben. A korábbi dallas.js elérési útja opcionális első argumentum. Az ellenőrzés 2981 lépésen összevetette a pozíciót, sebességet, forgást, haladási irányt, kétféle lábpózt, fakie állapotot, hajtás és fék kiosztását, trükknevet és mozgásállapotot. Az eredmény megegyezett. A profilok visszaskálázását és visszaállását szintetikus időbélyegekkel is ellenőriztem. Ez a teszt nem fedi le az összes lehetséges trükkváltást.

| Kezdőnézet, 1920 × 1080 | Eredeti | High |
|---|---:|---:|
| Rajzolási hívások a 3. képkockán | 235 | 217 |
| Háromszögek árnyékokkal | 1 019 653 | 812 637 |
| Szoftveres képkockasebesség | 0,39 FPS | 0,59 FPS |
| Használt JavaScript-memória a mérés végén | 169 MiB | 71 MiB |

A mérés Chrome és ANGLE SwiftShader alatt, a demó 0. másodpercénél megállítva, 12 böngészőbeli képkockaköz alapján történt. A High méréskor 92 geometria és 54 textúra szerepelt a Three.js számlálóján. A kamera kivágása megváltozott. A korábbi mérés több nézet betöltése után, az új külön böngészőfolyamatban készült. A memóriát a szemétgyűjtés is befolyásolja. E számokból nem számolható megbízható gyorsulás vagy videomemória-megtakarítás. A célhardveren a stabil 60 FPS és a VRAM használata nem igazolt. Az utolsó nadrágszár- és szövetfinomítás után a közeli nézeteket újrarendereltem, a sebességmérést nem ismételtem meg.

A 4., 5., 6. és 7. kamera képei azonos helyzetből és azonos demóidőben készültek. Az 1., 2., 3. és 0. kamera új kivágást kapott. Az összehasonlító oldal jelzi a profilokat és a felbontási eltérést. Mind a 16 kép betöltését ellenőriztem.

A test és a ruházat procedurális, az arc és a kesztyű alapja MakeHuman. Nincs teljes ruhaszimuláció vagy mozgásrögzített animáció. Szélsőséges pózokban maradhat áthatás. A világítás HDR égboltot, környezeti fényt, képernyőtérben számolt takarást és árnyéktérképeket használ. A tükröződés a környezetből származik. Nincs valós idejű teljes globális megvilágítás, jelenetszintű sugárkövetés, temporális élsimítás, mozgáselmosás vagy filmes mélységélesség. Az autók, fák és épületek továbbra is részben egyszerűsített modellek. A forrásokat az assets/SOURCES.txt, a korcsolya külön licencét az Aeon60_LICENSE_ATTRIBUTION.txt tartalmazza.
