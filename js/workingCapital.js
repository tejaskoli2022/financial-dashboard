/* ==================== TAB 3: WORKING CAPITAL ESTIMATION ==================== */
window.WorkingCapitalModule = (function () {
  const { num, fmtCurrency, fmtDays, escapeHtml, renderAlerts, renderCycleChart } = window.FinUtils;

  function calculate(wcState, linkedWacc) {
    const errors = [];
    const warnings = [];
    const mode = wcState.mode || "values";
    const daysInYear = Math.max(1, num(wcState.daysInYear, 365));
    const contingencyPct = num(wcState.contingencyPct, 0);

    if (contingencyPct < 0 || contingencyPct > 50) {
      errors.push("Safety margin / contingency percentage must be between 0% and 50%.");
    }

    let creditSales = 0;
    let prodCost = 0;
    let rmCost = 0;
    let creditPurchases = 0;
    let rmHolding = 0;
    let wipHolding = 0;
    let fgHolding = 0;
    let debtors = 0;
    let cash = 0;
    let creditors = 0;
    let otherCl = 0;

    let rmDays = 0;
    let wipDays = 0;
    let fgDays = 0;
    let debtorDays = 0;
    let creditorDays = 0;

    if (mode === "values") {
      const v = wcState.values;
      creditSales = num(v.creditSales, 0);
      prodCost = num(v.productionCost, 0);
      rmCost = num(v.rmCost, 0);
      creditPurchases = num(v.creditPurchases, 0);
      rmHolding = num(v.rmHolding, 0);
      wipHolding = num(v.wipHolding, 0);
      fgHolding = num(v.fgHolding, 0);
      debtors = num(v.debtors, 0);
      cash = num(v.cash, 0);
      creditors = num(v.creditors, 0);
      otherCl = num(v.otherCl, 0);

      const allVals = [
        ["Annual Credit Sales", creditSales],
        ["Production Cost", prodCost],
        ["Raw Material Consumed", rmCost],
        ["Credit Purchases", creditPurchases],
        ["Raw Material Holding", rmHolding],
        ["Work-in-Progress", wipHolding],
        ["Finished Goods", fgHolding],
        ["Trade Debtors", debtors],
        ["Cash Balance", cash],
        ["Unpaid Suppliers (Creditors)", creditors],
        ["Outstanding Expenses", otherCl],
      ];
      allVals.forEach(([label, val]) => {
        if (val < 0) errors.push(`${label} cannot be negative.`);
      });

      const rmBase = rmCost > 0 ? rmCost : prodCost;
      if (rmCost <= 0 && prodCost > 0 && rmHolding > 0) {
        warnings.push("Raw Material Consumed is 0; using Production Cost as the denominator for RM Holding Period.");
      }
      const purchaseBase = creditPurchases > 0 ? creditPurchases : rmBase;
      if (creditPurchases <= 0 && purchaseBase > 0 && creditors > 0) {
        warnings.push("Credit Purchases is 0; using Raw Material / Production Cost for Creditors Payment Period.");
      }

      if (creditSales <= 0 && debtors > 0) errors.push("Annual Credit Sales must be > 0 to compute Debtors Collection Period.");
      if (prodCost <= 0 && (wipHolding > 0 || fgHolding > 0))
        errors.push("Annual Production Cost must be > 0 to compute WIP and Finished Goods Holding Periods.");
      if (rmBase <= 0 && rmHolding > 0) errors.push("Raw Material Cost or Production Cost must be > 0 for RM Holding Period.");
      if (purchaseBase <= 0 && creditors > 0)
        errors.push("Credit Purchases (or Cost) must be > 0 for Creditors Payment Period.");

      rmDays = rmBase > 0 ? (rmHolding / rmBase) * daysInYear : 0;
      wipDays = prodCost > 0 ? (wipHolding / prodCost) * daysInYear : 0;
      fgDays = prodCost > 0 ? (fgHolding / prodCost) * daysInYear : 0;
      debtorDays = creditSales > 0 ? (debtors / creditSales) * daysInYear : 0;
      creditorDays = purchaseBase > 0 ? (creditors / purchaseBase) * daysInYear : 0;
    } else {
      const d = wcState.daysMode;
      creditSales = num(d.sales, 0);
      rmCost = num(d.rmCost, 0);
      prodCost = num(d.prodCost, 0);
      creditPurchases = num(d.purchases, 0);
      rmDays = num(d.rmDays, 0);
      wipDays = num(d.wipDays, 0);
      fgDays = num(d.fgDays, 0);
      debtorDays = num(d.debtorDays, 0);
      creditorDays = num(d.creditorDays, 0);
      cash = num(d.cash, 0);
      otherCl = num(d.otherCl, 0);

      if (
        creditSales < 0 ||
        rmCost < 0 ||
        prodCost < 0 ||
        creditPurchases < 0 ||
        rmDays < 0 ||
        wipDays < 0 ||
        fgDays < 0 ||
        debtorDays < 0 ||
        creditorDays < 0 ||
        cash < 0 ||
        otherCl < 0
      ) {
        errors.push("Working capital costs, holding days, and cash/liability balances cannot be negative.");
      }

      const rmBase = rmCost > 0 ? rmCost : prodCost;
      const purchaseBase = creditPurchases > 0 ? creditPurchases : rmBase;
      rmHolding = rmBase * (rmDays / daysInYear);
      wipHolding = prodCost * (wipDays / daysInYear);
      fgHolding = prodCost * (fgDays / daysInYear);
      debtors = creditSales * (debtorDays / daysInYear);
      creditors = purchaseBase * (creditorDays / daysInYear);
    }

    const ihp = rmDays + wipDays + fgDays;
    const goc = ihp + debtorDays;
    const ccc = goc - creditorDays;

    const totalInventory = rmHolding + wipHolding + fgHolding;
    const totalCA = totalInventory + debtors + cash;
    const totalCL = creditors + otherCl;
    const baseNWC = totalCA - totalCL;
    const contingencyAmt = baseNWC > 0 ? baseNWC * (contingencyPct / 100) : 0;
    const nwc = baseNWC + contingencyAmt;

    const currentRatio = totalCL > 0 ? totalCA / totalCL : totalCA > 0 ? Infinity : 0;
    const quickRatio = totalCL > 0 ? (totalCA - totalInventory) / totalCL : totalCA - totalInventory > 0 ? Infinity : 0;

    if (baseNWC < 0) {
      warnings.push("Net Working Capital is negative (Current Liabilities exceed Current Assets). Monitor short-term liquidity closely.");
    }
    if (Number.isFinite(currentRatio) && currentRatio > 0 && currentRatio < 1.2) {
      warnings.push(`Current Ratio (${currentRatio.toFixed(2)}x) is below the 1.33x Indian banking (Tandon Committee) comfort norm.`);
    }

    // Optimization Recommendations & Cash Release Quantification
    const waccRate = Number.isFinite(linkedWacc) && linkedWacc > 0 ? linkedWacc / 100 : 0.12;
    const recommendations = [];
    let potentialCashFreed = 0;

    const dailySales = creditSales / daysInYear;
    const dailyProd = prodCost / daysInYear;
    const dailyPurch = (creditPurchases > 0 ? creditPurchases : rmCost > 0 ? rmCost : prodCost) / daysInYear;

    if (rmDays > 35) {
      const cutDays = Math.min(12, Math.round(rmDays * 0.2));
      const freed = (rmCost > 0 ? rmCost : prodCost) / daysInYear * cutDays;
      potentialCashFreed += freed;
      recommendations.push({
        warn: true,
        title: `Tighten Raw Material Holding (${rmDays.toFixed(1)} days → ${(rmDays - cutDays).toFixed(1)} days)`,
        desc: `Adopt EOQ reorder points and staggered tea-leaf vendor deliveries. Cutting RM buffer by ${cutDays} days releases ${fmtCurrency(freed)} in locked cash.`,
      });
    }

    if (wipDays > 12) {
      const cutDays = Math.min(4, Math.round(wipDays * 0.25));
      const freed = dailyProd * cutDays;
      potentialCashFreed += freed;
      recommendations.push({
        warn: true,
        title: `Streamline WIP Processing Cycle (${wipDays.toFixed(1)} days → ${(wipDays - cutDays).toFixed(1)} days)`,
        desc: `Eliminate blending/packaging batch bottlenecks via SMED changeover scheduling. Shaving ${cutDays} WIP days unlocks ${fmtCurrency(freed)}.`,
      });
    }

    if (fgDays > 25) {
      const cutDays = Math.min(8, Math.round(fgDays * 0.2));
      const freed = dailyProd * cutDays;
      potentialCashFreed += freed;
      recommendations.push({
        warn: true,
        title: `Accelerate Finished Goods Turnover (${fgDays.toFixed(1)} days → ${(fgDays - cutDays).toFixed(1)} days)`,
        desc: `Move slow-moving SKUs to make-to-order and align distributor dispatches with rolling 4-week demand forecasts to free ${fmtCurrency(freed)}.`,
      });
    }

    if (debtorDays > 35) {
      const cutDays = Math.min(12, Math.round(debtorDays * 0.25));
      const freed = dailySales * cutDays;
      potentialCashFreed += freed;
      recommendations.push({
        warn: true,
        title: `Reduce Debtors Collection Period (${debtorDays.toFixed(1)} days → ${(debtorDays - cutDays).toFixed(1)} days)`,
        desc: `Offer a 1.5% early-settlement discount (2/10 net 45), automate GST e-invoicing reminders, and use TReDS bill discounting. Cutting ${cutDays} DSO days unlocks ${fmtCurrency(freed)}.`,
      });
    }

    if (creditorDays < 45 && dailyPurch > 0) {
      const addDays = Math.min(10, Math.round(45 - creditorDays));
      if (addDays >= 3) {
        const freed = dailyPurch * addDays;
        potentialCashFreed += freed;
        recommendations.push({
          warn: false,
          title: `Negotiate Supplier Credit Extension (${creditorDays.toFixed(1)} days → ${(creditorDays + addDays).toFixed(1)} days)`,
          desc: `Consolidate packaging & logistics spend with preferred vendors to extend credit terms by ${addDays} days without hurting small growers, conserving ${fmtCurrency(freed)}.`,
        });
      }
    }

    if (Number.isFinite(currentRatio) && currentRatio > 2.4) {
      recommendations.push({
        warn: false,
        title: `Rebalance Excess Liquidity (Current Ratio ${currentRatio.toFixed(2)}x > 2.4x)`,
        desc: `Idle working capital earns below WACC (${(waccRate * 100).toFixed(1)}%). Sweep excess cash into short-term debt reduction or liquid treasury instruments.`,
      });
    }

    if (recommendations.length === 0) {
      recommendations.push({
        warn: false,
        title: "Working Capital Cycle is Well-Optimized",
        desc: `Your Cash Conversion Cycle (${ccc.toFixed(1)} days) and Current Ratio (${Number.isFinite(currentRatio) ? currentRatio.toFixed(2) + "x" : "N/A"}) are balanced. Continue monthly aging reviews of receivables and tea inventory.`,
      });
    }

    const annualFinancingSaving = potentialCashFreed * waccRate;

    return {
      mode,
      daysInYear,
      contingencyPct,
      creditSales,
      prodCost,
      rmCost,
      creditPurchases,
      rmHolding,
      wipHolding,
      fgHolding,
      totalInventory,
      debtors,
      cash,
      creditors,
      otherCl,
      totalCA,
      totalCL,
      baseNWC,
      contingencyAmt,
      nwc,
      rmDays,
      wipDays,
      fgDays,
      ihp,
      debtorDays,
      creditorDays,
      goc,
      ccc,
      currentRatio,
      quickRatio,
      recommendations,
      potentialCashFreed,
      annualFinancingSaving,
      waccRate,
      errors,
      warnings,
    };
  }

  function render(wcState, linkedWacc) {
    const res = calculate(wcState, linkedWacc);
    renderAlerts("wc-alerts", "wc-validation-badge", res.errors, res.warnings);

    // Sync controls
    document.getElementById("wc-mode").value = wcState.mode || "values";
    document.getElementById("wc-days-year").value = String(wcState.daysInYear || 365);
    const contEl = document.getElementById("wc-contingency");
    if (document.activeElement !== contEl) contEl.value = wcState.contingencyPct;

    const isValues = res.mode === "values";
    document.getElementById("wc-mode-values").classList.toggle("hidden", !isValues);
    document.getElementById("wc-mode-days").classList.toggle("hidden", isValues);
    document.getElementById("wc-inputs-title").textContent = isValues
      ? "Annual Operating Flows & Balance Sheet Inputs"
      : "Activity Cost & Target Holding Periods (Days)";

    // Sync inputs cleanly
    const mapValues = {
      "wc-credit-sales": wcState.values.creditSales,
      "wc-production-cost": wcState.values.productionCost,
      "wc-rm-cost": wcState.values.rmCost,
      "wc-credit-purchases": wcState.values.creditPurchases,
      "wc-rm-holding": wcState.values.rmHolding,
      "wc-wip-holding": wcState.values.wipHolding,
      "wc-fg-holding": wcState.values.fgHolding,
      "wc-debtors": wcState.values.debtors,
      "wc-cash": wcState.values.cash,
      "wc-creditors": wcState.values.creditors,
      "wc-other-cl": wcState.values.otherCl,
      "wcd-sales": wcState.daysMode.sales,
      "wcd-rm-cost": wcState.daysMode.rmCost,
      "wcd-prod-cost": wcState.daysMode.prodCost,
      "wcd-purchases": wcState.daysMode.purchases,
      "wcd-rm-days": wcState.daysMode.rmDays,
      "wcd-wip-days": wcState.daysMode.wipDays,
      "wcd-fg-days": wcState.daysMode.fgDays,
      "wcd-debtor-days": wcState.daysMode.debtorDays,
      "wcd-creditor-days": wcState.daysMode.creditorDays,
      "wcd-cash": wcState.daysMode.cash,
      "wcd-other-cl": wcState.daysMode.otherCl,
    };
    Object.entries(mapValues).forEach(([id, val]) => {
      const el = document.getElementById(id);
      if (el && document.activeElement !== el) el.value = val;
    });

    // KPI Cards
    document.getElementById("kpi-ihp").textContent = fmtDays(res.ihp);
    document.getElementById("kpi-ihp-sub").textContent = `RM ${res.rmDays.toFixed(0)}d + WIP ${res.wipDays.toFixed(0)}d + FG ${res.fgDays.toFixed(0)}d`;

    document.getElementById("kpi-dcp").textContent = fmtDays(res.debtorDays);
    document.getElementById("kpi-dcp-sub").textContent = `Debtors: ${fmtCurrency(res.debtors)}`;

    document.getElementById("kpi-cpp").textContent = fmtDays(res.creditorDays);
    document.getElementById("kpi-cpp-sub").textContent = `Creditors: ${fmtCurrency(res.creditors)}`;

    document.getElementById("kpi-ccc").textContent = fmtDays(res.ccc);
    document.getElementById("kpi-ccc-sub").textContent = `Gross Cycle: ${res.goc.toFixed(1)} days`;

    document.getElementById("kpi-nwc").textContent = fmtCurrency(res.nwc);
    document.getElementById("kpi-nwc-sub").textContent =
      res.contingencyPct > 0 ? `Base ${fmtCurrency(res.baseNWC)} + ${res.contingencyPct}% buffer` : "Without safety buffer";

    document.getElementById("kpi-current-ratio").textContent = Number.isFinite(res.currentRatio)
      ? `${res.currentRatio.toFixed(2)}x`
      : "∞";
    document.getElementById("kpi-quick-ratio").textContent = Number.isFinite(res.quickRatio)
      ? `Quick Ratio: ${res.quickRatio.toFixed(2)}x`
      : "Quick Ratio: ∞";

    // Cycle Chart
    renderCycleChart("wc-cycle-chart", res);

    // Statement Table
    document.getElementById("wc-statement-body").innerHTML = `
      <tr><td><strong>A. Current Assets</strong></td><td class="num"></td><td class="num"></td></tr>
      <tr><td>&nbsp;&nbsp;Raw Material Inventory</td><td class="num">${res.rmDays.toFixed(1)} days</td><td class="num">${fmtCurrency(res.rmHolding)}</td></tr>
      <tr><td>&nbsp;&nbsp;Work-in-Progress (WIP)</td><td class="num">${res.wipDays.toFixed(1)} days</td><td class="num">${fmtCurrency(res.wipHolding)}</td></tr>
      <tr><td>&nbsp;&nbsp;Finished Goods Inventory</td><td class="num">${res.fgDays.toFixed(1)} days</td><td class="num">${fmtCurrency(res.fgHolding)}</td></tr>
      <tr><td>&nbsp;&nbsp;Trade Debtors (Receivables)</td><td class="num">${res.debtorDays.toFixed(1)} days</td><td class="num">${fmtCurrency(res.debtors)}</td></tr>
      <tr><td>&nbsp;&nbsp;Cash &amp; Bank Balance</td><td class="num">Fixed Buffer</td><td class="num">${fmtCurrency(res.cash)}</td></tr>
      <tr><td><strong>Total Current Assets (A)</strong></td><td class="num"></td><td class="num"><strong>${fmtCurrency(res.totalCA)}</strong></td></tr>
      <tr><td><strong>B. Current Liabilities</strong></td><td class="num"></td><td class="num"></td></tr>
      <tr><td>&nbsp;&nbsp;Unpaid Suppliers (Trade Creditors)</td><td class="num">${res.creditorDays.toFixed(1)} days</td><td class="num">${fmtCurrency(res.creditors)}</td></tr>
      <tr><td>&nbsp;&nbsp;Outstanding Wages &amp; Expenses</td><td class="num">Fixed</td><td class="num">${fmtCurrency(res.otherCl)}</td></tr>
      <tr><td><strong>Total Current Liabilities (B)</strong></td><td class="num"></td><td class="num"><strong>${fmtCurrency(res.totalCL)}</strong></td></tr>
      <tr><td>Net Working Capital (A &minus; B)</td><td class="num">Base NWC</td><td class="num">${fmtCurrency(res.baseNWC)}</td></tr>
      <tr><td>Add: Safety Margin / Contingency (${res.contingencyPct}%)</td><td class="num">Buffer</td><td class="num">${fmtCurrency(res.contingencyAmt)}</td></tr>
    `;

    document.getElementById("wc-statement-foot").innerHTML = `
      <tr>
        <td>Estimated Net Working Capital Required</td>
        <td class="num">CCC: ${res.ccc.toFixed(1)} days</td>
        <td class="num">${fmtCurrency(res.nwc)}</td>
      </tr>
    `;

    // Recommendations
    document.getElementById("wc-savings-badge").textContent =
      res.potentialCashFreed > 0
        ? `Cash Release Potential: ${fmtCurrency(res.potentialCashFreed)} (Saves ${fmtCurrency(res.annualFinancingSaving)}/yr)`
        : "Cycle Efficient";

    document.getElementById("wc-recommendations").innerHTML = res.recommendations
      .map(
        (r) => `
        <div class="rec-item ${r.warn ? "rec-warn" : ""}">
          <div class="rec-item-title">${escapeHtml(r.title)}</div>
          <p class="rec-item-desc">${escapeHtml(r.desc)}</p>
        </div>
      `
      )
      .join("");

    // Formula Working
    document.getElementById("wc-formula-working").innerHTML = `
      <div class="formula-block">
        <strong>1. Inventory Holding Period (IHP):</strong>
        <code>RM Days = (RM Inventory / RM Cost) × ${res.daysInYear} = ${res.rmDays.toFixed(1)} days\nWIP Days = (WIP / Production Cost) × ${res.daysInYear} = ${res.wipDays.toFixed(1)} days\nFG Days = (FG Inventory / Production Cost) × ${res.daysInYear} = ${res.fgDays.toFixed(1)} days\nTotal IHP = ${res.ihp.toFixed(1)} days</code>
      </div>
      <div class="formula-block">
        <strong>2. Debtors &amp; Creditors Periods:</strong>
        <code>Debtors Collection Period (DCP) = (Debtors / Credit Sales) × ${res.daysInYear} = ${res.debtorDays.toFixed(1)} days\nCreditors Payment Period (CPP) = (Creditors / Credit Purchases) × ${res.daysInYear} = ${res.creditorDays.toFixed(1)} days</code>
      </div>
      <div class="formula-block">
        <strong>3. Cash Conversion Cycle (CCC) &amp; NWC:</strong>
        <code>Gross Operating Cycle = IHP + DCP = ${res.goc.toFixed(1)} days\nCash Conversion Cycle = IHP + DCP − CPP = ${res.ccc.toFixed(1)} days\nNet Working Capital = Current Assets (${fmtCurrency(res.totalCA)}) − Current Liabilities (${fmtCurrency(res.totalCL)}) + Buffer (${fmtCurrency(res.contingencyAmt)}) = ${fmtCurrency(res.nwc)}</code>
      </div>
    `;

    return res;
  }

  return {
    calculate,
    render,
  };
})();
