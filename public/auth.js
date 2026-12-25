// Loads Clerk in the browser. Used by login.html and index.html.
(function () {
  function loadScript(src, attrs) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.crossOrigin = 'anonymous';
      Object.keys(attrs || {}).forEach(function (k) { s.setAttribute(k, attrs[k]); });
      s.onload = resolve;
      s.onerror = function () { reject(new Error('Could not load Clerk. Check your internet connection and keys.')); };
      document.head.appendChild(s);
    });
  }

  window.initClerk = async function () {
    var key = (window.STUDYFLOW_CONFIG || {}).clerkPublishableKey;
    if (!key) throw new Error('Clerk publishable key is missing. Check your .env and restart the server.');

    // The Clerk domain is hidden inside the publishable key
    var domain = atob(key.split('_')[2]).slice(0, -1);

    await loadScript('https://' + domain + '/npm/@clerk/ui@1/dist/ui.browser.js');
    await loadScript('https://' + domain + '/npm/@clerk/clerk-js@6/dist/clerk.browser.js', {
      'data-clerk-publishable-key': key
    });

    await window.Clerk.load({
      ui: { ClerkUI: window.__internal_ClerkUICtor },
      signInUrl: '/login.html',
      signUpUrl: '/login.html?mode=signup',
      signInFallbackRedirectUrl: '/',
      signUpFallbackRedirectUrl: '/',
      appearance: { variables: { colorPrimary: '#5b4fe0', borderRadius: '10px' } }
    });
    return window.Clerk;
  };
})();