/**
 * ReportDesk Page & Word Budget Module (window.RDBudget)
 *
 * DEFINITION:
 *   S.range (e.g. "10-15") counts NUMBERED pages only:
 *   from the Abstract page (page 1) through the last page.
 *   The title page, Index, List of figures, and List of tables are NOT counted.
 *
 * Public API exported on window.RDBudget:
 *   - BUDGET_CFG                          Single configuration object
 *   - wordsPerPage(state)                 Effective words/page scaled by font size & line spacing
 *   - parseRange(rangeStr)                Returns { min, max, target } using TARGET_RATIO
 *   - countWords(text)                    Counts pasted words, excluding [Figure N]/[Table N] marker lines
 *   - computeBudgets(state)               Allocates whole pages per section & rounded word targets
 *   - forItem(state, item)                Looks up the budget entry for a step-4 item
 *   - estimateProgress(state)             Estimates current numbered pages & meter status ("ok"|"warn"|"err")
 *   - buildAdjustPrompt(title, txt, n)    Builds a copy-ready rewrite prompt (no AI calls)
 *   - updateStep6Banner()                 Reads real fixNums() labels and updates #s6banner
 */
(function (global) {
  "use strict";

  var BUDGET_CFG = {
    RANGE_COUNTS: "numbered",
    WORDS_PER_PAGE: 500,
    BASE_FS: 12,
    BASE_LS: 1.5,
    FILL_FACTOR: 0.85,
    TARGET_RATIO: 0.9,
    ABSTRACT_PAGES: 1,
    ABSTRACT_MAX_WORDS: 100,
    REFERENCES_PAGES: 1,
    FIGURE_PAGES: 0.5,
    TABLE_PAGES: 0.4,
    WEIGHTS: {
      "introduction": 0.12,
      "literature survey": 0.14,
      "project objectives": 0.08,
      "basic theory": 0.16,
      "proposed design": 0.18,
      "expected output": 0.14,
      "conclusion": 0.08
    }
  };

  var AUTO_RE = /^(index|list of)/i;
  var ABSTRACT_RE = /abstract/i;
  var REFERENCES_RE = /reference|bibliograph/i;
  var MARKER_RE = /^\s*\[\s*(figure|fig\.?|table)\s*(\d+)\s*\]\s*\.?\s*$/i;

  function roundTo50(n) {
    return Math.max(50, Math.round(n / 50) * 50);
  }

  function wordsPerPage(state) {
    var d = (state && state.d) || {};
    var fs = parseFloat(d.fs);
    var ls = parseFloat(d.ls);
    if (!isFinite(fs) || fs <= 0) fs = BUDGET_CFG.BASE_FS;
    if (!isFinite(ls) || ls <= 0) ls = BUDGET_CFG.BASE_LS;
    // Scale by font size (width & line height) and line spacing relative to 12pt / 1.5
    var scaled =
      BUDGET_CFG.WORDS_PER_PAGE *
      Math.pow(BUDGET_CFG.BASE_FS / fs, 1.6) *
      (BUDGET_CFG.BASE_LS / ls);
    return Math.max(200, Math.min(1200, Math.round(scaled)));
  }

  function parseRange(rangeStr) {
    var m = String(rangeStr || "10-30").match(/(\d+)\s*[-–]\s*(\d+)/);
    var min = m ? parseInt(m[1], 10) : 10;
    var max = m ? parseInt(m[2], 10) : 30;
    if (max < min) max = min;
    return {
      min: min,
      max: max,
      target: max * BUDGET_CFG.TARGET_RATIO
    };
  }

  function countWords(text) {
    var lines = String(text || "").split(/\r?\n/);
    var total = 0;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;
      if (MARKER_RE.test(line.replace(/[*_`]/g, ""))) continue;
      var words = line.split(/\s+/).filter(Boolean);
      total += words.length;
    }
    return total;
  }

  function matchWeight(title) {
    var lower = String(title || "").toLowerCase();
    var keys = Object.keys(BUDGET_CFG.WEIGHTS);
    for (var i = 0; i < keys.length; i++) {
      if (lower.indexOf(keys[i]) !== -1) {
        return BUDGET_CFG.WEIGHTS[keys[i]];
      }
    }
    return null;
  }

  function allocateWholePages(totalPages, normWeights) {
    var n = normWeights.length;
    var alloc = new Array(n);
    var locked = new Array(n);
    for (var i = 0; i < n; i++) {
      alloc[i] = 0;
      locked[i] = false;
    }

    var remainingPages = Math.max(n, Math.round(totalPages));

    // Lock sections whose proportional share would fall below 1 page
    var changed = true;
    while (changed) {
      changed = false;
      var unlockedWeight = 0;
      for (i = 0; i < n; i++) {
        if (!locked[i]) unlockedWeight += normWeights[i];
      }
      if (unlockedWeight <= 0) break;
      for (i = 0; i < n; i++) {
        if (locked[i]) continue;
        var share = remainingPages * (normWeights[i] / unlockedWeight);
        if (share < 1) {
          alloc[i] = 1;
          locked[i] = true;
          remainingPages -= 1;
          changed = true;
        }
      }
    }

    // Largest-remainder apportionment across unlocked sections
    var unlocked = [];
    var unlockedSum = 0;
    for (i = 0; i < n; i++) {
      if (!locked[i]) {
        unlocked.push(i);
        unlockedSum += normWeights[i];
      }
    }

    if (unlocked.length) {
      var rems = [];
      var assigned = 0;
      for (var u = 0; u < unlocked.length; u++) {
        var idx = unlocked[u];
        var exact = unlockedSum > 0 ? remainingPages * (normWeights[idx] / unlockedSum) : remainingPages / unlocked.length;
        var floored = Math.max(1, Math.floor(exact));
        alloc[idx] = floored;
        assigned += floored;
        rems.push({ idx: idx, rem: exact - floored });
      }
      var left = remainingPages - assigned;
      rems.sort(function (a, b) {
        return b.rem - a.rem;
      });
      for (u = 0; u < left && u < rems.length; u++) {
        alloc[rems[u].idx] += 1;
      }
    }

    return alloc;
  }

  function computeBudgets(state) {
    var s = state || {};
    var range = parseRange(s.range);
    var wpp = wordsPerPage(s);
    var effWpp = wpp * BUDGET_CFG.FILL_FACTOR;
    var figs = Math.max(0, Number(s.figs) || 0);
    var tabs = Math.max(0, Number(s.tabs) || 0);
    var pages = Array.isArray(s.pages) ? s.pages : [];

    var byKey = {};
    var bodyList = [];
    var hasAbstract = false;
    var hasReferences = false;

    for (var i = 0; i < pages.length; i++) {
      var p = pages[i];
      if (!p || !p.on || AUTO_RE.test(p.t)) continue;
      var k = "p" + i;
      if (ABSTRACT_RE.test(p.t)) {
        hasAbstract = true;
        byKey[k] = {
          k: k,
          title: p.t,
          pages: BUDGET_CFG.ABSTRACT_PAGES,
          words: BUDGET_CFG.ABSTRACT_MAX_WORDS,
          maxWords: BUDGET_CFG.ABSTRACT_MAX_WORDS,
          fixed: true,
          kind: "abstract"
        };
      } else if (REFERENCES_RE.test(p.t)) {
        hasReferences = true;
        byKey[k] = {
          k: k,
          title: p.t,
          pages: BUDGET_CFG.REFERENCES_PAGES,
          words: roundTo50(BUDGET_CFG.REFERENCES_PAGES * effWpp),
          fixed: true,
          kind: "references"
        };
      } else {
        bodyList.push({ k: k, title: p.t, weight: matchWeight(p.t) });
      }
    }

    var fixedPages =
      (hasAbstract ? BUDGET_CFG.ABSTRACT_PAGES : 0) +
      (hasReferences ? BUDGET_CFG.REFERENCES_PAGES : 0);
    var mediaPages = figs * BUDGET_CFG.FIGURE_PAGES + tabs * BUDGET_CFG.TABLE_PAGES;
    var availableForBody = Math.max(
      bodyList.length,
      Math.round(range.target - fixedPages - mediaPages)
    );

    if (bodyList.length) {
      var knownSum = 0;
      var knownCount = 0;
      var customCount = 0;
      for (i = 0; i < bodyList.length; i++) {
        if (bodyList[i].weight != null) {
          knownSum += bodyList[i].weight;
          knownCount += 1;
        } else {
          customCount += 1;
        }
      }

      var customWeight = 0;
      if (customCount > 0) {
        var leftover = 1 - knownSum;
        if (leftover >= 0.04 * customCount) {
          customWeight = leftover / customCount;
        } else if (knownCount > 0) {
          customWeight = knownSum / knownCount;
        } else {
          customWeight = 1 / customCount;
        }
      }

      var rawWeights = bodyList.map(function (b) {
        return b.weight != null ? b.weight : customWeight;
      });
      var totalW = rawWeights.reduce(function (acc, val) {
        return acc + val;
      }, 0);
      var normWeights = rawWeights.map(function (w) {
        return totalW > 0 ? w / totalW : 1 / bodyList.length;
      });

      var allocPages = allocateWholePages(availableForBody, normWeights);
      for (i = 0; i < bodyList.length; i++) {
        var pgCount = allocPages[i];
        byKey[bodyList[i].k] = {
          k: bodyList[i].k,
          title: bodyList[i].title,
          pages: pgCount,
          words: roundTo50(pgCount * effWpp),
          fixed: false,
          kind: "body"
        };
      }
    }

    return {
      range: range,
      wpp: wpp,
      effWpp: effWpp,
      byKey: byKey
    };
  }

  function forItem(state, item) {
    if (!item || item.y !== "page") return null;
    var res = computeBudgets(state);
    return res.byKey[item.k] || null;
  }

  function estimateProgress(state) {
    var s = state || {};
    var range = parseRange(s.range);
    var wpp = wordsPerPage(s);
    var effWpp = wpp * BUDGET_CFG.FILL_FACTOR;
    var figs = Math.max(0, Number(s.figs) || 0);
    var tabs = Math.max(0, Number(s.tabs) || 0);
    var pages = Array.isArray(s.pages) ? s.pages : [];
    var resMap = s.res || {};

    var textPages = 0;
    var hasAbstract = false;
    for (var i = 0; i < pages.length; i++) {
      var p = pages[i];
      if (!p || !p.on || AUTO_RE.test(p.t)) continue;
      if (ABSTRACT_RE.test(p.t)) {
        hasAbstract = true;
        continue;
      }
      var w = countWords(resMap["p" + i] || "");
      if (w > 0) {
        textPages += Math.ceil(w / effWpp);
      }
    }

    var absPages = hasAbstract ? BUDGET_CFG.ABSTRACT_PAGES : 0;
    var mediaPages = Math.ceil(figs * BUDGET_CFG.FIGURE_PAGES + tabs * BUDGET_CFG.TABLE_PAGES);
    var est = Math.round(textPages + absPages + mediaPages);

    var status = "err";
    if (est >= range.min && est <= range.max) {
      status = "ok";
    } else if (est >= range.min - 2 && est <= range.max + 2) {
      status = "warn";
    }

    return {
      pages: est,
      min: range.min,
      max: range.max,
      status: status
    };
  }

  function buildAdjustPrompt(title, text, targetWords) {
    var n = roundTo50(targetWords || 300);
    var clean = String(text || "").trim();
    return (
      "Rewrite the text below" +
      (title ? ' for the "' + title + '" section' : "") +
      " to about " +
      n +
      " words. Keep the same facts, tone and structure. Plain paragraphs only.\n\n" +
      clean
    );
  }

  function escHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function countEditorSectionWords(secIdx) {
    var pgs = document.querySelectorAll('#doc .pg[data-sec="' + secIdx + '"] .pc');
    var total = 0;
    for (var i = 0; i < pgs.length; i++) {
      var kids = pgs[i].children;
      for (var j = 0; j < kids.length; j++) {
        if (kids[j].tagName === "P" && !kids[j].classList.contains("ph")) {
          total += countWords(kids[j].textContent || "");
        }
      }
    }
    return total;
  }

  function updateStep6Banner() {
    var s = global.S;
    if (!s || s.step !== 6) return;
    var panel = document.getElementById("panel");
    var doc = document.getElementById("doc");
    if (!panel || !doc) return;

    // Count real numbered pages from .fn labels populated by fixNums()
    var fns = doc.querySelectorAll(".pg .fn");
    var maxNum = 0;
    var decCount = 0;
    for (var i = 0; i < fns.length; i++) {
      var txt = (fns[i].textContent || "").trim();
      if (/^\d+$/.test(txt)) {
        decCount += 1;
        var val = parseInt(txt, 10);
        if (val > maxNum) maxNum = val;
      }
    }
    var realPages = maxNum || decCount;
    var range = parseRange(s.range);

    var banner = document.getElementById("s6banner");
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "s6banner";
      banner.className = "note s6-banner noprint";
      var tools = panel.querySelector(".tools");
      if (tools) panel.insertBefore(banner, tools);
      else panel.prepend(banner);
    }

    if (realPages >= range.min && realPages <= range.max) {
      banner.className = "note s6-banner ok noprint";
      banner.innerHTML =
        "<div class=\"s6-banner-row\"><span>Your report is <b>" +
        realPages +
        "</b> pages.</span></div>";
      return;
    }

    var budgets = computeBudgets(s);
    var enabled = [];
    for (i = 0; i < (s.pages || []).length; i++) {
      if (s.pages[i] && s.pages[i].on) {
        enabled.push({ idx: i, t: s.pages[i].t });
      }
    }

    var diffs = [];
    for (i = 0; i < enabled.length; i++) {
      var p = enabled[i];
      if (AUTO_RE.test(p.t) || ABSTRACT_RE.test(p.t)) continue;
      var k = "p" + p.idx;
      var b = budgets.byKey[k];
      if (!b) continue;
      var actual = countEditorSectionWords(i);
      diffs.push({
        title: p.t,
        actual: actual,
        target: b.words,
        gap: Math.abs(actual - b.words)
      });
    }
    diffs.sort(function (a, b) {
      return b.gap - a.gap;
    });
    var topTwo = diffs.slice(0, 2);

    var statusCls =
      realPages >= range.min - 2 && realPages <= range.max + 2 ? "warn" : "err";
    banner.className = "note s6-banner " + statusCls + " noprint";

    var gapText = topTwo.length
      ? "<div class=\"s6-gaps\">Sections furthest from budget: " +
        topTwo
          .map(function (d) {
            return (
              "<b>" +
              escHtml(d.title) +
              "</b> (" +
              d.actual +
              " vs ~" +
              d.target +
              " words)"
            );
          })
          .join(", ") +
        "</div>"
      : "";

    banner.innerHTML =
      "<div class=\"s6-banner-row\">" +
      "<div><div>Your report is <b>" +
      realPages +
      "</b> pages, the target was <b>" +
      escHtml(s.range) +
      "</b>.</div>" +
      gapText +
      "</div>" +
      "<div class=\"row s6-banner-acts\">" +
      "<button type=\"button\" onclick=\"S.step=4;render()\">Back to prompts</button>" +
      "<button type=\"button\" onclick=\"S.step=5;render()\">Back to design</button>" +
      "</div></div>";
  }

  function hookPaginate() {
    if (typeof global.paginate !== "function" || global.paginate._rdBudgetWrapped) return;
    var orig = global.paginate;
    global.paginate = function () {
      var res = orig.apply(this, arguments);
      updateStep6Banner();
      return res;
    };
    global.paginate._rdBudgetWrapped = true;
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", hookPaginate);
  } else {
    setTimeout(hookPaginate, 0);
  }

  global.RDBudget = {
    BUDGET_CFG: BUDGET_CFG,
    wordsPerPage: wordsPerPage,
    parseRange: parseRange,
    countWords: countWords,
    computeBudgets: computeBudgets,
    forItem: forItem,
    estimateProgress: estimateProgress,
    buildAdjustPrompt: buildAdjustPrompt,
    updateStep6Banner: updateStep6Banner,
    hookPaginate: hookPaginate
  };
})(window);
