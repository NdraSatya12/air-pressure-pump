/**
 * Bottle Balloon Simulation - Realistic Jet Effect
 * Pipa di tengah, partikel keluar dari ujung pipa dengan kecepatan sesuai velocity
 * Semprotan kuat saat kecepatan tinggi, menjadi tetesan saat kecepatan rendah
 */

console.log('🚀 app.js loaded - Realistic Jet');

// Helper roundRect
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

// GLOBAL STATE
const AppState = {
  running: false,
  paused: false,
  lastTime: 0,
  animationId: null,
  elapsedTime: 0,
  dataLogInterval: 0.1,
  lastLogTime: 0,
  pressure: 1.5,
  waterHeight: 0.20,
  velocity: 0,
  dataLog: [],
  particles: [],
  simulationData: [],
  totalFrames: 0,
  timeScale: 1.0,
  backendDt: 0.02,
  fluids: {
    water: { rho: 1000, mu: 0.001, color: '#3b82f6', name: 'Water', jetFactor: 1.0 },
    oil:   { rho: 850,  mu: 0.05,  color: '#f59e0b', name: 'Oil',   jetFactor: 0.7 },
    honey: { rho: 1400, mu: 2.0,   color: '#a855f7', name: 'Honey', jetFactor: 0.3 }
  },
  bottle: {
    cx: 260,
    baseY: 520,
    maxWaterPx: 280,
    holeY: 380,                // Pipa di tengah (posisi semula)
    pipeLength: 40
  }
};

// DOM elements
const DOM = {
  canvas: null, ctx: null,
  btnStart: null, btnPause: null, btnStop: null, btnExport: null,
  statusBadge: null, debugPanel: null, debugContent: null,
  dataBody: null, dataCount: null,
  timeScaleSlider: null, timeScaleValue: null
};

const Charts = { pressure: null, height: null, flow: null };

// Debug
function debug(msg, type='info') {
  console.log(`[${type.toUpperCase()}]`, msg);
  if (type === 'error' && DOM.debugPanel) {
    DOM.debugPanel.classList.add('show');
    DOM.debugContent.textContent = msg;
    updateStatus('❌ Error', 'error');
  }
}

function updateStatus(text, type='ready') {
  if (!DOM.statusBadge) return;
  const icons = { ready:'🟡', running:'🟢', paused:'🟠', stopped:'🔴', error:'❌' };
  DOM.statusBadge.textContent = `${icons[type] || '🟡'} ${text}`;
}

// Charts
function createChart(id, label, yLabel, color, unit='') {
  try {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Canvas #${id} not found`);
    return new Chart(el, {
      type: 'line',
      data: { labels: [], datasets: [{ label, data: [], borderColor: color, backgroundColor: color+'22', tension:0.4, pointRadius:0, borderWidth:2, fill:true }] },
      options: {
        animation: false, responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => `${ctx.dataset.label}: ${ctx.parsed.y}${unit}` } } },
        scales: {
          x: { display: true, title: { display: true, text: 'Waktu (s)' }, grid: { color: 'rgba(0,0,0,0.05)' }, ticks: { maxTicksLimit:5 } },
          y: { beginAtZero: true, title: { display: true, text: yLabel }, grid: { color: 'rgba(0,0,0,0.05)' } }
        }
      }
    });
  } catch(e) { debug(`Chart error: ${e.message}`, 'error'); return null; }
}

function initCharts() {
  Object.values(Charts).forEach(c => c?.destroy());
  Charts.pressure = createChart('chartPressure', 'Pressure', 'Pressure (atm)', '#ef4444', ' atm');
  Charts.height   = createChart('chartHeight', 'Height', 'Height (cm)', '#3b82f6', ' cm');
  Charts.flow     = createChart('chartFlow', 'Flow Rate', 'Flow Rate (mL/s)', '#22c55e', ' mL/s');
}

function updateChart(chart, val) {
  if (!chart) return;
  const label = AppState.elapsedTime.toFixed(1)+'s';
  chart.data.labels.push(label);
  chart.data.datasets[0].data.push(val);
  if (chart.data.labels.length > 80) { chart.data.labels.shift(); chart.data.datasets[0].data.shift(); }
  chart.update('none');
}

// Data logging (per frame)
function logDataFromBackend(data) {
  console.log('📝 Logging:', data);
  const record = {
    time: data.time.toFixed(2),
    pressure: data.pressure_atm.toFixed(3),
    height: data.height_cm.toFixed(2),
    flow: (data.flow_rate_Ls * 1000).toFixed(1),
    velocity: data.velocity_ms.toFixed(2)
  };
  AppState.dataLog.push(record);
  const row = document.createElement('tr');
  row.innerHTML = `<td>${record.time}</td><td>${record.pressure}</td><td>${record.height}</td><td>${record.flow}</td><td>${record.velocity}</td>`;
  if (DOM.dataBody.children[0]?.classList.contains('no-data')) DOM.dataBody.innerHTML = '';
  DOM.dataBody.insertBefore(row, DOM.dataBody.firstChild);
  while (DOM.dataBody.children.length > 100) DOM.dataBody.removeChild(DOM.dataBody.lastChild);
  DOM.dataCount.textContent = AppState.dataLog.length;
}

// Geometry helpers
function bottleRadius(yNorm) {
  if (yNorm < 0.05) return 55;
  if (yNorm < 0.60) return 52;
  if (yNorm < 0.85) return 52 - ((yNorm-0.60)/0.25)*32;
  return 20;
}
function getHolePosition() {
  const norm = (AppState.bottle.baseY - AppState.bottle.holeY) / AppState.bottle.maxWaterPx;
  const r = bottleRadius(norm);
  return { x: AppState.bottle.cx + r, y: AppState.bottle.holeY, radius: r };
}

// Particle class with realistic jet behavior
class Particle {
  constructor(x, y, vx, vy, color, fluidType, velocityScale) {
    this.x = x; this.y = y;
    this.vx = vx; this.vy = vy;
    this.color = color;
    this.life = 1;
    this.fluidType = fluidType;
    const fluid = AppState.fluids[fluidType] || AppState.fluids.water;
    this.mu = fluid.mu;
    // Ukuran partikel tergantung kecepatan (besar saat mancur, kecil saat tetes)
    const sizeBase = 2 + Math.random() * 2;
    this.size = sizeBase * (0.5 + velocityScale * 0.8);
  }
  update(dt) {
    // Gravitasi dan drag sama seperti sebelumnya
    let gravityFactor = this.fluidType === 'honey' ? 0.3 : (this.fluidType === 'oil' ? 0.7 : 1.0);
    this.vy += 9.81 * dt * 30 * gravityFactor;
    const drag = Math.exp(-this.mu * 8 * dt * 30);
    this.vx *= drag;
    this.vy *= drag;
    this.x += this.vx * dt * 60;
    this.y += this.vy * dt * 60;
    const lifeReduction = 0.3 + this.mu * 0.3;
    this.life -= dt * lifeReduction;
  }
  draw(ctx) {
    ctx.globalAlpha = Math.max(0, this.life);
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.size, 0, Math.PI*2);
    ctx.fillStyle = this.color;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

// Generate particles from pipe end with jet intensity
function generateParticlesFromVelocity(velocity_ms, dtAnim) {
  if (velocity_ms < 0.05) return;
  const fluidSelect = document.getElementById('fluid');
  const fluidType = fluidSelect?.value || 'water';
  const fluid = AppState.fluids[fluidType];
  const jetFactor = fluid.jetFactor;
  
  // Intensitas partikel: semakin tinggi kecepatan, semakin banyak dan kuat
  let intensity = Math.min(velocity_ms * 8, 20); // max 20 partikel per frame
  intensity = intensity * dtAnim * 60; // normalisasi ke 60 fps
  const count = Math.min(Math.floor(intensity), 12);
  
  const hole = getHolePosition();
  const pipeEndX = hole.x + AppState.bottle.pipeLength;
  const pipeEndY = hole.y;
  
  // Kecepatan partikel horizontal: sebanding dengan velocity, dengan faktor visual
  const baseSpeed = velocity_ms * 35 * jetFactor;
  const speedVariation = baseSpeed * 0.3;
  
  for (let i = 0; i < count; i++) {
    // Kecepatan horizontal dominan, sedikit variasi vertikal
    const vx = baseSpeed + (Math.random() - 0.5) * speedVariation;
    const vy = (Math.random() - 0.5) * 6;
    // Saat kecepatan rendah, partikel lebih kecil dan lebih cepat mati
    const velocityScale = Math.min(velocity_ms / 2, 1);
    AppState.particles.push(new Particle(
      pipeEndX + (Math.random() - 0.5) * 3,
      pipeEndY + (Math.random() - 0.5) * 4,
      vx, vy, fluid.color, fluidType, velocityScale
    ));
  }
}

// Drawing functions
function drawWater(color) {
  if (AppState.waterHeight < 0.01) return;
  const maxH = 0.30;
  const ratio = Math.min(AppState.waterHeight / maxH, 1);
  const hPx = ratio * AppState.bottle.maxWaterPx;
  if (hPx < 2) return;
  const { cx, baseY, maxWaterPx } = AppState.bottle;
  DOM.ctx.fillStyle = color + 'cc';
  DOM.ctx.beginPath();
  for (let dy = 0; dy <= hPx; dy += 2) {
    const r = bottleRadius(dy / maxWaterPx);
    DOM.ctx.lineTo(cx - r, baseY - dy);
  }
  for (let dy = hPx; dy >= 0; dy -= 2) {
    const r = bottleRadius(dy / maxWaterPx);
    DOM.ctx.lineTo(cx + r, baseY - dy);
  }
  const grad = DOM.ctx.createLinearGradient(cx, baseY - hPx, cx, baseY);
  grad.addColorStop(0, color + '88');
  grad.addColorStop(1, color + 'cc');
  DOM.ctx.fillStyle = grad;
  DOM.ctx.fill();
  // garis permukaan
  const topR = bottleRadius(ratio);
  DOM.ctx.beginPath();
  DOM.ctx.moveTo(cx - topR, baseY - hPx);
  DOM.ctx.lineTo(cx + topR, baseY - hPx);
  DOM.ctx.strokeStyle = color + 'ee';
  DOM.ctx.lineWidth = 2;
  DOM.ctx.stroke();
}

function drawBottle() {
  const cx = AppState.bottle.cx, baseY = AppState.bottle.baseY;
  const neckTop = 240, neckBottom = 290;
  DOM.ctx.save();
  DOM.ctx.strokeStyle = '#1e293b';
  DOM.ctx.lineWidth = 3.5;
  DOM.ctx.beginPath();
  DOM.ctx.moveTo(cx-20, neckTop);
  DOM.ctx.lineTo(cx-20, neckBottom);
  for (let y = neckBottom; y <= baseY; y+=4) {
    const r = bottleRadius((baseY - y) / AppState.bottle.maxWaterPx);
    DOM.ctx.lineTo(cx - r, y);
  }
  const baseR = bottleRadius(0);
  DOM.ctx.quadraticCurveTo(cx, baseY+12, cx+baseR, baseY);
  for (let y = baseY; y >= neckBottom; y-=4) {
    const r = bottleRadius((baseY - y) / AppState.bottle.maxWaterPx);
    DOM.ctx.lineTo(cx + r, y);
  }
  DOM.ctx.lineTo(cx+20, neckBottom);
  DOM.ctx.lineTo(cx+20, neckTop);
  DOM.ctx.closePath();
  DOM.ctx.stroke();
  DOM.ctx.beginPath();
  DOM.ctx.moveTo(cx-20, neckBottom);
  DOM.ctx.lineTo(cx+20, neckBottom);
  DOM.ctx.stroke();
  DOM.ctx.fillStyle = '#334155';
  DOM.ctx.fillRect(cx-22, neckTop-10, 44, 12);
  DOM.ctx.strokeRect(cx-22, neckTop-10, 44, 12);
  
  const hole = getHolePosition();
  const pipeLen = AppState.bottle.pipeLength;
  DOM.ctx.fillStyle = '#1e293b';
  DOM.ctx.beginPath();
  DOM.ctx.arc(hole.x, hole.y, 4, 0, Math.PI*2);
  DOM.ctx.fill();
  DOM.ctx.fillStyle = '#64748b';
  DOM.ctx.roundRect(hole.x, hole.y-4, pipeLen, 8, 2);
  DOM.ctx.fill();
  DOM.ctx.strokeStyle = '#94a3b8';
  DOM.ctx.lineWidth = 1;
  DOM.ctx.beginPath();
  DOM.ctx.moveTo(hole.x+pipeLen, hole.y-3);
  DOM.ctx.lineTo(hole.x+pipeLen, hole.y+3);
  DOM.ctx.stroke();
  DOM.ctx.restore();
}

function drawBalloon() {
  DOM.ctx.save();
  DOM.ctx.translate(AppState.bottle.cx, 215);
  const scale = 0.5 + (AppState.pressure - 1) * 0.6;
  DOM.ctx.scale(Math.max(0.3, Math.min(scale, 1.5)), Math.max(0.3, Math.min(scale, 1.5)));
  const grad = DOM.ctx.createRadialGradient(0, -10, 5, 0, 0, 45);
  grad.addColorStop(0, 'rgba(255,180,180,0.9)');
  grad.addColorStop(1, 'rgba(239,68,68,0.6)');
  DOM.ctx.fillStyle = grad;
  DOM.ctx.beginPath();
  DOM.ctx.ellipse(0, 0, 38, 48, 0, 0, Math.PI*2);
  DOM.ctx.fill();
  DOM.ctx.fillStyle = 'rgba(255,255,255,0.4)';
  DOM.ctx.beginPath();
  DOM.ctx.ellipse(-12, -20, 8, 14, -0.3, 0, Math.PI*2);
  DOM.ctx.fill();
  DOM.ctx.restore();
}

function drawGauge() {
  const gx=445, gy=95, r=42;
  DOM.ctx.fillStyle='#f1f5f9';
  DOM.ctx.beginPath();
  DOM.ctx.arc(gx, gy, r+10, 0, Math.PI*2);
  DOM.ctx.fill();
  DOM.ctx.strokeStyle='#94a3b8';
  DOM.ctx.lineWidth=5;
  DOM.ctx.beginPath();
  DOM.ctx.arc(gx, gy, r, 0.75*Math.PI, 1.75*Math.PI);
  DOM.ctx.stroke();
  const norm = Math.min(Math.max((AppState.pressure-1)/2, 0), 1);
  const angle = 0.75*Math.PI + norm*0.75*Math.PI;
  DOM.ctx.strokeStyle='#ef4444';
  DOM.ctx.lineWidth=3;
  DOM.ctx.beginPath();
  DOM.ctx.moveTo(gx, gy);
  DOM.ctx.lineTo(gx+Math.cos(angle)*(r-10), gy+Math.sin(angle)*(r-10));
  DOM.ctx.stroke();
  DOM.ctx.fillStyle='#1e293b';
  DOM.ctx.beginPath();
  DOM.ctx.arc(gx, gy, 4, 0, Math.PI*2);
  DOM.ctx.fill();
  DOM.ctx.fillStyle='#1e293b';
  DOM.ctx.font='bold 12px sans-serif';
  DOM.ctx.fillText(AppState.pressure.toFixed(2)+' atm', gx, gy+r+18);
}

function drawParticles(dtAnim) {
  for (let i=AppState.particles.length-1; i>=0; i--) {
    const p = AppState.particles[i];
    p.update(dtAnim);
    if (p.life<=0 || p.y>620 || p.x>600 || p.x<-80) AppState.particles.splice(i,1);
    else p.draw(DOM.ctx);
  }
}

function draw(dtAnim) {
  if (!DOM.ctx) return;
  DOM.ctx.clearRect(0,0, DOM.canvas.width, DOM.canvas.height);
  DOM.ctx.strokeStyle = 'rgba(148,163,184,0.15)';
  for (let x=0; x<DOM.canvas.width; x+=40) { DOM.ctx.beginPath(); DOM.ctx.moveTo(x,0); DOM.ctx.lineTo(x,DOM.canvas.height); DOM.ctx.stroke(); }
  for (let y=0; y<DOM.canvas.height; y+=40) { DOM.ctx.beginPath(); DOM.ctx.moveTo(0,y); DOM.ctx.lineTo(DOM.canvas.width,y); DOM.ctx.stroke(); }
  const fluid = AppState.fluids[document.getElementById('fluid')?.value||'water'];
  drawBalloon();
  drawWater(fluid.color);
  drawBottle();
  drawParticles(dtAnim);
  drawGauge();
  DOM.ctx.fillStyle='#64748b';
  DOM.ctx.font='11px sans-serif';
  DOM.ctx.fillText(`${fluid.name} • H:${(AppState.waterHeight*100).toFixed(1)}cm • V:${AppState.velocity.toFixed(2)}m/s • ${AppState.timeScale.toFixed(1)}x`, 15, 25);
}

// Backend call
async function fetchSimulationFromBackend() {
  const params = {
    pressure_atm: parseFloat(document.getElementById('pressure').value) || 1.2,
    volume_air_cm3: 300.0,
    water_height_cm: parseFloat(document.getElementById('height').value) || 15.0,
    pipe_diameter_cm: parseFloat(document.getElementById('diameter').value) || 0.5,
    pipe_length_cm: 10.0,
    gas_model: "isotermal",
    fluid: document.getElementById('fluid').value || 'water',
    dt: 0.02,
    total_time: 120.0
  };
  console.log('Request:', params);
  try {
    updateStatus('🔄 Connecting...','running');
    DOM.btnStart.disabled = true;
    const res = await fetch('http://localhost:8000/simulate_once', {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(params)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const result = await res.json();
    if (!result?.data) throw new Error('No data field');
    AppState.simulationData = result.data;
    AppState.totalFrames = result.data.length;
    AppState.elapsedTime = 0;
    AppState.particles = [];
    AppState.dataLog = [];
    DOM.dataBody.innerHTML = '<tr><td colspan="5" class="no-data">No data yet</td></tr>';
    DOM.dataCount.textContent = '0';
    if (result.data.length) logDataFromBackend(result.data[0]);
    initCharts();
    if (result.data.length) {
      AppState.pressure = result.data[0].pressure_atm;
      AppState.waterHeight = result.data[0].height_cm / 100;
      AppState.velocity = result.data[0].velocity_ms;
    }
    AppState.running = true;
    AppState.paused = false;
    AppState.lastTime = 0;
    DOM.btnPause.disabled = false;
    DOM.btnStop.disabled = false;
    DOM.btnExport.disabled = true;
    updateStatus(`Running • ${AppState.fluids[params.fluid]?.name || params.fluid}`, 'running');
    AppState.animationId = requestAnimationFrame(animateFromBackend);
  } catch(e) {
    debug(`Backend error: ${e.message}`, 'error');
    updateStatus('❌ Connection failed','error');
    DOM.btnStart.disabled = false;
  }
}

function animateFromBackend(timestamp) {
  if (!AppState.running || AppState.paused) {
    if (AppState.running && AppState.paused) AppState.animationId = requestAnimationFrame(animateFromBackend);
    return;
  }
  if (!AppState.simulationData?.length) { stop(); return; }
  if (!AppState.lastTime) AppState.lastTime = timestamp;
  const dtAnim = Math.min((timestamp - AppState.lastTime)/1000, 0.1);
  AppState.lastTime = timestamp;
  AppState.elapsedTime += dtAnim * AppState.timeScale;
  const idx = Math.floor(AppState.elapsedTime / AppState.backendDt);
  if (idx >= AppState.simulationData.length) { stop(); updateStatus('✅ Finished','stopped'); return; }
  const d = AppState.simulationData[idx];
  if (!d) return;
  AppState.pressure = d.pressure_atm;
  AppState.waterHeight = d.height_cm / 100;
  AppState.velocity = d.velocity_ms;
  updateChart(Charts.pressure, d.pressure_atm);
  updateChart(Charts.height, d.height_cm);
  updateChart(Charts.flow, d.flow_rate_Ls * 1000);
  // Log every frame
  logDataFromBackend(d);
  generateParticlesFromVelocity(d.velocity_ms, dtAnim);
  draw(dtAnim);
  AppState.animationId = requestAnimationFrame(animateFromBackend);
}

// Export
function exportToExcel() {
  if (!AppState.dataLog.length) { alert('No data'); return; }
  try {
    const ws = XLSX.utils.aoa_to_sheet([
      ['Time (s)','Pressure (atm)','Height (cm)','Flow (mL/s)','Velocity (m/s)'],
      ...AppState.dataLog.map(r=>[r.time,r.pressure,r.height,r.flow,r.velocity])
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Simulation');
    XLSX.writeFile(wb, `BottleBalloon_${new Date().toISOString().slice(0,19).replace(/:/g,'-')}.xlsx`);
    alert('Export success');
  } catch(e) { alert('Export failed: '+e.message); }
}

// Controls
function start() { fetchSimulationFromBackend(); }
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
  if (AppState.animationId) cancelAnimationFrame(AppState.animationId);
  DOM.btnStart.disabled = false;
  DOM.btnPause.disabled = true;
  DOM.btnStop.disabled = true;
  DOM.btnExport.disabled = AppState.dataLog.length === 0;
  DOM.btnPause.textContent = '⏸ Pause';
  updateStatus('Stopped','stopped');
}

// Init
function init() {
  DOM.canvas = document.getElementById('simCanvas');
  DOM.ctx = DOM.canvas?.getContext('2d');
  DOM.btnStart = document.getElementById('btnStart');
  DOM.btnPause = document.getElementById('btnPause');
  DOM.btnStop = document.getElementById('btnStop');
  DOM.btnExport = document.getElementById('btnExport');
  DOM.statusBadge = document.getElementById('statusBadge');
  DOM.debugPanel = document.getElementById('debugPanel');
  DOM.debugContent = document.getElementById('debugContent');
  DOM.dataBody = document.getElementById('dataBody');
  DOM.dataCount = document.getElementById('dataCount');
  DOM.timeScaleSlider = document.getElementById('timeScale');
  DOM.timeScaleValue = document.getElementById('timeScaleValue');
  if (!DOM.canvas) { debug('Canvas missing','error'); return; }
  if (typeof Chart !== 'undefined') initCharts();
  draw(0);
  DOM.btnStart.addEventListener('click', start);
  DOM.btnPause.addEventListener('click', pause);
  DOM.btnStop.addEventListener('click', stop);
  DOM.btnExport.addEventListener('click', exportToExcel);
  if (DOM.timeScaleSlider) DOM.timeScaleSlider.addEventListener('input', () => {
    AppState.timeScale = parseFloat(DOM.timeScaleSlider.value);
    DOM.timeScaleValue.textContent = AppState.timeScale.toFixed(1);
  });
  ['pressure','height','diameter','fluid'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => { if (!AppState.running) draw(0); });
  });
  document.addEventListener('keydown', e => {
    if (e.code === 'Space') { e.preventDefault(); pause(); }
    else if (e.code === 'Enter') { e.preventDefault(); start(); }
    else if (e.code === 'Escape') { e.preventDefault(); stop(); }
  });
  updateStatus('Ready','ready');
  console.log('✅ Ready');
}
window.addEventListener('DOMContentLoaded', init);