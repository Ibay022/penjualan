const TOKEN_KEY = "petshop_dash_token";
const PALETTE = [
  "#243c82",
  "#10b981",
  "#f59e0b",
  "#8b5cf6",
  "#ef4444",
  "#06b6d4",
  "#ec4899",
  "#84cc16",
  "#64748b",
  "#f97316",
];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const PAGE_SIZE = 25;

let sessionToken = localStorage.getItem(TOKEN_KEY) || "";
let currentUser = null;
let userList = [];
let editingUsername = "";
let allData = { 2026: { penjualan: [], barang: [] }, 2025: { penjualan: [], barang: [] } };
let metaInfo = {};
let filteredPenjualan = [];
let filteredBarang = [];
let pPage = 1,
  bPage = 1;
let minDate = "",
  maxDate = "";
let bayarMode = "omzet",
  topMode = "total",
  yoyBayarYear = "2026";
let compareMode = "target";
let charts = {};
let activeTab = "yoy";

document.addEventListener("DOMContentLoaded", () => {
  bindEvents();
  if (sessionToken) {
    google.script.run
      .withSuccessHandler((res) => {
        if (res && res.ok) enterApp(res.user);
        else showLogin();
      })
      .withFailureHandler(() => showLogin())
      .checkSession(sessionToken);
  } else {
    showLogin();
  }
});

// ===== LOGIN & LOGOUT =====
function showLogin(msg) {
  sessionToken = "";
  currentUser = null;
  localStorage.removeItem(TOKEN_KEY);
  document.getElementById("appView").classList.add("hidden");
  document.getElementById("loginView").classList.remove("hidden");
  const errEl = document.getElementById("loginError");
  if (msg) {
    errEl.textContent = msg;
    errEl.classList.remove("hidden");
  } else {
    errEl.classList.add("hidden");
  }
}

function handleLogin(e) {
  e.preventDefault();
  const uname = document.getElementById("loginUsername").value.trim();
  const pwd = document.getElementById("loginPassword").value;
  const btn = document.getElementById("loginSubmitBtn");
  const errEl = document.getElementById("loginError");
  errEl.classList.add("hidden");
  btn.disabled = true;
  btn.textContent = "Memeriksa...";

  google.script.run
    .withSuccessHandler((res) => {
      btn.disabled = false;
      btn.textContent = "Masuk";
      if (res && res.ok) {
        sessionToken = res.token;
        localStorage.setItem(TOKEN_KEY, sessionToken);
        document.getElementById("loginPassword").value = "";
        enterApp(res.user);
      } else {
        errEl.textContent = (res && res.message) || "Login gagal.";
        errEl.classList.remove("hidden");
      }
    })
    .withFailureHandler((err) => {
      btn.disabled = false;
      btn.textContent = "Masuk";
      errEl.textContent = err.message || "Gagal menghubungi server.";
      errEl.classList.remove("hidden");
    })
    .login(uname, pwd);
}

function handleLogout() {
  const tok = sessionToken;
  showLogin();
  if (tok) google.script.run.logout(tok);
}

function enterApp(user) {
  currentUser = user;
  document.getElementById("loginView").classList.add("hidden");
  document.getElementById("appView").classList.remove("hidden");

  document.getElementById("userDisplayName").textContent = user.nama || user.username;
  document.getElementById("userDisplayRole").textContent = user.role;
  document.getElementById("userAvatar").textContent = (user.nama || user.username || "U")
    .charAt(0)
    .toUpperCase();

  const isAdmin = String(user.role).toLowerCase() === "admin";
  document.getElementById("adminNavSection").classList.toggle("hidden", !isAdmin);
  document.getElementById("navUsersBtn").classList.toggle("hidden", !isAdmin);

  activeTab = "yoy";
  document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === "yoy"));
  loadData();
}

function togglePwd(id, btn) {
  const el = document.getElementById(id);
  if (el.type === "password") {
    el.type = "text";
    btn.textContent = "Tutup";
  } else {
    el.type = "password";
    btn.textContent = "Lihat";
  }
}

// ===== SIDEBAR TOGGLE =====
function toggleSidebar() {
  const shell = document.getElementById("appView");
  if (window.innerWidth <= 960) {
    shell.classList.toggle("mobile-open");
  } else {
    shell.classList.toggle("sidebar-collapsed");
  }
  setTimeout(() => Object.values(charts).forEach((c) => c && c.resize()), 240);
}
function closeMobileSidebar() {
  document.getElementById("appView").classList.remove("mobile-open");
}

function handleApiError(err) {
  const msg = err && err.message ? err.message : String(err);
  if (msg.includes("SESI_HABIS")) {
    showLogin("Sesi Anda telah berakhir. Silakan login kembali.");
    return true;
  }
  return false;
}

// ===== EVENTS & DATA LOAD =====
function bindEvents() {
  ["yCabang", "yBulan"].forEach((id) => document.getElementById(id).addEventListener("change", renderYoy));
  document.getElementById("yTargetBulanan").addEventListener("input", renderYoy);

  document.getElementById("fTahun").addEventListener("change", () => {
    initPenjualanDropdowns();
    pPage = 1;
    applyPenjualanFilter();
  });
  ["fStart", "fEnd", "fCabang", "fBayar", "fStatus", "fUser"].forEach((id) => {
    document.getElementById(id).addEventListener("change", () => {
      if (id === "fStart" || id === "fEnd") document.getElementById("fBulan").value = "";
      pPage = 1;
      applyPenjualanFilter();
    });
  });
  document.getElementById("fBulan").addEventListener("change", (e) => {
    const val = e.target.value;
    if (val) {
      const [y, m] = val.split("-").map(Number);
      document.getElementById("fStart").value = val + "-01";
      document.getElementById("fEnd").value =
        val + "-" + String(new Date(y, m, 0).getDate()).padStart(2, "0");
    } else {
      document.getElementById("fStart").value = minDate;
      document.getElementById("fEnd").value = maxDate;
    }
    pPage = 1;
    applyPenjualanFilter();
  });
  document.getElementById("fSearchP").addEventListener("input", () => {
    pPage = 1;
    applyPenjualanFilter();
  });

  document.getElementById("bTahun").addEventListener("change", () => {
    initBarangDropdowns();
    bPage = 1;
    applyBarangFilter();
  });
  ["bKategori", "bSatuan", "bSort"].forEach((id) =>
    document.getElementById(id).addEventListener("change", () => {
      bPage = 1;
      applyBarangFilter();
    }),
  );
  document.getElementById("bSearch").addEventListener("input", () => {
    bPage = 1;
    applyBarangFilter();
  });
}

function loadData() {
  document.getElementById("loadingBox").classList.remove("hidden");
  document.getElementById("errorBox").classList.add("hidden");
  ["yoy", "trafik", "klinik", "penjualan", "barang", "users"].forEach((t) =>
    document.getElementById("tab-" + t).classList.add("hidden"),
  );

  google.script.run
    .withSuccessHandler(onDataLoaded)
    .withFailureHandler((err) => {
      if (handleApiError(err)) return;
      document.getElementById("loadingBox").classList.add("hidden");
      document.getElementById("errorBox").classList.remove("hidden");
      document.getElementById("errorMsg").textContent = err && err.message ? err.message : String(err);
    })
    .getDashboardData(sessionToken);
}

function onDataLoaded(res) {
  allData = res.data || { 2026: { penjualan: [], barang: [] }, 2025: { penjualan: [], barang: [] } };
  metaInfo = res.meta || {};
  const c = metaInfo.counts || { p26: 0, b26: 0, p25: 0, b25: 0 };

  document.getElementById("pageTitle").textContent =
    "Dashboard " + (metaInfo.spreadsheetName || "Penjualan Petshop");
  document.getElementById("metaInfo").textContent =
    `2026: ${formatNum(c.p26)} trx • 2025: ${formatNum(c.p25)} trx • Update: ${metaInfo.generatedAt || "-"}`;

  const notice = document.getElementById("yoyNotice");
  if (!metaInfo.has2025Penjualan) {
    notice.textContent =
      'Sheet "Penjualan 2025" belum ditemukan. Tambahkan tab "Penjualan 2025" dan "Barang terjual 2025" agar perbandingan YoY muncul lengkap.';
    notice.classList.remove("hidden");
  } else if (!metaInfo.has2025Barang) {
    notice.textContent =
      'Sheet "Barang terjual 2025" belum ditemukan — perbandingan kategori & laba 2025 sementara kosong.';
    notice.classList.remove("hidden");
  } else {
    notice.classList.add("hidden");
  }

  initYoyDropdowns();
  initPenjualanDropdowns();
  initBarangDropdowns();

  document.getElementById("loadingBox").classList.add("hidden");
  document.getElementById("tab-" + activeTab).classList.remove("hidden");

  renderYoy();
  applyPenjualanFilter();
  applyBarangFilter();
  renderTrafik();
  if (activeTab === "klinik") openKlinik();
  if (activeTab === "users") loadUsers();
}

function switchTab(tab) {
  activeTab = tab;
  closeMobileSidebar();
  document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  if (
    document.getElementById("loadingBox").classList.contains("hidden") &&
    document.getElementById("errorBox").classList.contains("hidden")
  ) {
    ["yoy", "trafik", "klinik", "penjualan", "barang", "users"].forEach((t) =>
      document.getElementById("tab-" + t).classList.toggle("hidden", t !== tab),
    );
    if (tab === "users") loadUsers();
    setTimeout(() => Object.values(charts).forEach((c) => c && c.resize()), 60);
  }
}

// ===== TAB 4: KELOLA USER =====
function loadUsers() {
  const tbody = document.getElementById("uTableBody");
  tbody.innerHTML =
    '<tr><td colspan="7" style="text-align:center; padding:20px; color:#6b7280;">Memuat daftar user...</td></tr>';
  google.script.run
    .withSuccessHandler((res) => {
      userList = res && res.users ? res.users : [];
      renderUsersTable();
    })
    .withFailureHandler((err) => {
      if (handleApiError(err)) return;
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:20px; color:#dc2626;">${escapeHtml(err.message || err)}</td></tr>`;
    })
    .getUsers(sessionToken);
}

function renderUsersTable() {
  const tbody = document.getElementById("uTableBody");
  if (!userList.length) {
    tbody.innerHTML =
      '<tr><td colspan="7" style="text-align:center; padding:20px; color:#6b7280;">Belum ada user.</td></tr>';
    return;
  }
  tbody.innerHTML = userList
    .map((u) => {
      const isSelf = currentUser && u.username.toLowerCase() === currentUser.username.toLowerCase();
      const roleCls = u.role === "Admin" ? "badge-info" : "badge-warning";
      const statusCls = u.status === "Aktif" ? "badge-success" : "badge-danger";
      return `
          <tr>
            <td><strong>${escapeHtml(u.username)}</strong>${isSelf ? ' <span style="font-size:11px;color:#6b7280;">(Anda)</span>' : ""}</td>
            <td>${escapeHtml(u.nama)}</td>
            <td><span class="badge ${roleCls}">${escapeHtml(u.role)}</span></td>
            <td><span class="badge ${statusCls}">${escapeHtml(u.status)}</span></td>
            <td>${escapeHtml(u.createdAt || "-")}</td>
            <td>${escapeHtml(u.lastLogin || "-")}</td>
            <td style="text-align:right;">
              <button class="btn btn-sm" onclick="openUserModal('${escapeHtml(u.username)}')">Edit</button>
              ${isSelf ? "" : `<button class="btn btn-danger btn-sm" onclick="confirmDeleteUser('${escapeHtml(u.username)}')">Hapus</button>`}
            </td>
          </tr>
        `;
    })
    .join("");
}

function openUserModal(username) {
  editingUsername = username || "";
  const errEl = document.getElementById("userModalError");
  errEl.classList.add("hidden");
  document.getElementById("userModal").classList.remove("hidden");

  if (editingUsername) {
    const u = userList.find((x) => x.username === editingUsername);
    document.getElementById("userModalTitle").textContent = "Edit User: " + editingUsername;
    document.getElementById("uUsername").value = u.username;
    document.getElementById("uUsername").disabled = true;
    document.getElementById("uNama").value = u.nama;
    document.getElementById("uRole").value = u.role;
    document.getElementById("uStatus").value = u.status;
    document.getElementById("uPassword").value = "";
    document.getElementById("uPassword").required = false;
    document.getElementById("uPwdLabel").textContent = "Password Baru (Kosongkan jika tidak diubah)";
  } else {
    document.getElementById("userModalTitle").textContent = "Tambah User Baru";
    document.getElementById("uUsername").value = "";
    document.getElementById("uUsername").disabled = false;
    document.getElementById("uNama").value = "";
    document.getElementById("uRole").value = "Viewer";
    document.getElementById("uStatus").value = "Aktif";
    document.getElementById("uPassword").value = "";
    document.getElementById("uPassword").required = true;
    document.getElementById("uPwdLabel").textContent = "Password";
  }
}

function closeUserModal() {
  document.getElementById("userModal").classList.add("hidden");
}

function saveUserForm(e) {
  e.preventDefault();
  const errEl = document.getElementById("userModalError");
  errEl.classList.add("hidden");
  const btn = document.getElementById("uSaveBtn");
  btn.disabled = true;

  const payload = {
    username: document.getElementById("uUsername").value.trim(),
    nama: document.getElementById("uNama").value.trim(),
    password: document.getElementById("uPassword").value,
    role: document.getElementById("uRole").value,
    status: document.getElementById("uStatus").value,
  };

  const done = (res) => {
    btn.disabled = false;
    if (res && res.ok) {
      closeUserModal();
      showToast(res.message || "Berhasil disimpan.");
      loadUsers();
    } else {
      errEl.textContent = (res && res.message) || "Gagal menyimpan.";
      errEl.classList.remove("hidden");
    }
  };
  const fail = (err) => {
    btn.disabled = false;
    if (handleApiError(err)) return;
    errEl.textContent = err.message || String(err);
    errEl.classList.remove("hidden");
  };

  if (editingUsername) {
    google.script.run.withSuccessHandler(done).withFailureHandler(fail).updateUser(sessionToken, payload);
  } else {
    google.script.run.withSuccessHandler(done).withFailureHandler(fail).createUser(sessionToken, payload);
  }
}

function confirmDeleteUser(username) {
  if (!confirm('Hapus user "' + username + '"? Tindakan ini tidak bisa dibatalkan.')) return;
  google.script.run
    .withSuccessHandler((res) => {
      if (res && res.ok) {
        showToast(res.message);
        loadUsers();
      } else showToast((res && res.message) || "Gagal menghapus user.");
    })
    .withFailureHandler((err) => {
      if (handleApiError(err)) return;
      showToast(err.message || String(err));
    })
    .deleteUser(sessionToken, username);
}

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => el.classList.add("hidden"), 3200);
}

// ===== TAB 1: YOY =====
// Ubah angka ini kalau target bulanan berubah
const TARGET_BULANAN = 108263400;

function initYoyDropdowns() {
  const cabangSet = new Set();
  (allData["2026"].penjualan || []).forEach((r) => cabangSet.add(r[0]));
  (allData["2025"].penjualan || []).forEach((r) => cabangSet.add(r[0]));
  fillSelect("yCabang", Array.from(cabangSet).sort(), "Semua Cabang");
}
function resetYoyFilter() {
  document.getElementById("yCabang").value = "";
  document.getElementById("yBulan").value = "";
  document.getElementById("yTargetBulanan").value = TARGET_BULANAN;
  renderYoy();
}
function setYoyBayarYear(yr) {
  yoyBayarYear = yr;
  document.getElementById("btnYoyBayar26").classList.toggle("active", yr === "2026");
  document.getElementById("btnYoyBayar25").classList.toggle("active", yr === "2025");
  renderYoy();
}
function renderYoy() {
  const cabang = document.getElementById("yCabang").value;
  const bulan = document.getElementById("yBulan").value;
  const targetBulanan = Number(document.getElementById("yTargetBulanan").value) || 0;
  const filterFn = (r) => (!cabang || r[0] === cabang) && (!bulan || (r[2] && r[2].slice(5, 7) === bulan));

  const p26 = (allData["2026"].penjualan || []).filter(filterFn);
  const p25 = (allData["2025"].penjualan || []).filter(filterFn);
  const sum26 = p26.reduce((s, r) => s + r[5], 0);
  const sum25 = p25.reduce((s, r) => s + r[5], 0);
  const target = targetBulanan * (bulan ? 1 : 12);
  const vs2025 = compareMode === "2025";
  const base = vs2025 ? sum25 : target;
  const achPct = base > 0 ? (sum26 / base) * 100 : 0;
  const diffOmzet = sum26 - base;
  document.querySelectorAll("[data-cmp]").forEach((b) => b.classList.toggle("active", b.dataset.cmp === compareMode));
  document.getElementById("yOmzetLabel").textContent = vs2025 ? "Omzet 2026 vs 2025" : "Omzet 2026 vs Target";

  const trx26 = p26.length,
    trx25 = p25.length;
  const aov26 = trx26 ? sum26 / trx26 : 0;
  const aov25 = trx25 ? sum25 / trx25 : 0;

  const b26 = allData["2026"].barang || [],
    b25 = allData["2025"].barang || [];
  const jual26 = b26.reduce((s, r) => s + r[6], 0),
    laba26 = b26.reduce((s, r) => s + r[8], 0);
  const jual25 = b25.reduce((s, r) => s + r[6], 0),
    laba25 = b25.reduce((s, r) => s + r[8], 0);

  document.getElementById("yOmzet26").textContent = formatRp(sum26);
  document.getElementById("yOmzetSub").textContent = `Target: ${formatRp(target)} | 2025: ${formatRp(sum25)}`;
  const omzetBadge = document.getElementById("yOmzetBadge");
  omzetBadge.textContent = base > 0 ? `${achPct.toFixed(1)}%` : "-";
  omzetBadge.className =
    "badge " + (achPct >= 100 ? "badge-success" : achPct >= 85 ? "badge-warning" : "badge-danger");
  const bar = document.getElementById("yOmzetBar");
  bar.style.width = Math.min(100, Math.max(0, achPct)) + "%";
  bar.style.background = achPct >= 100 ? "#059669" : "#243c82";

  document.getElementById("yTrx26").textContent = formatNum(trx26) + " trx";
  document.getElementById("yTrxSub").textContent =
    `2025: ${formatNum(trx25)} trx | Selisih: ${trx26 - trx25 >= 0 ? "+" : ""}${formatNum(trx26 - trx25)}`;
  setDeltaBadge("yTrxBadge", trx25 > 0 ? ((trx26 - trx25) / trx25) * 100 : 0, trx25 > 0);

  document.getElementById("yAov26").textContent = formatRp(Math.round(aov26));
  document.getElementById("yAovSub").textContent = `2025: ${formatRp(Math.round(aov25))}`;
  setDeltaBadge("yAovBadge", aov25 > 0 ? ((aov26 - aov25) / aov25) * 100 : 0, aov25 > 0);

  document.getElementById("yLaba26").textContent = formatRp(laba26);
  document.getElementById("yLabaSub").textContent =
    `2025: ${formatRp(laba25)} | Margin ${jual26 ? ((laba26 / jual26) * 100).toFixed(1) : "0.0"}% vs ${jual25 ? ((laba25 / jual25) * 100).toFixed(1) : "0.0"}%`;
  setDeltaBadge("yLabaBadge", laba25 > 0 ? ((laba26 - laba25) / laba25) * 100 : 0, laba25 > 0);

  document.getElementById("yMonthTargetInfo").textContent =
    `Target = ${formatRp(targetBulanan)} per bulan`;
  const periode = bulan ? `Bulan ${MONTH_NAMES[Number(bulan) - 1]}` : "Total Tahun";
  document.getElementById("yDonutSub").textContent = `${periode} — ${vs2025 ? "Omzet 2025" : "Target"} ${formatRp(base)}`;

  renderYoyAchievementDonut(sum26, base, achPct, diffOmzet);

  const bayarMap = {};
  (yoyBayarYear === "2026" ? p26 : p25).forEach((r) => {
    bayarMap[r[4]] = (bayarMap[r[4]] || 0) + r[5];
  });
  const bTop = topNWithOther(bayarMap, 6);
  renderDonutChart("chartYoyBayarDonut", bTop.labels, bTop.values, true);

  const m25 = new Array(12).fill(0),
    m26 = new Array(12).fill(0);
  (allData["2025"].penjualan || []).forEach((r) => {
    if ((!cabang || r[0] === cabang) && r[2] && r[2].length >= 7) {
      const i = Number(r[2].slice(5, 7)) - 1;
      if (i >= 0 && i < 12) m25[i] += r[5];
    }
  });
  (allData["2026"].penjualan || []).forEach((r) => {
    if ((!cabang || r[0] === cabang) && r[2] && r[2].length >= 7) {
      const i = Number(r[2].slice(5, 7)) - 1;
      if (i >= 0 && i < 12) m26[i] += r[5];
    }
  });
  renderYoyMonthlyChart(m25, m26);
  renderYoyMonthlyTable(m25, m26, targetBulanan, bulan);
  renderYoyKategoriTable(b25, b26);
}
function renderYoyAchievementDonut(actual, target, pct, diff) {
  destroyChart("chartYoyDonut");
  const isOver = target > 0 && actual >= target;
  const nama = compareMode === "2025" ? "Omzet 2025" : "Target";
  const labels = isOver ? [`${nama} Tercapai`, "Surplus"] : ["Tercapai", `Sisa ${nama}`];
  const values = isOver
    ? [target, Math.max(0, actual - target)]
    : [target > 0 ? Math.min(actual, target) : actual, target > 0 ? Math.max(0, target - actual) : 0];
  const colors = isOver ? ["#059669", "#34d399"] : ["#243c82", "#e5e7eb"];

  document.getElementById("yDonutCenterPct").textContent = target > 0 ? pct.toFixed(1) + "%" : "-";
  document.getElementById("yDonutCenterPct").style.color = isOver ? "#059669" : "#111827";
  document.getElementById("yDonutCenterSub").textContent = isOver
    ? `+${formatRpShort(diff)}`
    : target > 0
      ? `Kurang ${formatRpShort(Math.abs(diff))}`
      : "Belum ada data pembanding";

  charts["chartYoyDonut"] = new Chart(document.getElementById("chartYoyDonut").getContext("2d"), {
    type: "doughnut",
    data: {
      labels,
      datasets: [
        {
          data: values[0] === 0 && values[1] === 0 ? [1] : values,
          backgroundColor: values[0] === 0 && values[1] === 0 ? ["#e5e7eb"] : colors,
          borderWidth: 2,
          borderColor: "#ffffff",
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "68%",
      plugins: {
        legend: { position: "bottom", labels: { boxWidth: 11, font: { size: 11.5 } } },
        tooltip: { callbacks: { label: (c) => ` ${c.label}: ${formatRp(c.raw)}` } },
      },
    },
  });
}
function renderYoyMonthlyChart(m25, m26) {
  destroyChart("chartYoyMonthly");
  charts["chartYoyMonthly"] = new Chart(document.getElementById("chartYoyMonthly").getContext("2d"), {
    type: "bar",
    data: {
      labels: MONTH_NAMES,
      datasets: [
        { label: "2025 (Pembanding)", data: m25, backgroundColor: "#94a3b8", borderRadius: 5 },
        { label: "2026 (Aktual)", data: m26, backgroundColor: "#243c82", borderRadius: 5 },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: "top", labels: { boxWidth: 12, font: { size: 12 } } },
        tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${formatRp(c.raw)}` } },
      },
      scales: {
        x: { grid: { display: false } },
        y: { beginAtZero: true, ticks: { callback: (v) => formatRpShort(v) } },
      },
    },
  });
}
function setCompareMode(mode) {
  compareMode = mode;
  renderYoy();
}
function renderYoyMonthlyTable(m25, m26, targetBulanan, selectedBulan) {
  const vs2025 = compareMode === "2025";
  document.getElementById("ySelisihHead").textContent = vs2025 ? "Selisih vs 2025" : "Selisih vs Target";
  document.getElementById("yMonthTableBody").innerHTML = MONTH_NAMES.map((name, i) => {
    const mm = String(i + 1).padStart(2, "0");
    const v25 = m25[i],
      v26 = m26[i],
      tgt = targetBulanan,
      base = vs2025 ? v25 : tgt,
      diff = v26 - base,
      pct = base > 0 ? (v26 / base) * 100 : 0;
    const badge =
      base === 0
        ? '<span class="badge badge-info">-</span>'
        : pct >= 100
          ? '<span class="badge badge-success">Tercapai</span>'
          : '<span class="badge badge-warning">Belum</span>';
    return `<tr style="${selectedBulan === mm ? "background:#eef1f9;font-weight:600;" : ""}"><td><strong>${name}</strong></td><td class="num">${formatRp(v25)}</td><td class="num">${formatRp(tgt)}</td><td class="num">${formatRp(v26)}</td><td class="num" style="color:${diff >= 0 ? "#059669" : "#dc2626"};font-weight:600;">${diff >= 0 ? "+" : ""}${formatRp(diff)}</td><td class="num">${base > 0 ? pct.toFixed(1) + "%" : "-"}</td><td>${badge}</td></tr>`;
  }).join("");
}
function renderYoyKategoriTable(b25, b26) {
  const map = {},
    ensure = (k) => map[k] || (map[k] = { q25: 0, q26: 0, j25: 0, j26: 0, l25: 0, l26: 0 });
  b25.forEach((r) => {
    const m = ensure(r[4]);
    m.q25 += r[5];
    m.j25 += r[6];
    m.l25 += r[8];
  });
  b26.forEach((r) => {
    const m = ensure(r[4]);
    m.q26 += r[5];
    m.j26 += r[6];
    m.l26 += r[8];
  });
  const rows = Object.entries(map).sort((a, b) => b[1].j26 + b[1].j25 - (a[1].j26 + a[1].j25));
  document.getElementById("yKatTableBody").innerHTML = rows.length
    ? rows
        .map(([kat, d]) => {
          const g = d.j25 > 0 ? ((d.j26 - d.j25) / d.j25) * 100 : null;
          return `<tr><td><strong>${escapeHtml(kat)}</strong></td><td class="num">${formatNum(d.q25)}</td><td class="num">${formatNum(d.q26)}</td><td class="num">${formatRp(d.j25)}</td><td class="num">${formatRp(d.j26)}</td><td class="num">${formatRp(d.l25)}</td><td class="num">${formatRp(d.l26)}</td><td class="num" style="color:${g === null ? "#243c82" : g >= 0 ? "#059669" : "#dc2626"};font-weight:600;">${g === null ? "Baru" : (g >= 0 ? "+" : "") + g.toFixed(1) + "%"}</td></tr>`;
        })
        .join("")
    : '<tr><td colspan="8" style="text-align:center; padding:20px; color:#6b7280;">Belum ada data barang terjual.</td></tr>';
}
function setDeltaBadge(id, pct, hasBase) {
  const el = document.getElementById(id);
  if (!hasBase) {
    el.textContent = "-";
    el.className = "badge badge-info";
    return;
  }
  el.textContent = `${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%`;
  el.className = "badge " + (pct >= 0 ? "badge-success" : "badge-danger");
}

// ===== TAB 2: PENJUALAN =====
function getActivePenjualan() {
  const yr = document.getElementById("fTahun").value;
  return allData[yr] && allData[yr].penjualan ? allData[yr].penjualan : [];
}
function initPenjualanDropdowns() {
  const rows = getActivePenjualan();
  const cabangSet = new Set(),
    bayarSet = new Set(),
    statusSet = new Set(),
    userSet = new Set(),
    monthSet = new Set(),
    dates = [];
  rows.forEach((r) => {
    if (r[2]) {
      dates.push(r[2]);
      monthSet.add(r[2].slice(0, 7));
    }
    cabangSet.add(r[0]);
    bayarSet.add(r[4]);
    statusSet.add(r[8]);
    userSet.add(r[9]);
  });
  dates.sort();
  minDate = dates[0] || "";
  maxDate = dates[dates.length - 1] || "";
  document.getElementById("fStart").value = minDate;
  document.getElementById("fEnd").value = maxDate;
  fillSelect("fBulan", Array.from(monthSet).sort(), "Semua Bulan", (ym) => {
    const [y, m] = ym.split("-");
    return MONTH_NAMES[Number(m) - 1] + " " + y;
  });
  fillSelect("fCabang", Array.from(cabangSet).sort(), "Semua Cabang");
  fillSelect("fBayar", Array.from(bayarSet).sort(), "Semua Cara Bayar");
  fillSelect("fStatus", Array.from(statusSet).sort(), "Semua Status");
  fillSelect("fUser", Array.from(userSet).sort(), "Semua User");
}
function resetPenjualanFilter() {
  document.getElementById("fStart").value = minDate;
  document.getElementById("fEnd").value = maxDate;
  ["fBulan", "fCabang", "fBayar", "fStatus", "fUser", "fSearchP"].forEach(
    (id) => (document.getElementById(id).value = ""),
  );
  pPage = 1;
  applyPenjualanFilter();
}
function applyPenjualanFilter() {
  const rows = getActivePenjualan();
  const start = document.getElementById("fStart").value,
    end = document.getElementById("fEnd").value;
  const cabang = document.getElementById("fCabang").value,
    bayar = document.getElementById("fBayar").value;
  const status = document.getElementById("fStatus").value,
    user = document.getElementById("fUser").value;
  const q = document.getElementById("fSearchP").value.trim().toLowerCase();
  filteredPenjualan = rows.filter(
    (r) =>
      (!start || !r[2] || r[2] >= start) &&
      (!end || !r[2] || r[2] <= end) &&
      (!cabang || r[0] === cabang) &&
      (!bayar || r[4] === bayar) &&
      (!status || r[8] === status) &&
      (!user || r[9] === user) &&
      (!q || (r[1] + " " + r[3]).toLowerCase().includes(q)),
  );
  let omzet = 0,
    byr = 0,
    sisa = 0,
    unpaid = 0;
  const days = new Set();
  filteredPenjualan.forEach((r) => {
    omzet += r[5];
    byr += r[6];
    sisa += r[7];
    if (r[7] > 0) unpaid++;
    if (r[2]) days.add(r[2]);
  });
  const n = filteredPenjualan.length;
  document.getElementById("kpiOmzet").textContent = formatRp(omzet);
  document.getElementById("kpiBayarSub").textContent = "Total terbayar: " + formatRp(byr);
  document.getElementById("kpiTrx").textContent = formatNum(n);
  document.getElementById("kpiTrxSub").textContent =
    `Rata-rata: ${days.size ? (n / days.size).toFixed(1) : "0"} trx / hari`;
  document.getElementById("kpiAov").textContent = formatRp(Math.round(n ? omzet / n : 0));
  document.getElementById("kpiSisa").textContent = formatRp(sisa);
  document.getElementById("kpiSisaSub").textContent = `Transaksi bersisa: ${formatNum(unpaid)}`;
  document.getElementById("pFilterInfo").textContent =
    `Menampilkan ${formatNum(n)} dari ${formatNum(rows.length)} transaksi (${document.getElementById("fTahun").value})`;
  renderDonutBayar();
  renderDonutUser();
  renderTrendChart();
  renderPenjualanTable();
}
function setBayarMode(m) {
  bayarMode = m;
  document.getElementById("btnBayarOmzet").classList.toggle("active", m === "omzet");
  document.getElementById("btnBayarCount").classList.toggle("active", m === "count");
  renderDonutBayar();
}
function renderDonutBayar() {
  const m = {};
  filteredPenjualan.forEach((r) => (m[r[4]] = (m[r[4]] || 0) + (bayarMode === "omzet" ? r[5] : 1)));
  const d = topNWithOther(m, 6);
  renderDonutChart("chartDonutBayar", d.labels, d.values, bayarMode === "omzet");
}
function renderDonutUser() {
  const m = {};
  filteredPenjualan.forEach((r) => (m[r[9]] = (m[r[9]] || 0) + r[5]));
  const d = topNWithOther(m, 6);
  renderDonutChart("chartDonutUser", d.labels, d.values, true);
}
function renderTrendChart() {
  const ds = new Set();
  filteredPenjualan.forEach((r) => {
    if (r[2]) ds.add(r[2]);
  });
  const daily = ds.size > 0 && ds.size <= 35,
    map = {};
  filteredPenjualan.forEach((r) => {
    if (!r[2]) return;
    const k = daily ? r[2] : r[2].slice(0, 7);
    map[k] = (map[k] || 0) + r[5];
  });
  const keys = Object.keys(map).sort();
  const labels = keys.map((k) =>
    daily
      ? k.slice(8, 10) + " " + MONTH_NAMES[Number(k.slice(5, 7)) - 1]
      : MONTH_NAMES[Number(k.split("-")[1]) - 1] + " " + k.split("-")[0],
  );
  document.getElementById("trendTitle").textContent = daily ? "Tren Omzet Harian" : "Tren Omzet Bulanan";
  destroyChart("chartTrend");
  charts["chartTrend"] = new Chart(document.getElementById("chartTrend").getContext("2d"), {
    type: "bar",
    data: {
      labels,
      datasets: [
        { data: keys.map((k) => map[k]), backgroundColor: "#243c82", borderRadius: 6, maxBarThickness: 44 },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (c) => " Omzet: " + formatRp(c.raw) } },
      },
      scales: {
        x: { grid: { display: false } },
        y: { beginAtZero: true, ticks: { callback: (v) => formatRpShort(v) } },
      },
    },
  });
}
function changePenjualanPage(d) {
  pPage = Math.min(Math.max(1, Math.ceil(filteredPenjualan.length / PAGE_SIZE)), Math.max(1, pPage + d));
  renderPenjualanTable();
}
function renderPenjualanTable() {
  const total = filteredPenjualan.length,
    maxP = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (pPage > maxP) pPage = maxP;
  const slice = filteredPenjualan.slice((pPage - 1) * PAGE_SIZE, pPage * PAGE_SIZE);
  document.getElementById("pTableCount").textContent = `${formatNum(total)} transaksi`;
  document.getElementById("pPageInfo").textContent = `Halaman ${pPage} / ${maxP}`;
  document.getElementById("pPrev").disabled = pPage <= 1;
  document.getElementById("pNext").disabled = pPage >= maxP;
  document.getElementById("pTableBody").innerHTML = slice.length
    ? slice
        .map(
          (r) =>
            `<tr><td>${escapeHtml(r[2])}</td><td><strong>${escapeHtml(r[1])}</strong></td><td>${escapeHtml(r[0])}</td><td class="wrap-cell">${escapeHtml(r[3])}</td><td><span class="badge badge-info">${escapeHtml(r[4])}</span></td><td class="num">${formatRp(r[5])}</td><td class="num">${formatRp(r[6])}</td><td class="num" style="${r[7] > 0 ? "color:#dc2626;font-weight:600;" : ""}">${formatRp(r[7])}</td><td><span class="badge ${r[8].toLowerCase() === "tutup" ? "badge-success" : "badge-warning"}">${escapeHtml(r[8])}</span></td><td>${escapeHtml(r[9])}</td></tr>`,
        )
        .join("")
    : '<tr><td colspan="10" style="text-align:center; padding:24px; color:#6b7280;">Tidak ada data sesuai filter.</td></tr>';
}

// ===== TAB 3: BARANG =====
function getActiveBarang() {
  const yr = document.getElementById("bTahun").value;
  return allData[yr] && allData[yr].barang ? allData[yr].barang : [];
}
function initBarangDropdowns() {
  const rows = getActiveBarang(),
    k = new Set(),
    s = new Set();
  rows.forEach((r) => {
    k.add(r[4]);
    s.add(r[3]);
  });
  fillSelect("bKategori", Array.from(k).sort(), "Semua Kategori");
  fillSelect("bSatuan", Array.from(s).sort(), "Semua Satuan");
}
function resetBarangFilter() {
  ["bKategori", "bSatuan", "bSearch"].forEach((id) => (document.getElementById(id).value = ""));
  document.getElementById("bSort").value = "total";
  bPage = 1;
  applyBarangFilter();
}
function applyBarangFilter() {
  const rows = getActiveBarang(),
    kat = document.getElementById("bKategori").value,
    sat = document.getElementById("bSatuan").value;
  const sortIdx = { total: 6, qty: 5, laba: 8, margin: 9 }[document.getElementById("bSort").value] || 6;
  const q = document.getElementById("bSearch").value.trim().toLowerCase();
  filteredBarang = rows
    .filter(
      (r) =>
        (!kat || r[4] === kat) &&
        (!sat || r[3] === sat) &&
        (!q || (r[1] + " " + r[2]).toLowerCase().includes(q)),
    )
    .sort((a, b) => b[sortIdx] - a[sortIdx]);
  let qty = 0,
    jual = 0,
    hpp = 0,
    laba = 0;
  filteredBarang.forEach((r) => {
    qty += r[5];
    jual += r[6];
    hpp += r[7];
    laba += r[8];
  });
  document.getElementById("bKpiQty").textContent = formatNum(qty);
  document.getElementById("bKpiSku").textContent = `${formatNum(filteredBarang.length)} jenis barang`;
  document.getElementById("bKpiJual").textContent = formatRp(jual);
  document.getElementById("bKpiHpp").textContent = formatRp(hpp);
  document.getElementById("bKpiLaba").textContent = formatRp(laba);
  document.getElementById("bKpiMargin").textContent =
    `Margin rata-rata: ${jual > 0 ? ((laba / jual) * 100).toFixed(2) : "0.00"}%`;
  document.getElementById("bFilterInfo").textContent =
    `Menampilkan ${formatNum(filteredBarang.length)} dari ${formatNum(rows.length)} produk (${document.getElementById("bTahun").value})`;
  const mj = {},
    ml = {};
  filteredBarang.forEach((r) => {
    mj[r[4]] = (mj[r[4]] || 0) + r[6];
    ml[r[4]] = (ml[r[4]] || 0) + r[8];
  });
  const dj = topNWithOther(mj, 7),
    dl = topNWithOther(ml, 7);
  renderDonutChart("chartDonutKatJual", dj.labels, dj.values, true);
  renderDonutChart("chartDonutKatLaba", dl.labels, dl.values, true);
  renderTopBarangChart();
  renderBarangTable();
}
function setTopMode(m) {
  topMode = m;
  document.getElementById("btnTopTotal").classList.toggle("active", m === "total");
  document.getElementById("btnTopQty").classList.toggle("active", m === "qty");
  document.getElementById("btnTopLaba").classList.toggle("active", m === "laba");
  renderTopBarangChart();
}
function renderTopBarangChart() {
  const idx = { total: 6, qty: 5, laba: 8 }[topMode] || 6,
    isRp = topMode !== "qty";
  const sorted = [...filteredBarang].sort((a, b) => b[idx] - a[idx]).slice(0, 10);
  destroyChart("chartTopBarang");
  charts["chartTopBarang"] = new Chart(document.getElementById("chartTopBarang").getContext("2d"), {
    type: "bar",
    data: {
      labels: sorted.map((r) => (r[2].length > 34 ? r[2].slice(0, 34) + "..." : r[2])),
      datasets: [
        {
          data: sorted.map((r) => r[idx]),
          backgroundColor: topMode === "laba" ? "#10b981" : topMode === "qty" ? "#8b5cf6" : "#243c82",
          borderRadius: 5,
        },
      ],
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: (i) => sorted[i[0].dataIndex][2],
            label: (c) => " " + (isRp ? formatRp(c.raw) : formatNum(c.raw) + " pcs"),
          },
        },
      },
      scales: {
        x: { beginAtZero: true, ticks: { callback: (v) => (isRp ? formatRpShort(v) : formatNum(v)) } },
        y: { grid: { display: false } },
      },
    },
  });
}
function changeBarangPage(d) {
  bPage = Math.min(Math.max(1, Math.ceil(filteredBarang.length / PAGE_SIZE)), Math.max(1, bPage + d));
  renderBarangTable();
}
function renderBarangTable() {
  const total = filteredBarang.length,
    maxP = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (bPage > maxP) bPage = maxP;
  const startIdx = (bPage - 1) * PAGE_SIZE,
    slice = filteredBarang.slice(startIdx, startIdx + PAGE_SIZE);
  document.getElementById("bTableCount").textContent = `${formatNum(total)} produk`;
  document.getElementById("bPageInfo").textContent = `Halaman ${bPage} / ${maxP}`;
  document.getElementById("bPrev").disabled = bPage <= 1;
  document.getElementById("bNext").disabled = bPage >= maxP;
  document.getElementById("bTableBody").innerHTML = slice.length
    ? slice
        .map(
          (r, i) =>
            `<tr><td>${startIdx + i + 1}</td><td style="font-family:monospace;font-size:12px;">${escapeHtml(r[1])}</td><td class="wrap-cell"><strong>${escapeHtml(r[2])}</strong></td><td><span class="badge badge-info">${escapeHtml(r[4])}</span></td><td>${escapeHtml(r[3])}</td><td class="num">${formatNum(r[5])}</td><td class="num">${formatRp(r[6])}</td><td class="num">${formatRp(r[7])}</td><td class="num" style="color:${r[8] >= 0 ? "#059669" : "#dc2626"};font-weight:600;">${formatRp(r[8])}</td><td class="num">${Number(r[9]).toFixed(1)}%</td></tr>`,
        )
        .join("")
    : '<tr><td colspan="10" style="text-align:center; padding:24px; color:#6b7280;">Tidak ada produk sesuai filter.</td></tr>';
}

// ===== HELPERS =====
function renderDonutChart(id, labels, values, isCurrency) {
  destroyChart(id);
  const total = values.reduce((a, b) => a + b, 0);
  charts[id] = new Chart(document.getElementById(id).getContext("2d"), {
    type: "doughnut",
    data: {
      labels: labels.length ? labels : ["Tidak ada data"],
      datasets: [
        {
          data: values.length ? values : [1],
          backgroundColor: values.length ? PALETTE.slice(0, labels.length) : ["#e5e7eb"],
          borderWidth: 2,
          borderColor: "#ffffff",
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "58%",
      plugins: {
        legend: {
          position: "right",
          labels: {
            boxWidth: 11,
            font: { size: 11.5 },
            generateLabels(ch) {
              if (!values.length) return [];
              return ch.data.labels.map((l, i) => ({
                text: `${l.length > 18 ? l.slice(0, 18) + "..." : l} (${total > 0 ? ((ch.data.datasets[0].data[i] / total) * 100).toFixed(1) : "0.0"}%)`,
                fillStyle: ch.data.datasets[0].backgroundColor[i],
                strokeStyle: "#fff",
                lineWidth: 1,
                hidden: !ch.getDataVisibility(i),
                index: i,
              }));
            },
          },
        },
        tooltip: {
          enabled: values.length > 0,
          callbacks: {
            label: (c) =>
              ` ${c.label}: ${isCurrency ? formatRp(c.raw) : formatNum(c.raw) + " trx"} (${total > 0 ? ((c.raw / total) * 100).toFixed(1) : "0.0"}%)`,
          },
        },
      },
    },
  });
}
function topNWithOther(map, n) {
  const e = Object.entries(map).sort((a, b) => b[1] - a[1]);
  if (e.length <= n) return { labels: e.map((x) => x[0]), values: e.map((x) => x[1]) };
  const t = e.slice(0, n),
    o = e.slice(n).reduce((s, x) => s + x[1], 0);
  if (o > 0) t.push(["Lainnya", o]);
  return { labels: t.map((x) => x[0]), values: t.map((x) => x[1]) };
}
function destroyChart(id) {
  if (charts[id]) {
    charts[id].destroy();
    delete charts[id];
  }
}
function fillSelect(id, items, def, fn) {
  const el = document.getElementById(id),
    cur = el.value;
  el.innerHTML =
    `<option value="">${def}</option>` +
    items.map((v) => `<option value="${escapeHtml(v)}">${escapeHtml(fn ? fn(v) : v)}</option>`).join("");
  if (items.includes(cur)) el.value = cur;
}
function formatRp(n) {
  const num = Number(n) || 0;
  return (num < 0 ? "-" : "") + "Rp " + Math.round(Math.abs(num)).toLocaleString("id-ID");
}
function formatRpShort(n) {
  const abs = Math.abs(n);
  if (abs >= 1e9) return (n / 1e9).toFixed(1) + " M";
  if (abs >= 1e6) return (n / 1e6).toFixed(1) + " jt";
  if (abs >= 1e3) return (n / 1e3).toFixed(0) + " rb";
  return String(n);
}
function formatNum(n) {
  return (Number(n) || 0).toLocaleString("id-ID");
}
function escapeHtml(s) {
  return String(s || "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
}
