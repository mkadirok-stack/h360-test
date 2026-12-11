// Ortak yardımcılar: Supabase istemcisi, üst menü, oturum kontrolü
(function () {
  const cfg = window.H360;
  const L = (window.I18N && window.I18N.locale) || 'tr-TR';
  const tt = window.t || ((s, v) => v ? s.replace(/\{(\w+)\}/g, (m, k) => (v[k] !== undefined ? v[k] : m)) : s);
  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY);

  const cap = s => { s = String(s ?? ''); return s.charAt(0).toLocaleUpperCase('tr') + s.slice(1); };
  // veritabanındaki TAMAMI BÜYÜK özellik etiketleri (KULLANIM ALANI) çevirisi yoksa Başlık Biçimi'ne çevrilir; MFI gibi kısaltmalara dokunulmaz
  const etiket = lb => { const x = tt(lb); return (x === lb && lb.length > 3 && lb === lb.toLocaleUpperCase('tr')) ? lb.toLocaleLowerCase('tr').replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase('tr')) : x; };
  // Ambalaj türü: ilan/sipariş 'bigbag' ise metindeki palet sözcüğü (her dilde) Big Bag olur; palet ise metne dokunulmaz
  const AMB_RE = /pallets?|palettes?|palet(?:ler)?|паллет[а-яё]*|المنصات|المنصة|منصات|منصة/giu;
  const ambSwap = (s, l) => (l && l.pack_type === 'bigbag') ? String(s).replace(AMB_RE, m => { const bb = tt('Big Bag'); return m[0] === m[0].toLocaleLowerCase() ? bb.toLocaleLowerCase('tr') : bb; }) : s;
  // Antrepo devir ve liman teslim: millileştirilmemiş mal; KDV satırı yerine "Vergiler Hariç" yazılır
  const antrepo = l => !!l && (l.sale_type === 'bonded' || l.sale_type === 'port');
  const teslimAdi = l => tt(l && l.sale_type === 'port' ? 'Liman Teslim' : 'Antrepo Devir');
  const vergiEki = (l, birim) => antrepo(l) ? '/ ' + birim + ' · ' + teslimAdi(l) + ', ' + tt('Vergiler Hariç') : tt('/ {u} + %{v} KDV', { u: birim, v: Number(l.vat_pct ?? 20) });
  const antrepoChip = l => antrepo(l) ? '<span class="chip chip-antrepo' + (l.sale_type === 'port' ? ' chip-liman' : '') + '">' + teslimAdi(l) + '</span>' : '';
  const antrepoNotu = l => tt(l && l.sale_type === 'port' ? 'Ürün millileştirilmemiştir ve limanda teslim edilir. Fiyata KDV, gümrük vergisi, ilave gümrük vergisi, varsa damping/korunma önlemi, liman, ardiye ve gümrükleme masrafları dahil değildir. Millileştirme işlemleri ve bu masraflar alıcıya aittir.' : 'Ürün millileştirilmemiştir ve antrepoda devredilir. Fiyata KDV, gümrük vergisi, ilave gümrük vergisi, varsa damping/korunma önlemi, ardiye, devir ve gümrükleme masrafları dahil değildir. Millileştirme işlemleri ve bu masraflar alıcıya aittir.');
  const yerEtiketi = l => tt(!antrepo(l) ? 'Depo Teslim' : l.sale_type === 'port' ? 'Liman Yeri' : 'Antrepo Yeri');
  // Satıcının belirlediği asgari sipariş (palet / Big Bag adedi); kalan stok daha azsa kalan kadar
  const minPalet = l => Math.max(1, Math.min(Number(l && l.min_pallets) || 1, Math.floor(Number(l && l.quantity) / (Number(l && l.pallet_qty) || 1)) || 1));
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Fiyatlar USD. TL karşılığı TCMB döviz satış kuruyla hesaplanır.
  const money = n => (n === null || n === undefined || n === '') ? '' :
    new Intl.NumberFormat(L, { style: 'currency', currency: 'USD' }).format(n);
  const tl = (n, rate) => (n === null || n === undefined || n === '' || !rate) ? '' :
    '≈ ' + new Intl.NumberFormat(L, { style: 'currency', currency: 'TRY', maximumFractionDigits: 0 }).format(n * rate);
  const rateFmt = n => new Intl.NumberFormat(L, { minimumFractionDigits: 4, maximumFractionDigits: 4 }).format(n);

  async function loadFx() {
    // TCMB her iş günü 15:30'da kuru ilan eder; kur ertesi iş günü geçerlidir.
    // Bugün geçerli kur: tarihi bugünden ÖNCE olan en yeni kayıt (dünkü ilan).
    // Tarihi bugün olan kayıt (15:30'dan sonra gelir) "sonraki iş günü kuru" olarak ayrıca gösterilir.
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul' }).format(new Date());
    const { data } = await sb.from('fx_rates').select('*').order('rate_date', { ascending: false }).limit(4);
    if (!data || !data.length) return null;
    const cur = data.find(r => r.rate_date < today) || data[data.length - 1];
    const next = data.filter(r => r.rate_date >= today).pop() || null;
    return Object.assign({}, cur, { next });
  }
  const waLink = text => 'https://wa.me/' + cfg.WA_NUMBER + '?text=' + encodeURIComponent(text);
  const dateTR = d => d ? new Date(d).toLocaleDateString(L) : '';

  async function getProfile() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return null;
    const { data } = await sb.from('profiles').select('*').eq('id', session.user.id).single();
    return data;
  }

  function renderHeader(p, fx) {
    const links = [['index.html', 'Ana Sayfa'], ['ilanlar.html', 'İlanlar'], ['haberler.html', 'Haberler'], ['nasil-calisir.html', 'Nasıl Çalışır']];
    if (p) links.push(['favorilerim.html', 'Favorilerim']);
    if (p && ['buyer', 'seller', 'both', 'admin'].includes(p.role)) links.push(['siparislerim.html', 'Siparişlerim']);
    if (p && ['buyer', 'seller', 'both', 'admin'].includes(p.role)) links.push(['ilan-ver.html', 'İlan Ver']);
    if (p && p.role === 'admin') links.push(['admin.html', 'Yönetim']);
    const auth = p
      ? '<span class="who">' + esc(p.full_name || p.email) + '</span><button class="btn btn-sm" id="logout" type="button">Çıkış</button>'
      : '<a href="giris.html" class="btn btn-sm">Giriş / Üye Ol</a>';
    const host = document.getElementById('site-top');
    if (!host) return;
    host.innerHTML =
      '<header class="header"><div class="container nav">' +
      '<a href="index.html" class="logo" aria-label="Hammadde360 ana sayfa"><img src="img/logo.svg" alt="" width="52" height="52"><span class="logo-text">hammadde<span>360</span></span></a>' +
      '<button class="menu-btn" aria-label="Menüyü aç" aria-expanded="false">☰</button>' +
      '<nav class="menu" id="menu">' + links.map(l => '<a href="' + l[0] + '">' + l[1] + '</a>').join('') + auth + '</nav>' +
      '</div></header>';
    if (!document.querySelector('footer.footer')) {
      const f = document.createElement('footer'); f.className = 'footer';
      f.innerHTML = '<div class="container"><span>© ' + new Date().getFullYear() + ' ' + tt('Hammadde360. Tüm hakları saklıdır.') + ' · ' + tt('Hammadde360, {c} markasıdır.', { c: 'WATRAW PLASTİK İTHALAT İHRACAT LTD. ŞTİ.' }) + '</span><div class="flinks"><a href="kosullar.html">' + tt('Koşullar ve Sözleşmeler') + '</a><a href="kvkk.html">' + tt('KVKK Aydınlatma Metni') + '</a></div></div>';
      document.body.appendChild(f);
    }
    const btn = host.querySelector('.menu-btn'), menu = host.querySelector('#menu');
    btn.addEventListener('click', () => { const o = menu.classList.toggle('open'); btn.setAttribute('aria-expanded', o); });
    const lo = document.getElementById('logout');
    if (lo) lo.addEventListener('click', async () => { await sb.auth.signOut(); location.href = 'index.html'; });
  }

  function gate(msg, linkHref, linkText) {
    const main = document.querySelector('main .container') || document.body;
    main.innerHTML = '<div class="gate"><p>' + esc(msg) + '</p>' +
      (linkHref ? '<a class="btn" href="' + linkHref + '">' + esc(linkText) + '</a>' : '') + '</div>';
  }

  // İki aşamalı doğrulama (TOTP): yönetici sayfası için. aal2 değilse kod ister; hiç faktör yoksa kurulum gösterir.
  async function mfaStep() {
    const A = sb.auth.mfa;
    const { data: lvl } = await A.getAuthenticatorAssuranceLevel();
    if (lvl && lvl.currentLevel === 'aal2') return true;
    const main = document.querySelector('main .container') || document.body;
    const { data: fl } = await A.listFactors();
    const all = (fl && fl.all) || [];
    let factor = ((fl && fl.totp) || []).find(f => f.status === 'verified');
    let setup = '';
    if (!factor) {
      for (const f of all) if (f.factor_type === 'totp' && f.status !== 'verified') await A.unenroll({ factorId: f.id });
      const en = await A.enroll({ factorType: 'totp', friendlyName: 'Yonetici ' + Date.now() });
      if (en.error) { gate('İki aşamalı doğrulama başlatılamadı: ' + en.error.message); return false; }
      factor = en.data;
      setup = '<ol class="mfa-steps"><li>Telefonunuzda bir doğrulama uygulaması açın (Google Authenticator, Microsoft Authenticator, Authy vb.).</li>' +
        '<li>Aşağıdaki QR kodu okutun. Okutamazsanız bu anahtarı elle girin: <code>' + esc(en.data.totp.secret) + '</code></li>' +
        '<li>Uygulamada görünen 6 haneli kodu aşağıya yazın.</li></ol>' +
        '<p class="mfa-qr"><img src="' + esc(en.data.totp.qr_code) + '" alt="QR kod" width="180" height="180"></p>';
    }
    main.innerHTML = '<div class="gate mfa"><h2>İki Aşamalı Doğrulama</h2>' +
      (setup || '<p>Yönetim paneli için doğrulama uygulamanızdaki 6 haneli kodu girin.</p>') +
      '<form id="mfa-form" class="form" style="max-width:320px;margin:0 auto"><label>6 Haneli Kod<input id="mfa-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required></label>' +
      '<button class="btn" type="submit">Doğrula</button><p class="form-note" id="mfa-note" role="status"></p></form></div>';
    return new Promise(resolve => {
      const f = document.getElementById('mfa-form'), note = document.getElementById('mfa-note');
      f.addEventListener('submit', async e => {
        e.preventDefault();
        note.className = 'form-note'; note.textContent = 'Kontrol ediliyor...';
        const code = document.getElementById('mfa-code').value.trim();
        const ch = await A.challenge({ factorId: factor.id });
        const vr = ch.error ? ch : await A.verify({ factorId: factor.id, challengeId: ch.data.id, code });
        if (vr.error) { note.className = 'form-note err'; note.textContent = 'Kod geçersiz veya süresi dolmuş. Tekrar deneyin.'; return; }
        resolve(true);
      });
    });
  }

  // Sözleşme penceresi betiği yalnız gerektiğinde yüklenir
  let szSozu = null;
  const sozlesmeYukle = () => H.sozlesme ? Promise.resolve(H.sozlesme) : (szSozu = szSozu || new Promise(resolve => {
    const s = document.createElement('script'); s.src = 'js/sozlesme.js';
    s.onload = () => resolve(H.sozlesme); s.onerror = () => { szSozu = null; resolve(null); };
    document.head.appendChild(s);
  }));

  // require: null (herkes) | 'login' | ['seller','admin'] gibi rol listesi; mfa:true -> yönetici için iki aşamalı doğrulama
  async function init(opts) {
    opts = opts || {};
    const [p, fx] = await Promise.all([getProfile(), loadFx()]);
    H.fx = fx;
    renderHeader(p, fx);
    if (musteriUygulamasi) document.documentElement.classList.add('in-app');
    musteriPush(p);
    if (p && ['buyer', 'seller', 'both'].includes(p.role) && !/(kosullar|satici-sozlesmeleri|kvkk)(\.html)?$/.test(location.pathname)) {
      const sz = await sozlesmeYukle();
      if (sz && !(await sz.uyeKontrol())) return null;
    }
    if (opts.require) {
      if (!p) { gate('Bu sayfayı görmek için giriş yapmanız gerekiyor.', 'giris.html', 'Giriş / Üye Ol'); return null; }
      if (Array.isArray(opts.require) && !opts.require.includes(p.role)) {
        gate('Bu sayfaya erişim yetkiniz yok.', 'index.html', 'Ana Sayfa'); return null;
      }
      if (opts.mfa && p.role === 'admin' && !(await mfaStep())) return null;
    }
    return p;
  }

  // Müşteri mobil uygulaması (Android, siteyi sarar): kullanıcı ajanında "H360Musteri" bulunur; Firebase'li sürümde sonunda " push" yazar.
  // Uygulama içindeyken telefon bildirimi için cihaz kaydı yapılır (yalnızca alıcı/satıcı). Uygulama dışında hiçbir şey yapmaz.
  const musteriUygulamasi = /H360Musteri/.test(navigator.userAgent);
  let musteriPushHazir = false;
  async function musteriPush(p) {
    try {
      if (!musteriUygulamasi || !/H360Musteri\S* push/.test(navigator.userAgent) || !p || !['buyer', 'seller', 'both'].includes(p.role)) return;
      const PN = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.PushNotifications;
      if (!PN) return;
      let izin = await PN.checkPermissions();
      if (izin.receive === 'prompt' || izin.receive === 'prompt-with-rationale') izin = await PN.requestPermissions();
      if (izin.receive !== 'granted') return;
      if (!musteriPushHazir) {
        musteriPushHazir = true;
        PN.addListener('registration', async t => { await sb.rpc('push_register_customer', { p_token: t.value, p_platform: 'android' }); });
        PN.addListener('pushNotificationReceived', n => {
          const el = document.createElement('div');
          el.style.cssText = 'position:fixed;top:8px;left:8px;right:8px;z-index:99999;background:#0b2540;color:#fff;padding:10px 14px;border-radius:10px;box-shadow:0 4px 16px rgba(0,0,0,.3);font-size:14px';
          el.innerHTML = '<b>' + esc(n.title || 'Hammadde360') + '</b><br>' + esc(n.body || '');
          document.body.appendChild(el); setTimeout(() => { try { el.remove(); } catch (e) {} }, 8000);
        });
      }
      await PN.register();
    } catch (e) { /* bildirim olmasa da uygulama çalışır */ }
  }

  // Stok durumu: ready = hazır stok, incoming = bağlantılı (beklenen tarihte stoğa girer)
  // miktar 0 = stok bitti (sipariş kapalı)
  const soldOut = l => !!l && l.quantity !== null && l.quantity !== undefined && Number(l.quantity) <= 0;
  const stock = l => soldOut(l) ? { soldout: true, incoming: false, cls: 'chip-out', label: tt('STOK BİTTİ') }
    : (l && l.availability === 'incoming' && l.expected_date)
    ?{ incoming: true, cls: 'chip-warn', label: tt(l.sale_type === 'port' ? 'Varış Tarihi: {d}' : 'Bağlantılı: {d} tarihinde stoğa girer', { d: new Date(l.expected_date + 'T00:00:00').toLocaleDateString(L) }) }
    : { incoming: false, cls: 'chip-ok', label: tt('Hazır Stok') };
  // Favoriler (yalnızca giriş yapmış üyeler; RLS ile herkes kendi satırlarını görür)
  // Fiyat gizli dönemde (hafta sonu + her gün 17:00-08:00) sunucu fiyat alanlarını boş döndürür.
  const fiyatYok = l => !l || l.list_price === null || l.list_price === undefined;
  const fiyatNotu = () => tt('Fiyatlar hafta içi 08:00–17:00 arasında görüntülenir.');
  const effPrice = l => fiyatYok(l) ? null : Number(l.campaign_price != null ? l.campaign_price : l.list_price);
  let favSet = null;
  async function loadFavs() {
    if (favSet) return favSet;
    const { data } = await sb.from('favorites').select('listing_id');
    favSet = new Set((data || []).map(r => r.listing_id));
    return favSet;
  }
  // Açık/kapalı yapar; yeni durumu (true = favoride) döndürür, hata olursa null
  async function toggleFav(l) {
    const favs = await loadFavs();
    if (favs.has(l.id)) {
      const { error } = await sb.from('favorites').delete().eq('listing_id', l.id);
      if (error) return null; favs.delete(l.id); return false;
    }
    const { error } = await sb.from('favorites').insert({ listing_id: l.id, seen_price: effPrice(l), seen_availability: l.availability || 'ready', seen_quantity: l.quantity });
    if (error) return null; favs.add(l.id); return true;
  }
  const favBtn = (l, on) => '<button type="button" class="fav-btn' + (on ? ' on' : '') + '" data-fav="' + l.id + '" aria-pressed="' + !!on + '" title="' + tt(on ? 'Favorilerden çıkar' : 'Favorilere ekle') + '">' + (on ? '★' : '☆') + '</button>';
  window.H = { minPalet, teslimAdi, antrepo, vergiEki, antrepoChip, antrepoNotu, yerEtiketi, sb, cfg, gate, sozlesmeYukle, esc, cap, etiket, ambSwap, money, tl, waLink, dateTR, getProfile, init, stock, loadFavs, toggleFav, favBtn, effPrice, fiyatYok, fiyatNotu, fx: null };
})();
