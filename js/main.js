/* ==================== MAIN APPLICATION CONTROLLER ==================== */
(function () {
  const { setCurrency, fmtCurrency, fmtPct, fmtDays } = window.FinUtils;
  const { getPreset } = window.FinPresets;
  const { render: renderWacc, createBlankSource } = window.CostOfCapitalModule;
  const { render: renderCb } = window.CapitalBudgetingModule;
  const { render: renderWc } = window.WorkingCapitalModule;
  const { render: renderPlan } = window.BusinessPlanModule;

  const STORAGE_KEY = "teajss_fedp_dashboard_v1";
  let state = loadState() || getPreset("startup");
  let activeTab = "wacc";

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.wacc && parsed.cb && parsed.wc && parsed.plan) {
        return parsed;
      }
    } catch (_) {
      // Ignore corrupt storage
    }
    return null;
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      // Ignore storage quota errors
    }
  }

  function renderAll(opts = { rebuildWacc: true, rebuildCb: true, rebuildPlan: true }) {
    document.getElementById("company-name-display").textContent = state.companyName || "Teajss Financial Dashboard";
    document.getElementById("active-mode-badge").textContent = state.badge || "Custom";
    document.getElementById("preset-selector").value = state.key || "startup";

    // Tab 1: Cost of Capital
    const waccRes = renderWacc(
      state.wacc,
      (rebuildSources) => {
        saveState();
        renderAll({ rebuildWacc: Boolean(rebuildSources), rebuildCb: false, rebuildPlan: false });
      },
      opts.rebuildWacc
    );

    // Tab 2: Capital Budgeting (linked with WACC)
    const cbRes = renderCb(
      state.cb,
      waccRes.wacc,
      (rebuildTable) => {
        saveState();
        renderAll({ rebuildWacc: false, rebuildCb: Boolean(rebuildTable), rebuildPlan: false });
      },
      opts.rebuildCb
    );

    // Tab 3: Working Capital
    const wcRes = renderWc(state.wc, waccRes.wacc);

    // Tab 4: Business Plan & Sustainability
    renderPlan(
      state,
      waccRes,
      cbRes,
      wcRes,
      (rebuildPlanTables) => {
        saveState();
        renderAll({ rebuildWacc: false, rebuildCb: false, rebuildPlan: Boolean(rebuildPlanTables) });
      },
      opts.rebuildPlan
    );

    // Top Cross-Tab KPI Ribbon
    document.getElementById("ribbon-wacc").textContent = waccRes.totalCapital > 0 ? fmtPct(waccRes.wacc) : "—";
    document.getElementById("ribbon-capital").textContent = fmtCurrency(waccRes.totalCapital);

    const npvEl = document.getElementById("ribbon-npv");
    npvEl.textContent = fmtCurrency(cbRes.npv);
    npvEl.className = `ribbon-value ${cbRes.npv >= 0 ? "positive" : "negative"}`;

    document.getElementById("ribbon-irr").textContent = `${
      Number.isFinite(cbRes.irr) ? cbRes.irr.toFixed(1) + "%" : "N/A"
    } / ${Number.isFinite(cbRes.pi) ? cbRes.pi.toFixed(2) + "x" : "—"}`;
    document.getElementById("ribbon-nwc").textContent = fmtCurrency(wcRes.nwc);
    document.getElementById("ribbon-ccc").textContent = fmtDays(wcRes.ccc);
  }

  function switchTab(tabKey) {
    activeTab = tabKey;
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      const isTarget = btn.dataset.tab === tabKey;
      btn.classList.toggle("active", isTarget);
      btn.setAttribute("aria-selected", String(isTarget));
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("active", panel.id === `tab-${tabKey}`);
    });
  }

  function bindGlobalEvents() {
    // Tab navigation
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    // Preset Switcher
    document.getElementById("preset-selector").addEventListener("change", (e) => {
      state = getPreset(e.target.value);
      saveState();
      renderAll({ rebuildWacc: true, rebuildCb: true, rebuildPlan: true });
    });

    // Currency Switcher
    document.getElementById("currency-selector").addEventListener("change", (e) => {
      setCurrency(e.target.value);
      renderAll({ rebuildWacc: false, rebuildCb: false, rebuildPlan: false });
    });

    // Reset Current Preset
    document.getElementById("btn-reset-preset").addEventListener("click", () => {
      state = getPreset(state.key || "startup");
      saveState();
      renderAll({ rebuildWacc: true, rebuildCb: true, rebuildPlan: true });
    });

    // Print Report
    document.getElementById("btn-print").addEventListener("click", () => window.print());

    // ==================== TAB 1 LISTENERS ====================
    document.getElementById("wacc-tax-rate").addEventListener("input", (e) => {
      state.wacc.taxRate = e.target.value === "" ? 0 : Number(e.target.value);
      saveState();
      renderAll({ rebuildWacc: false, rebuildCb: false, rebuildPlan: false });
    });

    document.getElementById("wacc-redeem-method").addEventListener("change", (e) => {
      state.wacc.redeemMethod = e.target.value;
      saveState();
      renderAll({ rebuildWacc: false, rebuildCb: false, rebuildPlan: false });
    });

    document.getElementById("btn-add-capital-source").addEventListener("click", () => {
      const type = document.getElementById("wacc-add-source-type").value;
      state.wacc.sources.push(createBlankSource(type));
      saveState();
      renderAll({ rebuildWacc: true, rebuildCb: false, rebuildPlan: false });
    });

    // ==================== TAB 2 LISTENERS ====================
    const bindCbNum = (id, key, rebuild = false) => {
      document.getElementById(id).addEventListener("input", (e) => {
        state.cb[key] = e.target.value === "" ? 0 : Number(e.target.value);
        saveState();
        renderAll({ rebuildWacc: false, rebuildCb: rebuild, rebuildPlan: false });
      });
    };

    document.getElementById("cb-project-name").addEventListener("input", (e) => {
      state.cb.projectName = e.target.value;
      saveState();
      renderAll({ rebuildWacc: false, rebuildCb: false, rebuildPlan: false });
    });
    bindCbNum("cb-initial-investment", "initialInvestment", false);
    bindCbNum("cb-years", "years", true);
    bindCbNum("cb-salvage-value", "salvageValue", false);
    bindCbNum("cb-discount-rate", "discountRate", false);
    bindCbNum("cb-target-payback", "targetPayback", false);

    document.getElementById("cb-sync-wacc").addEventListener("change", (e) => {
      state.cb.syncWacc = e.target.checked;
      saveState();
      renderAll({ rebuildWacc: false, rebuildCb: false, rebuildPlan: false });
    });

    document.getElementById("cb-arr-basis").addEventListener("change", (e) => {
      state.cb.arrBasis = e.target.value;
      saveState();
      renderAll({ rebuildWacc: false, rebuildCb: false, rebuildPlan: false });
    });

    document.getElementById("cb-salvage-in-cf").addEventListener("change", (e) => {
      state.cb.salvageInCf = e.target.value;
      saveState();
      renderAll({ rebuildWacc: false, rebuildCb: false, rebuildPlan: false });
    });

    document.getElementById("btn-fill-uniform-cf").addEventListener("click", () => {
      const val = Number(document.getElementById("cb-uniform-cf").value);
      if (!Number.isFinite(val)) return;
      state.cb.cashFlows.forEach((row) => {
        row.cf = val;
      });
      saveState();
      renderAll({ rebuildWacc: false, rebuildCb: true, rebuildPlan: false });
    });

    // ==================== TAB 3 LISTENERS ====================
    document.getElementById("wc-mode").addEventListener("change", (e) => {
      state.wc.mode = e.target.value;
      saveState();
      renderAll({ rebuildWacc: false, rebuildCb: false, rebuildPlan: false });
    });

    document.getElementById("wc-days-year").addEventListener("change", (e) => {
      state.wc.daysInYear = Number(e.target.value) || 365;
      saveState();
      renderAll({ rebuildWacc: false, rebuildCb: false, rebuildPlan: false });
    });

    document.getElementById("wc-contingency").addEventListener("input", (e) => {
      state.wc.contingencyPct = e.target.value === "" ? 0 : Number(e.target.value);
      saveState();
      renderAll({ rebuildWacc: false, rebuildCb: false, rebuildPlan: false });
    });

    const wcValueMap = {
      "wc-credit-sales": "creditSales",
      "wc-production-cost": "productionCost",
      "wc-rm-cost": "rmCost",
      "wc-credit-purchases": "creditPurchases",
      "wc-rm-holding": "rmHolding",
      "wc-wip-holding": "wipHolding",
      "wc-fg-holding": "fgHolding",
      "wc-debtors": "debtors",
      "wc-cash": "cash",
      "wc-creditors": "creditors",
      "wc-other-cl": "otherCl",
    };
    Object.entries(wcValueMap).forEach(([id, key]) => {
      document.getElementById(id).addEventListener("input", (e) => {
        state.wc.values[key] = e.target.value === "" ? 0 : Number(e.target.value);
        saveState();
        renderAll({ rebuildWacc: false, rebuildCb: false, rebuildPlan: false });
      });
    });

    const wcDaysMap = {
      "wcd-sales": "sales",
      "wcd-rm-cost": "rmCost",
      "wcd-prod-cost": "prodCost",
      "wcd-purchases": "purchases",
      "wcd-rm-days": "rmDays",
      "wcd-wip-days": "wipDays",
      "wcd-fg-days": "fgDays",
      "wcd-debtor-days": "debtorDays",
      "wcd-creditor-days": "creditorDays",
      "wcd-cash": "cash",
      "wcd-other-cl": "otherCl",
    };
    Object.entries(wcDaysMap).forEach(([id, key]) => {
      document.getElementById(id).addEventListener("input", (e) => {
        state.wc.daysMode[key] = e.target.value === "" ? 0 : Number(e.target.value);
        saveState();
        renderAll({ rebuildWacc: false, rebuildCb: false, rebuildPlan: false });
      });
    });

    // ==================== TAB 4 LISTENERS ====================
    document.getElementById("plan-company-input").addEventListener("input", (e) => {
      state.companyName = e.target.value;
      saveState();
      document.getElementById("company-name-display").textContent = state.companyName || "Teajss Financial Dashboard";
    });
  }

  bindGlobalEvents();
  renderAll({ rebuildWacc: true, rebuildCb: true, rebuildPlan: true });
})();
