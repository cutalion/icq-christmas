// Loaded in both editions. Only /tg/ includes Telegram's SDK. The scene
// never needs user identity, initData, contacts, tokens or a bot back end.
export class Platform {
  constructor() {
    const app = window.Telegram?.WebApp;
    this.app = app && app.platform !== 'unknown' ? app : null;
    this.inactive = false;
  }

  supports(version) {
    return !!this.app?.isVersionAtLeast?.(version);
  }

  connect({resize, visibility, immersive, menu}) {
    const app = this.app;
    if (!app) return;
    document.body.classList.add('mini-app');
    const metrics = () => {
      for (const side of ['top','left','right','bottom']) {
        const pixels = (app.safeAreaInset?.[side] || 0) + (app.contentSafeAreaInset?.[side] || 0);
        document.documentElement.style.setProperty('--mini-'+side,pixels+'px');
      }
      resize();
    };
    app.onEvent('viewportChanged', event => { if (event.isStateStable) metrics(); });
    if (this.supports('6.1')) app.setBackgroundColor('#122961');
    if (this.supports('6.9')) app.setHeaderColor('#122961');
    if (this.supports('7.7')) app.disableVerticalSwipes();
    if (this.supports('7.10')) app.setBottomBarColor('#0b1938');
    if (this.supports('8.0')) {
      app.onEvent('activated', () => { this.inactive = false; visibility(); });
      app.onEvent('deactivated', () => { this.inactive = true; visibility(); });
      app.onEvent('safeAreaChanged',metrics);
      app.onEvent('contentSafeAreaChanged',metrics);
      app.onEvent('fullscreenChanged', () => { immersive(app.isFullscreen); metrics(); });
      app.onEvent('fullscreenFailed', () => immersive(false));
    }
    if (this.supports('6.1') && app.BackButton) {
      app.BackButton.onClick(() => {
        if (menu.open) menu.close();
        else if (document.body.classList.contains('immersive')) {
          if (this.supports('8.0') && app.isFullscreen) app.exitFullscreen();
          immersive(false);
        }
      });
      this.backButton = () => {
        if (menu.open || document.body.classList.contains('immersive')) app.BackButton.show();
        else app.BackButton.hide();
      };
      const watcher = new MutationObserver(this.backButton);
      watcher.observe(menu, {attributes:true,attributeFilter:['open']});
      this.backButton();
    }
    metrics();
    app.ready();
    app.expand();
  }

  feedback() {
    if (this.supports('6.1')) this.app.HapticFeedback?.selectionChanged();
  }

  fullscreen(enable) {
    if (!this.supports('8.0')) return false;
    if (enable) this.app.requestFullscreen();
    else this.app.exitFullscreen();
    return true;
  }

  async share(strings, button) {
    // Never forward a WebView hash or query parameters to other people.
    const url = this.app ? 'https://t.me/icq_xmas_postcard_bot?startapp' :
      location.pathname.startsWith('/tg/') ? location.origin+'/' : new URL('.',location.href).href;
    if (this.supports('6.1')) {
      const params = new URLSearchParams({url, text:strings.shareText});
      this.app.openTelegramLink('https://t.me/share/url?'+params);
      return;
    }
    if (navigator.share) {
      try {
        await navigator.share({title:document.title, text:strings.shareText,url});
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      const icon = button.querySelector('use');
      icon.setAttribute('href','#i-check');
      const label = button.querySelector('span');
      if (label) label.textContent = strings.copied;
      document.getElementById('status').textContent = strings.copied;
      clearTimeout(this.resetShare);
      this.resetShare = setTimeout(() => {
        icon.setAttribute('href','#i-share');
        if (label) label.textContent = button.getAttribute('aria-label');
      },1900);
    } catch {
      // Some older browsers cannot write to the system clipboard directly.
      window.prompt(strings.share,url);
    }
  }
}
