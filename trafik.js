// ===== MENU TRAFIK =====
// 1 baris penjualan = 1 transaksi (faktur). Rata-rata = jumlah / banyaknya hari tsb di kalender.
const HARI = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];

function renderTrafik() {
  const el = (id) => document.getElementById(id);
  const all = (allData[el("tTahun").value].penjualan || []).filter((r) => r[2]);

  const cabang = el("tCabang").value;
  const list = [...new Set(all.map((r) => r[0]))].sort();
  el("tCabang").innerHTML = '<option value="">Semua Cabang</option>';
  list.forEach((c) => el("tCabang").add(new Option(c, c)));
  el("tCabang").value = list.includes(cabang) ? cabang : "";

  const bulan = el("tBulan").value;
  const rows = all.filter(
    (r) => (!el("tCabang").value || r[0] === el("tCabang").value) && (!bulan || r[2].slice(5, 7) === bulan),
  );
  if (!rows.length) {
    el("tSummary").textContent = "Belum ada transaksi untuk filter ini.";
    el("tHari").innerHTML = el("tHeat").innerHTML = "";
    ["tcHari", "tcPorsi", "tcMinggu", "tcTren"].forEach((id) => {
      if (charts[id]) charts[id].destroy();
      charts[id] = null;
    });
    return;
  }

  // indeks hari: 0 = Senin. Minggu ke-1 = tgl 1-7, ke-2 = tgl 8-14, dst.
  const dayIdx = (d) => (d.getUTCDay() + 6) % 7;
  const weekIdx = (d) => Math.floor((d.getUTCDate() - 1) / 7);
  const grid = () => Array.from({ length: 5 }, () => Array(7).fill(0));
  const trx = grid(), omzet = grid(), hariKalender = grid();

  rows.forEach((r) => {
    const d = new Date(r[2] + "T00:00:00Z");
    trx[weekIdx(d)][dayIdx(d)] += 1;
    omzet[weekIdx(d)][dayIdx(d)] += r[5];
  });

  // hitung hari kalender dalam rentang data, supaya perbandingan antar hari adil
  const dates = all.map((r) => r[2]).sort();
  const end = new Date(dates[dates.length - 1] + "T00:00:00Z");
  for (let d = new Date(dates[0] + "T00:00:00Z"); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    if (!bulan || d.toISOString().slice(5, 7) === bulan) hariKalender[weekIdx(d)][dayIdx(d)] += 1;
  }

  const sumCol = (g, i) => g.reduce((s, w) => s + w[i], 0);
  const days = HARI.map((nama, i) => {
    const n = sumCol(hariKalender, i);
    return { nama, total: sumCol(trx, i), avg: n ? sumCol(trx, i) / n : 0, omzet: n ? sumCol(omzet, i) / n : 0 };
  });
  const sorted = [...days].sort((a, b) => b.avg - a.avg);
  const max = sorted[0].avg || 1;
  const f = (v) => v.toLocaleString("id-ID", { maximumFractionDigits: 1 });

  el("tSummary").innerHTML =
    `Paling ramai: <b>${sorted[0].nama}</b> (rata-rata ${f(sorted[0].avg)} transaksi/hari). ` +
    `Paling sepi: <b>${sorted[6].nama}</b> (${f(sorted[6].avg)}). Total ${f(rows.length)} transaksi.`;

  el("tHari").innerHTML =
    "<thead><tr><th>Hari</th><th>Rata-rata transaksi / hari</th><th class='num'>Total transaksi</th><th class='num'>Rata-rata omzet / hari</th></tr></thead><tbody>" +
    days
      .map(
        (d) =>
          `<tr><td><b>${d.nama}</b></td><td><div class="t-bar"><i style="width:${(d.avg / max) * 60}%"></i>${f(d.avg)}</div></td>` +
          `<td class="num">${f(d.total)}</td><td class="num">${formatRp(Math.round(d.omzet))}</td></tr>`,
      )
      .join("") +
    "</tbody>";

  const avg = trx.map((w, wi) => w.map((v, i) => (hariKalender[wi][i] ? v / hariKalender[wi][i] : null)));
  const top = Math.max(...avg.flat().map((v) => v || 0)) || 1;
  el("tHeat").innerHTML =
    "<thead><tr><th>Minggu ke</th>" + HARI.map((h) => `<th class="num">${h}</th>`).join("") + "</tr></thead><tbody>" +
    avg
      .map(
        (w, wi) =>
          `<tr><td><b>${wi + 1}</b> (tgl ${wi * 7 + 1}-${wi === 4 ? 31 : wi * 7 + 7})</td>` +
          w
            .map((v) => {
              if (v === null) return '<td class="num">-</td>';
              const a = v / top;
              return `<td class="num" style="background:rgba(181,4,4,${a.toFixed(2)});color:${a > 0.55 ? "#fff" : "inherit"}">${f(v)}</td>`;
            })
            .join("") +
          "</tr>",
      )
      .join("") +
    "</tbody>";

  // ----- diagram -----
  const draw = (id, config) => {
    if (charts[id]) charts[id].destroy();
    config.options = { responsive: true, maintainAspectRatio: false, ...config.options };
    charts[id] = new Chart(el(id), config);
  };
  const navy = "#243c82", merah = "#b50404";

  draw("tcHari", {
    data: {
      labels: HARI,
      datasets: [
        { type: "bar", order: 1, label: "Transaksi / hari", data: days.map((d) => +d.avg.toFixed(1)), backgroundColor: days.map((d) => (d.nama === sorted[0].nama ? merah : navy)), yAxisID: "y" },
        { type: "line", order: 0, label: "Omzet / hari (Rp)", data: days.map((d) => Math.round(d.omzet)), borderColor: "#d97706", backgroundColor: "#d97706", yAxisID: "y1" },
      ],
    },
    options: { scales: { y: { beginAtZero: true }, y1: { beginAtZero: true, position: "right", grid: { drawOnChartArea: false } } } },
  });

  const totalOmzet = days.reduce((s, d) => s + d.omzet, 0) || 1;
  draw("tcPorsi", {
    type: "doughnut",
    data: {
      labels: days.map((d) => `${d.nama} (${f((d.omzet / totalOmzet) * 100)}%)`),
      datasets: [{ label: "Rata-rata omzet / hari (Rp)", data: days.map((d) => Math.round(d.omzet)), backgroundColor: ["#243c82", "#4b63a8", "#8fa0cf", "#d97706", "#059669", "#b50404", "#e06666"] }],
    },
    options: { plugins: { legend: { position: "right" } } },
  });

  const minggu = trx.map((w, i) => {
    const n = hariKalender[i].reduce((a, b) => a + b, 0);
    return n ? +(w.reduce((a, b) => a + b, 0) / n).toFixed(1) : 0;
  });
  draw("tcMinggu", {
    type: "bar",
    data: { labels: minggu.map((_, i) => `Minggu ${i + 1}`), datasets: [{ label: "Transaksi / hari", data: minggu, backgroundColor: navy }] },
    options: { scales: { y: { beginAtZero: true } } },
  });

  // semua bulan: total per bulan. satu bulan: jumlah per tanggal.
  const tren = Array(bulan ? 31 : 12).fill(0);
  rows.forEach((r) => (tren[Number(bulan ? r[2].slice(8, 10) : r[2].slice(5, 7)) - 1] += 1));
  el("tcTrenTitle").textContent = bulan ? "Transaksi per Tanggal" : "Transaksi per Bulan";
  draw("tcTren", {
    type: "line",
    data: {
      labels: tren.map((_, i) => (bulan ? i + 1 : MONTH_NAMES[i])),
      datasets: [{ label: "Jumlah transaksi", data: tren, borderColor: merah, backgroundColor: "rgba(181,4,4,0.08)", fill: true, tension: 0.3 }],
    },
    options: { scales: { y: { beginAtZero: true } } },
  });
}
