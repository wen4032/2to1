'use strict';

/* =====================================================================
   跳绳记录 · 基础层
   utils / 存储 / 声音 / 振动 / 弹窗 / 路由
   ===================================================================== */

var LS_KEY = 'rope_record_v1';
var APP_VER = 1;

function $(s, r) { return (r || document).querySelector(s); }
function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function uid(p) {
  return (p || 'x') + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

/* ---------------- 日期 ---------------- */
function pad2(n) { return n < 10 ? '0' + n : '' + n; }
function todayStr() {
  var d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function parseDate(s) {
  var p = String(s).split('-');
  return new Date(+p[0], +p[1] - 1, +p[2]);
}
function fmtCN(s) {
  var d = parseDate(s);
  var w = '日一二三四五六'[d.getDay()];
  return (d.getMonth() + 1) + '月' + d.getDate() + '日 周' + w;
}
function fmtMD(s) {
  var d = parseDate(s);
  return (d.getMonth() + 1) + '/' + d.getDate();
}
function isToday(s) { return s === todayStr(); }

/* ---------------- 数据 ---------------- */
var DB = null;

function blankDB() {
  var cid = uid('c');
  return {
    v: APP_VER,
    school: '南头镇初级中学',
    classes: [{ id: cid, name: '初一(1)班', students: [] }],
    activeId: cid,
    records: [],
    settings: { sound: true, vibrate: true }
  };
}

function loadDB() {
  var raw = null;
  try { raw = localStorage.getItem(LS_KEY); } catch (e) { }
  if (!raw) { DB = blankDB(); saveDB(); return; }
  try {
    var d = JSON.parse(raw);
    if (!d || !Array.isArray(d.classes) || !d.classes.length) throw new Error('bad');
    DB = d;
    DB.records = Array.isArray(DB.records) ? DB.records : [];
    DB.settings = DB.settings || { sound: true, vibrate: true };
    DB.school = DB.school || '南头镇初级中学';
    DB.classes.forEach(function (c) {
      c.id = c.id || uid('c');
      c.students = Array.isArray(c.students) ? c.students : [];
      c.students.forEach(function (s) {
        s.id = s.id || uid('s');
        s.gender = (s.gender === '女') ? '女' : '男';
        s.no = String(s.no == null ? '' : s.no);
      });
    });
    if (!DB.classes.some(function (c) { return c.id === DB.activeId; })) {
      DB.activeId = DB.classes[0].id;
    }
  } catch (e) {
    DB = blankDB();
    saveDB();
  }
}

var saveTimer = null;
function saveDB() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(function () {
    try { localStorage.setItem(LS_KEY, JSON.stringify(DB)); }
    catch (e) { toast('存储空间不足，请先导出备份'); }
  }, 60);
}
function saveNow() {
  clearTimeout(saveTimer);
  try { localStorage.setItem(LS_KEY, JSON.stringify(DB)); } catch (e) { }
}

function curClass() {
  return DB.classes.filter(function (c) { return c.id === DB.activeId; })[0] || DB.classes[0];
}
function classById(id) {
  return DB.classes.filter(function (c) { return c.id === id; })[0];
}
function numOf(no) {
  var n = parseInt(String(no == null ? '' : no).replace(/[^\d]/g, ''), 10);
  return isNaN(n) ? 999999 : n;
}
function sortedStudents(c) {
  return c.students.slice().sort(function (a, b) {
    var d = numOf(a.no) - numOf(b.no);
    if (d) return d;
    return String(a.name).localeCompare(String(b.name), 'zh');
  });
}
function findStudent(cid, sid) {
  var c = classById(cid);
  if (!c) return null;
  return c.students.filter(function (s) { return s.id === sid; })[0] || null;
}

/* ---------------- 成绩查询 ---------------- */
function recsOf(cid, date) {
  return DB.records.filter(function (r) { return r.classId === cid && r.date === date; });
}
/** 某天某班：studentId -> [记录...]（按时间升序） */
function dayMap(cid, date) {
  var m = {};
  recsOf(cid, date).slice().sort(function (a, b) { return a.ts - b.ts; })
    .forEach(function (r) {
      (m[r.studentId] = m[r.studentId] || []).push(r);
    });
  return m;
}
function dayBest(cid, date, sid) {
  var list = dayMap(cid, date)[sid];
  if (!list || !list.length) return null;
  return list.reduce(function (mx, r) { return r.value > mx ? r.value : mx; }, -1);
}
/** 某学生在这天之前（不含当天）的最好成绩 */
function bestBefore(cid, sid, date) {
  var m = null;
  DB.records.forEach(function (r) {
    if (r.classId === cid && r.studentId === sid && r.date < date) {
      if (m == null || r.value > m) m = r.value;
    }
  });
  return m;
}
/** 某学生的历史最好成绩（含全部日期） */
function personalBest(cid, sid) {
  var m = null;
  DB.records.forEach(function (r) {
    if (r.classId === cid && r.studentId === sid) {
      if (m == null || r.value > m) m = r.value;
    }
  });
  return m;
}
/** 与基准比较的小箭头：进步绿色 ↑，退步灰色 ↓ */
function deltaBadge(cur, base) {
  if (cur == null || base == null) return '';
  var d = cur - base;
  if (d > 0) return '<span class="up">↑' + d + '</span>';
  if (d < 0) return '<span class="down">↓' + (-d) + '</span>';
  return '';
}
function datesOf(cid) {
  var set = {};
  DB.records.forEach(function (r) { if (r.classId === cid) set[r.date] = 1; });
  return Object.keys(set).sort();
}
/** 总表：studentId -> date -> 最好成绩 */
function totalMap(cid) {
  var m = {};
  DB.records.forEach(function (r) {
    if (r.classId !== cid) return;
    var row = m[r.studentId] = m[r.studentId] || {};
    if (row[r.date] == null || r.value > row[r.date]) row[r.date] = r.value;
  });
  return m;
}
function addRecord(cid, sid, date, value, mode, seconds) {
  DB.records.push({
    id: uid('r'), classId: cid, studentId: sid, date: date,
    value: Math.max(0, Math.round(value)), ts: Date.now(),
    mode: mode || 'class', seconds: seconds || 60
  });
  saveDB();
}
function delRecord(rid) {
  DB.records = DB.records.filter(function (r) { return r.id !== rid; });
  saveDB();
}

/* ---------------- 声音 ---------------- */
var AC = null;
function audioCtx() {
  if (!AC) {
    var C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    try { AC = new C(); } catch (e) { return null; }
  }
  if (AC.state === 'suspended') { try { AC.resume(); } catch (e) { } }
  return AC;
}
function tone(freq, dur, type, vol, delay) {
  if (!DB.settings.sound) return;
  var ctx = audioCtx();
  if (!ctx) return;
  var t0 = ctx.currentTime + (delay || 0);
  var osc = ctx.createOscillator();
  var g = ctx.createGain();
  osc.type = type || 'square';
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol == null ? 0.22 : vol, t0 + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g); g.connect(ctx.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}
/** 计一次：短促刺耳的高频「嘀」 */
function sndCount() { tone(2100, 0.045, 'square', 0.3); }
/** 读秒：中频 */
function sndTick() { tone(880, 0.09, 'square', 0.16); }
/** 开始 */
function sndGo() { tone(1180, 0.14, 'square', 0.2); tone(1560, 0.12, 'square', 0.16, 0.1); }
/** 最后十秒提示 */
function sndWarn() { tone(1500, 0.05, 'square', 0.2); }
/** 结束 */
function sndEnd() {
  tone(760, 0.13, 'square', 0.24);
  tone(600, 0.13, 'square', 0.24, 0.14);
  tone(420, 0.42, 'square', 0.26, 0.28);
}

function vibrate(p) {
  if (!DB.settings.vibrate) return;
  try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { }
}

/* ------------ iOS 首次触摸解锁音频 ------------ */
document.addEventListener('pointerdown', function unlock() {
  audioCtx();
  document.removeEventListener('pointerdown', unlock);
}, { once: true });

/* ---------------- toast ---------------- */
var toastTimer = null;
function toast(msg) {
  var t = $('#toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.classList.remove('show'); }, 1900);
}

/* ---------------- 弹窗 ---------------- */
var Modal = {
  open: function (html, opt) {
    opt = opt || {};
    var mask = document.createElement('div');
    mask.className = 'mask' + (opt.center ? ' center' : '');
    mask.innerHTML = '<div class="sheet">' + html + '</div>';
    document.getElementById('modalRoot').appendChild(mask);
    var sheet = mask.querySelector('.sheet');

    function close() {
      if (!mask.parentNode) return;
      mask.remove();
      if (opt.onClose) opt.onClose();
    }
    mask.addEventListener('click', function (e) {
      if (e.target === mask && !opt.locked) close();
    });
    var x = mask.querySelector('[data-close]');
    if (x) x.addEventListener('click', close);
    if (opt.autoFocus) {
      var f = mask.querySelector('.input');
      if (f) setTimeout(function () { f.focus(); }, 60);
    }
    return { el: sheet, mask: mask, close: close };
  },
  confirm: function (opt) {
    return new Promise(function (resolve) {
      var m = Modal.open(
        '<div class="sheet-h"><div class="sheet-t">' + esc(opt.title) + '</div></div>' +
        '<div class="help" style="margin-bottom:16px">' + (opt.html || '') + '</div>' +
        '<div class="row" style="gap:9px">' +
        '<button class="btn grow ghost" data-no>取消</button>' +
        '<button class="btn grow ' + (opt.danger ? 'danger' : 'primary') + '" data-yes>' + esc(opt.ok || '确定') + '</button>' +
        '</div>', { center: true, onClose: function () { resolve(false); } });
      m.el.querySelector('[data-no]').onclick = function () { resolve(false); m.close(); };
      m.el.querySelector('[data-yes]').onclick = function () { resolve(true); m.close(); };
    });
  },
  /** 输入一个数字：返回 Promise<number|null> */
  askNumber: function (opt) {
    return new Promise(function (resolve) {
      var m = Modal.open(
        '<div class="sheet-h"><div class="sheet-t">' + esc(opt.title) + '</div>' +
        '<button class="xbtn" data-close>×</button></div>' +
        '<div class="field"><label>' + esc(opt.label || '个数') + '</label>' +
        '<input class="input" type="number" inputmode="numeric" value="' + (opt.value == null ? '' : opt.value) + '" placeholder="' + esc(opt.ph || '') + '"></div>' +
        '<div class="row" style="gap:9px;margin-top:4px">' +
        (opt.extra || '') +
        '<button class="btn grow primary" data-ok>保存</button></div>',
        { center: true, autoFocus: true, onClose: function () { resolve(null); } });
      var inp = m.el.querySelector('.input');
      m.el.querySelector('[data-ok]').onclick = function () {
        var v = inp.value.trim();
        if (v === '') { toast('请输入成绩'); return; }
        resolve(parseFloat(v)); m.close();
      };
      inp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') m.el.querySelector('[data-ok]').click();
      });
    });
  }
};

/* ---------------- 程序状态 & 路由 ---------------- */
var UI = {
  page: 'roster',
  scoreTab: 'day',
  date: todayStr(),
  testScope: 'all',   // all | male | female | custom（全班统测的测试范围）
  testPicks: {}       // 自定义范围下勾选的学生 id
};

function render() {
  var v = $('#view');
  if (!v) return;
  var c = curClass();
  v.innerHTML = PAGES[UI.page](c);
  $$('#tabbar .tab').forEach(function (b) {
    b.classList.toggle('active', b.dataset.page === UI.page);
  });
  var chip = $('#dateChip');
  chip.textContent = fmtCN(UI.date) + (isToday(UI.date) ? ' · 今天' : '');
  chip.classList.toggle('today', isToday(UI.date));
  window.scrollTo(0, 0);
}
function go(page) { UI.page = page; render(); }

/* ---------------- 简易提示条 ---------------- */
function emptyBox(html) { return '<div class="empty">' + html + '</div>'; }
