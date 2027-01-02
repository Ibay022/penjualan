/**
 * yoy-klinik.js - Ringkasan Gabungan Petshop + Klinik di Dashboard Utama (#tab-yoy)
 * Drop-in companion script: otomatis menyadap hasil `callApi('getDashboardData', [token])`
 * dari api.js / app.js sehingga:
 * - Tidak perlu double-fetch ke Google Apps Script
 * - Otomatis menangkap token sesi apapun nama key localStorage di app.js
 * - Sekaligus mengisi `window.klinikData` agar tab Klinik langsung kebuka instan!
 */

(function () {
  const BULAN_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  let ykSource = 'gabungan'; // 'gabungan' | 'petshop' | 'klinik'
  let ykChart = null;
  let ykRawData = null;
  let ykLoading = false;

  function fmtRp(n) {
    const val = Math.round(Number(n) || 0);
    const sign = val < 0 ? '-' : '';
    return sign + 'Rp ' + Math.abs(val).toLocaleString('id-ID');
  }

  function fmtNum(n) {
    return (Number(n) || 0).toLocaleString('id-ID');
  }

  function fmtPct(cur, prev) {
    if (prev <= 0) return cur > 0 ? '+100%' : '0%';
    const pct = ((cur - prev) / prev) * 100;
    return `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`;
  }

  function setBadge(id, cur, prev) {
    const el = document.getElementById(id);
    if (!el) return;
    const pct = prev > 0 ? ((cur - prev) / prev) * 100 : (cur > 0 ? 100 : 0);
    el.textContent = fmtPct(cur, prev);
    el.className = 'badge ' + (pct >= 0 ? 'badge-success' : 'badge-danger');
  }

  function getSessionToken() {
    if (window.__LSG_TOKEN__) return window.__LSG_TOKEN__;
    try {
      if (typeof sessionToken !== 'undefined' && sessionToken) return sessionToken;
      const commonKeys = ['lsg_token', 'token', 'sessionToken', 'auth_token', 'petshop_token'];
      for (const k of commonKeys) {
        const v = localStorage.getItem(k) || sessionStorage.getItem(k);
        if (v && v.length >= 20) return v;
      }
      // Fallback: pindai semua key localStorage / sessionStorage untuk mencari token
      for (const store of [localStorage, sessionStorage]) {
        for (let i = 0; i < store.length; i++) {
          const k = store.key(i);
          const v = store.getItem(k) || '';
          if (/^[a-f0-9]{32,64}$/i.test(v.trim())) return v.trim();
          if (v.startsWith('{') && v.includes('token')) {
            try {
              const obj = JSON.parse(v);
              if (obj && typeof obj.token === 'string' && obj.token.length >= 20) return obj.token;
            } catch (_) {}
          }
        }
      }
    } catch (e) {}
    return '';
  }

  function applyDashboardPayload(resp) {
    if (!resp || !resp.data) return;
    ykRawData = {
      '2025': {
        penjualan: (resp.data['2025'] && resp.data['2025'].penjualan) || [],
        klinik: (resp.data['2025'] && resp.data['2025'].klinik) || []
      },
      '2026': {
        penjualan: (resp.data['2026'] && resp.data['2026'].penjualan) || [],
        klinik: (resp.data['2026'] && resp.data['2026'].klinik) || []
      }
    };
    // Sekaligus isi cache klinikData biar tab Klinik langsung kebuka instan!
    if (ykRawData['2025'].klinik.length || ykRawData['2026'].klinik.length) {
      window.klinikData = {
        '2025': ykRawData['2025'].klinik,
        '2026': ykRawData['2026'].klinik
      };
    }
    renderGabungan();
  }

  // Intercept callApi dari api.js (args HARUS berupa array)
  function installApiInterceptor() {
    if (typeof window.callApi !== 'function' || window.__LSG_API_WRAPPED__) return;
    const origCallApi = window.callApi;
    window.__LSG_API_WRAPPED__ = true;
    window.callApi = async function (fn, args) {
      if (Array.isArray(args) && typeof args[0] === 'string' && args[0].length >= 20 &&
          ['getDashboardData', 'getKlinikData', 'checkSession', 'getUsers'].includes(fn)) {
        window.__LSG_TOKEN__ = args[0];
      }
      const result = await origCallApi(fn, Array.isArray(args) ? args : (args !== undefined ? [args] : []));
      if (fn === 'login' && result && result.ok && result.token) {
        window.__LSG_TOKEN__ = result.token;
      }
      if (fn === 'getDashboardData' && result && result.data) {
        applyDashboardPayload(result);
      }
      if (fn === 'getKlinikData' && result) {
        window.klinikData = result;
        if (ykRawData) {
          if (Array.isArray(result['2025'])) ykRawData['2025'].klinik = result['2025'];
          if (Array.isArray(result['2026'])) ykRawData['2026'].klinik = result['2026'];
          renderGabungan();
        }
      }
      return result;
    };
  }

  async function callBackend(fn, argsArray) {
    const args = Array.isArray(argsArray) ? argsArray : (argsArray !== undefined ? [argsArray] : []);
    if (typeof window.callApi === 'function') {
      return await window.callApi(fn, args);
    }
    const apiUrl =
      (window.APP_CONFIG && (window.APP_CONFIG.API_URL || window.APP_CONFIG.GAS_URL)) ||
      window.API_URL ||
      window.GAS_URL ||
      '';
    if (!apiUrl) throw new Error('API_URL tidak ditemukan.');
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ fn, args })
    });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Gagal memanggil API.');
    return json.result;
  }

  function aggregateMonthly(penjualanRows, klinikRows) {
    const pOmzet = new Array(12).fill(0);
    const pTrx = new Array(12).fill(0);
    const kOmzet = new Array(12).fill(0);
    const kInvSets = Array.from({ length: 12 }, () => new Set());

    (penjualanRows || []).forEach(r => {
      // r[2] = tanggal (yyyy-MM-dd), r[5] = total
      const m = parseInt(String(r[2] || '').slice(5, 7), 10);
      if (m >= 1 && m <= 12) {
        pOmzet[m - 1] += Number(r[5]) || 0;
        pTrx[m - 1] += 1;
      }
    });

    (klinikRows || []).forEach(r => {
      // r[0] = saleId, r[1] = tanggal (yyyy-MM-dd), r[4] = total
      const m = parseInt(String(r[1] || '').slice(5, 7), 10);
      if (m >= 1 && m <= 12) {
        kOmzet[m - 1] += Number(r[4]) || 0;
        if (r[0]) kInvSets[m - 1].add(String(r[0]));
      }
    });

    const kTrx = kInvSets.map(s => s.size);
    return { pOmzet, pTrx, kOmzet, kTrx };
  }

  function renderGabungan() {
    if (!ykRawData) return;
    const bulanFilter = document.getElementById('yBulan')?.value || '';
    const d25 = ykRawData['2025'] || { penjualan: [], klinik: [] };
    const d26 = ykRawData['2026'] || { penjualan: [], klinik: [] };

    const m25 = aggregateMonthly(d25.penjualan, d25.klinik);
    const m26 = aggregateMonthly(d26.penjualan, d26.klinik);

    const monthIndices = bulanFilter
      ? [parseInt(bulanFilter, 10) - 1]
      : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

    const sumIdx = (arr) => monthIndices.reduce((s, i) => s + (arr[i] || 0), 0);

    const totP25 = sumIdx(m25.pOmzet);
    const totP26 = sumIdx(m26.pOmzet);
    const totK25 = sumIdx(m25.kOmzet);
    const totK26 = sumIdx(m26.kOmzet);
    const trxP25 = sumIdx(m25.pTrx);
    const trxP26 = sumIdx(m26.pTrx);
    const trxK25 = sumIdx(m25.kTrx);
    const trxK26 = sumIdx(m26.kTrx);

    const hasKlinik = (d25.klinik && d25.klinik.length > 0) || (d26.klinik && d26.klinik.length > 0);
    const labelText = bulanFilter
      ? `Periode: ${BULAN_SHORT[parseInt(bulanFilter, 10) - 1]} (Petshop + Klinik)`
      : (hasKlinik
          ? 'Periode: Jan – Des (Petshop + Klinik)'
          : 'Data Klinik belum masuk dari GAS — pastikan Code.gs v4 sudah di-deploy (New version)');
    const statusEl = document.getElementById('ykStatusInfo');
    if (statusEl) statusEl.textContent = labelText;

    const main26 = ykSource === 'petshop' ? totP26 : (ykSource === 'klinik' ? totK26 : (totP26 + totK26));
    const main25 = ykSource === 'petshop' ? totP25 : (ykSource === 'klinik' ? totK25 : (totP25 + totK25));
    const trxMain26 = ykSource === 'petshop' ? trxP26 : (ykSource === 'klinik' ? trxK26 : (trxP26 + trxK26));
    const trxMain25 = ykSource === 'petshop' ? trxP25 : (ykSource === 'klinik' ? trxK25 : (trxP25 + trxK25));

    const labelMap = {
      gabungan: 'Total Gabungan 2026',
      petshop: 'Total Petshop 2026',
      klinik: 'Total Klinik 2026'
    };
    const setText = (id, txt) => {
      const el = document.getElementById(id);
      if (el) el.textContent = txt;
    };

    setText('ykOmzetLabel', labelMap[ykSource]);
    setText('ykOmzet26', fmtRp(main26));
    setText('ykOmzetSub', `2025: ${fmtRp(main25)}`);
    setBadge('ykOmzetBadge', main26, main25);

    setText('ykPetshop26', fmtRp(totP26));
    setText('ykPetshopSub', `2025: ${fmtRp(totP25)} • ${fmtNum(trxP26)} faktur`);
    setBadge('ykPetshopBadge', totP26, totP25);

    setText('ykKlinik26', fmtRp(totK26));
    setText('ykKlinikSub', `2025: ${fmtRp(totK25)} • ${fmtNum(trxK26)} inv`);
    setBadge('ykKlinikBadge', totK26, totK25);

    setText('ykTrx26', fmtNum(trxMain26));
    setText('ykTrxSub', `2025: ${fmtNum(trxMain25)} trx (P: ${fmtNum(trxP26)} | K: ${fmtNum(trxK26)})`);
    setBadge('ykTrxBadge', trxMain26, trxMain25);

    // Stacked bar chart: 2025 vs 2026
    const canvas = document.getElementById('chartYkStacked');
    if (canvas && typeof Chart !== 'undefined') {
      if (ykChart) ykChart.destroy();
      const datasets = [];
      if (ykSource !== 'klinik') {
        datasets.push({
          label: 'Petshop 2025',
          data: m25.pOmzet,
          backgroundColor: '#94a3b8',
          stack: '2025'
        });
      }
      if (ykSource !== 'petshop') {
        datasets.push({
          label: 'Klinik 2025',
          data: m25.kOmzet,
          backgroundColor: '#cbd5e1',
          stack: '2025'
        });
      }
      if (ykSource !== 'klinik') {
        datasets.push({
          label: 'Petshop 2026',
          data: m26.pOmzet,
          backgroundColor: '#f97316',
          stack: '2026'
        });
      }
      if (ykSource !== 'petshop') {
        datasets.push({
          label: 'Klinik 2026',
          data: m26.kOmzet,
          backgroundColor: '#2563eb',
          stack: '2026'
        });
      }

      ykChart = new Chart(canvas, {
        type: 'bar',
        data: { labels: BULAN_SHORT, datasets },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            tooltip: {
              callbacks: {
                label: (ctx) => `${ctx.dataset.label}: ${fmtRp(ctx.parsed.y)}`
              }
            }
          },
          scales: {
            x: { stacked: true },
            y: {
              stacked: true,
              ticks: {
                callback: (v) => v >= 1e6 ? (v / 1e6).toFixed(0) + ' jt' : fmtNum(v)
              }
            }
          }
        }
      });
    }

    // Monthly table
    const tbody = document.getElementById('ykMonthTableBody');
    if (tbody) {
      let rowsHtml = '';
      monthIndices.forEach(i => {
        const t25 = m25.pOmzet[i] + m25.kOmzet[i];
        const t26 = m26.pOmzet[i] + m26.kOmzet[i];
        const diff = t26 - t25;
        const pct = t25 > 0 ? (diff / t25) * 100 : (t26 > 0 ? 100 : 0);
        const cls = diff >= 0 ? 'color:#16a34a;font-weight:600' : 'color:#dc2626;font-weight:600';
        rowsHtml += `
          <tr>
            <td><strong>${BULAN_SHORT[i]}</strong></td>
            <td class="num">${fmtRp(m25.pOmzet[i])}</td>
            <td class="num">${fmtRp(m25.kOmzet[i])}</td>
            <td class="num"><strong>${fmtRp(t25)}</strong></td>
            <td class="num">${fmtRp(m26.pOmzet[i])}</td>
            <td class="num">${fmtRp(m26.kOmzet[i])}</td>
            <td class="num"><strong>${fmtRp(t26)}</strong></td>
            <td class="num" style="${cls}">${diff >= 0 ? '+' : ''}${fmtRp(diff)}</td>
            <td class="num" style="${cls}">${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%</td>
          </tr>`;
      });

      const gt25 = totP25 + totK25;
      const gt26 = totP26 + totK26;
      const gDiff = gt26 - gt25;
      const gPct = gt25 > 0 ? (gDiff / gt25) * 100 : 0;
      const gCls = gDiff >= 0 ? 'color:#16a34a;font-weight:700' : 'color:#dc2626;font-weight:700';
      rowsHtml += `
        <tr style="background:#fff7ed;font-weight:700">
          <td>TOTAL</td>
          <td class="num">${fmtRp(totP25)}</td>
          <td class="num">${fmtRp(totK25)}</td>
          <td class="num">${fmtRp(gt25)}</td>
          <td class="num">${fmtRp(totP26)}</td>
          <td class="num">${fmtRp(totK26)}</td>
          <td class="num">${fmtRp(gt26)}</td>
          <td class="num" style="${gCls}">${gDiff >= 0 ? '+' : ''}${fmtRp(gDiff)}</td>
          <td class="num" style="${gCls}">${gPct >= 0 ? '+' : ''}${gPct.toFixed(1)}%</td>
        </tr>`;
      tbody.innerHTML = rowsHtml;
    }
  }

  async function initYkData() {
    if (ykLoading || ykRawData) return;
    const token = getSessionToken();
    if (!token) return;
    ykLoading = true;
    try {
      const resp = await callBackend('getDashboardData', [token]);
      if (resp && resp.data) {
        applyDashboardPayload(resp);
      }
      // Jika GAS belum v4 (klinik kosong), coba fallback panggil getKlinikData langsung
      if (ykRawData && !ykRawData['2025'].klinik.length && !ykRawData['2026'].klinik.length) {
        try {
          const kd = await callBackend('getKlinikData', [token]);
          if (kd) {
            window.klinikData = kd;
            ykRawData['2025'].klinik = kd['2025'] || [];
            ykRawData['2026'].klinik = kd['2026'] || [];
            renderGabungan();
          }
        } catch (_) {}
      }
    } catch (e) {
      const el = document.getElementById('ykStatusInfo');
      if (el) el.textContent = 'Gagal memuat data gabungan: ' + (e.message || e);
    } finally {
      ykLoading = false;
    }
  }

  window.setYkSource = function (src) {
    ykSource = src;
    document.querySelectorAll('#ykSourceToggle button').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.src === src);
    });
    renderGabungan();
  };

  window.refreshGabunganDashboard = function () {
    ykRawData = null;
    initYkData();
  };

  // Sinkron dengan filter bulan di Dashboard Utama
  document.addEventListener('change', (e) => {
    if (e.target && e.target.id === 'yBulan') renderGabungan();
  });

  // Pasang interceptor segera sebelum / sesudah DOM siap
  installApiInterceptor();
  document.addEventListener('DOMContentLoaded', () => {
    installApiInterceptor();
    setTimeout(initYkData, 1000);
  });

  // Poll ringan sampai user selesai login dan tab-yoy tampil
  const observer = new MutationObserver(() => {
    installApiInterceptor();
    const tab = document.getElementById('tab-yoy');
    if (tab && !tab.classList.contains('hidden') && !ykRawData && !ykLoading) {
      initYkData();
    }
  });
  observer.observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ['class'] });
})();
