// Contact form: sends once, shows a sentence on failure, and swaps the form for a thank-you on success.
// Without JavaScript the form still posts to /api/contact, which answers with a plain thank-you page.
(function () {
  var form = document.getElementById("contact");
  if (!form) return;
  var started = document.getElementById("c-started");
  var send = document.getElementById("c-send");
  var error = document.getElementById("c-error");
  var done = document.getElementById("c-done");
  started.value = String(Date.now());
  var topic = new URLSearchParams(location.search).get("topic");
  if (topic) {
    var sel = document.getElementById("c-topic");
    for (var i = 0; i < sel.options.length; i++) if (sel.options[i].value === topic) sel.selectedIndex = i;
  }
  function fail(text, field) {
    error.textContent = text;
    error.hidden = false;
    if (field) document.getElementById(field).focus();
  }
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (send.disabled) return;
    error.hidden = true;
    var data = new FormData(form);
    var name = String(data.get("name") || "").trim();
    var email = String(data.get("email") || "").trim();
    var message = String(data.get("message") || "").trim();
    if (!name) return fail("Add your name so we know who to answer.", "c-name");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Add an email we can reply to, like the one you sign in with.", "c-email");
    if (message.length < 5) return fail("Write a few words about what you need.", "c-message");
    send.disabled = true;
    send.textContent = "Sending...";
    fetch("/api/contact", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams(data).toString(),
    })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false }; });
      })
      .then(function (res) {
        if (res && res.ok) {
          form.hidden = true;
          done.hidden = false;
          done.focus();
        } else {
          fail((res && res.message) || "That didn't send. Try again in a minute, or email support@chowkitty.com.");
        }
      })
      .catch(function () {
        fail("That didn't send. Check your connection and try again, or email support@chowkitty.com.");
      })
      .then(function () {
        send.disabled = false;
        send.textContent = "Send message";
      });
  });
})();
