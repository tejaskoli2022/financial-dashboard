/* ==================== TAB 4: BUSINESS PLAN & SUSTAINABILITY ==================== */
window.BusinessPlanModule = (function () {
  const { num, fmtCurrency, fmtPct, fmtYears, fmtDays, escapeHtml, renderRevenueChart } = window.FinUtils;

  const PILLARS = [
    {
      title: "Environmental Stewardship",
      points: [
        "100% plastic-free biodegradable cornstarch tea bags and recyclable tin refills.",
        "Solar-thermal withering & rooftop solar micro-grid cutting Scope 1 & 2 emissions.",
        "Rainwater harvesting and zero-pesticide / organic tea garden sourcing.",
      ],
    },
    {
      title: "Social & Responsible Supply Chain",
      points: [
        "Direct-trade farmgate pricing (+12% above auction floor) for smallholder growers.",
        "Women SHG co-packing partnerships and safe estate worker healthcare/crèche norms.",
        "QR-code batch traceability and FSSAI / Rainforest Alliance quality audits.",
      ],
    },
    {
      title: "Governance & Financial Resilience",
      points: [
        "Ethical 30-day digital grower payouts via TReDS rather than squeezing small suppliers.",
        "Green-linked term debt rebates lowering after-tax Kd and overall WACC.",
        "Transparent quarterly cash conversion & CapEx governance reviews.",
      ],
    },
  ];

  function render(state, waccRes, cbRes, wcRes, onChange, rebuildPlanTables = true) {
    const plan = state.plan;
    const taxRate = num(state.wacc.taxRate, 25) / 100;

    // Header & Company Name
    document.getElementById("plan-alternative-tag").textContent = state.planTag || "Financial Plan & Sustainability";
    const nameInput = document.getElementById("plan-company-input");
    if (document.activeElement !== nameInput) nameInput.value = state.companyName || "Teajss Craft Tea Co.";

    // Live Executive Snapshot
    const eqW = waccRes.classSummary.equity.weightPct.toFixed(1);
    const prefW = waccRes.classSummary.preference.weightPct.toFixed(1);
    const debtW = waccRes.classSummary.debt.weightPct.toFixed(1);

    document.getElementById("plan-executive-grid").innerHTML = `
      <div class="exec-box">
        <span class="exec-box-label">Financing Mix &amp; WACC</span>
        <strong class="exec-box-val">${fmtPct(waccRes.wacc)} WACC</strong>
        <span class="exec-box-note">${fmtCurrency(waccRes.totalCapital)} raised (${eqW}% Eq / ${prefW}% Pref / ${debtW}% Debt)</span>
      </div>
      <div class="exec-box">
        <span class="exec-box-label">CapEx Feasibility (Tab 2)</span>
        <strong class="exec-box-val ${cbRes.npv >= 0 ? "positive" : "negative"}">${fmtCurrency(cbRes.npv)} NPV</strong>
        <span class="exec-box-note">IRR: ${Number.isFinite(cbRes.irr) ? cbRes.irr.toFixed(2) + "%" : "N/A"} &middot; Payback: ${fmtYears(cbRes.payback)}</span>
      </div>
      <div class="exec-box">
        <span class="exec-box-label">Working Capital (Tab 3)</span>
        <strong class="exec-box-val">${fmtCurrency(wcRes.nwc)}</strong>
        <span class="exec-box-note">Cash Cycle: ${fmtDays(wcRes.ccc)} &middot; Current Ratio: ${Number.isFinite(wcRes.currentRatio) ? wcRes.currentRatio.toFixed(2) + "x" : "∞"}</span>
      </div>
      <div class="exec-box">
        <span class="exec-box-label">Total Capital Needed (CapEx + NWC)</span>
        <strong class="exec-box-val">${fmtCurrency(cbRes.initial + Math.max(0, wcRes.nwc))}</strong>
        <span class="exec-box-note">CapEx ${fmtCurrency(cbRes.initial)} + NWC ${fmtCurrency(Math.max(0, wcRes.nwc))}</span>
      </div>
    `;

    // 5-Year Projections Table
    const projs = plan.projections || [];
    const tbody = document.getElementById("plan-projection-body");

    const computedProjs = projs.map((p) => {
      const rev = num(p.revenue, 0);
      const cogs = num(p.cogs, 0);
      const opex = num(p.opex, 0);
      const ebitda = rev - cogs - opex;
      const pat = ebitda > 0 ? ebitda * (1 - taxRate) : ebitda;
      return { ...p, rev, cogs, opex, ebitda, pat };
    });

    if (rebuildPlanTables || tbody.children.length === 0) {
      const buildEditableRow = (label, field) => `
        <tr>
          <td><strong>${label}</strong></td>
          ${computedProjs
            .map(
              (p, idx) =>
                `<td class="num"><input type="number" step="100000" data-proj-idx="${idx}" data-proj-field="${field}" value="${p[field]}" aria-label="${escapeHtml(p.year)} ${label}" /></td>`
            )
            .join("")}
        </tr>
      `;
      tbody.innerHTML = `
        ${buildEditableRow("Projected Revenue", "revenue")}
        ${buildEditableRow("COGS / Production Cost", "cogs")}
        ${buildEditableRow("Operating Expenses (OpEx)", "opex")}
        <tr data-computed-row="ebitda">
          <td><strong>EBITDA</strong></td>
          ${computedProjs.map((p) => `<td class="num ${p.ebitda >= 0 ? "positive" : "negative"}">${fmtCurrency(p.ebitda)}</td>`).join("")}
        </tr>
        <tr data-computed-row="pat">
          <td><strong>Est. Net Profit (PAT)</strong></td>
          ${computedProjs.map((p) => `<td class="num ${p.pat >= 0 ? "positive" : "negative"}"><strong>${fmtCurrency(p.pat)}</strong></td>`).join("")}
        </tr>
      `;

      tbody.querySelectorAll("input[data-proj-field]").forEach((inp) => {
        inp.addEventListener("input", (e) => {
          const idx = Number(e.target.dataset.projIdx);
          const field = e.target.dataset.projField;
          plan.projections[idx][field] = e.target.value === "" ? 0 : Number(e.target.value);
          onChange(false);
        });
      });
    } else {
      const ebitdaRow = tbody.querySelector('[data-computed-row="ebitda"]');
      const patRow = tbody.querySelector('[data-computed-row="pat"]');
      if (ebitdaRow && patRow) {
        computedProjs.forEach((p, idx) => {
          const ec = ebitdaRow.children[idx + 1];
          const pc = patRow.children[idx + 1];
          if (ec) {
            ec.textContent = fmtCurrency(p.ebitda);
            ec.className = `num ${p.ebitda >= 0 ? "positive" : "negative"}`;
          }
          if (pc) {
            pc.innerHTML = `<strong>${fmtCurrency(p.pat)}</strong>`;
            pc.className = `num ${p.pat >= 0 ? "positive" : "negative"}`;
          }
        });
      }
    }

    renderRevenueChart(
      "plan-revenue-chart",
      computedProjs.map((p) => p.year),
      computedProjs.map((p) => p.rev),
      computedProjs.map((p) => p.pat)
    );

    // Capital-Raising Stages + Live CapEx Commentary
    const stages = plan.stages || [];
    const liveCapexCard = `
      <div class="stage-item" style="border-left-color:#b4690e; background:#fffbeb;">
        <div class="stage-head">
          <span class="stage-title">Live CapEx Appraisal: ${escapeHtml(state.cb.projectName)}</span>
          <span class="stage-amount">${fmtCurrency(cbRes.initial)} Outlay</span>
        </div>
        <p class="stage-desc">
          Evaluated at ${waccRes.wacc.toFixed(2)}% WACC: NPV is <strong>${fmtCurrency(cbRes.npv)}</strong>,
          IRR is <strong>${Number.isFinite(cbRes.irr) ? cbRes.irr.toFixed(2) + "%" : "N/A"}</strong>,
          Payback is <strong>${fmtYears(cbRes.payback)}</strong>, and Profitability Index is
          <strong>${Number.isFinite(cbRes.pi) ? cbRes.pi.toFixed(2) + "x" : "—"}</strong>
          (${cbRes.verdictTag}).
        </p>
      </div>
    `;

    document.getElementById("plan-stages-timeline").innerHTML =
      stages
        .map(
          (st) => `
          <div class="stage-item">
            <div class="stage-head">
              <span class="stage-title">${escapeHtml(st.stage)}</span>
              <span class="stage-amount">${escapeHtml(st.amount)}</span>
            </div>
            <p class="stage-desc">${escapeHtml(st.desc)}</p>
          </div>
        `
        )
        .join("") + liveCapexCard;

    // ESG Sustainability Simulator
    const initiatives = plan.esgInitiatives || [];
    const baseScore = 32;
    let totalScore = baseScore;
    let annualSavings = 0;
    let kdBenefit = 0;

    initiatives.forEach((item) => {
      if (item.enabled) {
        totalScore += num(item.points, 0);
        annualSavings += num(item.annualSavings, 0);
        kdBenefit += num(item.kdReduction, 0);
      }
    });
    totalScore = Math.min(100, totalScore);

    const scoreBadge = document.getElementById("esg-score-badge");
    scoreBadge.textContent = `ESG Score: ${totalScore} / 100`;
    scoreBadge.className = `status-pill ${totalScore >= 75 ? "status-ok" : totalScore >= 55 ? "status-warn" : "status-err"}`;

    const esgListEl = document.getElementById("esg-initiatives-list");
    esgListEl.innerHTML = initiatives
      .map(
        (item, idx) => `
        <label class="esg-item">
          <div class="esg-item-left">
            <input type="checkbox" data-esg-idx="${idx}" ${item.enabled ? "checked" : ""} />
            <div>
              <div class="esg-item-title">${escapeHtml(item.title)}</div>
              <div class="esg-item-desc">${escapeHtml(item.desc)}</div>
            </div>
          </div>
          <span class="esg-item-impact">+${fmtCurrency(item.annualSavings)}/yr &middot; -${item.kdReduction.toFixed(2)}% Kd</span>
        </label>
      `
      )
      .join("");

    esgListEl.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      cb.addEventListener("change", (e) => {
        const idx = Number(e.target.dataset.esgIdx);
        initiatives[idx].enabled = e.target.checked;
        onChange(false);
      });
    });

    document.getElementById("esg-annual-savings").textContent = fmtCurrency(annualSavings);
    document.getElementById("esg-kd-benefit").textContent = `-${kdBenefit.toFixed(2)}%`;
    document.getElementById("esg-5yr-value").textContent = fmtCurrency(annualSavings * 5);

    // Strategic Pillars
    document.getElementById("esg-pillars-grid").innerHTML = PILLARS.map(
      (pil) => `
      <div class="pillar-card">
        <h4>${escapeHtml(pil.title)}</h4>
        <ul>${pil.points.map((pt) => `<li>${escapeHtml(pt)}</li>`).join("")}</ul>
      </div>
    `
    ).join("");
  }

  return { render };
})();
