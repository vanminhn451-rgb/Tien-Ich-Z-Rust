const invoke = (window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke)
  ? window.__TAURI__.core.invoke
  : async (cmd, args) => {
      console.warn("Fallback invoke (browser):", cmd, args);
      if (cmd === 'load_data') return '';
      if (cmd === 'get_month_calendar') {
        const y = args.year, m = args.month;
        const days = new Date(y, m, 0).getDate();
        return Array.from({length: days}, (_, i) => ({
          solar_day: i+1, solar_month: m, solar_year: y,
          lunar_day: i+1, lunar_month: m, lunar_year: y, is_leap: false, holiday: ""
        }));
      }
      if (cmd === 'solar_to_lunar') return { lunar_day: args.dd, lunar_month: args.mm, lunar_year: args.yy, is_leap:false, year_can_chi:"Giáp Thìn", month_can_chi:"Tháng 1", day_can_chi:"Giáp Tý", holiday:"" };
      if (cmd === 'lunar_to_solar') return { day: args.lunar_day, month: args.lunar_month, year: args.lunar_year, valid: true };
      if (cmd === 'next_lunar_solar') return { day: args.cur_d, month: args.cur_m, year: args.cur_y, valid: true };
      if (cmd === 'get_device_info') return '{"os":"preview","arch":"web","family":"browser"}';
      return "";
    };

// ===== STATE =====
const DEFAULT_STATE = {
  events: [],
  notes: [],
  alarms: [],
  settings: {
    themeMode: 'dark',   // dark | light | auto
    accent: 'red',
    font: 'md',
    pin: ''
  }
};
let state = JSON.parse(JSON.stringify(DEFAULT_STATE));

// ===== TOAST =====
let toastTimer = null;
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2200);
}

// ===== STORAGE (RUST + LOCALSTORAGE) =====
async function loadState() {
  try {
    const raw = await invoke('load_data');
    if (raw && raw.trim()) {
      state = Object.assign({}, DEFAULT_STATE, JSON.parse(raw));
      state.settings = Object.assign({}, DEFAULT_STATE.settings, state.settings || {});
    } else {
      const ls = localStorage.getItem('tiz_state');
      if (ls) state = Object.assign({}, DEFAULT_STATE, JSON.parse(ls));
    }
  } catch (e) {
    const ls = localStorage.getItem('tiz_state');
    if (ls) { try { state = Object.assign({}, DEFAULT_STATE, JSON.parse(ls)); } catch(_){} }
  }
}
async function saveState() {
  const json = JSON.stringify(state);
  try { await invoke('save_data', { jsonData: json }); } catch(e) {}
  try { localStorage.setItem('tiz_state', json); } catch(e) {}
}

// ===== THEME & FONT & ACCENT =====
function applyVisualSettings() {
  const s = state.settings;
  document.body.dataset.accent = s.accent || 'red';
  document.body.dataset.font = s.font || 'md';
  let light = false;
  if (s.themeMode === 'light') light = true;
  else if (s.themeMode === 'auto') light = window.matchMedia('(prefers-color-scheme: light)').matches;
  document.body.classList.toggle('theme-light', light);
  const qBtn = document.getElementById('quickThemeBtn');
  if (qBtn) qBtn.textContent = light ? '☀️' : '🌙';
  document.querySelectorAll('#segTheme button').forEach(b => b.classList.toggle('active', b.dataset.v === (s.themeMode || 'dark')));
  document.querySelectorAll('#segFont button').forEach(b => b.classList.toggle('active', b.dataset.v === (s.font || 'md')));
  document.querySelectorAll('#accentDots .dot').forEach(d => d.classList.toggle('active', d.dataset.accent === (s.accent || 'red')));
  updatePinUI();
}
function setThemeMode(mode) { state.settings.themeMode = mode; saveState(); applyVisualSettings(); }
function setAccent(acc) { state.settings.accent = acc; saveState(); applyVisualSettings(); }
function setFont(f) { state.settings.font = f; saveState(); applyVisualSettings(); }
document.getElementById('quickThemeBtn').onclick = () => {
  const cur = state.settings.themeMode;
  const next = cur === 'dark' ? 'light' : 'dark';
  setThemeMode(next);
};

// ===== PIN LOCK =====
let pinUnlocked = false;
function updatePinUI() {
  const hasPin = !!state.settings.pin;
  const btn = document.getElementById('pinToggleBtn');
  if (btn) btn.textContent = hasPin ? 'Tắt PIN' : 'Bật PIN';
  document.getElementById('pinSetBox').classList.toggle('hidden', hasPin);
  if (hasPin && !pinUnlocked) {
    document.getElementById('pinScreen').classList.remove('hidden');
    document.getElementById('pinInput').value = '';
    document.getElementById('pinErr').textContent = '';
  } else {
    document.getElementById('pinScreen').classList.add('hidden');
  }
}
function unlockApp() {
  const val = document.getElementById('pinInput').value.trim();
  if (val === state.settings.pin) {
    pinUnlocked = true;
    document.getElementById('pinScreen').classList.add('hidden');
  } else {
    document.getElementById('pinErr').textContent = 'Sai mã PIN!';
  }
}
function togglePin() {
  if (state.settings.pin) {
    state.settings.pin = '';
    saveState(); updatePinUI(); toast('Đã tắt khoá PIN');
  } else {
    document.getElementById('pinSetBox').classList.toggle('hidden');
  }
}
function saveNewPin() {
  const v = document.getElementById('newPinInput').value.trim();
  if (!/^\d{4}$/.test(v)) return toast('PIN phải gồm đúng 4 chữ số');
  state.settings.pin = v;
  pinUnlocked = true;
  saveState(); updatePinUI();
  document.getElementById('newPinInput').value = '';
  toast('Đã bật khoá PIN');
}

// ===== TAB SWITCH =====
function switchTab(name) {
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.id === 'tab-' + name));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  if (name === 'calendar') renderCalendar();
  if (name === 'home') refreshHomeLunar();
}

// ===== SOUND & VIBRATE =====
function beep(times = 3) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < times; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = 880;
      osc.connect(gain); gain.connect(ctx.destination);
      const t = ctx.currentTime + i * 0.32;
      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.start(t); osc.stop(t + 0.24);
    }
  } catch (e) {}
  if (navigator.vibrate) navigator.vibrate([180, 100, 180, 100, 180]);
}

// ===== CLOCK & HOME LUNAR =====
let lastHomeLunarKey = '';
async function refreshHomeLunar(force = false) {
  const now = new Date();
  const key = `${now.getFullYear()}-${now.getMonth()+1}-${now.getDate()}`;
  if (!force && key === lastHomeLunarKey) return;
  lastHomeLunarKey = key;
  try {
    const r = await invoke('solar_to_lunar', {
      dd: now.getDate(), mm: now.getMonth()+1, yy: now.getFullYear()
    });
    document.getElementById('homeLunar').textContent =
      `Âm lịch: ${r.lunar_day}/${r.lunar_month}/${r.lunar_year}${r.is_leap ? ' (Nhuận)' : ''} • ${r.year_can_chi}`;
    document.getElementById('homeCanChi').textContent =
      `${r.day_can_chi}\n${r.month_can_chi} • ${r.year_can_chi}`;
    const hol = document.getElementById('homeHoliday');
    if (r.holiday) {
      hol.textContent = '🎉 ' + r.holiday;
      hol.classList.remove('hidden');
    } else {
      hol.classList.add('hidden');
    }
  } catch (e) {}
}
function tickClock() {
  const now = new Date();
  document.getElementById('homeClock').textContent = now.toLocaleTimeString('vi-VN');
  document.getElementById('homeSolar').textContent = now.toLocaleDateString('vi-VN', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
  });
  refreshHomeLunar();
  checkAlarms(now);
  renderHomeNextEvent();
}
setInterval(tickClock, 1000);

function renderHomeNextEvent() {
  const el = document.getElementById('homeNextEvent');
  if (!state.events || state.events.length === 0) {
    el.textContent = 'Chưa có sự kiện';
    return;
  }
  const today = new Date(); today.setHours(0,0,0,0);
  const items = state.events.map(ev => ({ ev, diff: calcEventDiffSync(ev, today) }))
    .filter(x => x.diff !== null)
    .sort((a,b) => a.diff - b.diff);
  if (!items.length) { el.textContent = 'Chưa có sự kiện'; return; }
  const first = items[0];
  const txt = first.diff === 0 ? 'Hôm nay! 🎉' : `${first.diff} ngày`;
  el.textContent = `${first.ev.name}\n${txt}`;
}

// ===== CALENDAR =====
let calYear = new Date().getFullYear();
let calMonth = new Date().getMonth() + 1; // 1..12
let selectedSolar = { day: new Date().getDate(), month: calMonth, year: calYear };

async function renderCalendar() {
  document.getElementById('calTitle').textContent = `Tháng ${calMonth}/${calYear}`;
  const grid = document.getElementById('calGrid');
  const daysInMonth = new Date(calYear, calMonth, 0).getDate();
  const firstDow = new Date(calYear, calMonth - 1, 1).getDay(); // 0=CN, 1=T2...
  // Chuyển về hệ T2=0 .. CN=6
  const offset = (firstDow + 6) % 7;

  let list = [];
  try {
    list = await invoke('get_month_calendar', { year: calYear, month: calMonth });
  } catch (e) {
    list = Array.from({length: daysInMonth}, (_, i) => ({
      solar_day: i+1, solar_month: calMonth, solar_year: calYear,
      lunar_day: i+1, lunar_month: calMonth, lunar_year: calYear, is_leap: false, holiday: ""
    }));
  }
  const map = {};
  list.forEach(x => map[x.solar_day] = x);

  const today = new Date();
  const isThisMonth = today.getFullYear() === calYear && (today.getMonth()+1) === calMonth;

  let html = '';
  for (let i = 0; i < offset; i++) html += '<div class="cal-cell empty"></div>';
  for (let d = 1; d <= daysInMonth; d++) {
    const info = map[d] || { lunar_day: d, lunar_month: calMonth, holiday: '' };
    const special = info.lunar_day === 1 || info.lunar_day === 15 || !!info.holiday;
    const isToday = isThisMonth && today.getDate() === d;
    const isSel = selectedSolar.day === d && selectedSolar.month === calMonth && selectedSolar.year === calYear;
    html += `<div class="cal-cell ${special ? 'special' : ''} ${isToday ? 'today' : ''} ${isSel ? 'selected' : ''}"
      onclick="selectCalDay(${d}, ${info.lunar_day}, ${info.lunar_month}, '${(info.holiday || '').replace(/'/g,"")}')">
      <span>${d}</span>
      <span class="lunar-num">${info.lunar_day === 1 ? info.lunar_month + '/' + (info.is_leap ? 'N' : '') : info.lunar_day}</span>
    </div>`;
  }
  grid.innerHTML = html;

  // Tự động hiển thị chi tiết ngày đang chọn nếu thuộc tháng này
  if (selectedSolar.month === calMonth && selectedSolar.year === calYear) {
    selectCalDay(selectedSolar.day);
  }
}
function changeMonth(delta) {
  calMonth += delta;
  if (calMonth < 1) { calMonth = 12; calYear -= 1; }
  if (calMonth > 12) { calMonth = 1; calYear += 1; }
  renderCalendar();
}
function goToday() {
  const t = new Date();
  calYear = t.getFullYear(); calMonth = t.getMonth() + 1;
  selectedSolar = { day: t.getDate(), month: calMonth, year: calYear };
  renderCalendar();
}
async function selectCalDay(day) {
  selectedSolar = { day, month: calMonth, year: calYear };
  renderCalendarHighlight();
  try {
    const r = await invoke('solar_to_lunar', { dd: day, mm: calMonth, yy: calYear });
    const dow = new Date(calYear, calMonth - 1, day).toLocaleDateString('vi-VN', { weekday: 'long' });
    document.getElementById('calDetail').innerHTML =
      `<b>${dow}, ${String(day).padStart(2,'0')}/${String(calMonth).padStart(2,'0')}/${calYear}</b>\n` +
      `🌙 Âm lịch: <b>${r.lunar_day}/${r.lunar_month}/${r.lunar_year}</b>${r.is_leap ? ' (Nhuận)' : ''}\n` +
      `Năm: ${r.year_can_chi} • ${r.month_can_chi} • Ngày: ${r.day_can_chi}` +
      (r.holiday ? `\n🎉 <b>${r.holiday}</b>` : '');
  } catch(e) {}
}
function renderCalendarHighlight() {
  const cells = document.querySelectorAll('#calGrid .cal-cell:not(.empty)');
  cells.forEach(c => {
    const d = parseInt(c.querySelector('span').textContent);
    c.classList.toggle('selected', d === selectedSolar.day);
  });
}

// ===== CONVERTER =====
async function convertSolarToLunar() {
  const d = parseInt(document.getElementById('convSDay').value);
  const m = parseInt(document.getElementById('convSMonth').value);
  const y = parseInt(document.getElementById('convSYear').value);
  if (!d || !m || !y) return;
  const r = await invoke('solar_to_lunar', { dd: d, mm: m, yy: y });
  document.getElementById('convSolarOut').textContent =
    `Dương ${d}/${m}/${y} → Âm ${r.lunar_day}/${r.lunar_month}/${r.lunar_year}${r.is_leap ? ' (Nhuận)' : ''} • ${r.day_can_chi}, ${r.year_can_chi}`;
}
async function convertLunarToSolar() {
  const d = parseInt(document.getElementById('convLDay').value);
  const m = parseInt(document.getElementById('convLMonth').value);
  const y = parseInt(document.getElementById('convLYear').value);
  const leap = document.getElementById('convLLeap').checked;
  const r = await invoke('lunar_to_solar', { lunarDay: d, lunarMonth: m, lunarYear: y, isLeap: leap });
  document.getElementById('convLunarOut').textContent = r.valid
    ? `Âm ${d}/${m}/${y}${leap ? ' (Nhuận)' : ''} → Dương ${String(r.day).padStart(2,'0')}/${String(r.month).padStart(2,'0')}/${r.year}`
    : '❌ Ngày âm không hợp lệ (tháng nhuận)';
}

// ===== EVENTS =====
document.getElementById('evCalendar').addEventListener('change', (e) => {
  const lunar = e.target.value === 'lunar';
  document.getElementById('evSolarBox').classList.toggle('hidden', lunar);
  document.getElementById('evLunarBox').classList.toggle('hidden', !lunar);
});
function typeLabel(t) {
  return { birthday:'🎂 Sinh nhật', death:'🕯 Ngày giỗ', anniversary:'💖 Kỉ niệm', appointment:'📌 Ngày hẹn' }[t] || 'Sự kiện';
}
function addEvent() {
  const name = document.getElementById('evName').value.trim();
  const type = document.getElementById('evType').value;
  const calendar = document.getElementById('evCalendar').value;
  const note = document.getElementById('evNote').value.trim();
  if (!name) return toast('Nhập tên sự kiện');

  const ev = { id: Date.now(), name, type, calendar, note };
  if (calendar === 'solar') {
    const d = document.getElementById('evDate').value;
    if (!d) return toast('Chọn ngày dương lịch');
    ev.date = d;
  } else {
    const ld = parseInt(document.getElementById('evLDay').value);
    const lm = parseInt(document.getElementById('evLMonth').value);
    const ly = parseInt(document.getElementById('evLYear').value) || 2000;
    const leap = document.getElementById('evLLeap').checked;
    if (!ld || !lm) return toast('Nhập ngày/tháng âm');
    ev.lunar_day = ld; ev.lunar_month = lm; ev.lunar_year = ly; ev.is_leap = leap;
  }
  state.events.push(ev);
  saveState();
  document.getElementById('evName').value = '';
  document.getElementById('evNote').value = '';
  renderEvents();
  toast('Đã lưu sự kiện');
}
function delEvent(id) {
  state.events = state.events.filter(e => e.id !== id);
  saveState(); renderEvents();
}
function calcEventDiffSync(ev, today) {
  if (ev.calendar === 'solar' && ev.date) {
    const p = ev.date.split('-').map(Number);
    let next = new Date(p[0], p[1]-1, p[2]);
    if (ev.type === 'appointment' && next < today) return null; // hẹn 1 lần
    if (next < today) {
      next.setFullYear(today.getFullYear());
      if (next < today) next.setFullYear(today.getFullYear() + 1);
    }
    return Math.round((next - today) / 86400000);
  }
  return null; // Lunar sẽ tính bất đồng bộ ở dưới
}
async function renderEvents() {
  const box = document.getElementById('eventList');
  const today = new Date(); today.setHours(0,0,0,0);
  const rows = [];

  for (const ev of state.events) {
    let diff = null;
    let solarStr = ev.date || '';
    if (ev.calendar === 'lunar') {
      try {
        const r = await invoke('next_lunar_solar', {
          lunarDay: ev.lunar_day, lunarMonth: ev.lunar_month, isLeap: !!ev.is_leap,
          curY: today.getFullYear(), curM: today.getMonth()+1, curD: today.getDate()
        });
        if (r.valid) {
          const target = new Date(r.year, r.month-1, r.day);
          diff = Math.round((target - today) / 86400000);
          solarStr = `${String(r.day).padStart(2,'0')}/${String(r.month).padStart(2,'0')}/${r.year}`;
        }
      } catch(e) {}
    } else {
      diff = calcEventDiffSync(ev, today);
    }
    rows.push({ ev, diff, solarStr });
  }

  rows.sort((a,b) => (a.diff ?? 99999) - (b.diff ?? 99999));

  box.innerHTML = rows.map(({ev, diff, solarStr}) => {
    const calText = ev.calendar === 'lunar'
      ? `Âm ${ev.lunar_day}/${ev.lunar_month}${ev.is_leap ? ' (N)' : ''}`
      : `Dương ${ev.date}`;
    const countText = diff === null ? 'Đã qua' : (diff === 0 ? '🎉 Hôm nay!' : `Còn ${diff} ngày`);
    return `<div class="ev-item">
      <div>
        <div class="ev-title">${ev.name}</div>
        <div class="ev-meta">${typeLabel(ev.type)} • ${calText}${solarStr && ev.calendar==='lunar' ? ' → '+solarStr : ''}${ev.note ? ' • '+ev.note : ''}</div>
      </div>
      <div class="ev-right">
        <div class="ev-count">${countText}</div>
        <button class="btn-danger" onclick="delEvent(${ev.id})">Xoá</button>
      </div>
    </div>`;
  }).join('') || '<div class="muted" style="margin-top:8px">Chưa có sự kiện nào</div>';
}

// ===== BACKUP / RESTORE =====
function exportData() {
  const txt = JSON.stringify(state, null, 2);
  navigator.clipboard?.writeText(txt).catch(()=>{});
  prompt('Sao chép đoạn JSON sau để sao lưu:', txt);
}
function importDataPrompt() {
  const txt = prompt('Dán JSON sao lưu vào đây:');
  if (!txt) return;
  try {
    const obj = JSON.parse(txt);
    state = Object.assign({}, DEFAULT_STATE, obj);
    saveState(); applyVisualSettings(); renderEvents(); renderNotes(); renderAlarms(); renderCalendar();
    toast('Khôi phục dữ liệu thành công');
  } catch(e) {
    toast('JSON không hợp lệ');
  }
}

// ===== STOPWATCH =====
let swRunning = false, swStart = 0, swElapsed = 0, swTimer = null, swLaps = [];
function fmtSW(ms) {
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const cs = Math.floor((ms % 1000) / 10);
  return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}.${String(cs).padStart(2,'0')}`;
}
function swRender() {
  document.getElementById('swDisplay').textContent = fmtSW(swElapsed + (swRunning ? Date.now()-swStart : 0));
}
function swToggle() {
  const btn = document.getElementById('swBtn');
  if (swRunning) {
    swElapsed += Date.now() - swStart;
    swRunning = false; clearInterval(swTimer);
    btn.textContent = 'Tiếp tục';
  } else {
    swStart = Date.now(); swRunning = true;
    swTimer = setInterval(swRender, 31);
    btn.textContent = 'Tạm dừng';
  }
  swRender();
}
function swLap() {
  if (!swRunning && swElapsed === 0) return;
  swLaps.unshift(swElapsed + (swRunning ? Date.now()-swStart : 0));
  document.getElementById('swLaps').innerHTML =
    swLaps.map((v,i) => `<li><span>Vòng ${swLaps.length-i}</span><span>${fmtSW(v)}</span></li>`).join('');
}
function swReset() {
  swRunning = false; clearInterval(swTimer);
  swElapsed = 0; swLaps = [];
  document.getElementById('swBtn').textContent = 'Bắt đầu';
  swRender();
  document.getElementById('swLaps').innerHTML = '';
}

// ===== TIMER =====
let tmInterval = null, tmRunning = false;
function setTimer(m, s) {
  document.getElementById('timerMin').value = m;
  document.getElementById('timerSec').value = s;
}
function quickStartTimer(m) {
  setTimer(m, 0);
  switchTab('tools');
  timerStart();
}
function timerStart() {
  if (tmRunning) return;
  const m = parseInt(document.getElementById('timerMin').value) || 0;
  const s = parseInt(document.getElementById('timerSec').value) || 0;
  const total = (m*60 + s) * 1000;
  if (total <= 0) return toast('Nhập thời gian > 0');
  tmRunning = true;
  const endAt = Date.now() + total;
  tmInterval = setInterval(() => {
    const left = endAt - Date.now();
    if (left <= 0) {
      clearInterval(tmInterval); tmRunning = false;
      document.getElementById('timerDisplay').textContent = '00:00';
      beep(4);
      toast('⏳ Hết giờ hẹn!');
      return;
    }
    const mm = Math.floor(left / 60000);
    const ss = Math.floor((left % 60000) / 1000);
    document.getElementById('timerDisplay').textContent =
      `${String(mm).padStart(2,'0')}:${String(ss).padStart(2,'0')}`;
  }, 250);
}
function timerStop() { clearInterval(tmInterval); tmRunning = false; }

// ===== ALARMS =====
let lastAlarmMin = '';
function renderAlarms() {
  const ul = document.getElementById('alarmList');
  ul.innerHTML = (state.alarms || []).map((a, i) => {
    const days = (a.days && a.days.length) ? a.days.map(d => ({'0':'CN','1':'T2','2':'T3','3':'T4','4':'T5','5':'T6','6':'T7'}[d])).join(', ') : 'Một lần';
    return `<li>
      <span><b>${a.time}</b> • ${a.label || 'Báo thức'} <small class="muted">(${days})</small></span>
      <span>
        <button class="btn-sm" onclick="toggleAlarm(${i})">${a.on ? 'Tắt' : 'Bật'}</button>
        <button class="btn-danger" onclick="delAlarm(${i})">Xoá</button>
      </span>
    </li>`;
  }).join('') || '<li class="muted">Chưa có báo thức</li>';
}
function addAlarm() {
  const time = document.getElementById('alarmTime').value;
  if (!time) return toast('Chọn giờ báo thức');
  const label = document.getElementById('alarmLabel').value.trim();
  const days = Array.from(document.querySelectorAll('#alarmDays input:checked')).map(c => c.value);
  state.alarms = state.alarms || [];
  state.alarms.push({ time, label, days, on: true });
  saveState(); renderAlarms();
  document.getElementById('alarmLabel').value = '';
  toast('Đã thêm báo thức');
}
function toggleAlarm(i) { state.alarms[i].on = !state.alarms[i].on; saveState(); renderAlarms(); }
function delAlarm(i) { state.alarms.splice(i, 1); saveState(); renderAlarms(); }
function checkAlarms(now) {
  const hm = String(now.getHours()).padStart(2,'0') + ':' + String(now.getMinutes()).padStart(2,'0');
  if (hm === lastAlarmMin) return;
  const dow = String(now.getDay()); // 0=CN
  (state.alarms || []).forEach(a => {
    if (!a.on || a.time !== hm) return;
    const matchDay = !a.days || a.days.length === 0 || a.days.includes(dow);
    if (matchDay) {
      lastAlarmMin = hm;
      beep(5);
      toast(`⏰ Báo thức: ${a.label || a.time}`);
    }
  });
}

// ===== NOTES =====
function renderNotes() {
  const box = document.getElementById('noteList');
  box.innerHTML = (state.notes || []).map((n, i) =>
    `<div class="note-item">
      <span>📌 ${n.text}</span>
      <button class="btn-danger" onclick="delNote(${i})">Xoá</button>
    </div>`
  ).join('') || '<div class="muted" style="margin-top:8px">Chưa có ghi chú</div>';
}
function addNote() {
  const inp = document.getElementById('noteInput');
  const t = inp.value.trim();
  if (!t) return;
  state.notes = state.notes || [];
  state.notes.unshift({ text: t, ts: Date.now() });
  inp.value = '';
  saveState(); renderNotes();
  toast('Đã lưu ghi chú');
}
function delNote(i) {
  state.notes.splice(i, 1); saveState(); renderNotes();
}

// ===== TEXT TOOLS =====
function txtOp(op) {
  const el = document.getElementById('txtBox');
  const out = document.getElementById('txtOut');
  const v = el.value;
  try {
    if (op === 'upper') out.textContent = v.toUpperCase();
    else if (op === 'lower') out.textContent = v.toLowerCase();
    else if (op === 'reverse') out.textContent = v.split('').reverse().join('');
    else if (op === 'count') {
      const chars = v.length;
      const words = v.trim() ? v.trim().split(/\s+/).length : 0;
      const lines = v ? v.split(/\r?\n/).length : 0;
      out.textContent = `Ký tự: ${chars} • Từ: ${words} • Dòng: ${lines}`;
    }
    else if (op === 'b64enc') out.textContent = btoa(unescape(encodeURIComponent(v)));
    else if (op === 'b64dec') out.textContent = decodeURIComponent(escape(atob(v.trim())));
    else if (op === 'urlenc') out.textContent = encodeURIComponent(v);
    else if (op === 'urldec') out.textContent = decodeURIComponent(v);
  } catch(e) {
    out.textContent = 'Lỗi xử lý: ' + e.message;
  }
}

// ===== PASSWORD GENERATOR =====
function genPassword() {
  const len = Math.max(6, Math.min(64, parseInt(document.getElementById('pwLen').value) || 16));
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?';
  let res = '';
  const arr = new Uint32Array(len);
  crypto.getRandomValues(arr);
  for (let i = 0; i < len; i++) res += chars[arr[i] % chars.length];
  document.getElementById('pwOut').textContent = res;
}
function copyPassword() {
  const p = document.getElementById('pwOut').textContent;
  if (!p || p === '--') return;
  navigator.clipboard?.writeText(p).then(() => toast('Đã copy mật khẩu')).catch(()=>{});
}

// ===== DEVICE INFO =====
async function loadDeviceInfo() {
  const el = document.getElementById('deviceInfo');
  let rustInfo = '';
  try { rustInfo = await invoke('get_device_info'); } catch(e) {}
  let battery = 'Không rõ';
  try {
    if (navigator.getBattery) {
      const b = await navigator.getBattery();
      battery = `${Math.round(b.level * 100)}% (${b.charging ? 'Đang sạc' : 'Dùng pin'})`;
    }
  } catch(e) {}
  el.textContent =
    `Rust Host: ${rustInfo}\n` +
    `Pin: ${battery}\n` +
    `CPU threads: ${navigator.hardwareConcurrency || '?'}\n` +
    `Màn hình: ${window.screen.width}x${window.screen.height} @${window.devicePixelRatio || 1}x\n` +
    `Ngôn ngữ: ${navigator.language}\n` +
    `Mạng: ${navigator.onLine ? 'Online' : 'Offline'}\n` +
    `UA: ${navigator.userAgent}`;
}

// ===== INIT =====
(async function init() {
  await loadState();
  applyVisualSettings();
  renderAlarms();
  renderNotes();
  renderEvents();
  await refreshHomeLunar(true);
  tickClock();
  genPassword();
  renderCalendar();
  window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
    if (state.settings.themeMode === 'auto') applyVisualSettings();
  });
})();