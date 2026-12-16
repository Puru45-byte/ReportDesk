(function () {
  var PAY_COPY = {
    heading: "Unlock your report",
    sub: "One payment unlocks prompts, design, editor, and Word & PDF downloads for this report.",
    includedTitle: "What is included",
    included: [
      "Prompts for every selected page, figure and table",
      "Design settings with live preview",
      "Built-in editor",
      "Word and PDF download"
    ],
    payLabel: "Pay ",
    payBusy: "Opening checkout\u2026",
    verifying: "Confirming payment\u2026",
    pollingMsg: "We are confirming your payment\u2026",
    pollingTimeout: "Your payment is still being confirmed. Check My reports and Transactions shortly \u2014 you will not be charged twice.",
    unlockedMsg: "Payment confirmed! Your report is unlocked.",
    payFoot: "Secure payment by Razorpay. UPI, cards and net banking.",
    lockedRangeNote: "Report length is locked after payment.",
    priceMissing: "Pricing is not configured for this report length yet.",
    saveSaving: "Saving\u2026",
    saveSaved: "Saved",
    saveError: "Could not save"
  };

  var AUTO_RE = /^(index|list of)/i;
  var reportId = null;
  var unlocked = false;
  var lockedRange = null;
  var dirty = false;
  var saving = false;
  var saveTimer = null;
  var pricingCache = null;
  var razorpayScriptPromise = null;
  var creatingReport = false;
  var unlockedBannerText = "";

  var origGo = window.go;
  var origRender = window.render;
  var origNx = window.nx;
  var origSetMode = window.setMode;
  var origMv = window.mv;
  var origAddPg = window.addPg;
  var origCnt = window.cnt;
  var origUpl = window.upl;
  var origDlDocx = window.dlDocx;
  var origDlPdf = window.dlPdf;

  function $(id) {
    return document.getElementById(id);
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function formatINR(paise, currency) {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: currency || "INR",
      maximumFractionDigits: 2
    }).format((Number(paise) || 0) / 100);
  }

  function countPrompts() {
    var pagesCount = (S.pages || []).filter(function (p) {
      return p.on && !AUTO_RE.test(p.t);
    }).length;
    return pagesCount + (Number(S.figs) || 0) + (Number(S.tabs) || 0);
  }

  function ensureSavePill() {
    var pill = $("rd-save-status");
    if (pill) return pill;
    var app = $("app");
    if (!app) return null;
    var wrap = app.querySelector(".wrap");
    var steps = $("steps");
    if (!wrap || !steps) return null;
    var bar = document.createElement("div");
    bar.className = "rd-save-bar noprint";
    pill = document.createElement("span");
    pill.id = "rd-save-status";
    pill.className = "rd-save-pill";
    pill.setAttribute("aria-live", "polite");
    bar.appendChild(pill);
    wrap.insertBefore(bar, steps);
    return pill;
  }

  function setSaveStatus(text, cls) {
    var pill = ensureSavePill();
    if (!pill) return;
    pill.textContent = text || "";
    pill.className = "rd-save-pill" + (cls ? " " + cls : "");
  }

  function buildStatePayload(stepOverride) {
    return {
      step: stepOverride != null ? stepOverride : S.step,
      name: S.name,
      desc: S.desc,
      range: lockedRange || S.range,
      mode: S.mode,
      pages: S.pages,
      figs: S.figs,
      tabs: S.tabs,
      res: S.res,
      cap: S.cap,
      d: S.d
    };
  }

  function applyLoadedReport(data) {
    var rep = data && data.report;
    if (!rep) return;
    reportId = rep.id;
    unlocked = Boolean(rep.unlocked);
    lockedRange = unlocked ? rep.page_range : null;

    var st = rep.state || {};
    S.name = typeof st.name === "string" ? st.name : rep.title || "";
    S.desc = typeof st.desc === "string" ? st.desc : "";
    S.range = rep.page_range || st.range || "10-30";
    S.mode = st.mode === "cus" ? "cus" : "def";
    if (Array.isArray(st.pages) && st.pages.length) {
      S.pages = st.pages.map(function (p) {
        return { t: String(p.t || ""), on: Boolean(p.on) };
      });
    }
    S.figs = Number.isInteger(st.figs) ? st.figs : 3;
    S.tabs = Number.isInteger(st.tabs) ? st.tabs : 2;
    S.res = st.res && typeof st.res === "object" ? st.res : {};
    S.cap = st.cap && typeof st.cap === "object" ? st.cap : {};
    if (st.d && typeof st.d === "object") {
      Object.assign(S.d, st.d);
    }
    S.img = data.images && typeof data.images === "object" ? data.images : {};
    S.step = Number.isInteger(st.step) ? st.step : 1;
    if (!unlocked && S.step > 3) S.step = 3;
    dirty = false;
  }

  async function saveNow(extraBody) {
    if (!reportId) return null;
    clearTimeout(saveTimer);
    saveTimer = null;
    saving = true;
    setSaveStatus(PAY_COPY.saveSaving, "");
    try {
      var body = Object.assign({ state: buildStatePayload() }, extraBody || {});
      var res = await fetch("/api/reports/" + encodeURIComponent(reportId), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(body)
      });
      if (res.status === 401) {
        location.href = "login.html?next=" + encodeURIComponent("index.html#create");
        return null;
      }
      if (!res.ok) {
        setSaveStatus(PAY_COPY.saveError, "err");
        return null;
      }
      var data = await res.json();
      if (data && data.report) {
        unlocked = Boolean(data.report.unlocked);
        if (unlocked) lockedRange = data.report.page_range;
      }
      dirty = false;
      setSaveStatus(PAY_COPY.saveSaved, "ok");
      return data;
    } catch (e) {
      setSaveStatus(PAY_COPY.saveError, "err");
      return null;
    } finally {
      saving = false;
    }
  }

  function scheduleAutosave() {
    if (!reportId) return;
    dirty = true;
    setSaveStatus(PAY_COPY.saveSaving, "");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      saveNow();
    }, 1500);
  }

  async function fetchPricing() {
    if (pricingCache) return pricingCache;
    var res = await fetch("/api/pricing", { credentials: "same-origin" });
    if (!res.ok) throw new Error("Could not load pricing");
    pricingCache = await res.json();
    return pricingCache;
  }

  function loadRazorpayScript() {
    if (window.Razorpay) return Promise.resolve();
    if (razorpayScriptPromise) return razorpayScriptPromise;
    razorpayScriptPromise = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = "https://checkout.razorpay.com/v1/checkout.js";
      s.async = true;
      s.onload = function () {
        resolve();
      };
      s.onerror = function () {
        razorpayScriptPromise = null;
        reject(new Error("Could not load Razorpay Checkout."));
      };
      document.head.appendChild(s);
    });
    return razorpayScriptPromise;
  }

  function setPayError(msg, isOk) {
    var box = $("pay-note");
    if (!box) return;
    box.textContent = msg || "";
    box.className = "note" + (isOk ? " ok" : msg ? " err" : "");
  }

  function setPayButtonBusy(btn, busy, label) {
    if (!btn) return;
    btn.disabled = busy;
    if (busy) {
      btn.innerHTML = '<span class="pay-spinner" aria-hidden="true"></span><span>' + esc(label) + "</span>";
    } else {
      btn.textContent = label;
    }
  }

  async function pollForUnlock(btn, idleLabel) {
    setPayError(PAY_COPY.pollingMsg, false);
    setPayButtonBusy(btn, true, PAY_COPY.verifying);
    var deadline = Date.now() + 60000;
    while (Date.now() < deadline) {
      await new Promise(function (r) {
        setTimeout(r, 3000);
      });
      try {
        var r = await fetch("/api/reports/" + encodeURIComponent(reportId), {
          credentials: "same-origin"
        });
        if (r.ok) {
          var data = await r.json();
          if (data && data.report && data.report.unlocked) {
            unlocked = true;
            lockedRange = data.report.page_range;
            unlockedBannerText = PAY_COPY.unlockedMsg;
            S.step = 4;
            S.anim = 1;
            window.render();
            return;
          }
        }
      } catch (e) {
        // Keep polling until deadline
      }
    }
    setPayError(PAY_COPY.pollingTimeout, true);
    setPayButtonBusy(btn, false, idleLabel);
  }

  async function startCheckout(btn, idleLabel) {
    setPayError("", false);
    if (!reportId) {
      setPayError("Please save your project details first.", false);
      return;
    }
    setPayButtonBusy(btn, true, PAY_COPY.payBusy);
    try {
      await saveNow();
      var orderRes = await fetch("/api/payments/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ report_id: reportId })
      });
      var orderData = await orderRes.json().catch(function () {
        return {};
      });

      if (orderRes.status === 409 && orderData.already_paid) {
        unlocked = true;
        lockedRange = S.range;
        unlockedBannerText = PAY_COPY.unlockedMsg;
        S.step = 4;
        S.anim = 1;
        window.render();
        return;
      }

      if (!orderRes.ok) {
        setPayError(orderData.error || "Could not start payment.", false);
        setPayButtonBusy(btn, false, idleLabel);
        return;
      }

      await loadRazorpayScript();
      var themeColor = getComputedStyle(document.documentElement).getPropertyValue("--g1").trim() || "#0B63D8";

      var rzp = new window.Razorpay({
        key: orderData.key_id,
        amount: orderData.amount,
        currency: orderData.currency,
        name: "ReportDesk",
        description: (S.name || "College project report").slice(0, 100),
        order_id: orderData.order_id,
        prefill: orderData.prefill || {},
        theme: { color: themeColor },
        modal: {
          ondismiss: function () {
            setPayButtonBusy(btn, false, idleLabel);
          }
        },
        handler: async function (response) {
          setPayButtonBusy(btn, true, PAY_COPY.verifying);
          try {
            var vRes = await fetch("/api/payments/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "same-origin",
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature
              })
            });
            var vData = await vRes.json().catch(function () {
              return {};
            });
            if (vRes.ok && vData.unlocked) {
              unlocked = true;
              lockedRange = S.range;
              unlockedBannerText = PAY_COPY.unlockedMsg;
              S.step = 4;
              S.anim = 1;
              await saveNow();
              window.render();
              return;
            }
            if (vRes.status >= 500) {
              await pollForUnlock(btn, idleLabel);
              return;
            }
            setPayError(vData.error || "Could not verify payment. Please try again.", false);
            setPayButtonBusy(btn, false, idleLabel);
          } catch (netErr) {
            await pollForUnlock(btn, idleLabel);
          }
        }
      });

      rzp.on("payment.failed", function (resp) {
        var msg =
          (resp && resp.error && (resp.error.description || resp.error.reason)) ||
          "Payment could not be completed. Please try again.";
        setPayError(msg, false);
        setPayButtonBusy(btn, false, idleLabel);
      });

      rzp.open();
    } catch (err) {
      setPayError(err && err.message ? err.message : "Could not start payment.", false);
      setPayButtonBusy(btn, false, idleLabel);
    }
  }

  function renderPaywall() {
    if (typeof window.stepsBar === "function") window.stepsBar();
    var pn = $("panel");
    if (!pn) return;

    pn.dataset.s = "pay";
    pn.style.setProperty("--p", "55%");
    pn.classList.toggle("ani", !!S.anim);
    S.anim = 0;

    var promptTotal = countPrompts();
    var includedHtml = PAY_COPY.included
      .map(function (item) {
        return "<li>" + esc(item) + "</li>";
      })
      .join("");

    pn.innerHTML =
      "<h2>" + esc(PAY_COPY.heading) + "</h2>" +
      '<p class="sub">' + esc(PAY_COPY.sub) + "</p>" +
      '<div class="note" id="pay-note" role="alert" aria-live="polite"></div>' +
      '<div class="pay-summary">' +
      '<div class="pay-stat"><small>Project</small><b>' + esc(S.name || "Untitled report") + "</b></div>" +
      '<div class="pay-stat"><small>Report length</small><b>' + esc(S.range) + " pages</b></div>" +
      '<div class="pay-stat"><small>Prompts included</small><b>' + esc(promptTotal) + "</b></div>" +
      '<div class="pay-stat price"><small>Price</small><b id="pay-price">Loading\u2026</b></div>' +
      "</div>" +
      '<p class="pay-inc-title">' + esc(PAY_COPY.includedTitle) + "</p>" +
      '<ul class="ticks pay-ticks">' + includedHtml + "</ul>" +
      '<div class="pay-actions">' +
      '<button type="button" id="pay-back">Back</button>' +
      '<button type="button" class="pri pay-btn" id="pay-now" disabled>Pay</button>' +
      "</div>" +
      '<p class="pay-foot">' + esc(PAY_COPY.payFoot) +
      ' <a href="terms.html">Terms</a> &middot; <a href="privacy.html">Privacy</a> &middot; <a href="help.html">Help</a></p>';

    var backBtn = $("pay-back");
    if (backBtn) {
      backBtn.addEventListener("click", function () {
        S.step = 3;
        S.anim = 1;
        window.render();
        window.scrollTo(0, 0);
      });
    }

    var payBtn = $("pay-now");
    fetchPricing()
      .then(function (pricing) {
        var paise = pricing && pricing.slabs ? pricing.slabs[S.range] : null;
        var priceEl = $("pay-price");
        if (typeof paise === "number" && paise > 0) {
          var formatted = formatINR(paise, pricing.currency || "INR");
          if (priceEl) priceEl.textContent = formatted;
          var label = PAY_COPY.payLabel + formatted;
          if (payBtn) {
            payBtn.textContent = label;
            payBtn.disabled = false;
            payBtn.addEventListener("click", function () {
              startCheckout(payBtn, label);
            });
          }
        } else {
          if (priceEl) priceEl.textContent = "Not set";
          setPayError(PAY_COPY.priceMissing, false);
          if (payBtn) payBtn.disabled = true;
        }
      })
      .catch(function () {
        var priceEl = $("pay-price");
        if (priceEl) priceEl.textContent = "\u2014";
        setPayError("Could not load pricing. Please refresh and try again.", false);
      });
  }

  function applyStep1Lock() {
    if (!unlocked || S.step !== 1) return;
    var pn = $("panel");
    if (!pn) return;
    var opts = pn.querySelector(".opts");
    if (!opts) return;
    opts.querySelectorAll("button.opt").forEach(function (btn) {
      btn.disabled = true;
      btn.classList.add("locked");
      btn.removeAttribute("onclick");
    });
    var note = document.createElement("p");
    note.className = "rd-locked-note";
    note.textContent = PAY_COPY.lockedRangeNote;
    opts.insertAdjacentElement("afterend", note);
  }

  function showUnlockedBanner() {
    if (!unlockedBannerText) return;
    var pn = $("panel");
    if (!pn) return;
    var note = document.createElement("div");
    note.className = "note ok";
    note.textContent = unlockedBannerText;
    pn.prepend(note);
    unlockedBannerText = "";
  }

  var autoFilledCaps = {};

  function figureTitleFromFile(filename) {
    var base = String(filename || "")
      .replace(/\.[^/.]+$/, "")
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 180);
    if (!base) return "";
    return base.charAt(0).toUpperCase() + base.slice(1);
  }

  function enhanceFigureUpload() {
    if (S.step !== 4) return;
    var fi = $("fi");
    if (!fi || fi.dataset.rdEnhanced === "1") return;

    var figKey = "";
    if (typeof window.items === "function") {
      var list = window.items();
      if (list && list[S.sel] && list[S.sel].y === "fig") figKey = list[S.sel].k || "";
    }
    if (!figKey) {
      var m = (fi.getAttribute("onchange") || "").match(/upl\(this,'([^']+)'\)/);
      if (m) figKey = m[1];
    }

    var capLbl = document.querySelector('label[for="cap"]');
    if (capLbl) capLbl.textContent = "Figure name";
    var capInp = $("cap");
    if (capInp && !capInp.placeholder) {
      capInp.placeholder = "Auto-filled from image name (editable)";
    }

    var lbl = fi.previousElementSibling;
    if (lbl && lbl.tagName === "LABEL" && lbl.getAttribute("for") === "fi") {
      lbl.classList.add("rd-fig-label");
    }

    var parent = fi.parentNode;
    var imgPrev = parent ? parent.querySelector(".imgprev") : null;

    fi.classList.add("rd-fi-hidden");
    fi.tabIndex = -1;
    fi.setAttribute("aria-hidden", "true");
    fi.dataset.rdEnhanced = "1";

    var svgUpload =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>' +
      '<polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>';
    var svgUploadLg =
      '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<rect x="3" y="3" width="18" height="18" rx="3"/>' +
      '<circle cx="8.5" cy="8.5" r="1.5"/>' +
      '<path d="M21 15l-5-5L5 21"/></svg>';
    var svgCheck =
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<polyline points="20 6 9 17 4 12"/></svg>';
    var svgTrash =
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<polyline points="3 6 5 6 21 6"/>' +
      '<path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>' +
      '<path d="M10 11v6"/><path d="M14 11v6"/></svg>';

    function wireDrop(target) {
      target.addEventListener("dragenter", function (e) {
        e.preventDefault();
        target.classList.add("drag");
      });
      target.addEventListener("dragover", function (e) {
        e.preventDefault();
        target.classList.add("drag");
      });
      target.addEventListener("dragleave", function (e) {
        if (!target.contains(e.relatedTarget)) target.classList.remove("drag");
      });
      target.addEventListener("drop", function (e) {
        e.preventDefault();
        target.classList.remove("drag");
        var files = e.dataTransfer && e.dataTransfer.files;
        var file = files && files[0];
        if (!file) return;
        if (file.type && file.type.indexOf("image/") !== 0) {
          if (typeof window.alert2 === "function") {
            window.alert2("Please choose a PNG, JPG, WebP, or GIF image.");
          }
          return;
        }
        if (figKey) window.upl({ files: [file], value: "" }, figKey);
      });
    }

    if (imgPrev) {
      var card = document.createElement("div");
      card.className = "rd-fig-card";

      var head = document.createElement("div");
      head.className = "rd-fig-head";
      head.innerHTML =
        '<span class="rd-fig-badge">' + svgCheck + '<span>Image ready</span></span>' +
        '<span class="rd-fig-hint">Drop a new file to replace</span>';

      var preview = document.createElement("div");
      preview.className = "rd-fig-preview";

      var actions = document.createElement("div");
      actions.className = "rd-fig-actions";

      var replaceBtn = document.createElement("button");
      replaceBtn.type = "button";
      replaceBtn.className = "btn pri";
      replaceBtn.innerHTML = svgUpload + "<span>Replace image</span>";
      replaceBtn.addEventListener("click", function () {
        fi.click();
      });

      var removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "btn rd-fig-remove";
      removeBtn.innerHTML = svgTrash + "<span>Remove</span>";
      removeBtn.addEventListener("click", function () {
        if (figKey && S.img) delete S.img[figKey];
        if (figKey && S.cap && autoFilledCaps[figKey] && S.cap[figKey] === autoFilledCaps[figKey]) {
          delete S.cap[figKey];
          delete autoFilledCaps[figKey];
          scheduleAutosave();
        }
        if (reportId && figKey) {
          setSaveStatus(PAY_COPY.saveSaving, "");
          fetch("/api/reports/" + encodeURIComponent(reportId) + "/images/" + encodeURIComponent(figKey), {
            method: "DELETE",
            credentials: "same-origin"
          })
            .then(function (r) {
              setSaveStatus(r.ok ? PAY_COPY.saveSaved : PAY_COPY.saveError, r.ok ? "ok" : "err");
            })
            .catch(function () {
              setSaveStatus(PAY_COPY.saveError, "err");
            });
        }
        window.render();
      });

      actions.appendChild(replaceBtn);
      actions.appendChild(removeBtn);

      fi.parentNode.insertBefore(card, fi.nextSibling);
      preview.appendChild(imgPrev);
      card.appendChild(head);
      card.appendChild(preview);
      card.appendChild(actions);
      wireDrop(card);
    } else {
      var zone = document.createElement("div");
      zone.className = "rd-dropzone";
      zone.innerHTML =
        '<div class="rd-dropzone-ico" aria-hidden="true">' + svgUploadLg + "</div>" +
        '<p class="rd-dropzone-title">Drag &amp; drop your figure here</p>' +
        '<p class="rd-dropzone-sub">PNG, JPG, WebP or GIF up to 3 MB</p>' +
        '<button type="button" class="btn pri rd-upload-cta">' + svgUpload + "<span>Choose image</span></button>";

      zone.addEventListener("click", function () {
        fi.click();
      });

      fi.parentNode.insertBefore(zone, fi.nextSibling);
      wireDrop(zone);
    }
  }

  // Wrap render() so S.step >= 4 is always gated when !unlocked
  window.render = function () {
    ensureSavePill();
    if (S.step >= 4 && !unlocked) {
      renderPaywall();
      return;
    }
    origRender();
    enhanceFigureUpload();
    applyStep1Lock();
    showUnlockedBanner();
  };

  // Wrap nx() to create draft on Step 1 -> 2 and autosave on step transitions
  window.nx = async function (d) {
    if (S.step === 1 && d > 0) {
      if (!S.name.trim()) {
        origNx(d);
        return;
      }
      if (!reportId) {
        if (creatingReport) return;
        creatingReport = true;
        var nextBtn = document.querySelector("#panel .nav .pri");
        if (nextBtn) nextBtn.disabled = true;
        setSaveStatus(PAY_COPY.saveSaving, "");
        try {
          var res = await fetch("/api/reports", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify(buildStatePayload(2))
          });
          if (res.status === 401) {
            location.href = "login.html?next=" + encodeURIComponent("index.html#create");
            return;
          }
          var data = await res.json().catch(function () {
            return {};
          });
          if (!res.ok || !data.report) {
            setSaveStatus(PAY_COPY.saveError, "err");
            if (typeof window.alert2 === "function") {
              window.alert2(data.error || "Could not create report draft.");
            }
            if (nextBtn) nextBtn.disabled = false;
            return;
          }
          reportId = data.report.id;
          unlocked = Boolean(data.report.unlocked);
          history.replaceState(null, "", "index.html?report=" + encodeURIComponent(reportId) + "#create");
          setSaveStatus(PAY_COPY.saveSaved, "ok");
          S.step = 2;
          S.anim = 1;
          window.render();
          window.scrollTo(0, 0);
        } catch (err) {
          setSaveStatus(PAY_COPY.saveError, "err");
          if (nextBtn) nextBtn.disabled = false;
        } finally {
          creatingReport = false;
        }
        return;
      }
    }

    if (S.step === 1 && unlocked && lockedRange) {
      S.range = lockedRange;
    }

    origNx(d);
    if (reportId) {
      saveNow();
    }
  };

  // Wrap go() so opening the wizard requires login
  window.go = function (v, id) {
    if (v !== "app") {
      origGo(v, id);
      return;
    }
    (window.ReportDeskAuthReady || Promise.resolve(null)).then(function (user) {
      if (!user) {
        location.href = "login.html?next=" + encodeURIComponent("index.html#create");
        return;
      }
      origGo("app", id);
    });
  };

  // Wrap wizard step mutators for autosave
  window.setMode = function (m) {
    origSetMode(m);
    scheduleAutosave();
  };
  window.mv = function (i, d) {
    origMv(i, d);
    scheduleAutosave();
  };
  window.addPg = function () {
    origAddPg();
    scheduleAutosave();
  };
  window.cnt = function (k, d) {
    origCnt(k, d);
    scheduleAutosave();
  };

  window.upl = function (el, k) {
    var f = el && el.files && el.files[0];
    if (!f) return;
    if (f.size > 3 * 1024 * 1024) {
      if (typeof window.alert2 === "function") window.alert2("Image must be 3 MB or smaller.");
      el.value = "";
      return;
    }
    var curCap = (S.cap && S.cap[k]) ? String(S.cap[k]).trim() : "";
    if (!curCap || (autoFilledCaps[k] && S.cap[k] === autoFilledCaps[k])) {
      var autoTitle = figureTitleFromFile(f.name);
      if (autoTitle) {
        if (!S.cap) S.cap = {};
        S.cap[k] = autoTitle;
        autoFilledCaps[k] = autoTitle;
        var capInp = $("cap");
        if (capInp) capInp.value = autoTitle;
        scheduleAutosave();
      }
    }
    origUpl(el, k);
    if (!reportId) return;
    setSaveStatus(PAY_COPY.saveSaving, "");
    fetch("/api/reports/" + encodeURIComponent(reportId) + "/images/" + encodeURIComponent(k), {
      method: "PUT",
      headers: { "Content-Type": f.type || "application/octet-stream" },
      credentials: "same-origin",
      body: f
    })
      .then(function (r) {
        if (r.ok) {
          setSaveStatus(PAY_COPY.saveSaved, "ok");
        } else {
          setSaveStatus(PAY_COPY.saveError, "err");
        }
      })
      .catch(function () {
        setSaveStatus(PAY_COPY.saveError, "err");
      });
  };

  // Mark status as 'downloaded' after Word/PDF downloads when unlocked
  window.dlDocx = async function () {
    await origDlDocx();
    if (reportId && unlocked) saveNow({ downloaded: true });
  };
  window.dlPdf = async function () {
    await origDlPdf();
    if (reportId && unlocked) saveNow({ downloaded: true });
  };

  // Listen for typing/changes inside #panel
  var panel = $("panel");
  if (panel) {
    panel.addEventListener("input", function () {
      if (S.step < 6) scheduleAutosave();
    });
    panel.addEventListener("change", function (e) {
      if (e.target && e.target.id === "fi") return;
      if (S.step < 6) scheduleAutosave();
    });
    panel.addEventListener("click", function (e) {
      var opt = e.target && e.target.closest && e.target.closest(".opt");
      if (opt && !unlocked) scheduleAutosave();
    });
  }

  window.addEventListener("beforeunload", function (e) {
    if (dirty || saving) {
      e.preventDefault();
      e.returnValue = "";
    }
  });

  // Initial load gate: if #create or ?report=<id>, verify login and load report
  var params = new URLSearchParams(location.search);
  var initialReportId = params.get("report");
  var wantsWizard = location.hash === "#create" || Boolean(initialReportId);

  if (wantsWizard) {
    var appEl = $("app");
    if (appEl) appEl.style.visibility = "hidden";

    (window.ReportDeskAuthReady || Promise.resolve(null)).then(async function (user) {
      if (!user) {
        location.href = "login.html?next=" + encodeURIComponent("index.html#create");
        return;
      }
      if (initialReportId) {
        try {
          var res = await fetch("/api/reports/" + encodeURIComponent(initialReportId), {
            credentials: "same-origin"
          });
          if (res.status === 401) {
            location.href = "login.html?next=" + encodeURIComponent("index.html#create");
            return;
          }
          if (res.ok) {
            var data = await res.json();
            applyLoadedReport(data);
            setSaveStatus(PAY_COPY.saveSaved, "ok");
          } else {
            history.replaceState(null, "", "index.html#create");
          }
        } catch (err) {
          // Stay on fresh Step 1 if fetch failed
        }
      }
      if (appEl) appEl.style.visibility = "";
      origGo("app");
    });
  }
})();
