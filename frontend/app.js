/**
 * 🧪 Bottle Balloon Simulation - FINAL WORKING VERSION
 * Canvas: 520×600 | Koordinat: (0,0) kiri-atas, Y+ ke bawah
 * 
 * Perbaikan:
 * - Outline botol dipertebal dan digambar dengan kurva yang presisi.
 * - Urutan gambar: air, lalu botol (agar garis botol di atas air).
 * - Garis permukaan air ditambahkan.
 * - Partikel jatuh dengan gravitasi.
 */

console.log('🚀 main.js loaded - READY');

// Tambahkan di bagian paling atas file, setelah console.log
if (!CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function(x, y, w, h, r) {
    if (w < 2 * r) r = w / 2;
    if (h < 2 * r) r = h / 2;
    this.beginPath();
    this.moveTo(x + r, y);
    this.arcTo(x + w, y, x + w, y + h, r);
    this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r);
    this.arcTo(x, y, x + w, y, r);
    this.closePath();
    return this;
  };
}

// ===== GLOBAL STATE =====
const AppState = {
  running: false,
  paused: false,
  lastTime: 0,
  animationId: null,
  elapsedTime: 0,
  dataLogInterval: 0.5,
  lastLogTime: 0,
  pressure: 1.5,
  P0: 1.5,
  waterHeight: 0.20,    // meter
  H0: 0.20,             // meter (initial)
  rho: 1000,
  mu: 0.001,
  A_hole: 1.96e-5,
  balloonScale: 1,
  dataLog: [],
  particles: [],
  fluids: {
    water: { rho: 1000, mu: 0.001, color: '#3b82f6', name: 'Water' },
    oil:   { rho: 850,  mu: 0.05,  color: '#f59e0b', name: 'Oil' },
    honey: { rho: 1400, mu: 2.0,   color: '#a855f7', name: 'Honey' }
  },
  // ✅ KOORDINAT SESUAI CANVAS 520×600
  bottle: { 
    cx: 260,           // tengah horizontal
    baseY: 520,        // dasar botol (y=520 dari atas)
    maxWaterPx: 280,   // tinggi area air dalam pixel
    holeY: 380,         // posisi Y lubang
    pipeLength: 35  // ✅ TAMBAHKAN: panjang pipa dalam pixel
  }
};

// ===== DOM ELEMENTS =====
const DOM = {
  canvas: null, ctx: null,
  btnStart: null, btnPause: null, btnStop: null, btnExport: null,
  statusBadge: null, debugPanel: null, debugContent: null,
  dataBody: null, dataCount: null
};

// ===== CHARTS =====
const Charts = { pressure: null, height: null, flow: null };

// ===== DEBUG =====
function debug(message, type = 'info') {
  console.log(`[🧪 ${type.toUpperCase()}]`, message);
  if (type === 'error' && DOM.debugPanel) {
    DOM.debugPanel.classList.add('show');
    DOM.debugContent.textContent = message;
    updateStatus('❌ Error', 'error');
  }
}

function updateStatus(text, type = 'ready') {
  if (!DOM.statusBadge) return;
  const icons = { ready: '🟡', running: '🟢', paused: '🟠', stopped: '🔴', error: '❌' };
  DOM.statusBadge.textContent = `${icons[type] || '🟡'} ${text}`;
}

// ===== CHARTS =====
// ===== CHARTS =====
function createChart(elementId, label, yAxisLabel, color, unit = '') {
  try {
    const el = document.getElementById(elementId);
    if (!el) throw new Error(`Canvas #${elementId} not found`);
    if (typeof Chart === 'undefined') throw new Error('Chart.js not loaded');
    
    return new Chart(el.getContext('2d'), {
      type: 'line',
      data: {
        labels: [],
        datasets: [{
          label: label,
          data: [],
          borderColor: color,
          backgroundColor: color + '22',
          tension: 0.4,
          pointRadius: 0,
          borderWidth: 2,
          fill: true
        }]
      },
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: false,
        plugins: { 
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: function(context) {
                return `${context.dataset.label}: ${context.parsed.y}${unit}`;
              }
            }
          }
        },
        scales: {
          x: {
            display: true,  // ✅ Tampilkan sumbu X
            title: {
              display: true,
              text: 'Waktu (s)',  // ✅ Label sumbu X
              font: { size: 10, weight: 'bold' },
              color: '#64748b'
            },
            grid: { color: 'rgba(0,0,0,0.05)' },
            ticks: { 
              font: { size: 9 },
              color: '#94a3b8',
              maxTicksLimit: 5  // Batasi jumlah label agar tidak penuh
            }
          },
          y: {
            beginAtZero: true,
            title: {
              display: true,
              text: yAxisLabel,  // ✅ Label sumbu Y (dinamis)
              font: { size: 10, weight: 'bold' },
              color: '#64748b'
            },
            grid: { color: 'rgba(0,0,0,0.05)' },
            ticks: { 
              font: { size: 9 },
              color: '#94a3b8'
            }
          }
        }
      }
    });
  } catch (e) {
    debug(`Chart error: ${e.message}`, 'error');
    return null;
  }
}

function initCharts() {
  Object.values(Charts).forEach(c => c?.destroy());
  
  if (typeof Chart === 'undefined') {
    debug('Chart.js tidak dimuat!', 'error');
    return false;
  }
  
  // ✅ Format: elementId, label, yAxisLabel, color, unit
  Charts.pressure = createChart('chartPressure', 'Pressure', 'Pressure (atm)', '#ef4444', ' atm');
  Charts.height   = createChart('chartHeight', 'Height', 'Height (cm)', '#3b82f6', ' cm');
  Charts.flow     = createChart('chartFlow', 'Flow Rate', 'Flow Rate (mL/s)', '#22c55e', ' mL/s');
  
  return true;
}

function updateChart(chart, value) {
  if (!chart) return;
  
  // ✅ Tambahkan timestamp untuk sumbu X
  const timeLabel = AppState.elapsedTime.toFixed(1) + 's';
  chart.data.labels.push(timeLabel);
  chart.data.datasets[0].data.push(value);
  
  // Batasi data maksimal 80 titik agar grafik tidak penuh
  if (chart.data.labels.length > 80) {
    chart.data.labels.shift();
    chart.data.datasets[0].data.shift();
  }
  
  // ✅ Auto-scroll sumbu X ke kanan (opsional, agar selalu lihat data terbaru)
  // chart.update('none');
  
  // ✅ Alternatif: update dengan mode 'quiet' agar lebih smooth
  chart.update('none');
}

// ===== DATA LOGGING =====
function logData() {
  const g = 9.81;
  const Pextra = Math.max((AppState.pressure - 1) * 101325, 0);
  const vIdeal = Math.sqrt(2 * (Pextra / AppState.rho + g * AppState.waterHeight));
  const v = vIdeal / (1 + 15 * AppState.mu);
  const Q = AppState.A_hole * v;
  
  const record = {
    time: AppState.elapsedTime.toFixed(2),
    pressure: AppState.pressure.toFixed(3),
    height: (AppState.waterHeight * 100).toFixed(2),
    flow: (Q * 1e6).toFixed(1)
  };
  
  AppState.dataLog.push(record);
  
  const row = document.createElement('tr');
  row.innerHTML = `<td>${record.time}</td><td>${record.pressure}</td><td>${record.height}</td><td>${record.flow}</td>`;
  
  if (DOM.dataBody.children[0]?.classList.contains('no-data')) {
    DOM.dataBody.innerHTML = '';
  }
  DOM.dataBody.insertBefore(row, DOM.dataBody.firstChild);
  
  while (DOM.dataBody.children.length > 100) {
    DOM.dataBody.removeChild(DOM.dataBody.lastChild);
  }
  DOM.dataCount.textContent = AppState.dataLog.length;
}

// ===== PHYSICS =====
function bottleRadius(yNorm) {
  // yNorm: 0 = dasar area air (y=520, lebar), 1 = puncak area air (y=240, sempit)
  // Canvas mapping: y = 520 - yNorm * 280
  
  if (yNorm < 0.05) return 55;                    // Dasar botol: radius ~55
  if (yNorm < 0.60) return 52;                    // Badan botol: radius ~52 (lebar)
  if (yNorm < 0.85) {
    // Transisi badan → leher: radius 52 → 20
    return 52 - ((yNorm - 0.60) / 0.25) * 32;
  }
  return 20;                                      // Leher botol: radius ~20
}

function getHolePosition() {
  const holeNorm = (AppState.bottle.baseY - AppState.bottle.holeY) / AppState.bottle.maxWaterPx;
  const radius = bottleRadius(holeNorm);
  return {
    x: AppState.bottle.cx + radius,  // sisi KANAN botol
    y: AppState.bottle.holeY,
    radius: radius
  };
}

class Particle {
  constructor(x, y, vx, vy, color) {
    this.x = x; this.y = y;
    this.vx = vx; this.vy = vy;
    this.color = color;
    this.life = 1;
    this.size = 2 + Math.random() * 1.5;
  }
  
  update(dt) {
    // ✅ Gravitasi: tarik ke BAWAH (y+ di canvas)
    this.vy += 9.81 * dt * 30;  // gravitasi visual
    
    // ✅ Drag: perlambat sesuai viskositas fluida
    const drag = Math.exp(-AppState.mu * 3 * dt);
    this.vx *= drag;  // tetap ada, meski vx=0 (untuk konsistensi)
    this.vy *= drag;
    
    // ✅ Update posisi
    this.x += this.vx * dt * 60;  // vx=0 → x tetap (hanya spread awal)
    this.y += this.vy * dt * 60;  // vy meningkat → y bertambah (jatuh)
    
    // ✅ Kurangi nyawa partikel
    this.life -= dt * (0.5 + AppState.mu * 0.4);
  }
  
  draw() {
    DOM.ctx.globalAlpha = Math.max(0, this.life);
    DOM.ctx.beginPath();
    DOM.ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
    DOM.ctx.fillStyle = this.color;
    DOM.ctx.fill();
    DOM.ctx.globalAlpha = 1;
  }
}

function updatePhysics(dt) {
  if (!AppState.running || AppState.paused) return;
  
  AppState.elapsedTime += dt;
  
  const g = 9.81;
  const Pextra = Math.max((AppState.pressure - 1) * 101325, 0);
  const vIdeal = Math.sqrt(2 * (Pextra / AppState.rho + g * AppState.waterHeight));
  const v = vIdeal / (1 + 15 * AppState.mu);
  const Q = AppState.A_hole * v;
  
  const bottleArea = 0.008;
  AppState.waterHeight = Math.max(0, AppState.waterHeight - (Q * dt) / bottleArea);
  
  const ratio = AppState.waterHeight / AppState.H0;
  AppState.pressure = 1 + (AppState.P0 - 1) * Math.pow(Math.max(ratio, 0.01), 1.4);
  AppState.balloonScale = 0.5 + 0.65 * Math.sqrt(Math.max(ratio, 0.01));
  
  // ✅ PARTIKEL: spawn dari lubang, gerak ke KANAN, jatuh ke BAWAH
  // ✅ PARTIKEL: spawn dari UJUNG PIPA, langsung jatuh ke BAWAH
 if (AppState.waterHeight > 0.008 && v > 0.2) {
  const fluidSelect = document.getElementById('fluid');
  const fluid = AppState.fluids[fluidSelect?.value] || AppState.fluids.water;
  const count = Math.min(10, Math.floor(v * 2) + 1);
  const hole = getHolePosition();
  
  // 🎯 Posisi ujung pipa (SEKARANG LEBIH JAUH)
  const pipeEndX = hole.x + AppState.bottle.pipeLength;  // ✅ gunakan pipeLength
  const pipeEndY = hole.y;
  
  for (let i = 0; i < count; i++) {
    AppState.particles.push(new Particle(
      pipeEndX + (Math.random() - 0.5) * 4,  // spread kecil horizontal
      pipeEndY + (Math.random() - 0.5) * 2,  // spread kecil vertikal
      0,                                      // vx = 0: jatuh lurus
      1 + Math.random() * 2,                 // vy awal kecil
      fluid.color
    ));
  }
 }
  
  updateChart(Charts.pressure, AppState.pressure.toFixed(2));
  updateChart(Charts.height, (AppState.waterHeight * 100).toFixed(1));
  updateChart(Charts.flow, (Q * 1e6).toFixed(0));
  
  if (AppState.elapsedTime - AppState.lastLogTime >= AppState.dataLogInterval) {
    logData();
    AppState.lastLogTime = AppState.elapsedTime;
  }
  
  if (AppState.waterHeight < 0.003 && AppState.pressure < 1.03) {
    stop();
    updateStatus('✅ Finished', 'stopped');
  }
}

function drawWater(color) {
  if (AppState.H0 < 0.01 || AppState.waterHeight < 0.01) return;
  
  const ratio = Math.max(0, Math.min(AppState.waterHeight / AppState.H0, 1));
  const hPx = ratio * AppState.bottle.maxWaterPx;
  if (hPx < 2) return;
  
  const { cx, baseY, maxWaterPx } = AppState.bottle;
  
  DOM.ctx.fillStyle = color + 'cc';
  DOM.ctx.beginPath();
  
  // ✅ SISI KIRI: dari dasar (dy=0) ke permukaan (dy=hPx)
  for (let dy = 0; dy <= hPx; dy += 2) {
    // 🔧 FIX: yNorm = dy / maxWaterPx (0=bottom, 1=top)
    const yNorm = dy / maxWaterPx;
    const r = bottleRadius(yNorm);
    const yCanvas = baseY - dy;
    
    if (dy === 0) {
      DOM.ctx.moveTo(cx - r, yCanvas);
    } else {
      DOM.ctx.lineTo(cx - r, yCanvas);
    }
  }
  
  // ✅ SISI KANAN: dari permukaan kembali ke dasar
  for (let dy = hPx; dy >= 0; dy -= 2) {
    const yNorm = dy / maxWaterPx;  // 🔧 FIX: sama, tidak di-invert
    const r = bottleRadius(yNorm);
    const yCanvas = baseY - dy;
    DOM.ctx.lineTo(cx + r, yCanvas);
  }
  
  // Tambahkan di dalam drawWater(), sebelum fill():
  const gradient = DOM.ctx.createLinearGradient(cx, baseY - hPx, cx, baseY);
  gradient.addColorStop(0, color + '88');  // atas: lebih transparan
  gradient.addColorStop(1, color + 'cc');  // bawah: lebih pekat
  DOM.ctx.fillStyle = gradient;

  DOM.ctx.closePath();
  DOM.ctx.fill();
  
  // ✅ GARIS PERMUKAAN AIR
  const surfaceYNorm = ratio;  // 🔧 FIX: gunakan ratio langsung
  const topRadius = bottleRadius(surfaceYNorm);
  const topY = baseY - hPx;
  
  DOM.ctx.strokeStyle = color + 'ee';
  DOM.ctx.lineWidth = 2;
  DOM.ctx.beginPath();
  DOM.ctx.moveTo(cx - topRadius, topY);
  DOM.ctx.lineTo(cx + topRadius, topY);
  DOM.ctx.stroke();
}

function drawBottle() {
  const cx = AppState.bottle.cx;
  const baseY = AppState.bottle.baseY;
  const neckTopY = 240;    // puncak leher
  const neckBottomY = 290; // dasar leher
  const bodyTopY = 290;    // awal badan botol
  const bodyBottomY = baseY; // dasar botol
  
  DOM.ctx.save();
  DOM.ctx.strokeStyle = '#1e293b';
  DOM.ctx.lineWidth = 3.5;
  DOM.ctx.lineJoin = 'round';
  DOM.ctx.lineCap = 'round';
  
  // 🎨 Gambar outline botol MENGGUNAKAN bottleRadius() agar sinkron dengan air
  DOM.ctx.beginPath();
  
  // === BAGIAN LEHER (fixed radius = 20px) ===
  // Kiri atas leher
  DOM.ctx.moveTo(cx - 20, neckTopY);
  DOM.ctx.lineTo(cx - 20, neckBottomY);
  
  // === BAGIAN BADAN BOTOL: kiri, dari leher ke dasar ===
  // Sampling setiap 4px untuk kurva halus
  for (let y = neckBottomY; y <= bodyBottomY; y += 4) {
    // Konversi y canvas ke yNorm (0=bottom, 1=top of water area)
    const dy = bodyBottomY - y;  // jarak dari dasar
    const yNorm = Math.min(dy / AppState.bottle.maxWaterPx, 1);
    
    // Gunakan bottleRadius() untuk konsistensi dengan air
    const r = bottleRadius(yNorm);
    DOM.ctx.lineTo(cx - r, y);
  }
  
  // === DASAR BOTOL: kurva melengkung ===
  const baseRadius = bottleRadius(0); // radius di dasar
  DOM.ctx.quadraticCurveTo(cx, baseY + 12, cx + baseRadius, baseY);
  
  // === BAGIAN BADAN BOTOL: kanan, dari dasar ke leher ===
  for (let y = bodyBottomY; y >= neckBottomY; y -= 4) {
    const dy = bodyBottomY - y;
    const yNorm = Math.min(dy / AppState.bottle.maxWaterPx, 1);
    const r = bottleRadius(yNorm);
    DOM.ctx.lineTo(cx + r, y);
  }
  
  // === KEMBALI KE LEHER KANAN ===
  DOM.ctx.lineTo(cx + 20, neckBottomY);
  DOM.ctx.lineTo(cx + 20, neckTopY);
  
  // Tutup path (bibir botol)
  DOM.ctx.lineTo(cx - 20, neckTopY);
  DOM.ctx.closePath();
  DOM.ctx.stroke();
  
  // 🎨 Detail leher: garis pemisah leher-badan
  DOM.ctx.beginPath();
  DOM.ctx.moveTo(cx - 20, neckBottomY);
  DOM.ctx.lineTo(cx + 20, neckBottomY);
  DOM.ctx.stroke();
  
  // 🎨 Tutup botol (cap)
  DOM.ctx.fillStyle = '#334155';
  DOM.ctx.fillRect(cx - 22, neckTopY - 10, 44, 12);
  DOM.ctx.strokeStyle = '#1e293b';
  DOM.ctx.lineWidth = 2;
  DOM.ctx.strokeRect(cx - 22, neckTopY - 10, 44, 12);
  
  // ✅ Lubang di sisi KANAN botol
  // ✅ Lubang di sisi KANAN botol
  const hole = getHolePosition();
  const pipeLength = AppState.bottle.pipeLength;  // ✅ Ambil dari config

  // Gambar lubang (hitam)
  DOM.ctx.fillStyle = '#1e293b';
  DOM.ctx.beginPath();
  DOM.ctx.arc(hole.x, hole.y, 4, 0, Math.PI * 2);
  DOM.ctx.fill();

  // ✅ Pipa: sekarang 35px ke KANAN dari tepi botol
  DOM.ctx.fillStyle = '#64748b';
  if (DOM.ctx.roundRect) {
    DOM.ctx.beginPath();
    DOM.ctx.roundRect(hole.x, hole.y - 4, pipeLength, 8, 2);  // ✅ width = pipeLength
    DOM.ctx.fill();
  } else {
    DOM.ctx.fillRect(hole.x, hole.y - 4, pipeLength, 8);
  }

  // ✅ Detail: garis tipis di UJUNG PIPA (visual cue)
  DOM.ctx.strokeStyle = '#94a3b8';
  DOM.ctx.lineWidth = 1;
  DOM.ctx.beginPath();
  DOM.ctx.moveTo(hole.x + pipeLength, hole.y - 3);  // ✅ gunakan pipeLength
  DOM.ctx.lineTo(hole.x + pipeLength, hole.y + 3);
  DOM.ctx.stroke();

  // ✅ Bonus: Detail tekstur pipa (garis horizontal)
  DOM.ctx.strokeStyle = '#475569';
  DOM.ctx.lineWidth = 1;
  DOM.ctx.beginPath();
  DOM.ctx.moveTo(hole.x + 5, hole.y);
  DOM.ctx.lineTo(hole.x + pipeLength - 5, hole.y);
  DOM.ctx.stroke();
}
function drawBalloon() {
  DOM.ctx.save();
  DOM.ctx.translate(AppState.bottle.cx, 215);
  DOM.ctx.scale(AppState.balloonScale, AppState.balloonScale);
  
  const grad = DOM.ctx.createRadialGradient(0, -10, 5, 0, 0, 45);
  grad.addColorStop(0, 'rgba(255,180,180,0.9)');
  grad.addColorStop(1, 'rgba(239,68,68,0.6)');
  
  DOM.ctx.fillStyle = grad;
  DOM.ctx.beginPath();
  DOM.ctx.ellipse(0, 0, 38, 48, 0, 0, Math.PI * 2);
  DOM.ctx.fill();
  
  DOM.ctx.fillStyle = 'rgba(255,255,255,0.4)';
  DOM.ctx.beginPath();
  DOM.ctx.ellipse(-12, -20, 8, 14, -0.3, 0, Math.PI * 2);
  DOM.ctx.fill();
  DOM.ctx.restore();
}

function drawGauge() {
  const gx = 445, gy = 95, r = 42;
  
  DOM.ctx.fillStyle = '#f1f5f9';
  DOM.ctx.beginPath();
  DOM.ctx.arc(gx, gy, r + 10, 0, Math.PI * 2);
  DOM.ctx.fill();
  
  DOM.ctx.strokeStyle = '#94a3b8';
  DOM.ctx.lineWidth = 5;
  DOM.ctx.beginPath();
  DOM.ctx.arc(gx, gy, r, 0.75 * Math.PI, 1.75 * Math.PI);
  DOM.ctx.stroke();
  
  const maxP = Math.max(AppState.P0, AppState.pressure, 2);
  const norm = Math.min(Math.max((AppState.pressure - 1) / (maxP - 1), 0), 1);
  const angle = 0.75 * Math.PI + norm * 0.75 * Math.PI;
  
  DOM.ctx.strokeStyle = '#ef4444';
  DOM.ctx.lineWidth = 3;
  DOM.ctx.lineCap = 'round';
  DOM.ctx.beginPath();
  DOM.ctx.moveTo(gx, gy);
  DOM.ctx.lineTo(gx + Math.cos(angle) * (r - 10), gy + Math.sin(angle) * (r - 10));
  DOM.ctx.stroke();
  
  DOM.ctx.fillStyle = '#1e293b';
  DOM.ctx.beginPath();
  DOM.ctx.arc(gx, gy, 4, 0, Math.PI * 2);
  DOM.ctx.fill();
  
  DOM.ctx.fillStyle = '#1e293b';
  DOM.ctx.font = 'bold 12px sans-serif';
  DOM.ctx.textAlign = 'center';
  DOM.ctx.fillText(AppState.pressure.toFixed(2) + ' atm', gx, gy + r + 18);
}

function drawParticles() {
  for (let i = AppState.particles.length - 1; i >= 0; i--) {
    const p = AppState.particles[i];
    p.update(0.016);
    if (p.life <= 0 || p.y > 600 || p.x > 540 || p.x < 0) {
      AppState.particles.splice(i, 1);
    } else {
      p.draw();
    }
  }
}

function draw() {
  if (!DOM.ctx) return;
  DOM.ctx.clearRect(0, 0, DOM.canvas.width, DOM.canvas.height);
  
  // Grid (tipis)
  DOM.ctx.strokeStyle = 'rgba(148,163,184,0.15)';
  DOM.ctx.lineWidth = 1;
  for (let x = 0; x < DOM.canvas.width; x += 40) {
    DOM.ctx.beginPath(); DOM.ctx.moveTo(x, 0); DOM.ctx.lineTo(x, DOM.canvas.height); DOM.ctx.stroke();
  }
  for (let y = 0; y < DOM.canvas.height; y += 40) {
    DOM.ctx.beginPath(); DOM.ctx.moveTo(0, y); DOM.ctx.lineTo(DOM.canvas.width, y); DOM.ctx.stroke();
  }
  
  const fluidSelect = document.getElementById('fluid');
  const fluid = AppState.fluids[fluidSelect?.value] || AppState.fluids.water;
  
  drawBalloon();      // balon di belakang botol (opsional)
  drawWater(fluid.color);  // air di bawah outline
  drawBottle();       // outline botol di atas air (agar terlihat jelas)
  drawParticles();    // partikel di atas semua
  drawGauge();        // gauge di atas kanan
  
  DOM.ctx.fillStyle = '#64748b';
  DOM.ctx.font = '11px sans-serif';
  DOM.ctx.textAlign = 'left';
  DOM.ctx.fillText(`${fluid.name} • H: ${(AppState.waterHeight*100).toFixed(1)}cm`, 15, 25);
}

// ===== ANIMATION =====
function animate(timestamp) {
  if (!AppState.lastTime) AppState.lastTime = timestamp;
  const dt = Math.min((timestamp - AppState.lastTime) / 1000, 0.1);
  AppState.lastTime = timestamp;
  updatePhysics(dt);
  draw();
  AppState.animationId = requestAnimationFrame(animate);
}

// ===== EXPORT =====
function exportToExcel() {
  if (AppState.dataLog.length === 0) {
    alert('❌ Tidak ada data untuk diexport!');
    return;
  }
  try {
    const wsData = [
      ['Time (s)', 'Pressure (atm)', 'Height (cm)', 'Flow Rate (mL/s)'],
      ...AppState.dataLog.map(row => [row.time, row.pressure, row.height, row.flow])
    ];
    const ws = XLSX.utils.aoa_to_sheet(wsData);
    ws['!cols'] = [{ wch: 12 }, { wch: 18 }, { wch: 15 }, { wch: 18 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Simulation Data');
    
    const fluidSelect = document.getElementById('fluid');
    const params = {
      pressure: document.getElementById('pressure').value,
      height: document.getElementById('height').value,
      diameter: document.getElementById('diameter').value,
      fluid: fluidSelect?.value || 'water'
    };
    
    const infoData = [
      ['Bottle Balloon Simulation'], [''],
      ['Parameters:'],
      ['Initial Pressure', params.pressure + ' atm'],
      ['Water Height', params.height + ' cm'],
      ['Hole Diameter', params.diameter + ' cm'],
      ['Fluid Type', AppState.fluids[params.fluid]?.name || params.fluid],
      [''],
      ['Export Date', new Date().toLocaleString('id-ID')],
      ['Total Records', AppState.dataLog.length],
      ['Duration', AppState.elapsedTime.toFixed(2) + ' seconds']
    ];
    const wsInfo = XLSX.utils.aoa_to_sheet(infoData);
    wsInfo['!cols'] = [{ wch: 25 }, { wch: 25 }];
    XLSX.utils.book_append_sheet(wb, wsInfo, 'Info');
    
    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
    XLSX.writeFile(wb, `BottleBalloon_${ts}.xlsx`);
    alert('✅ Export berhasil!\n\n📊 Records: ' + AppState.dataLog.length);
  } catch (e) {
    debug(`Export error: ${e.message}`, 'error');
    alert('❌ Gagal export: ' + e.message);
  }
}

// ===== INIT =====
function init() {
  DOM.canvas = document.getElementById('simCanvas');
  DOM.ctx = DOM.canvas ? DOM.canvas.getContext('2d') : null;
  DOM.btnStart = document.getElementById('btnStart');
  DOM.btnPause = document.getElementById('btnPause');
  DOM.btnStop = document.getElementById('btnStop');
  DOM.btnExport = document.getElementById('btnExport');
  DOM.statusBadge = document.getElementById('statusBadge');
  DOM.debugPanel = document.getElementById('debugPanel');
  DOM.debugContent = document.getElementById('debugContent');
  DOM.dataBody = document.getElementById('dataBody');
  DOM.dataCount = document.getElementById('dataCount');
  
  if (!DOM.canvas || !DOM.ctx) {
    debug('❌ Canvas tidak ditemukan!', 'error');
    return;
  }
  
  if (typeof Chart !== 'undefined') initCharts();
  if (typeof XLSX === 'undefined') debug('⚠️ SheetJS tidak dimuat', 'warning');
  
  draw();
  
  DOM.btnStart.addEventListener('click', start);
  DOM.btnPause.addEventListener('click', pause);
  DOM.btnStop.addEventListener('click', stop);
  DOM.btnExport.addEventListener('click', exportToExcel);
  
  ['pressure', 'height', 'diameter', 'fluid'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', () => { if (!AppState.running) draw(); });
  });
  
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space') { e.preventDefault(); pause(); }
    else if (e.code === 'Enter') { e.preventDefault(); if (!AppState.running) start(); }
    else if (e.code === 'Escape') { e.preventDefault(); stop(); }
  });
  
  updateStatus('Ready', 'ready');
  console.log('✅ Simulation ready!');
}

// ===== CONTROL =====
function start() {
  if (AppState.animationId) cancelAnimationFrame(AppState.animationId);
  AppState.particles = [];
  AppState.dataLog = [];
  AppState.elapsedTime = 0;
  AppState.lastLogTime = 0;
  AppState.lastTime = 0;
  
  DOM.dataBody.innerHTML = '<tr><td colspan="4" class="no-data">No data yet</td></tr>';
  DOM.dataCount.textContent = '0';
  
  const params = {
    pressure: parseFloat(document.getElementById('pressure').value) || 1.5,
    height: parseFloat(document.getElementById('height').value) || 20,
    diameter: parseFloat(document.getElementById('diameter').value) || 0.5,
    fluid: document.getElementById('fluid').value || 'water'
  };
  
  AppState.P0 = params.pressure;
  AppState.H0 = params.height / 100;
  AppState.pressure = AppState.P0;
  AppState.waterHeight = AppState.H0;
  
  const d = params.diameter / 100;
  AppState.A_hole = Math.PI * Math.pow(d / 2, 2);
  
  const fluid = AppState.fluids[params.fluid];
  AppState.rho = fluid.rho;
  AppState.mu = fluid.mu;
  
  initCharts();
  
  AppState.running = true;
  AppState.paused = false;
  DOM.btnStart.disabled = true;
  DOM.btnPause.disabled = false;
  DOM.btnStop.disabled = false;
  DOM.btnExport.disabled = true;
  DOM.btnPause.textContent = '⏸ Pause';
  
  updateStatus(`Running • ${fluid.name}`, 'running');
  AppState.animationId = requestAnimationFrame(animate);
}

function pause() {
  if (!AppState.running) return;
  AppState.paused = !AppState.paused;
  DOM.btnPause.textContent = AppState.paused ? '▶ Resume' : '⏸ Pause';
  updateStatus(AppState.paused ? 'Paused' : 'Running', AppState.paused ? 'paused' : 'running');
  if (!AppState.paused) AppState.lastTime = 0;
}

function stop() {
  AppState.running = false;
  AppState.paused = false;
  if (AppState.animationId) {
    cancelAnimationFrame(AppState.animationId);
    AppState.animationId = null;
  }
  DOM.btnStart.disabled = false;
  DOM.btnPause.disabled = true;
  DOM.btnStop.disabled = true;
  DOM.btnExport.disabled = AppState.dataLog.length === 0;
  DOM.btnPause.textContent = '⏸ Pause';
  updateStatus('Stopped', 'stopped');
}

// ===== BOOT =====
window.addEventListener('DOMContentLoaded', init);