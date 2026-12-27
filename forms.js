// Sends the contact, builder, installer and quote forms, and tells the visitor
// what is happening from the first second. Sending can take a minute
// or more, or fail, so every path ends with a clear message and a
// ready to send email that keeps what they typed.
(function () {
  var TO = 'info@ejgos.com';
  var ENDPOINT = 'https://formsubmit.co/ajax/' + TO;
  var SLOW_MS = 60000;    // offer the email link while still waiting
  var GIVE_UP_MS = 150000; // stop waiting and let them try again

  function emailLink(data, subject) {
    var keys = Object.keys(data).filter(function (k) {
      return k.charAt(0) !== '_' && k !== 'configuration' && String(data[k]).trim();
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
      show('sending', 'Sending your message now. This can take a minute or two, so please keep this page open.');

      var stop = new AbortController();
      var slow = setTimeout(function () {
        show('sending', 'Still sending. If you would rather not wait, email us at ', emailLink(data, options.subject), ' and your details will be filled in.');
      }, SLOW_MS);
      var giveUp = setTimeout(function () { stop.abort(); }, GIVE_UP_MS);

      try {
        var resp = await fetch(ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify(Object.assign({}, data, { _captcha: 'false', _subject: options.subject, _template: 'table' })),
          signal: stop.signal
        });
        var result = await resp.json();
        if (!resp.ok || String(result.success) !== 'true') throw new Error('not accepted');
        form.reset();
        show('done', options.done);
      } catch (err) {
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
