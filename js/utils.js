/* ==================== UTILITIES & SVG CHARTS ==================== */
window.FinUtils = (function () {
  const CURRENCIES = {
    INR: { symbol: "₹", locale: "en-IN" },
    USD: { symbol: "$", locale: "en-US" },
    EUR: { symbol: "€", locale: "en-US" },
    GBP: { symbol: "£", locale: "en-US" },
  };

  let currentCurrency = "INR";

  function setCurrency(code) {
    if (CURRENCIES[code]) currentCurrency = code;
  }

  function getCurrency() {
    return CURRENCIES[currentCurrency] || CURRENCIES.INR;
  }

  function num(val, fallback = 0) {
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  }

  function fmtCurrency(val, decimals = 0) {
    if (!Number.isFinite(val)) return "—";
    const { symbol, locale } = getCurrency();
    const abs = Math.abs(val);
    const formatted = abs.toLocaleString(locale, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    return (val < 0 ? "-" : "") + symbol + formatted;
  }

  function fmtCompactCurrency(val) {
    if (!Number.isFinite(val)) return "—";
    const { symbol } = getCurrency();
    const abs = Math.abs(val);
    const sign = val < 0 ? "-" : "";
    if (currentCurrency === "INR") {
      if (abs >= 1e7) return `${sign}${symbol}${(abs / 1e7).toFixed(2)} Cr`;
      if (abs >= 1e5) return `${sign}${symbol}${(abs / 1e5).toFixed(2)} L`;
    } else {
      if (abs >= 1e6) return `${sign}${symbol}${(abs / 1e6).toFixed(2)}M`;
      if (abs >= 1e3) return `${sign}${symbol}${(abs / 1e3).toFixed(1)}K`;
    }
    return fmtCurrency(val, 0);
  }

  function fmtPct(val, decimals = 2) {
    if (!Number.isFinite(val)) return "—";
    return `${val.toFixed(decimals)}%`;
  }

  function fmtYears(val) {
    if (val === null || val === undefined || !Number.isFinite(val)) return "Not Recovered";
    return `${val.toFixed(2)} yrs`;
  }

  function fmtDays(val) {
    if (!Number.isFinite(val)) return "—";
    return `${val.toFixed(1)} days`;
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function renderAlerts(containerId, badgeId, errors, warnings) {
    const el = document.getElementById(containerId);
    const badge = document.getElementById(badgeId);
    if (badge) {
      if (errors.length > 0) {
        badge.className = "status-pill status-err";
        badge.textContent = `${errors.length} Error${errors.length > 1 ? "s" : ""}`;
      } else if (warnings.length > 0) {
        badge.className = "status-pill status-warn";
        badge.textContent = `${warnings.length} Warning${warnings.length > 1 ? "s" : ""}`;
      } else {
        badge.className = "status-pill status-ok";
        badge.textContent = "All Inputs Valid";
      }
    }
    if (!el) return;
    if (errors.length === 0 && warnings.length === 0) {
      el.innerHTML = "";
      return;
    }
    const errHtml = errors
      .map((m) => `<div class="alert-box alert-error"><strong>Validation Error:</strong> <span>${escapeHtml(m)}</span></div>`)
      .join("");
    const warnHtml = warnings
      .map((m) => `<div class="alert-box alert-warning"><strong>Note / Warning:</strong> <span>${escapeHtml(m)}</span></div>`)
      .join("");
    el.innerHTML = errHtml + warnHtml;
  }

  /* ==================== SVG DONUT CHART ==================== */
  function renderDonutChart(containerId, slices) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const valid = slices.filter((s) => s.value > 0);
    const total = valid.reduce((a, b) => a + b.value, 0);
    if (total <= 0) {
      el.innerHTML = `<div style="padding:24px;text-align:center;color:#64748b;font-size:0.84rem;">Add positive capital amounts to view capital structure mix.</div>`;
      return;
    }
    const cx = 86;
    const cy = 90;
    const r = 62;
    const circ = 2 * Math.PI * r;
    let offset = 0;

    const arcs = valid
      .map((s) => {
        const frac = s.value / total;
        const len = Math.max(0, frac * circ - (valid.length > 1 ? 3 : 0));
        const arc = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="transparent" stroke="${s.color}" stroke-width="22" stroke-linecap="butt" stroke-dasharray="${len} ${circ - len}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${cx} ${cy})" />`;
        offset += frac * circ;
        return arc;
      })
      .join("");

    const legend = valid
      .map(
        (s, i) => `
        <g transform="translate(174, ${36 + i * 42})">
          <rect width="10" height="24" rx="5" fill="${s.color}" y="-11" />
          <text x="16" y="-1" font-size="11.5" font-weight="700" fill="#0f172a">${escapeHtml(s.label)}</text>
          <text x="16" y="14" font-size="10.5" font-weight="600" fill="#475569">${((s.value / total) * 100).toFixed(1)}% · ${escapeHtml(fmtCompactCurrency(s.value))}</text>
        </g>`
      )
      .join("");

    el.innerHTML = `
      <svg viewBox="0 0 335 180" role="img" aria-label="Capital Structure Mix Donut Chart">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="transparent" stroke="#eef2f0" stroke-width="22" />
        ${arcs}
        <text x="${cx}" y="${cy - 5}" text-anchor="middle" font-size="9.5" fill="#64748b" font-weight="700" letter-spacing="0.6">TOTAL FUNDS</text>
        <text x="${cx}" y="${cy + 13}" text-anchor="middle" font-size="13" fill="#0f172a" font-weight="800">${escapeHtml(fmtCompactCurrency(total))}</text>
        ${legend}
      </svg>
    `;
  }

  /* ==================== HORIZONTAL BAR CHART ==================== */
  function renderHorizontalBarChart(containerId, items, titleText = "After-Tax Cost (%)") {
    const el = document.getElementById(containerId);
    if (!el) return;
    if (!items.length) {
      el.innerHTML = "";
      return;
    }
    const maxVal = Math.max(22, ...items.map((i) => i.cost || 0));
    const rowH = 38;
    const h = 36 + items.length * rowH;

    const bars = items
      .map((item, idx) => {
        const y = 28 + idx * rowH;
        const w = Math.max(4, Math.min(175, (item.cost / maxVal) * 175));
        return `
          <text x="2" y="${y + 13}" font-size="11" font-weight="600" fill="#334155">${escapeHtml(item.label.slice(0, 18))}</text>
          <rect x="128" y="${y + 2}" width="175" height="14" rx="7" fill="#eef2f0" />
          <rect x="128" y="${y + 2}" width="${w}" height="14" rx="7" fill="${item.color}" />
          <text x="312" y="${y + 13}" font-size="11" font-weight="700" fill="#0f172a">${item.cost.toFixed(2)}%</text>
        `;
      })
      .join("");

    el.innerHTML = `
      <svg viewBox="0 0 370 ${h}" role="img" aria-label="Component Cost Comparison">
        <text x="2" y="14" font-size="10.5" font-weight="700" fill="#64748b" letter-spacing="0.4">${escapeHtml(titleText.toUpperCase())}</text>
        ${bars}
      </svg>
    `;
  }

  /* ==================== CUMULATIVE PAYBACK CHART ==================== */
  function renderPaybackChart(containerId, labels, cumCF, cumPV) {
    const el = document.getElementById(containerId);
    if (!el || !labels.length) return;
    const W = 540;
    const H = 230;
    const padL = 66;
    const padR = 20;
    const padT = 30;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const allVals = [...cumCF, ...cumPV, 0];
    const minV = Math.min(...allVals);
    const maxV = Math.max(...allVals);
    const span = maxV - minV || 1;

    const xFor = (i) => padL + (i / Math.max(1, labels.length - 1)) * plotW;
    const yFor = (v) => padT + ((maxV - v) / span) * plotH;
    const zeroY = yFor(0);

    const gridLines = [0.25, 0.5, 0.75]
      .map((f) => {
        const y = padT + f * plotH;
        return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#eef2f0" stroke-width="1" />`;
      })
      .join("");

    const pathCF = cumCF.map((v, i) => `${i === 0 ? "M" : "L"}${xFor(i).toFixed(1)},${yFor(v).toFixed(1)}`).join(" ");
    const areaCF = `${pathCF} L${xFor(cumCF.length - 1).toFixed(1)},${zeroY.toFixed(1)} L${xFor(0).toFixed(1)},${zeroY.toFixed(1)} Z`;
    const pathPV = cumPV.map((v, i) => `${i === 0 ? "M" : "L"}${xFor(i).toFixed(1)},${yFor(v).toFixed(1)}`).join(" ");

    const xTicks = labels
      .map((lbl, i) => `<text x="${xFor(i)}" y="${H - 11}" text-anchor="middle" font-size="10.5" font-weight="600" fill="#64748b">${escapeHtml(lbl)}</text>`)
      .join("");

    const ptsCF = cumCF
      .map((v, i) => `<circle cx="${xFor(i)}" cy="${yFor(v)}" r="4" fill="#0d6b58" stroke="#fff" stroke-width="1.5"><title>${labels[i]}: ${fmtCompactCurrency(v)}</title></circle>`)
      .join("");
    const ptsPV = cumPV
      .map((v, i) => `<circle cx="${xFor(i)}" cy="${yFor(v)}" r="3.8" fill="#d97706" stroke="#fff" stroke-width="1.5"><title>${labels[i]}: ${fmtCompactCurrency(v)}</title></circle>`)
      .join("");

    el.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cumulative Cash Flow and Discounted Payback Chart">
        <defs>
          <linearGradient id="cfGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#0d6b58" stop-opacity="0.18" />
            <stop offset="100%" stop-color="#0d6b58" stop-opacity="0.02" />
          </linearGradient>
        </defs>
        ${gridLines}
        <path d="${areaCF}" fill="url(#cfGrad)" />
        <line x1="${padL}" y1="${zeroY}" x2="${W - padR}" y2="${zeroY}" stroke="#94a3b8" stroke-dasharray="4 3" stroke-width="1.3" />
        <text x="${padL - 8}" y="${zeroY + 4}" text-anchor="end" font-size="10" font-weight="700" fill="#475569">0</text>
        <text x="${padL - 8}" y="${padT + 8}" text-anchor="end" font-size="10" fill="#64748b">${escapeHtml(fmtCompactCurrency(maxV))}</text>
        <text x="${padL - 8}" y="${H - padB}" text-anchor="end" font-size="10" fill="#64748b">${escapeHtml(fmtCompactCurrency(minV))}</text>
        <path d="${pathCF}" fill="none" stroke="#0d6b58" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
        <path d="${pathPV}" fill="none" stroke="#d97706" stroke-width="2.4" stroke-dasharray="5 4" stroke-linecap="round" />
        ${ptsCF}
        ${ptsPV}
        ${xTicks}
        <g transform="translate(${padL}, 14)">
          <rect width="12" height="4" rx="2" y="-5" fill="#0d6b58" />
          <text x="17" y="0" font-size="10.5" font-weight="700" fill="#0d6b58">Cumulative CF (Payback)</text>
          <rect x="180" width="12" height="4" rx="2" y="-5" fill="#d97706" />
          <text x="197" y="0" font-size="10.5" font-weight="700" fill="#b45309">Cumulative PV (Discounted)</text>
        </g>
      </svg>
    `;
  }

  /* ==================== NPV PROFILE CHART ==================== */
  function renderNpvProfileChart(containerId, points, hurdleRate, irr) {
    const el = document.getElementById(containerId);
    if (!el || !points.length) return;
    const W = 540;
    const H = 220;
    const padL = 66;
    const padR = 20;
    const padT = 26;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const minR = points[0].rate;
    const maxR = points[points.length - 1].rate;
    const vals = points.map((p) => p.npv).concat([0]);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const spanV = maxV - minV || 1;
    const spanR = maxR - minR || 1;

    const xFor = (r) => padL + ((r - minR) / spanR) * plotW;
    const yFor = (v) => padT + ((maxV - v) / spanV) * plotH;
    const zeroY = yFor(0);

    const gridLines = [0.25, 0.5, 0.75]
      .map((f) => {
        const y = padT + f * plotH;
        return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#eef2f0" stroke-width="1" />`;
      })
      .join("");

    const path = points.map((p, i) => `${i === 0 ? "M" : "L"}${xFor(p.rate).toFixed(1)},${yFor(p.npv).toFixed(1)}`).join(" ");
    const area = `${path} L${xFor(maxR).toFixed(1)},${zeroY.toFixed(1)} L${xFor(minR).toFixed(1)},${zeroY.toFixed(1)} Z`;

    const hurdlePoint = points.reduce((best, p) =>
      Math.abs(p.rate - hurdleRate) < Math.abs(best.rate - hurdleRate) ? p : best
    );

    const irrMarker =
      Number.isFinite(irr) && irr >= minR && irr <= maxR
        ? `<circle cx="${xFor(irr)}" cy="${zeroY}" r="5.5" fill="#d97706" stroke="#fff" stroke-width="2" />
           <rect x="${xFor(irr) - 32}" y="${zeroY - 25}" width="64" height="16" rx="8" fill="#fffbeb" stroke="#fcd34d" />
           <text x="${xFor(irr)}" y="${zeroY - 14}" text-anchor="middle" font-size="9.5" font-weight="800" fill="#b45309">IRR ${irr.toFixed(1)}%</text>`
        : "";

    const hx = xFor(Math.min(maxR, Math.max(minR, hurdleRate)));
    const hy = yFor(hurdlePoint.npv);

    const ticks = [0, 0.25, 0.5, 0.75, 1]
      .map((f) => minR + f * spanR)
      .map((r) => `<text x="${xFor(r)}" y="${H - 11}" text-anchor="middle" font-size="10" font-weight="600" fill="#64748b">${r.toFixed(0)}%</text>`)
      .join("");

    el.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="NPV Profile vs Discount Rate">
        <defs>
          <linearGradient id="npvGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#2563eb" stop-opacity="0.18" />
            <stop offset="100%" stop-color="#2563eb" stop-opacity="0.02" />
          </linearGradient>
        </defs>
        ${gridLines}
        <path d="${area}" fill="url(#npvGrad)" />
        <line x1="${padL}" y1="${zeroY}" x2="${W - padR}" y2="${zeroY}" stroke="#94a3b8" stroke-dasharray="4 3" stroke-width="1.3" />
        <text x="${padL - 8}" y="${zeroY + 4}" text-anchor="end" font-size="10" font-weight="700" fill="#475569">0</text>
        <text x="${padL - 8}" y="${padT + 8}" text-anchor="end" font-size="10" fill="#64748b">${escapeHtml(fmtCompactCurrency(maxV))}</text>
        <text x="${padL - 8}" y="${H - padB}" text-anchor="end" font-size="10" fill="#64748b">${escapeHtml(fmtCompactCurrency(minV))}</text>
        <path d="${path}" fill="none" stroke="#2563eb" stroke-width="2.6" stroke-linecap="round" />
        <line x1="${hx}" y1="${padT}" x2="${hx}" y2="${H - padB}" stroke="#0d6b58" stroke-dasharray="3 3" stroke-width="1.3" />
        <circle cx="${hx}" cy="${hy}" r="5" fill="#0d6b58" stroke="#fff" stroke-width="2" />
        <text x="${Math.min(W - 82, hx + 7)}" y="${padT + 11}" font-size="10.5" font-weight="700" fill="#0d6b58">Hurdle ${hurdleRate.toFixed(1)}%</text>
        ${irrMarker}
        ${ticks}
      </svg>
    `;
  }

  /* ==================== WORKING CAPITAL CYCLE CHART ==================== */
  function renderCycleChart(containerId, d) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const totalGross = Math.max(1, d.rmDays + d.wipDays + d.fgDays + d.debtorDays);
    const maxScale = Math.max(totalGross, d.creditorDays, 1);
    const W = 540;
    const barW = 470;
    const startX = 35;

    const rmW = (d.rmDays / maxScale) * barW;
    const wipW = (d.wipDays / maxScale) * barW;
    const fgW = (d.fgDays / maxScale) * barW;
    const dcpW = (d.debtorDays / maxScale) * barW;
    const cppW = (d.creditorDays / maxScale) * barW;

    const cccStart = Math.min(cppW, rmW + wipW + fgW + dcpW);
    const cccW = Math.max(0, rmW + wipW + fgW + dcpW - cppW);

    el.innerHTML = `
      <svg viewBox="0 0 ${W} 175" role="img" aria-label="Cash Conversion Cycle Diagram">
        <text x="${startX}" y="18" font-size="11" font-weight="700" fill="#334155">Gross Operating Cycle: ${(d.ihp + d.debtorDays).toFixed(1)} days</text>
        <rect x="${startX}" y="27" width="${barW}" height="24" rx="6" fill="#eef2f0" />
        <rect x="${startX}" y="27" width="${rmW}" height="24" rx="4" fill="#0d6b58" />
        <rect x="${startX + rmW}" y="27" width="${wipW}" height="24" fill="#10b981" />
        <rect x="${startX + rmW + wipW}" y="27" width="${fgW}" height="24" fill="#0284c7" />
        <rect x="${startX + rmW + wipW + fgW}" y="27" width="${dcpW}" height="24" rx="4" fill="#f59e0b" />

        <text x="${startX}" y="72" font-size="11" font-weight="700" fill="#334155">Less: Creditors Payment Period (${d.creditorDays.toFixed(1)} days)</text>
        <rect x="${startX}" y="81" width="${barW}" height="20" rx="6" fill="#eef2f0" />
        <rect x="${startX}" y="81" width="${cppW}" height="20" rx="6" fill="#6366f1" />

        <text x="${startX}" y="124" font-size="11" font-weight="800" fill="#0f172a">Net Cash Conversion Cycle: ${d.ccc.toFixed(1)} days</text>
        <rect x="${startX}" y="133" width="${barW}" height="20" rx="6" fill="#eef2f0" />
        <rect x="${startX + cccStart}" y="133" width="${cccW}" height="20" rx="6" fill="${d.ccc > 0 ? "#d97706" : "#059669"}" />

        <g transform="translate(${startX}, 169)" font-size="10" font-weight="600" fill="#475569">
          <rect width="9" height="9" y="-8" rx="2" fill="#0d6b58" /><text x="13" y="0">RM (${d.rmDays.toFixed(0)}d)</text>
          <rect x="82" width="9" height="9" y="-8" rx="2" fill="#10b981" /><text x="95" y="0">WIP (${d.wipDays.toFixed(0)}d)</text>
          <rect x="164" width="9" height="9" y="-8" rx="2" fill="#0284c7" /><text x="177" y="0">FG (${d.fgDays.toFixed(0)}d)</text>
          <rect x="244" width="9" height="9" y="-8" rx="2" fill="#f59e0b" /><text x="257" y="0">Debtors (${d.debtorDays.toFixed(0)}d)</text>
          <rect x="346" width="9" height="9" y="-8" rx="2" fill="#6366f1" /><text x="359" y="0">Creditors (${d.creditorDays.toFixed(0)}d)</text>
        </g>
      </svg>
    `;
  }

  /* ==================== 5-YEAR PROJECTION CHART ==================== */
  function renderRevenueChart(containerId, years, revenues, profits) {
    const el = document.getElementById(containerId);
    if (!el || !years.length) return;
    const W = 540;
    const H = 210;
    const padL = 64;
    const padR = 20;
    const padT = 26;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxV = Math.max(1, ...revenues, ...profits);
    const minV = Math.min(0, ...profits);
    const span = maxV - minV || 1;

    const yFor = (v) => padT + ((maxV - v) / span) * plotH;
    const zeroY = yFor(0);
    const step = plotW / years.length;
    const barW = Math.min(34, step * 0.36);

    const gridLines = [0.25, 0.5, 0.75]
      .map((f) => {
        const y = padT + f * plotH;
        return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#eef2f0" stroke-width="1" />`;
      })
      .join("");

    const bars = years
      .map((yr, i) => {
        const cx = padL + i * step + step / 2;
        const revTop = yFor(Math.max(0, revenues[i]));
        const revH = Math.max(0, zeroY - revTop);
        const profVal = profits[i];
        const profTop = profVal >= 0 ? yFor(profVal) : zeroY;
        const profH = Math.abs(yFor(profVal) - zeroY);
        return `
          <rect x="${cx - barW - 3}" y="${revTop}" width="${barW}" height="${revH}" rx="4" fill="#0d6b58"><title>${yr} Revenue: ${fmtCompactCurrency(revenues[i])}</title></rect>
          <rect x="${cx + 3}" y="${profTop}" width="${barW}" height="${profH}" rx="4" fill="${profVal >= 0 ? "#f59e0b" : "#dc2626"}"><title>${yr} Net Profit: ${fmtCompactCurrency(profVal)}</title></rect>
          <text x="${cx}" y="${H - 11}" text-anchor="middle" font-size="10.5" font-weight="600" fill="#64748b">${escapeHtml(yr)}</text>
        `;
      })
      .join("");

    el.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="5-Year Revenue and Net Profit Projection">
        ${gridLines}
        <line x1="${padL}" y1="${zeroY}" x2="${W - padR}" y2="${zeroY}" stroke="#94a3b8" stroke-width="1.2" />
        <text x="${padL - 8}" y="${padT + 8}" text-anchor="end" font-size="10" fill="#64748b">${escapeHtml(fmtCompactCurrency(maxV))}</text>
        <text x="${padL - 8}" y="${zeroY + 4}" text-anchor="end" font-size="10" font-weight="700" fill="#475569">0</text>
        ${bars}
        <g transform="translate(${padL}, 13)">
          <rect width="10" height="10" y="-8" rx="3" fill="#0d6b58" />
          <text x="15" y="0" font-size="10.5" font-weight="700" fill="#0d6b58">Revenue</text>
          <rect x="88" width="10" height="10" y="-8" rx="3" fill="#f59e0b" />
          <text x="103" y="0" font-size="10.5" font-weight="700" fill="#b45309">Net Profit (PAT)</text>
        </g>
      </svg>
    `;
  }

  return {
    setCurrency,
    getCurrency,
    num,
    fmtCurrency,
    fmtCompactCurrency,
    fmtPct,
    fmtYears,
    fmtDays,
    escapeHtml,
    renderAlerts,
    renderDonutChart,
    renderHorizontalBarChart,
    renderPaybackChart,
    renderNpvProfileChart,
    renderCycleChart,
    renderRevenueChart,
  };
})();
