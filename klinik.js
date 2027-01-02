/**
 * klinik.js - Menu Klinik Detail (setara tab Penjualan)
 * Laras Satwa Graha Raya Dashboard 2025 vs 2026
 *
 * Struktur array per baris dari Code.gs v4 (getKlinikData):
 * [0] saleId
 * [1] dateISO (yyyy-MM-dd)
 * [2] itemClean
 * [3] qty
 * [4] total
 * [5] staffClean (Drh. ...)
 * [6] payment (Paid / Unpaid / ...)
 * [7] customer (opsional, dari v4)
 * [8] location (opsional, dari v4)
 * [9] status (opsional, dari v4)
 * [10] unitPrice (opsional, dari v4)
 */

window.klinikData = window.klinikData || null;

(function () {
  const BULAN_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const CHART_COLORS = [
    '#f97316', '#2563eb', '#16a34a', '#9333ea', '#0ea5e9',
    '#eab308', '#ec4899', '#14b8a6', '#64748b', '#ef4444'
  ];

  const PAGE_SIZE = 50;
  let kCurrentPage = 1;
  let kKatMode = 'omzet';
  let kDokMode = 'omzet';
  let kTableMode = 'item'; // 'item' | 'invoice'
  let kFilteredRows = [];
  let kFilteredInvoices = [];
  let kCharts = {};
  let kBound = false;
  let kLoading = false;

  function fmtRp(n) {
    const val = Math.round(Number(n) || 0);
    const sign = val < 0 ? '-' : '';
    return sign + 'Rp ' + Math.abs(val).toLocaleString('id-ID');
  }

  function fmtNum(n) {
    return (Number(n) || 0).toLocaleString('id-ID');
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function categorizeItem(itemName) {
    const s = String(itemName || '').toLowerCase();
    if (/konsultasi|pemeriksaan|visit dokter|cek |usg|xray|x-ray|rontgen|tes |rapid|lab |darah|feses|urine|sitologi|swab/.test(s)) {
      return 'Konsultasi & Diagnostik';
    }
    if (/vaksin|rabies|tricats|felocell|eurican|nobivac|dpv|dhlpp|f3|f4/.test(s)) {
      return 'Vaksinasi';
    }
    if (/rawat inap|opname|kandang|infus|cairan infus|pemasangan infus|oksigen|nebul/.test(s)) {
      return 'Rawat Inap & Tindakan';
    }
    if (/steril|operasi|bedah|jahit|bius|anestesi|scalling|scaling|cabut gigi|kastrasi|oh |ovario/.test(s)) {
      return 'Operasi & Bedah';
    }
    if (/grooming|mandi|cukur|potong kuku|shampo/.test(s)) {
      return 'Grooming Medis';
    }
    if (/injeksi|suntik|obat|tablet|kapsul|syrup|sirup|salep|tetes|cream|krim|vitamin|curcuma|antibiotik|racikan|metronidazole|cefadroxil|fluimucil|transfer factor|mirtazapine|b12|b complek|prednison|amoxicillin|doxy|ketoconazole|meloxicam|sucralfate/.test(s)) {
      return 'Obat & Vitamin';
    }
    return 'Lainnya';
  }

  function normalizeRow(r) {
    return {
      saleId: String(r[0] || ''),
      date: String(r[1] || ''),
      item: String(r[2] || ''),
      qty: Number(r[3]) || 0,
      total: Number(r[4]) || 0,
      staff: String(r[5] || '(Kosong)'),
      payment: String(r[6] || '(Kosong)'),
      customer: String(r[7] || '-'),
      location: String(r[8] || 'Laras Satwa Graha'),
      status: String(r[9] || 'Active'),
      unitPrice: r[10] != null ? Number(r[10]) || 0 : ((Number(r[3]) || 0) > 0 ? (Number(r[4]) || 0) / Number(r[3]) : 0),
      kategori: categorizeItem(r[2])
    };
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

  async function fetchKlinikViaApi() {
    const token = getSessionToken();
    // FIXED: api.js callApi(fn, args) mengharapkan args berupa ARRAY [token]
    if (typeof window.callApi === 'function') {
      return await window.callApi('getKlinikData', [token]);
    }
    const apiUrl =
      (window.APP_CONFIG && (window.APP_CONFIG.API_URL || window.APP_CONFIG.GAS_URL)) ||
      window.API_URL ||
      window.GAS_URL ||
      '';
    if (!apiUrl) throw new Error('Konfigurasi API_URL tidak ditemukan.');
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ fn: 'getKlinikData', args: [token] })
    });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Gagal mengambil data klinik.');
    return json.result;
  }

  function destroyChart(key) {
    if (kCharts[key]) {
      kCharts[key].destroy();
      kCharts[key] = null;
    }
  }

  function populateSelect(id, values, allLabel) {
    const sel = document.getElementById(id);
    if (!sel) return;
    const prev = sel.value;
    const unique = Array.from(new Set(values.filter(Boolean))).sort((a, b) => a.localeCompare(b, 'id'));
    sel.innerHTML = `<option value="">${escHtml(allLabel)}</option>` +
      unique.map(v => `<option value="${escHtml(v)}">${escHtml(v)}</option>`).join('');
    if (unique.includes(prev)) sel.value = prev;
  }

  function populateFiltersForYear(year) {
    const rows = ((window.klinikData && window.klinikData[year]) || []).map(normalizeRow);
    populateSelect('kLokasi', rows.map(r => r.location), 'Semua Lokasi');
    populateSelect('kDokter', rows.map(r => r.staff), 'Semua Dokter / Staff');
    populateSelect('kPayment', rows.map(r => r.payment), 'Semua Status');
    populateSelect('kKategori', rows.map(r => r.kategori), 'Semua Kategori');
  }

  function bindEventsOnce() {
    if (kBound) return;
    kBound = true;

    const kTahun = document.getElementById('kTahun');
    if (kTahun) {
      kTahun.addEventListener('change', () => {
        populateFiltersForYear(kTahun.value);
        kCurrentPage = 1;
        window.renderKlinik();
      });
    }

    const kBulan = document.getElementById('kBulan');
    if (kBulan) {
      kBulan.addEventListener('change', () => {
        const y = document.getElementById('kTahun')?.value || '2026';
        const m = kBulan.value;
        const startEl = document.getElementById('kStart');
        const endEl = document.getElementById('kEnd');
        if (m) {
          const lastDay = new Date(Number(y), Number(m), 0).getDate();
          if (startEl) startEl.value = `${y}-${m}-01`;
          if (endEl) endEl.value = `${y}-${m}-${String(lastDay).padStart(2, '0')}`;
        } else {
          if (startEl) startEl.value = '';
          if (endEl) endEl.value = '';
        }
        kCurrentPage = 1;
        window.renderKlinik();
      });
    }

    ['kStart', 'kEnd', 'kLokasi', 'kDokter', 'kPayment', 'kKategori'].forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('change', () => {
          kCurrentPage = 1;
          window.renderKlinik();
        });
      }
    });

    const kSearch = document.getElementById('kSearch');
    if (kSearch) {
      let timer = null;
      kSearch.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          kCurrentPage = 1;
          window.renderKlinik();
        }, 180);
      });
    }
  }

  function groupInvoices(rows) {
    const map = new Map();
    rows.forEach(r => {
      const key = r.saleId;
      if (!map.has(key)) {
        map.set(key, {
          saleId: r.saleId,
          date: r.date,
          customer: r.customer,
          location: r.location,
          staffSet: new Set(),
          items: [],
          totalQty: 0,
          totalOmzet: 0,
          payment: r.payment,
          status: r.status
        });
      }
      const g = map.get(key);
      if (r.date && (!g.date || r.date < g.date)) g.date = r.date;
      if (r.staff && r.staff !== '(Kosong)') g.staffSet.add(r.staff);
      g.items.push(r.item);
      g.totalQty += r.qty;
      g.totalOmzet += r.total;
      if (String(r.payment).toLowerCase() === 'unpaid') g.payment = 'Unpaid';
    });
    return Array.from(map.values()).sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.saleId.localeCompare(a.saleId);
    });
  }

  function renderDonut(canvasId, chartKey, entries, valueFormatter) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    destroyChart(chartKey);

    const sorted = entries.sort((a, b) => b[1] - a[1]);
    const top = sorted.slice(0, 7);
    const rest = sorted.slice(7).reduce((s, e) => s + e[1], 0);
    if (rest > 0) top.push(['Lainnya', rest]);

    kCharts[chartKey] = new Chart(canvas, {
      type: 'doughnut',
      data: {
        labels: top.map(e => e[0]),
        datasets: [{
          data: top.map(e => e[1]),
          backgroundColor: CHART_COLORS,
          borderWidth: 2,
          borderColor: '#ffffff'
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'right', labels: { boxWidth: 12, font: { size: 11 } } },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const total = ctx.dataset.data.reduce((a, b) => a + b, 0) || 1;
                const pct = ((ctx.parsed / total) * 100).toFixed(1);
                return `${ctx.label}: ${valueFormatter(ctx.parsed)} (${pct}%)`;
              }
            }
          }
        }
      }
    });
  }

  function renderTrendChart(rows, year, startDate, endDate) {
    const canvas = document.getElementById('chartKlinikTrend');
    if (!canvas) return;
    destroyChart('trend');

    let isDaily = false;
    if (startDate && endDate) {
      const diffDays = (new Date(endDate) - new Date(startDate)) / 86400000;
      isDaily = diffDays >= 0 && diffDays <= 35;
    }

    const titleEl = document.getElementById('kTrendTitle');
    if (titleEl) {
      titleEl.textContent = isDaily
        ? `Tren Omzet Klinik Harian (${year})`
        : `Tren Omzet Klinik Bulanan (${year})`;
    }

    let labels = [];
    let values = [];
    if (isDaily) {
      const byDay = {};
      rows.forEach(r => {
        if (!r.date) return;
        byDay[r.date] = (byDay[r.date] || 0) + r.total;
      });
      labels = Object.keys(byDay).sort();
      values = labels.map(d => byDay[d]);
    } else {
      const byMonth = new Array(12).fill(0);
      rows.forEach(r => {
        const m = parseInt((r.date || '').slice(5, 7), 10);
        if (m >= 1 && m <= 12) byMonth[m - 1] += r.total;
      });
      labels = BULAN_SHORT;
      values = byMonth;
    }

    kCharts.trend = new Chart(canvas, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          label: 'Omzet Klinik',
          data: values,
          borderColor: '#f97316',
          backgroundColor: 'rgba(249, 115, 22, 0.14)',
          fill: true,
          tension: 0.3,
          pointRadius: isDaily ? 3 : 4
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (ctx) => fmtRp(ctx.parsed.y) } }
        },
        scales: {
          y: {
            ticks: {
              callback: (v) => v >= 1e6 ? (v / 1e6).toFixed(1) + ' jt' : fmtNum(v)
            }
          }
        }
      }
    });
  }

  function renderDetailTable() {
    const thead = document.getElementById('kTableHead');
    const tbody = document.getElementById('kTableBody');
    const countEl = document.getElementById('kTableCount');
    const pageInfo = document.getElementById('kPageInfo');
    const prevBtn = document.getElementById('kPrev');
    const nextBtn = document.getElementById('kNext');
    if (!thead || !tbody) return;

    const list = kTableMode === 'invoice' ? kFilteredInvoices : kFilteredRows;
    const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    if (kCurrentPage > totalPages) kCurrentPage = totalPages;
    if (kCurrentPage < 1) kCurrentPage = 1;

    const startIdx = (kCurrentPage - 1) * PAGE_SIZE;
    const slice = list.slice(startIdx, startIdx + PAGE_SIZE);

    if (kTableMode === 'invoice') {
      thead.innerHTML = `
        <tr>
          <th>Tanggal</th>
          <th>No. Invoice</th>
          <th>Pelanggan</th>
          <th>Lokasi</th>
          <th>Dokter / Staff</th>
          <th class="num">Jml Item</th>
          <th class="num">Total</th>
          <th>Pembayaran</th>
        </tr>`;
      tbody.innerHTML = slice.length
        ? slice.map(inv => {
            const isPaid = String(inv.payment).toLowerCase() === 'paid';
            const badgeClass = isPaid ? 'badge-success' : 'badge-danger';
            const staffList = Array.from(inv.staffSet).join(', ') || '(Kosong)';
            return `
              <tr>
                <td>${escHtml(inv.date || '-')}</td>
                <td><strong>${escHtml(inv.saleId)}</strong></td>
                <td>${escHtml(inv.customer)}</td>
                <td>${escHtml(inv.location)}</td>
                <td>${escHtml(staffList)}</td>
                <td class="num">${fmtNum(inv.items.length)}</td>
                <td class="num"><strong>${fmtRp(inv.totalOmzet)}</strong></td>
                <td><span class="badge ${badgeClass}">${escHtml(inv.payment)}</span></td>
              </tr>`;
          }).join('')
        : '<tr><td colspan="8" style="text-align:center;padding:20px;color:#6b7280">Tidak ada data sesuai filter.</td></tr>';
      if (countEl) countEl.textContent = `${fmtNum(list.length)} invoice unik`;
    } else {
      thead.innerHTML = `
        <tr>
          <th>Tanggal</th>
          <th>No. Invoice</th>
          <th>Pelanggan</th>
          <th>Item / Layanan</th>
          <th>Kategori</th>
          <th class="num">Qty</th>
          <th class="num">Total</th>
          <th>Dokter / Staff</th>
          <th>Pembayaran</th>
        </tr>`;
      tbody.innerHTML = slice.length
        ? slice.map(r => {
            const isPaid = String(r.payment).toLowerCase() === 'paid';
            const badgeClass = isPaid ? 'badge-success' : 'badge-danger';
            return `
              <tr>
                <td>${escHtml(r.date || '-')}</td>
                <td>${escHtml(r.saleId)}</td>
                <td>${escHtml(r.customer)}</td>
                <td>${escHtml(r.item)}</td>
                <td>${escHtml(r.kategori)}</td>
                <td class="num">${fmtNum(r.qty)}</td>
                <td class="num"><strong>${fmtRp(r.total)}</strong></td>
                <td>${escHtml(r.staff)}</td>
                <td><span class="badge ${badgeClass}">${escHtml(r.payment)}</span></td>
              </tr>`;
          }).join('')
        : '<tr><td colspan="9" style="text-align:center;padding:20px;color:#6b7280">Tidak ada data sesuai filter.</td></tr>';
      if (countEl) countEl.textContent = `${fmtNum(list.length)} baris item`;
    }

    if (pageInfo) pageInfo.textContent = `Halaman ${kCurrentPage} / ${totalPages}`;
    if (prevBtn) prevBtn.disabled = kCurrentPage <= 1;
    if (nextBtn) nextBtn.disabled = kCurrentPage >= totalPages;
  }

  function renderYoYCompare() {
    if (!window.klinikData) return;
    const rows25 = (window.klinikData['2025'] || []).map(normalizeRow);
    const rows26 = (window.klinikData['2026'] || []).map(normalizeRow);

    const canvas = document.getElementById('kcBulan');
    if (canvas) {
      destroyChart('kcBulan');
      const m25 = new Array(12).fill(0);
      const m26 = new Array(12).fill(0);
      rows25.forEach(r => {
        const m = parseInt((r.date || '').slice(5, 7), 10);
        if (m >= 1 && m <= 12) m25[m - 1] += r.total;
      });
      rows26.forEach(r => {
        const m = parseInt((r.date || '').slice(5, 7), 10);
        if (m >= 1 && m <= 12) m26[m - 1] += r.total;
      });

      kCharts.kcBulan = new Chart(canvas, {
        type: 'bar',
        data: {
          labels: BULAN_SHORT,
          datasets: [
            { label: 'Klinik 2025', data: m25, backgroundColor: '#cbd5e1', borderRadius: 4 },
            { label: 'Klinik 2026', data: m26, backgroundColor: '#f97316', borderRadius: 4 }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            tooltip: { callbacks: { label: (ctx) => `${ctx.dataset.label}: ${fmtRp(ctx.parsed.y)}` } }
          },
          scales: {
            y: { ticks: { callback: (v) => v >= 1e6 ? (v / 1e6).toFixed(0) + ' jt' : fmtNum(v) } }
          }
        }
      });
    }

    const tbody = document.getElementById('kKatCompareBody');
    if (tbody) {
      const katMap = {};
      const add = (r, yr) => {
        if (!katMap[r.kategori]) katMap[r.kategori] = { q25: 0, o25: 0, q26: 0, o26: 0 };
        if (yr === '2025') { katMap[r.kategori].q25 += r.qty; katMap[r.kategori].o25 += r.total; }
        else { katMap[r.kategori].q26 += r.qty; katMap[r.kategori].o26 += r.total; }
      };
      rows25.forEach(r => add(r, '2025'));
      rows26.forEach(r => add(r, '2026'));

      const entries = Object.entries(katMap).sort((a, b) => b[1].o26 - a[1].o26);
      tbody.innerHTML = entries.map(([kat, d]) => {
        const growth = d.o25 > 0 ? ((d.o26 - d.o25) / d.o25) * 100 : (d.o26 > 0 ? 100 : 0);
        const cls = growth >= 0 ? 'color:#16a34a;font-weight:600' : 'color:#dc2626;font-weight:600';
        return `
          <tr>
            <td><strong>${escHtml(kat)}</strong></td>
            <td class="num">${fmtNum(d.q25)}</td>
            <td class="num">${fmtRp(d.o25)}</td>
            <td class="num">${fmtNum(d.q26)}</td>
            <td class="num">${fmtRp(d.o26)}</td>
            <td class="num" style="${cls}">${growth >= 0 ? '+' : ''}${growth.toFixed(1)}%</td>
          </tr>`;
      }).join('');
    }
  }

  window.renderKlinik = function renderKlinik() {
    if (!window.klinikData) return;
    bindEventsOnce();

    const year = document.getElementById('kTahun')?.value || '2026';
    const startDate = document.getElementById('kStart')?.value || '';
    const endDate = document.getElementById('kEnd')?.value || '';
    const lokasi = document.getElementById('kLokasi')?.value || '';
    const dokter = document.getElementById('kDokter')?.value || '';
    const payment = document.getElementById('kPayment')?.value || '';
    const kategori = document.getElementById('kKategori')?.value || '';
    const q = (document.getElementById('kSearch')?.value || '').trim().toLowerCase();

    const rawRows = (window.klinikData[year] || []).map(normalizeRow);
    kFilteredRows = rawRows.filter(r => {
      if (startDate && r.date && r.date < startDate) return false;
      if (endDate && r.date && r.date > endDate) return false;
      if (lokasi && r.location !== lokasi) return false;
      if (dokter && r.staff !== dokter) return false;
      if (payment && r.payment !== payment) return false;
      if (kategori && r.kategori !== kategori) return false;
      if (q) {
        const hay = `${r.saleId} ${r.customer} ${r.item} ${r.staff}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.saleId.localeCompare(a.saleId);
    });

    kFilteredInvoices = groupInvoices(kFilteredRows);

    const totalOmzet = kFilteredRows.reduce((s, r) => s + r.total, 0);
    const paidOmzet = kFilteredRows.filter(r => r.payment.toLowerCase() === 'paid').reduce((s, r) => s + r.total, 0);
    const unpaidOmzet = kFilteredRows.filter(r => r.payment.toLowerCase() !== 'paid').reduce((s, r) => s + r.total, 0);
    const invCount = kFilteredInvoices.length;
    const unpaidInvCount = kFilteredInvoices.filter(inv => inv.payment.toLowerCase() !== 'paid').length;
    const aov = invCount > 0 ? totalOmzet / invCount : 0;

    const setText = (id, txt) => {
      const el = document.getElementById(id);
      if (el) el.textContent = txt;
    };

    setText('kFilterInfo', `Menampilkan ${fmtNum(kFilteredRows.length)} item (${fmtNum(invCount)} invoice unik)`);
    setText('kKpiOmzet', fmtRp(totalOmzet));
    setText('kKpiPaidSub', `Terbayar (Paid): ${fmtRp(paidOmzet)}`);
    setText('kKpiInv', fmtNum(invCount));
    setText('kKpiItemSub', `${fmtNum(kFilteredRows.length)} baris item/layanan`);
    setText('kKpiAov', fmtRp(aov));
    setText('kKpiUnpaid', fmtRp(unpaidOmzet));
    setText('kKpiUnpaidSub', `Invoice belum lunas: ${fmtNum(unpaidInvCount)}`);

    const katMap = {};
    kFilteredRows.forEach(r => {
      katMap[r.kategori] = (katMap[r.kategori] || 0) + (kKatMode === 'qty' ? r.qty : r.total);
    });
    renderDonut('chartKlinikKat', 'kat', Object.entries(katMap), kKatMode === 'qty' ? fmtNum : fmtRp);

    const dokMap = {};
    const dokInvSet = {};
    kFilteredRows.forEach(r => {
      if (kDokMode === 'inv') {
        if (!dokInvSet[r.staff]) dokInvSet[r.staff] = new Set();
        dokInvSet[r.staff].add(r.saleId);
      } else {
        dokMap[r.staff] = (dokMap[r.staff] || 0) + r.total;
      }
    });
    const dokEntries = kDokMode === 'inv'
      ? Object.entries(dokInvSet).map(([k, set]) => [k, set.size])
      : Object.entries(dokMap);
    renderDonut('chartKlinikDokter', 'dok', dokEntries, kDokMode === 'inv' ? (v) => fmtNum(v) + ' inv' : fmtRp);

    renderTrendChart(kFilteredRows, year, startDate, endDate);
    renderDetailTable();
    renderYoYCompare();
  };

  window.openKlinik = async function openKlinik() {
    bindEventsOnce();
    if (window.klinikData) {
      populateFiltersForYear(document.getElementById('kTahun')?.value || '2026');
      window.renderKlinik();
      return;
    }
    if (kLoading) return;
    kLoading = true;
    const infoEl = document.getElementById('kFilterInfo');
    if (infoEl) infoEl.textContent = 'Memuat data Klinik 2025 & 2026...';
    try {
      window.klinikData = await fetchKlinikViaApi();
      populateFiltersForYear(document.getElementById('kTahun')?.value || '2026');
      window.renderKlinik();
    } catch (err) {
      if (infoEl) infoEl.textContent = 'Gagal memuat data klinik: ' + (err.message || err);
    } finally {
      kLoading = false;
    }
  };

  window.resetKlinikFilter = function () {
    ['kStart', 'kEnd', 'kBulan', 'kLokasi', 'kDokter', 'kPayment', 'kKategori', 'kSearch'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    kCurrentPage = 1;
    window.renderKlinik();
  };

  window.setKlinikKatMode = function (mode) {
    kKatMode = mode;
    document.getElementById('btnKlinikKatOmzet')?.classList.toggle('active', mode === 'omzet');
    document.getElementById('btnKlinikKatQty')?.classList.toggle('active', mode === 'qty');
    window.renderKlinik();
  };

  window.setKlinikDokMode = function (mode) {
    kDokMode = mode;
    document.getElementById('btnKlinikDokOmzet')?.classList.toggle('active', mode === 'omzet');
    document.getElementById('btnKlinikDokInv')?.classList.toggle('active', mode === 'inv');
    window.renderKlinik();
  };

  window.setKlinikTableMode = function (mode) {
    kTableMode = mode;
    kCurrentPage = 1;
    document.getElementById('btnKlinikViewItem')?.classList.toggle('active', mode === 'item');
    document.getElementById('btnKlinikViewInv')?.classList.toggle('active', mode === 'invoice');
    renderDetailTable();
  };

  window.changeKlinikPage = function (delta) {
    kCurrentPage += delta;
    renderDetailTable();
  };
})();
