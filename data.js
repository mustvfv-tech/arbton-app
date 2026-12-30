/* مهلة 25 ثانية لأي طلب شبكة بدل ما الشاشة تفضل تحمّل للأبد */
(function () { var f = window.fetch; if (!f || typeof AbortSignal === 'undefined' || !AbortSignal.timeout) return; window.fetch = function (u, o) { o = o || {}; if (!o.signal && typeof u === 'string') o = Object.assign({}, o, { signal: AbortSignal.timeout(25000) }); return f.call(window, u, o); }; })();
// ====== طبقة البيانات: العملات (CoinGecko + Binance) + الهدايا (TG Gifts حي، مع احتياطي تجريبي) ======
(function () {
  const cache = new Map();
  const inflight = new Map();
  async function getJSON(url, ttl) {
    const c = cache.get(url);
    if (c && Date.now() - c.t < (ttl || 30000)) return c.d;
    // Singleton: الاستدعاءات المتزامنة لنفس الرابط بتشارك نفس الطلب بدل ما يتكرر
    let p = inflight.get(url);
    if (!p) {
      p = (async function () {
        const r = await fetch(url);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const d = await r.json();
        cache.set(url, { t: Date.now(), d: d });
        return d;
      })();
      inflight.set(url, p);
      // بعد النجاح الكاش العادي بيكمل، وبعد الفشل بنشيل الطلب فورًا عشان اللي جاي يعيد المحاولة
      const evict = function () { if (inflight.get(url) === p) inflight.delete(url); };
      p.then(evict, evict);
    }
    return p;
  }
  function clean(arr) {
    arr.sort(function (a, b) { return a.time - b.time; });
    return arr.filter(function (x, i) { return i === 0 || x.time !== arr[i - 1].time; });
  }

  // ---------- Crypto ----------
  const TF = { '5m': ['5m', 300], '15m': ['15m', 300], '1h': ['1h', 300], '4h': ['4h', 300],
               '1d': ['1d', 200], '1w': ['1w', 150], '1M': ['1M', 60], '1Y': ['1d', 365] };
  const GECKO_DAYS = { '5m': 1, '15m': 1, '1h': 7, '4h': 30, '1d': 90, '1w': 365, '1M': 365, '1Y': 365 };
  const Crypto = {
    markets: function () {
      return getJSON('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=1&sparkline=false&price_change_percentage=24h', 60000);
    },
    search: function (q) {
      return getJSON('https://api.coingecko.com/api/v3/search?query=' + encodeURIComponent(q), 120000).then(function (j) { return (j && j.coins) || []; });
    },
    byId: function (id) {
      return getJSON('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=' + encodeURIComponent(id) + '&price_change_percentage=24h', 60000).then(function (a) { return a && a[0]; });
    },
    global: function () {
      return getJSON('https://api.coingecko.com/api/v3/global', 60000).then(function (j) { return j.data; });
    },
    candles: async function (symbol, id, tf) {
      const cfg = TF[tf], iv = cfg[0], limit = cfg[1];
      const pair = symbol.toUpperCase() + 'USDT';
      const hosts = ['https://data-api.binance.vision', 'https://api.binance.com'];
      for (let i = 0; i < hosts.length; i++) {
        try {
          const r = await fetch(hosts[i] + '/api/v3/klines?symbol=' + pair + '&interval=' + iv + '&limit=' + limit);
          if (!r.ok) continue;
          const k = await r.json();
          if (Array.isArray(k) && k.length) {
            return clean(k.map(function (x) {
              return { time: Math.floor(x[0] / 1000), open: +x[1], high: +x[2], low: +x[3], close: +x[4] };
            }));
          }
        } catch (e) { /* جرّب المصدر التالي */ }
      }
      const o = await getJSON('https://api.coingecko.com/api/v3/coins/' + id + '/ohlc?vs_currency=usd&days=' + GECKO_DAYS[tf], 60000);
      return clean(o.map(function (x) {
        return { time: Math.floor(x[0] / 1000), open: x[1], high: x[2], low: x[3], close: x[4] };
      }));
    }
  };

  // =====================================================================
  //  Gifts — المصدر الحي: TG Gifts (tggifts.com) — ترخيص CC BY 4.0
  //  سعر الصرف: Baltic Assets (balticassets.eu) — ترخيص CC BY 4.0
  //  ملاحظة: شكل الـ JSON الفعلي لم يُفحص مباشرة، فالمحوّل أدناه مرن
  //  ويقبل أكثر من شكل. لو فشل بيرجع للتجريبي ويعرض السبب.
  // =====================================================================
  const FLOOR_URLS = [
    'https://tggifts.com/data/floors-daily.json',
    'https://raw.githubusercontent.com/w3radar/telegram-gift-floors/main/data/floors-daily.json'
  ];
  const MODEL_URLS = ['https://tggifts.com/data/models-daily.json'];
  const RATE_URL = 'https://atlannn.github.io/telegram-gifts-floor-price/api/v1/latest.json';
  // الصور والأسماء الرسمية: Gift Changes (cdn.changes.tg / api.changes.tg) — مجاني بشرط ذكر @GiftChanges
  // أسعار الأسواق (Gift Satellite) بتتحدّث كل ~30 دقيقة بواسطة GitHub Actions وتتخزن في الريبو نفسه
  // الداتا بتتنشر في فرع data (raw.githubusercontent.com). بنستنتج المسار من رابط GitHub Pages، أو من CONFIG.DATA_BASE
  function dataBase() {
    const c = window.CONFIG && window.CONFIG.DATA_BASE;
    if (c) return String(c).replace(/\/?$/, '/');
    try {
      const h = location.hostname;
      if (/\.github\.io$/.test(h)) {
        const repo = location.pathname.split('/')[1];
        if (repo) return 'https://raw.githubusercontent.com/' + h.split('.')[0] + '/' + repo + '/data/';
      }
    } catch (e) {}
    return 'data/';
  }
  // عبر Vercel لو احنا على نطاقه: أسرع وبيشيل الضغط عن GitHub. بنرجع لـ dataBase() لو فشل
  function dataProxy() {
    try {
      const cf = window.CONFIG || {};
      if (cf.DATA_PROXY && (cf.DATA_PROXY_HOSTS || []).indexOf(location.hostname) >= 0) return String(cf.DATA_PROXY).replace(/\/?$/, '/');
    } catch (e) {}
    return '';
  }
  const FLOORS_URL = (dataProxy() || dataBase()) + 'floors.json';
  const dataCache = {};
  // لقطات محلية (localStorage) لملفات الداتا: فتح فوري من اللقطة + تحديث في الخلفية (stale-while-revalidate)
  const DS_PREFIX = 'arbton_ds_v1:';
  const DS_MAX_AGE = 24 * 3600 * 1000; // لقطة أقدم من 24 ساعة = كأنها مش موجودة
  const DS_MAX_SIZE = 1500000;         // منخزّنش داتا حجمها أكبر من ~1.5MB
  /* v145: المبيعات/الملخصات المتحركة (hub/top/opps) لقطتها لو أقدم من 15 دقيقة
     ما تتعرضش كأنها حالية: بنستنى الطازج بمهلة قصيرة (سكيليتون في نفس المكان
     عند المستدعي)، ولو المهلة خلصت بترجع اللقطة موسومة قديمة بوقتها الحقيقي،
     والتحديث اللي يوصل بعدها بيبلّغ الواجهة فترسم من جديد من غير قفزة سكرول.
     الكتالوج الثابت وباقي الملفات على الكاش الدائم زي ما هو (فتح فوري). */
  const DS_VOLATILE = { 'hub.json': 1, 'top.json': 1, 'opps.json': 1 };
  const DS_FRESH_MS = 15 * 60 * 1000;
  const DS_WAIT_MS = 3500; // مهلة انتظار الطازج قبل الرجوع للقطة الموسومة
  const dataListeners = [];
  const dataMetaMap = {}; // path -> {snapAt, payloadAt, fetchedAt, stale}
  function payloadAtMs(d) {
    if (!d || typeof d !== 'object') return null;
    var v = +d.u || +d.updated || +d.at || 0;
    if (!(v > 0)) return null;
    return v > 1e12 ? v : v * 1000;
  }
  // قرار اللقطة: 'static' فتح فوري دائم، 'fresh' فوري+خلفي، 'await' استنى الطازج
  function snapDecision(path, snapT, payloadT, nowMs) {
    if (!DS_VOLATILE[path]) return 'static';
    var eff = Math.min(snapT || 0, payloadT || snapT || 0);
    return (nowMs || Date.now()) - eff <= DS_FRESH_MS ? 'fresh' : 'await';
  }
  function onData(fn) { if (typeof fn === 'function') dataListeners.push(fn); }
  function emitData(path, d, meta) {
    // تطبيق داخلي قبل تبليغ الواجهة: فلور/see الطازجين بيندمجوا في قائمة
    // الهدايا المعروضة نفسها، فإعادة الرسم تلاقي الرقم الجديد جاهز
    try { applyFreshData(path, d); } catch (e) {}
    dataListeners.slice().forEach(function (fn) { try { fn(path, d, meta || dataMetaMap[path] || null); } catch (e) {} });
  }
  function dsRead(path) {
    try {
      const raw = localStorage.getItem(DS_PREFIX + path);
      if (!raw) return null;
      const s = JSON.parse(raw);
      if (!s || typeof s.t !== 'number' || Date.now() - s.t > DS_MAX_AGE) return null;
      return s;
    } catch (e) { return null; }
  }
  function dsWrite(path, d) {
    try {
      const raw = JSON.stringify({ t: Date.now(), d: d });
      if (raw.length < DS_MAX_SIZE) localStorage.setItem(DS_PREFIX + path, raw);
    } catch (e) {}
  }
  function dataFetch(path, bucket) {
    var px = dataProxy(), n = 0;
    var attempt = function () {
      // أول محاولة عبر Vercel، وأي محاولة بعدها مباشرة من GitHub
      var url = ((px && n++ === 0) ? px : dataBase()) + path + '?t=' + bucket;
      return fetch(url)
        .then(function (r) { if (!r.ok) throw 0; return r.json(); })
        .then(function (d) {
          if (d != null) {
            dsWrite(path, d);
            var pa = payloadAtMs(d);
            dataMetaMap[path] = { snapAt: Date.now(), payloadAt: pa, fetchedAt: Date.now(), stale: !!(DS_VOLATILE[path] && pa && Date.now() - pa > DS_FRESH_MS) };
            emitData(path, d, dataMetaMap[path]);
          }
          return d;
        });
    };
    // محاولة تانية واحدة بعد ~700ms لو الأولى وقعت (هزّة شبكة عابرة)، وبعدها نستسلم بـ null
    return attempt().catch(function () {
      return new Promise(function (resolve) { setTimeout(resolve, 700); })
        .then(attempt)
        .catch(function () { return null; });
    });
  }
  function dataGet(path) {
    const bucket = Math.floor(Date.now() / 300000);
    const k = path + '|' + bucket;
    if (dataCache[k]) return dataCache[k];
    const snap = dsRead(path);
    if (snap) {
      var pa = payloadAtMs(snap.d);
      var dec = snapDecision(path, snap.t, pa, Date.now());
      dataMetaMap[path] = { snapAt: snap.t, payloadAt: pa, fetchedAt: null, stale: dec === 'await' };
      var bg = dataFetch(path, bucket).then(function (d) { if (d != null) dataCache[k] = Promise.resolve(d); return d; });
      if (dec === 'await') {
        // لقطة متحركة قديمة: المستدعي بيعرض سكيليتون لحد ما الطازج يوصل أو
        // المهلة تخلص، وساعتها اللقطة بترجع موسومة (meta.stale + وقتها)
        dataCache[k] = Promise.race([
          bg.then(function (d) { return d != null ? d : snap.d; }),
          new Promise(function (resolve) { setTimeout(function () { resolve(snap.d); }, DS_WAIT_MS); })
        ]);
        return dataCache[k];
      }
      // لقطة طازجة/ثابتة: فتح فوري، والتحديث الخلفي بيبلّغ الواجهة (emitData)
      dataCache[k] = Promise.resolve(snap.d);
      return dataCache[k];
    }
    dataCache[k] = dataFetch(path, bucket);
    return dataCache[k];
  }
  // صور مصغّرة عبر wsrv.nl (أخف بكتير من PNG الأصلي 300KB+، وبيدعم CORS للتصدير)
  function thumb(u, w, fmt) { return 'https://wsrv.nl/?url=' + encodeURIComponent(u) + '&w=' + (w || 160) + '&output=' + (fmt || 'webp') + '&q=85'; }
  const MARKET_LABEL = { portals: 'Portals', tonnel: 'Tonnel', mrkt: 'MRKT', getgems: 'GetGems', tg: 'Telegram' };
  const NAME_URLS = ['https://api.changes.tg/names', 'https://cdn.changes.tg/gifts/id-to-name.json'];
  // الأسماء الرسمية (أسماء مجلدات cdn.changes.tg/gifts/models/) — نسخة ثابتة عشان مفيش اعتماد على طلب شبكة
  /* ندرة نماذج الهدايا الكرافت (من Gift Charts): حرف = فئة، رقم = ‰ */
  const CRAFT = {"Myth Mask":{"Bitcoinicle":"L","Fatality":"L","Frontman":"E","Golden Ram":"E","Golden Taurus":"E","Mystic Kitsune":"E","The Seeker":"E","Apollo":"R","Black Knight":"R","Cyber Wolf":"R","Fire Demon":"R","Gold Golem":"R","Golden Ra":"R","Holy Crusader":"R","Pharaoh":"R","Red Phoenix":"R","Sun God":"R","Venus":"R","Wise Goddess":"R","Ancient Rune":"U","Crystal Crown":"U","Dark Masquerade":"U","Frostbite":"U","Helios":"U","Mayan Mask":"U","Midas Bear":"U","Panther":"U","Sacred Glass":"U","Shadow Rome":"U","Star Seeker":"U","Steel Wisdom":"U","Stone Warrior":"U","Temptress":"U","Billy Puppet":1,"Hellspawn":1,"Anubis":2,"Death Blossom":2,"Enderman":2,"First Dog":2,"Hannibal":2,"Iron Maiden":2,"Kinkster":2,"Kitsune":2,"Mystic Hound":2,"Night Howler":2,"Plague Doctor":2,"Predator":2,"Pumpkin Jack":2,"The Donald":2,"Wrong Number":2,"Baldwin":3,"Dark Knight":3,"Monkey Heist":3,"Techno Panda":3,"Alien Visitor":4,"Azure Oracle":5,"Bella Ciao":5},"Resistance Dog":{"Aura":"L","Designer Dog":"L","Guard Dog":"L","Ice Walker":"L","Satoshi":"L","Yin Yang":"L","Anubis":"E","Black Diamond":"E","Chrome":"E","Electric Purple":"E","Graffiti":"E","Grim Reaper":"E","Short Circuit":"E","Amethyst":"R","Angelic":"R","Crystal":"R","Emerald":"R","Inferno":"R","Justice":"R","Monument":"R","Outline":"R","Pink Cloud":"R","Rebel":"R","Ruby":"R","Shadow Step":"R","The King":"R","Titanium":"R","Velour":"R","Violent Pink":"R","Volcano":"R","Resisted":"U","Chosen One":2,"Imposter":2,"Aviator":3,"Chinese Dragon":3},"Hoarse Horse":{"Amber Sunstone":"L","Dark Steed":"L","Death":"L","Night Mare":"L","Qilin":"L","Arabian":"E","Areion":"E","Borealis":"E","Cream Wing":"E","Diamond":"E","Great Khan":"E","Hyrule Gold":"E","Prismatic":"E","Prisoner":"E","Silverglow":"E","Tziminchac":"E","Urban Rebel":"E","Yin-Yang":"E","Buzzy Forest":"R","Cog Steed":"R","Crusader":"R","Dark Cyborg":"R","Doom Knight":"R","Draco Flame":"R","Gaussian Splat":"R","Golden Dream":"R","Golden Sky":"R","Goldstrike":"R","Horse Patrol":"R","Lamassu":"R","Lich King":"R","Lightning Star":"R","Maharaja":"R","Metallic Soul":"R","Nightbreaker":"R","Plague Doctor":"R","Red Pearl":"R","Romany Rose":"R","Royal Topaz":"R","Samurai":"R","Secret Order":"R","Sparkle Horse":"R","Stained Glass":"R","Steppe Master":"R","Templar":"R","Vice City":"R","Violet Guard":"R","Voidborn Steed":"R","Elden Mount":"U","Heavy Metal":"U","Prairie Wind":"U","Roach":"U","Sheriff":"U","Timber Troy":"U","Gym Legend":4,"Void":4,"Dynamics":6,"Apocalypse":8,"Crystal":8,"Deadline":8,"Bloodstone":10,"Dymkovo":10,"Emerald":10,"Mahogany":10,"Midas Stripes":10,"Minehorse":12,"Red Longma":12,"Hellfire":13,"Automaton":15,"Gold Rush":15,"Kintsugi":15,"Meme Legend":15,"Origami":15,"Scandi":15,"Shou":15,"Protein":18,"Amethyst":20,"Antique":20,"Champagne":20,"Chromium":20,"Dynasty":20,"Porcelain":20,"Sweet Treasure":20,"Twinkle Pony":20,"Cavalry":24,"Ceramic":25,"Holly Jolly":25,"Terrazzo":25,"Akhal-Teke":29,"Brick Steed":30,"Carnival":30,"Carousel":30,"Eco":30,"Expressionism":30,"Gzhel":30,"Metal Hoof":30,"My Pony":30,"Rawhide":30,"Troy":31,"Incitatus":35,"Totem":35,"Charger":40,"Detective":40},"Creamy Bowl":{"Black Caviar":"L","Candy Dish":"L","Lost Souls":"L","Royal Peacock":"L","Soot Sprites":"L","Sweet Elegance":"L","Black Swan":"E","Christmas Eve":"E","Dragon Soul":"E","Forest Spirits":"E","Fresh Oysters":"E","Lava Lamp":"E","Mayan Relic":"E","Raspberry Luxe":"E","Ruby Delight":"E","Token Treasure":"E","White Wolf":"E","Clockwork":"R","Cyber Phantom":"R","Dominatrix":"R","Dragon Wealth":"R","Faberge":"R","Funeral Feast":"R","Golden Onyx":"R","Haute Couture":"R","High Voltage":"R","Jade Oracle":"R","Necromancy":"R","Prehistoric":"R","Stained Glass":"R","Amber":"U","Combat Zone":"U","Crystal Skull":"U","Event Horizon":"U","Firebird":"U","Galactic Core":"U","Infinity Ice":"U","Jelly Hearts":"U","Jurassic Ice":"U","King Koi":"U","Lava Scoops":"U","Peach Melba":"U","Precious Gzhel":"U","Raven Clutch":"U","Sacred Regalia":"U","Serpent Nest":"U","Space":"U","Void":"U","Wormhole":"U","Xeno Eggs":"U","Champagne":2,"Champion":2,"Corsair":2,"Silver Spoon":2,"Cold Luxury":5,"Roman Marble":5,"Bloody Treat":10,"Hellfire":10,"Huge Luck":10,"Imperial Favor":10,"Kitsune":10,"Psychedelic":10,"Sticker Scoop":10,"Twilight Tree":10,"Martian Milk":12,"Comedian":15,"Elvish Delight":15,"Isotopes":15,"Khohloma":15,"Maple Bliss":15,"Spring Sakura":15,"Vampire Bite":15,"Dionysus Feast":20,"Gorgon Gift":20,"King’s Favor":20,"Lucky Paws":20,"Ogre Parfait":20,"Phantom Stone":20,"Poseidon Boon":20,"Royal Sundae":20,"Sacred Oak":20,"Ski Pass":20,"Surf Sundae":20,"All In":25,"Fugu Bite":30,"Great Pyramid":30,"Heavenly":30,"La Ofrenda":30,"Mango Treasure":30,"Nightfall":30,"Snow Cone":30,"Sweet Bloom":30,"Titan Treat":30,"Arcane Magic":35,"Coney Island":35,"Opal Shell":35,"Unicorn":35,"Saint Patrick":40,"Arabian Night":45,"Honey Hive":45}};
  /* أسعار احتياطية (لقطة من MRKT) لنماذج الكرافت: بتتستخدم بس لو مفيش سعر حي */
  const SNAP = {"Myth Mask":{"Predator":14.39,"Pumpkin Jack":14.21,"The Donald":19.87,"Wrong Number":27.02,"Baldwin":36.72,"Dark Knight":62,"Monkey Heist":23.24,"Techno Panda":30.6,"Alien Visitor":11.22,"Azure Oracle":10.41,"Bella Ciao":10.41,"Anubis":14.26,"Death Blossom":13.88,"Enderman":27.44,"First Dog":47.53,"Hannibal":38.37,"Iron Maiden":15.3,"Kinkster":36.71,"Kitsune":31.49,"Mystic Hound":14.28,"Night Howler":34.48,"Plague Doctor":18.87,"Sacred Glass":10.7,"Shadow Rome":16.32,"Star Seeker":13.96,"Steel Wisdom":10.32,"Stone Warrior":13.92,"Sun God":15.29,"Temptress":11.22,"The Seeker":37.58,"Venus":18.99,"Wise Goddess":33.66,"Billy Puppet":27.74,"Hellspawn":36.72,"Golden Ra":14.47,"Golden Ram":42.56,"Golden Taurus":55.08,"Gold Golem":16.99,"Helios":11.69,"Holy Crusader":17.22,"Mayan Mask":10.71,"Midas Bear":12.99,"Mystic Kitsune":75.48,"Panther":11.22,"Pharaoh":15,"Red Phoenix":14.94,"Ancient Rune":10.69,"Apollo":26.1,"Bitcoinicle":228.99,"Black Knight":15.98,"Crystal Crown":10.97,"Cyber Wolf":28.05,"Dark Masquerade":10.71,"Fatality":96.9,"Fire Demon":15.96,"Frontman":48.85,"Frostbite":11.45},"Resistance Dog":{"Shadow Step":790.5,"Short Circuit":15300,"The King":1020,"Titanium":816,"Velour":1224,"Violent Pink":706.86,"Volcano":752.76,"Yin Yang":9996,"Chosen One":1836,"Imposter":4590,"Aviator":594.66,"Chinese Dragon":1200,"Grim Reaper":2242.98,"Guard Dog":5100,"Ice Walker":2550,"Justice":702.7,"Monument":846.6,"Outline":790.5,"Pink Cloud":816,"Rebel":22440,"Resisted":586.5,"Ruby":907.8,"Satoshi":13000,"Amethyst":1428,"Angelic":795.6,"Anubis":1950.24,"Black Diamond":1224,"Chrome":1897.2,"Crystal":969,"Designer Dog":4284,"Electric Purple":1224,"Emerald":918,"Graffiti":1530}};
  const OFFICIAL = ("Hoarse Horse|Algorithm Cup|Artisan Brick|Astral Shard|B-Day Candle|Berry Box|Big Year|Bling Binky|Bonded Ring|Bow Tie|Bunny Muffin|Candy Cane|Chill Flame|Clover Pin|Cookie Heart|Creamy Bowl|Crystal Ball|Cupid Charm|Desk Calendar|Diamond Ring|Durov's Cap|Durov's Glasses|Easter Egg|Electric Skull|Eternal Candle|Eternal Rose|Evil Eye|Faith Amulet|Fine Pen|Flying Broom|Fresh Socks|Gem Signet|Genie Lamp|Ginger Cookie|Hanging Star|Happy Brownie|Heart Locket|Heroic Helmet|Hex Pot|Holiday Drink|Homemade Cake|Hypno Lollipop|Ice Cream|Input Key|Instant Ramen|Intelligence Cup|Ion Gem|Ionic Dryer|Jack-in-the-Box|Jelly Bunny|Jester Hat|Jingle Bells|Jolly Chimp|Joyful Bundle|Khabib's Papakha|Kissed Frog|Liberty Figure|Light Sword|Lol Pop|Loot Bag|Love Candle|Love Potion|Low Rider|Lucky Locket|Lunar Snake|Lush Bouquet|Mad Pumpkin|Magic Potion|Mighty Arm|Mini Oscar|Mirage Lamp|Money Pot|Mood Pack|Moon Pendant|Mousse Cake|Myth Mask|Nail Bracelet|Neko Helmet|Party Sparkler|Perfume Bottle|Pet Snake|Plush Pepe|Pool Float|Precious Peach|Pretty Posy|Rare Bird|Record Player|Resistance Dog|Restless Jar|Sakura Flower|Santa Hat|Scared Cat|Sharp Tongue|Signet Ring|Skull Flower|Sky Stilettos|Sleigh Bell|Snake Box|Snoop Cigar|Snoop Dogg|Snow Globe|Snow Mittens|Spiced Wine|Spring Basket|Spy Agaric|Star Notepad|Stellar Rocket|Surge Board|Swag Bag|Swiss Watch|Tama Gadget|Timeless Book|Top Hat|Toy Bear|Trapped Heart|UFC Strike|Valentine Box|Vice Cream|Victory Medal|Vintage Cigar|Voodoo Doll|Westside Sign|Whip Cupcake|Winter Wreath|Witch Hat|Xmas Stocking").split('|');
  const API = 'https://api.changes.tg';
  const CDN_MODELS = 'https://cdn.changes.tg/gifts/models/';
  const norm = function (s) { return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]/g, ''); };
  /* بذرة العرض الأصلي (initial supply) لمجموعات الـcraft/الحرق الست — كارت Supply (v134).
     see.tg بيسجّل t0 = الحالي وقت أول ظهور للمجموعة، فالمجموعة اللي اتحرق منها قبل ما
     تدخل المصدر بيطلع محروقها صفر غلط (Creamy Bowl: t0 في see = 247,502 وهو الحالي،
     والأصلي الحقيقي 250,000 من مصطفى 2026-12-27). الخمسة الباقيين مرآة extra-supply.json
     على main (نفس القيم اللي سكربت التوليد بيستخدمها). القاعدة: t0 الفعّال = max(t0 المصدر،
     البذرة) — أول ما المصدر يتصلّح ويعدّي البذرة، رقمه هو اللي يمشي لوحده من غير تعديل كود.
     معيار حذف بذرة: see.json يثبت t0 >= البذرة للمجموعة في تشغيلين متتاليين، وساعتها
     تتشال من هنا ومن extra-supply.json في نفس الخطوة (انظر design.md). */
  const SUPPLY_SEED = {
    'creamybowl': 250000,     // مصدرها مصطفى 2026-12-27 (seed مؤقت لحد ما see يتصلّح)
    'hoarsehorse': 10000,     // مرآة extra-supply.json
    'mythmask': 250000,       // مرآة extra-supply.json
    'jinglebells': 200000,    // مرآة extra-supply.json
    'deskcalendar': 500000,   // مرآة extra-supply.json
    'resistancedog': 20000    // مرآة extra-supply.json
  };
  function supplySeedOf(name) { return SUPPLY_SEED[norm(name)] || 0; }
  function nameMap(json) {
    const out = {};
    const vals = Array.isArray(json) ? json : (isObj(json) ? Object.keys(json).map(function (k) { return json[k]; }) : []);
    vals.forEach(function (v) { if (typeof v === 'string' && v) out[norm(v)] = v; });
    return out;
  }

  const num = function (v) { const n = typeof v === 'string' ? parseFloat(v) : v; return typeof n === 'number' && isFinite(n) ? n : null; };
  const isObj = function (v) { return v && typeof v === 'object' && !Array.isArray(v); };
  const hostOf = function (u) { try { return new URL(u).host; } catch (e) { return u; } };
  const prettify = function (s) { return String(s).replace(/[-_]+/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); }); };
  function toSec(d) {
    if (d == null) return null;
    if (typeof d === 'number') return d > 1e12 ? Math.floor(d / 1000) : d;
    const ms = Date.parse(d);
    return isFinite(ms) ? Math.floor(ms / 1000) : null;
  }
  function pointOf(p) {
    if (Array.isArray(p)) {
      const t = toSec(p[0]), f = num(p[1]);
      return t != null && f != null ? { time: t, floor: f, sales: null } : null;
    }
    if (!isObj(p)) return null;
    const t = toSec(p.date != null ? p.date : p.day != null ? p.day : p.time != null ? p.time : p.t != null ? p.t : p.timestamp);
    const f = num(p.floor_gram != null ? p.floor_gram : p.floor != null ? p.floor : p.price != null ? p.price : p.f);
    if (t == null || f == null) return null;
    return { time: t, floor: f, sales: num(p.recent_sales != null ? p.recent_sales : p.sales) };
  }
  function pointsOf(arr) { return arr.map(pointOf).filter(Boolean).sort(function (a, b) { return a.time - b.time; }); }
  function findSeries(c) {
    const keys = ['history', 'points', 'series', 'data', 'floors', 'daily', 'prices'];
    for (let i = 0; i < keys.length; i++) {
      if (Array.isArray(c[keys[i]])) { const p = pointsOf(c[keys[i]]); if (p.length) return p; }
    }
    for (const k in c) {
      if (Array.isArray(c[k]) && c[k].length && pointOf(c[k][0])) { const p = pointsOf(c[k]); if (p.length) return p; }
    }
    const f = num(c.floor_gram != null ? c.floor_gram : c.floor);
    if (f != null) {
      const t = toSec(c.date != null ? c.date : c.updated != null ? c.updated : c.updated_at);
      return [{ time: t != null ? t : Math.floor(Date.now() / 1000), floor: f, sales: num(c.recent_sales) }];
    }
    return [];
  }
  function unwrap(json) {
    let r = json;
    const wrap = ['collections', 'data', 'items', 'floors', 'models', 'result'];
    for (let i = 0; i < 2; i++) {
      if (isObj(r)) {
        for (let j = 0; j < wrap.length; j++) {
          if (r[wrap[j]] && typeof r[wrap[j]] === 'object') { r = r[wrap[j]]; break; }
        }
      }
    }
    return r;
  }
  function extractCollections(json) {
    const root = unwrap(json), map = new Map();
    function add(slug, name, pts) {
      if (!slug || !pts.length) return;
      slug = String(slug);
      const e = map.get(slug) || { slug: slug, name: name || prettify(slug), points: [] };
      e.points = e.points.concat(pts);
      if (name) e.name = name;
      map.set(slug, e);
    }
    if (Array.isArray(root)) {
      root.forEach(function (c) {
        if (!isObj(c)) return;
        const slug = c.collection_slug != null ? c.collection_slug : c.slug != null ? c.slug : c.id != null ? c.id : c.collection;
        const name = c.collection_name != null ? c.collection_name : c.name != null ? c.name : c.title;
        const hasArr = ['history', 'points', 'series', 'data'].some(function (k) { return Array.isArray(c[k]); });
        const single = pointOf(c);
        add(slug, name, hasArr ? findSeries(c) : (single ? [single] : findSeries(c)));
      });
    } else if (isObj(root)) {
      for (const k in root) {
        const c = root[k];
        if (Array.isArray(c)) add(k, null, pointsOf(c));
        else if (isObj(c)) add(c.slug != null ? c.slug : c.collection_slug != null ? c.collection_slug : k,
                               c.name != null ? c.name : c.collection_name != null ? c.collection_name : c.title, findSeries(c));
      }
    }
    const out = [];
    map.forEach(function (e) {
      e.points.sort(function (a, b) { return a.time - b.time; });
      e.points = e.points.filter(function (p, i, a) { return i === 0 || p.time !== a[i - 1].time; });
      out.push(e);
    });
    return out;
  }
  function modelOf(m) {
    if (!isObj(m)) return null;
    const name = m.model != null ? m.model : m.model_name != null ? m.model_name : m.name;
    const floor = num(m.floor_gram != null ? m.floor_gram : m.floor);
    if (!name || floor == null) return null;
    return { name: String(name), rarity: num(m.rarity_permille != null ? m.rarity_permille : m.rarity != null ? m.rarity : m.permille),
             floor: floor, listings: num(m.buy_now_listings != null ? m.buy_now_listings : m.listings),
             time: toSec(m.date != null ? m.date : m.day) };
  }
  function extractModels(json) {
    const root = unwrap(json), out = {};
    function put(slug, m) {
      if (!slug || !m) return;
      const a = out[slug] || (out[slug] = {});
      const old = a[m.name];
      if (!old || (m.time || 0) >= (old.time || 0)) a[m.name] = m;
    }
    if (Array.isArray(root)) {
      root.forEach(function (r) {
        if (!isObj(r)) return;
        const slug = r.collection_slug != null ? r.collection_slug : r.slug != null ? r.slug : r.collection;
        const arr = r.models || r.items;
        if (Array.isArray(arr)) arr.forEach(function (m) { put(slug, modelOf(m)); });
        else put(slug, modelOf(r));
      });
    } else if (isObj(root)) {
      for (const k in root) {
        const c = root[k];
        const arr = Array.isArray(c) ? c : (isObj(c) ? (c.models || c.items) : null);
        const slug = (isObj(c) && (c.slug || c.collection_slug)) || k;
        if (Array.isArray(arr)) arr.forEach(function (m) { put(slug, modelOf(m)); });
      }
    }
    const res = {};
    for (const s in out) res[s] = Object.keys(out[s]).map(function (n) { return out[s][n]; });
    return res;
  }
  function buildGifts(cols) {
    return cols.map(function (c) {
      const p = c.points, last = p[p.length - 1], prev = p.length > 1 ? p[p.length - 2] : null;
      const ch = prev && prev.floor > 0 ? Math.round((last.floor - prev.floor) / prev.floor * 10000) / 100 : 0;
      return { id: c.slug, name: c.name, floor: last.floor, change: ch, sales: last.sales, points: p };
    }).filter(function (g) { return g.floor > 0; });
  }
  // تحويل نقاط يومية إلى شموع: 1d = كل يوم، 1w = أسبوع، 1M = شهر
  function toCandles(points, tf) {
    const keyOf = tf === '1w' ? function (t) { return Math.floor(t / 604800); }
      : tf === '1M' ? function (t) { const d = new Date(t * 1000); return d.getUTCFullYear() * 12 + d.getUTCMonth(); }
      : function (t) { return t; };
    const groups = []; let lastKey = null;
    points.forEach(function (p) {
      const k = keyOf(p.time);
      if (k !== lastKey) { groups.push({ time: p.time, vals: [p.floor] }); lastKey = k; }
      else groups[groups.length - 1].vals.push(p.floor);
    });
    let prevClose = null;
    return groups.map(function (g) {
      const open = prevClose != null ? prevClose : g.vals[0];
      const close = g.vals[g.vals.length - 1];
      const hi = Math.max.apply(null, g.vals.concat([open])), lo = Math.min.apply(null, g.vals.concat([open]));
      prevClose = close;
      return { time: g.time, open: open, high: hi, low: lo, close: close };
    });
  }
  // ---- مساعدات الشارت ----
  const STEP = { '2h': 7200, '4h': 14400, '1d': 86400, '1w': 604800 };
  /* v155: مديات الشارت زي المنافس (24H/3D/7D/1M/3M/6M) مع إبقاء
     الأسماء القديمة (1D/1W) كمرادفات عشان أي مستدعي قديم ما يقعش.
     القيمة [نافذة بالثواني, خطوة شمعة مستهدفة]. الخطوة المستهدفة
     سقف كثافة بس: الخطوة الفعلية بتتكيف مع كثافة المصدر الحقيقية
     (adaptiveStep) فمفيش شموع فاضية ولا نقاط مخترعة. مصدر التاريخ
     h/*.json لقطات غير منتظمة: وسيط الفجوة ~1.6 ساعة تاريخيًا
     و~4-8 ساعات في آخر أيام (فحص 2026-12-29: Creamy Bowl كلها
     12 لقطة، و24H لأي هدية فيها ~3 لقطات + النقطة الحية). */
  /* v159: أهداف أكثف (24H كل 5 دقايق زي باكيتات floorhist) عشان
     التاريخ الكثيف يبان خطًا حيًا زي المنافس، مش 48 نقطة. الهدف
     سقف بس: adaptiveStep عمره ما ينزل تحت إيقاع المصدر الفعلي،
     فاللقطات الشحيحة بتفضل على خطوتها الخشنة الصادقة. */
  const CHART_RANGES = {
    '24H': [86400, 300], '1D': [86400, 300],
    '3D': [259200, 900],
    '7D': [604800, 1800], '1W': [604800, 1800],
    '1M': [2592000, 7200], '3M': [7776000, 21600],
    '6M': [15552000, 43200], '1Y': [31536000, 86400],
    'All': [0, 43200]
  };
  const STEP_LADDER = [60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 14400, 21600, 28800, 43200, 86400, 172800, 259200, 604800];
  function medianGap(pts) {
    if (!pts || pts.length < 3) return 0;
    const gaps = [];
    for (let i = 1; i < pts.length; i++) if (pts[i].t > pts[i - 1].t) gaps.push(pts[i].t - pts[i - 1].t);
    if (!gaps.length) return 0;
    gaps.sort(function (a, b) { return a - b; });
    return gaps[Math.floor((gaps.length - 1) / 2)];
  }
  /* خطوة الشمعة الفعلية: لا أنعم من إيقاع المصدر (وإلا كل لقطة
     تبقى جزيرة بين whitespace والخط يتقطع زي سكرين شوت Creamy 7D)،
     ولا أخشن من المستهدف لو المصدر كثيف فعلًا. سقف ~240 شمعة.
     كل نقطة مرسومة لقطة حقيقية؛ مفيش interpolation ولا توليد. */
  function adaptiveStep(pts, target) {
    // مدى طويل على هدية صغيرة العمر: الهدف الخشن (يومي/أسبوعي)
    // بيهرس تاريخها كله في 4 شموع، فالهدف بيتنزّل لحد span/96
    // (بس عمره ما ينزل تحت إيقاع المصدر نفسه)
    let tgt = target || 86400;
    if (pts && pts.length > 1) tgt = Math.min(tgt, Math.max(60, (pts[pts.length - 1].t - pts[0].t) / 288));
    let want = Math.max(tgt, medianGap(pts) * 0.9);
    let step = STEP_LADDER[STEP_LADDER.length - 1];
    for (let i = 0; i < STEP_LADDER.length; i++) if (STEP_LADDER[i] >= want) { step = STEP_LADDER[i]; break; }
    if (pts && pts.length > 1) {
      const span = pts[pts.length - 1].t - pts[0].t;
      while (span / step > 720) {
        const nx = STEP_LADDER[STEP_LADDER.indexOf(step) + 1];
        if (!nx) break;
        step = nx;
      }
    }
    return step;
  }
  /* v155: أساس نسبة التغيّر. أول لقطة لهدية جديدة سعر اكتشاف
     (Creamy: ‏1100 ثم 28.56 ثم ~9) فالنسبة منها -99% كذب عمليًا
     رغم إنها لقطة حقيقية. القاعدة المعلنة: بنتخطى نقاط قيادية
     فقط (أول السلسلة) لو هي أبعد من 2.5× عن وسيط النصف الأخير
     (النظام الحالي) والخطوة اللي بعدها قفزة مفاجئة ≥2.5× ناحية
     النظام ده. الأساس = أول نقطة مستقرة بعدها. النقاط المتخطاة
     بتفضل مرسومة في الشارت (المحور بيقصّها بنوتة في الواجهة)
     وmeta بيقول عددها وقيم أول/قمة/قاع الخام، فمفيش رقم بيختفي.
     حد التخطي ربع النقاط، بس في المدى الشحيح (4-7 نقاط) الربع
     بيمنع تخطي طبعتين الاكتشاف بتوع Creamy أصلًا (n=4: ‏-99%،
     n=5: أساس 28.56 و-68%)، فالحد الأدنى طبعتين طالما فاضل
     نقطتين مستقرتين على الأقل (أساس + أخيرة)؛ أقل من 4 نقاط
     مفيش تخمين. هبوط ناعم خطوة خطوة (كل خطوة <2.5×) عمره ما
     بيتخطى: ده ترند حقيقي. وانهيار حقيقي من مستوى مستدام
     (نقطتين+ عند نفس المستوى قبل القفزة، فأول خطوة <2.5×)
     ما بيتخطاش برضه؛ أما طبعة واحدة قبل قفزة ≥2.5× فمش
     مميزة حسابيًا عن طبعة اكتشاف، فبتتعامل كقيمة شاذة قيادية
     مع إعلان القمة والنسبة الخام في meta/النوتة. */
  function chartBase(pts) {
    const real = (pts || []).filter(function (p) { return p && p.v > 0 && isFinite(p.v); });
    if (!real.length) return null;
    const last = real[real.length - 1];
    let peak = real[0], trough = real[0];
    real.forEach(function (p) { if (p.v > peak.v) peak = p; if (p.v < trough.v) trough = p; });
    const out = { base: real[0].v, baseAt: real[0].t, baseIdx: 0, skipped: 0,
      first: real[0].v, firstAt: real[0].t, last: last.v, lastAt: last.t,
      peak: peak.v, peakAt: peak.t, trough: trough.v, troughAt: trough.t,
      chg: real.length > 1 ? (last.v - real[0].v) / real[0].v * 100 : null,
      rawChg: real.length > 1 ? (last.v - real[0].v) / real[0].v * 100 : null };
    if (real.length < 4) return out;
    const tail = real.slice(Math.floor(real.length / 2)).map(function (p) { return p.v; })
      .sort(function (a, b) { return a - b; });
    const ref = tail[Math.floor((tail.length - 1) / 2)];
    if (!(ref > 0)) return out;
    // ربع النقاط عادةً، وطبعتين على الأقل في المدى الشحيح —
    // بشرط يفضل أساس + نقطة أخيرة (n-2) فالنسبة ما تبقاش صفر مفبرك
    const maxSkip = Math.min(real.length - 2,
      Math.max(2, Math.floor(real.length / 4)));
    let i = 0;
    while (i < maxSkip && i + 1 < real.length) {
      const v = real[i].v, nx = real[i + 1].v;
      const hiOut = v > ref * 2.5 && v / nx >= 2.5;
      const loOut = v < ref / 2.5 && nx / v >= 2.5;
      if (!hiOut && !loOut) break;
      i++;
    }
    if (i > 0) {
      out.base = real[i].v; out.baseAt = real[i].t; out.baseIdx = i; out.skipped = i;
      out.chg = (last.v - out.base) / out.base * 100;
    }
    return out;
  }
  function bucketKey(t, tf) {
    if (tf === '1M') { const d = new Date(t * 1000); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000; }
    const s = typeof tf === 'number' ? tf : (STEP[tf] || 86400); return Math.floor(t / s) * s;
  }
  // نقاط [{t,v}] مرتبة تصاعدياً → شموع. carry=true: افتتاح الشمعة = إغلاق اللي قبلها (للفلور المستمر)
  function toOHLC(pts, tf, carry) {
    const out = []; let cur = null, prevClose = null;
    pts.forEach(function (p) {
      // v159: علامة قطع floorhist (gap/none) بتقفل الشمعة وتصفّر
      // الـcarry، فالافتتاح بعدها من سعرها هي مش من إغلاق قبل
      // الفجوة، وwithGaps بيحط whitespace مكانها فيقطع الخط.
      if (!p || !(p.v > 0) || !isFinite(p.v)) {
        if (cur) { out.push(cur); cur = null; }
        prevClose = null;
        if (p && isFinite(p.t)) out.push({ time: bucketKey(p.t, tf), brk: 1 });
        return;
      }
      const k = bucketKey(p.t, tf);
      // v159: نقطة باكيت floorhist شايلة open/low/high
      // الحقيقيين جوه الباكيت: افتتاح الشمعة من open بتاعها
      // (مش carry من إغلاق قبلها ولا إغلاقها هي)، والقمم/
      // القيعان من extremes الباكيت — كلها أسعار مرصودة
      const pOpen = isFinite(p.open) && p.open > 0 ? p.open : null;
      const pHigh = Math.max(p.v, pOpen || 0,
        isFinite(p.high) && p.high > 0 ? p.high : 0);
      const pLow = Math.min(p.v, pOpen || Infinity,
        isFinite(p.low) && p.low > 0 ? p.low : Infinity);
      if (!cur || cur.time !== k) {
        if (cur) { prevClose = cur.close; out.push(cur); }
        const o = pOpen != null ? pOpen
          : carry && prevClose != null ? prevClose : p.v;
        cur = { time: k, open: o, high: Math.max(o, pHigh),
          low: Math.min(o, pLow), close: p.v };
      } else {
        cur.high = Math.max(cur.high, pHigh);
        cur.low = Math.min(cur.low, pLow);
        cur.close = p.v;
      }
    });
    if (cur) out.push(cur);
    return out;
  }
  function mkey(m) { m = String(m || '').toLowerCase(); return m === 'telegram' ? 'tg' : m; }
  /* v154: أسواق تاريخ الفلور الفعلية بس. h.l ملوث (بيشيل Tonnel قديم
     واقف) فممنوع يتقرأ: «كل الأسواق» بتتحسب هنا min(portals, mrkt, tg)
     عند كل لقطة. GetGems تاريخه ميت فمش سوق شارت. الموديل تاريخه
     h.md[model] وهو min كل الأسواق بس — مفيش تاريخ موديل لكل سوق،
     فالموديل «كل الأسواق» فقط وأي سوق تاني بيرجع فاضي بصراحة. */
  const CHART_MARKETS = ['portals', 'mrkt', 'tg'];
  function floorPoints(h, market, model) {
    const out = [];
    if (!h || !h.t) return out;
    if (model) {
      if (market && market !== 'all') return out;
      const arr = h.md && h.md[model];
      if (!arr) return out;
      for (let i = 0; i < h.t.length; i++) if (arr[i] > 0) out.push({ t: h.t[i], v: arr[i] });
      return out;
    }
    if (market && market !== 'all') {
      if (CHART_MARKETS.indexOf(market) < 0) return out;
      const arr = h[market];
      if (!arr) return out;
      for (let i = 0; i < h.t.length; i++) if (arr[i] > 0) out.push({ t: h.t[i], v: arr[i] });
      return out;
    }
    for (let i = 0; i < h.t.length; i++) {
      let mn = null;
      for (let j = 0; j < CHART_MARKETS.length; j++) {
        const a = h[CHART_MARKETS[j]], v = a && a[i];
        if (v > 0 && (mn == null || v < mn)) mn = v;
      }
      if (mn != null) out.push({ t: h.t[i], v: mn });
    }
    return out;
  }
  // الأسواق اللي ليها سلسلة فعلية في ملف التاريخ (للمنتقي: مفيش سوق فاضي)
  function floorMarkets(h, model) {
    if (model) return floorPoints(h, 'all', model).length ? ['all'] : [];
    const out = [];
    if (floorPoints(h, 'all', null).length) out.push('all');
    CHART_MARKETS.forEach(function (m) { if (floorPoints(h, m, null).length) out.push(m); });
    return out;
  }
  /* فجوات التاريخ بتتكسر مش بتتوصل بخط مستقيم مزيف: أي bucket ناقص
     بين أول وآخر شمعة بيتحط whitespace {time} فالمكتبة بتقطع الخط
     والمساحة عنده. سقف عدد عشان فجوة سنين بخطوة صغيرة متولّعش DOM. */
  function withGaps(candles, step) {
    if (!candles || !candles.length) return candles || [];
    // v159: علامات القطع {time,brk} بتبقى whitespace صريحة، وأي
    // وقت مكرر (قطع وسعر في نفس الـbucket) بيتحسم لصالح السعر،
    // فالأوقات طالعة strictly increasing زي ما المكتبة بتطلب.
    const clean = [];
    candles.forEach(function (c) {
      if (!c || !isFinite(c.time)) return;
      const priced = isFinite(c.close) && c.close > 0;
      const last = clean[clean.length - 1];
      if (last && c.time <= last.time) {
        if (c.time === last.time && priced && !(isFinite(last.close) && last.close > 0)) {
          clean[clean.length - 1] = c;
        }
        return;
      }
      clean.push(priced ? c : { time: c.time });
    });
    if (clean.length < 2 || !(step > 0)) return clean;
    const out = [clean[0]];
    for (let i = 1; i < clean.length; i++) {
      const prev = clean[i - 1].time, cur = clean[i].time;
      if (cur - prev > step * 1.5) {
        for (let t = prev + step; t < cur && out.length < 4000; t += step) out.push({ time: t });
      }
      out.push(clean[i]);
    }
    return out;
  }
  // نقطة الشارت الحية (v146، اتوسعت v154 للموديل): آخر نقطة في شارت
  // الفلور كانت من لقطات التاريخ بس، فالشارت ممكن ينتهي عند فلور قديم
  // والصفحة عارضة فلور حي مختلف. النقطة الحية من نفس مصدر الفلور
  // المعروض: سوق بعينه = سعره الحي/tape بوقته، والكل = g.floor بوقت
  // أقدم سوق مساهم (floorAt)، والموديل = g._lmf[model] من البحث الحي
  // عند فتح صفحة الموديل (كل الأسواق بس، زي تاريخه). أساس النقطة
  // الحية للموديل هو أقل عرض حي بين الأسواق اللي ردّت فعلًا (بما فيها
  // onchain)، وده معلن في نوتة الشارت لأنه أوسع من أساس التاريخ
  // المسجل؛ ولو سوق وقع في البحث (errs) النقطة جزئية وبتتسمى كده.
  // مفيش نقطة من لقطة snapshot متلبسة حي، ولا بوقت مستقبلي.
  function liveFloorPoint(g, market, model, nowSec) {
    if (!g) return null;
    const now = nowSec || Math.floor(Date.now() / 1000);
    let v = null, atMs = null, partial = false;
    if (model) {
      const lm = g._lmf && g._lmf[model];
      if (!lm || !lm.at) return null;
      if (market && market !== 'all') {
        // v159: سوق موديل بعينه بس لو floorhist أعلنه (المستدعي
        // بيتحقق) وسعره الحي موجود في نفس البحث الحي _lmf.mk
        const mv = lm.mk && lm.mk[market];
        if (!isFinite(mv) || !(mv > 0)) return null;
        v = mv; atMs = lm.at; partial = !!lm.partial;
      } else {
        if (!isFinite(lm.floor) || !(lm.floor > 0)) return null;
        v = lm.floor; atMs = lm.at; partial = !!lm.partial;
      }
    } else if (market && market !== 'all') {
      if (CHART_MARKETS.indexOf(market) < 0) return null;
      const m = g.markets && g.markets[market];
      if (!m || !isFinite(m.p) || !(m.p > 0) || !(m.live || m.tape) || m.stale) return null;
      v = m.p; atMs = m.at || g.floorAt;
    } else {
      if (!g.floorLive || !isFinite(g.floor) || !(g.floor > 0)) return null;
      v = g.floor; atMs = g.floorAt; partial = !!g.floorPartial;
    }
    const t = Math.floor((+atMs || 0) / 1000);
    if (!t || t > now + 120) return null;
    return { t: t, v: v, live: 1, partial: partial ? 1 : 0 };
  }
  /* ---------- v159: تاريخ فلور كثيف POST /api/floorhist ----------
     العقد: {ok, agg:'close', bucketSec, range, from, to,
     points:[{t(sec), price|null (إغلاق الباكيت), open, low,
     high, openAt, closeAt, state:ok|gap|none,
     quality:ok|partial|exact, saturated, n, gaps, nones,
     partials}], meta:{markets, partial, stale, asOf, since,
     enabled, backfill}, coverage:{n,gaps,nones,partials,
     windowOpen:{t,price}|null, windowClose:{t,price}|null,
     changePct:number|null}, truncated}.
     windowOpen/Close هما طرفا النافذة الخام من السيرفر وبيتحفظوا
     في meta للتشخيص بس؛ نسبة الهيدر من v162 من أول نقطة مسعّرة
     معروضة فعلًا لآخر نقطة معروضة (قاعدة مصطفى)، مش من طرف
     carried-forward قبل المدى ولا من open أول باكيت.
     v162: backfill تاريخ الموديل — السيرفر ممكن يرد points
     قليلة/فاضية مع meta.backfill معلّقة وهو بيملأ التاريخ في
     الخلفية. الشكل النضيف اللي بيطلع من هنا دايمًا
     {pending:0|1, status, retryAfterSec} مهما كان شكل الرد
     (boolean/string/object في meta أو body أو coverage)،
     والرد الفاضي المعلّق ما بيضيعش: بيطلع rec فاضي شايل
     backfill عشان الواجهة تعيد الجلب مرة واحدة بعد المهلة.
     أي شكل ناقص/معطّل/فاضي من غير backfill معلّق = null
     والمستدعي يرجع للقطات h/*.json + النقطة الحية زي v158
     بالظبط. مفيش interpolation أبدًا: gap/none علامة قطع،
     والسعر جوه span الـnone المؤكد بيتمسح، وجوه gap اللقطة
     القديمة الحقيقية بتفضل والعلامة بتفضل. */
  function recTsSec(x) {
    let t = +(x && (x.t != null ? x.t : x.time != null ? x.time : x.ts));
    if (!isFinite(t) || t <= 0) return null;
    if (t > 1e12) t = Math.floor(t / 1000); // مللي متنكرة في صورة ثواني
    return Math.floor(t);
  }
  /* v162: تطبيع حالة backfill لأي شكل رد من السيرفر لشكل
     واحد نضيف {pending:0|1, status:string|null,
     retryAfterSec:number|null}. المعلّق بس هو اللي يحرّك
     إعادة جلب في الواجهة؛ أي حالة منتهية/مجهولة = مش معلّق
     ومفيش إعادة جلب على تخمين. */
  function backfillMeta(rec) {
    const clean = { pending: 0, status: null, retryAfterSec: null };
    if (!rec || typeof rec !== 'object') return clean;
    const body = rec.data && typeof rec.data === 'object' ? rec.data : rec;
    const meta = body.meta && typeof body.meta === 'object' ? body.meta : {};
    const cov = body.coverage && typeof body.coverage === 'object' ? body.coverage : {};
    const raw = meta.backfill != null ? meta.backfill
      : body.backfill != null ? body.backfill
      : cov.backfill != null ? cov.backfill
      : meta.backfillPending != null ? meta.backfillPending
      : body.backfillPending != null ? body.backfillPending
      : meta.pending != null ? meta.pending
      : body.pending != null ? body.pending
      : cov.pending;
    if (raw == null || raw === false) return clean;
    const waiting = ['pending', 'running', 'queued', 'started',
      'in_progress', 'in-progress', 'loading', 'backfilling'];
    let status = null, retry = null, pending = false;
    if (raw === true || raw === 1) {
      pending = true; status = 'pending';
    } else if (typeof raw === 'string') {
      status = raw.toLowerCase();
      pending = waiting.indexOf(status) >= 0;
    } else if (typeof raw === 'object') {
      if (typeof raw.status === 'string') status = raw.status.toLowerCase();
      else if (typeof raw.state === 'string') status = raw.state.toLowerCase();
      pending = raw.pending === true || raw.pending === 1 ||
        raw.running === true || raw.running === 1 ||
        (status != null && waiting.indexOf(status) >= 0);
      const sec = raw.retryAfterSec != null ? +raw.retryAfterSec
        : raw.retry_after_sec != null ? +raw.retry_after_sec
        : raw.retryAfter != null ? +raw.retryAfter
        : raw.retry_after != null ? +raw.retry_after
        : raw.etaSec != null ? +raw.etaSec
        : raw.eta_sec != null ? +raw.eta_sec
        : raw.afterSec != null ? +raw.afterSec : null;
      if (sec != null && isFinite(sec) && sec > 0) retry = sec;
      else if (+raw.retryAfterMs > 0) retry = +raw.retryAfterMs / 1000;
    } else {
      return clean;
    }
    if (retry == null) {
      // المهلة ممكن تيجي أخت للحالة مش جواها
      const sib = meta.retryAfterSec != null ? +meta.retryAfterSec
        : body.retryAfterSec != null ? +body.retryAfterSec
        : meta.retry_after != null ? +meta.retry_after
        : body.retry_after != null ? +body.retry_after : null;
      if (sib != null && isFinite(sib) && sib > 0) retry = sib;
    }
    if (pending && !status) status = 'pending';
    if (status && waiting.indexOf(status) < 0 &&
        ['done', 'complete', 'completed', 'ready', 'idle', 'none'].indexOf(status) < 0) {
      status = pending ? 'pending' : null;
    }
    return { pending: pending ? 1 : 0, status: status, retryAfterSec: retry };
  }
  function recorderPoints(rec, nowSec) {
    if (!rec || typeof rec !== 'object') return null;
    const body = rec.data && typeof rec.data === 'object' ? rec.data : rec;
    const meta = body.meta && typeof body.meta === 'object' ? body.meta : {};
    if (body.ok === false || body.enabled === false || meta.enabled === false) return null;
    if (body.known === false || meta.known === false) return null;
    const backfill = backfillMeta(body);
    const rawPoints = Array.isArray(body.points) ? body.points : [];
    // فاضي من غير backfill معلّق = مفيش كثيف، زي v161 بالظبط.
    // فاضي ومعلّق = rec فاضي شايل الحالة، عشان إعادة الجلب
    // الواحدة في الواجهة ما تضيعش مع الرد الفاضي
    if (!rawPoints.length && !backfill.pending) return null;
    const now = nowSec || Math.floor(Date.now() / 1000);
    const out = [];
    let partial = !!(meta.partial || body.truncated || meta.truncated ||
      (body.coverage && body.coverage.truncated));
    rawPoints.forEach(function (x) {
      if (!x || typeof x !== 'object') return;
      const t = recTsSec(x);
      if (!t || t > now + 120) return; // وقت مستقبلي = فاسد، يتسقط
      const price = x.price != null ? +x.price : (x.v != null ? +x.v : null);
      let state = typeof x.state === 'string' ? x.state.toLowerCase() : '';
      const gaps = +x.gaps || 0, nones = +x.nones || 0, partials = +x.partials || 0;
      if (gaps > 0 || partials > 0) partial = true;
      if (x.quality === 'partial') partial = true;
      if (x.saturated && x.quality !== 'exact') partial = true;
      if (price != null && isFinite(price) && price > 0) {
        // v159: price إغلاق الباكيت، وopen/low/high/openAt/
        // closeAt أسعار وأوقات حقيقية جوه الباكيت — بتتحفظ
        // زي ما هي (خصوصًا أول باكيت: أساس النسبة الاحتياطي
        // وشمعته بيتبنوا على open/openAt مش على الإغلاق).
        // قيمة فاسدة/مستقبلية بتتسقط لوحدها، مش النقطة كلها
        const pt = { t: t, v: price, rec: 1,
          partial: (x.quality === 'partial' || gaps > 0 || partials > 0) ? 1 : 0 };
        const bOpen = +x.open, bLow = +x.low, bHigh = +x.high;
        if (isFinite(bOpen) && bOpen > 0) pt.open = bOpen;
        if (isFinite(bLow) && bLow > 0) pt.low = bLow;
        if (isFinite(bHigh) && bHigh > 0) pt.high = bHigh;
        const openAt = recTsSec({ t: x.openAt });
        const closeAt = recTsSec({ t: x.closeAt });
        if (openAt && openAt <= now + 120) pt.openAt = openAt;
        if (closeAt && closeAt <= now + 120) pt.closeAt = closeAt;
        out.push(pt);
        return;
      }
      if (price != null && !(price > 0)) {
        // price:0/سالب مش إثبات غياب: قطع gap جزئي بصراحة
        partial = true;
        out.push({ t: t, v: null, brk: 1, state: 'gap', rec: 1 });
        return;
      }
      // price:null — none مؤكد بس لو nones>0 ومفيش gaps، وإلا gap
      if (state !== 'gap' && state !== 'none') state = (nones > 0 && gaps === 0) ? 'none' : 'gap';
      if (state === 'gap') partial = true;
      out.push({ t: t, v: null, brk: 1, state: state, rec: 1 });
    });
    if (!out.length && !backfill.pending) return null;
    out.sort(function (a, b) { return a.t - b.t; });
    // نفس الثانية: القطع يكسب السعر (الغياب المؤكد أحدث معرفة)
    const dedup = [];
    out.forEach(function (p) {
      const last = dedup[dedup.length - 1];
      if (last && last.t === p.t) { if (p.brk && !last.brk) dedup[dedup.length - 1] = p; return; }
      dedup.push(p);
    });
    const cov = body.coverage && typeof body.coverage === 'object' ? body.coverage : {};
    if ((+cov.gaps || 0) > 0 || (+cov.partials || 0) > 0) partial = true;
    if (typeof cov.ratio === 'number' && cov.ratio < 0.999) partial = true;
    const asOf = recTsSec({ t: meta.asOf != null ? meta.asOf : meta.lastObservedAt });
    const since = recTsSec({ t: meta.since });
    const markets = Array.isArray(meta.markets)
      ? meta.markets.filter(function (m) { return m === 'all' || CHART_MARKETS.indexOf(m) >= 0; })
      : [];
    // طرفا النافذة الخام من coverage: سعر موجب ووقت سليم
    // مش مستقبلي، والافتتاح قبل الإغلاق أو معاه. changePct
    // بتتاخد من السيرفر بس لو متسقة مع الطرفين (تقريب
    // السيرفر 4 خانات)؛ لو ناقصة/متناقضة بتتحسب من
    // الطرفين نفسهم، ولو طرف ناقص النسبة null بصراحة —
    // عمرها ما تبقى صفر مفبرك
    const winEnd = function (e) {
      if (!e || typeof e !== 'object') return null;
      const et = recTsSec(e), ep = +e.price;
      if (!et || et > now + 120 || !isFinite(ep) || !(ep > 0)) return null;
      return { t: et, price: ep };
    };
    let windowOpen = winEnd(cov.windowOpen);
    let windowClose = winEnd(cov.windowClose);
    if (windowOpen && windowClose && windowOpen.t > windowClose.t) {
      windowOpen = null; windowClose = null;
    }
    let changePct = null;
    if (windowOpen && windowClose) {
      const rawPct = (windowClose.price - windowOpen.price) /
        windowOpen.price * 100;
      const srvPct = cov.changePct != null ? +cov.changePct : null;
      changePct = (srvPct != null && isFinite(srvPct) &&
        Math.abs(srvPct - rawPct) <= 0.01) ? srvPct : rawPct;
    }
    const bucketSec = Math.floor(+body.bucketSec);
    return {
      points: dedup,
      priced: dedup.filter(function (p) { return p.v > 0; }).length,
      breaks: dedup.filter(function (p) { return p.brk; }).length,
      // backfill معلّق = التاريخ لسه ناقص بصراحة (partial)
      partial: (partial || backfill.pending) ? 1 : 0,
      stale: (meta.stale || (asOf && now - asOf > 600)) ? 1 : 0,
      asOf: asOf, since: since, markets: markets,
      truncated: (body.truncated || meta.truncated || cov.truncated) ? 1 : 0,
      windowOpen: windowOpen, windowClose: windowClose,
      changePct: changePct,
      backfill: backfill,
      range: typeof body.range === 'string' && body.range
        ? body.range.toUpperCase() : null,
      bucketSec: isFinite(bucketSec) && bucketSec > 0 ? bucketSec : null
    };
  }
  /* دمج لقطات قديمة + كثيف + حي. الأولوية عند نفس الثانية:
     حي > كثيف (سعر أو قطع) > لقطة. سعر قديم جوه span none
     (بين علامة none والسعر الكثيف اللي بعدها) بيتمسح لأنه
     بيكذّب الغياب المؤكد؛ جوه gap بيبقى لأنه لقطة حقيقية. */
  function mergeFloorPoints(oldPts, recPts, live) {
    const breaks = (recPts || []).filter(function (p) { return p.brk; });
    const inNoneSpan = function (t) {
      let state = null;
      for (let i = 0; i < (recPts || []).length; i++) {
        const p = recPts[i];
        if (p.t > t) break;
        if (p.brk) state = p.state;
        else if (p.t < t) state = null;
      }
      return state === 'none';
    };
    const byT = {};
    const put = function (p, prio) {
      if (!p || !isFinite(p.t)) return;
      const cur = byT[p.t];
      if (!cur || prio >= cur.prio) byT[p.t] = { p: p, prio: prio };
    };
    (oldPts || []).forEach(function (p) {
      if (p && p.v > 0 && breaks.length && inNoneSpan(p.t)) return;
      put(p, 1);
    });
    (recPts || []).forEach(function (p) { put(p, 2); });
    if (live && live.v > 0) put(live, 3);
    return Object.keys(byT).map(function (k) { return byT[k].p; })
      .sort(function (a, b) { return a.t - b.t; });
  }
  /* ---------- v159: مبيعات حية في salesRows ----------
     ملفات sales/<gift>.json واقفة من 26 ديسمبر، فتاب المبيعات
     كان بيعرض قديم كأنه أحدث حاجة. الترتيب دلوقتي (blocker 1):
     الأول POST /api/sales {collection, model, limit:200} —
     السيرفر بيدمج tape الحي + المسجّلة لكل مجموعة/موديل ويرجع
     coverage صادقة — وصفوفه بتندمج فوق ملف المبيعات المحلي
     (عمق أقدم من صفحة الـ200) من غير تكرار، وصف /api/sales
     يكسب عند التطابق (slug/رقم+وقت+سعر متقرب+سوق موحّد).
     فشل /api/sales (سيرفر قديم/معطّل/شبكة) = fallback لدمج
     POST /api/tape {collection, limit:100} فوق الملف زي قبل
     كده بالظبط. فشل الاتنين = صفوف الملف بس، موسومة بوقت
     أحدث عملية فيها وبإن الحي مش متاح — عمرها ما تتلبس حية.
     برّه تيليجرام (مفيش initData) مفيش نداء أصلًا ونفس الوسم.
     كاش 15 ثانية للنجاح و30 للفشل + دمج طلبات متزامنة،
     /api/sales لكل مجموعة+موديل وtape لكل مجموعة. */
  const TAPE_SALES_CACHE = {};
  const SALES_API_CACHE = {};
  function tapeMarketKey(m) {
    m = String(m || '').toLowerCase();
    if (m === 'telegram') return 'tg';
    if (m === 'getgems' || m === 'on-chain' || m === 'onchain') return 'onchain';
    return m;
  }
  function tapeSaleRow(x, colName) {
    if (!x || typeof x !== 'object' || !(+x.price > 0)) return null;
    if (colName && norm(x.col || x.collection || '') !== norm(colName)) return null;
    let ts = +(x.soldAt != null ? x.soldAt : x.ts);
    if (!isFinite(ts) || ts <= 0) return null;
    if (ts > 1e12) ts = Math.floor(ts / 1000);
    ts = Math.floor(ts);
    if (ts > Math.floor(Date.now() / 1000) + 120) return null;
    let num = x.num;
    if (num == null && x.slug) {
      const tail = String(x.slug).split('-').pop();
      if (/^\d+$/.test(tail)) num = +tail;
    }
    const row = [ts, +x.price, tapeMarketKey(x.market),
      num == null ? null : +num, x.model || '', x.backdrop || '',
      x.symbol || '', x.slug || ''];
    // /api/sales بيوسم src: tape|recorded؛ /api/tape صفوفه حية
    // وsrc بتاعها see-ws لو جاية من الـWS union
    row.src = typeof x.src === 'string' && x.src ? x.src : 'tape';
    row.tape = row.src === 'recorded' ? 0 : 1;
    row.seenAt = recTsSec({ t: x.seenAt });
    return row;
  }
  function saleRowKeys(r) {
    const pk = (Math.round(r[1] * 1000) / 1000).toFixed(3);
    const mk = tapeMarketKey(r[2]), ks = [];
    if (r[7]) ks.push('slug|' + norm(r[7]) + '|' + r[0] + '|' + pk + '|' + mk);
    if (r[3] != null) ks.push('num|' + r[3] + '|' + r[0] + '|' + pk + '|' + mk);
    if (!ks.length) ks.push('x|' + norm(r[4] || '') + '|' + r[0] + '|' + pk + '|' + mk);
    return ks;
  }
  function mergeSaleRows(fileRows, liveRows) {
    const seen = {}, out = [], liveAdded = [];
    const add = function (r, isLive) {
      if (!r || !(r[1] > 0) || !(r[0] > 0)) return;
      const ks = saleRowKeys(r);
      for (let i = 0; i < ks.length; i++) if (seen[ks[i]]) return;
      if (!isLive) {
        // مراية see-WS: نفس slug+سوق+سعر ووقت في حدود 120 ثانية
        // من صف حي see-ws = نفس العملية مختومة بفرق ثواني (نفس
        // قاعدة السيرفر)، مش عملية تانية
        for (let i = 0; i < liveAdded.length; i++) {
          const o = liveAdded[i];
          if (o.src === 'see-ws' && r[7] && norm(o[7]) === norm(r[7]) &&
              tapeMarketKey(o[2]) === tapeMarketKey(r[2]) &&
              Math.round(o[1] * 1000) === Math.round(r[1] * 1000) &&
              Math.abs(o[0] - r[0]) <= 120) return;
        }
      }
      ks.forEach(function (k) { seen[k] = 1; });
      out.push(r);
      if (isLive) liveAdded.push(r);
    };
    (liveRows || []).forEach(function (r) { add(r, 1); }); // الحي الأول: بيكسب التطابق
    (fileRows || []).forEach(function (r) { add(r, 0); });
    out.sort(function (a, b) { return b[0] - a[0] || (b.seenAt || 0) - (a.seenAt || 0); });
    return out;
  }
  function liveSalesPost(path, body) {
    const cfg = window.CONFIG || {};
    const initData = window.Telegram && Telegram.WebApp && Telegram.WebApp.initData;
    if (!cfg.API_URL || !initData) return Promise.resolve(null);
    body.initData = initData;
    const url = String(cfg.API_URL).replace(/\/$/, '') + path;
    const opts = { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body) };
    if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) opts.signal = AbortSignal.timeout(8000);
    return fetch(url, opts).then(function (r) { return r.json(); })
      .then(function (j) {
        return j && j.ok && Array.isArray(j.sales) ? j : null;
      }).catch(function () { return null; });
  }
  function cachedLiveSales(cache, key, path, body) {
    const cfg = window.CONFIG || {};
    const initData = window.Telegram && Telegram.WebApp && Telegram.WebApp.initData;
    if (!cfg.API_URL || !initData) return Promise.resolve(null); // برّه تيليجرام: من غير كاش سلبي
    const c = cache[key];
    const nowMs = Date.now();
    if (c && c.p) return c.p;
    if (c && nowMs - c.at < (c.data ? 15000 : 30000)) return Promise.resolve(c.data);
    const p = liveSalesPost(path, body).then(function (data) {
      cache[key] = { at: Date.now(), data: data, p: null };
      return data;
    });
    cache[key] = { at: nowMs, data: c ? c.data : null, p: p };
    return p;
  }
  // الأساسي: /api/sales بمجموعة+موديل، صفحة 200 (سقف السيرفر)
  function salesApiFetch(colName, model) {
    return cachedLiveSales(SALES_API_CACHE,
      norm(colName) + '|' + norm(model || ''), '/api/sales',
      { collection: colName, model: model || '', limit: 200 });
  }
  // الـfallback: /api/tape بمجموعة بس، صفحة 100 (سقف السيرفر)
  function tapeSalesFetch(colName) {
    return cachedLiveSales(TAPE_SALES_CACHE, norm(colName), '/api/tape',
      { collection: colName, limit: 100 });
  }
  function salesPoints(sj, market, model) {
    return sj.s.filter(function (x) { return x[1] > 0 && (market === 'all' || mkey(x[2]) === market) && (!model || x[4] === model); })
      .map(function (x) { return { t: x[0], v: x[1] }; }).sort(function (a, b) { return a.t - b.t; });
  }
  function volumeStats(rows) {
    const now = Math.floor(Date.now() / 1000), W = { d1: 86400, d7: 604800, d30: 2592000 }, out = {};
    Object.keys(W).concat(['all']).forEach(function (k) {
      const r = k === 'all' ? rows : rows.filter(function (x) { return x[0] >= now - W[k]; });
      const vol = r.reduce(function (a, x) { return a + x[1]; }, 0);
      out[k] = { n: r.length, vol: vol, avg: r.length ? vol / r.length : 0,
                 hi: r.length ? Math.max.apply(null, r.map(function (x) { return x[1]; })) : 0,
                 lo: r.length ? Math.min.apply(null, r.map(function (x) { return x[1]; })) : 0 };
    });
    const by = {};
    rows.forEach(function (x) { const m = mkey(x[2]) || '?'; (by[m] || (by[m] = { n: 0, vol: 0 })); by[m].n++; by[m].vol += x[1]; });
    out.by = by;
    return out;
  }
  function findRate(j) {
    const cand = [j, j && j.rates, j && j.rate, j && j.fx, j && j.gram, j && j.meta, j && j.data && j.data.rates];
    const keys = ['usd', 'USD', 'gram_usd', 'gram_usd_rate', 'rate_usd', 'usd_rate'];
    for (let i = 0; i < cand.length; i++) {
      if (!isObj(cand[i])) continue;
      for (let k = 0; k < keys.length; k++) {
        const n = num(cand[i][keys[k]]);
        if (n != null && n > 0.01 && n < 1000) return n;
      }
    }
    return null;
  }
  async function firstJSON(urls) {
    const errs = [];
    for (let i = 0; i < urls.length; i++) {
      try {
        const r = await fetch(urls[i]);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return { json: await r.json(), url: urls[i] };
      } catch (e) { errs.push((e && e.message ? e.message : 'fetch failed') + ' (' + hostOf(urls[i]) + ')'); }
    }
    throw new Error(errs.join(' · ') || 'no source');
  }
  // تعقيم خريطة أسعار (markets/mfl): بنحتفظ بس بالمداخل الـobject اللي سعرها p رقم > 0
  // (وبنطبّع p لرقم)، عشان مدخل null/مشوّه من المصدر ميوقعش models() ولا عرض الأسواق.
  // مفيش مدخل صالح = undefined (نفس معنى «مفيش أسواق» عند المستهلكين)
  function cleanPriceMap(src) {
    if (!isObj(src)) return undefined;
    const out = {};
    Object.keys(src).forEach(function (k) {
      const e = src[k], p = isObj(e) ? num(e.p) : null;
      if (p > 0) out[k] = Object.assign({}, e, { p: p });
    });
    return Object.keys(out).length ? out : undefined;
  }
  // دمج أسعار الأسواق: السعر المعروض = أقل فلور بين الأسواق، وكل سوق بسعره
  function applyMarkets(gifts, fl) {
    if (!isObj(fl) || !isObj(fl.collections)) return null;
    const idx = {};
    Object.keys(fl.collections).forEach(function (k) { idx[norm(k)] = fl.collections[k]; });
    let hit = 0;
    gifts.forEach(function (g) {
      const e = idx[norm(g.official)] || idx[norm(g.name)] || idx[norm(g.id)];
      if (!e || !(e.floor > 0)) return;
      hit++;
      // v145: فلور حي أحدث من لقطة floors.json ما يتمسحش بتحديث خلفي للقطة
      if (g.floorLive && g.floorAt && g.floorAt > (payloadAtMs(fl) || 0)) { g.mfl = cleanPriceMap(e.models) || g.mfl || {}; return; }
      g.fragFloor = g.floor;           // فلور Fragment من TG Gifts (للمقارنة)
      g.floor = e.floor; g.best = e.market; g.markets = cleanPriceMap(e.markets); g.mfl = cleanPriceMap(e.models) || {};
      g.floorLive = 0; g.floorPartial = 0;
      // تغيّر 24 ساعة من لقطاتنا نحن (نفس مصدر السعر) لو متاح، وإلا بنسيب تغيّر TG Gifts اليومي
      if (e.p24 > 0) { g.change = Math.round((g.floor - e.p24) / e.p24 * 10000) / 100; g.chg24 = true; }
    });
    return { updated: fl.updated, hit: hit, total: Object.keys(fl.collections).length };
  }
  function snapIds() { // نحافظ على نفس الـid القديم (المفضلة) لو عندنا لقطة محلية
    const ids = {}, sn = gSnapReadAny();
    if (sn) sn.gifts.forEach(function (g) { if (g && g.id) ids[norm(g.official || g.name)] = g.id; });
    return ids;
  }
  // مجموعة عندنا في floors.json وغائبة عن TG Gifts (هدية جديدة لسه): تدخل القايمة حتى لو
  // floor:null (مفيش عروض بعد — null صراحة مش 0)، بنفس شكل عناصر القايمة
  function mergeOwn(gifts, fl, names) {
    if (!Array.isArray(gifts) || !isObj(fl) || !isObj(fl.collections)) return 0;
    const have = {};
    gifts.forEach(function (g) { if (!g) return; have[norm(g.official)] = 1; have[norm(g.name)] = 1; have[norm(g.id)] = 1; });
    const ids = snapIds();
    let added = 0;
    Object.keys(fl.collections).forEach(function (k) {
      const e = fl.collections[k], nk = norm(k);
      if (!nk || have[nk] || !isObj(e)) return;
      const name = (names && names[nk]) || k;
      const f = num(e.floor);
      gifts.push({ id: ids[nk] || nk, name: name, official: name, floor: f > 0 ? f : null, change: 0, sales: null, points: [],
        markets: cleanPriceMap(e.markets), mfl: cleanPriceMap(e.models) || {},
        best: typeof e.market === 'string' ? e.market : undefined, merged: true });
      have[nk] = 1; added++;
    });
    return added;
  }
  // احتياطي: لو TG Gifts وقع، نبني قايمة الهدايا من بياناتنا نحن (floors.json) بدل التجريبي
  function ownGifts(fl) {
    if (!isObj(fl) || !isObj(fl.collections)) return [];
    const ids = snapIds();
    const nm = {}; OFFICIAL.forEach(function (n) { nm[norm(n)] = n; });
    const out = [], seen = {};
    Object.keys(fl.collections).forEach(function (k) {
      const e = fl.collections[k], nk = norm(k);
      if (!nk || seen[nk] || !isObj(e)) return;
      seen[nk] = 1;
      const name = nm[nk] || k;
      const f = num(e.floor);
      if (f > 0) { out.push({ id: ids[nk] || nk, name: name, floor: f, change: 0, sales: null, points: [] }); return; }
      // بلا عروض: تظهر بـfloor:null (applyMarkets بيتخطى null، فبنحمل markets/mfl هنا)
      out.push({ id: ids[nk] || nk, name: name, official: name, floor: null, change: 0, sales: null, points: [],
        markets: cleanPriceMap(e.markets), mfl: cleanPriceMap(e.models) || {},
        best: typeof e.market === 'string' ? e.market : undefined, merged: true });
    });
    return out;
  }
  function gSnapReadAny() { // لقطة الهدايا بأي عمر (للـids فقط) — الجديدة أولاً ثم القديمة v1
    const keys = [GSNAP_KEY, GSNAP_KEY_OLD];
    for (let i = 0; i < keys.length; i++) {
      try { const s = JSON.parse(localStorage.getItem(keys[i]) || 'null'); if (s && Array.isArray(s.gifts)) return s; } catch (e) {}
    }
    return null;
  }
  async function loadLive() {
    let f = null, gifts = [], own = null;
    try {
      f = await firstJSON(FLOOR_URLS);
      gifts = buildGifts(extractCollections(f.json));
      if (!gifts.length) throw new Error('Unexpected data format (' + hostOf(f.url) + ')');
    } catch (e1) {
      own = await dataGet('floors.json');
      gifts = ownGifts(own);
      if (!gifts.length) throw e1; // لا مصدر خارجي ولا بياناتنا: التجريبي
      f = { json: null, url: 'arbton-data' };
    }
    const res = await Promise.all([
      firstJSON(MODEL_URLS).then(function (x) { return extractModels(x.json); }).catch(function () { return {}; }),
      fetch(RATE_URL).then(function (x) { return x.json(); }).then(findRate).catch(function () { return null; }),
      firstJSON(NAME_URLS).then(function (x) { return nameMap(x.json); }).catch(function () { return {}; }),
      dataGet('floors.json')
    ]);
    // الاسم الرسمي (زي "Plush Pepe") هو اللي بيتبني عليه مسار الصور في cdn.changes.tg
    const names = {};
    OFFICIAL.forEach(function (n) { names[norm(n)] = n; });
    Object.keys(res[2]).forEach(function (k) { names[k] = res[2][k]; });
    gifts.forEach(function (g) {
      const hit = names[norm(g.name)] || names[norm(g.id)];
      g.official = hit || g.name;
      if (hit) g.name = hit; // يعرض الاسم الرسمي (Plush Pepe) بدل الجمع (Plush Pepes)
    });
    const mk = applyMarkets(gifts, res[3]);
    mergeOwn(gifts, res[3], names); // مجموعاتنا الغائبة عن TG (ولو TG واقع، ownGifts ضافها أصلًا فده بلا أثر)
    return { gifts: gifts, models: res[0], rate: res[1], source: hostOf(f.url), mk: mk };
  }

  // ---------- Demo (احتياطي فقط) ----------
  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    let s = seed >>> 0;
    return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  }
  const SEED = [
    ['Plush Pepe', 6936, 4300], ['Heart Locket', 1539, 6400], ['Durov\'s Cap', 1220, 5200], ['Precious Peach', 980, 7100],
    ['Heroic Helmet', 860, 6800], ['Astral Shard', 790, 9000], ['Mini Oscar', 640, 8800], ['Perfume Bottle', 560, 9300],
    ['Vintage Cigar', 470, 10500], ['Swiss Watch', 455, 11200], ['Signet Ring', 420, 11800], ['Eternal Rose', 330, 15000],
    ['Neko Helmet', 310, 14200], ['Loot Bag', 295, 16000], ['Top Hat', 240, 18500], ['Diamond Ring', 215, 20000]
  ];
  const MODEL_NAMES = ['Aurora', 'Stripes', 'Midas', 'Frost', 'Ember', 'Jade', 'Onyx', 'Coral', 'Nova', 'Velvet', 'Mocha', 'Cobalt'];
  const RARITY = [0.5, 1, 1.5, 2, 3, 5, 8, 12];
  const day = Math.floor(Date.now() / 864e5);
  function dChange(key) {
    const r = rng(hash(key + day));
    if (r() < 0.2) return 0;
    return Math.round((r() - 0.45) * 1000) / 100;
  }
  const DEMO_LIST = SEED.map(function (s) {
    return { id: 'g' + hash(s[0]).toString(36), name: s[0], floor: s[1], supply: s[2], maxSupply: Math.round(s[2] * 1.12), change: dChange(s[0]) };
  });
  function demoModels(gid) {
    const g = DEMO_LIST.find(function (x) { return x.id === gid; });
    if (!g) return Promise.resolve([]);
    const r = rng(hash(g.id));
    return Promise.resolve(RARITY.map(function (ra, i) {
      const name = MODEL_NAMES[(i + Math.floor(r() * 4)) % MODEL_NAMES.length] + (i > 3 ? ' ' + (i - 2) : '');
      return { name: name, rarity: ra, floor: Math.round(g.floor * (0.8 + 0.6 / Math.max(ra, 0.5)) * 100) / 100, change: dChange(g.id + name) };
    }));
  }
  const GTF = { '1d': 86400, '1w': 604800, '1M': 2592000 };
  function demoChart(gid, model, tf, floor) {
    const step = GTF[tf] || 86400, n = 120;
    const r = rng(hash(gid + (model || '') + tf));
    let p = floor * (0.85 + r() * 0.3);
    const end = Math.floor(Date.now() / 1000 / step) * step, out = [];
    for (let i = n - 1; i >= 0; i--) {
      const o = p, c = o * (1 + (r() - 0.5) * 0.04);
      out.push({ time: end - i * step, open: o, high: Math.max(o, c) * (1 + r() * 0.01), low: Math.min(o, c) * (1 - r() * 0.01), close: c });
      p = c;
    }
    const k = floor / out[out.length - 1].close;
    out.forEach(function (x) { x.open *= k; x.high *= k; x.low *= k; x.close *= k; });
    return Promise.resolve(out);
  }

  // صور مؤقتة: مربع متدرج بحرف الاسم (الصور الحقيقية في خطوة لاحقة)
  function placeholder(name) {
    const h = hash(name) % 360;
    const m = name.match(/[A-Za-z؀-ۿЀ-ӿ]/);
    const ch = (m ? m[0] : '?').toUpperCase();
    const svg = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>" +
      "<stop offset='0' stop-color='hsl(" + h + ",70%,60%)'/><stop offset='1' stop-color='hsl(" + ((h + 50) % 360) + ",70%,35%)'/></linearGradient></defs>" +
      "<rect width='100' height='100' rx='24' fill='url(#g)'/><text x='50' y='65' font-size='46' text-anchor='middle' fill='white' font-family='sans-serif' font-weight='700'>" + ch + "</text></svg>";
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  }

  // لقطة محلية لقائمة الهدايا الجاهزة: الفتح المتكرر يعرض آخر نسخة فورًا والتحديث بيحصل في الخلفية
  // v2 (v133): لقطة v1 اتبنت قبل دمج المجموعات الغائبة عن TG (Creamy Bowl)، ولو عمرها <24 ساعة
  // كانت هتخفي المدموجة أول جلسة لأن التحديث الخلفي بيحدّث التخزين مش الشاشة. رفع المفتاح
  // بيجبر أول فتح بعد التحديث على تحميل حي شامل المدموجة (بنخسر الفتح الفوري مرة واحدة بس)،
  // والمفتاح القديم بيضل يتيم صغير وبيتقرأ للـids فقط (gSnapReadAny) عشان المفضلة متضيعش
  // v3 (v134): لقطة v2 شايلة t0 غلط لـCreamy Bowl (247,502 بدل 250,000) ومن غير seeU،
  // وكانت هتخلي صف المحروق في About صفر أول جلسة رغم إن الكارت بيتصلّح بالبذرة والجلب
  // الطازج. رفع المفتاح بيجبر أول فتح بعد التحديث على تحميل حي (بنخسر الفتح الفوري مرة
  // واحدة)، والمفتاح القديم v2 بيضل يتقرأ للـids فقط (gSnapReadAny) عشان المفضلة متضيعش
  const GSNAP_KEY = 'arbton_gifts_v3', GSNAP_KEY_OLD = 'arbton_gifts_v2', GSNAP_MAX_AGE = 24 * 3600 * 1000;
  function gSnapRead() {
    try {
      const s = JSON.parse(localStorage.getItem(GSNAP_KEY) || 'null');
      if (s && s.t && Date.now() - s.t < GSNAP_MAX_AGE && Array.isArray(s.gifts) && s.gifts.length) return s;
    } catch (e) {}
    return null;
  }
  function gSnapWrite(L) {
    try {
      const s = JSON.stringify({ t: Date.now(), gifts: L.gifts, models: L.models, rate: L.rate, mk: L.mk, source: L.source });
      if (s.length < 1500000) localStorage.setItem(GSNAP_KEY, s);
    } catch (e) {}
  }
  function applySeeData(L, sj) {
    try { // see.tg: المعروض/الإجمالي + تغير 7/30 يوم لكل مجموعة (ملف صغير بيتحدث كل 3 ساعات)
      if (!sj || !isObj(sj.cols) || !Array.isArray(L.gifts)) return;
      L.gifts.forEach(function (g) {
        const c = sj.cols[norm(g.official || g.name)]; if (!isObj(c)) return;
        // t0 الفعّال = الأكبر بين المصدر وبذرة العرض الأصلي (SUPPLY_SEED) — المصدر المتصلّح يكسب لوحده
        g.issued = c.i; g.total = c.t; g.t0 = Math.max(+c.t0 || 0, supplySeedOf(g.official || g.name)) || c.t0;
        g.c7 = c.c7; g.c30 = c.c30; g.seeF = c.f; g.seeMk = c.mk; g.seeU = sj.u;
        if (g.floor == null && c.f > 0) g.floor = c.f;
      });
      // مجموعة في see وغائبة عن TG وfloors.json: تدخل القايمة بس لو اسمها الرسمي معروف
      // (OFFICIAL/CRAFT) — مفاتيح see مجرد norm، فالمجهولة بنتخطاها بدل عرض اسم مشوّه
      const known = {};
      OFFICIAL.forEach(function (n) { known[norm(n)] = n; });
      Object.keys(CRAFT).forEach(function (n) { known[norm(n)] = n; });
      const have = {};
      L.gifts.forEach(function (g) { if (!g) return; have[norm(g.official)] = 1; have[norm(g.name)] = 1; have[norm(g.id)] = 1; });
      const ids = snapIds();
      Object.keys(sj.cols).forEach(function (k) {
        const c = sj.cols[k], nk = norm(k), name = known[nk];
        if (!name || have[nk] || !isObj(c)) return;
        const f = num(c.f);
        L.gifts.push({ id: ids[nk] || nk, name: name, official: name, floor: f > 0 ? f : null, change: 0, sales: null, points: [],
          markets: undefined, mfl: {}, best: undefined, merged: true,
          issued: c.i, total: c.t, t0: Math.max(+c.t0 || 0, supplySeedOf(name)) || c.t0,
          c7: c.c7, c30: c.c30, seeF: c.f, seeMk: c.mk, seeU: sj.u });
        have[nk] = 1;
      });
    } catch (e) {}
  }
  async function gApplySee(L) {
    const sj = await dataGet('see.json').catch(function () { return null; });
    applySeeData(L, sj);
  }
  /* v145: تحديث خلفي وصل (floors/see) والقائمة معروضة أصلًا: ادمجه في نفس
     الكائنات المعروضة قبل تبليغ الواجهة، بدل ما يفضل في الكاش بس. */
  function applyFreshData(path, d) {
    if (!d || typeof G === 'undefined' || !Array.isArray(G._list) || !G._list.length) return;
    if (path === 'floors.json') {
      const mk = applyMarkets(G._list, d);
      mergeOwn(G._list, d, {});
      if (mk) G.mk = mk;
    } else if (path === 'see.json') {
      applySeeData({ gifts: G._list }, d);
    }
  }
  async function gFresh() {
    const L = await loadLive();
    G._live = L; G.mode = 'live'; G.demo = false; G.err = null; G.source = L.source; G.hasSupply = false;
    if (L.rate) { G.tonUsd = L.rate; G.rateSrc = 'Baltic Assets'; }
    G.mk = L.mk;
    G._list = L.gifts;
    await gApplySee(L);
    gSnapWrite(L);
    // v145: القائمة الطازجة بتبلّغ الواجهة (كانت بتحدّث التخزين بس والشاشة تفضل قديمة)
    emitData('gifts', G._list, { fetchedAt: Date.now(), payloadAt: payloadAtMs(L.mk), stale: false });
    return G._list;
  }
  function gFromSnap(s) {
    G._live = { gifts: s.gifts, models: s.models, rate: s.rate, source: s.source, mk: s.mk };
    G.mode = 'live'; G.demo = false; G.err = null; G.source = s.source; G.hasSupply = false;
    if (s.rate) { G.tonUsd = s.rate; G.rateSrc = 'Baltic Assets'; }
    G.mk = s.mk;
    G._list = s.gifts;
    return G._list;
  }

  const G = {
    mode: 'demo', demo: true, err: null, source: '', hasSupply: true,
    tonUsd: 3, rateSrc: '', img: placeholder, _list: null, _live: null, mk: null, marketLabel: MARKET_LABEL,
    list: async function () {
      if (G._list) return G._list;
      const snap = gSnapRead();
      if (snap) { // عرض فوري من اللقطة المحلية + تحديث خلفي
        const out = gFromSnap(snap);
        gFresh().catch(function () {});
        return out;
      }
      try {
        return await gFresh();
      } catch (e) {
        G.mode = 'demo'; G.demo = true; G.hasSupply = true; G.source = '';
        G.err = String(e && e.message ? e.message : e);
        G._list = DEMO_LIST;
      }
      return G._list;
    },
    reset: function () { G._list = null; },
    // روابط الصور المحتملة بالترتيب (لو الأولى فشلت يجرب اللي بعدها، وبعدين المربع الملوّن)
    imgs: function (g, model) {
      const base = CDN_MODELS + encodeURIComponent(g.official || g.name) + '/png/';
      let urls;
      if (model) urls = [base + encodeURIComponent(model) + '.png'];
      else {
        urls = [base + 'Original.png'];
        const ms = G._live && G._live.models ? G._live.models[g.id] : null;
        if (ms && ms.length) urls.push(base + encodeURIComponent(ms[0].name) + '.png');
      }
      // المصغّرة أولاً، وبعدها الأصلية (لو الخدمة وقعت)
      return urls.map(function (u) { return thumb(u, 160); }).concat(urls);
    },
    // أسماء النماذج من Gift Changes (بدون أسعار): API أولاً ثم ملف models.json في الـ CDN
    modelNames: function (gid) {
      G._mn = G._mn || {};
      if (G._mn[gid]) return G._mn[gid];
      const g = (G._list || []).find(function (x) { return x.id === gid; });
      if (!g) return Promise.resolve([]);
      const nm = g.official || g.name;
      G._mn[gid] = firstJSON([API + '/models/' + encodeURIComponent(nm), CDN_MODELS + encodeURIComponent(nm) + '/models.json'])
        .then(function (x) {
          return (Array.isArray(x.json) ? x.json : []).map(function (m) {
            return { name: m.name || m.telegramName, rarity: num(m.rarityPermille != null ? m.rarityPermille : m.rarity) };
          }).filter(function (m) { return m.name; });
        }).catch(function () { return []; });
      return G._mn[gid];
    },
    firstModelImg: function (gid) {
      const g = (G._list || []).find(function (x) { return x.id === gid; });
      if (!g) return Promise.resolve(null);
      return G.modelNames(gid).then(function (ms) { return ms.length ? G.imgs(g, ms[0].name)[0] : null; });
    },
    models: async function (gid) {
      if (G.mode === 'demo') return demoModels(gid);
      const g = (G._list || []).find(function (x) { return x.id === gid; });
      let arr = ((G._live.models || {})[gid] || []).map(function (m) {
        return { name: m.name, rarity: m.rarity, floor: m.floor, change: null, listings: m.listings };
      });
      if (!arr.length || (g && g.merged)) {
        // المدموجة (غائبة عن TG): أسماء Gift Changes بتندمج دايمًا حتى لو فيه نماذج مسعّرة،
        // عشان النماذج بلا عروض متختفيش. المسعّرة العادية زي ما هي (مفيش طلب إضافي)،
        // وmodelNames مكاشة لكل gid فالتكلفة طلب واحد لكل مجموعة مدموجة تُفتح.
        const ms = await G.modelNames(gid);
        if (!arr.length) {
          const seenM = {};
          arr = [];
          ms.forEach(function (m) {
            if (!m || !m.name || seenM[m.name]) return; // أسماء مكررة من المصدر متدخلش مرتين
            seenM[m.name] = 1;
            arr.push({ name: m.name, rarity: m.rarity, floor: null, change: null, listings: null });
          });
        } else {
          const haveM = {}; arr.forEach(function (m) { haveM[m.name] = m; });
          ms.forEach(function (m) {
            if (!m || !m.name) return;
            const x = haveM[m.name];
            if (!x) {
              const nm = { name: m.name, rarity: m.rarity, floor: null, change: null, listings: null };
              arr.push(nm);
              haveM[m.name] = nm; // عشان تكرار نفس الاسم في ms ميضيفوش تاني
            }
            else if (x.rarity == null && m.rarity != null) x.rarity = m.rarity;
          });
        }
      }
      // أسعار النماذج من عروض الأسواق (Gift Satellite): أقل عرض ظاهر لكل نموذج + سعره في كل سوق
      // (الخرائط بتتعقم عند الدمج، والحارس هنا احتياطي لأي mfl جاي من لقطة/مصدر تاني)
      const mfl = (g && isObj(g.mfl)) ? g.mfl : {};
      const seen = {};
      arr.forEach(function (m) {
        seen[m.name] = 1;
        const f = mfl[m.name], fp = isObj(f) ? num(f.p) : null;
        if (fp > 0) { m.floor = fp; m.best = f.m; m.mk = f.mk; m.live = true; }
      });
      Object.keys(mfl).forEach(function (n) {
        const f = mfl[n], fp = isObj(f) ? num(f.p) : null;
        if (!seen[n] && fp > 0) arr.push({ name: n, rarity: null, floor: fp, best: f.m, mk: f.mk, live: true, change: null, listings: null });
      });
      // تغيّر 24 ساعة لكل نموذج من لقطاتنا
      const h = g ? await G.hist(g) : null;
      if (h && h.md && h.t) {
        const now = Math.floor(Date.now() / 1000);
        arr.forEach(function (m) {
          const a2 = h.md[m.name]; if (!a2 || !(m.floor > 0)) return;
          for (let i = h.t.length - 1; i >= 0; i--) {
            if (h.t[i] <= now - 23 * 3600 && a2[i] > 0) { if (h.t[i] >= now - 40 * 3600) m.change = Math.round((m.floor - a2[i]) / a2[i] * 10000) / 100; break; }
          }
        });
      }
      // see.tg: أسعار النماذج الكاملة (أرخص عرض لكل نموذج من كل الأسواق) + الندرة + تغير 24س/7أيام
      // see/m طازج دايمًا (مش لقطة localStorage): فلور النماذج منه،
      // واللقطة القديمة كانت بتطلّع «—» أو أرقام غلط (2026-12-28)
      const smPath = g ? 'see/m/' + norm(g.official || g.name) + '.json' : null;
      const smKey = smPath + '|fresh5m|' + Math.floor(Date.now() / 300000);
      const sm = g ? await (dataCache[smKey] || (dataCache[smKey] = dataFetch(smPath, Math.floor(Date.now() / 1000)))) : null;
      if (sm && sm.m) {
        const idx = {}; arr.forEach(function (m) { idx[m.name] = m; });
        Object.keys(sm.m).forEach(function (n) {
          const x = sm.m[n]; let m = idx[n];
          if (!m) { m = { name: n, rarity: null, floor: null, change: null, listings: null }; arr.push(m); idx[n] = m; }
          if (x.t) { m.tier = x.t; m.rarity = null; } else if (m.rarity == null && x.r != null) m.rarity = x.r;
          m.c7 = x.c7; m.c30 = x.c30; m.actual = x.a;
          // see كامل وأحدث من floors.json الناقص/القديم: بيكسب دايمًا،
          // وmfl احتياطي بس لو see معندوش سعر للنموذج ده
          if (x.p > 0) { m.floor = x.p; m.best = x.m; m.mk = x.mk; m.live = true; m.src = 'see'; m.srcAt = sm.u || null; }
          if (m.change == null && x.c1 != null) m.change = x.c1;
        });
      }
      // الكرافت: فئة (Legendary/Epic/Rare/Uncommon) أو نسبة، زي Gift Charts
      const cr = g && CRAFT[g.official || g.name];
      if (cr) {
        const ix = {}; arr.forEach(function (m) { ix[m.name] = m; });
        Object.keys(cr).forEach(function (n) { if (!ix[n]) { ix[n] = { name: n, rarity: null, floor: null, change: null, listings: null }; arr.push(ix[n]); } });
        arr.forEach(function (m) { const c = cr[m.name]; if (c == null) return; if (typeof c === 'string') { m.tier = c; m.rarity = null; } else { m.rarity = c; } });
      }
      const sp = g && SNAP[g.official || g.name];
      if (sp) arr.forEach(function (m) { if (!(m.floor > 0) && sp[m.name] > 0) { m.floor = sp[m.name]; m.snap = true; } });
      const TR = { L: 0, E: 1, R: 2, U: 3 };
      const rk = function (m) { return m.tier ? TR[m.tier] - 10 : (m.rarity == null ? 1e9 : m.rarity); };
      arr.sort(function (a, b) { return rk(a) - rk(b) || (a.name < b.name ? -1 : 1); });
      return arr;
    },
    // فحص كل مصدر على حدة، ويعرض النتيجة في الإعدادات
    diagnose: async function () {
      try { await G.list(); } catch (e) {}
      const tests = [
        ['TG Gifts — floors', 'https://tggifts.com/data/floors-daily.json'],
        ['TG Gifts — models', MODEL_URLS[0]],
        ['Gift Satellite — floors.json (repo)', FLOORS_URL + '?d=' + Date.now()],
        ['Baltic Assets — rate', RATE_URL],
        ['Gift Changes — names', NAME_URLS[0]],
        ['Gift Changes — models/Plush Pepe', API + '/models/' + encodeURIComponent('Plush Pepe')],
        ['CDN — models.json', CDN_MODELS + encodeURIComponent('Algorithm Cup') + '/models.json']
      ];
      const out = await Promise.all(tests.map(async function (t) {
        try {
          const r = await fetch(t[1]);
          if (!r.ok) return [t[0], false, 'HTTP ' + r.status];
          const j = await r.json();
          return [t[0], true, Array.isArray(j) ? j.length + ' items' : Object.keys(j || {}).length + ' keys'];
        } catch (e) { return [t[0], false, String(e && e.message ? e.message : e)]; }
      }));
      const imgTests = [['Image — Original.png (Plush Pepe)', CDN_MODELS + 'Plush%20Pepe/png/Original.png'],
                        ['Image — Original.png (Algorithm Cup)', CDN_MODELS + 'Algorithm%20Cup/png/Original.png'],
                        ['Image — Red Menace.png (Plush Pepe)', CDN_MODELS + 'Plush%20Pepe/png/Red%20Menace.png']];
      const imgs = await Promise.all(imgTests.map(function (t) {
        return new Promise(function (res) {
          const im = new Image();
          im.onload = function () { res([t[0], true, im.naturalWidth + 'px']); };
          im.onerror = function () { res([t[0], false, 'failed to load']); };
          im.src = t[1] + '?d=' + Date.now();
        });
      }));
      // اختبار الرسوم المتحركة: مسارات محتملة جنب مسار الصور (png) لنفس الهدية
      const aniB = CDN_MODELS + 'Plush%20Pepe/';
      const aniTests = [['Animation — lottie/Original.json', aniB + 'lottie/Original.json'], ['Animation — lottie/Original.tgs', aniB + 'lottie/Original.tgs'], ['Animation — tgs/Original.tgs', aniB + 'tgs/Original.tgs'],
                        ['Animation — webm/Original.webm', aniB + 'webm/Original.webm'], ['Animation — gif/Original.gif', aniB + 'gif/Original.gif'], ['Animation — webp/Original.webp', aniB + 'webp/Original.webp']];
      const anis = await Promise.all(aniTests.map(async function (t) {
        try {
          const r = await fetch(t[1] + '?d=' + Date.now());
          if (!r.ok) return [t[0], false, 'HTTP ' + r.status];
          const b = await r.blob();
          return [t[0], true, 'HTTP 200 · ' + (r.headers.get('content-type') || b.type || '?') + ' · ' + Math.round(b.size / 1024) + ' KB'];
        } catch (e) { return [t[0], false, 'no access (' + String(e && e.message ? e.message : e).slice(0, 40) + ')']; }
      }));
      const first = (G._list && G._list[0]) ? G._list[0] : null;
      return out.concat(imgs).concat(anis).concat([['Active source', G.mode === 'live', G.mode + (G.source ? ' · ' + G.source : '') + (first ? ' · e.g. ' + first.id + ' → ' + (first.official || first.name) : '')]]);
    },
    thumb: thumb,
    // صور التصدير: أصلية عالية الجودة عبر wsrv (CORS آمن)
    exportImgs: function (g, model) {
      const base = CDN_MODELS + encodeURIComponent(g.official || g.name) + '/png/';
      let urls;
      if (model) urls = [base + encodeURIComponent(model) + '.png'];
      else {
        urls = [base + 'Original.png'];
        const ms = G._live && G._live.models ? G._live.models[g.id] : null;
        if (ms && ms.length) urls.push(base + encodeURIComponent(ms[0].name) + '.png');
      }
      return urls.map(function (u) { return thumb(u, 320, 'png'); });
    },
    // ---- شارت الهدايا الحقيقي: مبيعات فعلية + فلور الأسواق (لقطات كل 30 دقيقة) ----
    json: function (p) { return dataGet(p); },
    // v145: اشتراك في التحديثات الخلفية + ميتا اللقطة (وقتها/قديمة ولا لأ)
    onData: onData,
    dataMeta: function (p) { return dataMetaMap[p] || null; },
    // يتخطى اللقطة المحلية (localStorage) وكاش الجلسة، وbucket بالثانية عشان كاش HTTP/edge
    // بتاع الـ5 دقايق ميحبسش نسخة قديمة — ده مسار كارت Supply الطازج عند فتح الهدية
    jsonFresh: function (p) { return dataFetch(p, Math.floor(Date.now() / 1000)); },
    // بذرة العرض الأصلي للمجموعة (0 لو مش من الستة) — app.js بيحسب بيها t0 الفعّال وقت العرض
    supplySeed: function (g) { return supplySeedOf(g && (g.official || g.name)); },
    hist: function (g) { return dataGet('h/' + norm(g.official || g.name) + '.json'); },
    sales: function (g) { return dataGet('sales/' + norm(g.official || g.name) + '.json'); },
    // الفريمات زي المرجع: مدى زمني (24H…All) وكل مدى له حجم شمعة مناسب.
    // v154: النتيجة مصفوفة شموع وعليها meta صريحة للواجهة: أول تاريخ
    // متاح فعليًا (availableFrom)، آخر نقطة معروفة ووقتها، النقطة
    // الحية ووقتها وهل هي جزئية، والأسواق اللي ليها سلسلة فعلية.
    // availableFrom وlastAt عالميين (من السلسلة الكاملة قبل قصّ
    // المدى، وlastAt بيشمل النقطة الحية لو هي الأحدث) — مش من المدى
    // المعروض: مدى فاضي (آخر نقطة أقدم من نافذته) لازم يعرف آخر وقت
    // فعلي عشان يتعطّل ويتسمى بوقته، وpoints بس هي عدد المدى.
    // lastIsLive بيقول إن آخر نقطة معروفة حية حتى لو برّه المدى
    // المعروض، فالواجهة ما تسميهاش لقطة بالغلط.
    series: async function (g, o) {
      const r = CHART_RANGES[o.tf] || CHART_RANGES['1M'], now = Math.floor(Date.now() / 1000), from = r[0] ? now - r[0] : 0;
      const cut = pts => pts.filter(p => p.t >= from);
      const stepFor = pts => adaptiveStep(pts, r[1]);
      /* v159/v162 (مصطفى): نسبة التغيّر من أول نقطة مسعّرة
         معروضة فعلًا في المدى لآخر نقطة معروضة فيه، زي
         المنافس بالظبط (17.50→25.00 = +42.86% في 24H) — مش
         من أول سعر مستقر بعد سبايك بداية، ومش من
         coverage.windowOpen الواقف قبل المدى، ومش من open
         أول باكيت: الأساس هو أول نقطة في الخط نفسه.
         نقطة واحدة أو قطع منتهي = chg null والواجهة تقولها
         بصراحة من غير خط مسطح مزيف. peak/trough للإعلان. */
      const meta = { availableFrom: null, lastAt: null, lastIsLive: 0, liveAt: null, partial: 0, markets: ['all'], points: 0, mode: o.mode, market: o.market || 'all', model: o.model || '',
        tf: o.tf, from: from, windowSec: r[0], step: null, medianGap: 0, rawPoints: 0,
        chg: null, rawChg: null, base: null, baseAt: null, baseSkipped: 0,
        first: null, firstAt: null, last: null, peak: null, peakAt: null, trough: null, troughAt: null,
        extHigh: null, extHighAt: null, extLow: null, extLowAt: null,
        extSince: null, extSkipped: 0, extN: 0,
        recorder: 0, recPoints: 0, recBreaks: 0, recFrom: null, recAsOf: null,
        recPartial: 0, recStale: 0, recTruncated: 0, endBreak: 0, endState: null, breakAt: null,
        windowOpen: null, windowClose: null, changePct: null, chgSource: null,
        backfill: { pending: 0, status: null, retryAfterSec: null } };
      const finish = function (candles, step, breakGaps, rawPts) {
        const out = breakGaps ? withGaps(candles, step) : candles;
        const real = candles.filter(function (x) { return isFinite(x.close) && x.close > 0; });
        meta.points = real.length;
        meta.step = step;
        if (rawPts) {
          const priced = rawPts.filter(function (p) { return p && p.v > 0 && isFinite(p.v); });
          meta.rawPoints = priced.length;
          meta.medianGap = medianGap(priced);
          const b = chartBase(priced);
          if (b) {
            // v159: أول نقطة في المدى هي الأساس، من غير تخطي
            meta.chg = b.rawChg; meta.rawChg = b.rawChg;
            meta.base = b.first; meta.baseAt = b.firstAt; meta.baseSkipped = 0;
            meta.first = b.first; meta.firstAt = b.firstAt; meta.last = b.last;
            meta.peak = b.peak; meta.peakAt = b.peakAt;
            meta.trough = b.trough; meta.troughAt = b.troughAt;
            /* v165: أطراف مستقرّة لصفوف الأعلى/الأدنى في
               Overview: أقصى/أدنى إغلاق نقطة خام في المدى
               بعد تخطي طبعات الاكتشاف القيادية بعدد
               chartBase skipped نفسه (Creamy ‏1100 و28.56
               برّه، فالأعلى بيبقى القمة المستقرّة الحقيقية
               مش طبعة الاكتشاف). الإغلاق بس، مش open/high/
               low الباكيت: أول باكيت مستقر ممكن يشيل طبعة
               الاكتشاف جواه ووقتها جوه الباكيت مش معروف.
               peak/trough فوق فضلوا خام للإعلان زي ما هم.
               extSince أول نقطة مستقرّة في المدى، وبداية
               البيانات العالمية availableFrom زي ما هي. */
            const settled = priced.slice(b.skipped);
            meta.extSkipped = b.skipped;
            meta.extN = settled.length;
            settled.forEach(function (p) {
              const pt = p.closeAt != null ? p.closeAt : p.t;
              if (meta.extSince == null) meta.extSince = pt;
              if (meta.extHigh == null || p.v > meta.extHigh) {
                meta.extHigh = p.v; meta.extHighAt = pt;
              }
              if (meta.extLow == null || p.v < meta.extLow) {
                meta.extLow = p.v; meta.extLowAt = pt;
              }
            });
          }
        }
        // lastAt عالمي واتحسب قبل القصّ؛ ده بس احتياطي لو فرع نسيه
        if (meta.lastAt == null && real.length) meta.lastAt = real[real.length - 1].time;
        out.meta = meta;
        return out;
      };
      if (o.mode === 'frag') {
        const all = toCandles(g.points || [], (o.tf === '1Y' || o.tf === 'All') ? '1w' : '1d')
          .filter(function (x) { return isFinite(x.close) && x.close > 0; });
        if (all.length) { meta.availableFrom = all[0].time; meta.lastAt = all[all.length - 1].time; }
        const c = all.filter(x => x.time >= from);
        const raw = c.map(function (x) { return { t: x.time, v: x.close }; });
        return finish(c, (o.tf === '1Y' || o.tf === 'All') ? 604800 : 86400, true, raw);
      }
      if (o.mode === 'floor') {
        // v162: مفيش جلب مبيعات في وضع الفلور خالص — النقط
        // الذهبية اتشالت من الرسم في v161، فالجلب اللي كان
        // بيغذيها بقى تكلفة وانتظار على الفاضي. المبيعات
        // بتتجلب في وضع المبيعات بس (تحت).
        const h = await G.hist(g);
        const full = h ? floorPoints(h, o.market, o.model) : [];
        // v159: الكثيف من /api/floorhist لو وصل سليم، وإلا نفس
        // مسار v158 (لقطات h/*.json + نقطة حية) من غير أي فرق
        const rec = o.recorder ? recorderPoints(o.recorder, now) : null;
        const oldMarkets = h ? floorMarkets(h, o.model) : [];
        const mkSet = {};
        oldMarkets.concat(rec ? rec.markets : []).forEach(function (m) { mkSet[m] = 1; });
        if (rec || oldMarkets.length) mkSet.all = 1;
        meta.markets = ['all'].concat(CHART_MARKETS).filter(function (m) { return mkSet[m]; });
        if (!meta.markets.length) meta.markets = ['all'];
        if (full.length) { meta.availableFrom = full[0].t; meta.lastAt = full[full.length - 1].t; }
        // قصّ الباكيتات مش زي قصّ النقاط: t بتاع الباكيت
        // بدايته المصطفة، فأول باكيت في النافذة ممكن يبدأ
        // قبل from وopenAt/closeAt بتوعه جوهها — ده بيتحفظ
        // (شمعته وأساسه من النافذة)، واللي بيقع بس هو
        // الباكيت المنتهي كله قبل from
        const recCut = rec ? rec.points.filter(function (p) {
          if (p.t >= from) return true;
          if (p.openAt != null && p.openAt >= from) return true;
          if (p.closeAt != null && p.closeAt >= from) return true;
          return !!(rec.bucketSec && p.t + rec.bucketSec > from);
        }) : [];
        if (rec) {
          meta.recorder = 1;
          meta.recPoints = rec.priced; meta.recBreaks = rec.breaks;
          meta.recFrom = rec.since; meta.recAsOf = rec.asOf;
          meta.recPartial = rec.partial; meta.recStale = rec.stale;
          meta.recTruncated = rec.truncated;
          meta.windowOpen = rec.windowOpen;
          meta.windowClose = rec.windowClose;
          meta.changePct = rec.changePct;
          meta.backfill = rec.backfill;
          const recFirst = rec.since || (rec.points.length ? rec.points[0].t : null);
          if (recFirst && (meta.availableFrom == null || recFirst < meta.availableFrom)) meta.availableFrom = recFirst;
          const recPriced = rec.points.filter(function (p) { return p.v > 0; });
          if (recPriced.length) {
            const rpLast = recPriced[recPriced.length - 1];
            const rt = rpLast.closeAt != null ? rpLast.closeAt : rpLast.t;
            if (meta.lastAt == null || rt > meta.lastAt) { meta.lastAt = rt; meta.lastIsLive = 0; }
          }
        }
        const live = liveFloorPoint(g, o.market, o.model, now);
        if (live && (meta.lastAt == null || live.t >= meta.lastAt)) {
          meta.lastAt = live.t; meta.lastIsLive = 1;
          if (meta.availableFrom == null) meta.availableFrom = live.t;
        }
        // الحي أقدم من آخر نقطة مسعّرة معروفة ما بيتحطش في النص:
        // وقته وقت أقدم سوق مساهم، فنسبته لوقت قديم تزوير للخط
        const knownPriced = cut(full).concat(recCut.filter(function (p) { return p.v > 0; }));
        const lastKnownT = knownPriced.length
          ? Math.max.apply(null, knownPriced.map(function (p) {
              return p.closeAt != null ? p.closeAt : p.t;
            })) : null;
        const liveIn = live && live.t >= from &&
          (lastKnownT == null || live.t >= lastKnownT) ? live : null;
        const pts = mergeFloorPoints(cut(full), recCut, liveIn);
        const pricedPts = pts.filter(function (p) { return p.v > 0; });
        const lastPt = pts.length ? pts[pts.length - 1] : null;
        if (lastPt && lastPt.brk) {
          // السلسلة منتهية بقطع مؤكد ومفيش حي بعده: الهيدر «—»
          // في الواجهة، وآخر سعر مسعّر تاريخي بس مش حالي
          meta.endBreak = 1; meta.endState = lastPt.state || 'gap';
          meta.breakAt = lastPt.t; meta.lastIsLive = 0;
        } else if (live && pricedPts.length &&
            pricedPts[pricedPts.length - 1].t === live.t && pricedPts[pricedPts.length - 1].live) {
          meta.liveAt = live.t; meta.partial = live.partial;
        }
        const step = stepFor(pricedPts);
        const out = finish(toOHLC(pts, step, true), step, true, pts);
        /* v162 نسبة الهيدر (meta.chg — app.js بيقراها في
           الهيدر واللون والتصدير وخط الأساس): أول نقطة
           مسعّرة معروضة فعلًا في المدى → آخر نقطة معروضة،
           وبس. مفيش أساس من قبل المدى (coverage.windowOpen
           بيتحفظ في meta للتشخيص ومش بيحرّك الرقم) ومفيش
           open أول باكيت: الرقم لازم يطابق أول الخط اللي
           العين شايفاه. وقت أول نقطة هو وقت إغلاقها
           الحقيقي closeAt لو باكيت كثيف، وإلا وقتها.
           قطع منتهي أو شمعة/نقطة واحدة = chg null بصراحة،
           والهيدر بيقول «—» بدل نسبة من لحظة مش حالية. */
        if (pricedPts.length) {
          const firstPt = pricedPts[0];
          const lastPt2 = pricedPts[pricedPts.length - 1];
          meta.base = firstPt.v;
          meta.baseAt = firstPt.closeAt != null ? firstPt.closeAt : firstPt.t;
          meta.first = firstPt.v; meta.firstAt = meta.baseAt;
          meta.last = lastPt2.v;
          if (!meta.endBreak && meta.points >= 2 && pricedPts.length >= 2) {
            meta.chg = (lastPt2.v - firstPt.v) / firstPt.v * 100;
            meta.rawChg = meta.chg;
            meta.chgSource = 'first-point';
          } else {
            meta.chg = null; meta.rawChg = null; meta.chgSource = null;
          }
        }
        return out;
      }
      // v159: وضع المبيعات من نفس صفوف salesRows المدمجة
      // (tape حي فوق ملف المبيعات) مش من الملف القديم لوحده
      const sr = await G.salesRows(g, 'all', o.model);
      const allRows = sr.rows || [];
      const wantMk = o.model || !o.market || o.market === 'all' ? 'all' : tapeMarketKey(o.market);
      const fullSales = allRows
        .filter(function (x) { return x[1] > 0 && (wantMk === 'all' || tapeMarketKey(x[2]) === wantMk); })
        .map(function (x) { return { t: x[0], v: x[1] }; })
        .sort(function (a, b) { return a.t - b.t; });
      if (fullSales.length) { meta.availableFrom = fullSales[0].t; meta.lastAt = fullSales[fullSales.length - 1].t; }
      if (sr.tapeOk && sr.tapeAsOf && (meta.lastAt == null || sr.tapeAsOf > meta.lastAt)) {
        // أحدث مشاهدة حية حتى لو آخر عملية أقدم: المدى ما يتعطّلش غلط
        meta.recAsOf = sr.tapeAsOf;
      }
      meta.recPartial = sr.tapePartial ? 1 : 0;
      // منتقي المبيعات: أسواق الشارت اللي ليها مبيعات فعلًا،
      // والموديل «كل الأسواق» بس في كل الأوضاع (زي تاريخ فلوره)
      meta.markets = o.model ? ['all'] : ['all'].concat(CHART_MARKETS.filter(function (m) {
        return allRows.some(function (x) { return x[1] > 0 && tapeMarketKey(x[2]) === m; });
      }));
      const pts = cut(fullSales);
      const step = stepFor(pts);
      // المبيعات أحداث متقطعة بطبيعتها: مفيش كسر فجوات، والنقط
      // القليلة بتتعرض نقط في الواجهة بدل خط موصول مزيف
      return finish(toOHLC(pts, step, false), step, false, pts);
    },
    salesRows: async function (g, market, model) {
      const colName = g.official || g.name;
      // الأساسي /api/sales بالتوازي مع ملف المبيعات (عمق أقدم
      // من صفحة الـ200)؛ الـtape fallback بس لو الأساسي فشل،
      // فمش بندفع نداءه ولا حدّه لما الأساسي شغّال
      const z = await Promise.all([
        G.sales(g).catch(function () { return null; }),
        salesApiFetch(colName, model)
      ]);
      const s = z[0], primary = z[1];
      const tape = primary ? null : await tapeSalesFetch(colName);
      const live = primary || tape;
      const fileAll = s && Array.isArray(s.s) ? s.s : [];
      const liveAll = live ? live.sales.map(function (x) { return tapeSaleRow(x, colName); })
        .filter(Boolean) : [];
      const wantMk = market && market !== 'all' ? tapeMarketKey(market) : 'all';
      const pass = function (r) {
        return (wantMk === 'all' || tapeMarketKey(r[2]) === wantMk) &&
          (!model || r[4] === model);
      };
      const rows = mergeSaleRows(fileAll.filter(pass), liveAll.filter(pass));
      const fileRows = fileAll.filter(pass);
      // وسم التغطية من مصدر الحي نفسه: /api/sales coverage
      // {tape,recorded,merged,returned,truncated,recordedOk,
      // partial,tapeLastPollAt,tapeSaturated,tape:{sales:{…}}}
      // أو /api/tape coverage.sales + degraded في الـfallback
      const pcov = primary && primary.coverage && typeof primary.coverage === 'object'
        ? primary.coverage : {};
      const cov = primary
        ? (pcov.tape && pcov.tape.sales ? pcov.tape.sales : {})
        : (tape && tape.coverage && tape.coverage.sales ? tape.coverage.sales : {});
      const dg = live && live.degraded ? live.degraded : {};
      let tapePartial = 0;
      if (primary) {
        if (pcov.partial || pcov.truncated || primary.hasMore) tapePartial = 1;
        if (pcov.recordedOk === false) tapePartial = 1; // رجل المسجّلة وقعت عند السيرفر
        if (pcov.tapeSaturated) tapePartial = 1; // مجموعة مشبعة: الحي ناقص محتمل
      }
      if (live) {
        if (+cov.total > 0 && +cov.polled < +cov.total) tapePartial = 1;
        if (+cov.saturatedCols > 0) tapePartial = 1;
        if (tape && tape.hasMore) tapePartial = 1; // صفحة الـ100 مليانة: فجوة محتملة قبل أقدمها
        if (dg.loading) tapePartial = 1;
        if (typeof dg.rateFactor === 'number' && dg.rateFactor > 0 && dg.rateFactor < 1) tapePartial = 1;
        const backoff = recTsSec({ t: dg.historyBackoffUntil != null
          ? dg.historyBackoffUntil : pcov.historyBackoffUntil });
        if (backoff && backoff * 1000 > Date.now()) tapePartial = 1;
        const ws = dg.seeWs;
        if (ws && ws.enabled && (!ws.connected ||
            (ws.lastEventAgeSec != null && ws.lastEventAgeSec > 180) ||
            (ws.disabledKinds && ws.disabledKinds.indexOf('sale') >= 0))) tapePartial = 1;
      }
      let tapeAsOf = null;
      liveAll.forEach(function (r) {
        if (r.tape && r.seenAt && (tapeAsOf == null || r.seenAt > tapeAsOf)) tapeAsOf = r.seenAt;
      });
      // مفيش صف حي بوقت مشاهدة: آخر بول للمجموعة عند السيرفر
      // هو وقت الفحص الحي الصادق، مش وقت الرد
      if (tapeAsOf == null && primary) tapeAsOf = recTsSec({ t: pcov.tapeLastPollAt });
      const fileSorted = fileRows.slice().sort(function (a, b) { return b[0] - a[0]; });
      return {
        rows: rows, all: rows.length,
        since: rows.length ? rows[rows.length - 1][0] : null,
        newest: rows.length ? rows[0][0] : null,
        source: primary ? 'sales' : tape ? 'tape' : 'file',
        salesOk: primary ? 1 : 0,
        salesN: primary ? liveAll.filter(pass).length : 0,
        tapeOk: live ? 1 : 0,
        tapeN: rows.filter(function (r) { return r.tape; }).length,
        tapeAsOf: tapeAsOf,
        tapeOldestPoll: live ? recTsSec({ t: cov.oldestPollAt }) : null,
        tapeLastPollAt: primary ? recTsSec({ t: pcov.tapeLastPollAt }) : null,
        tapePartial: tapePartial,
        tapePolled: +cov.polled || 0, tapeTotal: +cov.total || 0,
        coverage: primary ? {
          tape: +pcov.tape || 0, recorded: +pcov.recorded || 0,
          merged: +pcov.merged || 0, returned: +pcov.returned || 0,
          truncated: pcov.truncated ? 1 : 0,
          recordedOk: pcov.recordedOk == null ? null : pcov.recordedOk ? 1 : 0,
          partial: pcov.partial ? 1 : 0,
          newestAt: recTsSec({ t: pcov.newestAt }),
          oldestReturnedAt: recTsSec({ t: pcov.oldestReturnedAt }),
          tapeSaturated: pcov.tapeSaturated == null ? null : pcov.tapeSaturated ? 1 : 0
        } : null,
        truncated: primary && (pcov.truncated || primary.hasMore) ? 1 : 0,
        recordedOk: primary
          ? (pcov.recordedOk == null ? null : pcov.recordedOk ? 1 : 0) : null,
        fileN: fileRows.length,
        fileNewest: fileSorted.length ? fileSorted[0][0] : null,
        partial: (tapePartial || fileAll.length >= 800 ||
          (primary && +pcov.recorded >= 800)) ? 1 : 0
      };
    },
    volume: function (rows) { return volumeStats(rows); },
    chart: function (gid, model, tf, floor) {
      if (G.mode === 'demo') return demoChart(gid, model, tf, floor);
      if (model) return Promise.resolve([]); // مفيش تاريخ للموديلات في المصدر
      const g = (G._list || []).find(function (x) { return x.id === gid; });
      return Promise.resolve(g ? toCandles(g.points, tf) : []);
    },
    _t: { toOHLC: toOHLC, floorPoints: floorPoints, floorMarkets: floorMarkets, withGaps: withGaps, liveFloorPoint: liveFloorPoint, salesPoints: salesPoints, volumeStats: volumeStats, bucketKey: bucketKey, dataBase: dataBase, nameMap: nameMap, norm: norm, extractCollections: extractCollections, extractModels: extractModels, buildGifts: buildGifts, toCandles: toCandles, findRate: findRate, supplySeedOf: supplySeedOf, snapDecision: snapDecision, payloadAtMs: payloadAtMs, DS_FRESH_MS: DS_FRESH_MS, DS_WAIT_MS: DS_WAIT_MS, CHART_MARKETS: CHART_MARKETS, CHART_RANGES: CHART_RANGES, chartBase: chartBase, adaptiveStep: adaptiveStep, medianGap: medianGap, recorderPoints: recorderPoints, backfillMeta: backfillMeta, mergeFloorPoints: mergeFloorPoints, tapeSaleRow: tapeSaleRow, mergeSaleRows: mergeSaleRows, tapeMarketKey: tapeMarketKey, salesApiFetch: salesApiFetch, tapeSalesFetch: tapeSalesFetch }
  };
  window.Gifts = G;
  window.Crypto = Crypto;
})();
