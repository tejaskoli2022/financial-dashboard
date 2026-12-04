/* ==================== TAB 1: ESTIMATION OF COST OF CAPITAL ==================== */
window.CostOfCapitalModule = (function () {
  const { num, fmtCurrency, fmtPct, escapeHtml, renderAlerts, renderDonutChart, renderHorizontalBarChart } =
    window.FinUtils;

  const SOURCE_META = {
    equity_common: { label: "Equity Share Capital", expectedClass: "equity" },
    equity_retained: { label: "Retained Earnings", expectedClass: "equity" },
    equity_vc: { label: "Angel / Venture Equity", expectedClass: "equity" },
    pref_irredeemable: { label: "Irredeemable Preference Shares", expectedClass: "preference" },
    pref_redeemable: { label: "Redeemable Preference Shares", expectedClass: "preference" },
    debt_term_loan: { label: "Bank Term Loan", expectedClass: "debt" },
    debt_irredeemable: { label: "Irredeemable Debentures / Bonds", expectedClass: "debt" },
    debt_redeemable: { label: "Redeemable Debentures / Bonds", expectedClass: "debt" },
  };

  const CLASS_LABELS = {
    equity: "Equity",
    preference: "Preference",
    debt: "Debt",
  };

  function solveRedeemableYTM(np, annualCash, rv, n) {
    if (np <= 0 || rv <= 0 || n <= 0) return NaN;
    const pvAt = (r) => {
      let pv = 0;
      for (let t = 1; t <= n; t++) {
        pv += annualCash / Math.pow(1 + r, t);
      }
      pv += rv / Math.pow(1 + r, n);
      return pv;
    };
    let low = -0.5;
    let high = 2.0;
    let fLow = pvAt(low) - np;
    let fHigh = pvAt(high) - np;
    if (fLow * fHigh > 0) return NaN;
    for (let i = 0; i < 80; i++) {
      const mid = (low + high) / 2;
      const fMid = pvAt(mid) - np;
      if (Math.abs(fMid) < 1e-8) return mid * 100;
      if (fLow * fMid <= 0) {
        high = mid;
        fHigh = fMid;
      } else {
        low = mid;
        fLow = fMid;
      }
    }
    return ((low + high) / 2) * 100;
  }

  function computeSourceCost(src, taxRatePct, redeemMethod) {
    const errors = [];
    const warnings = [];
    const meta = SOURCE_META[src.sourceType] || SOURCE_META.equity_common;
    const expectedClass = meta.expectedClass;
    const isMismatch = src.classification !== expectedClass;
    if (isMismatch) {
      errors.push(
        `"${src.name || meta.label}" is a ${meta.label} instrument and must be classified as ${CLASS_LABELS[expectedClass]}, not ${CLASS_LABELS[src.classification]}.`
      );
    }

    const amount = num(src.amount, 0);
    if (amount < 0) errors.push(`"${src.name}": Capital amount cannot be negative.`);

    const taxFrac = Math.min(1, Math.max(0, taxRatePct / 100));
    let preTaxCost = 0;
    let afterTaxCost = 0;
    let formulaText = "";

    const type = src.sourceType;
    if (type.startsWith("equity")) {
      const method = src.method || "dgm";
      const isRetained = type === "equity_retained";
      const fPct = isRetained ? 0 : num(src.flotationPct, 0);
      if (fPct < 0 || fPct >= 100) errors.push(`"${src.name}": Flotation cost must be between 0% and 99.9%.`);

      if (method === "dgm") {
        const div = num(src.dividend, 0);
        const price = num(src.price, 0);
        const g = num(src.growthPct, 0);
        if (price <= 0) {
          errors.push(`"${src.name}": Share market/issue price (P₀) must be > 0.`);
        } else {
          const np = price * (1 - fPct / 100);
          const d1 = src.dType === "d0" ? div * (1 + g / 100) : div;
          if (np <= 0) {
            errors.push(`"${src.name}": Net proceeds must be > 0.`);
          } else {
            preTaxCost = (d1 / np) * 100 + g;
            afterTaxCost = preTaxCost;
            formulaText = `Ke = (D₁ / NP) + g = (${d1.toFixed(2)} / ${np.toFixed(2)}) + ${g.toFixed(2)}% = ${afterTaxCost.toFixed(2)}%`;
          }
        }
        if (div < 0) warnings.push(`"${src.name}": Dividend is negative.`);
      } else if (method === "capm") {
        const rf = num(src.rf, 0);
        const beta = num(src.beta, 1);
        const rm = num(src.rm, 0);
        preTaxCost = rf + beta * (rm - rf);
        afterTaxCost = preTaxCost;
        formulaText = `Ke = Rf + β(Rm − Rf) = ${rf.toFixed(2)}% + ${beta.toFixed(2)}(${rm.toFixed(2)}% − ${rf.toFixed(2)}%) = ${afterTaxCost.toFixed(2)}%`;
        if (rm < rf) warnings.push(`"${src.name}": Market return (Rm) is below Risk-free rate (Rf).`);
      } else if (method === "ep") {
        const eps = num(src.eps, 0);
        const price = num(src.price, 0);
        if (price <= 0) {
          errors.push(`"${src.name}": Market price (P₀) must be > 0 for E/P ratio.`);
        } else {
          const np = price * (1 - fPct / 100);
          preTaxCost = (eps / np) * 100;
          afterTaxCost = preTaxCost;
          formulaText = `Ke = EPS / NP = ${eps.toFixed(2)} / ${np.toFixed(2)} = ${afterTaxCost.toFixed(2)}%`;
        }
      } else {
        preTaxCost = num(src.directRate, 0);
        afterTaxCost = preTaxCost;
        formulaText = `Ke (Direct / Required Hurdle) = ${afterTaxCost.toFixed(2)}%`;
      }
      if (afterTaxCost < 0) warnings.push(`"${src.name}": Calculated cost of equity is negative.`);
    } else if (type.startsWith("pref")) {
      const divRate = num(src.divRate, 0);
      const fv = num(src.faceValue, 100);
      const p0 = num(src.issuePrice, 100);
      const fPct = num(src.flotationPct, 0);
      if (fv <= 0 || p0 <= 0) {
        errors.push(`"${src.name}": Face value and issue price must be > 0.`);
      } else if (fPct < 0 || fPct >= 100) {
        errors.push(`"${src.name}": Flotation cost must be between 0% and 99.9%.`);
      } else {
        const dp = (divRate / 100) * fv;
        const np = p0 * (1 - fPct / 100);
        if (type === "pref_irredeemable") {
          preTaxCost = (dp / np) * 100;
          afterTaxCost = preTaxCost;
          formulaText = `Kp = Dp / NP = ${dp.toFixed(2)} / ${np.toFixed(2)} = ${afterTaxCost.toFixed(2)}% (Pref dividends are not tax-deductible)`;
        } else {
          const rv = num(src.redemptionValue, fv);
          const n = num(src.years, 1);
          if (n <= 0 || rv <= 0) {
            errors.push(`"${src.name}": Maturity years and redemption value must be > 0.`);
          } else if (redeemMethod === "irr") {
            const exact = solveRedeemableYTM(np, dp, rv, n);
            preTaxCost = Number.isFinite(exact) ? exact : 0;
            afterTaxCost = preTaxCost;
            formulaText = `Kp (Exact YTM over ${n} yrs, NP=${np.toFixed(2)}, Dp=${dp.toFixed(2)}, RV=${rv.toFixed(2)}) = ${afterTaxCost.toFixed(2)}%`;
          } else {
            preTaxCost = ((dp + (rv - np) / n) / ((rv + np) / 2)) * 100;
            afterTaxCost = preTaxCost;
            formulaText = `Kp = [Dp + (RV − NP)/n] / [(RV + NP)/2] = [${dp.toFixed(2)} + ${(rv - np).toFixed(2)}/${n}] / ${((rv + np) / 2).toFixed(2)} = ${afterTaxCost.toFixed(2)}%`;
          }
        }
      }
    } else {
      // Debt instruments
      const rPct = num(src.interestRate, 0);
      if (rPct < 0) errors.push(`"${src.name}": Interest / coupon rate cannot be negative.`);
      if (type === "debt_term_loan") {
        preTaxCost = rPct;
        afterTaxCost = rPct * (1 - taxFrac);
        formulaText = `Kd (After-tax) = r × (1 − T) = ${rPct.toFixed(2)}% × (1 − ${taxFrac.toFixed(4)}) = ${afterTaxCost.toFixed(2)}%`;
      } else {
        const fv = num(src.faceValue, 1000);
        const p0 = num(src.issuePrice, 1000);
        const fPct = num(src.flotationPct, 0);
        if (fv <= 0 || p0 <= 0) {
          errors.push(`"${src.name}": Face value and issue price must be > 0.`);
        } else if (fPct < 0 || fPct >= 100) {
          errors.push(`"${src.name}": Flotation cost must be between 0% and 99.9%.`);
        } else {
          const interest = (rPct / 100) * fv;
          const np = p0 * (1 - fPct / 100);
          if (type === "debt_irredeemable") {
            preTaxCost = (interest / np) * 100;
            afterTaxCost = ((interest * (1 - taxFrac)) / np) * 100;
            formulaText = `Kd (After-tax) = [I(1 − T)] / NP = [${interest.toFixed(2)}(1 − ${taxFrac.toFixed(4)})] / ${np.toFixed(2)} = ${afterTaxCost.toFixed(2)}%`;
          } else {
            const rv = num(src.redemptionValue, fv);
            const n = num(src.years, 1);
            if (n <= 0 || rv <= 0) {
              errors.push(`"${src.name}": Maturity years and redemption value must be > 0.`);
            } else if (redeemMethod === "irr") {
              const preExact = solveRedeemableYTM(np, interest, rv, n);
              const postExact = solveRedeemableYTM(np, interest * (1 - taxFrac), rv, n);
              preTaxCost = Number.isFinite(preExact) ? preExact : 0;
              afterTaxCost = Number.isFinite(postExact) ? postExact : 0;
              formulaText = `Kd (Exact YTM post-tax over ${n} yrs, NP=${np.toFixed(2)}, I(1−T)=${(interest * (1 - taxFrac)).toFixed(2)}, RV=${rv.toFixed(2)}) = ${afterTaxCost.toFixed(2)}%`;
            } else {
              preTaxCost = ((interest + (rv - np) / n) / ((rv + np) / 2)) * 100;
              afterTaxCost = ((interest * (1 - taxFrac) + (rv - np) / n) / ((rv + np) / 2)) * 100;
              formulaText = `Kd (After-tax) = [I(1 − T) + (RV − NP)/n] / [(RV + NP)/2] = [${(interest * (1 - taxFrac)).toFixed(2)} + ${(rv - np).toFixed(2)}/${n}] / ${((rv + np) / 2).toFixed(2)} = ${afterTaxCost.toFixed(2)}%`;
            }
          }
        }
      }
    }

    return {
      ...src,
      expectedClass,
      isMismatch,
      amount,
      preTaxCost,
      afterTaxCost,
      formulaText,
      errors,
      warnings,
    };
  }

  function calculate(waccState) {
    const taxRate = num(waccState.taxRate, 25);
    const redeemMethod = waccState.redeemMethod || "approx";
    const errors = [];
    const warnings = [];

    if (taxRate < 0 || taxRate > 100) {
      errors.push("Corporate Tax Rate (T) must be between 0% and 100%.");
    }

    const items = (waccState.sources || []).map((s) => computeSourceCost(s, taxRate, redeemMethod));
    items.forEach((it) => {
      errors.push(...it.errors);
      warnings.push(...it.warnings);
    });

    const totalCapital = items.reduce((sum, it) => sum + Math.max(0, it.amount), 0);
    if (totalCapital <= 0) {
      errors.push("Total capital raised must be greater than 0 to compute WACC.");
    }

    let wacc = 0;
    const totalsByClass = {
      equity: { amount: 0, weightedCost: 0 },
      preference: { amount: 0, weightedCost: 0 },
      debt: { amount: 0, weightedCost: 0 },
    };

    const rows = items.map((it) => {
      const weight = totalCapital > 0 ? Math.max(0, it.amount) / totalCapital : 0;
      const weightedCost = weight * it.afterTaxCost;
      wacc += weightedCost;
      const bucket = totalsByClass[it.classification] || totalsByClass.equity;
      bucket.amount += Math.max(0, it.amount);
      bucket.weightedCost += weightedCost;
      return {
        ...it,
        weight,
        weightPct: weight * 100,
        weightedCost,
      };
    });

    const classSummary = {
      equity: {
        amount: totalsByClass.equity.amount,
        weightPct: totalCapital > 0 ? (totalsByClass.equity.amount / totalCapital) * 100 : 0,
        avgCost:
          totalsByClass.equity.amount > 0
            ? (totalsByClass.equity.weightedCost / (totalsByClass.equity.amount / totalCapital))
            : null,
      },
      preference: {
        amount: totalsByClass.preference.amount,
        weightPct: totalCapital > 0 ? (totalsByClass.preference.amount / totalCapital) * 100 : 0,
        avgCost:
          totalsByClass.preference.amount > 0
            ? (totalsByClass.preference.weightedCost / (totalsByClass.preference.amount / totalCapital))
            : null,
      },
      debt: {
        amount: totalsByClass.debt.amount,
        weightPct: totalCapital > 0 ? (totalsByClass.debt.amount / totalCapital) * 100 : 0,
        avgCost:
          totalsByClass.debt.amount > 0
            ? (totalsByClass.debt.weightedCost / (totalsByClass.debt.amount / totalCapital))
            : null,
      },
    };

    const debtToEquity =
      classSummary.equity.amount > 0 ? classSummary.debt.amount / classSummary.equity.amount : null;

    return {
      taxRate,
      redeemMethod,
      totalCapital,
      wacc,
      rows,
      classSummary,
      debtToEquity,
      errors,
      warnings,
    };
  }

  function renderSourceFields(src) {
    const t = src.sourceType;
    const isRetained = t === "equity_retained";

    if (t.startsWith("equity")) {
      const method = src.method || "dgm";
      let methodInputs = "";
      if (method === "dgm") {
        methodInputs = `
          <div class="field">
            <label>Dividend Basis</label>
            <select data-field="dType">
              <option value="d1" ${src.dType !== "d0" ? "selected" : ""}>Expected Next Dividend (D₁)</option>
              <option value="d0" ${src.dType === "d0" ? "selected" : ""}>Current Dividend (D₀)</option>
            </select>
          </div>
          <div class="field">
            <label>Dividend per Share</label>
            <input type="number" step="0.1" min="0" data-field="dividend" value="${num(src.dividend, 0)}" />
          </div>
          <div class="field">
            <label>Market / Issue Price (P₀)</label>
            <input type="number" step="1" min="0.01" data-field="price" value="${num(src.price, 100)}" />
          </div>
          <div class="field">
            <label>Growth Rate g (%)</label>
            <input type="number" step="0.1" data-field="growthPct" value="${num(src.growthPct, 0)}" />
          </div>
          ${
            isRetained
              ? ""
              : `<div class="field">
                  <label>Flotation Cost (%)</label>
                  <input type="number" step="0.1" min="0" max="99" data-field="flotationPct" value="${num(src.flotationPct, 0)}" />
                </div>`
          }
        `;
      } else if (method === "capm") {
        methodInputs = `
          <div class="field">
            <label>Risk-Free Rate Rf (%)</label>
            <input type="number" step="0.1" data-field="rf" value="${num(src.rf, 7)}" />
          </div>
          <div class="field">
            <label>Beta (β)</label>
            <input type="number" step="0.05" data-field="beta" value="${num(src.beta, 1)}" />
          </div>
          <div class="field">
            <label>Market Return Rm (%)</label>
            <input type="number" step="0.1" data-field="rm" value="${num(src.rm, 14)}" />
          </div>
        `;
      } else if (method === "ep") {
        methodInputs = `
          <div class="field">
            <label>Earnings Per Share (EPS)</label>
            <input type="number" step="0.1" data-field="eps" value="${num(src.eps, 15)}" />
          </div>
          <div class="field">
            <label>Market Price (P₀)</label>
            <input type="number" step="1" min="0.01" data-field="price" value="${num(src.price, 100)}" />
          </div>
          ${
            isRetained
              ? ""
              : `<div class="field">
                  <label>Flotation Cost (%)</label>
                  <input type="number" step="0.1" min="0" max="99" data-field="flotationPct" value="${num(src.flotationPct, 0)}" />
                </div>`
          }
        `;
      } else {
        methodInputs = `
          <div class="field">
            <label>Required Return / Direct Ke (%)</label>
            <input type="number" step="0.1" data-field="directRate" value="${num(src.directRate, 18)}" />
          </div>
        `;
      }

      return `
        <div class="field">
          <label>Calculation Method</label>
          <select data-field="method">
            <option value="dgm" ${method === "dgm" ? "selected" : ""}>Dividend Growth (Gordon)</option>
            <option value="capm" ${method === "capm" ? "selected" : ""}>CAPM (Rf + β(Rm − Rf))</option>
            <option value="ep" ${method === "ep" ? "selected" : ""}>Earnings-Price Ratio (EPS/P₀)</option>
            <option value="direct" ${method === "direct" ? "selected" : ""}>Direct Expected Return (%)</option>
          </select>
        </div>
        ${methodInputs}
      `;
    }

    if (t.startsWith("pref")) {
      return `
        <div class="field">
          <label>Pref. Dividend Rate (%)</label>
          <input type="number" step="0.1" min="0" data-field="divRate" value="${num(src.divRate, 10)}" />
        </div>
        <div class="field">
          <label>Face Value (FV)</label>
          <input type="number" step="1" min="1" data-field="faceValue" value="${num(src.faceValue, 100)}" />
        </div>
        <div class="field">
          <label>Issue Price (P₀)</label>
          <input type="number" step="1" min="1" data-field="issuePrice" value="${num(src.issuePrice, 100)}" />
        </div>
        <div class="field">
          <label>Flotation Cost (%)</label>
          <input type="number" step="0.1" min="0" max="99" data-field="flotationPct" value="${num(src.flotationPct, 0)}" />
        </div>
        ${
          t === "pref_redeemable"
            ? `
              <div class="field">
                <label>Redemption Value (RV)</label>
                <input type="number" step="1" min="1" data-field="redemptionValue" value="${num(src.redemptionValue, 100)}" />
              </div>
              <div class="field">
                <label>Maturity (Years n)</label>
                <input type="number" step="1" min="1" data-field="years" value="${num(src.years, 5)}" />
              </div>
            `
            : ""
        }
      `;
    }

    // Debt
    if (t === "debt_term_loan") {
      return `
        <div class="field">
          <label>Annual Interest Rate (%)</label>
          <input type="number" step="0.1" min="0" data-field="interestRate" value="${num(src.interestRate, 10)}" />
        </div>
      `;
    }

    return `
      <div class="field">
        <label>Coupon / Interest Rate (%)</label>
        <input type="number" step="0.1" min="0" data-field="interestRate" value="${num(src.interestRate, 10)}" />
      </div>
      <div class="field">
        <label>Bond Face Value (FV)</label>
        <input type="number" step="10" min="1" data-field="faceValue" value="${num(src.faceValue, 1000)}" />
      </div>
      <div class="field">
        <label>Issue / Market Price (P₀)</label>
        <input type="number" step="10" min="1" data-field="issuePrice" value="${num(src.issuePrice, 1000)}" />
      </div>
      <div class="field">
        <label>Flotation Cost (%)</label>
        <input type="number" step="0.1" min="0" max="99" data-field="flotationPct" value="${num(src.flotationPct, 0)}" />
      </div>
      ${
        t === "debt_redeemable"
          ? `
            <div class="field">
              <label>Redemption Value (RV)</label>
              <input type="number" step="10" min="1" data-field="redemptionValue" value="${num(src.redemptionValue, 1000)}" />
            </div>
            <div class="field">
              <label>Maturity (Years n)</label>
              <input type="number" step="1" min="1" data-field="years" value="${num(src.years, 5)}" />
            </div>
          `
          : ""
      }
    `;
  }

  function render(waccState, onChange, rebuildSources = true) {
    const res = calculate(waccState);
    renderAlerts("wacc-alerts", "wacc-validation-badge", res.errors, res.warnings);

    // Global fields sync
    const taxInput = document.getElementById("wacc-tax-rate");
    if (document.activeElement !== taxInput) taxInput.value = waccState.taxRate;
    document.getElementById("wacc-redeem-method").value = waccState.redeemMethod || "approx";

    // KPI Cards
    document.getElementById("kpi-wacc").textContent = res.totalCapital > 0 ? fmtPct(res.wacc) : "—";
    document.getElementById("kpi-wacc-sub").textContent = `Tax Rate: ${res.taxRate.toFixed(1)}%`;

    document.getElementById("kpi-ke").textContent =
      res.classSummary.equity.avgCost !== null ? fmtPct(res.classSummary.equity.avgCost) : "N/A";
    document.getElementById("kpi-ke-weight").textContent = `Weight: ${res.classSummary.equity.weightPct.toFixed(1)}%`;

    document.getElementById("kpi-kp").textContent =
      res.classSummary.preference.avgCost !== null ? fmtPct(res.classSummary.preference.avgCost) : "N/A";
    document.getElementById("kpi-kp-weight").textContent =
      res.classSummary.preference.amount > 0
        ? `Weight: ${res.classSummary.preference.weightPct.toFixed(1)}%`
        : "Not issued";

    document.getElementById("kpi-kd").textContent =
      res.classSummary.debt.avgCost !== null ? fmtPct(res.classSummary.debt.avgCost) : "N/A";
    document.getElementById("kpi-kd-weight").textContent = `Weight: ${res.classSummary.debt.weightPct.toFixed(1)}%`;

    document.getElementById("kpi-total-funds").textContent = fmtCurrency(res.totalCapital);
    document.getElementById("kpi-de-ratio").textContent =
      res.debtToEquity !== null ? `D/E Ratio: ${res.debtToEquity.toFixed(2)}x` : "D/E Ratio: ∞ (No Equity)";

    // Sources List (rebuild only when structure/preset/method changes, else update chips in place)
    const listEl = document.getElementById("wacc-sources-list");
    if (rebuildSources || listEl.children.length !== res.rows.length) {
      listEl.innerHTML = res.rows
        .map((src, idx) => {
          const typeOptions = Object.entries(SOURCE_META)
            .map(
              ([k, v]) =>
                `<option value="${k}" ${src.sourceType === k ? "selected" : ""}>${escapeHtml(v.label)}</option>`
            )
            .join("");

          return `
            <div class="source-card ${src.isMismatch ? "has-mismatch" : ""}" data-index="${idx}">
              <div class="source-card-head">
                <div class="source-title-area">
                  <input type="text" class="source-name-input" data-field="name" value="${escapeHtml(src.name)}" aria-label="Source name" />
                  <span class="class-pill class-${src.classification}">${CLASS_LABELS[src.classification]}</span>
                </div>
                <div class="inline-group">
                  <span class="source-cost-chip">After-Tax Cost: ${fmtPct(src.afterTaxCost)}</span>
                  <button type="button" class="btn btn-danger-ghost" data-action="remove">Remove</button>
                </div>
              </div>

              <div class="source-grid">
                <div class="field">
                  <label>Source Instrument</label>
                  <select data-field="sourceType">${typeOptions}</select>
                </div>
                <div class="field">
                  <label>Classification</label>
                  <select data-field="classification" class="${src.isMismatch ? "input-error" : ""}">
                    <option value="equity" ${src.classification === "equity" ? "selected" : ""}>Equity</option>
                    <option value="preference" ${src.classification === "preference" ? "selected" : ""}>Preference</option>
                    <option value="debt" ${src.classification === "debt" ? "selected" : ""}>Debt</option>
                  </select>
                </div>
                <div class="field">
                  <label>Funds Raised / Amount</label>
                  <input type="number" step="50000" min="0" data-field="amount" value="${src.amount}" />
                </div>
                ${renderSourceFields(src)}
              </div>
              ${
                src.isMismatch
                  ? `<div class="mismatch-note">Classification mismatch: ${escapeHtml(
                      SOURCE_META[src.sourceType].label
                    )} should be classified under <strong>${CLASS_LABELS[src.expectedClass]}</strong>.</div>`
                  : ""
              }
            </div>
          `;
        })
        .join("");

      // Bind events inside source cards
      listEl.querySelectorAll(".source-card").forEach((card) => {
        const idx = Number(card.dataset.index);
        card.querySelector('[data-action="remove"]').addEventListener("click", () => {
          waccState.sources.splice(idx, 1);
          onChange(true);
        });
        card.querySelectorAll("[data-field]").forEach((input) => {
          const field = input.dataset.field;
          const evt = input.tagName === "SELECT" ? "change" : "input";
          input.addEventListener(evt, (e) => {
            const val = e.target.value;
            const targetSrc = waccState.sources[idx];
            if (field === "sourceType") {
              targetSrc.sourceType = val;
              targetSrc.classification = SOURCE_META[val].expectedClass;
              if (!targetSrc.name || Object.values(SOURCE_META).some((m) => m.label === targetSrc.name)) {
                targetSrc.name = SOURCE_META[val].label;
              }
            } else if (["name", "classification", "method", "dType"].includes(field)) {
              targetSrc[field] = val;
            } else {
              targetSrc[field] = val === "" ? 0 : Number(val);
            }
            onChange(field === "sourceType" || field === "method" || field === "classification");
          });
        });
      });
    } else {
      // Update dynamic cost chips without disturbing focused inputs
      res.rows.forEach((src, idx) => {
        const card = listEl.children[idx];
        if (!card) return;
        const chip = card.querySelector(".source-cost-chip");
        if (chip) chip.textContent = `After-Tax Cost: ${fmtPct(src.afterTaxCost)}`;
      });
    }

    // Schedule Table
    const tbody = document.getElementById("wacc-schedule-body");
    tbody.innerHTML = res.rows
      .map(
        (r) => `
        <tr>
          <td>${escapeHtml(r.name)}</td>
          <td><span class="class-pill class-${r.classification}">${CLASS_LABELS[r.classification]}</span></td>
          <td class="num">${fmtCurrency(r.amount)}</td>
          <td class="num">${r.weightPct.toFixed(2)}%</td>
          <td class="num">${r.afterTaxCost.toFixed(2)}%</td>
          <td class="num"><strong>${r.weightedCost.toFixed(2)}%</strong></td>
        </tr>
      `
      )
      .join("");

    document.getElementById("wacc-schedule-foot").innerHTML = `
      <tr>
        <td colspan="2">Total / WACC</td>
        <td class="num">${fmtCurrency(res.totalCapital)}</td>
        <td class="num">${res.totalCapital > 0 ? "100.00%" : "0.00%"}</td>
        <td class="num">—</td>
        <td class="num">${fmtPct(res.wacc)}</td>
      </tr>
    `;

    // Charts
    renderDonutChart("wacc-donut-chart", [
      { label: "Equity", value: res.classSummary.equity.amount, color: "#0f5c4d" },
      { label: "Preference", value: res.classSummary.preference.amount, color: "#d97706" },
      { label: "Debt", value: res.classSummary.debt.amount, color: "#2563eb" },
    ]);

    const colorMap = { equity: "#0f5c4d", preference: "#d97706", debt: "#2563eb" };
    renderHorizontalBarChart(
      "wacc-bar-chart",
      res.rows.map((r) => ({
        label: r.name,
        cost: r.afterTaxCost,
        color: colorMap[r.classification] || "#0f5c4d",
      })),
      "After-Tax Component Cost (%)"
    );

    // Formula Working Drawer
    document.getElementById("wacc-formula-working").innerHTML = `
      <div class="formula-block">
        <strong>Overall WACC Formula:</strong>
        <code>WACC = Σ (Weightᵢ × After-Tax Costᵢ) = (We × Ke) + (Wp × Kp) + (Wd × Kd) = ${res.wacc.toFixed(2)}%</code>
      </div>
      ${res.rows
        .map(
          (r) => `
        <div class="formula-block">
          <strong>${escapeHtml(r.name)} (${CLASS_LABELS[r.classification]} · Weight ${r.weightPct.toFixed(2)}%):</strong>
          <code>${escapeHtml(r.formulaText || "Check input values")} → Contribution = ${r.weight.toFixed(4)} × ${r.afterTaxCost.toFixed(2)}% = ${r.weightedCost.toFixed(2)}%</code>
        </div>`
        )
        .join("")}
    `;

    return res;
  }

  function createBlankSource(sourceType) {
    const meta = SOURCE_META[sourceType] || SOURCE_META.equity_common;
    return {
      id: "src_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      sourceType,
      classification: meta.expectedClass,
      name: meta.label,
      amount: 1000000,
      method: "dgm",
      dType: "d1",
      dividend: 12,
      price: 100,
      flotationPct: sourceType === "equity_retained" ? 0 : 2,
      growthPct: 5,
      rf: 7,
      beta: 1.15,
      rm: 14.5,
      eps: 15,
      directRate: 16,
      divRate: 10,
      faceValue: sourceType.startsWith("pref") ? 100 : 1000,
      issuePrice: sourceType.startsWith("pref") ? 100 : 1000,
      redemptionValue: sourceType.startsWith("pref") ? 100 : 1000,
      years: 5,
      interestRate: 10.5,
    };
  }

  return {
    calculate,
    render,
    createBlankSource,
  };
})();
