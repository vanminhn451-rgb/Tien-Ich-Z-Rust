const invoke = window.__TAURI__?.core?.invoke || (async (cmd) => {
  console.warn("Tauri invoke fallback", cmd);
  return "[]";
});

// THEME
const themeBtn = document.getElementById('themeBtn');
function applyTheme(light) {
  document.body.classList.toggle('light', light);
  themeBtn.textContent = light ? '☀️' : '🌙';
  localStorage.setItem('tiz_theme', light ? 'light' : 'dark');
}
applyTheme(localStorage.getItem('tiz_theme') === 'light');
themeBtn.onclick = () => applyTheme(!document.body.classList.contains('light'));

// BEEP
function beep(times = 3) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < times; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = 880;
      osc.connect(gain); gain.connect(ctx.destination);
      const t = ctx.currentTime + i * 0.35;
      gain.gain.setValueAtTime(0.2, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.start(t); osc.stop(t + 0.25);
    }
  } catch (e) {}
}

// CLOCK
function tickClock() {
  const now = new Date();
  document.getElementById('clock').textContent = now.toLocaleTimeString('vi-VN');
  document.getElementById('dateNow').textContent = now.toLocaleDateString('vi-VN', {
    weekday:'long', year:'numeric', month:'long', day:'numeric'
  });
  checkAlarms(now);
}
setInterval(tickClock, 1000); tickClock();

// STOPWATCH
let swRunning = false, swStart = 0, swElapsed = 0, swTimer = null, swLaps = [];
const swDisplay = document.getElementById('swDisplay');
const swBtn = document.getElementById('swBtn');
function formatSW(ms) {
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const cs = Math.floor((ms % 1000) / 10);
  return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}.${String(cs).padStart(2,'0')}`;
}
function swRender() {
  swDisplay.textContent = formatSW(swElapsed + (swRunning ? Date.now() - swStart : 0));
}
function swToggle() {
  if (swRunning) {
    swElapsed += Date.now() - swStart;
    swRunning = false;
    clearInterval(swTimer);
    swBtn.textContent = 'Tiếp tục';
  } else {
    swStart = Date.now();
    swRunning = true;
    swTimer = setInterval(swRender, 31);
    swBtn.textContent = 'Tạm dừng';
  }
  swRender();
}
function swLap() {
  if (!swRunning && swElapsed === 0) return;
  swLaps.unshift(swElapsed + (swRunning ? Date.now() - swStart : 0));
  renderLaps();
}
function swReset() {
  swRunning = false; clearInterval(swTimer);
  swElapsed = 0; swLaps = [];
  swBtn.textContent = 'Bắt đầu';
  swRender(); renderLaps();
}
function renderLaps() {
  document.getElementById('swLaps').innerHTML =
    swLaps.map((v, i) => `<li><span>Vòng ${swLaps.length - i}</span><span>${formatSW(v)}</span></li>`).join('');
}

// TIMER
let tmInterval = null, tmRunning = false;
function timerStart() {
  if (tmRunning) return;
  const m = parseInt(document.getElementById('timerMin').value) || 0;
  const s = parseInt(document.getElementById('timerSec').value) || 0;
  const total = (m * 60 + s) * 1000;
  if (total <= 0) return;
  tmRunning = true;
  const endAt = Date.now() + total;
  tmInterval = setInterval(() => {
    const left = endAt - Date.now();
    if (left <= 0) {
      clearInterval(tmInterval); tmRunning = false;
      document.getElementById('timerDisplay').textContent = '00:00';
      beep(4); alert('⏳ Hết giờ hẹn!');
      return;
    }
    const mm = Math.floor(left / 60000);
    const ss = Math.floor((left % 60000) / 1000);
    document.getElementById('timerDisplay').textContent =
      `${String(mm).padStart(2,'0')}:${String(ss).padStart(2,'0')}`;
  }, 250);
}
function timerStop() { clearInterval(tmInterval); tmRunning = false; }

// ALARM
let alarms = JSON.parse(localStorage.getItem('tiz_alarms') || '[]');
let lastAlarmMin = '';
function saveAlarms() { localStorage.setItem('tiz_alarms', JSON.stringify(alarms)); }
function renderAlarms() {
  document.getElementById('alarmList').innerHTML = alarms.map((a, i) =>
    `<li><span>⏰ <b>${a.time}</b> - ${a.label || 'Báo thức'} ${a.on ? '' : '(Tắt)'}</span>
     <span>
       <button onclick="toggleAlarm(${i})">${a.on ? 'Tắt' : 'Bật'}</button>
       <button class="ev-del" onclick="delAlarm(${i})">Xoá</button>
     </span></li>`).join('');
}
function addAlarm() {
  const t = document.getElementById('alarmTime').value;
  if (!t) return;
  alarms.push({ time: t, label: document.getElementById('alarmLabel').value.trim(), on: true });
  saveAlarms(); renderAlarms();
}
function toggleAlarm(i) { alarms[i].on = !alarms[i].on; saveAlarms(); renderAlarms(); }
function delAlarm(i) { alarms.splice(i, 1); saveAlarms(); renderAlarms(); }
function checkAlarms(now) {
  const hm = String(now.getHours()).padStart(2,'0') + ':' + String(now.getMinutes()).padStart(2,'0');
  if (hm === lastAlarmMin) return;
  alarms.forEach(a => {
    if (a.on && a.time === hm) {
      lastAlarmMin = hm; beep(5);
      setTimeout(() => alert(`⏰ Báo thức: ${a.label || a.time}`), 100);
    }
  });
}
renderAlarms();

// LUNAR / SOLAR
async function doSolarToLunar() {
  const d = parseInt(document.getElementById('solDay').value);
  const m = parseInt(document.getElementById('solMonth').value);
  const y = parseInt(document.getElementById('solYear').value);
  try {
    const r = await invoke('solar_to_lunar', { dd: d, mm: m, yy: y });
    document.getElementById('lunarResult').innerHTML =
      `🌙 Âm lịch: <b>${r.lunar_day}/${r.lunar_month}/${r.lunar_year}</b>${r.is_leap ? ' (Nhuận)' : ''}<br>` +
      `Năm: ${r.year_can_chi} | ${r.month_can_chi} | Ngày: ${r.day_can_chi}`;
  } catch (e) {
    document.getElementById('lunarResult').textContent = 'Lỗi: ' + e;
  }
}
async function doLunarToSolar() {
  const d = parseInt(document.getElementById('lunDay').value);
  const m = parseInt(document.getElementById('lunMonth').value);
  const y = parseInt(document.getElementById('lunYear').value);
  const leap = document.getElementById('lunLeap').checked;
  try {
    const r = await invoke('lunar_to_solar', { lunarDay: d, lunarMonth: m, lunarYear: y, isLeap: leap });
    document.getElementById('solarResult').textContent =
      r.day === 0 ? '❌ Ngày âm lịch không hợp lệ (tháng nhuận sai)' :
      `☀️ Dương lịch: ${String(r.day).padStart(2,'0')}/${String(r.month).padStart(2,'0')}/${r.year}`;
  } catch (e) {
    document.getElementById('solarResult').textContent = 'Lỗi: ' + e;
  }
}

// EVENTS
let events = [];
async function loadEventsFromRust() {
  try {
    const txt = await invoke('load_events');
    events = JSON.parse(txt || '[]');
  } catch (e) { events = JSON.parse(localStorage.getItem('tiz_events') || '[]'); }
  renderEvents();
}
async function saveEventsToRust() {
  try { await invoke('save_events', { jsonData: JSON.stringify(events) }); } catch (e) {}
  localStorage.setItem('tiz_events', JSON.stringify(events));
}
function typeLabel(t) {
  return { birthday:'🎂 Sinh nhật', death:'🕯 Ngày giỗ', anniversary:'💖 Kỉ niệm', appointment:'📌 Ngày hẹn' }[t] || 'Sự kiện';
}
function addEvent() {
  const name = document.getElementById('evName').value.trim();
  const type = document.getElementById('evType').value;
  const date = document.getElementById('evDate').value;
  if (!name || !date) return alert('Nhập tên và ngày sự kiện');
  events.push({ name, type, date });
  saveEventsToRust();
  document.getElementById('evName').value = '';
  renderEvents();
}
function delEvent(i) { events.splice(i, 1); saveEventsToRust(); renderEvents(); }
function renderEvents() {
  const box = document.getElementById('eventList');
  const today = new Date(); today.setHours(0,0,0,0);
  box.innerHTML = events.map((ev, i) => {
    const p = ev.date.split('-').map(Number);
    let next = new Date(p[0], p[1] - 1, p[2]);
    if (next < today) {
      next.setFullYear(today.getFullYear());
      if (next < today) next.setFullYear(today.getFullYear() + 1);
    }
    const diff = Math.round((next - today) / 86400000);
    const txt = diff === 0 ? '🎉 Hôm nay!' : `Còn ${diff} ngày`;
    return `<div class="ev-item">
      <div><div class="ev-title">${ev.name}</div>
      <div class="ev-meta">${typeLabel(ev.type)} • ${ev.date}</div></div>
      <div style="display:flex;align-items:center">
        <div class="ev-count">${txt}</div>
        <button class="ev-del" onclick="delEvent(${i})">Xoá</button>
      </div>
    </div>`;
  }).join('') || '<div class="sub">Chưa có sự kiện</div>';
}
loadEventsFromRust();

// DEVICE INFO
async function loadDeviceInfo() {
  const el = document.getElementById('deviceInfo');
  try {
    const rustInfo = await invoke('get_device_info');
    el.textContent =
      `Rust Host: ${rustInfo}\n` +
      `User-Agent: ${navigator.userAgent}\n` +
      `CPU threads: ${navigator.hardwareConcurrency || '?'}\n` +
      `Màn hình: ${window.screen.width}x${window.screen.height} @${window.devicePixelRatio || 1}x\n` +
      `Ngôn ngữ: ${navigator.language}\n` +
      `Mạng: ${navigator.onLine ? 'Online' : 'Offline'}`;
  } catch (e) {
    el.textContent = 'Lỗi: ' + e;
  }
}