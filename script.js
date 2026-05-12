/* ============================================================
   EduBlend — Blended Course Module Designer
   Full Application Logic
   ============================================================ */

'use strict';

// ─── CONSTANTS ───────────────────────────────────────────────
const DAYS_BD = ['Saturday','Sunday','Monday','Tuesday','Wednesday','Thursday','Friday'];

const ACTIVITY_META = {
  lecture:    { label:'Live Lecture',     icon:'fa-chalkboard-teacher', color:'#1a6b3c', mode:'sync' },
  discussion: { label:'Live Discussion',  icon:'fa-comments',            color:'#0d5273', mode:'sync' },
  lab:        { label:'Virtual Lab',      icon:'fa-flask',               color:'#5c2e7e', mode:'sync' },
  workshop:   { label:'Workshop',         icon:'fa-users-cog',           color:'#7a3b19', mode:'sync' },
  video:      { label:'Video Lecture',    icon:'fa-video',               color:'#7a1a1a', mode:'async' },
  reading:    { label:'Reading/Article',  icon:'fa-book-open',           color:'#1a4060', mode:'async' },
  quiz:       { label:'Online Quiz',      icon:'fa-tasks',               color:'#2d6a2d', mode:'async' },
  forum:      { label:'Discussion Forum', icon:'fa-comment-dots',        color:'#4a1f6b', mode:'async' },
  assignment: { label:'Assignment',       icon:'fa-file-alt',            color:'#5c3317', mode:'async' },
  podcast:    { label:'Podcast/Audio',    icon:'fa-headphones',          color:'#1a5c4a', mode:'async' },
};

// ─── STATE ───────────────────────────────────────────────────
const state = {
  activities: [],          // { id, type, mode, name, duration, platform, day, time, graded, notes }
  pendingType: null,
  pendingMode: null,
  pendingDay: null,
  editId: null,
  nextId: 1,
};

// ─── DOM REFS ────────────────────────────────────────────────
const weekGrid       = document.getElementById('weekGrid');
const modalOverlay   = document.getElementById('modalOverlay');
const actModal       = document.getElementById('activityModal');
const modalTitle     = document.getElementById('modalTitle');
const fName          = document.getElementById('actName');
const fDuration      = document.getElementById('actDuration');
const fPlatform      = document.getElementById('actPlatform');
const fDay           = document.getElementById('actDay');
const fTime          = document.getElementById('actTime');
const fGraded        = document.getElementById('actGraded');
const fNotes         = document.getElementById('actNotes');
const toast          = document.getElementById('toast');

// ─── INIT ────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  buildWeekGrid();
  bindPaletteCards();
  bindNavTabs();
  bindModalActions();
  bindHeaderActions();
  bindExportActions();
  bindInfoBarListeners();
  updateAll();
  loadFromStorage();
});

// ─── BUILD WEEK GRID ─────────────────────────────────────────
function buildWeekGrid() {
  weekGrid.innerHTML = '';
  DAYS_BD.forEach((day, idx) => {
    const col = document.createElement('div');
    col.className = 'day-column';
    col.dataset.day = idx;

    col.innerHTML = `
      <div class="day-header">
        <span class="day-name">${day}</span>
        <span class="day-total" id="dayTotal-${idx}">—</span>
      </div>
      <div class="day-drop-zone" id="dropZone-${idx}">
        <div class="drop-hint">
          <i class="fas fa-plus-circle"></i>
          <span>Drop or click + to add</span>
        </div>
      </div>
    `;

    // Drag-over events
    col.addEventListener('dragover', e => { e.preventDefault(); col.classList.add('drag-over'); });
    col.addEventListener('dragleave', () => col.classList.remove('drag-over'));
    col.addEventListener('drop', e => {
      e.preventDefault();
      col.classList.remove('drag-over');
      const type = e.dataTransfer.getData('actType');
      const mode = e.dataTransfer.getData('actMode');
      if (type) openModal(type, mode, idx);
    });

    weekGrid.appendChild(col);
  });
}

// ─── RENDER ACTIVITIES ───────────────────────────────────────
function renderActivities() {
  // Reset drop zones
  DAYS_BD.forEach((_, idx) => {
    const zone = document.getElementById(`dropZone-${idx}`);
    if (!zone) return;
    // Keep hint but remove activity items
    const items = zone.querySelectorAll('.activity-item');
    items.forEach(el => el.remove());
    // Show/hide hint
    const hint = zone.querySelector('.drop-hint');
    const dayActs = state.activities.filter(a => a.day === idx);
    if (hint) hint.style.display = dayActs.length ? 'none' : 'flex';
  });

  // Add activity items
  state.activities.forEach(act => {
    const zone = document.getElementById(`dropZone-${act.day}`);
    if (!zone) return;
    const meta = ACTIVITY_META[act.type] || ACTIVITY_META.lecture;
    const el = createActivityEl(act, meta);
    zone.appendChild(el);
  });

  // Update day totals
  DAYS_BD.forEach((_, idx) => {
    const acts = state.activities.filter(a => a.day === idx);
    const mins = acts.reduce((s, a) => s + (a.duration || 0), 0);
    const el = document.getElementById(`dayTotal-${idx}`);
    if (el) el.textContent = mins ? minsToHm(mins) : '—';
  });
}

function createActivityEl(act, meta) {
  const el = document.createElement('div');
  el.className = `activity-item ${act.mode}`;
  el.dataset.id = act.id;
  el.innerHTML = `
    <div class="activity-inner">
      <span class="act-type-badge">${meta.label}</span>
      <span class="act-name">${escHtml(act.name)}</span>
      <div class="act-meta">
        <i class="fas fa-clock"></i> ${minsToHm(act.duration)}
        ${act.time ? `&nbsp;·&nbsp;<i class="fas fa-play"></i> ${act.time}` : ''}
        ${act.platform ? `&nbsp;·&nbsp;<i class="fas fa-desktop"></i> ${escHtml(act.platform)}` : ''}
        ${act.graded === 'yes' ? `&nbsp;·&nbsp;<i class="fas fa-star" style="color:#e8b84b"></i>` : ''}
      </div>
    </div>
    <button class="activity-delete" data-id="${act.id}" title="Remove"><i class="fas fa-times"></i></button>
  `;

  // Delete
  el.querySelector('.activity-delete').addEventListener('click', e => {
    e.stopPropagation();
    removeActivity(act.id);
  });

  // Edit on click
  el.addEventListener('click', () => openEditModal(act.id));
  return el;
}

// ─── BALANCE CALCULATIONS ────────────────────────────────────
function calcBalance() {
  const target = parseFloat(document.getElementById('totalHours').value || 6) * 60;
  const syncActs = state.activities.filter(a => a.mode === 'sync');
  const asyncActs = state.activities.filter(a => a.mode === 'async');
  const syncMins = syncActs.reduce((s, a) => s + a.duration, 0);
  const asyncMins = asyncActs.reduce((s, a) => s + a.duration, 0);
  const total = syncMins + asyncMins;
  return { syncMins, asyncMins, total, target };
}

function updateBalance() {
  const { syncMins, asyncMins, total, target } = calcBalance();

  document.getElementById('statTotal').textContent = minsToHm(total);
  document.getElementById('statSync').textContent  = minsToHm(syncMins);
  document.getElementById('statAsync').textContent = minsToHm(asyncMins);

  const totalPct   = target > 0 ? Math.min((total / target) * 100, 100) : 0;
  const syncPctOf  = total > 0 ? Math.round((syncMins / total) * 100) : 0;
  const asyncPctOf = total > 0 ? Math.round((asyncMins / total) * 100) : 0;

  document.getElementById('barTotal').style.width   = totalPct + '%';
  document.getElementById('barSync').style.width    = syncPctOf + '%';
  document.getElementById('barAsync').style.width   = asyncPctOf + '%';

  document.getElementById('statTotalPct').textContent = `${Math.round(totalPct)}% of target`;
  document.getElementById('statSyncPct').textContent  = `${syncPctOf}% of total`;
  document.getElementById('statAsyncPct').textContent = `${asyncPctOf}% of total`;

  // Recommendation
  const rec = document.getElementById('balanceRec');
  if (total === 0) {
    rec.className = 'balance-recommendation';
    rec.innerHTML = `<i class="fas fa-info-circle"></i><p>Add activities to see balance recommendations.</p>`;
  } else if (syncPctOf > 70) {
    rec.className = 'balance-recommendation rec-warn';
    rec.innerHTML = `<i class="fas fa-exclamation-triangle"></i><p>Too many synchronous activities (${syncPctOf}%). Add async resources like readings, videos, or quizzes to improve flexibility.</p>`;
  } else if (asyncPctOf > 80) {
    rec.className = 'balance-recommendation rec-warn';
    rec.innerHTML = `<i class="fas fa-exclamation-triangle"></i><p>Too many asynchronous activities (${asyncPctOf}%). Add some live sessions for real-time interaction and engagement.</p>`;
  } else if (totalPct < 60) {
    rec.className = 'balance-recommendation';
    rec.innerHTML = `<i class="fas fa-info-circle"></i><p>Only ${Math.round(totalPct)}% of target hours scheduled. Consider adding more activities to reach your ${minsToHm(parseInt(document.getElementById('totalHours').value) * 60)} goal.</p>`;
  } else {
    rec.className = 'balance-recommendation rec-good';
    rec.innerHTML = `<i class="fas fa-check-circle"></i><p>Great balance! ${syncPctOf}% sync / ${asyncPctOf}% async — ideal for a blended learning experience.</p>`;
  }

  updateBreakdown();
}

function updateBreakdown() {
  const breakdown = document.getElementById('breakdownList');
  const counts = {};
  const times  = {};

  state.activities.forEach(a => {
    counts[a.type] = (counts[a.type] || 0) + 1;
    times[a.type]  = (times[a.type] || 0) + a.duration;
  });

  if (Object.keys(counts).length === 0) {
    breakdown.innerHTML = '<p class="empty-note">No activities yet.</p>';
    return;
  }

  breakdown.innerHTML = Object.entries(counts).map(([type, count]) => {
    const meta = ACTIVITY_META[type] || {};
    return `
      <div class="breakdown-item">
        <div class="breakdown-icon" style="background:${meta.color}">
          <i class="fas ${meta.icon}"></i>
        </div>
        <span class="breakdown-name">${meta.label}</span>
        <span class="breakdown-count">${count}×</span>
        <span class="breakdown-time">${minsToHm(times[type])}</span>
      </div>
    `;
  }).join('');
}

// ─── OVERVIEW UPDATE ─────────────────────────────────────────
function updateOverview() {
  const { syncMins, asyncMins, total, target } = calcBalance();
  const titleEl = document.getElementById('ovModuleTitle');
  const modTitle = document.getElementById('moduleTitle').value || 'Untitled Module';
  const weekNo   = document.getElementById('moduleWeek').value || 1;

  if (titleEl) titleEl.textContent = modTitle;
  document.getElementById('ovWeekBadge').textContent = `Week ${weekNo}`;
  document.getElementById('ovTotal').textContent  = minsToHm(total);
  document.getElementById('ovSync').textContent   = minsToHm(syncMins);
  document.getElementById('ovAsync').textContent  = minsToHm(asyncMins);
  document.getElementById('ovCount').textContent  = state.activities.length;

  // Donut
  const circumference = 2 * Math.PI * 60; // r=60 → ~377
  const totalPct  = target > 0 ? Math.min(total / target, 1) : 0;
  const syncPct   = target > 0 ? Math.min(syncMins / target, 1) : 0;
  const asyncPct  = target > 0 ? Math.min(asyncMins / target, 1) : 0;

  const syncLen  = syncPct  * circumference;
  const asyncLen = asyncPct * circumference;
  const syncOffset  = 0;
  const asyncOffset = -syncLen;

  const ds = document.getElementById('donutSync');
  const da = document.getElementById('donutAsync');
  if (ds) {
    ds.style.strokeDasharray  = `${syncLen} ${circumference}`;
    ds.style.strokeDashoffset = `0`;
  }
  if (da) {
    da.style.strokeDasharray  = `${asyncLen} ${circumference}`;
    da.style.strokeDashoffset = `${asyncOffset}`;
  }

  document.getElementById('donutPct').textContent = `${Math.round(totalPct * 100)}%`;

  const syncPctOf  = total > 0 ? Math.round((syncMins / total) * 100) : 0;
  const asyncPctOf = total > 0 ? Math.round((asyncMins / total) * 100) : 0;
  const remaining  = Math.max(0, 100 - Math.round(totalPct * 100));

  document.getElementById('clSync').textContent   = syncPctOf + '%';
  document.getElementById('clAsync').textContent  = asyncPctOf + '%';
  document.getElementById('clRemain').textContent = remaining + '%';

  // Day summary
  const daySummary = document.getElementById('daySummary');
  const maxDayMins = Math.max(...DAYS_BD.map((_, i) =>
    state.activities.filter(a => a.day === i).reduce((s, a) => s + a.duration, 0)
  ), 1);

  daySummary.innerHTML = DAYS_BD.map((day, idx) => {
    const acts = state.activities.filter(a => a.day === idx);
    const mins = acts.reduce((s, a) => s + a.duration, 0);
    const pct  = (mins / maxDayMins) * 100;
    return `
      <div class="day-sum-card">
        <span class="ds-name">${day.slice(0,3)}</span>
        <span class="ds-count">${acts.length}</span>
        <span class="ds-time">${mins ? minsToHm(mins) : '—'}</span>
        <div class="ds-bar"><div class="ds-bar-fill" style="width:${pct}%"></div></div>
      </div>
    `;
  }).join('');
}

// ─── EXPORT PREVIEW ──────────────────────────────────────────
function updateExportPreview() {
  const title  = document.getElementById('moduleTitle').value || 'Untitled Module';
  const course = document.getElementById('moduleCourse').value || '';
  const week   = document.getElementById('moduleWeek').value || 1;
  const { syncMins, asyncMins, total } = calcBalance();

  let text = `╔══════════════════════════════════════════════╗\n`;
  text    += `║   BLENDED COURSE MODULE PLAN                 ║\n`;
  text    += `╚══════════════════════════════════════════════╝\n\n`;
  text    += `Module  : ${title}\n`;
  if (course) text += `Course  : ${course}\n`;
  text    += `Week    : ${week}\n`;
  text    += `Total   : ${minsToHm(total)} (Sync: ${minsToHm(syncMins)} | Async: ${minsToHm(asyncMins)})\n\n`;

  DAYS_BD.forEach((day, idx) => {
    const acts = state.activities.filter(a => a.day === idx);
    if (!acts.length) return;
    text += `─── ${day.toUpperCase()} ──────────────────────────\n`;
    acts.forEach(a => {
      const meta = ACTIVITY_META[a.type] || {};
      text += `  [${a.mode.toUpperCase()}] ${a.name}\n`;
      text += `         Type: ${meta.label} | Duration: ${minsToHm(a.duration)}`;
      if (a.time) text += ` | Time: ${a.time}`;
      if (a.platform) text += ` | Platform: ${a.platform}`;
      if (a.graded === 'yes') text += ` | ★ Graded`;
      text += '\n';
      if (a.notes) text += `         Notes: ${a.notes}\n`;
    });
    text += '\n';
  });

  const pre = document.getElementById('exportPreview');
  if (pre) pre.textContent = text;
  return text;
}

// ─── MODAL ───────────────────────────────────────────────────
function openModal(type, mode, dayIdx) {
  state.pendingType = type;
  state.pendingMode = mode;
  state.pendingDay  = dayIdx;
  state.editId = null;

  const meta = ACTIVITY_META[type] || {};
  modalTitle.textContent = `Add ${meta.label}`;
  fName.value     = '';
  fDuration.value = defaultDuration(type);
  fPlatform.value = defaultPlatform(type);
  fDay.value      = dayIdx;
  fTime.value     = '09:00';
  fGraded.value   = 'no';
  fNotes.value    = '';

  document.getElementById('modalSave').innerHTML = '<i class="fas fa-check"></i> Add Activity';
  showModal();
}

function openEditModal(id) {
  const act = state.activities.find(a => a.id === id);
  if (!act) return;
  const meta = ACTIVITY_META[act.type] || {};

  state.pendingType = act.type;
  state.pendingMode = act.mode;
  state.editId = id;

  modalTitle.textContent = `Edit ${meta.label}`;
  fName.value     = act.name;
  fDuration.value = act.duration;
  fPlatform.value = act.platform || '';
  fDay.value      = act.day;
  fTime.value     = act.time || '09:00';
  fGraded.value   = act.graded || 'no';
  fNotes.value    = act.notes || '';

  document.getElementById('modalSave').innerHTML = '<i class="fas fa-check"></i> Save Changes';
  showModal();
}

function showModal()  { modalOverlay.classList.add('active'); fName.focus(); }
function closeModal() { modalOverlay.classList.remove('active'); }

function saveModal() {
  const name = fName.value.trim();
  if (!name) { showToast('Please enter an activity name.', 'error'); fName.focus(); return; }

  if (state.editId) {
    const idx = state.activities.findIndex(a => a.id === state.editId);
    if (idx > -1) {
      state.activities[idx] = {
        ...state.activities[idx],
        name:     name,
        duration: parseInt(fDuration.value) || 60,
        platform: fPlatform.value.trim(),
        day:      parseInt(fDay.value),
        time:     fTime.value,
        graded:   fGraded.value,
        notes:    fNotes.value.trim(),
      };
      showToast('Activity updated.', 'success');
    }
  } else {
    const act = {
      id:       state.nextId++,
      type:     state.pendingType,
      mode:     state.pendingMode,
      name:     name,
      duration: parseInt(fDuration.value) || 60,
      platform: fPlatform.value.trim(),
      day:      parseInt(fDay.value),
      time:     fTime.value,
      graded:   fGraded.value,
      notes:    fNotes.value.trim(),
    };
    state.activities.push(act);
    showToast(`"${name}" added.`, 'success');
  }

  closeModal();
  updateAll();
  saveToStorage();
}

// ─── ADD / REMOVE ────────────────────────────────────────────
function removeActivity(id) {
  const idx = state.activities.findIndex(a => a.id === id);
  if (idx > -1) {
    const name = state.activities[idx].name;
    state.activities.splice(idx, 1);
    updateAll();
    saveToStorage();
    showToast(`"${name}" removed.`, 'error');
  }
}

// ─── UPDATE ALL ──────────────────────────────────────────────
function updateAll() {
  renderActivities();
  updateBalance();
  updateOverview();
  updateExportPreview();
}

// ─── BIND: PALETTE CARDS ─────────────────────────────────────
function bindPaletteCards() {
  document.querySelectorAll('.palette-card').forEach(card => {
    const type = card.dataset.type;
    const mode = card.dataset.mode;

    // Drag start
    card.addEventListener('dragstart', e => {
      e.dataTransfer.setData('actType', type);
      e.dataTransfer.setData('actMode', mode);
      card.classList.add('dragging');
    });
    card.addEventListener('dragend', () => card.classList.remove('dragging'));

    // Quick add button
    card.querySelector('.quick-add').addEventListener('click', () => {
      openModal(type, mode, 0); // Default to Saturday
    });
  });
}

// ─── BIND: NAV TABS ──────────────────────────────────────────
function bindNavTabs() {
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`tab-${tab}`).classList.add('active');
      if (tab === 'overview') updateOverview();
      if (tab === 'export')   updateExportPreview();
    });
  });
}

// ─── BIND: MODAL ACTIONS ─────────────────────────────────────
function bindModalActions() {
  document.getElementById('modalClose').addEventListener('click', closeModal);
  document.getElementById('modalCancel').addEventListener('click', closeModal);
  document.getElementById('modalSave').addEventListener('click', saveModal);
  modalOverlay.addEventListener('click', e => { if (e.target === modalOverlay) closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
}

// ─── BIND: HEADER ACTIONS ────────────────────────────────────
function bindHeaderActions() {
  document.getElementById('clearBtn').addEventListener('click', () => {
    if (state.activities.length === 0) { showToast('No activities to clear.'); return; }
    if (confirm('Clear all activities from this module?')) {
      state.activities = [];
      updateAll();
      saveToStorage();
      showToast('Module cleared.', 'error');
    }
  });

  document.getElementById('saveBtn').addEventListener('click', () => {
    saveToStorage();
    showToast('Module saved successfully!', 'success');
  });
}

// ─── BIND: EXPORT ACTIONS ────────────────────────────────────
function bindExportActions() {
  document.getElementById('expJSON').querySelector('button').addEventListener('click', () => {
    const data = {
      title:      document.getElementById('moduleTitle').value,
      course:     document.getElementById('moduleCourse').value,
      week:       document.getElementById('moduleWeek').value,
      totalHours: document.getElementById('totalHours').value,
      activities: state.activities,
      objectives: document.getElementById('objectivesArea').value,
      exported:   new Date().toISOString(),
    };
    downloadFile('module-plan.json', JSON.stringify(data, null, 2), 'application/json');
    showToast('JSON downloaded!', 'success');
  });

  document.getElementById('expCSV').querySelector('button').addEventListener('click', () => {
    const rows = [['Day','Type','Mode','Name','Duration(min)','Time','Platform','Graded','Notes']];
    state.activities.forEach(a => {
      rows.push([
        DAYS_BD[a.day], a.type, a.mode, a.name, a.duration,
        a.time, a.platform, a.graded, a.notes
      ]);
    });
    const csv = rows.map(r => r.map(c => `"${String(c||'').replace(/"/g,'""')}"`).join(',')).join('\n');
    downloadFile('module-plan.csv', csv, 'text/csv');
    showToast('CSV downloaded!', 'success');
  });

  document.getElementById('expText').querySelector('button').addEventListener('click', () => {
    const text = updateExportPreview();
    navigator.clipboard.writeText(text).then(() => {
      showToast('Copied to clipboard!', 'success');
    }).catch(() => {
      showToast('Copy failed. Try manual copy.', 'error');
    });
  });

  document.getElementById('expPrint').querySelector('button').addEventListener('click', () => {
    window.print();
  });

  document.getElementById('copyPreview').addEventListener('click', () => {
    const text = document.getElementById('exportPreview').textContent;
    navigator.clipboard.writeText(text).then(() => showToast('Copied!', 'success'));
  });
}

// ─── BIND: INFO BAR LISTENERS ────────────────────────────────
function bindInfoBarListeners() {
  ['moduleTitle','moduleCourse','moduleWeek','totalHours'].forEach(id => {
    document.getElementById(id).addEventListener('input', () => {
      updateBalance();
      updateOverview();
      updateExportPreview();
    });
  });
}

// ─── STORAGE ─────────────────────────────────────────────────
function saveToStorage() {
  try {
    const data = {
      activities: state.activities,
      nextId:     state.nextId,
      title:      document.getElementById('moduleTitle').value,
      course:     document.getElementById('moduleCourse').value,
      week:       document.getElementById('moduleWeek').value,
      totalHours: document.getElementById('totalHours').value,
      objectives: document.getElementById('objectivesArea').value,
    };
    sessionStorage.setItem('edublend_module', JSON.stringify(data));
  } catch(e) { /* storage unavailable */ }
}

function loadFromStorage() {
  try {
    const raw = sessionStorage.getItem('edublend_module');
    if (!raw) return;
    const data = JSON.parse(raw);
    if (data.activities) state.activities = data.activities;
    if (data.nextId)     state.nextId = data.nextId;
    if (data.title)      document.getElementById('moduleTitle').value = data.title;
    if (data.course)     document.getElementById('moduleCourse').value = data.course;
    if (data.week)       document.getElementById('moduleWeek').value = data.week;
    if (data.totalHours) document.getElementById('totalHours').value = data.totalHours;
    if (data.objectives) document.getElementById('objectivesArea').value = data.objectives;
    updateAll();
  } catch(e) { /* corrupt storage */ }
}

// ─── HELPERS ─────────────────────────────────────────────────
function minsToHm(mins) {
  if (!mins || mins < 0) return '0h 0m';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function escHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function defaultDuration(type) {
  const map = {
    lecture:60, discussion:45, lab:90, workshop:120,
    video:30, reading:45, quiz:20, forum:30, assignment:90, podcast:25,
  };
  return map[type] || 60;
}

function defaultPlatform(type) {
  const map = {
    lecture:'Zoom', discussion:'Google Meet', lab:'Virtual Lab Platform',
    workshop:'MS Teams', video:'YouTube / Moodle', reading:'Moodle',
    quiz:'Google Forms', forum:'Moodle Forum', assignment:'Google Classroom', podcast:'Anchor FM',
  };
  return map[type] || '';
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

let toastTimer;
function showToast(msg, type = 'info') {
  const icons = { success:'✓', error:'✕', info:'ℹ' };
  toast.innerHTML = `<span>${icons[type] || 'ℹ'}</span> ${msg}`;
  toast.className = `toast show ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
}