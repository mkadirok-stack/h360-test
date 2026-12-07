// İlan listesi süzme, sayma ve sıralama (arayüzden bağımsız; testte node ile de çalışır)
(function (kok) {
  const bos = v => v === undefined || v === null || v === '';
  const sade = s => String(s ?? '').toLocaleLowerCase('tr').replace(/[ıİ]/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c');
  const sayi = v => { if (bos(v)) return null; const n = Number(String(v).replace(',', '.')); return isFinite(n) ? n : null; };

  const bitti = l => !bos(l.quantity) && Number(l.quantity) <= 0;
  // miktar ve fiyat karşılaştırması ton üzerinden
  const ton = l => { const n = sayi(l.quantity); return n === null ? null : (l.unit === 'kg' ? n / 1000 : n); };
  const fiyat = l => {
    if (bitti(l)) return null;
    const n = sayi(!bos(l.campaign_price) ? l.campaign_price : l.list_price);
    return n === null || bos(l.list_price) ? null : (l.unit === 'kg' ? n * 1000 : n);
  };
  const ozellik = (l, k) => sayi((l.attrs || {})[k]);

  // açılır liste süzgeçleri: durum anahtarı -> ilandaki değer
  const SECIM = {
    grup: l => l.material, marka: l => l.brand, kullanim: l => (l.attrs || {}).KULLANIM, sehir: l => l.city, kat: l => l.category,
    stok: l => bitti(l) ? null : (l.availability || 'ready'),
    satis: l => l.sale_type || 'domestic'
  };
  // sayı süzgeçleri: [ilandaki değer, alt mı üst mü]
  const SINIR = {
    mfi1: [l => ozellik(l, 'MFI'), 'alt'], mfi2: [l => ozellik(l, 'MFI'), 'ust'],
    yog1: [l => ozellik(l, 'YOGUNLUK'), 'alt'], yog2: [l => ozellik(l, 'YOGUNLUK'), 'ust'],
    miktar: [ton, 'alt'], fiyat: [fiyat, 'ust']
  };

  const metin = l => sade([l.title, l.brand, l.product_code, l.material, (l.attrs || {}).KULLANIM, l.city, l.category, l.description, l.sale_type === 'bonded' ? 'antrepo devir' : l.sale_type === 'port' ? 'liman teslim' : ''].join(' '));

  // haric: sayım yapılırken kendi süzgeci uygulanmaz
  function uyar(l, s, haric) {
    for (const k in SECIM) if (k !== haric && !bos(s[k]) && SECIM[k](l) !== s[k]) return false;
    for (const k in SINIR) {
      const sinir = sayi(s[k]); if (sinir === null) continue;
      const v = SINIR[k][0](l);
      if (v === null || (SINIR[k][1] === 'alt' ? v < sinir : v > sinir)) return false;
    }
    if (!bos(s.q)) { const m = metin(l); if (!sade(s.q).split(/\s+/).filter(Boolean).every(p => m.includes(p))) return false; }
    return true;
  }

  const filtrele = (data, s) => data.filter(l => uyar(l, s));

  // [[değer, adet]] — diğer süzgeçlere göre; seçili değer 0 olsa da listede kalır
  function secenekler(data, s, k) {
    const m = new Map();
    data.forEach(l => { const v = SECIM[k](l); if (!bos(v) && uyar(l, s, k)) m.set(v, (m.get(v) || 0) + 1); });
    if (!bos(s[k]) && !m.has(s[k])) m.set(s[k], 0);
    return [...m].sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'tr'));
  }

  const SIRA = {
    fiyat_artan: [fiyat, 1], fiyat_azalan: [fiyat, -1], mfi_artan: [l => ozellik(l, 'MFI'), 1],
    mfi_azalan: [l => ozellik(l, 'MFI'), -1], miktar: [ton, -1]
  };
  // biten stok her zaman sonda; değeri olmayanlar ondan önce
  function sirala(rows, sira) {
    const t = SIRA[sira];
    return rows.slice().sort((a, b) => {
      if (bitti(a) !== bitti(b)) return bitti(a) ? 1 : -1;
      if (!t) return 0;
      const x = t[0](a), y = t[0](b);
      if (x === null || y === null) return (x === null) - (y === null);
      return (x - y) * t[1];
    });
  }

  const api = { filtrele, secenekler, sirala, fiyat, SECIM: Object.keys(SECIM), SINIR: Object.keys(SINIR) };
  if (typeof module !== 'undefined') module.exports = api; else kok.IlanFiltre = api;
})(this);
