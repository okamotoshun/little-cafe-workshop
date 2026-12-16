// 日英の切り替え。?lang=ja|en > 前に選んだ言語 > ブラウザの言語（日本語なら ja、それ以外は en）
// アプリと同じ決め方（docs/08_tech_design.md 7章）。
(function () {
  const root = document.documentElement;
  const params = new URLSearchParams(location.search);
  let saved = null;
  try { saved = localStorage.getItem('site-lang'); } catch (_) {}
  const fromBrowser = (navigator.language || 'en').toLowerCase().startsWith('ja') ? 'ja' : 'en';
  const pick = (v) => (v === 'ja' || v === 'en' ? v : null);
  let lang = pick(params.get('lang')) || pick(saved) || fromBrowser;

  function apply() {
    root.dataset.lang = lang;
    root.lang = lang;
    const t = document.querySelector('meta[name="title-' + lang + '"]');
    if (t) document.title = t.content;
    document.querySelectorAll('.lang-toggle').forEach((b) => {
      b.textContent = lang === 'ja' ? 'English' : '日本語';
      b.setAttribute('aria-label', lang === 'ja' ? 'Switch to English' : '日本語に切り替える');
    });
    document.dispatchEvent(new CustomEvent('langchange', { detail: lang }));
  }
  window.siteLang = () => lang;
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.lang-toggle')) return;
    lang = lang === 'ja' ? 'en' : 'ja';
    try { localStorage.setItem('site-lang', lang); } catch (_) {}
    apply();
  });
  root.dataset.lang = lang;
  document.addEventListener('DOMContentLoaded', apply);
})();
