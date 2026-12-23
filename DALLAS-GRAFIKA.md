# Dallas Kink – grafikai fejlesztés és mérés

## Jelenlegi változat

A Dallas pályán csak a korcsolyák jelennek meg. A dallas.js fájlban a `showBody` értéke `false`, így a test modulja és modellje sem töltődik be. A kamera ismét a korcsolyákra fókuszál. A grafikai profilok és felületi effektek a materials.js fájlból érkeznek.

### Környezeti modellek és LOD, 2026. december 23.

Az autók, pálmák, fák, padok, kukák, tűzcsapok, villanyoszlopok, kapcsolószekrények és klímák szkennelt vagy részletesen modellezett GLB-csomagokból érkeznek (assets/models, összesen 9,8 MB). A források és licencek az assets/models/LICENSES.txt fájlban vannak: az autók és a pálmák CC BY 4.0, a többi CC0. A közlekedési táblák az amerikai szabvány arányait követő saját rajzok.

Minden tárgynak három részletességi szintje van. A dallas/lod.js a kamera távolsága alapján vált, 6%-os holtsávval, és anyagonként egyetlen BatchedMesh-ben rajzol. A kamera és az árnyéktérkép tárgyanként vág. A váltási távolság a minőségi profillal skálázódik (Low 0,45, Medium 0,7, High 1, Ultra 1,3, Cinematic 1,8).

| High, 1280 × 720, t=2, követő kamera | Előtte | Utána |
|---|---:|---:|
| Rajzolási hívások | 324 | 324 |
| Háromszögek | 883 155 | 985 088 |
| Textúrák | 66 | 104 |

Az RX 580 tényleges képkockaideje még hardveres mérést igényel (`?quality=high&profile`).

### Temporális élsimítás és közvetett fény, 2026. december 22.

A High, Ultra és Cinematic profilokon a teljes HDR utófeldolgozással alapból mindkét effekt aktív. A felső választó azonnal vált a négy kombináció között. Az MSAA önmagában a korábbi beállítás, az új módok is megtartják a profil MSAA mintáit. A választás az URL-ben marad meg. A Low, a Medium, az osztott képernyő és a csökkentett utófeldolgozás kihagyja az új effekteket.

- [Játék időméréssel](http://127.0.0.1:5174/dallas.html?quality=high&stats) a szélességet és magasságot a tényleges belső felbontás szerint mutatja. A GPU ideje simított érték. A 60 FPS időkerete 16,67 ms a teljes képkockára.
- [Azonos nézetű összehasonlító mérés](http://127.0.0.1:5174/dallas.html?quality=high&profile&t=3) a képkockakorlát és adaptív felbontás nélkül, rögzített kamerával fut. A mérési szakaszok egyenként legalább tíz képkockányi és legalább egy másodperces bemelegítést és két másodperc mérést tartalmaz. A monitor frissítése a képkockaidőt továbbra is korlátozza. A GPU oszlop aszinkron WebGL-időmérésből származik, támogatás vagy elegendő minta hiányában n/a jelenik meg.
- [A galéria](http://127.0.0.1:5174/renders/dallas-review/index.html) első két képpárja High módban, 800 × 450 képponton készült a korábbi MSAA képpel és az új mód hetedik képkockájával. A korábbi nyolc képpár a renders/dallas-review/lighting mappában maradt meg.

Az MSAA mind a négy módban aktív. Az MSAA + SSGI választásával a közvetett fény időbeli élsimítás nélkül is használható. Álló kameránál a TAA nem mozgatja a mintavételi pontokat. Mozgás közben a TAA nyolc pozícióból mintáz, az előző képet a kamera mozgása és a mélység alapján illeszti vissza. A mélységeltérés és a közvetlen szomszédok színtartománya csökkenti a szellemképet. Kameraváltás, effektváltás és átméretezés után az első képkocka friss előzményt indít. A mozgó tárgyakon nincs külön mozgásvektor, ezért a korcsolyák közelében kisebb a korábbi kép súlya. Gyors mozgásnál maradhat vibrálás vagy elmosódás.

Az SSGI a képernyőn látható közeli felületekről becsül egyszeri fényvisszaverődést az AO mélységmintáiból. A képen kívüli és kitakart tárgyak színét nem tudja figyelembe venni. A helyi HDR-térképek továbbra is működnek.

A High rajtkép Full HD-n az előszűrés után 191 hívás és 881 335 háromszög maradt. A textúrák száma 64-ről 65-re nőtt. Az RGBA16F előzmény 15,82 MiB, a JavaScript-heap a harmadik képkockán 111,1 MB volt. A SwiftShader szoftveres teszt időzítője 4574 ms körüli értéket jelzett. Ez nem alkalmas a Radeon RX 580 sebességének becslésére.

A böngészős próbában mind a négy módot, a demó mozgását és a kameraváltást ellenőriztem. A WebGL nem jelzett hibát. A dallas-check.mjs külön ellenőrzi a vetítés visszaállítását, a képelőzmény törlését és felszabadítását. Az összesítő táblázat számításait szimulált időadatokkal teszteltem.

### Helyi megvilágítás és lakóházak, 2026. december 22.

Az összehasonlítás harmadik–hatodik képpárja a megvilágítást és homlokzatokat mutatja. A lakóházakat azonos szabadkamerás helyzetből rögzítettem (−31, 8, −14), a célpont (−47, 8, −11). A másik három nézet a demó azonos időpontjából készült.

A két 1024 × 512 képpontos statikus HDR-panoráma a parkban és az utcán készült. Medium fokozattól az acél, a beton és az üveg helyi fényt kap. A Low az eredeti égboltot használja. A lépcsőfokok belső sarkainál a távolság szabályozza az árnyékolást és a visszaverődő fény meleg árnyalatát. High fokozattól a sín a két mozgó korcsolya egyszerűsített formáját is tükrözi.

A panorámák a felvétel helyéhez kötöttek. A teljes jelenet tükröződése és a közvetett fény nem frissül képkockánként. Az ablakok mögötti szobák mélységét a nézőpont alapján számolja a shader. A homlokzat új elemei nem kapnak ütközési geometriát.

A bake-dallas-light.js segédfüggvényt a statikus geometria összevonása után, a makeFlock deklarációja előtt futtattam, kikapcsolt helyi fénytérképekkel. A `bakeParkLight(T,scene,renderer,railPoint,rails,railTop,railSteel)` hívás rail és street mezőjét Base64-dekódolva kapjuk a két HDR-fájlt.

| High, 960 × 540 | Első képkocka hívásai előtte → utána | Háromszögek előtte → utána |
|---|---:|---:|
| Lakóházak | 163 → 206 | 566 993 → 575 251 |
| Korlát, 4,5 s | 213 → 299 | 865 981 → 875 917 |
| Topsoul, 4 s | 214 → 300 | 869 781 → 879 717 |
| Korcsolya, 2 s | 214 → 257 | 782 029 → 790 287 |

Az első képkocka tartalmazza a környezeti térképek előszűrését. Full HD, High, álló rajtkép mellett a harmadik képkocka 191 hívást és 881 335 háromszöget igényelt, 82 geometriával és 64 textúrával. A Chrome SwiftShader 12 képkockaköz alatt 0,32 FPS-t ért el, a JavaScript-heap a végén 95,7 MB volt. Az RX 580 8 GB tényleges videomemória-használata és a 60 FPS-es cél még hardveres mérést igényel.

A dallas-check.mjs tesztben 2981 fizikai és 2981 hajtási lépés egyezett, valamint a szabad kamera és az öt minőségi profil tesztje is sikerült. A nyolc képpár mindkét oldala betöltődött.

### Park és lombárnyék, 2026. december 21.

Az összehasonlítás utolsó két képpárja a parkfelújítást mutatja. A teljes korábbi galéria a renders/dallas-review/park könyvtárban maradt meg.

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


## SSR és PCSS

A fejléc két kapcsolója közül az SSR alapból ki van kapcsolva, a PCSS a High, Ultra és Cinematic profilban be (kikapcsolás: pcss=0). Az ssr=1 a High, Ultra és Cinematic profil teljes HDR utómunkájával használható. A fémek és üvegfelületek érdessége a köztes kép alfa csatornájába kerül. A mélységből számolt felületi normál a keskeny korlát szélén pontatlan lehet. Sikertelen találatnál megmarad az eredeti környezeti fény. A pcss=1 a nap ortografikus árnyéktérképén nyolc mintából becsüli az árnyékvető távolságát, majd tizenkét mintával szűr. Az első váltás shaderfordítással járhat.

A dallas.html?quality=high&profile=lighting&1080p&t=4.5&cam=5 rögzített közeli grindnézetet mér, képkockakorlát és adaptív felbontás nélkül. Az 1080p paraméter elhagyásával az ablakhoz igazodik. A 2026. december 22-i RX 580 mérésben az alap 7,08 ms, csak SSR mellett 7,96 ms, csak PCSS mellett 7,51 ms, együtt 8,45 ms volt az átlagos képkockaidő. Ezek egyetlen kameraállás eredményei.
