(function () {
  var CONTACT_COPY = {
    sideTitle: "We\u2019re here to help.",
    sideSub: "Having trouble with a payment, unlocked report, formatting issue, or account? Send us a message below.",
    title: "Contact Us",
    sub: "Tell us what happened and we\u2019ll reply to your email.",
    submitIdle: "Send message",
    submitBusy: "Sending\u2026",
    tips: [
      "Include your Order ID for payment or refund queries",
      "Use the same email linked to your ReportDesk account",
      "Check Help & FAQ for quick answers anytime"
    ],
    errors: {
      name: "Full name must be between 2 and 80 characters.",
      email: "Enter a valid email address.",
      orderId: "Order ID must be 64 characters or fewer.",
      message: "Message must be between 10 and 2000 characters.",
      network: "Could not reach the server. Please try again or email reportdesk@outlook.in."
    }
  };

  function $(id) {
    return document.getElementById(id);
  }

  function validateName(val) {
    var v = String(val || "").trim().replace(/\s+/g, " ");
    return v.length >= 2 && v.length <= 80 ? "" : CONTACT_COPY.errors.name;
  }

  function validateEmail(val) {
    var v = String(val || "").trim().toLowerCase();
    return v && v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? "" : CONTACT_COPY.errors.email;
  }

  function validateOrderId(val) {
    return String(val || "").trim().length <= 64 ? "" : CONTACT_COPY.errors.orderId;
  }

  function validateMessage(val) {
    var len = String(val || "").trim().length;
    return len >= 10 && len <= 2000 ? "" : CONTACT_COPY.errors.message;
  }

  function showFieldError(id, msg) {
    var input = $(id);
    var err = $(id + "-err");
    if (input) {
      if (msg) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    }
    if (err) err.textContent = msg || "";
  }

  function setNote(msg, kind) {
    var box = $("contact-note");
    if (!box) return;
    box.textContent = msg || "";
    box.className = "note" + (kind ? " " + kind : "");
  }

  function setBusy(btn, busy) {
    if (!btn) return;
    btn.disabled = busy;
    if (busy) {
      btn.innerHTML = '<span class="spinner" aria-hidden="true"></span><span>' + CONTACT_COPY.submitBusy + "</span>";
    } else {
      btn.textContent = CONTACT_COPY.submitIdle;
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    if ($("contact-side-title")) $("contact-side-title").textContent = CONTACT_COPY.sideTitle;
    if ($("contact-side-sub")) $("contact-side-sub").textContent = CONTACT_COPY.sideSub;
    if ($("contact-title")) $("contact-title").textContent = CONTACT_COPY.title;
    if ($("contact-sub")) $("contact-sub").textContent = CONTACT_COPY.sub;

    var tips = $("contact-tips");
    if (tips) {
      tips.innerHTML = CONTACT_COPY.tips
        .map(function (t) {
          return "<li>" + t + "</li>";
        })
        .join("");
    }

    var nameEl = $("c-name");
    var emailEl = $("c-email");
    var topicEl = $("c-topic");
    var orderEl = $("c-order");
    var msgEl = $("c-message");
    var countEl = $("c-msg-count");
    var form = $("contact-form");
    var btn = $("c-submit");

    // Pre-fill name and email if user is signed in
    (window.ReportDeskAuthReady || Promise.resolve(null)).then(function (user) {
      if (!user) return;
      if (nameEl && !nameEl.value) nameEl.value = user.name || "";
      if (emailEl && !emailEl.value) emailEl.value = user.email || "";
    });

    function updateCount() {
      if (!countEl || !msgEl) return;
      var len = msgEl.value.trim().length;
      countEl.textContent = len + " / 2000 characters";
    }

    if (nameEl) {
      nameEl.addEventListener("input", function () {
        if (nameEl.getAttribute("aria-invalid")) showFieldError("c-name", validateName(nameEl.value));
      });
    }
    if (emailEl) {
      emailEl.addEventListener("input", function () {
        if (emailEl.getAttribute("aria-invalid")) showFieldError("c-email", validateEmail(emailEl.value));
      });
    }
    if (orderEl) {
      orderEl.addEventListener("input", function () {
        if (orderEl.getAttribute("aria-invalid")) showFieldError("c-order", validateOrderId(orderEl.value));
      });
    }
    if (msgEl) {
      msgEl.addEventListener("input", function () {
        updateCount();
        if (msgEl.getAttribute("aria-invalid")) showFieldError("c-message", validateMessage(msgEl.value));
      });
    }

    if (!form) return;
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      setNote("", "");

      var checks = [
        ["c-name", validateName(nameEl.value)],
        ["c-email", validateEmail(emailEl.value)],
        ["c-order", validateOrderId(orderEl.value)],
        ["c-message", validateMessage(msgEl.value)]
      ];
      var firstBad = null;
      checks.forEach(function (pair) {
        showFieldError(pair[0], pair[1]);
        if (pair[1] && !firstBad) firstBad = pair[0];
      });
      if (firstBad) {
        $(firstBad).focus();
        return;
      }

      setBusy(btn, true);
      try {
        var res = await fetch("/api/contact", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            name: nameEl.value,
            email: emailEl.value,
            topic: topicEl.value,
            order_id: orderEl.value,
            message: msgEl.value
          })
        });
        var data = await res.json().catch(function () {
          return {};
        });
        if (!res.ok) {
          var map = { name: "c-name", email: "c-email", topic: "c-topic", order_id: "c-order", message: "c-message" };
          if (data.field && map[data.field]) {
            showFieldError(map[data.field], data.error);
            $(map[data.field]).focus();
          } else {
            setNote(data.error || "Could not send message. Please try again.", "err");
          }
          setBusy(btn, false);
          return;
        }

        if (orderEl) orderEl.value = "";
        if (msgEl) msgEl.value = "";
        updateCount();
        setNote(data.message || "Thanks for reaching out. Your message has been received.", "ok");
      } catch (err) {
        setNote(CONTACT_COPY.errors.network, "err");
      } finally {
        setBusy(btn, false);
      }
    });
  });
})();
