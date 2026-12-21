/**
 * EI Automation Suite - Shared UI Controller & Dual-Mode Bridge
 * Tự động nhận diện môi trường chạy:
 * - Desktop (PyWebView): gọi window.pywebview.api.*
 * - Web/Intranet (FastAPI/Flask): gọi fetch('/api/...')
 */

(function () {
  const VIEW_MAP = {
    overview: { vi: "Tổng quan", en: "Overview", path: "views/overview.html" },
    pdf_highlight: { vi: "Đánh dấu PDF", en: "PDF Highlight", path: "views/pdf_highlight.html" },
    pdf_splitting: { vi: "Tách tệp PDF", en: "PDF Splitting", path: "views/pdf_splitting.html" },
    template_space: { vi: "Không gian mẫu", en: "Template Space", path: "views/template_space.html" },
    server_drawing_sync: { vi: "Đồng bộ bản vẽ", en: "Drawing Sync", path: "views/server_drawing_sync.html" },
    admin_config: { vi: "Cấu hình & Phân quyền", en: "Settings & Access", path: "views/admin_config.html" },
  };

  let currentView = "overview";
  let currentLang = localStorage.getItem("ei_language") === "en" ? "en" : "vi";

  function detectRuntime() {
    return window.pywebview && window.pywebview.api ? "desktop" : "intranet";
  }

  function applyTheme(theme) {
    document.documentElement.classList.toggle("dark", theme === "dark");
    localStorage.setItem("ei_theme", theme);
  }

  function applyLanguage(lang) {
    currentLang = lang === "en" ? "en" : "vi";
    document.documentElement.lang = currentLang;
    localStorage.setItem("ei_language", currentLang);
    const breadcrumb = document.getElementById("breadcrumb-current");
    const homeBtn = document.getElementById("overview-home-btn");
    if (homeBtn && VIEW_MAP.overview) {
      homeBtn.title = VIEW_MAP.overview[currentLang];
      const homeLabel = homeBtn.querySelector(".nav-label");
      if (homeLabel) homeLabel.textContent = VIEW_MAP.overview[currentLang];
    }
    if (breadcrumb && VIEW_MAP[currentView]) {
      breadcrumb.textContent = VIEW_MAP[currentView][currentLang];
    }
    document.querySelectorAll(".tools-item[data-view]").forEach((btn) => {
      const id = btn.getAttribute("data-view");
      const titleEl = btn.querySelector(".tools-item-title");
      if (id && VIEW_MAP[id] && titleEl) {
        titleEl.textContent = VIEW_MAP[id][currentLang];
      }
    });
  }

  async function callBackend(action, payload) {
    if (detectRuntime() === "desktop" && typeof window.pywebview.api[action] === "function") {
      return window.pywebview.api[action](payload);
    }
    const response = await fetch(`/api/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload || {}),
    });
    if (!response.ok) {
      throw new Error(`Yêu cầu thất bại (${response.status})`);
    }
    return response.json();
  }

  async function loadView(viewId) {
    const container = document.getElementById("view-container");
    const breadcrumb = document.getElementById("breadcrumb-current");
    const meta = VIEW_MAP[viewId];
    if (!container || !meta) return;

    currentView = viewId;
    document.querySelectorAll("[data-view]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-view") === viewId);
    });

    if (breadcrumb) {
      breadcrumb.textContent = meta[currentLang];
    }

    try {
      const res = await fetch(meta.path);
      if (!res.ok) throw new Error("Không tải được view");
      container.innerHTML = await res.text();
    } catch (_err) {
      container.innerHTML = `<div class="panel">Chưa nạp được tệp <span class="mono">${meta.path}</span>. Hãy mở qua web server nội bộ hoặc PyWebView.</div>`;
    }
  }

  window.EI_UI = {
    detectRuntime,
    callBackend,
    loadView,
    applyTheme,
    applyLanguage,
  };

  document.addEventListener("DOMContentLoaded", () => {
    const savedTheme = localStorage.getItem("ei_theme") === "dark" ? "dark" : "light";
    applyTheme(savedTheme);
    applyLanguage(currentLang);

    const toolsBtn = document.getElementById("tools-toggle-btn");
    const toolsDropdown = document.getElementById("tools-dropdown");
    const toolsBackdrop = document.getElementById("tools-backdrop");
    const avatarBtn = document.getElementById("user-avatar-btn");
    const userMenu = document.getElementById("user-dropdown");

    function closeTools() {
      if (toolsDropdown) {
        toolsDropdown.hidden = true;
        toolsDropdown.classList.remove("has-focus");
        toolsDropdown.querySelectorAll(".tools-item").forEach((el) => el.classList.remove("is-focused"));
      }
      if (toolsBackdrop) {
        toolsBackdrop.hidden = true;
        toolsBackdrop.classList.remove("is-spotlight");
      }
      if (toolsBtn) {
        toolsBtn.setAttribute("aria-expanded", "false");
        toolsBtn.classList.remove("is-open");
      }
    }

    if (toolsBtn && toolsDropdown) {
      toolsBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const willOpen = toolsDropdown.hidden;
        if (userMenu) userMenu.hidden = true;
        toolsDropdown.hidden = !willOpen;
        if (toolsBackdrop) toolsBackdrop.hidden = !willOpen;
        toolsBtn.setAttribute("aria-expanded", String(willOpen));
        toolsBtn.classList.toggle("is-open", willOpen);
      });

      toolsDropdown.querySelectorAll(".tools-item").forEach((item) => {
        item.addEventListener("mouseenter", () => {
          toolsDropdown.classList.add("has-focus");
          toolsDropdown.querySelectorAll(".tools-item").forEach((el) => el.classList.toggle("is-focused", el === item));
          if (toolsBackdrop) toolsBackdrop.classList.add("is-spotlight");
        });
      });

      toolsDropdown.addEventListener("mouseleave", () => {
        toolsDropdown.classList.remove("has-focus");
        toolsDropdown.querySelectorAll(".tools-item").forEach((el) => el.classList.remove("is-focused"));
        if (toolsBackdrop) toolsBackdrop.classList.remove("is-spotlight");
      });
    }

    if (toolsBackdrop) {
      toolsBackdrop.addEventListener("click", closeTools);
    }

    document.querySelectorAll("[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.getAttribute("data-view");
        if (target) {
          closeTools();
          if (userMenu) userMenu.hidden = true;
          loadView(target);
        }
      });
    });

    if (avatarBtn && userMenu) {
      avatarBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        closeTools();
        userMenu.hidden = !userMenu.hidden;
      });
    }

    document.addEventListener("click", (e) => {
      if (userMenu && !userMenu.contains(e.target) && e.target !== avatarBtn) {
        userMenu.hidden = true;
      }
      if (toolsDropdown && !toolsDropdown.contains(e.target) && e.target !== toolsBtn) {
        closeTools();
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeTools();
        if (userMenu) userMenu.hidden = true;
      }
    });

    document.querySelectorAll("[data-theme-set]").forEach((btn) => {
      btn.addEventListener("click", () => applyTheme(btn.getAttribute("data-theme-set")));
    });

    document.querySelectorAll("[data-lang-set]").forEach((btn) => {
      btn.addEventListener("click", () => applyLanguage(btn.getAttribute("data-lang-set")));
    });

    if (document.getElementById("view-container")) {
      loadView("overview");
    }
  });
})();
