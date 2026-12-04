// Sözleşme penceresi: üstte özet ve uyarı, altında tam metin. Metnin sonuna kaydırılmadan "Okudum, Kabul Ediyorum" açılmaz.
// Metin ve özet veritabanındaki sürümden (contract_docs) gelir; onaylanan metin gösterilen metnin aynısıdır.
(function () {
  const H = window.H, esc = H.esc;
  const tt = window.t || (s => s);

  async function belgeler(kitle) {
    const r = await H.sb.from('contract_docs').select('key,version,title,summary,body').eq('active', true).eq('audience', kitle);
    if (r.error || !r.data || !r.data.length || r.data.some(d => !d.body)) return null;
    const sira = ['uyelik', 'ilan_kurallari', 'aracilik'];
    return r.data.sort((a, b) => sira.indexOf(a.key) - sira.indexOf(b.key));
  }

  // Dönüş: onaylanırsa { version, read_seconds, scrolled, user_agent }, vazgeçilirse null
  function ac(docs, opts) {
    opts = opts || {};
    return new Promise(resolve => {
      const basla = Date.now(), onceki = document.activeElement;
      const ozet = docs.reduce((a, d) => a.concat(d.summary || []), []);
      const k = document.createElement('div');
      k.className = 'sz-ortu';
      k.innerHTML = '<div class="sz-pencere" role="dialog" aria-modal="true" aria-labelledby="sz-baslik">' +
        '<h3 id="sz-baslik">' + esc(tt(opts.baslik || docs[0].title)) + '</h3>' +
        '<div class="sz-akis" tabindex="0">' +
        '<div class="sz-ozet"><b>' + esc(tt('Onaylamadan Önce Bilmeniz Gerekenler')) + '</b><ul>' + ozet.map(s => '<li>' + esc(tt(s)) + '</li>').join('') + '</ul></div>' +
        '<p class="sz-uyari">⚠️ <b>' + esc(tt('Lütfen neyi kabul ettiğinizi okuyun.')) + '</b> ' + esc(tt('Bu özet yalnızca öne çıkan maddeleri gösterir, sözleşmenin yerine geçmez. Bağlayıcı olan aşağıdaki Türkçe tam metindir.')) + '</p>' +
        '<div class="sz-metin" lang="tr" dir="ltr" data-cevirme>' + docs.map(d => '<h4>' + esc(d.title) + ' <small>(sürüm ' + esc(d.version) + ')</small></h4>' + d.body).join('') + '</div>' +
        '</div>' +
        '<p class="hint sz-ipucu" role="status">' + esc(tt('Onay düğmesi, metni sonuna kadar kaydırınca açılır.')) + '</p>' +
        '<div class="sz-dugmeler"><button type="button" class="btn sz-vazgec">' + esc(tt(opts.vazgec || 'Vazgeç')) + '</button>' +
        '<button type="button" class="btn sz-kabul" disabled>' + esc(tt('Okudum, Kabul Ediyorum')) + '</button></div></div>';
      document.body.appendChild(k);
      const akis = k.querySelector('.sz-akis'), kabul = k.querySelector('.sz-kabul');
      const eskiKaydirma = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      const sonaGeldi = () => {
        if (!kabul.disabled || !akis.clientHeight) return;
        if (akis.scrollTop + akis.clientHeight >= akis.scrollHeight - 8) { kabul.disabled = false; k.querySelector('.sz-ipucu').hidden = true; }
      };
      const kapat = sonuc => {
        document.removeEventListener('keydown', tus); window.removeEventListener('resize', sonaGeldi);
        k.remove(); document.body.style.overflow = eskiKaydirma;
        if (onceki && onceki.focus) onceki.focus();
        resolve(sonuc);
      };
      const tus = e => { if (e.key === 'Escape') kapat(null); };
      akis.addEventListener('scroll', sonaGeldi, { passive: true });
      window.addEventListener('resize', sonaGeldi);
      document.addEventListener('keydown', tus);
      k.querySelector('.sz-vazgec').addEventListener('click', () => kapat(null));
      kabul.addEventListener('click', () => kapat({ version: docs[0].version, read_seconds: Math.round((Date.now() - basla) / 1000), scrolled: true, user_agent: navigator.userAgent.slice(0, 300) }));
      akis.focus();
      setTimeout(sonaGeldi, 300);   // metin pencereye sığıyorsa kaydırma gerekmez
    });
  }

  // Onay kutusu: işaretlenmek istenince pencere açılır; kutu yalnızca kabul edilirse işaretlenir.
  function kutu(input, kitle, opts, degisti, hata) {
    let onay = null, acik = false;
    input.addEventListener('click', async e => {
      if (!input.checked) { onay = null; degisti && degisti(null); return; }
      e.preventDefault();
      if (acik) return;
      acik = true;
      const docs = await belgeler(kitle);
      if (!docs) { acik = false; hata && hata(tt('Sözleşme metni yüklenemedi. Sayfayı yenileyip tekrar deneyin.')); return; }
      onay = await ac(docs, opts);
      acik = false;
      input.checked = !!onay;
      degisti && degisti(onay);
    });
    return () => (input.checked ? onay : null);
  }

  // Daha önce üye olmuş ya da sözleşme sürümü değişmiş üyeden girişte onay alınır; vazgeçerse oturum kapatılır.
  async function uyeKontrol() {
    const durum = await H.sb.rpc('uyelik_sozlesme_onayli');
    if (durum.error || durum.data !== false) return true;
    const docs = await belgeler('uye');
    if (!docs) return true;
    for (;;) {
      const onay = await ac(docs, { vazgec: 'Vazgeç ve Çıkış Yap' });
      if (!onay) { await H.sb.auth.signOut(); location.href = 'index.html'; return false; }
      const r = await H.sb.rpc('uyelik_sozlesme_onayla', { p_version: onay.version, p_user_agent: onay.user_agent, p_read_seconds: onay.read_seconds, p_scrolled: onay.scrolled });
      if (!r.error) return true;
      window.console.error(r.error.message);
      H.gate(tt('Onay kaydedilemedi. Sayfayı yenileyip tekrar deneyin.'));
      return false;
    }
  }

  H.sozlesme = { belgeler, ac, kutu, uyeKontrol };
})();
