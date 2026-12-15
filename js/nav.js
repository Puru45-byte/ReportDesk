(function () {
  var header = document.querySelector("header.top");
  if (!header) return;

  var pageFile = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  var isHome = pageFile === "" || pageFile === "index.html";
  var isAbout = pageFile === "about" || pageFile === "about.html";

  var NAV_LINKS = [
    { label: "How it works", href: "index.html#how", sec: "how" },
    { label: "What we provide", href: "index.html#what", sec: "what" },
    { label: "Services", href: "index.html#services", sec: "services" },
    { label: "About", href: "about.html", page: "about" }
  ];

  var ICONS = {
    reports: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>',
    orders: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>',
    account: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
    help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
    logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
    chevron: '<svg class="rd-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>',
    burger: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/></svg>',
    section: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 3v3m0 12v3M3 12h3m12 0h3"/></svg>',
    login: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>',
    create: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>'
  };

  function initialsOf(name) {
    var parts = String(name || "U").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "U";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function makeAvatarCircle(user) {
    var box = document.createElement("span");
    box.className = "rd-avatar-circle";
    var init = initialsOf(user.name);
    if (user.avatar_url) {
      var img = document.createElement("img");
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      img.src = user.avatar_url;
      img.addEventListener("error", function () {
        box.textContent = init;
      });
      box.appendChild(img);
    } else {
      box.textContent = init;
    }
    return box;
  }

  function createLogo() {
    var a = document.createElement("a");
    a.className = "logo";
    a.href = isHome ? "#" : "index.html";
    if (isHome) {
      a.addEventListener("click", function (e) {
        if (typeof window.go === "function") {
          e.preventDefault();
          window.go("home");
        }
      });
    }
    var dot = document.createElement("i");
    a.appendChild(dot);
    a.appendChild(document.createTextNode("ReportDesk"));
    return a;
  }

  function createNavLinks() {
    var linksWrap = document.createElement("div");
    linksWrap.className = "rd-nav-links";
    NAV_LINKS.forEach(function (item) {
      var a = document.createElement("a");
      a.href = item.sec ? (isHome ? "#" + item.sec : item.href) : item.href;
      a.textContent = item.label;
      if ((item.sec && isHome && location.hash === "#" + item.sec) || (item.page === "about" && isAbout)) {
        a.setAttribute("aria-current", "page");
      }
      if (item.sec) {
        a.addEventListener("click", function (e) {
          if (isHome && typeof window.go === "function") {
            e.preventDefault();
            window.go("home", item.sec);
          }
        });
      }
      linksWrap.appendChild(a);
    });
    return linksWrap;
  }

  function createReportBtn() {
    var a = document.createElement("a");
    a.className = "btn pri rd-nav-create";
    a.href = isHome ? "#create" : "index.html#create";
    a.textContent = "Create report";
    if (isHome && location.hash === "#create") {
      a.setAttribute("aria-current", "page");
    }
    a.addEventListener("click", function (e) {
      if (isHome && typeof window.go === "function") {
        e.preventDefault();
        window.go("app");
      }
    });
    return a;
  }

  function makeMenuItem(opts) {
    var el = document.createElement(opts.button ? "button" : "a");
    el.className = "rd-menu-item" + (opts.extraClass ? " " + opts.extraClass : "");
    el.setAttribute("role", "menuitem");
    if (opts.button) {
      el.type = "button";
    } else {
      el.href = opts.href;
      if (opts.current) el.setAttribute("aria-current", "page");
    }
    el.innerHTML = opts.icon || "";
    var span = document.createElement("span");
    span.textContent = opts.label;
    el.appendChild(span);
    if (opts.onClick) el.addEventListener("click", opts.onClick);
    return el;
  }

  function wireMenu(trigger, menu) {
    var isOpen = false;

    function items() {
      return [].slice.call(menu.querySelectorAll('[role="menuitem"]')).filter(function (el) {
        return el.offsetParent !== null;
      });
    }

    function open(focusTarget) {
      if (isOpen) return;
      isOpen = true;
      menu.hidden = false;
      void menu.offsetWidth;
      menu.classList.add("open");
      trigger.setAttribute("aria-expanded", "true");
      var list = items();
      if (list.length && focusTarget) {
        (focusTarget === "last" ? list[list.length - 1] : list[0]).focus();
      }
    }

    function close(restoreFocus) {
      if (!isOpen) return;
      isOpen = false;
      menu.classList.remove("open");
      menu.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
      if (restoreFocus) trigger.focus();
    }

    trigger.addEventListener("click", function () {
      if (isOpen) close(false);
      else open(null);
    });

    trigger.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        open("first");
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        open("last");
      } else if (e.key === "Escape" && isOpen) {
        e.preventDefault();
        close(true);
      }
    });

    menu.addEventListener("keydown", function (e) {
      var list = items();
      var idx = list.indexOf(document.activeElement);
      if (e.key === "Escape") {
        e.preventDefault();
        close(true);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        if (list.length) list[(idx + 1) % list.length].focus();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (list.length) list[(idx - 1 + list.length) % list.length].focus();
      } else if (e.key === "Home") {
        e.preventDefault();
        if (list.length) list[0].focus();
      } else if (e.key === "End") {
        e.preventDefault();
        if (list.length) list[list.length - 1].focus();
      } else if (e.key === "Tab") {
        close(false);
      }
    });

    document.addEventListener("pointerdown", function (e) {
      if (isOpen && !menu.contains(e.target) && !trigger.contains(e.target)) {
        close(false);
      }
    });

    document.addEventListener("focusin", function (e) {
      if (isOpen && !menu.contains(e.target) && !trigger.contains(e.target)) {
        close(false);
      }
    });

    return { close: close };
  }

  function buildMobileSectionItems(closeFn) {
    var group = document.createElement("div");
    group.className = "rd-menu-group rd-menu-mobile";

    NAV_LINKS.forEach(function (item) {
      group.appendChild(
        makeMenuItem({
          label: item.label,
          href: item.sec ? (isHome ? "#" + item.sec : item.href) : item.href,
          icon: ICONS.section,
          current: item.page === "about" && isAbout,
          onClick: function (e) {
            closeFn();
            if (item.sec && isHome && typeof window.go === "function") {
              e.preventDefault();
              window.go("home", item.sec);
            }
          }
        })
      );
    });

    group.appendChild(
      makeMenuItem({
        label: "Create report",
        href: isHome ? "#create" : "index.html#create",
        icon: ICONS.create,
        extraClass: "rd-menu-create-mobile",
        onClick: function (e) {
          closeFn();
          if (isHome && typeof window.go === "function") {
            e.preventDefault();
            window.go("app");
          }
        }
      })
    );

    var sep = document.createElement("div");
    sep.className = "rd-menu-sep rd-menu-mobile";
    return [group, sep];
  }

  function renderLoggedOut(actions, slot) {
    slot.innerHTML = "";
    var createBtn = createReportBtn();

    var loginLink = document.createElement("a");
    loginLink.className = "rd-nav-login";
    loginLink.href = "login.html";
    loginLink.textContent = "Log in";
    if (pageFile === "login.html") loginLink.setAttribute("aria-current", "page");

    var burger = document.createElement("button");
    burger.type = "button";
    burger.className = "rd-burger-btn";
    burger.setAttribute("aria-label", "Open navigation menu");
    burger.setAttribute("aria-haspopup", "menu");
    burger.setAttribute("aria-expanded", "false");
    burger.setAttribute("aria-controls", "rd-nav-menu");
    burger.innerHTML = ICONS.burger;

    var menu = document.createElement("div");
    menu.className = "rd-menu";
    menu.id = "rd-nav-menu";
    menu.setAttribute("role", "menu");
    menu.hidden = true;

    var ctrl = wireMenu(burger, menu);
    var mob = buildMobileSectionItems(function () {
      ctrl.close(false);
    });
    menu.appendChild(mob[0]);
    menu.appendChild(mob[1]);
    menu.appendChild(
      makeMenuItem({
        label: "Log in",
        href: "login.html",
        icon: ICONS.login,
        current: pageFile === "login.html"
      })
    );

    slot.appendChild(loginLink);
    slot.appendChild(createBtn);
    slot.appendChild(burger);
    slot.appendChild(menu);
    actions.classList.remove("rd-loading");
  }

  function renderLoggedIn(actions, slot, user) {
    slot.innerHTML = "";
    var createBtn = createReportBtn();

    var trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "rd-avatar-btn";
    trigger.setAttribute("aria-label", "Account menu for " + (user.name || "user"));
    trigger.setAttribute("aria-haspopup", "menu");
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-controls", "rd-user-menu");
    trigger.appendChild(makeAvatarCircle(user));
    trigger.insertAdjacentHTML("beforeend", ICONS.chevron);

    var menu = document.createElement("div");
    menu.className = "rd-menu";
    menu.id = "rd-user-menu";
    menu.setAttribute("role", "menu");
    menu.hidden = true;

    var head = document.createElement("div");
    head.className = "rd-menu-head";
    head.appendChild(makeAvatarCircle(user));
    var meta = document.createElement("div");
    meta.className = "rd-menu-meta";
    var nm = document.createElement("div");
    nm.className = "rd-menu-name";
    nm.textContent = user.name || "";
    var em = document.createElement("div");
    em.className = "rd-menu-email";
    em.textContent = user.email || "";
    meta.appendChild(nm);
    meta.appendChild(em);
    head.appendChild(meta);
    menu.appendChild(head);

    var ctrl = wireMenu(trigger, menu);
    var mob = buildMobileSectionItems(function () {
      ctrl.close(false);
    });
    menu.appendChild(mob[0]);
    menu.appendChild(mob[1]);

    var acctGroup = document.createElement("div");
    acctGroup.className = "rd-menu-group";
    acctGroup.appendChild(
      makeMenuItem({
        label: "My reports",
        href: "reports.html",
        icon: ICONS.reports,
        current: pageFile === "reports.html"
      })
    );
    acctGroup.appendChild(
      makeMenuItem({
        label: "Transactions",
        href: "orders.html",
        icon: ICONS.orders,
        current: pageFile === "orders.html"
      })
    );
    acctGroup.appendChild(
      makeMenuItem({
        label: "Account settings",
        href: "account.html",
        icon: ICONS.account,
        current: pageFile === "account.html"
      })
    );
    acctGroup.appendChild(
      makeMenuItem({
        label: "Help",
        href: "help.html",
        icon: ICONS.help,
        current: pageFile === "help.html"
      })
    );
    menu.appendChild(acctGroup);

    var sep = document.createElement("div");
    sep.className = "rd-menu-sep";
    menu.appendChild(sep);

    menu.appendChild(
      makeMenuItem({
        button: true,
        label: "Log out",
        icon: ICONS.logout,
        onClick: async function () {
          try {
            await fetch("/api/auth/logout", {
              method: "POST",
              credentials: "same-origin"
            });
          } finally {
            window.ReportDeskUser = null;
            location.href = "index.html";
          }
        }
      })
    );

    slot.appendChild(createBtn);
    slot.appendChild(trigger);
    slot.appendChild(menu);
    actions.classList.remove("rd-loading");
  }

  // Build initial header synchronously to prevent flash or layout jump
  var wrap = document.createElement("div");
  wrap.className = "wrap";
  wrap.appendChild(createLogo());

  var nav = document.createElement("nav");
  nav.setAttribute("aria-label", "Primary navigation");
  nav.appendChild(createNavLinks());

  var actions = document.createElement("div");
  actions.className = "rd-nav-actions rd-loading";
  var slot = document.createElement("div");
  slot.className = "rd-auth-slot";
  slot.appendChild(createReportBtn());
  actions.appendChild(slot);
  nav.appendChild(actions);
  wrap.appendChild(nav);

  header.innerHTML = "";
  header.appendChild(wrap);

  window.ReportDeskUser = null;
  window.ReportDeskRefreshNav = function (user) {
    window.ReportDeskUser = user || null;
    if (user) {
      renderLoggedIn(actions, slot, user);
    } else {
      renderLoggedOut(actions, slot);
    }
  };
  window.ReportDeskAuthReady = fetch("/api/auth/me", { credentials: "same-origin" })
    .then(function (res) {
      if (!res.ok) return null;
      return res.json();
    })
    .then(function (user) {
      window.ReportDeskUser = user;
      if (user && user.needs_phone && pageFile !== "login.html") {
        location.href = "/login.html?step=phone";
        return user;
      }
      if (user) {
        renderLoggedIn(actions, slot, user);
      } else {
        renderLoggedOut(actions, slot);
      }
      return user;
    })
    .catch(function () {
      window.ReportDeskUser = null;
      renderLoggedOut(actions, slot);
      return null;
    });
})();
