// 写作 AI 中转站（OpenAI 兼容）连通性测试、获取全部模型与可搜索下拉选择。
// 浏览器只调用本机 /api/settings/models，由本地服务端代取 GET {中转站地址}/v1/models，避免 CORS 与 Key 暴露。
(function (global) {
  "use strict";

  // 只接受服务端返回的模型 ID 列表；去空白、去重并丢弃异常项。
  function modelIds(payload) {
    const list = payload && Array.isArray(payload.models) ? payload.models : [];
    const seen = new Set();
    const ids = [];
    for (const item of list) {
      const raw = typeof item === "string" ? item : item && typeof item.id === "string" ? item.id : "";
      const id = raw.trim();
      if (!id || id.length > 200 || seen.has(id)) continue;
      seen.add(id);
      ids.push(id);
    }
    return ids;
  }

  // 按模型 ID 做不区分大小写的子串过滤；结果不截断。
  function filterModels(models, query) {
    const list = Array.isArray(models) ? models : [];
    const needle = String(query == null ? "" : query).trim().toLowerCase();
    if (!needle) return list.slice();
    return list.filter((id) => String(id).toLowerCase().includes(needle));
  }

  function createBindings(opts) {
    const fetchImpl = opts.fetchImpl;
    const t = opts.t;
    const showToast = opts.showToast || (() => {});
    const doc = opts.document;

    return function bind(card) {
      const button = card.querySelector(".test-role-btn");
      const fetchBtn = card.querySelector(".r-fetch-models");
      const msgEl = card.querySelector(".r-test-msg");
      const pickerEl = card.querySelector(".r-model-picker");
      const searchInput = card.querySelector(".r-model-search");
      const optionsEl = card.querySelector(".r-model-options");
      const countEl = card.querySelector(".r-model-count");
      const emptyEl = card.querySelector(".r-model-empty");
      const modelInput = card.querySelector(".r-model");
      const urlInput = card.querySelector(".r-url");
      const keyInput = card.querySelector(".r-key");
      const providerSel = card.querySelector(".r-provider");
      const role = card.dataset.role || "writer";
      let busy = false;
      let models = [];
      let options = [];
      let activeIndex = -1;

      function setMessage(kind, text) {
        msgEl.textContent = "";
        const badge = doc.createElement("span");
        badge.className = "badge " + kind;
        badge.textContent = text;
        msgEl.appendChild(badge);
      }

      function updateCount(filtered) {
        if (!countEl) return;
        countEl.textContent = t("settings.relayCount", { total: models.length, filtered });
      }

      function syncOptions() {
        const selectedId = modelInput.value.trim();
        for (let i = 0; i < options.length; i++) {
          const item = options[i];
          const classes = ["r-model-option"];
          if (i === activeIndex) classes.push("active");
          item.el.className = classes.join(" ");
          item.el.setAttribute("aria-selected", String(item.id === selectedId));
        }
        if (searchInput) {
          if (activeIndex >= 0 && options[activeIndex]) {
            searchInput.setAttribute("aria-activedescendant", options[activeIndex].el.getAttribute("id") || "");
          } else {
            searchInput.setAttribute("aria-activedescendant", "");
          }
        }
      }

      function scrollActiveIntoView() {
        const current = activeIndex >= 0 ? options[activeIndex] : null;
        if (current && current.el && typeof current.el.scrollIntoView === "function") {
          current.el.scrollIntoView({ block: "nearest" });
        }
      }

      function clearOptions() {
        if (optionsEl) {
          optionsEl.textContent = "";
          optionsEl.hidden = true;
        }
        if (emptyEl) emptyEl.hidden = true;
        if (countEl) countEl.textContent = "";
        options = [];
        activeIndex = -1;
        if (searchInput) searchInput.setAttribute("aria-expanded", "false");
      }

      function clearPicker() {
        clearOptions();
        models = [];
        if (searchInput) searchInput.value = "";
        if (pickerEl) pickerEl.hidden = true;
      }

      function pick(id) {
        modelInput.value = id;
        if (providerSel && providerSel.value !== "custom" && providerSel.value !== "openai") {
          providerSel.value = "custom";
        }
        syncOptions();
        const text = t("settings.relayPicked", { id });
        setMessage("b-ok", text);
        showToast(text);
      }

      function renderOptions() {
        const visible = filterModels(models, searchInput ? searchInput.value : "");
        if (optionsEl) optionsEl.textContent = "";
        options = [];
        if (!visible.length) {
          activeIndex = -1;
          if (optionsEl) optionsEl.hidden = true;
          if (searchInput) searchInput.setAttribute("aria-expanded", "false");
          if (emptyEl) {
            emptyEl.textContent = t("settings.relayNoMatch");
            emptyEl.hidden = false;
          }
          updateCount(0);
          syncOptions();
          return;
        }
        if (emptyEl) emptyEl.hidden = true;
        if (optionsEl) optionsEl.hidden = false;
        if (searchInput) searchInput.setAttribute("aria-expanded", "true");
        const selectedId = modelInput.value.trim();
        for (let i = 0; i < visible.length; i++) {
          const id = visible[i];
          const el = doc.createElement("div");
          el.className = "r-model-option";
          el.setAttribute("role", "option");
          el.setAttribute("id", "relay-model-option-" + role + "-" + i);
          el.setAttribute("data-model-id", id);
          el.setAttribute("aria-selected", String(id === selectedId));
          el.textContent = id;
          el.onmousedown = (event) => {
            if (event && typeof event.preventDefault === "function") event.preventDefault();
          };
          el.onclick = () => pick(id);
          if (optionsEl) optionsEl.appendChild(el);
          options.push({ id, el });
        }
        activeIndex = 0;
        updateCount(visible.length);
        syncOptions();
      }

      function render(list) {
        models = list;
        if (pickerEl) pickerEl.hidden = false;
        renderOptions();
      }

      async function load(pendingKey) {
        if (busy) return;
        busy = true;
        button.disabled = true;
        if (fetchBtn) fetchBtn.disabled = true;
        clearPicker();
        setMessage("b-muted", t(pendingKey));
        try {
          let res;
          try {
            res = await fetchImpl("/api/settings/models", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                role,
                baseUrl: urlInput.value.trim(),
                apiKey: keyInput.value.trim(),
              }),
            });
          } catch {
            setMessage("b-warn", t("settings.relayBackendDown"));
            return;
          }
          let data = {};
          try {
            data = await res.json();
          } catch {
            data = {};
          }
          if (!res.ok || !data.ok) {
            const message =
              data && typeof data.error === "string" && data.error
                ? data.error
                : t("settings.relayFail", { err: "HTTP " + res.status });
            setMessage("b-warn", message);
            return;
          }
          const list = modelIds(data);
          if (!list.length) {
            setMessage("b-warn", t("settings.relayEmpty"));
            return;
          }
          setMessage("b-ok", t("settings.relayOk", { count: list.length }));
          render(list);
        } catch (err) {
          const message = err && err.message ? String(err.message) : String(err);
          setMessage("b-warn", t("settings.relayFail", { err: message }));
        } finally {
          busy = false;
          button.disabled = false;
          if (fetchBtn) fetchBtn.disabled = false;
        }
      }

      button.onclick = () => load("settings.relayTesting");
      if (fetchBtn) fetchBtn.onclick = () => load("settings.relayFetching");

      if (searchInput) {
        searchInput.oninput = () => renderOptions();
        searchInput.onkeydown = (event) => {
          const key = event && event.key;
          if (key === "ArrowDown" || key === "ArrowUp") {
            if (!options.length) return;
            if (event && typeof event.preventDefault === "function") event.preventDefault();
            if (activeIndex < 0) {
              activeIndex = key === "ArrowDown" ? 0 : options.length - 1;
            } else {
              const step = key === "ArrowDown" ? 1 : -1;
              activeIndex = (activeIndex + step + options.length) % options.length;
            }
            syncOptions();
            scrollActiveIntoView();
          } else if (key === "Enter") {
            if (!options.length || activeIndex < 0 || !options[activeIndex]) return;
            if (event && typeof event.preventDefault === "function") event.preventDefault();
            pick(options[activeIndex].id);
          }
        };
      }
    };
  }

  global.RelayModels = { modelIds, filterModels, createBindings };
})(window);
