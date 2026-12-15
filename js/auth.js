(function () {
  var COPY = {
    loginSideTitle: "Pick up right where you left off.",
    loginSideSub: "Your prompts, layout and formatting tools stay ready whenever you come back.",
    loginTitle: "Log in",
    loginSub: "Sign in with your email or Google account.",
    loginBtn: "Log in",
    loginBusy: "Logging in\u2026",
    regSideTitle: "Write faster, format once.",
    regSideSub: "Create your ReportDesk account to build college-ready reports in six guided steps.",
    regTitle: "Create account",
    regSub: "Start building your project report in minutes.",
    regBtn: "Create account",
    regBusy: "Creating account\u2026",
    phoneTitle: "Add your mobile number",
    phoneSub: "One quick step before opening the report builder.",
    phoneBtn: "Continue",
    phoneBusy: "Saving\u2026",
    linkedTitle: "Google login is now connected",
    linkedMsg: "You signed in with Google using this email. Going forward, use the \u201CContinue with Google\u201D button to log in.",
    linkedBtn: "Open report builder",
    ticks: [
      "Copy-ready prompts for every page",
      "Automatic numbering, figures and tables",
      "Download as Word (.docx) or PDF"
    ],
    googleErrors: {
      google_cancelled: "Google sign-in was cancelled. You can try again anytime.",
      google_not_configured: "Google sign-in is not configured yet on this server. Use email and password for now.",
      google_unverified: "Your Google email could not be verified. Please try another account.",
      google_state: "Your Google sign-in session expired. Please try again.",
      google_failed: "Could not complete Google sign-in. Please try again."
    },
    errors: {
      name: "Full name must be between 2 and 80 characters.",
      phone: "Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.",
      email: "Enter a valid email address.",
      passwordLen: "Password must be between 8 and 72 characters.",
      passwordMix: "Password must include at least one letter and one number.",
      passwordReq: "Enter your password.",
      network: "Could not reach the server. Please check your connection and try again."
    }
  };

  function $(id) {
    return document.getElementById(id);
  }

  function setText(id, text) {
    var el = $(id);
    if (el) el.textContent = text;
  }

  function validateName(val) {
    var v = String(val || "").trim().replace(/\s+/g, " ");
    return v.length >= 2 && v.length <= 80 ? "" : COPY.errors.name;
  }

  function validatePhone(val) {
    var cleaned = String(val || "").trim().replace(/[\s\-()]/g, "");
    return /^(?:\+91|0)?[6-9]\d{9}$/.test(cleaned) ? "" : COPY.errors.phone;
  }

  function validateEmail(val) {
    var v = String(val || "").trim().toLowerCase();
    return v && v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? "" : COPY.errors.email;
  }

  function validatePassword(val, isRegister) {
    var v = String(val || "");
    if (!isRegister) {
      return v ? "" : COPY.errors.passwordReq;
    }
    if (v.length < 8 || v.length > 72) return COPY.errors.passwordLen;
    if (!/[a-zA-Z]/.test(v) || !/\d/.test(v)) return COPY.errors.passwordMix;
    return "";
  }

  function showFieldError(inputId, msg) {
    var input = $(inputId);
    var err = $(inputId + "-err");
    if (input) {
      if (msg) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
      if (input.parentElement && input.parentElement.classList.contains("phone-wrap")) {
        input.parentElement.classList.toggle("invalid", !!msg);
      }
    }
    if (err) err.textContent = msg || "";
  }

  function showBanner(msg, isError) {
    var box = $("form-note");
    if (!box) return;
    box.textContent = msg || "";
    box.className = isError ? "note err" : "note";
  }

  function setBusy(btn, busy, idleText, busyText) {
    if (!btn) return;
    btn.disabled = busy;
    if (busy) {
      btn.innerHTML = '<span class="spinner" aria-hidden="true"></span><span>' + busyText + "</span>";
    } else {
      btn.textContent = idleText;
    }
  }

  function wirePasswordToggles() {
    document.querySelectorAll("[data-pw-toggle]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var target = $(btn.getAttribute("data-pw-toggle"));
        if (!target) return;
        var show = target.type === "password";
        target.type = show ? "text" : "password";
        btn.textContent = show ? "Hide" : "Show";
        btn.setAttribute("aria-pressed", show ? "true" : "false");
        btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
      });
    });
  }

  function populateSharedCopy() {
    var ticks = $("auth-ticks");
    if (ticks) {
      ticks.innerHTML = COPY.ticks
        .map(function (t) {
          return "<li>" + t + "</li>";
        })
        .join("");
    }
  }

  function updateStrengthHint(val) {
    var hint = $("pw-hint");
    if (!hint) return;
    var v = String(val || "");
    if (!v) {
      hint.textContent = "At least 8 characters, with a letter and a number.";
      hint.className = "hint";
      return;
    }
    var hasLen = v.length >= 8 && v.length <= 72;
    var hasLetter = /[a-zA-Z]/.test(v);
    var hasNum = /\d/.test(v);
    if (hasLen && hasLetter && hasNum) {
      hint.textContent = "Password strength: good";
      hint.className = "hint ok";
    } else {
      var missing = [];
      if (!hasLen) missing.push("8\u201372 characters");
      if (!hasLetter) missing.push("a letter");
      if (!hasNum) missing.push("a number");
      hint.textContent = "Needs: " + missing.join(", ");
      hint.className = "hint";
    }
  }

  async function postJson(url, body) {
    var res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(body)
    });
    var data = {};
    var isJson = (res.headers.get("content-type") || "").indexOf("application/json") !== -1;
    if (isJson) {
      try {
        data = await res.json();
      } catch (e) {
        data = {};
      }
    } else if (!res.ok) {
      var isLocalHost = location.hostname === "localhost" || location.hostname === "127.0.0.1";
      data = {
        error: isLocalHost && location.port !== "3000"
          ? "Auth server not reachable on this address. Open http://localhost:3000 (run npm start) instead of Live Server."
          : "Unable to reach the server right now. Please try again in a moment."
      };
    }
    return { ok: res.ok, status: res.status, data: data };
  }

  var ALLOWED_NEXT_PAGES = {
    "index.html": 1,
    "reports.html": 1,
    "orders.html": 1,
    "account.html": 1,
    "help.html": 1
  };

  function sanitizeNext(raw) {
    if (!raw || typeof raw !== "string") return "/index.html#create";
    var trimmed = raw.trim();
    if (!trimmed || trimmed.indexOf("\\") !== -1 || trimmed.indexOf("//") === 0 || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
      return "/index.html#create";
    }
    var clean = trimmed.replace(/^\/+/, "");
    var hashIdx = clean.indexOf("#");
    var page = hashIdx >= 0 ? clean.slice(0, hashIdx) : clean;
    var hash = hashIdx >= 0 ? clean.slice(hashIdx + 1) : "";
    if (!ALLOWED_NEXT_PAGES[page]) return "/index.html#create";
    if (hash && !/^[a-zA-Z0-9_-]{1,40}$/.test(hash)) return "/" + page;
    return "/" + page + (hash ? "#" + hash : "");
  }

  function applyNextToLinks(rawNext) {
    var safeNext = sanitizeNext(rawNext);
    if (!rawNext || safeNext === "/index.html#create") return safeNext;
    var q = "?next=" + encodeURIComponent(safeNext.replace(/^\//, ""));
    var gbtn = document.querySelector(".gbtn");
    if (gbtn) gbtn.href = "/api/auth/google" + q;
    document.querySelectorAll('.auth-foot a[href="register.html"], .auth-foot a[href="login.html"]').forEach(function (a) {
      a.href = a.getAttribute("href") + q;
    });
    return safeNext;
  }

  function initLogin() {
    setText("side-title", COPY.loginSideTitle);
    setText("side-sub", COPY.loginSideSub);
    setText("form-title", COPY.loginTitle);
    setText("form-sub", COPY.loginSub);
    setText("submit-btn", COPY.loginBtn);

    var params = new URLSearchParams(location.search);
    var errCode = params.get("error");
    var step = params.get("step");
    var linked = params.get("linked");
    var nextTarget = applyNextToLinks(params.get("next"));

    if (errCode && COPY.googleErrors[errCode]) {
      showBanner(COPY.googleErrors[errCode], true);
    }

    if (step === "phone") {
      activatePhoneStep(linked === "google", nextTarget);
      return;
    }

    if (linked === "google") {
      activateLinkedNotice(nextTarget);
      return;
    }

    (window.ReportDeskAuthReady || fetch("/api/auth/me", { credentials: "same-origin" }).then(function (r) {
      return r.ok ? r.json() : null;
    }))
      .then(function (user) {
        if (user && user.needs_phone) {
          activatePhoneStep(false, nextTarget);
        }
      })
      .catch(function () {});

    var form = $("login-form");
    if (!form) return;

    $("email").addEventListener("input", function () {
      if ($("email").getAttribute("aria-invalid")) showFieldError("email", validateEmail($("email").value));
    });
    $("password").addEventListener("input", function () {
      if ($("password").getAttribute("aria-invalid")) showFieldError("password", validatePassword($("password").value, false));
    });

    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      showBanner("", false);

      var emailErr = validateEmail($("email").value);
      var passErr = validatePassword($("password").value, false);
      showFieldError("email", emailErr);
      showFieldError("password", passErr);

      if (emailErr || passErr) {
        $(emailErr ? "email" : "password").focus();
        return;
      }

      var btn = $("submit-btn");
      setBusy(btn, true, COPY.loginBtn, COPY.loginBusy);
      try {
        var r = await postJson("/api/auth/login", {
          email: $("email").value,
          password: $("password").value
        });
        if (!r.ok) {
          showBanner(r.data.error || "Could not log in.", true);
          setBusy(btn, false, COPY.loginBtn, COPY.loginBusy);
          return;
        }
        if (r.data.user && r.data.user.needs_phone) {
          activatePhoneStep(false, nextTarget);
          return;
        }
        location.href = nextTarget;
      } catch (err) {
        showBanner(COPY.errors.network, true);
        setBusy(btn, false, COPY.loginBtn, COPY.loginBusy);
      }
    });
  }

  function activateLinkedNotice(nextTarget) {
    var authView = $("auth-view");
    var linkedView = $("linked-view");
    if (!authView || !linkedView) return;
    authView.hidden = true;
    linkedView.hidden = false;
    setText("linked-title", COPY.linkedTitle);
    setText("linked-msg", COPY.linkedMsg);
    setText("linked-btn", COPY.linkedBtn);
    var btn = $("linked-btn");
    if (btn && nextTarget) btn.href = nextTarget;
  }

  function activatePhoneStep(showLinkedBanner, nextTarget) {
    var authView = $("auth-view");
    var phoneView = $("phone-view");
    if (!authView || !phoneView) return;
    authView.hidden = true;
    phoneView.hidden = false;
    setText("phone-title", COPY.phoneTitle);
    setText("phone-sub", COPY.phoneSub);
    setText("phone-btn", COPY.phoneBtn);

    if (showLinkedBanner) {
      var ln = $("phone-linked-note");
      if (ln) {
        ln.textContent = COPY.linkedMsg;
        ln.hidden = false;
      }
    }

    var form = $("phone-form");
    var input = $("gphone");
    if (!form || !input) return;

    input.focus();
    input.addEventListener("input", function () {
      if (input.getAttribute("aria-invalid")) showFieldError("gphone", validatePhone(input.value));
    });

    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var pNote = $("phone-note");
      if (pNote) {
        pNote.textContent = "";
        pNote.className = "note";
      }
      var err = validatePhone(input.value);
      showFieldError("gphone", err);
      if (err) {
        input.focus();
        return;
      }

      var btn = $("phone-btn");
      setBusy(btn, true, COPY.phoneBtn, COPY.phoneBusy);
      try {
        var r = await postJson("/api/auth/phone", { phone: input.value, next: nextTarget || "/index.html#create" });
        if (!r.ok) {
          if (r.status === 401) {
            location.href = "/login.html";
            return;
          }
          if (pNote) {
            pNote.textContent = r.data.error || "Could not save mobile number.";
            pNote.className = "note err";
          }
          setBusy(btn, false, COPY.phoneBtn, COPY.phoneBusy);
          return;
        }
        location.href = sanitizeNext(r.data && r.data.redirect);
      } catch (ex) {
        if (pNote) {
          pNote.textContent = COPY.errors.network;
          pNote.className = "note err";
        }
        setBusy(btn, false, COPY.phoneBtn, COPY.phoneBusy);
      }
    });
  }

  function initRegister() {
    setText("side-title", COPY.regSideTitle);
    setText("side-sub", COPY.regSideSub);
    setText("form-title", COPY.regTitle);
    setText("form-sub", COPY.regSub);
    setText("submit-btn", COPY.regBtn);

    var params = new URLSearchParams(location.search);
    var nextTarget = applyNextToLinks(params.get("next"));

    var form = $("register-form");
    if (!form) return;

    $("name").addEventListener("input", function () {
      if ($("name").getAttribute("aria-invalid")) showFieldError("name", validateName($("name").value));
    });
    $("phone").addEventListener("input", function () {
      if ($("phone").getAttribute("aria-invalid")) showFieldError("phone", validatePhone($("phone").value));
    });
    $("email").addEventListener("input", function () {
      if ($("email").getAttribute("aria-invalid")) showFieldError("email", validateEmail($("email").value));
    });
    $("password").addEventListener("input", function () {
      updateStrengthHint($("password").value);
      if ($("password").getAttribute("aria-invalid")) showFieldError("password", validatePassword($("password").value, true));
    });

    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      showBanner("", false);

      var errs = [
        ["name", validateName($("name").value)],
        ["phone", validatePhone($("phone").value)],
        ["email", validateEmail($("email").value)],
        ["password", validatePassword($("password").value, true)]
      ];

      var firstBad = null;
      errs.forEach(function (pair) {
        showFieldError(pair[0], pair[1]);
        if (pair[1] && !firstBad) firstBad = pair[0];
      });

      if (firstBad) {
        $(firstBad).focus();
        return;
      }

      var btn = $("submit-btn");
      setBusy(btn, true, COPY.regBtn, COPY.regBusy);
      try {
        var r = await postJson("/api/auth/register", {
          name: $("name").value,
          phone: $("phone").value,
          email: $("email").value,
          password: $("password").value
        });
        if (!r.ok) {
          if (r.data.field) {
            showFieldError(r.data.field, r.data.error);
            if ($(r.data.field)) $(r.data.field).focus();
          } else {
            showBanner(r.data.error || "Could not create account.", true);
          }
          setBusy(btn, false, COPY.regBtn, COPY.regBusy);
          return;
        }
        location.href = nextTarget;
      } catch (err) {
        showBanner(COPY.errors.network, true);
        setBusy(btn, false, COPY.regBtn, COPY.regBusy);
      }
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    populateSharedCopy();
    wirePasswordToggles();
    var page = document.body.getAttribute("data-auth-page");
    if (page === "login") initLogin();
    if (page === "register") initRegister();
  });
})();
