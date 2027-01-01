// ===== MENU KLINIK =====
// Baris: [saleId, tanggal, item, qty, total, dokter, pembayaran]
let klinikData = null;
let klinikFor = null;

// kategori ditebak dari nama item (di sheet tidak ada kolom kategori). Urutan berpengaruh.
const KATEGORI_KLINIK = [
  ["Vaksin", /vaksin|felocell|nobivac|eurican|rabisin|defensor|vanguard/i],
  ["Lab & Tes", /test ?kit|rapid test|combo test|hematologi|swab|trichogram|collecting blood|usg|rontgen|x-ray|kimia darah/i],
  ["Konsultasi & Visit", /konsultasi|pemeriksaan|visit dokter|house call/i],
  ["Rawat Inap", /rawat inap/i],
  ["Penitipan", /penitipan/i],
  ["Tindakan & Injeksi", /injeksi|^inj |infus|kastrasi|steril|operasi|bedah|scaling|anestesi|pemasangan|nebul|grooming|bandage/i],
  ["Admin & Lainnya", /administrasi|delivery|tebus obat|collar/i],
  ["Pakan", /recovery \d|vet wet|royal canin|^rc |^nb /i],
];
const kategoriKlinik = (item) => (KATEGORI_KLINIK.find((k) => k[1].test(item)) || ["Obat & Vitamin"])[0];
const WARNA = ["#243c82", "#b50404", "#d97706", "#059669", "#4b63a8", "#e06666", "#8fa0cf", "#7c3aed", "#64748b"];

function openKlinik() {
  if (klinikData && klinikFor === allData) return renderKlinik();
  const info = document.getElementById("kInfo");
  info.textContent = "Memuat data klinik...";
  const owner = allData;
  google.script.run
    .withSuccessHandler((res) => {
      klinikData = res;
      klinikFor = owner;
      renderKlinik();
    })
    .withFailureHandler((err) => (info.textContent = err.message))
    .getKlinikData(sessionToken);
}

function renderKlinik() {
  const el = (id) => document.getElementById(id);
  const bulan = el("kBulan").value;
  const pick = (y) => klinikData[y].filter((r) => !bulan || r[1].slice(5, 7) === bulan);
  const now = pick("2026"), prev = pick("2025");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const angka = (v) => Math.round(v).toLocaleString("id-ID");
  const growth = (a, b) => (b ? `${a >= b ? "+" : ""}${(((a - b) / b) * 100).toFixed(1)}%` : "-");

  const sum = (rows) => rows.reduce((s, r) => s + r[4], 0);
  const visits = (rows) => new Set(rows.map((r) => r[0])).size;
  const group = (rows, key) => {
    const m = {};
    rows.forEach((r) => (m[key(r)] = (m[key(r)] || 0) + r[4]));
    return m;
  };

  const a = sum(now), b = sum(prev), va = visits(now), vb = visits(prev);
  const unpaid = sum(now.filter((r) => r[6] !== "Paid"));
  const table = (id, head, body) => {
    el(id).innerHTML =
      "<thead><tr>" + head.map((h, i) => `<th class="${i ? "num" : ""}">${h}</th>`).join("") + "</tr></thead><tbody>" +
      body.map((row) => "<tr>" + row.map((c, i) => `<td class="${i ? "num" : ""}">${c}</td>`).join("") + "</tr>").join("") +
      "</tbody>";
  };
  table("kRingkas", ["Ringkasan", "2025", "2026", "Growth"], [
    ["Omzet", formatRp(b), formatRp(a), growth(a, b)],
    ["Kunjungan (invoice)", angka(vb), angka(va), growth(va, vb)],
    ["Rata-rata per kunjungan", formatRp(Math.round(vb ? b / vb : 0)), formatRp(Math.round(va ? a / va : 0)), growth(va ? a / va : 0, vb ? b / vb : 0)],
  ]);
  el("kInfo").textContent = `Belum dibayar 2026: ${formatRp(unpaid)} (sudah termasuk di omzet).`;

  const draw = (id, config) => {
    if (charts[id]) charts[id].destroy();
    config.options = { responsive: true, maintainAspectRatio: false, ...config.options };
    charts[id] = new Chart(el(id), config);
  };

  const perBulan = (y) => {
    const t = Array(12).fill(0);
    klinikData[y].forEach((r) => r[1] && (t[Number(r[1].slice(5, 7)) - 1] += r[4]));
    return t;
  };
  draw("kcBulan", {
    type: "bar",
    data: {
      labels: MONTH_NAMES,
      datasets: [
        { label: "2025", data: perBulan("2025"), backgroundColor: "#8fa0cf" },
        { label: "2026", data: perBulan("2026"), backgroundColor: "#243c82" },
      ],
    },
  });

  const donut = (id, map) => {
    const e = Object.entries(map).sort((x, y) => y[1] - x[1]);
    const total = e.reduce((s, x) => s + x[1], 0) || 1;
    draw(id, {
      type: "doughnut",
      data: {
        labels: e.map(([k, v]) => `${k} (${((v / total) * 100).toFixed(1)}%)`),
        datasets: [{
          data: e.map((x) => x[1]),
          // warna tiap kategori tetap sama di donat 2025 dan 2026
          backgroundColor: e.map(([k], i) => {
            const n = [...KATEGORI_KLINIK.map((c) => c[0]), "Obat & Vitamin"].indexOf(k);
            return WARNA[n < 0 ? i : n];
          }),
        }],
      },
      options: { plugins: { legend: { position: "bottom" } } },
    });
  };
  const kat = (r) => kategoriKlinik(r[2]);
  const ka = group(now, kat), kb = group(prev, kat);
  donut("kcKat26", ka);
  donut("kcKat25", kb);
  donut("kcDokter", group(now, (r) => r[5]));
  donut("kcBayar", group(now, (r) => r[6]));

  table("kKategori", ["Kategori", "Omzet 2025", "Omzet 2026", "Growth"],
    Object.keys({ ...kb, ...ka })
      .sort((x, y) => (ka[y] || 0) - (ka[x] || 0))
      .map((k) => [k, formatRp(kb[k] || 0), formatRp(ka[k] || 0), growth(ka[k] || 0, kb[k] || 0)]),
  );

  const ia = group(now, (r) => r[2]), ib = group(prev, (r) => r[2]);
  table("kItem", ["10 Item Teratas 2026", "Omzet 2025", "Omzet 2026", "Growth"],
    Object.keys(ia)
      .sort((x, y) => ia[y] - ia[x])
      .slice(0, 10)
      .map((k) => [esc(k.length > 55 ? k.slice(0, 55) + "…" : k), formatRp(ib[k] || 0), formatRp(ia[k]), growth(ia[k], ib[k] || 0)]),
  );
}
