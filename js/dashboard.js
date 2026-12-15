(function () {
  var DASH_CONFIG = {
    supportEmail: "reportdesk@outlook.in",
    supportTitle: "Still need help?",
    supportText: "Send us a note and we\u2019ll reply as soon as we can.",
    reports: {
      heading: "My reports",
      sub: "Open, duplicate, or manage your saved project reports.",
      emptyTitle: "You have no reports yet.",
      emptySub: "Start the six-step builder to generate your prompts, format your pages, and download Word or PDF.",
      emptyBtn: "Create new report",
      errorTitle: "Could not load your reports",
      errorSub: "Something went wrong while fetching your saved reports.",
      noMatch: "No reports match your search or status filter."
    },
    orders: {
      heading: "Transactions",
      sub: "Your report orders, payment statuses, and receipts.",
      emptyTitle: "No transactions yet.",
      emptySub: "When you complete an order for a report, your transactions and receipts will appear here.",
      emptyBtn: "Create a report",
      errorTitle: "Could not load transactions",
      errorSub: "Something went wrong while fetching your transactions."
    },
    account: {
      heading: "Account settings",
      sub: "Manage your profile details, mobile number, and password.",
      profileSaved: "Profile details saved.",
      passwordSaved: "Password updated. Other active sessions were signed out.",
      logoutOthersDone: "Signed out of all other devices.",
      googlePasswordNote: "You sign in with Google, so this account does not use a password."
    },
    help: {
      heading: "Help",
      sub: "Clear answers about how ReportDesk builds and formats your report.",
      searchPlaceholder: "Search questions\u2026",
      noMatch: "No matching questions found.",
      faqs: [
        {
          q: "How does ReportDesk work?",
          a: "You go through six short steps: enter your project details, pick your pages, set figures and tables, copy our ready-made prompts into your own AI and paste the answers back, choose formatting styles, and download Word or PDF."
        },
        {
          q: "Which AI can I use?",
          a: "Any AI you already have access to \u2014 ChatGPT, Gemini, Claude, and others. ReportDesk does not call any AI itself; you run the prompts in your own AI and paste the responses back."
        },
        {
          q: "What can I download?",
          a: "You can download your formatted report as a Word (.docx) document or a PDF."
        },
        {
          q: "Can I edit the report before downloading?",
          a: "Yes. Step 6 opens a built-in report editor where you can click directly on any text, apply Bold, Italic, or Underline, refresh pagination, and adjust the design before downloading."
        },
        {
          q: "How do figures and tables get placed?",
          a: "Write markers like [Figure 2] or [Table 1] on their own line inside your pasted section text where they belong. If a marker is omitted, ReportDesk spreads unplaced figures and tables automatically across the middle body pages."
        },
        {
          q: "How are page numbers handled?",
          a: "The title page is unnumbered, front matter (Index, List of figures, List of tables) uses Roman numerals (i, ii, iii), and standard numbering restarts at 1 on the Abstract page. In Word, you may be prompted to update fields when opening the file so page numbers refresh."
        },
        {
          q: "Why is the PDF text not selectable?",
          a: "Each formatted A4 page is rendered as an image and placed onto an A4 sheet in the PDF so the layout matches the on-screen preview accurately."
        },
        {
          q: "Can I change the pages?",
          a: "Yes. In Step 2, choose Customise to rename, add, delete, reorder, or toggle pages on and off."
        },
        {
          q: "Are my reports saved?",
          a: "Saved reports are coming soon. Right now your report stays in memory while the tab is open, and refreshing the page clears it."
        },
        {
          q: "Pricing, payments and refunds",
          a: "Coming soon."
        }
      ]
    }
  };

  var ALLOWED_NEXT_PAGES = {
    "index.html": 1,
    "reports.html": 1,
    "orders.html": 1,
    "account.html": 1,
    "help.html": 1
  };

  var page = document.body.getAttribute("data-dash-page");
  if (!page) return;

  var pageFile = (location.pathname.split("/").pop() || "reports.html").toLowerCase();
  if (!ALLOWED_NEXT_PAGES[pageFile]) pageFile = "index.html";

  function $(id) {
    return document.getElementById(id);
  }

  function esc(str) {
    return String(str == null ? "" : str).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function formatDate(iso) {
    if (!iso) return "\u2014";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "\u2014";
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  }

  function initialsOf(name) {
    var parts = String(name || "U").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "U";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function validateName(val) {
    var v = String(val || "").trim().replace(/\s+/g, " ");
    return v.length >= 2 && v.length <= 80 ? "" : "Full name must be between 2 and 80 characters.";
  }

  function validatePhone(val) {
    var cleaned = String(val || "").trim().replace(/[\s\-()]/g, "");
    return /^(?:\+91|0)?[6-9]\d{9}$/.test(cleaned)
      ? ""
      : "Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.";
  }

  function validatePassword(val) {
    var v = String(val || "");
    if (v.length < 8 || v.length > 72) return "Password must be between 8 and 72 characters.";
    if (!/[a-zA-Z]/.test(v) || !/\d/.test(v)) return "Password must include at least one letter and one number.";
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

  function setNote(id, msg, kind) {
    var el = $(id);
    if (!el) return;
    el.textContent = msg || "";
    el.className = "note" + (kind ? " " + kind : "");
  }

  function setBusy(btn, busy, idleText, busyText, darkSpinner) {
    if (!btn) return;
    btn.disabled = busy;
    if (busy) {
      btn.innerHTML =
        '<span class="spinner' + (darkSpinner ? " dark" : "") + '" aria-hidden="true"></span><span>' + esc(busyText) + "</span>";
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

  function renderSkeleton(containerId) {
    var el = $(containerId);
    if (!el) return;
    el.innerHTML =
      '<div class="dash-skel" aria-busy="true" aria-label="Loading">' +
      '<div class="skel-line" style="width:42%"></div>' +
      '<div class="skel-box"></div>' +
      '<div class="skel-box"></div>' +
      "</div>";
  }

  function renderErrorCard(containerId, title, msg, onRetry) {
    var el = $(containerId);
    if (!el) return;
    el.innerHTML =
      '<div class="dash-error" role="alert">' +
      "<h3>" + esc(title) + "</h3>" +
      "<p>" + esc(msg) + "</p>" +
      '<button type="button" class="pri" id="dash-retry-btn">Retry</button>' +
      "</div>";
    var btn = $("dash-retry-btn");
    if (btn && onRetry) btn.addEventListener("click", onRetry);
  }

  // ---- My Reports ----
  var loadedReports = [];
  var reportSearch = "";
  var reportStatus = "all";

  function applyReportFilters() {
    var gridWrap = $("reports-grid-wrap");
    if (!gridWrap) return;

    var q = reportSearch.trim().toLowerCase();
    var filtered = loadedReports.filter(function (r) {
      var st = String(r.status || "draft").toLowerCase();
      var matchStatus = reportStatus === "all" || st === reportStatus;
      var matchQuery = !q || String(r.title || "").toLowerCase().indexOf(q) !== -1;
      return matchStatus && matchQuery;
    });

    if (!filtered.length) {
      gridWrap.innerHTML =
        '<div class="dash-empty">' +
        "<p>" + esc(DASH_CONFIG.reports.noMatch) + "</p>" +
        '<button type="button" id="rep-reset-btn">Clear filters</button>' +
        "</div>";
      var resetBtn = $("rep-reset-btn");
      if (resetBtn) {
        resetBtn.addEventListener("click", function () {
          reportSearch = "";
          reportStatus = "all";
          var si = $("rep-search-input");
          if (si) si.value = "";
          document.querySelectorAll(".rep-filter-btn").forEach(function (b) {
            b.classList.toggle("on", b.getAttribute("data-status") === "all");
          });
          applyReportFilters();
        });
      }
      return;
    }

    var grid = document.createElement("div");
    grid.className = "rep-grid";
    filtered.forEach(function (r) {
      var st = String(r.status || "draft").toLowerCase();
      var card = document.createElement("div");
      card.className = "rep-item";
      card.innerHTML =
        '<div class="rep-top">' +
        '<h3 class="rep-title">' + esc(r.title || "Untitled report") + "</h3>" +
        '<span class="status-chip ' + esc(st) + '">' + esc(st) + "</span>" +
        "</div>" +
        '<div class="rep-meta">' +
        "<span>" + esc(r.page_range || "\u2014") + " pages</span>" +
        "<span>Last edited " + esc(formatDate(r.updated_at)) + "</span>" +
        "</div>" +
        '<div class="rep-actions">' +
        '<button type="button" class="pri" data-act="open">Open</button>' +
        '<button type="button" data-act="dup">Duplicate</button>' +
        '<button type="button" class="rep-del" data-act="del">Delete</button>' +
        "</div>";

      card.querySelector('[data-act="open"]').addEventListener("click", function () {
        handleOpenReport(r);
      });
      card.querySelector('[data-act="dup"]').addEventListener("click", function () {
        handleDuplicateReport(r);
      });
      card.querySelector('[data-act="del"]').addEventListener("click", function () {
        openDeleteDialog(r, this);
      });
      grid.appendChild(card);
    });

    gridWrap.innerHTML = "";
    gridWrap.appendChild(grid);
  }

  function renderReports(reports) {
    loadedReports = reports || [];
    var container = $("reports-body");
    if (!container) return;

    if (!loadedReports.length) {
      container.innerHTML =
        '<div class="dash-empty">' +
        '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<rect x="14" y="8" width="36" height="48" rx="6"/>' +
        '<line x1="22" y1="22" x2="42" y2="22"/>' +
        '<line x1="22" y1="31" x2="42" y2="31"/>' +
        '<line x1="22" y1="40" x2="34" y2="40"/>' +
        "</svg>" +
        "<h3>" + esc(DASH_CONFIG.reports.emptyTitle) + "</h3>" +
        "<p>" + esc(DASH_CONFIG.reports.emptySub) + "</p>" +
        '<a class="btn pri" href="index.html#create">' + esc(DASH_CONFIG.reports.emptyBtn) + "</a>" +
        "</div>";
      return;
    }

    container.innerHTML =
      '<div class="rep-toolbar">' +
      '<div class="rep-search"><label for="rep-search-input" style="position:absolute;left:-9999px">Search reports</label><input type="search" id="rep-search-input" placeholder="Search reports\u2026"></div>' +
      '<div class="rep-filters" role="group" aria-label="Filter by status">' +
      '<button type="button" class="rep-filter-btn on" data-status="all">All</button>' +
      '<button type="button" class="rep-filter-btn" data-status="draft">Draft</button>' +
      '<button type="button" class="rep-filter-btn" data-status="paid">Paid</button>' +
      '<button type="button" class="rep-filter-btn" data-status="downloaded">Downloaded</button>' +
      "</div>" +
      "</div>" +
      '<div id="reports-grid-wrap"></div>';

    var searchEl = $("rep-search-input");
    if (searchEl) {
      searchEl.value = reportSearch;
      searchEl.addEventListener("input", function () {
        reportSearch = searchEl.value;
        applyReportFilters();
      });
    }
    container.querySelectorAll(".rep-filter-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        reportStatus = btn.getAttribute("data-status") || "all";
        container.querySelectorAll(".rep-filter-btn").forEach(function (b) {
          b.classList.toggle("on", b === btn);
        });
        applyReportFilters();
      });
    });

    applyReportFilters();
  }

  function handleOpenReport(report) {
    if (!report || !report.id) return;
    location.href = "index.html?report=" + encodeURIComponent(report.id) + "#create";
  }

  async function handleDuplicateReport(report) {
    if (!report || !report.id) return;
    setNote("reports-note", "", "");
    try {
      var res = await fetch("/api/reports/" + encodeURIComponent(report.id) + "/duplicate", {
        method: "POST",
        credentials: "same-origin"
      });
      if (res.status === 401) {
        location.href = "login.html?next=" + encodeURIComponent(pageFile);
        return;
      }
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok) {
        setNote("reports-note", data.error || "Could not duplicate report.", "err");
        return;
      }
      setNote("reports-note", "Created a new unpaid draft copy.", "ok");
      loadReports();
    } catch (e) {
      setNote("reports-note", "Could not duplicate report right now.", "err");
    }
  }

  async function handleDeleteReport(report) {
    if (!report || !report.id) return;
    setNote("reports-note", "", "");
    var res = await fetch("/api/reports/" + encodeURIComponent(report.id), {
      method: "DELETE",
      credentials: "same-origin"
    });
    if (res.status === 401) {
      location.href = "login.html?next=" + encodeURIComponent(pageFile);
      return;
    }
    if (!res.ok) {
      var data = await res.json().catch(function () { return {}; });
      setNote("reports-note", data.error || "Could not delete report.", "err");
      return;
    }
    setNote("reports-note", "Report deleted.", "ok");
    loadReports();
  }

  function openDeleteDialog(report, triggerBtn) {
    var backdrop = $("del-dialog");
    var titleEl = $("del-report-name");
    var cancelBtn = $("del-cancel");
    var confirmBtn = $("del-confirm");
    if (!backdrop || !cancelBtn || !confirmBtn) return;

    if (titleEl) titleEl.textContent = report.title || "this report";
    backdrop.hidden = false;
    cancelBtn.focus();

    function close() {
      backdrop.hidden = true;
      cancelBtn.disabled = false;
      setBusy(confirmBtn, false, "Delete", "Deleting\u2026", true);
      cancelBtn.removeEventListener("click", onCancel);
      confirmBtn.removeEventListener("click", onConfirm);
      backdrop.removeEventListener("click", onBackdrop);
      document.removeEventListener("keydown", onKey);
      if (triggerBtn && triggerBtn.isConnected) triggerBtn.focus();
    }

    function onCancel() {
      close();
    }

    async function onConfirm() {
      cancelBtn.disabled = true;
      setBusy(confirmBtn, true, "Delete", "Deleting\u2026", true);
      try {
        await handleDeleteReport(report);
      } finally {
        close();
      }
    }

    function onBackdrop(e) {
      if (e.target === backdrop) close();
    }

    function onKey(e) {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      } else if (e.key === "Tab") {
        var focusables = [cancelBtn, confirmBtn];
        var idx = focusables.indexOf(document.activeElement);
        e.preventDefault();
        if (e.shiftKey) {
          focusables[(idx - 1 + focusables.length) % focusables.length].focus();
        } else {
          focusables[(idx + 1) % focusables.length].focus();
        }
      }
    }

    cancelBtn.addEventListener("click", onCancel);
    confirmBtn.addEventListener("click", onConfirm);
    backdrop.addEventListener("click", onBackdrop);
    document.addEventListener("keydown", onKey);
  }

  function loadReports() {
    renderSkeleton("reports-body");
    fetch("/api/reports", { credentials: "same-origin" })
      .then(function (res) {
        if (res.status === 401) {
          location.href = "login.html?next=" + encodeURIComponent(pageFile);
          return null;
        }
        if (!res.ok) throw new Error("Request failed");
        return res.json();
      })
      .then(function (data) {
        if (data) renderReports(data.reports || []);
      })
      .catch(function () {
        renderErrorCard("reports-body", DASH_CONFIG.reports.errorTitle, DASH_CONFIG.reports.errorSub, loadReports);
      });
  }

  // ---- Transactions ----
  function formatAmount(paise, currency) {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: currency || "INR",
      maximumFractionDigits: 2
    }).format((Number(paise) || 0) / 100);
  }

  function renderOrders(orders) {
    var container = $("orders-body");
    if (!container) return;

    if (!orders || !orders.length) {
      container.innerHTML =
        '<div class="dash-empty">' +
        '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<rect x="8" y="16" width="48" height="32" rx="6"/>' +
        '<line x1="8" y1="26" x2="56" y2="26"/>' +
        '<line x1="18" y1="38" x2="32" y2="38"/>' +
        "</svg>" +
        "<h3>" + esc(DASH_CONFIG.orders.emptyTitle) + "</h3>" +
        "<p>" + esc(DASH_CONFIG.orders.emptySub) + "</p>" +
        '<a class="btn pri" href="index.html#create">' + esc(DASH_CONFIG.orders.emptyBtn) + "</a>" +
        "</div>";
      return;
    }

    var rowsHtml = orders
      .map(function (o) {
        var st = String(o.status || "pending").toLowerCase();
        var receipt = o.receipt_url
          ? '<a class="ord-receipt" href="' + esc(o.receipt_url) + '">Receipt</a>'
          : '<span aria-hidden="true">\u2014</span>';
        return (
          "<tr>" +
          '<td data-label="Date">' + esc(formatDate(o.created_at)) + "</td>" +
          '<td data-label="Order ID"><code>' + esc(o.id) + "</code></td>" +
          '<td data-label="Report">' + esc(o.report_title || "\u2014") + "</td>" +
          '<td data-label="Amount">' + esc(formatAmount(o.amount_paise, o.currency)) + "</td>" +
          '<td data-label="Status"><span class="status-chip ' + esc(st) + '">' + esc(st) + "</span></td>" +
          '<td data-label="Receipt">' + receipt + "</td>" +
          "</tr>"
        );
      })
      .join("");

    container.innerHTML =
      '<table class="ord-table">' +
      "<thead><tr><th>Date</th><th>Order ID</th><th>Report</th><th>Amount</th><th>Status</th><th>Receipt</th></tr></thead>" +
      "<tbody>" +
      rowsHtml +
      "</tbody></table>";
  }

  function loadOrders() {
    renderSkeleton("orders-body");
    fetch("/api/orders", { credentials: "same-origin" })
      .then(function (res) {
        if (res.status === 401) {
          location.href = "login.html?next=" + encodeURIComponent(pageFile);
          return null;
        }
        if (!res.ok) throw new Error("Request failed");
        return res.json();
      })
      .then(function (data) {
        if (data) renderOrders(data.orders || []);
      })
      .catch(function () {
        renderErrorCard("orders-body", DASH_CONFIG.orders.errorTitle, DASH_CONFIG.orders.errorSub, loadOrders);
      });
  }

  // ---- Account ----
  function renderAccountHeader(user) {
    var av = $("acct-avatar");
    if (av) {
      av.innerHTML = "";
      if (user.avatar_url) {
        var img = document.createElement("img");
        img.alt = "";
        img.referrerPolicy = "no-referrer";
        img.src = user.avatar_url;
        img.addEventListener("error", function () {
          av.textContent = initialsOf(user.name);
        });
        av.appendChild(img);
      } else {
        av.textContent = initialsOf(user.name);
      }
    }
    if ($("acct-display-name")) $("acct-display-name").textContent = user.name || "";
    if ($("acct-display-email")) $("acct-display-email").textContent = user.email || "";
    if ($("google-badge")) $("google-badge").hidden = !user.google_linked;
  }

  function initAccount(user) {
    renderAccountHeader(user);

    var nameInput = $("acct-name");
    var phoneInput = $("acct-phone");
    var emailInput = $("acct-email");
    if (nameInput) nameInput.value = user.name || "";
    if (phoneInput) phoneInput.value = user.phone || "";
    if (emailInput) emailInput.value = user.email || "";

    var pwSection = $("pw-form-wrap");
    var googleNote = $("pw-google-note");
    if (googleNote) googleNote.textContent = DASH_CONFIG.account.googlePasswordNote;
    if (user.has_password) {
      if (pwSection) pwSection.hidden = false;
      if (googleNote) googleNote.hidden = true;
    } else {
      if (pwSection) pwSection.hidden = true;
      if (googleNote) googleNote.hidden = false;
    }

    wirePasswordToggles();

    var profileForm = $("profile-form");
    if (profileForm) {
      nameInput.addEventListener("input", function () {
        if (nameInput.getAttribute("aria-invalid")) showFieldError("acct-name", validateName(nameInput.value));
      });
      phoneInput.addEventListener("input", function () {
        if (phoneInput.getAttribute("aria-invalid")) showFieldError("acct-phone", validatePhone(phoneInput.value));
      });

      profileForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        setNote("profile-note", "", "");
        var nameErr = validateName(nameInput.value);
        var phoneErr = validatePhone(phoneInput.value);
        showFieldError("acct-name", nameErr);
        showFieldError("acct-phone", phoneErr);
        if (nameErr || phoneErr) {
          $(nameErr ? "acct-name" : "acct-phone").focus();
          return;
        }

        var btn = $("profile-save");
        setBusy(btn, true, "Save changes", "Saving\u2026", false);
        try {
          var res = await fetch("/api/account", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({ name: nameInput.value, phone: phoneInput.value })
          });
          var data = await res.json().catch(function () { return {}; });
          if (!res.ok) {
            if (data.field === "name") showFieldError("acct-name", data.error);
            else if (data.field === "phone") showFieldError("acct-phone", data.error);
            else setNote("profile-note", data.error || "Could not update profile.", "err");
            setBusy(btn, false, "Save changes", "Saving\u2026", false);
            return;
          }
          if (data.user) {
            renderAccountHeader(data.user);
            if (typeof window.ReportDeskRefreshNav === "function") {
              window.ReportDeskRefreshNav(data.user);
            }
            nameInput.value = data.user.name || "";
            phoneInput.value = data.user.phone || "";
          }
          setNote("profile-note", DASH_CONFIG.account.profileSaved, "ok");
        } catch (err) {
          setNote("profile-note", "Could not reach the server. Please try again.", "err");
        } finally {
          setBusy(btn, false, "Save changes", "Saving\u2026", false);
        }
      });
    }

    var pwForm = $("pw-form");
    if (pwForm && user.has_password) {
      var curEl = $("cur-pw");
      var newEl = $("new-pw");
      var confEl = $("conf-pw");
      var hint = $("new-pw-hint");

      newEl.addEventListener("input", function () {
        if (hint) {
          var v = newEl.value || "";
          if (!v) {
            hint.textContent = "At least 8 characters, with a letter and a number.";
            hint.className = "hint";
          } else if (!validatePassword(v)) {
            hint.textContent = "Password strength: good";
            hint.className = "hint ok";
          } else {
            hint.textContent = "Needs 8\u201372 characters, a letter and a number.";
            hint.className = "hint";
          }
        }
        if (newEl.getAttribute("aria-invalid")) showFieldError("new-pw", validatePassword(newEl.value));
      });

      confEl.addEventListener("input", function () {
        if (confEl.getAttribute("aria-invalid")) {
          showFieldError("conf-pw", confEl.value === newEl.value ? "" : "Passwords do not match.");
        }
      });

      pwForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        setNote("pw-note", "", "");
        var curErr = curEl.value ? "" : "Enter your current password.";
        var newErr = validatePassword(newEl.value);
        var confErr = confEl.value === newEl.value ? "" : "Passwords do not match.";
        showFieldError("cur-pw", curErr);
        showFieldError("new-pw", newErr);
        showFieldError("conf-pw", confErr);

        if (curErr || newErr || confErr) {
          $(curErr ? "cur-pw" : newErr ? "new-pw" : "conf-pw").focus();
          return;
        }

        var btn = $("pw-save");
        setBusy(btn, true, "Update password", "Updating\u2026", false);
        try {
          var res = await fetch("/api/account/password", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({
              current_password: curEl.value,
              new_password: newEl.value
            })
          });
          var data = await res.json().catch(function () { return {}; });
          if (!res.ok) {
            if (data.field === "current_password") showFieldError("cur-pw", data.error);
            else if (data.field === "new_password") showFieldError("new-pw", data.error);
            else setNote("pw-note", data.error || "Could not update password.", "err");
            setBusy(btn, false, "Update password", "Updating\u2026", false);
            return;
          }
          pwForm.reset();
          if (hint) {
            hint.textContent = "At least 8 characters, with a letter and a number.";
            hint.className = "hint";
          }
          setNote("pw-note", DASH_CONFIG.account.passwordSaved, "ok");
        } catch (err) {
          setNote("pw-note", "Could not reach the server. Please try again.", "err");
        } finally {
          setBusy(btn, false, "Update password", "Updating\u2026", false);
        }
      });
    }

    var logoutBtn = $("acct-logout");
    if (logoutBtn) {
      logoutBtn.addEventListener("click", async function () {
        logoutBtn.disabled = true;
        try {
          await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
        } finally {
          location.href = "index.html";
        }
      });
    }

    var logoutOthersBtn = $("acct-logout-others");
    if (logoutOthersBtn) {
      logoutOthersBtn.addEventListener("click", async function () {
        setNote("session-note", "", "");
        setBusy(logoutOthersBtn, true, "Log out of all other devices", "Signing out\u2026", true);
        try {
          var res = await fetch("/api/account/logout-others", {
            method: "POST",
            credentials: "same-origin"
          });
          if (!res.ok) throw new Error("Failed");
          setNote("session-note", DASH_CONFIG.account.logoutOthersDone, "ok");
        } catch (err) {
          setNote("session-note", "Could not sign out other devices. Please try again.", "err");
        } finally {
          setBusy(logoutOthersBtn, false, "Log out of all other devices", "Signing out\u2026", true);
        }
      });
    }
  }

  // ---- Help ----
  function initHelp() {
    var head = $("page-heading");
    var sub = $("page-sub");
    if (head) head.textContent = DASH_CONFIG.help.heading;
    if (sub) sub.textContent = DASH_CONFIG.help.sub;

    var searchInput = $("faq-search-input");
    if (searchInput) searchInput.placeholder = DASH_CONFIG.help.searchPlaceholder;

    var supportTitle = $("support-title");
    var supportText = $("support-text");
    var supportEmail = $("support-email");
    if (supportTitle) supportTitle.textContent = DASH_CONFIG.supportTitle;
    if (supportText) supportText.textContent = DASH_CONFIG.supportText;
    if (supportEmail) {
      supportEmail.textContent = DASH_CONFIG.supportEmail;
      supportEmail.href = "mailto:" + DASH_CONFIG.supportEmail;
    }

    var listEl = $("faq-list");
    if (!listEl) return;

    function renderFaqs(query) {
      var q = String(query || "").trim().toLowerCase();
      var matches = DASH_CONFIG.help.faqs.filter(function (item) {
        return !q || item.q.toLowerCase().indexOf(q) !== -1 || item.a.toLowerCase().indexOf(q) !== -1;
      });

      if (!matches.length) {
        listEl.innerHTML = '<div class="dash-empty"><p>' + esc(DASH_CONFIG.help.noMatch) + "</p></div>";
        return;
      }

      listEl.innerHTML = "";
      matches.forEach(function (item, idx) {
        var row = document.createElement("div");
        row.className = "faq-item";

        var panelId = "faq-panel-" + idx;
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "faq-btn";
        btn.setAttribute("aria-expanded", "false");
        btn.setAttribute("aria-controls", panelId);
        btn.innerHTML =
          "<span>" + esc(item.q) + "</span>" +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>';

        var panel = document.createElement("div");
        panel.className = "faq-panel";
        panel.id = panelId;
        panel.innerHTML =
          '<div class="faq-panel-inner"><p class="faq-ans">' + esc(item.a) + "</p></div>";

        btn.addEventListener("click", function () {
          var open = btn.getAttribute("aria-expanded") === "true";
          btn.setAttribute("aria-expanded", open ? "false" : "true");
          panel.classList.toggle("open", !open);
        });

        row.appendChild(btn);
        row.appendChild(panel);
        listEl.appendChild(row);
      });
    }

    renderFaqs("");
    if (searchInput) {
      searchInput.addEventListener("input", function () {
        renderFaqs(searchInput.value);
      });
    }
  }

  // ---- Init ----
  if (page === "help") {
    initHelp();
    return;
  }

  // Expose temporary test helper removal-free? No mock data kept in code; console test can call render if needed
  var ready = window.ReportDeskAuthReady || Promise.resolve(null);
  ready.then(function (user) {
    if (!user) {
      location.href = "login.html?next=" + encodeURIComponent(pageFile);
      return;
    }
    if (page === "reports") {
      if ($("page-heading")) $("page-heading").textContent = DASH_CONFIG.reports.heading;
      if ($("page-sub")) $("page-sub").textContent = DASH_CONFIG.reports.sub;
      loadReports();
    }
    if (page === "orders") {
      if ($("page-heading")) $("page-heading").textContent = DASH_CONFIG.orders.heading;
      if ($("page-sub")) $("page-sub").textContent = DASH_CONFIG.orders.sub;
      loadOrders();
    }
    if (page === "account") {
      if ($("page-heading")) $("page-heading").textContent = DASH_CONFIG.account.heading;
      if ($("page-sub")) $("page-sub").textContent = DASH_CONFIG.account.sub;
      initAccount(user);
    }
  });
})();
