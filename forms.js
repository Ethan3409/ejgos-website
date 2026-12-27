// Sends the contact, builder, installer and quote forms, and tells the visitor
// what is happening from the first second. The site's own form store (Netlify)
// takes the message first. A copy goes by email through FormSubmit at the same
// time, and stands in if the store can't be reached. If both fail, the visitor
// keeps what they typed and gets a ready to send email.
(function () {
  var TO = 'info@ejgos.com';
  var ENDPOINT = 'https://formsubmit.co/ajax/' + TO;
  var STORE_MS = 15000;    // how long the site's own form store gets to answer
  var SLOW_MS = 20000;     // offer the email link while still waiting
  var GIVE_UP_MS = 150000; // stop waiting and let them try again
  var PLUMBING = ['form-name', 'subject']; // for the form store only

  function emailLink(data, subject) {
    var keys = Object.keys(data).filter(function (k) {
      return k.charAt(0) !== '_' && PLUMBING.indexOf(k) < 0 && k !== 'configuration' && String(data[k]).trim();
    });
    if (data.configuration) keys.push('configuration'); // longest part last, in case it is cut
    var lines = keys.map(function (k) {
      var label = k.replace(/-/g, ' ');
      return label.charAt(0).toUpperCase() + label.slice(1) + ': ' + data[k];
    });
    var a = document.createElement('a');
    a.href = 'mailto:' + TO + '?subject=' + encodeURIComponent(subject) +
      '&body=' + encodeURIComponent(Array.from(lines.join('\r\n')).slice(0, 1500).join(''));
    a.textContent = TO;
    a.style.color = 'inherit';
    a.style.textDecoration = 'underline';
    return a;
  }

  // Saves the message with the site itself. Resolves only when it was taken.
  async function store(data) {
    var stop = new AbortController();
    var timer = setTimeout(function () { stop.abort(); }, STORE_MS);
    try {
      var resp = await fetch('/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(data).toString(),
        signal: stop.signal
      });
      if (!resp.ok) throw new Error('store answered ' + resp.status);
    } finally {
      clearTimeout(timer);
    }
  }

  // Emails a copy. Resolves only when the email service said yes.
  async function emailCopy(data, subject, signal) {
    var body = { _captcha: 'false', _subject: subject, _template: 'table' };
    Object.keys(data).forEach(function (k) { if (PLUMBING.indexOf(k) < 0) body[k] = data[k]; });
    var request = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(body),
      signal: signal
    };
    // keepalive lets the copy finish if the visitor closes the page after the
    // thank you. Browsers that can't do it refuse at once, so send it plainly.
    var began = Date.now();
    var resp;
    try {
      resp = await fetch(ENDPOINT, Object.assign({ keepalive: true }, request));
    } catch (err) {
      if (signal.aborted || Date.now() - began > 2000) throw err;
      resp = await fetch(ENDPOINT, request);
    }
    var result = await resp.json();
    if (!resp.ok || String(result.success) !== 'true') throw new Error('not accepted');
  }

  // options: form, status (element ids), subject, done (thank you text), before (optional)
  window.ejgForm = function (options) {
    var form = document.getElementById(options.form);
    var status = document.getElementById(options.status);
    var btn = form.querySelector('button[type="submit"]');
    var label = btn.innerHTML;
    var look = status.style.cssText;
    var sending = false;

    function show(kind, before, link, after) {
      status.style.cssText = look;
      status.style.display = 'block';
      if (kind !== 'done') {
        status.style.color = 'var(--text)';
        status.style.background = 'rgba(148,163,184,0.12)';
        status.style.borderColor = kind === 'problem' ? '#f59e0b' : 'rgba(148,163,184,0.5)';
      }
      status.textContent = before;
      if (link) { status.appendChild(link); status.appendChild(document.createTextNode(after || '')); }
    }

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (sending) return; // one press, one message
      sending = true;
      if (options.before) options.before();
      var data = Object.fromEntries(new FormData(form).entries());
      btn.disabled = true;
      btn.style.opacity = '0.6';
      btn.textContent = 'Sending...';
      show('sending', 'Sending your message now. Please keep this page open.');

      var stop = new AbortController();
      var slow = setTimeout(function () {
        show('sending', 'Still sending. If you would rather not wait, email us at ', emailLink(data, options.subject), ' and your details will be filled in.');
      }, SLOW_MS);
      var giveUp = setTimeout(function () { stop.abort(); }, GIVE_UP_MS);
      var copy = emailCopy(data, options.subject, stop.signal).then(function () { return true; }, function () { return false; });

      var sent;
      try {
        await store(data);
        sent = true;
        clearTimeout(giveUp); // let the email copy finish on its own
      } catch (err) {
        sent = await copy;
      }
      if (sent) {
        form.reset();
        show('done', options.done);
      } else {
        show('problem', 'We could not confirm that your message reached us. Please email it to ', emailLink(data, options.subject), '. Your details will be filled in.');
      }
      clearTimeout(slow);
      clearTimeout(giveUp);
      btn.disabled = false;
      btn.style.opacity = '';
      btn.innerHTML = label;
      sending = false;
    });
  };
})();
