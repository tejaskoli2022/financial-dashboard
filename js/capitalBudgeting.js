/* ==================== TAB 2: CAPITAL BUDGETING ==================== */
window.CapitalBudgetingModule = (function () {
  const {
    num,
    fmtCurrency,
    fmtPct,
    fmtYears,
    escapeHtml,
    renderAlerts,
    renderPaybackChart,
    renderNpvProfileChart,
  } = window.FinUtils;

  function npvAtRate(initial, flows, rateDec) {
    let pvSum = 0;
    for (let t = 0; t < flows.length; t++) {
      pvSum += flows[t] / Math.pow(1 + rateDec, t + 1);
    }
    return pvSum - initial;
  }

  function solveIRR(initial, flows) {
    if (initial <= 0 || flows.length === 0) return { irr: NaN, signChanges: 0 };
    const all = [-initial, ...flows];
    let signChanges = 0;
    let prevSign = Math.sign(all[0]);
    for (let i = 1; i < all.length; i++) {
      const s = Math.sign(all[i]);
      if (s !== 0 && prevSign !== 0 && s !== prevSign) {
        signChanges++;
      }
      if (s !== 0) prevSign = s;
    }
    if (signChanges === 0) return { irr: NaN, signChanges };

    // Scan for root bracket between -95% and +500%
    let lo = NaN;
    let hi = NaN;
    const grid = [];
    for (let r = -0.95; r <= 5.0; r += 0.02) {
      grid.push({ r, v: npvAtRate(initial, flows, r) });
    }
    for (let i = 0; i < grid.length - 1; i++) {
      if (grid[i].v === 0) return { irr: grid[i].r * 100, signChanges };
      if (grid[i].v * grid[i + 1].v < 0) {
        lo = grid[i].r;
        hi = grid[i + 1].r;
        break;
      }
    }
    if (!Number.isFinite(lo)) return { irr: NaN, signChanges };

    let fLo = npvAtRate(initial, flows, lo);
    for (let iter = 0; iter < 90; iter++) {
      const mid = (lo + hi) / 2;
      const fMid = npvAtRate(initial, flows, mid);
      if (Math.abs(fMid) < 1e-6) return { irr: mid * 100, signChanges };
      if (fLo * fMid <= 0) {
        hi = mid;
      } else {
        lo = mid;
        fLo = fMid;
      }
    }
    return { irr: ((lo + hi) / 2) * 100, signChanges };
  }

  function calculate(cbState, linkedWacc) {
    const errors = [];
    const warnings = [];

    const initial = num(cbState.initialInvestment, 0);
    const years = Math.max(1, Math.min(15, Math.round(num(cbState.years, 5))));
    const salvage = num(cbState.salvageValue, 0);
    const ratePct = cbState.syncWacc && Number.isFinite(linkedWacc) ? linkedWacc : num(cbState.discountRate, 12);
    const rateDec = ratePct / 100;
    const targetPayback = num(cbState.targetPayback, 3.5);
    const arrBasis = cbState.arrBasis || "avg";
    const salvageInCf = cbState.salvageInCf || "included";

    if (initial <= 0) errors.push("Initial Investment (CF₀) must be greater than 0.");
    if (salvage < 0) errors.push("Salvage value cannot be negative.");
    if (ratePct < 0 || ratePct > 100) errors.push("Discount / Hurdle rate must be between 0% and 100%.");
    if (targetPayback <= 0) warnings.push("Max Acceptable Payback should be positive for benchmark checks.");

    // Ensure cashFlows matches years
    const rawRows = cbState.cashFlows || [];
    const effectiveFlows = [];
    const autoDep = years > 0 ? (initial - salvage) / years : 0;

    let cumCF = -initial;
    let cumPV = -initial;
    let payback = null;
    let discPayback = null;
    let pvInflows = 0;
    let totalCF = 0;
    let totalPAT = 0;

    const schedule = [];
    const cumCFSeries = [-initial];
    const cumPVSeries = [-initial];
    const labels = ["Yr 0"];

    for (let i = 0; i < years; i++) {
      const row = rawRows[i] || { cf: 0, patOverride: "" };
      let cf = num(row.cf, 0);
      if (i === years - 1 && salvageInCf === "add") {
        cf += salvage;
      }
      effectiveFlows.push(cf);

      const pvFactor = 1 / Math.pow(1 + rateDec, i + 1);
      const pv = cf * pvFactor;

      const prevCumCF = cumCF;
      const prevCumPV = cumPV;
      cumCF += cf;
      cumPV += pv;

      if (payback === null && prevCumCF < 0 && cumCF >= 0 && cf > 0) {
        payback = i + (-prevCumCF / cf);
      }
      if (discPayback === null && prevCumPV < 0 && cumPV >= 0 && pv > 0) {
        discPayback = i + (-prevCumPV / pv);
      }

      // Operating CF for PAT auto-estimation (strip salvage in final year if included in CF)
      const opCf = i === years - 1 ? cf - salvage : cf;
      const autoPat = opCf - autoDep;
      const hasOverride = row.patOverride !== "" && row.patOverride !== null && row.patOverride !== undefined;
      const pat = hasOverride ? num(row.patOverride, autoPat) : autoPat;

      pvInflows += pv;
      totalCF += cf;
      totalPAT += pat;

      schedule.push({
        year: i + 1,
        rawCf: num(row.cf, 0),
        effectiveCf: cf,
        pat,
        patOverride: row.patOverride,
        pvFactor,
        pv,
        cumCF,
        cumPV,
      });

      labels.push(`Yr ${i + 1}`);
      cumCFSeries.push(cumCF);
      cumPVSeries.push(cumPV);
    }

    const npv = pvInflows - initial;
    const pi = initial > 0 ? pvInflows / initial : NaN;
    const avgPAT = years > 0 ? totalPAT / years : 0;
    const arrDenom = arrBasis === "initial" ? initial : (initial + salvage) / 2;
    const arr = arrDenom > 0 ? (avgPAT / arrDenom) * 100 : NaN;

    const { irr, signChanges } = solveIRR(initial, effectiveFlows);
    if (signChanges > 1) {
      warnings.push(
        "Cash flows change sign multiple times (non-conventional project). Multiple IRRs may exist; rely primarily on NPV."
      );
    }
    if (!Number.isFinite(irr) && initial > 0) {
      warnings.push("IRR could not be found in the standard -95% to +500% range (check if total inflows are negative).");
    }

    // NPV Profile Points
    const maxProfileRate = Math.max(30, Math.ceil((Number.isFinite(irr) ? Math.max(irr, ratePct) : ratePct) / 5) * 5 + 10);
    const npvProfile = [];
    const steps = 25;
    for (let s = 0; s <= steps; s++) {
      const r = (s / steps) * maxProfileRate;
      npvProfile.push({ rate: r, npv: npvAtRate(initial, effectiveFlows, r / 100) });
    }

    // Feasibility Decision Engine
    const checks = [
      {
        label: `NPV > 0 (${fmtCurrency(npv)})`,
        pass: npv > 0,
      },
      {
        label: `IRR > Hurdle Rate (${Number.isFinite(irr) ? irr.toFixed(2) + "%" : "N/A"} vs ${ratePct.toFixed(2)}%)`,
        pass: Number.isFinite(irr) && irr > ratePct,
      },
      {
        label: `Profitability Index > 1.0 (${Number.isFinite(pi) ? pi.toFixed(2) + "x" : "N/A"})`,
        pass: Number.isFinite(pi) && pi > 1,
      },
      {
        label: `Discounted Payback within ${years} yrs (${fmtYears(discPayback)})`,
        pass: discPayback !== null && discPayback <= years,
      },
      {
        label: `Payback ≤ Target ${targetPayback} yrs (${fmtYears(payback)})`,
        pass: payback !== null && payback <= targetPayback,
      },
    ];

    let verdict = "accept";
    let verdictTag = "FEASIBLE — ACCEPT PROJECT";
    let verdictTitle = "Project creates positive economic value above the hurdle rate";
    let verdictSummary = `NPV is positive (${fmtCurrency(npv)}), PI is ${Number.isFinite(pi) ? pi.toFixed(2) : "—"}x, and IRR exceeds WACC by ${
      Number.isFinite(irr) ? (irr - ratePct).toFixed(2) : "—"
    }%.`;

    if (initial <= 0 || errors.length > 0) {
      verdict = "reject";
      verdictTag = "CHECK INPUTS";
      verdictTitle = "Fix validation errors above to evaluate feasibility";
      verdictSummary = "";
    } else if (npv < 0) {
      verdict = "reject";
      verdictTag = "NOT FEASIBLE — REJECT PROJECT";
      verdictTitle = "Project destroys value at the required cost of capital";
      verdictSummary = `NPV is negative (${fmtCurrency(npv)}) and PI is below 1.0 (${Number.isFinite(pi) ? pi.toFixed(2) : "—"}x). Consider reducing CapEx, improving operating margins, or lowering WACC.`;
    } else if (npv === 0 || (payback !== null && payback > targetPayback)) {
      verdict = "marginal";
      verdictTag = "MARGINALLY FEASIBLE — REVIEW RISK";
      verdictTitle = "Positive NPV, but payback exceeds target liquidity threshold";
      verdictSummary = `While NPV is positive (${fmtCurrency(npv)}), the Payback Period (${fmtYears(payback)}) exceeds your target of ${targetPayback} years. Evaluate cash-flow sensitivity before committing.`;
    }

    return {
      initial,
      years,
      salvage,
      ratePct,
      targetPayback,
      arrBasis,
      salvageInCf,
      autoDep,
      totalCF,
      pvInflows,
      totalPAT,
      avgPAT,
      arrDenom,
      payback,
      discPayback,
      arr,
      npv,
      irr,
      pi,
      schedule,
      labels,
      cumCFSeries,
      cumPVSeries,
      npvProfile,
      checks,
      verdict,
      verdictTag,
      verdictTitle,
      verdictSummary,
      errors,
      warnings,
    };
  }

  function render(cbState, linkedWacc, onChange, rebuildTable = true) {
    // Sync cashFlows array length to cbState.years
    const targetYears = Math.max(1, Math.min(15, Math.round(num(cbState.years, 5))));
    cbState.years = targetYears;
    while (cbState.cashFlows.length < targetYears) {
      const last = cbState.cashFlows.length ? cbState.cashFlows[cbState.cashFlows.length - 1].cf : 500000;
      cbState.cashFlows.push({ cf: last, patOverride: "" });
    }
    if (cbState.cashFlows.length > targetYears) {
      cbState.cashFlows = cbState.cashFlows.slice(0, targetYears);
    }

    const res = calculate(cbState, linkedWacc);
    renderAlerts("cb-alerts", "cb-validation-badge", res.errors, res.warnings);

    // Sync parameter controls without clobbering active focus
    const syncFields = {
      "cb-project-name": cbState.projectName,
      "cb-initial-investment": cbState.initialInvestment,
      "cb-years": cbState.years,
      "cb-salvage-value": cbState.salvageValue,
      "cb-target-payback": cbState.targetPayback,
    };
    Object.entries(syncFields).forEach(([id, val]) => {
      const el = document.getElementById(id);
      if (el && document.activeElement !== el) el.value = val;
    });

    const syncCheck = document.getElementById("cb-sync-wacc");
    syncCheck.checked = Boolean(cbState.syncWacc);
    const rateInput = document.getElementById("cb-discount-rate");
    rateInput.disabled = Boolean(cbState.syncWacc);
    if (cbState.syncWacc && Number.isFinite(linkedWacc)) {
      rateInput.value = linkedWacc.toFixed(2);
      document.getElementById("cb-wacc-hint").textContent = `Synced with Tab 1 WACC (${linkedWacc.toFixed(2)}%)`;
    } else {
      if (document.activeElement !== rateInput) rateInput.value = cbState.discountRate;
      document.getElementById("cb-wacc-hint").textContent = "Using custom manual hurdle rate";
    }
    document.getElementById("cb-arr-basis").value = cbState.arrBasis || "avg";
    document.getElementById("cb-salvage-in-cf").value = cbState.salvageInCf || "included";

    // Verdict Banner
    const banner = document.getElementById("cb-feasibility-banner");
    banner.className = `verdict-banner verdict-${res.verdict}`;
    document.getElementById("cb-verdict-tag").textContent = res.verdictTag;
    document.getElementById("cb-verdict-title").textContent = res.verdictTitle;
    document.getElementById("cb-verdict-summary").textContent = res.verdictSummary;
    document.getElementById("cb-verdict-checks").innerHTML = res.checks
      .map(
        (c) => `<li><span>${c.pass ? "✅" : "❌"}</span><span>${escapeHtml(c.label)}</span></li>`
      )
      .join("");

    // KPI Cards
    document.getElementById("kpi-pbp").textContent = fmtYears(res.payback);
    document.getElementById("kpi-pbp-sub").textContent = `Target ≤ ${res.targetPayback} yrs`;

    document.getElementById("kpi-arr").textContent = Number.isFinite(res.arr) ? fmtPct(res.arr) : "—";
    document.getElementById("kpi-arr-sub").textContent = `Avg PAT: ${fmtCurrency(res.avgPAT)}`;

    document.getElementById("kpi-dpbp").textContent = fmtYears(res.discPayback);
    document.getElementById("kpi-dpbp-sub").textContent = `At ${res.ratePct.toFixed(2)}% discount`;

    document.getElementById("kpi-npv").textContent = fmtCurrency(res.npv);
    document.getElementById("kpi-npv-sub").textContent = res.npv >= 0 ? "Value accretive (> 0)" : "Value destructive (< 0)";

    document.getElementById("kpi-irr").textContent = Number.isFinite(res.irr) ? fmtPct(res.irr) : "N/A";
    document.getElementById("kpi-irr-sub").textContent = Number.isFinite(res.irr)
      ? `Spread vs WACC: ${(res.irr - res.ratePct >= 0 ? "+" : "") + (res.irr - res.ratePct).toFixed(2)}%`
      : "No real root";

    document.getElementById("kpi-pi").textContent = Number.isFinite(res.pi) ? `${res.pi.toFixed(2)}x` : "—";
    document.getElementById("kpi-pi-sub").textContent = `PV Inflows: ${fmtCurrency(res.pvInflows)}`;

    // Cash Flow Table
    const tbody = document.getElementById("cb-cashflow-body");
    if (rebuildTable || tbody.children.length !== res.schedule.length + 1) {
      const yr0Row = `
        <tr>
          <td><strong>Year 0</strong></td>
          <td class="num negative">${fmtCurrency(-res.initial)}</td>
          <td class="num">—</td>
          <td class="num">1.0000</td>
          <td class="num negative">${fmtCurrency(-res.initial)}</td>
          <td class="num negative">${fmtCurrency(-res.initial)}</td>
          <td class="num negative">${fmtCurrency(-res.initial)}</td>
        </tr>
      `;
      const rowsHtml = res.schedule
        .map(
          (r, idx) => `
          <tr data-year-idx="${idx}">
            <td><strong>Year ${r.year}</strong></td>
            <td class="num"><input type="number" step="10000" data-cb-field="cf" value="${r.rawCf}" aria-label="Year ${r.year} Cash Flow" /></td>
            <td class="num"><input type="number" step="10000" data-cb-field="patOverride" placeholder="${Math.round(r.pat)}" value="${r.patOverride === "" || r.patOverride === undefined ? "" : r.patOverride}" aria-label="Year ${r.year} PAT override" /></td>
            <td class="num" data-col="pvf">${r.pvFactor.toFixed(4)}</td>
            <td class="num" data-col="pv">${fmtCurrency(r.pv)}</td>
            <td class="num ${r.cumCF >= 0 ? "positive" : "negative"}" data-col="cumcf">${fmtCurrency(r.cumCF)}</td>
            <td class="num ${r.cumPV >= 0 ? "positive" : "negative"}" data-col="cumpv">${fmtCurrency(r.cumPV)}</td>
          </tr>
        `
        )
        .join("");

      tbody.innerHTML = yr0Row + rowsHtml;

      tbody.querySelectorAll("input[data-cb-field]").forEach((inp) => {
        inp.addEventListener("input", (e) => {
          const idx = Number(e.target.closest("tr").dataset.yearIdx);
          const field = e.target.dataset.cbField;
          if (field === "cf") {
            cbState.cashFlows[idx].cf = e.target.value === "" ? 0 : Number(e.target.value);
          } else {
            cbState.cashFlows[idx].patOverride = e.target.value === "" ? "" : Number(e.target.value);
          }
          onChange(false);
        });
      });
    } else {
      // Update computed cells in-place
      const yr0Cells = tbody.children[0].children;
      yr0Cells[1].textContent = fmtCurrency(-res.initial);
      yr0Cells[4].textContent = fmtCurrency(-res.initial);
      yr0Cells[5].textContent = fmtCurrency(-res.initial);
      yr0Cells[6].textContent = fmtCurrency(-res.initial);

      res.schedule.forEach((r, idx) => {
        const tr = tbody.children[idx + 1];
        if (!tr) return;
        const patInp = tr.querySelector('input[data-cb-field="patOverride"]');
        if (patInp && patInp.value === "") patInp.placeholder = Math.round(r.pat);
        tr.querySelector('[data-col="pvf"]').textContent = r.pvFactor.toFixed(4);
        tr.querySelector('[data-col="pv"]').textContent = fmtCurrency(r.pv);
        const ccf = tr.querySelector('[data-col="cumcf"]');
        ccf.textContent = fmtCurrency(r.cumCF);
        ccf.className = `num ${r.cumCF >= 0 ? "positive" : "negative"}`;
        const cpv = tr.querySelector('[data-col="cumpv"]');
        cpv.textContent = fmtCurrency(r.cumPV);
        cpv.className = `num ${r.cumPV >= 0 ? "positive" : "negative"}`;
      });
    }

    document.getElementById("cb-cashflow-foot").innerHTML = `
      <tr>
        <td>Total / Net</td>
        <td class="num">${fmtCurrency(res.totalCF)}</td>
        <td class="num">${fmtCurrency(res.totalPAT)}</td>
        <td class="num">—</td>
        <td class="num">${fmtCurrency(res.pvInflows)}</td>
        <td class="num ${res.totalCF - res.initial >= 0 ? "positive" : "negative"}">${fmtCurrency(res.totalCF - res.initial)}</td>
        <td class="num ${res.npv >= 0 ? "positive" : "negative"}">${fmtCurrency(res.npv)} (NPV)</td>
      </tr>
    `;

    // Charts
    renderPaybackChart("cb-payback-chart", res.labels, res.cumCFSeries, res.cumPVSeries);
    renderNpvProfileChart("cb-npv-profile-chart", res.npvProfile, res.ratePct, res.irr);

    // Formula Working
    document.getElementById("cb-formula-working").innerHTML = `
      <div class="formula-block">
        <strong>1. Payback Period (PBP) &amp; Discounted Payback Period (DPBP):</strong>
        <code>PBP = Years before full recovery + (Unrecovered Cost / Cash Flow in recovery year) = ${fmtYears(res.payback)}\nDPBP (using discounted cash flows at ${res.ratePct.toFixed(2)}%) = ${fmtYears(res.discPayback)}</code>
      </div>
      <div class="formula-block">
        <strong>2. Accounting Rate of Return (ARR):</strong>
        <code>Annual Depreciation (SLM) = (${fmtCurrency(res.initial)} − ${fmtCurrency(res.salvage)}) / ${res.years} yrs = ${fmtCurrency(res.autoDep)}\nAvg. Annual PAT = ${fmtCurrency(res.totalPAT)} / ${res.years} = ${fmtCurrency(res.avgPAT)}\nARR = Avg. PAT / ${res.arrBasis === "initial" ? "Initial Investment" : "Average Investment"} = ${fmtCurrency(res.avgPAT)} / ${fmtCurrency(res.arrDenom)} = ${Number.isFinite(res.arr) ? res.arr.toFixed(2) + "%" : "—"}</code>
      </div>
      <div class="formula-block">
        <strong>3. Net Present Value (NPV), IRR &amp; Profitability Index (PI):</strong>
        <code>NPV = PV(Inflows) − CF₀ = ${fmtCurrency(res.pvInflows)} − ${fmtCurrency(res.initial)} = ${fmtCurrency(res.npv)}\nPI = PV(Inflows) / CF₀ = ${Number.isFinite(res.pi) ? res.pi.toFixed(3) + "x" : "—"}\nIRR (rate where NPV = 0) = ${Number.isFinite(res.irr) ? res.irr.toFixed(2) + "%" : "N/A"}</code>
      </div>
    `;

    return res;
  }

  return {
    calculate,
    render,
  };
})();
