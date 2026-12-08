'use strict';

/* =====================================================================
   跳绳记录 · 页面与流程
   ===================================================================== */

var PAGES = {};

/* =====================================================================
   一、名单页
   ===================================================================== */
PAGES.roster = function (c) {
  var list = sortedStudents(c);
  var boys = list.filter(function (s) { return s.gender === '男'; }).length;

  var chips = DB.classes.map(function (k) {
    return '<button class="chip' + (k.id === c.id ? ' on' : '') + '" data-act="pickClass" data-cid="' + k.id + '">' + esc(k.name) + '</button>';
  }).join('') + '<button class="chip add" data-act="newClass">＋ 新建班级</button>';

  var rows = list.map(function (s) {
    var b = dayBest(c.id, UI.date, s.id);
    var pb = bestBefore(c.id, s.id, UI.date);
    return '<div class="srow" data-act="student" data-sid="' + s.id + '">' +
      '<div class="sno">' + esc(s.no || '—') + '</div>' +
      '<div class="grow"><div class="sname">' + esc(s.name) +
      ' <span class="gtag ' + (s.gender === '男' ? 'm' : 'f') + '">' + s.gender + '</span></div>' +
      '<div class="smeta">' + (b == null ? '今天还没测' : '今天 ' + b + ' 个 ' + deltaBadge(b, pb)) + '</div></div>' +
      '<button class="btn-test" data-act="single" data-sid="' + s.id + '">计时</button>' +
      '</div>';
  }).join('');

  return '' +
    '<div class="chips">' + chips + '</div>' +
    '<div class="card">' +
    '<div class="card-h"><div><div class="card-t">' + esc(c.name) + '</div>' +
    '<div class="card-sub">' + list.length + ' 人 · 男 ' + boys + ' / 女 ' + (list.length - boys) + '</div></div>' +
    '<button class="btn sm ghost" data-act="classMenu">管理</button></div>' +
    '<div class="row" style="gap:8px">' +
    '<button class="btn grow primary" data-act="import">导入名单</button>' +
    '<button class="btn grow" data-act="addStudent">手动添加</button>' +
    '<button class="btn" data-act="paste">粘贴</button>' +
    '</div></div>' +
    '<div class="card">' +
    '<div class="card-h"><div class="card-t">学生名单</div>' +
    '<div class="card-sub">点「计时」单独测 · 点名字可修改</div></div>' +
    (list.length ? '<div class="slist">' + rows + '</div>'
      : emptyBox('「' + esc(c.name) + '」还没有学生<br><b>点上面「导入名单」，或手动添加</b>')) +
    '</div>';
};

var ACTIONS = {};

ACTIONS.roster = {
  pickClass: function (t) {
    DB.activeId = t.dataset.cid;
    UI.testScope = 'all'; UI.testPicks = {};
    saveDB(); render();
  },
  newClass: function () { newClass(); },
  classMenu: function () { classMenu(); },
  import: function () { $('#fileInput').click(); },
  addStudent: function () { addStudent(); },
  paste: function () { pasteImport(); },
  student: function (t) { openStudentDetail(t.dataset.sid); },
  single: function (t, e) { e.stopPropagation(); openSingleTest(t.dataset.sid); }
};

/* ---------------- 班级 ---------------- */
function newClass() {
  var m = Modal.open(
    '<div class="sheet-h"><div class="sheet-t">新建班级</div><button class="xbtn" data-close>×</button></div>' +
    '<div class="field"><label>班级名称</label>' +
    '<input class="input" id="ncName" placeholder="例如：初二(13)班"></div>' +
    '<button class="btn primary block" id="ncOk">创建</button>',
    { center: true, autoFocus: true });
  m.el.querySelector('#ncOk').onclick = function () {
    var n = m.el.querySelector('#ncName').value.trim();
    if (!n) { toast('请输入班级名称'); return; }
    var nc = { id: uid('c'), name: n, students: [] };
    DB.classes.push(nc);
    DB.activeId = nc.id;
    saveDB(); m.close(); render();
    toast('已新建「' + n + '」，现在可以导入名单');
  };
}

function classMenu() {
  var c = curClass();
  var m = Modal.open(
    '<div class="sheet-h"><div class="sheet-t">' + esc(c.name) + '</div><button class="xbtn" data-close>×</button></div>' +
    '<div class="field"><label>班级名称</label><input class="input" id="cmName" value="' + esc(c.name) + '"></div>' +
    '<button class="btn primary block" id="cmSave">保存名称</button>' +
    '<div style="height:10px"></div>' +
    '<button class="btn block danger" id="cmDel">删除这个班级（含全部成绩）</button>' +
    '<div class="hint" style="margin-top:10px">删除后无法恢复，建议先到「更多」导出备份。</div>',
    { center: true });
  m.el.querySelector('#cmSave').onclick = function () {
    var n = m.el.querySelector('#cmName').value.trim();
    if (!n) { toast('名称不能为空'); return; }
    c.name = n; saveDB(); m.close(); render(); toast('已改名');
  };
  m.el.querySelector('#cmDel').onclick = function () {
    if (DB.classes.length <= 1) { toast('至少要保留一个班级'); return; }
    Modal.confirm({
      title: '删除班级', danger: true, ok: '确认删除',
      html: '将删除「' + esc(c.name) + '」及其 <b>' + c.students.length + '</b> 名学生、<b>' + DB.records.filter(function (r) { return r.classId === c.id; }).length + '</b> 条成绩记录。<br>此操作不可撤销。'
    }).then(function (ok) {
      if (!ok) return;
      DB.records = DB.records.filter(function (r) { return r.classId !== c.id; });
      DB.classes = DB.classes.filter(function (k) { return k.id !== c.id; });
      DB.activeId = DB.classes[0].id;
      saveDB(); m.close(); render(); toast('已删除');
    });
  };
}

/* ---------------- 学生 ---------------- */
function addStudent() {
  var c = curClass();
  var m = Modal.open(
    '<div class="sheet-h"><div class="sheet-t">添加学生</div><button class="xbtn" data-close>×</button></div>' +
    '<div class="row" style="gap:8px"><div class="field grow"><label>学号</label>' +
    '<input class="input" id="asNo" inputmode="numeric" placeholder="如 03"></div>' +
    '<div class="field grow"><label>姓名</label><input class="input" id="asName" placeholder="姓名"></div></div>' +
    '<div class="field"><label>性别</label><div class="seg2" id="asSex">' +
    '<button class="on" data-g="男">男</button><button data-g="女">女</button></div></div>' +
    '<button class="btn primary block" id="asOk">保存并继续添加</button>' +
    '<div class="hint center" style="margin-top:8px">按回车也能保存</div>',
    { center: true, autoFocus: true });

  var sex = '男';
  m.el.querySelectorAll('#asSex button').forEach(function (b) {
    b.onclick = function () {
      sex = b.dataset.g;
      m.el.querySelectorAll('#asSex button').forEach(function (x) { x.classList.toggle('on', x === b); });
    };
  });
  var noI = m.el.querySelector('#asNo'), nameI = m.el.querySelector('#asName');
  function commit() {
    var n = nameI.value.trim();
    if (!n) { toast('请输入姓名'); nameI.focus(); return; }
    if (c.students.some(function (s) { return s.name === n && s.no === noI.value.trim(); })) {
      toast('这个学号+姓名已存在'); return;
    }
    c.students.push({ id: uid('s'), no: noI.value.trim(), name: n, gender: sex });
    saveDB();
    toast('已添加 ' + n);
    nameI.value = '';
    // 学号自动 +1
    var num = parseInt(noI.value.trim(), 10);
    if (!isNaN(num)) {
      var w = noI.value.trim().length > 1 ? noI.value.trim().length : 0;
      var next = String(num + 1);
      while (next.length < w) next = '0' + next;
      noI.value = next;
    }
    render();
    nameI.focus();
  }
  m.el.querySelector('#asOk').onclick = commit;
  [noI, nameI].forEach(function (i) {
    i.addEventListener('keydown', function (e) { if (e.key === 'Enter') commit(); });
  });
}

function renderDebounced() { clearTimeout(window.__rd); window.__rd = setTimeout(render, 30); }

function editStudent(sid) {
  var c = curClass();
  var s = findStudent(c.id, sid);
  if (!s) return;
  var m = Modal.open(
    '<div class="sheet-h"><div class="sheet-t">修改学生</div><button class="xbtn" data-close>×</button></div>' +
    '<div class="row" style="gap:8px"><div class="field grow"><label>学号</label>' +
    '<input class="input" id="esNo" value="' + esc(s.no) + '" inputmode="numeric"></div>' +
    '<div class="field grow"><label>姓名</label><input class="input" id="esName" value="' + esc(s.name) + '"></div></div>' +
    '<div class="field"><label>性别</label><div class="seg2" id="esSex">' +
    '<button class="' + (s.gender === '男' ? 'on' : '') + '" data-g="男">男</button>' +
    '<button class="' + (s.gender === '女' ? 'on' : '') + '" data-g="女">女</button></div></div>' +
    '<button class="btn primary block" id="esOk">保存</button>' +
    '<div style="height:10px"></div>' +
    '<button class="btn block danger" id="esDel">删除这名学生</button>',
    { center: true });
  var sex = s.gender;
  m.el.querySelectorAll('#esSex button').forEach(function (b) {
    b.onclick = function () {
      sex = b.dataset.g;
      m.el.querySelectorAll('#esSex button').forEach(function (x) { x.classList.toggle('on', x === b); });
    };
  });
  m.el.querySelector('#esOk').onclick = function () {
    var n = m.el.querySelector('#esName').value.trim();
    if (!n) { toast('姓名不能为空'); return; }
    s.name = n; s.no = m.el.querySelector('#esNo').value.trim(); s.gender = sex;
    saveDB(); m.close(); render();
  };
  m.el.querySelector('#esDel').onclick = function () {
    Modal.confirm({
      title: '删除学生', danger: true, ok: '删除',
      html: '将删除 <b>' + esc(s.name) + '</b> 及其全部成绩记录。'
    }).then(function (ok) {
      if (!ok) return;
      c.students = c.students.filter(function (x) { return x.id !== sid; });
      DB.records = DB.records.filter(function (r) { return r.studentId !== sid; });
      saveDB(); m.close(); render(); toast('已删除');
    });
  };
}

/* ---------------- 学生成绩详情（趋势线） ---------------- */
function trendSVG(cid, sid) {
  var dates = datesOf(cid);
  var pts = [];
  dates.forEach(function (d) {
    var v = dayBest(cid, d, sid);
    if (v != null) pts.push({ d: d, v: v });
  });
  if (pts.length < 2) {
    return '<div class="hint center" style="padding:16px 0">' +
      (pts.length ? '只有一次成绩，再测几天就能看到趋势线' : '还没有成绩') + '</div>';
  }
  var W = 300, H = 118, padL = 28, padR = 12, padT = 14, padB = 22;
  var vs = pts.map(function (p) { return p.v; });
  var mx = Math.max.apply(null, vs), mn = Math.min.apply(null, vs);
  if (mx === mn) { mx = mn + 1; mn = Math.max(0, mn - 1); }
  var iw = W - padL - padR, ih = H - padT - padB;
  function X(i) { return padL + iw * (i / (pts.length - 1)); }
  function Y(v) { return padT + ih * (1 - (v - mn) / (mx - mn)); }
  var base = padT + ih;
  var line = pts.map(function (p, i) { return (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p.v).toFixed(1); }).join(' ');
  var area = line + ' L' + X(pts.length - 1).toFixed(1) + ' ' + base + ' L' + padL + ' ' + base + ' Z';
  var dots = pts.map(function (p, i) {
    var last = i === pts.length - 1;
    return '<circle cx="' + X(i).toFixed(1) + '" cy="' + Y(p.v).toFixed(1) + '" r="' + (last ? 3.4 : 2.2) + '" fill="' + (last ? '#0F6E56' : '#185FA5') + '"/>';
  }).join('');
  var labels = pts.map(function (p, i) {
    if (pts.length > 7 && i % 2) return '';
    return '<text x="' + X(i).toFixed(1) + '" y="' + (H - 5) + '" text-anchor="middle" font-size="9" fill="#95a0a7">' + fmtMD(p.d) + '</text>';
  }).join('');
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" role="img" aria-label="成绩趋势线">' +
    '<line x1="' + padL + '" y1="' + base + '" x2="' + (W - padR) + '" y2="' + base + '" stroke="#e8ecef" stroke-width="1"/>' +
    '<text x="' + (padL - 5) + '" y="' + (Y(mx) + 3) + '" text-anchor="end" font-size="9" fill="#b4bcc2">' + mx + '</text>' +
    '<text x="' + (padL - 5) + '" y="' + (Y(mn) + 3) + '" text-anchor="end" font-size="9" fill="#b4bcc2">' + mn + '</text>' +
    '<path d="' + area + '" fill="rgba(24,95,165,.08)" stroke="none"/>' +
    '<path d="' + line + '" fill="none" stroke="#185FA5" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>' +
    dots + labels + '</svg>';
}

function openStudentDetail(sid) {
  var c = curClass();
  var s = findStudent(c.id, sid);
  if (!s) return;
  var dates = datesOf(c.id);
  var hist = [];
  dates.forEach(function (d) {
    var v = dayBest(c.id, d, s.id);
    if (v != null) hist.push({ d: d, v: v });
  });
  var pb = personalBest(c.id, s.id);
  var today = dayBest(c.id, UI.date, s.id);
  var avg = hist.length ? (hist.reduce(function (a, b) { return a + b.v; }, 0) / hist.length).toFixed(1) : '—';

  var recent = hist.slice(-5).reverse().map(function (h, i) {
    var prev = hist[hist.indexOf(h) - 1];
    return '<div class="kv"><span>' + fmtCN(h.d) + '</span>' +
      '<span><b style="font-size:15px">' + h.v + '</b> 个 ' + deltaBadge(h.v, prev ? prev.v : null) + '</span></div>';
  }).join('');

  var m = Modal.open(
    '<div class="sheet-h"><div class="sheet-t">' + esc(s.name) + '</div><button class="xbtn" data-close>×</button></div>' +
    '<div class="card-sub" style="margin:-6px 0 12px">' +
    (s.no ? '学号 ' + esc(s.no) + ' · ' : '') + s.gender + ' · ' + esc(c.name) + '</div>' +
    '<div class="stats" style="margin-bottom:14px">' +
    '<div class="stat"><b>' + (pb == null ? '—' : pb) + '</b><span>个人最好</span></div>' +
    '<div class="stat"><b>' + (today == null ? '—' : today) + '</b><span>今天</span></div>' +
    '<div class="stat"><b>' + avg + '</b><span>平均</span></div>' +
    '<div class="stat"><b>' + hist.length + '</b><span>次数</span></div>' +
    '</div>' +
    '<div class="card-t" style="margin-bottom:4px">成绩趋势</div>' +
    trendSVG(c.id, s.id) +
    (recent ? '<div class="card-t" style="margin:14px 0 2px">最近记录</div>' + recent : '') +
    '<div class="row" style="gap:9px;margin-top:16px">' +
    '<button class="btn grow" id="sdEdit">编辑资料</button>' +
    '<button class="btn grow teal" id="sdTest">计时测一次</button>' +
    '</div>', {});
  m.el.querySelector('#sdEdit').onclick = function () { m.close(); editStudent(sid); };
  m.el.querySelector('#sdTest').onclick = function () { m.close(); openSingleTest(sid); };
}

/* ---------------- 导入 ---------------- */
function normGender(v) {
  var t = String(v || '').trim();
  if (/女|F|f|female|2/.test(t)) return '女';
  return '男';
}

function mergeStudents(c, list) {
  var added = 0, updated = 0;
  list.forEach(function (s) {
    var name = String(s.name || '').trim();
    if (!name) return;
    var no = String(s.no == null ? '' : s.no).trim();
    var hit = c.students.filter(function (x) {
      return (no && x.no === no) || (!no && x.name === name);
    })[0];
    if (hit) {
      hit.name = name;
      if (no) hit.no = no;
      hit.gender = normGender(s.gender);
      updated++;
    } else {
      c.students.push({ id: uid('s'), no: no, name: name, gender: normGender(s.gender) });
      added++;
    }
  });
  saveDB();
  return { added: added, updated: updated };
}

var HEAD_NO = /学号|学籍号|考号|编号|序号|^no\.?$|^id$/i;
var HEAD_NAME = /姓名|名字|学生姓名|^name$/i;
var HEAD_SEX = /性别|^sex$|^gender$/i;
var HEAD_CLASS = /班级|班别|^class$/i;

function detectColumns(rows) {
  for (var i = 0; i < Math.min(rows.length, 12); i++) {
    var r = rows[i].map(function (x) { return String(x == null ? '' : x).trim(); });
    var map = { no: -1, name: -1, gender: -1, klass: -1 };
    r.forEach(function (cell, idx) {
      if (map.no < 0 && HEAD_NO.test(cell)) map.no = idx;
      else if (map.name < 0 && HEAD_NAME.test(cell)) map.name = idx;
      else if (map.gender < 0 && HEAD_SEX.test(cell)) map.gender = idx;
      else if (map.klass < 0 && HEAD_CLASS.test(cell)) map.klass = idx;
    });
    if (map.name >= 0) return { headerRow: i, map: map };
  }
  return { headerRow: -1, map: { no: 0, name: 1, gender: 2, klass: -1 } };
}

function rowsToPeople(rows) {
  var d = detectColumns(rows);
  var out = [];
  for (var i = d.headerRow + 1; i < rows.length; i++) {
    var r = rows[i] || [];
    var name = String(r[d.map.name] == null ? '' : r[d.map.name]).trim();
    if (!name) continue;
    if (/^(姓名|名字|合计|总计|备注)$/.test(name)) continue;
    var g = d.map.gender >= 0 ? r[d.map.gender] : '男';
    out.push({
      no: d.map.no >= 0 ? String(r[d.map.no] == null ? '' : r[d.map.no]).trim() : '',
      name: name,
      gender: g,
      klass: d.map.klass >= 0 ? String(r[d.map.klass] == null ? '' : r[d.map.klass]).trim() : ''
    });
  }
  return out;
}

function importPeople(people) {
  var c = curClass();
  if (!people.length) { toast('没有读到学生，检查表格是否有「姓名」列'); return; }
  var groups = {};
  people.forEach(function (p) { groups[p.klass || ''] = (groups[p.klass || ''] || 0) + 1; });
  var kNames = Object.keys(groups).filter(function (k) { return k; });

  var body = '<div class="help" style="margin-bottom:12px">读到 <b>' + people.length + '</b> 名学生，前三条：<br>' +
    people.slice(0, 3).map(function (p) {
      return '· ' + esc(p.no || '无学号') + ' ' + esc(p.name) + ' ' + esc(p.gender) + (p.klass ? ' ' + esc(p.klass) : '');
    }).join('<br>') + '</div>';

  var opts = '';
  if (kNames.length > 1) {
    opts = '<div class="field"><label>表格里有 ' + kNames.length + ' 个班级，怎么处理？</label>' +
      '<div class="seg2" id="ipMode"><button class="on" data-v="one">全部导入当前班</button>' +
      '<button data-v="split">按班级自动建班</button></div></div>';
  }

  var m = Modal.open(
    '<div class="sheet-h"><div class="sheet-t">导入到「' + esc(c.name) + '」</div><button class="xbtn" data-close>×</button></div>' +
    body + opts +
    '<div class="row" style="gap:9px;margin-top:6px"><button class="btn grow ghost" data-close>取消</button>' +
    '<button class="btn grow primary" id="ipOk">确认导入</button></div>',
    { center: true });
  var mode = 'one';
  var seg = m.el.querySelector('#ipMode');
  if (seg) {
    seg.querySelectorAll('button').forEach(function (b) {
      b.onclick = function () {
        mode = b.dataset.v;
        seg.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
      };
    });
  }
  m.el.querySelector('#ipOk').onclick = function () {
    var res;
    if (mode === 'split' && kNames.length > 1) {
      var added = 0;
      kNames.forEach(function (kn) {
        var target = DB.classes.filter(function (k) { return k.name === kn; })[0];
        if (!target) { target = { id: uid('c'), name: kn, students: [] }; DB.classes.push(target); }
        var r2 = mergeStudents(target, people.filter(function (p) { return p.klass === kn; }));
        added += r2.added;
      });
      res = { added: added, updated: 0, split: true };
    } else {
      res = mergeStudents(c, people);
    }
    m.close(); render();
    toast(res.split ? ('已按班级建班，新增 ' + res.added + ' 人') : ('新增 ' + res.added + ' 人，更新 ' + res.updated + ' 人'));
  };
}

$('#fileInput').addEventListener('change', function (e) {
  var f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!f) return;
  var isCsv = /\.csv$/i.test(f.name);
  var reader = new FileReader();
  reader.onload = function () {
    try {
      var rows;
      if (isCsv) {
        var text = String(reader.result || '');
        var wb0 = XLSX.read(text, { type: 'string' });
        rows = XLSX.utils.sheet_to_json(wb0.Sheets[wb0.SheetNames[0]], { header: 1, raw: false, defval: '' });
      } else {
        var wb = XLSX.read(new Uint8Array(reader.result), { type: 'array' });
        rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' });
      }
      importPeople(rowsToPeople(rows));
    } catch (err) {
      toast('文件读不出来，试试另存为 .xlsx 或 .csv');
    }
  };
  if (isCsv) reader.readAsText(f, 'utf-8'); else reader.readAsArrayBuffer(f);
});

function pasteImport() {
  var m = Modal.open(
    '<div class="sheet-h"><div class="sheet-t">粘贴名单</div><button class="xbtn" data-close>×</button></div>' +
    '<div class="field"><label>每行一个学生，格式：学号 姓名 性别（可从 Excel 直接复制粘贴）</label>' +
    '<textarea class="input" id="piText" placeholder="01 张三 男&#10;02 李四 女&#10;03 王五"></textarea></div>' +
    '<button class="btn primary block" id="piOk">导入</button>',
    { center: true });
  m.el.querySelector('#piOk').onclick = function () {
    var lines = m.el.querySelector('#piText').value.split(/\r?\n/).filter(function (l) { return l.trim(); });
    var rows = lines.map(function (l) { return l.split(/[\t,，;；]+|\s{2,}|\s+/).filter(function (x) { return x !== ''; }); });
    var people = [];
    rows.forEach(function (r) {
      if (r.length >= 3) people.push({ no: r[0], name: r[1], gender: r[2] });
      else if (r.length === 2) {
        if (/^[男女]$/.test(r[1])) people.push({ no: '', name: r[0], gender: r[1] });
        else people.push({ no: r[0], name: r[1], gender: '男' });
      } else if (r.length === 1) people.push({ no: '', name: r[0], gender: '男' });
    });
    if (!people.length) { toast('没读到内容'); return; }
    var res = mergeStudents(curClass(), people);
    m.close(); render();
    toast('新增 ' + res.added + ' 人，更新 ' + res.updated + ' 人');
  };
}

/* =====================================================================
   二、测试页
   ===================================================================== */
/* ---------------- 测试范围（全班 / 男生 / 女生 / 自定义） ---------------- */
function scopeLabel(scope) {
  return scope === 'male' ? '男生' : scope === 'female' ? '女生' : scope === 'custom' ? '自定义' : '全班';
}
function scopeStudents(c, scope, picks) {
  var list = sortedStudents(c);
  if (scope === 'male') return list.filter(function (s) { return s.gender === '男'; });
  if (scope === 'female') return list.filter(function (s) { return s.gender === '女'; });
  if (scope === 'custom') {
    var p = picks || {};
    return list.filter(function (s) { return !!p[s.id]; });
  }
  return list;
}

PAGES.test = function (c) {
  var list = sortedStudents(c);
  var dm = dayMap(c.id, UI.date);
  var done = list.filter(function (s) { return dm[s.id] && dm[s.id].length; }).length;

  var scope = UI.testScope || 'all';
  var sel = scopeStudents(c, scope, UI.testPicks);
  var selBoys = sel.filter(function (s) { return s.gender === '男'; }).length;

  var chips = DB.classes.map(function (k) {
    return '<button class="chip' + (k.id === c.id ? ' on' : '') + '" data-act="pickClass" data-cid="' + k.id + '">' + esc(k.name) + '</button>';
  }).join('') + '<button class="chip add" data-act="newClass">＋ 新建</button>';

  function segBtn(v, label) {
    return '<button data-act="setScope" data-scope="' + v + '"' + (scope === v ? ' class="on"' : '') + '>' + label + '</button>';
  }

  var customRow = scope === 'custom'
    ? '<div style="height:10px"></div><button class="btn block" data-act="pickStudents">选择学生（已选 ' + sel.length + ' 人）</button>'
    : '';

  return '' +
    '<div class="card">' +
    '<div class="card-t">全班统测</div>' +
    '<div class="card-sub" style="margin:4px 0 10px">先选班级和本次参加测试的学生，再开始。</div>' +
    '<div class="flabel">班级</div>' +
    '<div class="chips">' + chips + '</div>' +
    '<div class="flabel" style="margin-top:8px">测试范围</div>' +
    '<div class="seg seg4">' + segBtn('all', '全班') + segBtn('male', '男生') + segBtn('female', '女生') + segBtn('custom', '自定义') + '</div>' +
    customRow +
    '<div class="selbar"><span>本次测试</span><b>' + sel.length + '</b><span>人</span>' +
    '<em>男 ' + selBoys + ' · 女 ' + (sel.length - selBoys) + '</em></div>' +
    '<div class="row" style="gap:8px">' +
    '<button class="btn teal lg grow" data-act="classTest">开始计时</button>' +
    '<button class="btn lg grow" data-act="entryOnly">直接录入</button>' +
    '</div>' +
    '<div class="help" style="margin-top:8px;color:#68737a;font-size:12px;line-height:1.5">' +
    '「开始计时」：全班同时跳，倒计时结束后逐个录入。<br>' +
    '「直接录入」：不用本机计时（用秒表或已经测完），直接按名单逐个输成绩。' +
    '</div>' +
    '</div>' +
    '<div class="card">' +
    '<div class="card-t">单人计时计数</div>' +
    '<div class="card-sub" style="margin:4px 0 12px">15 / 30 / 60 秒或自定义。3 秒读秒后开始，老师每按一次记 1 个，响铃 + 振动，中途可停止或返回。</div>' +
    '<button class="btn primary lg block" data-act="pickSingle">选择学生开始</button>' +
    '</div>' +
    '<div class="card">' +
    '<div class="card-h"><div class="card-t">今日进度</div><div class="card-sub">' + fmtCN(UI.date) + '</div></div>' +
    '<div class="stats">' +
    '<div class="stat"><b>' + list.length + '</b><span>应测</span></div>' +
    '<div class="stat"><b>' + done + '</b><span>已测</span></div>' +
    '<div class="stat"><b>' + (list.length - done) + '</b><span>未测</span></div>' +
    '<div class="stat"><b>' + (list.length ? Math.round(done / list.length * 100) : 0) + '%</b><span>完成率</span></div>' +
    '</div>' +
    '<button class="btn block mt12" data-act="goScore">查看当日成绩</button>' +
    '</div>';
};

/* ---------------- 自定义选人 ---------------- */
function pickScopeStudents() {
  var c = curClass();
  var list = sortedStudents(c);
  if (!list.length) { toast('这个班还没有学生'); return; }

  var picks = {}, any = false;
  list.forEach(function (s) {
    if (UI.testPicks && UI.testPicks[s.id]) { picks[s.id] = true; any = true; }
  });
  if (!any) list.forEach(function (s) { picks[s.id] = true; });

  var q = '';

  var m = Modal.open(
    '<div class="sheet-h"><div class="sheet-t">选择参加测试的学生</div><button class="xbtn" data-close>×</button></div>' +
    '<div class="searchbox">' +
    '<input class="input" id="plQ" type="search" autocomplete="off" placeholder="打字找学生：姓名或学号">' +
    '</div>' +
    '<div class="row" style="gap:6px;margin:8px 0 10px">' +
    '<button class="btn sm ghost grow" data-q="all">全选</button>' +
    '<button class="btn sm ghost grow" data-q="none">全不选</button>' +
    '<button class="btn sm ghost grow" data-q="male">只选男</button>' +
    '<button class="btn sm ghost grow" data-q="female">只选女</button></div>' +
    '<div class="pick-meta" id="plMeta"></div>' +
    '<div class="picklist" id="plList"></div>' +
    '<div style="height:10px"></div>' +
    '<button class="btn teal block" id="plOk">确定</button>',
    {});

  function shown() {
    var k = q.trim().toLowerCase();
    if (!k) return list;
    return list.filter(function (s) {
      return String(s.name || '').toLowerCase().indexOf(k) >= 0 ||
        String(s.no || '').toLowerCase().indexOf(k) >= 0;
    });
  }
  function count() {
    var n = 0;
    list.forEach(function (s) { if (picks[s.id]) n++; });
    return n;
  }
  function paint() {
    var arr = shown();
    var metaEl = m.el.querySelector('#plMeta');
    if (metaEl) {
      metaEl.innerHTML = q.trim()
        ? '找到 <b>' + arr.length + '</b> 人 · 已选 <b>' + count() + '</b> / ' + list.length + ' 人'
        : '共 <b>' + list.length + '</b> 人 · 已选 <b>' + count() + '</b> 人';
    }
    var html = arr.map(function (s) {
      var on = !!picks[s.id];
      return '<div class="prow' + (on ? ' on' : '') + '" data-sid="' + s.id + '">' +
        '<span class="pbox">' + (on ? '✓' : '') + '</span>' +
        '<span class="pno">' + esc(s.no || '—') + '</span>' +
        '<span class="grow pname">' + esc(s.name) + '</span>' +
        '<span class="gtag ' + (s.gender === '男' ? 'm' : 'f') + '">' + s.gender + '</span>' +
        '</div>';
    }).join('');
    m.el.querySelector('#plList').innerHTML = html ||
      emptyBox(q.trim() ? '没有找到「' + esc(q.trim()) + '」，换个字试试' : '名单是空的');
    var n = count();
    var okBtn = m.el.querySelector('#plOk');
    okBtn.innerHTML = '确定（<b>' + n + '</b> 人）';
    okBtn.disabled = (n === 0);
  }

  m.el.querySelector('#plList').addEventListener('click', function (e) {
    var row = e.target.closest('.prow');
    if (!row) return;
    var sid = row.dataset.sid;
    picks[sid] = !picks[sid];
    paint();
  });

  m.el.querySelectorAll('[data-q]').forEach(function (b) {
    b.onclick = function () {
      var mode = b.dataset.q;
      shown().forEach(function (s) {
        if (mode === 'all') picks[s.id] = true;
        else if (mode === 'none') picks[s.id] = false;
        else if (mode === 'male') picks[s.id] = (s.gender === '男');
        else if (mode === 'female') picks[s.id] = (s.gender === '女');
      });
      paint();
    };
  });

  var pq = m.el.querySelector('#plQ');
  pq.addEventListener('input', function () {
    q = pq.value;
    paint();
  });

  m.el.querySelector('#plOk').onclick = function () {
    if (!count()) { toast('至少选一个学生'); return; }
    UI.testScope = 'custom';
    UI.testPicks = picks;
    m.close();
    render();
  };

  paint();
}

ACTIONS.test = {
  pickClass: function (t) {
    if (t.dataset.cid === DB.activeId) return;
    DB.activeId = t.dataset.cid;
    UI.testScope = 'all';
    UI.testPicks = {};
    saveDB(); render();
  },
  newClass: function () { UI.testScope = 'all'; UI.testPicks = {}; newClass(); },
  setScope: function (t) {
    var v = t.dataset.scope;
    UI.testScope = v;
    if (v === 'custom' && !Object.keys(UI.testPicks || {}).length) {
      var p = {};
      sortedStudents(curClass()).forEach(function (s) { p[s.id] = true; });
      UI.testPicks = p;
    }
    render();
  },
  pickStudents: function () { pickScopeStudents(); },
  classTest: function () { startClassTest(); },
  entryOnly: function () { startEntryOnly(); },
  pickSingle: function () { pickSingleStudent(); },
  goScore: function () { UI.scoreTab = 'day'; go('score'); }
};

/* =====================================================================
   三、成绩页（当日 / 总表）
   ===================================================================== */
PAGES.score = function (c) {
  var seg = '<div class="seg" style="margin-bottom:12px">' +
    '<button data-tab="day" class="' + (UI.scoreTab === 'day' ? 'on' : '') + '">当日成绩</button>' +
    '<button data-tab="rank" class="' + (UI.scoreTab === 'rank' ? 'on' : '') + '">排行榜</button>' +
    '<button data-tab="total" class="' + (UI.scoreTab === 'total' ? 'on' : '') + '">总表</button></div>';
  var body = UI.scoreTab === 'day' ? dayView(c) : (UI.scoreTab === 'rank' ? rankView(c) : totalView(c));
  return seg + body;
};

ACTIONS.score = {
  prevDay: function () { UI.date = shiftDate(UI.date, -1); render(); },
  nextDay: function () { UI.date = shiftDate(UI.date, 1); render(); },
  today: function () { UI.date = todayStr(); render(); },
  exportDay: function () { exportDay(); },
  exportTotal: function () { exportTotal(); },
  exportAll: function () { exportAll(); },
  fix: function (t) { fixRecord(t.dataset.rid); },
  addOne: function () { addOne(); },
  goTest: function () { go('test'); },
  rankG: function (t) { UI.rankG = t.dataset.g; render(); }
};

function shiftDate(s, n) {
  var d = parseDate(s);
  d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

/** 不是 60 秒的成绩，在格子里标一下用时 */
function secMark(r) {
  return (r.seconds && r.seconds !== 60) ? '<i class="dsec">' + r.seconds + 's</i>' : '';
}

/* ---------------- 排行榜 ---------------- */
function rankView(c) {
  var list = sortedStudents(c);
  var dm = dayMap(c.id, UI.date);
  var all = [];
  list.forEach(function (s) {
    var arr = dm[s.id] || [];
    if (!arr.length) return;
    all.push({
      s: s,
      best: Math.max.apply(null, arr.map(function (r) { return r.value; })),
      n: arr.length,
      pb: bestBefore(c.id, s.id, UI.date)
    });
  });
  if (!all.length) {
    return '<div class="card">' + emptyBox('这一天还没有成绩<br><b>去「测试」测一轮就有排行榜了</b>') + '</div>';
  }
  var g = UI.rankG || 'all';
  var rows = all.filter(function (r) { return g === 'all' || r.s.gender === g; });
  rows.sort(function (a, b) { return b.best - a.best || numOf(a.s.no) - numOf(b.s.no); });

  var seg = '<div class="seg2" style="margin-bottom:12px">' +
    [['all', '全部 ' + all.length], ['男', '男生 ' + all.filter(function (r) { return r.s.gender === '男'; }).length],
    ['女', '女生 ' + all.filter(function (r) { return r.s.gender === '女'; }).length]]
      .map(function (x) {
        return '<button data-act="rankG" data-g="' + x[0] + '" class="' + (g === x[0] ? 'on' : '') + '">' + x[1] + '</button>';
      }).join('') + '</div>';

  var body = rows.map(function (r, i) {
    var rankCls = i === 0 ? 'r1' : (i === 1 ? 'r2' : (i === 2 ? 'r3' : ''));
    return '<div class="rrow">' +
      '<div class="rno ' + rankCls + '">' + (i + 1) + '</div>' +
      '<div class="grow"><div class="sname">' + esc(r.s.name) + ' <span class="gtag ' + (r.s.gender === '男' ? 'm' : 'f') + '">' + r.s.gender + '</span></div>' +
      '<div class="smeta">测了 ' + r.n + ' 次' + (r.pb != null ? ' · 历史最好 ' + r.pb : '') + '</div></div>' +
      '<div class="rval">' + r.best + '<span>个</span></div>' +
      '<div class="rdelta">' + deltaBadge(r.best, r.pb) + '</div>' +
      '</div>';
  }).join('');

  var top = rows.length ? rows[0] : null;
  return '<div class="card">' +
    '<div class="card-h"><div class="card-t">当日排行榜</div><div class="card-sub">' + fmtCN(UI.date) + '</div></div>' +
    seg +
    '<div class="rlist">' + body + '</div>' +
    '<div class="hint" style="margin-top:10px">按今天的最好成绩排；箭头是和这名学生<b>以前</b>的最好成绩比，绿色 ↑ 表示进步。</div>' +
    '</div>';
}

function dayView(c) {
  var list = sortedStudents(c);
  var dm = dayMap(c.id, UI.date);
  var maxRound = 0;
  Object.keys(dm).forEach(function (k) { maxRound = Math.max(maxRound, dm[k].length); });

  if (!Object.keys(dm).length) {
    return '<div class="card">' +
      '<div class="row" style="justify-content:space-between;margin-bottom:12px">' +
      '<button class="btn sm" data-act="prevDay">‹ 前一天</button>' +
      '<div style="font-weight:600">' + fmtCN(UI.date) + '</div>' +
      '<button class="btn sm" data-act="nextDay">后一天 ›</button></div>' +
      emptyBox('这一天还没有成绩<br><b>去「测试」开始测，或点下面补录</b>') +
      '<button class="btn primary block mt12" data-act="addOne">补录一条成绩</button>' +
      '</div>';
  }

  var head = '<tr><th class="col-fix c1">号</th><th class="col-fix c2 name">姓名</th>';
  for (var i = 1; i <= maxRound; i++) head += '<th>第' + i + '次</th>';
  head += '<th>当日最好</th></tr>';

  var body = list.map(function (s) {
    var arr = dm[s.id] || [];
    var best = arr.length ? Math.max.apply(null, arr.map(function (r) { return r.value; })) : null;
    var tds = '<td class="col-fix c1">' + esc(s.no || '—') + '</td>' +
      '<td class="col-fix c2 name">' + esc(s.name) + '</td>';
    for (var i = 0; i < maxRound; i++) {
      if (arr[i]) {
        tds += '<td class="pick" data-act="fix" data-rid="' + arr[i].id + '">' + arr[i].value + secMark(arr[i]) + '</td>';
      } else {
        tds += '<td class="dash">—</td>';
      }
    }
    tds += '<td class="best">' + (best == null ? '—' : best) + '</td>';
    return '<tr>' + tds + '</tr>';
  }).join('');

  var all = [];
  list.forEach(function (s) {
    var arr = dm[s.id] || [];
    if (arr.length) all.push(Math.max.apply(null, arr.map(function (r) { return r.value; })));
  });
  var sum = all.reduce(function (a, b) { return a + b; }, 0);

  return '<div class="card">' +
    '<div class="row" style="justify-content:space-between;margin-bottom:12px">' +
    '<button class="btn sm" data-act="prevDay">‹ 前一天</button>' +
    '<div style="font-weight:600">' + fmtCN(UI.date) + '</div>' +
    '<button class="btn sm" data-act="nextDay">后一天 ›</button></div>' +
    '<div class="stats" style="margin-bottom:12px">' +
    '<div class="stat"><b>' + all.length + '</b><span>已测</span></div>' +
    '<div class="stat"><b>' + (all.length ? (sum / all.length).toFixed(1) : '—') + '</b><span>平均</span></div>' +
    '<div class="stat"><b>' + (all.length ? Math.max.apply(null, all) : '—') + '</b><span>最高</span></div>' +
    '<div class="stat"><b>' + (all.length ? Math.min.apply(null, all) : '—') + '</b><span>最低</span></div>' +
    '</div>' +
    '<div class="tblwrap"><table><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>' +
    '<div class="hint" style="margin-top:8px">点表格里的成绩可以修改或删除；「第几次」按当天录入顺序自动生成，没测的会空着。</div>' +
    '<div class="row" style="gap:8px;margin-top:12px">' +
    '<button class="btn grow" data-act="addOne">补录</button>' +
    '<button class="btn grow primary" data-act="exportDay">导出当日 Excel</button>' +
    '</div></div>';
}

function totalView(c) {
  var list = sortedStudents(c);
  var dates = datesOf(c.id);
  if (!dates.length) {
    return '<div class="card">' + emptyBox('还没有任何成绩<br><b>先去做一次测试</b>') + '</div>';
  }
  var tm = totalMap(c.id);

  var head = '<tr><th class="col-fix c1">号</th><th class="col-fix c2 name">姓名</th>';
  dates.forEach(function (d) { head += '<th>' + fmtMD(d) + '</th>'; });
  head += '<th>个人最好</th></tr>';

  var body = list.map(function (s) {
    var row = tm[s.id] || {};
    var tds = '<td class="col-fix c1">' + esc(s.no || '—') + '</td>' +
      '<td class="col-fix c2 name">' + esc(s.name) + '</td>';
    var vals = [];
    dates.forEach(function (d) {
      if (row[d] == null) tds += '<td class="dash">—</td>';
      else { tds += '<td>' + row[d] + '</td>'; vals.push(row[d]); }
    });
    tds += '<td class="best">' + (vals.length ? Math.max.apply(null, vals) : '—') + '</td>';
    return '<tr>' + tds + '</tr>';
  }).join('');

  var foot = '<tr class="total"><td class="col-fix c1"></td><td class="col-fix c2 name">班级平均</td>';
  dates.forEach(function (d) {
    var arr = [];
    list.forEach(function (s) { var v = (tm[s.id] || {})[d]; if (v != null) arr.push(v); });
    foot += '<td>' + (arr.length ? (arr.reduce(function (a, b) { return a + b; }, 0) / arr.length).toFixed(1) : '—') + '</td>';
  });
  foot += '<td></td></tr>';

  return '<div class="card">' +
    '<div class="card-h"><div class="card-t">总表</div><div class="card-sub">' + dates.length + ' 天 · 每天只记最好成绩</div></div>' +
    '<div class="tblwrap" style="max-height:62vh"><table><thead>' + head + '</thead><tbody>' + body + foot + '</tbody></table></div>' +
    '<div class="hint" style="margin-top:8px">左右滑动看更多日期，前两列固定不动。</div>' +
    '<button class="btn primary block mt12" data-act="exportTotal">导出总表 Excel</button>' +
    '</div>';
}

function fixRecord(rid) {
  var r = DB.records.filter(function (x) { return x.id === rid; })[0];
  if (!r) return;
  var c = classById(r.classId);
  var s = findStudent(r.classId, r.studentId);
  var m = Modal.open(
    '<div class="sheet-h"><div class="sheet-t">' + esc(s ? s.name : '成绩') + ' · ' + fmtCN(r.date) + '</div>' +
    '<button class="xbtn" data-close>×</button></div>' +
    '<div class="field"><label>成绩（个）</label><input class="input" id="fxVal" type="number" inputmode="numeric" value="' + r.value + '"></div>' +
    (r.seconds && r.seconds !== 60 ? '<div class="hint" style="margin:-4px 0 12px">这次是 ' + r.seconds + ' 秒的成绩</div>' : '') +
    '<div class="row" style="gap:9px"><button class="btn grow primary" id="fxOk">保存</button>' +
    '<button class="btn danger" id="fxDel">删除</button></div>',
    { center: true, autoFocus: true });
  m.el.querySelector('#fxOk').onclick = function () {
    var v = parseFloat(m.el.querySelector('#fxVal').value);
    if (isNaN(v)) { toast('请输入成绩'); return; }
    r.value = Math.max(0, Math.round(v));
    saveDB(); m.close(); render(); toast('已修改');
  };
  m.el.querySelector('#fxDel').onclick = function () {
    delRecord(r.id); m.close(); render(); toast('已删除这条成绩');
  };
}

function addOne() {
  var c = curClass();
  var list = sortedStudents(c);
  if (!list.length) { toast('先导入名单'); return; }
  var opts = list.map(function (s) {
    return '<option value="' + s.id + '">' + esc((s.no ? s.no + ' ' : '') + s.name) + '</option>';
  }).join('');
  var m = Modal.open(
    '<div class="sheet-h"><div class="sheet-t">补录成绩</div><button class="xbtn" data-close>×</button></div>' +
    '<div class="field"><label>学生</label><select class="input" id="aoSid">' + opts + '</select></div>' +
    '<div class="field"><label>成绩（个）</label><input class="input" id="aoVal" type="number" inputmode="numeric" placeholder="例如 152"></div>' +
    '<button class="btn primary block" id="aoOk">保存</button>',
    { center: true, autoFocus: true });
  m.el.querySelector('#aoOk').onclick = function () {
    var v = parseFloat(m.el.querySelector('#aoVal').value);
    if (isNaN(v)) { toast('请输入成绩'); return; }
    addRecord(c.id, m.el.querySelector('#aoSid').value, UI.date, v, 'manual', 60);
    m.close(); render(); toast('已补录');
  };
}

/* =====================================================================
   四、更多页
   ===================================================================== */
PAGES.more = function (c) {
  var days = datesOf(c.id).length;
  var total = DB.records.filter(function (r) { return r.classId === c.id; }).length;
  return '' +
    '<div class="card switch-card">' +
    '<div class="card-t">软件切换</div>' +
    '<div class="switch-grid">' +
    '<a class="switch-app" href="../index.html"><b>总入口</b><i>温笑体育课堂</i></a>' +
    '<a class="switch-app" href="../国标体测/index.html"><b>国标体测</b><i>体测评分</i></a>' +
    '<a class="switch-app" href="../田径队/index.html"><b>田径队</b><i>训练记录</i></a>' +
    '<a class="switch-app" href="../basketball/index.html"><b>篮球记录</b><i>比赛统计</i></a>' +
    '</div>' +
    '<div class="hint" style="margin-top:8px">四套软件各自独立保存数据，切换不会互相覆盖。</div>' +
    '</div>' +
    '<div class="card">' +
    '<div class="card-t">导出</div>' +
    '<div class="card-sub" style="margin:4px 0 12px">导出的 Excel 可以直接发到微信（微信里点「用其他应用打开」保存）。</div>' +
    '<button class="btn block" data-act="exportDay">导出当日表（' + fmtMD(UI.date) + '）</button>' +
    '<div style="height:8px"></div>' +
    '<button class="btn block" data-act="exportTotal">导出总表</button>' +
    '<div style="height:8px"></div>' +
    '<button class="btn block primary" data-act="exportAll">一次导出全部（多工作表）</button>' +
    '</div>' +
    '<div class="card">' +
    '<div class="card-t">数据</div>' +
    '<div class="card-sub" style="margin:4px 0 8px">' + esc(c.name) + '：' + days + ' 天 · ' + total + ' 条成绩</div>' +
    '<div class="kv"><span>数据存在哪</span><em>这台设备的浏览器里</em></div>' +
    '<div class="kv"><span>换手机怎么办</span><em>先备份，再在新手机恢复</em></div>' +
    '<div style="height:12px"></div>' +
    '<div class="row" style="gap:8px">' +
    '<button class="btn grow" data-act="backup">备份到文件</button>' +
    '<button class="btn grow" data-act="restore">从备份恢复</button>' +
    '</div>' +
    '<div class="hint" style="margin-top:8px">备份文件可以发到微信「文件传输助手」，换手机时下载回来恢复。</div>' +
    '</div>' +
    '<div class="card">' +
    '<div class="card-t">提醒</div>' +
    '<div class="kv"><span>每按一次计数：响铃</span>' +
    '<button class="btn sm ' + (DB.settings.sound ? 'primary' : '') + '" data-act="tgSound">' + (DB.settings.sound ? '开' : '关') + '</button></div>' +
    '<div class="kv"><span>每按一次计数：振动</span>' +
    '<button class="btn sm ' + (DB.settings.vibrate ? 'primary' : '') + '" data-act="tgVib">' + (DB.settings.vibrate ? '开' : '关') + '</button></div>' +
    '<div class="hint" style="margin-top:8px">iPhone 的浏览器不支持振动，静音键打开时也可能没声音，所以计数时屏幕会同时闪一下。</div>' +
    '</div>' +
    '<div class="card">' +
    '<div class="card-t">使用说明</div>' +
    '<div class="help" style="margin-top:8px">' +
    '<b>全班统测</b><ol><li>选时长（15 / 30 / 60 秒或自定义），点开始</li><li>3 秒预备后全班一起跳，中途可点「停止」</li><li>到点后点任意一个学生名字开始录，保存后自动跳下一个</li></ol>' +
    '<b>单人测</b><ol><li>名单里点学生后面的「计时」，选时长</li><li>3 秒读秒后开始，按一下记一个</li><li>中途可点右上角「停止」，提前停止按实际用时保存</li><li>时间到自动存到这名学生名下</li></ol>' +
    '<b>看成绩</b><ol><li>当日成绩：每人第几次、当日最好</li><li>排行榜：当天排名，绿色 ↑ 表示比自己以前好</li><li>总表：学生 × 日期，只记每天最好</li><li>名单里点名字：看个人趋势线和历史记录</li></ol>' +
    '</div></div>' +
    '<div class="card">' +
    '<div class="card-t">危险操作</div>' +
    '<div style="height:10px"></div>' +
    '<button class="btn block danger" data-act="clearDay">清空 ' + fmtMD(UI.date) + ' 的成绩</button>' +
    '<div style="height:8px"></div>' +
    '<button class="btn block danger" data-act="clearAll">清空全部成绩</button>' +
    '</div>';
};

ACTIONS.more = {
  exportDay: function () { exportDay(); },
  exportTotal: function () { exportTotal(); },
  exportAll: function () { exportAll(); },
  backup: function () { backup(); },
  restore: function () { $('#backupInput').click(); },
  tgSound: function () { DB.settings.sound = !DB.settings.sound; saveDB(); render(); toast(DB.settings.sound ? '计数响铃已开' : '计数响铃已关'); },
  tgVib: function () { DB.settings.vibrate = !DB.settings.vibrate; saveDB(); render(); toast(DB.settings.vibrate ? '振动已开' : '振动已关'); },
  clearDay: function () { clearDay(); },
  clearAll: function () { clearAll(); }
};

/* =====================================================================
   五、导出 / 备份
   ===================================================================== */
function safeName(s) { return String(s).replace(/[\\/:*?"<>|]/g, ''); }

function dayAOA(c, date) {
  var list = sortedStudents(c);
  var dm = dayMap(c.id, date);
  var maxRound = 0;
  Object.keys(dm).forEach(function (k) { maxRound = Math.max(maxRound, dm[k].length); });
  var head = ['学号', '姓名', '性别'];
  for (var i = 1; i <= Math.max(maxRound, 1); i++) head.push('第' + i + '次');
  head.push('当日最好');
  var aoa = [head];
  list.forEach(function (s) {
    var arr = dm[s.id] || [];
    var row = [s.no, s.name, s.gender];
    for (var i = 0; i < Math.max(maxRound, 1); i++) row.push(arr[i] ? arr[i].value : '');
    row.push(arr.length ? Math.max.apply(null, arr.map(function (r) { return r.value; })) : '');
    aoa.push(row);
  });
  return aoa;
}

function totalAOA(c) {
  var list = sortedStudents(c);
  var dates = datesOf(c.id);
  var tm = totalMap(c.id);
  var head = ['学号', '姓名', '性别'].concat(dates.map(function (d) { return d.slice(5); })).concat(['个人最好']);
  var aoa = [head];
  list.forEach(function (s) {
    var row = tm[s.id] || {};
    var line = [s.no, s.name, s.gender];
    var vals = [];
    dates.forEach(function (d) {
      if (row[d] == null) line.push('');
      else { line.push(row[d]); vals.push(row[d]); }
    });
    line.push(vals.length ? Math.max.apply(null, vals) : '');
    aoa.push(line);
  });
  return aoa;
}

function styleSheet(ws, widths) {
  ws['!cols'] = (widths || []).map(function (w) { return { wch: w }; });
  return ws;
}

function exportDay() {
  var c = curClass();
  var aoa = dayAOA(c, UI.date);
  if (aoa.length <= 1) { toast('这一天还没有成绩'); return; }
  var wb = XLSX.utils.book_new();
  var ws = styleSheet(XLSX.utils.aoa_to_sheet(aoa), [8, 12, 6, 9, 9, 9, 10]);
  XLSX.utils.book_append_sheet(wb, ws, '当日成绩');
  XLSX.writeFile(wb, '跳绳_' + safeName(c.name) + '_' + UI.date + '.xlsx');
  toast('已导出当日表');
}

function exportTotal() {
  var c = curClass();
  var aoa = totalAOA(c);
  if (aoa.length <= 1) { toast('还没有成绩'); return; }
  var wb = XLSX.utils.book_new();
  var ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = aoa[0].map(function (h, i) { return { wch: i < 2 ? 12 : (i === 2 ? 6 : 8) }; });
  XLSX.utils.book_append_sheet(wb, ws, '总表');
  XLSX.writeFile(wb, '跳绳总表_' + safeName(c.name) + '.xlsx');
  toast('已导出总表');
}

function exportAll() {
  var c = curClass();
  var dates = datesOf(c.id);
  if (!dates.length) { toast('还没有成绩'); return; }
  var wb = XLSX.utils.book_new();
  var t = XLSX.utils.aoa_to_sheet(totalAOA(c));
  XLSX.utils.book_append_sheet(wb, t, '总表');
  dates.forEach(function (d) {
    var aoa = dayAOA(c, d);
    var ws = XLSX.utils.aoa_to_sheet(aoa);
    var nm = d.slice(5).replace('-', '月') + '日';
    XLSX.utils.book_append_sheet(wb, ws, nm);
  });
  XLSX.writeFile(wb, '跳绳_' + safeName(c.name) + '_全部.xlsx');
  toast('已导出 ' + (dates.length + 1) + ' 个工作表');
}

function backup() {
  var data = JSON.stringify(DB);
  var blob = new Blob([data], { type: 'application/json' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '跳绳备份_' + todayStr() + '.json';
  document.body.appendChild(a); a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  toast('备份已生成，可发到微信收藏');
}

$('#backupInput').addEventListener('change', function (e) {
  var f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!f) return;
  var r = new FileReader();
  r.onload = function () {
    try {
      var d = JSON.parse(String(r.result));
      if (!d || !Array.isArray(d.classes)) throw new Error('bad');
      Modal.confirm({
        title: '恢复备份',
        html: '备份里有 <b>' + d.classes.length + '</b> 个班级、<b>' + (d.records || []).length + '</b> 条成绩。<br>恢复会<b>覆盖</b>当前设备上的全部数据。',
        ok: '覆盖恢复', danger: true
      }).then(function (ok) {
        if (!ok) return;
        DB = d;
        DB.records = DB.records || [];
        DB.settings = DB.settings || { sound: true, vibrate: true };
        DB.classes.forEach(function (c) {
          c.students = c.students || [];
          c.students.forEach(function (s) { s.id = s.id || uid('s'); });
        });
        DB.activeId = DB.classes[0].id;
        saveNow(); render(); toast('恢复完成');
      });
    } catch (err) { toast('这不是本应用导出的备份文件'); }
  };
  r.readAsText(f, 'utf-8');
});

function clearDay() {
  var c = curClass();
  var n = recsOf(c.id, UI.date).length;
  if (!n) { toast('这天本来就没有成绩'); return; }
  Modal.confirm({
    title: '清空当日成绩', danger: true, ok: '清空 ' + n + ' 条',
    html: '将删除 ' + esc(c.name) + ' ' + fmtCN(UI.date) + ' 的 <b>' + n + '</b> 条成绩。'
  }).then(function (ok) {
    if (!ok) return;
    DB.records = DB.records.filter(function (r) { return !(r.classId === c.id && r.date === UI.date); });
    saveDB(); render(); toast('已清空');
  });
}

function clearAll() {
  var c = curClass();
  var n = DB.records.filter(function (r) { return r.classId === c.id; }).length;
  if (!n) { toast('本来就没有成绩'); return; }
  Modal.confirm({
    title: '清空全部成绩', danger: true, ok: '确认清空',
    html: '将删除 ' + esc(c.name) + ' 的 <b>' + n + '</b> 条成绩（名单保留）。<br>建议先导出备份。'
  }).then(function (ok) {
    if (!ok) return;
    DB.records = DB.records.filter(function (r) { return r.classId !== c.id; });
    saveDB(); render(); toast('已清空');
  });
}

/* =====================================================================
   六、倒计时 / 计时 / 计数
   ===================================================================== */
var wakeLock = null;
function keepAwake() {
  try {
    if (navigator.wakeLock && !wakeLock) {
      navigator.wakeLock.request('screen').then(function (l) {
        wakeLock = l;
        l.addEventListener('release', function () { wakeLock = null; });
      }).catch(function () { });
    }
  } catch (e) { }
}
function releaseAwake() {
  try { if (wakeLock) { wakeLock.release(); wakeLock = null; } } catch (e) { }
}

/** 3-2-1 读秒，结束回调；返回 { cancel } 用于中途「返回」 */
function countdown3(tip, done, onCancel) {
  var box = document.createElement('div');
  box.className = 'countdown';
  box.innerHTML = '<div class="cd-num">3</div><div class="cd-tip">' + esc(tip || '准备') + '</div>' +
    '<button class="cd-back" id="cdBack">← 返回</button>';
  document.body.appendChild(box);
  var n = 3, stopped = false;
  sndTick(); vibrate(40);
  var t = setInterval(function () {
    if (stopped) return;
    n--;
    if (n > 0) {
      var el = box.querySelector('.cd-num');
      el.textContent = n;
      el.style.animation = 'none';
      void el.offsetWidth;
      el.style.animation = '';
      sndTick(); vibrate(40);
    } else {
      clearInterval(t);
      box.querySelector('.cd-num').textContent = '开始';
      sndGo(); vibrate([60, 40, 60]);
      setTimeout(function () { if (stopped) return; box.remove(); done(); }, 420);
    }
  }, 1000);

  function cancel() {
    stopped = true;
    clearInterval(t);
    if (box.parentNode) box.remove();
    if (onCancel) onCancel();
  }
  box.querySelector('#cdBack').onclick = cancel;
  return { cancel: cancel };
}

/* ---------------- 选时长 ---------------- */
function askDuration(opt, cb) {
  var def = opt.def || 60;
  var m = Modal.open(
    '<div class="sheet-h"><div class="sheet-t">' + esc(opt.title) + '</div><button class="xbtn" data-close>×</button></div>' +
    '<div class="field"><label>时长</label><div class="seg2 seg4" id="duRow">' +
    '<button data-s="15">15 秒</button><button data-s="30">30 秒</button>' +
    '<button data-s="60" class="on">60 秒</button><button data-s="0">自定义</button></div></div>' +
    '<div class="ducustom" id="duCustom" hidden>' +
    '<div class="duc-row">' +
    '<button class="duc-step" type="button" data-step="-5">−</button>' +
    '<div class="duc-field">' +
    '<input class="input duc-input" id="duVal" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="3" value="45" aria-label="自定义秒数">' +
    '<span class="duc-unit">秒</span>' +
    '</div>' +
    '<button class="duc-step" type="button" data-step="5">＋</button>' +
    '</div>' +
    '<div class="duc-hint">直接输入想要的秒数（5 ~ 300）</div>' +
    '</div>' +
    '<div class="help" style="margin:8px 0 14px;color:#68737a">' + esc(opt.tip || '') + '</div>' +
    '<button class="btn teal lg block" id="duGo">开始</button>',
    { center: true });

  var dur = def;
  var box = m.el.querySelector('#duCustom');
  var inp = m.el.querySelector('#duVal');

  function showCustom(on) {
    box.hidden = !on;
    if (on) {
      setTimeout(function () { inp.focus(); inp.select(); }, 50);
    }
  }
  function clamp(v) { return Math.max(5, Math.min(300, Math.round(v))); }

  m.el.querySelectorAll('#duRow button').forEach(function (b) {
    b.onclick = function () {
      m.el.querySelectorAll('#duRow button').forEach(function (x) { x.classList.toggle('on', x === b); });
      dur = parseInt(b.dataset.s, 10);
      showCustom(dur === 0);
    };
  });

  m.el.querySelectorAll('.duc-step').forEach(function (b) {
    b.onclick = function () {
      var cur = parseInt(inp.value, 10);
      if (isNaN(cur)) cur = 45;
      inp.value = clamp(cur + parseInt(b.dataset.step, 10));
    };
  });
  inp.addEventListener('input', function () {
    inp.value = inp.value.replace(/[^0-9]/g, '').slice(0, 3);
  });

  m.el.querySelector('#duGo').onclick = function () {
    if (dur === 0) {
      var v = parseInt(inp.value, 10);
      if (isNaN(v) || v <= 0) { toast('请输入秒数'); inp.focus(); return; }
      var secs = clamp(v);
      m.close();
      cb(secs);
      return;
    }
    m.close();
    cb(dur);
  };
}

/* ---------------- 全班统测 ---------------- */
function startClassTest() {
  var c = curClass();
  var all = sortedStudents(c);
  if (!all.length) { toast('先去导入名单'); return; }
  var sel = scopeStudents(c, UI.testScope || 'all', UI.testPicks);
  if (!sel.length) { toast('本次没有选到学生'); return; }
  var ids = sel.map(function (s) { return s.id; });
  var scName = scopeLabel(UI.testScope) + ' ' + ids.length + ' 人';

  askDuration({
    title: '全班统测', def: 60,
    tip: '本次测试：' + scName + '。到点后按名单顺序逐个录入成绩；中途可以按「停止」，或按「返回」放弃本次。'
  }, function (secs) {
    countdown3(secs + ' 秒统测 · ' + scName + ' 准备', function () {
      runClassTimer(secs, ids);
    }, function () {
      render();
      toast('已返回，未开始计时');
    });
  });
}

var ClassTimer = null;

/** 不启动本机计时，直接进入录入名单 */
function startEntryOnly() {
  var c = curClass();
  var all = sortedStudents(c);
  if (!all.length) { toast('先去导入名单'); return; }
  var sel = scopeStudents(c, UI.testScope || 'all', UI.testPicks);
  if (!sel.length) { toast('本次没有选到学生'); return; }
  var ids = sel.map(function (s) { return s.id; });
  openEntryStart(0, ids);
}

function runClassTimer(total, ids) {
  var c = curClass();
  ids = ids && ids.length ? ids : sortedStudents(c).map(function (s) { return s.id; });
  var scName = scopeLabel(UI.testScope);

  var box = document.createElement('div');
  box.className = 'run';
  box.innerHTML =
    '<div class="run-bar"></div>' +
    '<div class="run-head">' +
    '<button class="stoptag back" id="ctBack">← 返回</button>' +
    '<div class="run-title"><div class="run-who">' + esc(c.name) + '</div>' +
    '<div class="run-mode">' + scName + ' ' + ids.length + ' 人 · ' + total + ' 秒</div></div>' +
    '</div>' +
    '<div class="run-mid" style="flex:1;display:flex;flex-direction:column;justify-content:center">' +
    '<div class="run-time">' + total + '</div>' +
    '<div class="run-label">秒</div></div>' +
    '<div style="padding:0 16px calc(20px + env(safe-area-inset-bottom))">' +
    '<button class="btn block stopkey" id="ctStop">停止计时</button>' +
    '<button class="btn block ghost" id="ctEntry" style="margin-top:9px">边计时边录入成绩</button>' +
    '</div>';
  document.body.appendChild(box);
  keepAwake();

  var endAt = Date.now() + total * 1000;
  var lastSec = total;
  var paused = false, pauseAt = 0, ended = false;
  var bar = box.querySelector('.run-bar');
  var timeEl = box.querySelector('.run-time');

  function tick() {
    if (ended) return;
    var remain = Math.max(0, (endAt - Date.now()) / 1000);
    var sec = Math.ceil(remain);
    if (sec !== lastSec) {
      lastSec = sec;
      timeEl.textContent = sec;
      timeEl.classList.toggle('warn', sec <= 10);
      if (sec <= 10 && sec > 0) { sndWarn(); vibrate(25); }
    }
    bar.style.width = ((1 - remain / total) * 100) + '%';
    if (remain <= 0) { done(false); return; }
    ClassTimer = requestAnimationFrame(tick);
  }

  function elapsedNow(at) {
    return Math.max(1, Math.min(total, Math.round(total - Math.max(0, (endAt - at) / 1000))));
  }

  function done(early) {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(ClassTimer);
    ClassTimer = null;
    var sec = early ? elapsedNow(Date.now()) : total;
    if (early) { timeEl.textContent = '0'; }
    sndEnd(); vibrate([120, 60, 120, 60, 240]);
    box.remove();
    releaseAwake();
    openEntryStart(sec, ids);
  }

  function quit() {
    ended = true;
    cancelAnimationFrame(ClassTimer);
    ClassTimer = null;
    if (box.parentNode) box.remove();
    releaseAwake();
    render();
  }

  /* ---- 停止：按实际用时去录入成绩 ---- */
  box.querySelector('#ctStop').onclick = function () {
    if (paused || ended) return;
    pauseAt = Date.now();
    paused = true;
    cancelAnimationFrame(ClassTimer);
    var used = elapsedNow(pauseAt);
    var m = Modal.open(
      '<div class="sheet-h"><div class="sheet-t">停止计时？</div></div>' +
      '<div class="help" style="margin-bottom:14px">已经跳了 <b>' + used + ' 秒</b>。停止后按这 <b>' + used + ' 秒</b> 的次数录入成绩。</div>' +
      '<button class="btn primary block" id="ctStopOk">停止并录入成绩</button>' +
      '<div style="height:8px"></div>' +
      '<button class="btn block" id="ctStopBack">继续计时</button>' +
      '<div style="height:8px"></div>' +
      '<button class="btn block ghost" id="ctStopDrop">放弃这次，返回测试页</button>',
      { center: true, locked: true });
    m.el.querySelector('#ctStopOk').onclick = function () { m.close(); done(true); };
    m.el.querySelector('#ctStopBack').onclick = function () {
      m.close();
      endAt += Date.now() - pauseAt;
      paused = false;
      ClassTimer = requestAnimationFrame(tick);
    };
    m.el.querySelector('#ctStopDrop').onclick = function () { m.close(); quit(); };
  };

  /* ---- 返回：回到开始测试前的画面，本次作废 ---- */
  box.querySelector('#ctBack').onclick = function () {
    if (ended) return;
    var wasRunning = !paused;
    if (wasRunning) {
      pauseAt = Date.now();
      paused = true;
      cancelAnimationFrame(ClassTimer);
    }
    Modal.confirm({
      title: '返回测试前？', ok: '返回',
      html: '本次计时作废，<b>不保存任何成绩</b>。<br>返回后可以重新选班级和范围再开始。'
    }).then(function (ok) {
      if (!ok) {
        if (wasRunning) {
          endAt += Date.now() - pauseAt;
          paused = false;
          ClassTimer = requestAnimationFrame(tick);
        }
        return;
      }
      quit();
    });
  };

  /* ---- 边计时边录入：计时暂停并隐藏，录完回来接着计时 ---- */
  box.querySelector('#ctEntry').onclick = function () {
    if (ended) return;
    var wasRunning = !paused;
    if (wasRunning) {
      pauseAt = Date.now();
      paused = true;
      cancelAnimationFrame(ClassTimer);
    }
    box.style.display = 'none';
    openEntryStart(total, ids, function () {
      // 录入界面关闭后回来
      if (ended) return;
      if (wasRunning) {
        endAt += Date.now() - pauseAt;
        paused = false;
        box.style.display = '';
        lastSec = -1;               // 强制重绘一次数字
        ClassTimer = requestAnimationFrame(tick);
      } else {
        box.style.display = '';
      }
    }, true);
  };

  ClassTimer = requestAnimationFrame(tick);
}

/* ---------------- 录入：全屏名单 + 输入对话框 ---------------- */
var Entry = {
  el: null, cid: null, date: null, secs: 60, ids: null,
  list: [], doneIds: {}, history: [],
  dialog: null, curSid: null, buf: '', busy: false,
  onExit: null, overlay: false, q: ''
};

/** 全班统测结束 → 打开录入名单（本次范围内的全部学生都在这里） */
function openEntryStart(secs, ids, onExit, overlay) {
  // secs = 0 表示不启动本机计时，直接录入
  secs = (typeof secs === 'number' && secs >= 0) ? secs : 60;
  var c = curClass();
  var all = sortedStudents(c);
  var list = (ids && ids.length)
    ? all.filter(function (s) { return ids.indexOf(s.id) >= 0; })
    : all;
  if (!list.length) { toast('本次名单是空的，请先选学生'); return; }
  if (Entry.dialog) { Entry.dialog.close(); Entry.dialog = null; }

  Entry.onExit = onExit || null;
  Entry.overlay = !!overlay;
  Entry.cid = c.id;
  Entry.date = UI.date;
  Entry.secs = secs;
  Entry.ids = (ids && ids.length) ? ids.slice() : null;
  Entry.list = list;
  Entry.doneIds = {};
  Entry.history = [];
  Entry.buf = '';
  Entry.curSid = null;
  Entry.busy = false;
  Entry.q = '';
  renderEntryList();
}

function entryLeft() {
  return Entry.list.filter(function (s) { return !Entry.doneIds[s.id]; });
}

/** 按搜索词过滤未录入学生（姓名或学号） */
function entryFiltered(left) {
  var k = (Entry.q || '').trim().toLowerCase();
  if (!k) return left;
  return left.filter(function (s) {
    return String(s.name || '').toLowerCase().indexOf(k) >= 0 ||
      String(s.no || '').toLowerCase().indexOf(k) >= 0;
  });
}

/** 渲染全屏名单 */
function renderEntryList() {
  if (!Entry.el) {
    Entry.el = document.createElement('div');
    Entry.el.className = 'elist';
    document.body.appendChild(Entry.el);
  }
  var c = classById(Entry.cid);
  var dm = dayMap(Entry.cid, Entry.date);
  var total = Entry.list.length;
  var doneN = Object.keys(Entry.doneIds).length;
  var left = entryLeft();
  var allN = c ? sortedStudents(c).length : total;
  var scopeTip = (Entry.ids && Entry.ids.length < allN) ? scopeLabel(UI.testScope) : '全班';

  var rows = left.map(function (s, i) {
    var arr = dm[s.id] || [];
    var best = arr.length ? Math.max.apply(null, arr.map(function (r) { return r.value; })) : null;
    return '<div class="elrow" data-sid="' + s.id + '">' +
      '<div class="elno">' + (i + 1) + '</div>' +
      '<div class="elmain">' +
      '<div class="elname">' + esc(s.name) +
      '<span class="gtag ' + (s.gender === '男' ? 'm' : 'f') + '">' + s.gender + '</span></div>' +
      '<div class="elmeta">' + (s.no ? '学号 ' + esc(s.no) : '无学号') +
      (best != null ? ' · 今日已有 ' + best + ' 个' : '') + '</div></div>' +
      '<div class="elright"><span class="elgo">录入 ›</span></div>' +
      '</div>';
  }).join('');

  var shown = entryFiltered(left);
  var q = Entry.q || '';
  var rowsShown = shown.map(function (s, i) {
    var arr = dm[s.id] || [];
    var best = arr.length ? Math.max.apply(null, arr.map(function (r) { return r.value; })) : null;
    return '<div class="elrow" data-sid="' + s.id + '">' +
      '<div class="elno">' + (i + 1) + '</div>' +
      '<div class="elmain">' +
      '<div class="elname">' + esc(s.name) +
      '<span class="gtag ' + (s.gender === '男' ? 'm' : 'f') + '">' + s.gender + '</span></div>' +
      '<div class="elmeta">' + (s.no ? '学号 ' + esc(s.no) : '无学号') +
      (best != null ? ' · 今日已有 ' + best + ' 个' : '') + '</div></div>' +
      '<div class="elright"><span class="elgo">录入 ›</span></div>' +
      '</div>';
  }).join('');

  var searchBar = left.length
    ? '<div class="elist-search">' +
      '<input class="input" id="elQ" type="search" autocomplete="off" ' +
      'placeholder="搜索姓名或学号，快速找到未录入的学生" value="' + esc(q) + '">' +
      (q ? '<button class="elq-clear" id="elQClear" aria-label="清空">×</button>' : '') +
      '</div>' +
      (q ? '<div class="elq-meta">找到 <b>' + shown.length + '</b> 人' +
        (shown.length ? '' : ' · 没有匹配的学生') + '</div>' : '')
    : '';

  Entry.el.style.pointerEvents = '';
  Entry.el.innerHTML =
    '<div class="elist-head">' +
    '<button class="elist-back" id="elBack">← 返回</button>' +
    '<div class="elist-tt">录入成绩<em>' + scopeTip + ' ' + total + ' 人 · ' +
    (Entry.secs > 0 ? '本轮 ' + Entry.secs + ' 秒' : '直接录入') + '</em></div>' +
    '<div class="elist-prog">已录 <b>' + doneN + '</b>/' + total + '</div>' +
    '</div>' +
    (left.length
      ? '<div class="elist-body">' +
      searchBar +
      '<div class="elist-tip">点名字录入 · 保存后名字消失并自动弹下一位</div>' +
      (rowsShown
        ? '<div class="elist-rows">' + rowsShown + '</div>'
        : '<div class="elq-none">没有找到匹配的学生<br><span style="font-size:13px;opacity:.7">换个字试试，或点右上角 × 清空搜索</span></div>') +
      '</div>' +
      '<div class="elist-foot">' +
      '<button class="btn teal block" id="elFirst">' + (q && shown.length ? '从搜索到的第一位开始' : '从第一位开始') + '</button>' +
      '<button class="btn block ghost" id="elEnd" style="margin-top:9px">结束录入</button>' +
      '</div>'
      : '<div class="elist-body done"><div class="elist-done">' +
      '<div class="edbig">✓</div><div class="edt">本轮全部录完</div>' +
      '<div class="eds">' + total + ' 位学生都已录入</div></div></div>' +
      '<div class="elist-foot"><button class="btn teal block" id="elDone">查看当日成绩</button></div>');

  var back = Entry.el.querySelector('#elBack');
  if (back) back.onclick = function () {
    if (Object.keys(Entry.doneIds).length) {
      Modal.confirm({
        title: Entry.onExit ? '返回计时？' : '结束录入？', ok: '确定',
        html: '已经录好的 <b>' + Object.keys(Entry.doneIds).length + '</b> 条成绩会保留。'
      }).then(function (ok) { if (ok) exitEntry(); });
    } else {
      exitEntry();
    }
  };

  var first = Entry.el.querySelector('#elFirst');
  if (first) first.onclick = function () {
    var l = entryFiltered(entryLeft());
    if (l.length) openEntryDialog(l[0].id);
  };

  /* ---- 顶部搜索 ---- */
  var qEl = Entry.el.querySelector('#elQ');
  if (qEl) {
    qEl.value = Entry.q || '';
    var composing = false;
    function applyQ(val) {
      Entry.q = val;
      renderEntryList();
      var ni = Entry.el.querySelector('#elQ');
      if (ni) {
        ni.focus();
        try { ni.setSelectionRange(ni.value.length, ni.value.length); } catch (e) { }
      }
    }
    qEl.addEventListener('compositionstart', function () { composing = true; });
    qEl.addEventListener('compositionend', function () {
      composing = false;
      applyQ(qEl.value);
    });
    qEl.addEventListener('input', function (e) {
      if (composing) return;               // 中文输入法拼写中不重绘
      // 不重绘也能实时过滤时更流畅，但为了同步计数与"找到 N 人"，这里重绘并恢复焦点
      clearTimeout(qEl._t);
      qEl._t = setTimeout(function () { applyQ(qEl.value); }, 60);
    });
    qEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        var l = entryFiltered(entryLeft());
        if (l.length) openEntryDialog(l[0].id);
      }
    });
  }
  var qClear = Entry.el.querySelector('#elQClear');
  if (qClear) qClear.onclick = function () {
    Entry.q = '';
    renderEntryList();
    var ni = Entry.el.querySelector('#elQ');
    if (ni) ni.focus();
  };

  var end = Entry.el.querySelector('#elEnd');
  if (end) end.onclick = function () {
    var n = Object.keys(Entry.doneIds).length;
    if (!n) { exitEntry(); return; }
    Modal.confirm({ title: '结束录入？', ok: '结束', html: '已经录好的 <b>' + n + '</b> 条成绩会保留。' })
      .then(function (ok) { if (ok) exitEntry(); });
  };

  var doneBtn = Entry.el.querySelector('#elDone');
  if (doneBtn) doneBtn.onclick = function () { exitEntry(); };

  Array.prototype.forEach.call(Entry.el.querySelectorAll('.elrow'), function (row) {
    row.onclick = function () { openEntryDialog(row.dataset.sid); };
  });
}

/** 点名字 → 弹出输入对话框 */
function openEntryDialog(sid) {
  var s = findStudent(Entry.cid, sid);
  if (!s) { toast('找不到这名学生'); return; }
  if (Entry.dialog) {
    var om = Entry.dialog;
    Entry.dialog = null;
    om.close();
  }
  Entry.curSid = sid;
  Entry.buf = '';
  Entry.busy = false;

  var left = entryLeft();
  var pos = 1;
  left.forEach(function (x, i) { if (x.id === sid) pos = i + 1; });
  var best = dayBest(Entry.cid, Entry.date, sid);

  var m = Modal.open(
    '<div class="edlg-h"><span>第 <b>' + pos + '</b> / ' + left.length + ' 位</span>' +
    '<button class="xbtn" id="edClose">×</button></div>' +
    '<div class="edlg-name">' + esc(s.name) + '</div>' +
    '<div class="edlg-meta">' + (s.no ? '学号 ' + esc(s.no) + ' · ' : '') + s.gender +
    (best != null ? ' · 今日最好 ' + best + ' 个' : ' · 今日未测') + '</div>' +
    '<div class="entry-val empty" id="evVal">0</div>' +
    '<div class="pad in">' +
    [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) {
      return '<button class="key" data-k="' + n + '">' + n + '</button>';
    }).join('') +
    '<button class="key fn" data-k="del">删除</button>' +
    '<button class="key" data-k="0">0</button>' +
    '<button class="key ok" data-k="ok">保存</button>' +
    '</div>' +
    '<div class="edlg-foot">' +
    '<button class="btn ghost" id="edSkip">跳过</button>' +
    '<button class="btn ghost" id="edPrev">上一位</button>' +
    '<button class="btn ghost" id="edEnd">结束</button>' +
    '</div>',
    { center: true, onClose: function () { Entry.dialog = null; Entry.curSid = null; } });

  Entry.dialog = m;
  m.el.querySelectorAll('[data-k]').forEach(function (b) {
    b.onclick = function () { onEntryKey(b.dataset.k); };
  });
  m.el.querySelector('#edClose').onclick = function () { m.close(); };
  m.el.querySelector('#edSkip').onclick = function () { skipEntry(); };
  m.el.querySelector('#edPrev').onclick = function () { prevEntry(); };
  m.el.querySelector('#edEnd').onclick = function () {
    Modal.confirm({ title: '结束录入？', ok: '结束', html: '已经录好的成绩会保留。' })
      .then(function (ok) { if (ok) exitEntry(); });
  };
}

function onEntryKey(k) {
  if (!Entry.dialog) return;
  if (k === 'ok') { commitEntry(); return; }
  if (k === 'del') {
    Entry.buf = Entry.buf.slice(0, -1);
  } else {
    if (Entry.buf.length >= 3) return;
    Entry.buf += k;
  }
  var el = Entry.dialog.el.querySelector('#evVal');
  if (el) {
    el.textContent = Entry.buf || '0';
    el.classList.toggle('empty', !Entry.buf);
    el.classList.remove('pop');
    void el.offsetWidth;
    if (k !== 'del') el.classList.add('pop');
  }
  if (k !== 'del') vibrate(8);
}

function commitEntry() {
  if (Entry.busy) return;
  if (!Entry.buf) { toast('请输入成绩'); return; }
  var sid = Entry.curSid;
  if (!sid) return;
  Entry.busy = true;
  var val = parseInt(Entry.buf, 10);
  addRecord(Entry.cid, sid, Entry.date, val, 'class', Entry.secs || 60);
  var rec = DB.records[DB.records.length - 1];
  Entry.doneIds[sid] = val;
  Entry.history.push({ sid: sid, rid: rec.id });
  vibrate(22);

  if (Entry.dialog) {
    var m = Entry.dialog;
    Entry.dialog = null;
    Entry.curSid = null;
    m.close();
  }
  Entry.buf = '';
  goNextEntry(sid);
}

/** 保存后：名字从名单消失 → 自动弹出下一位 */
function goNextEntry(doneSid) {
  var row = Entry.el && Entry.el.querySelector('.elrow[data-sid="' + doneSid + '"]');
  if (row) row.classList.add('gone');
  if (Entry.el) Entry.el.style.pointerEvents = 'none';

  setTimeout(function () {
    if (!Entry.el) return;          // 期间已退出录入
    renderEntryList();
    Entry.el.style.pointerEvents = '';
    var left = entryLeft();
    if (!left.length) return;
    // 有搜索词时，只在这一批（过滤后的）学生里顺序往下走
    var pool = entryFiltered(left);
    if (!pool.length) return;
    var idx = -1;
    pool.forEach(function (x, i) { if (x.id === doneSid) idx = i; });
    var next = null;
    if (idx >= 0) {
      for (var i = idx + 1; i < pool.length; i++) {
        if (!Entry.doneIds[pool[i].id]) { next = pool[i]; break; }
      }
    }
    if (!next) {
      for (var j = 0; j < pool.length; j++) {
        if (!Entry.doneIds[pool[j].id]) { next = pool[j]; break; }
      }
    }
    // 搜索的那几位都录完了，就别硬弹别人
    if (!next) return;
    setTimeout(function () { openEntryDialog(next.id); }, 20);
  }, 250);
}

/** 跳过：这名学生挪到名单末尾，稍后再录 */
function skipEntry() {
  var sid = Entry.curSid;
  if (!sid) return;
  var s = findStudent(Entry.cid, sid);
  if (Entry.dialog) {
    var m = Entry.dialog;
    Entry.dialog = null;
    Entry.curSid = null;
    m.close();
  }
  Entry.buf = '';
  if (s) {
    Entry.list = Entry.list.filter(function (x) { return x.id !== sid; });
    Entry.list.push(s);
  }
  renderEntryList();
  var left = entryLeft();
  if (left.length) openEntryDialog(left[0].id);
}

/** 上一位：撤回刚录的成绩，重新录 */
function prevEntry() {
  if (!Entry.history.length) { toast('还没有录过的成绩'); return; }
  var last = Entry.history.pop();
  delRecord(last.rid);
  delete Entry.doneIds[last.sid];
  if (Entry.dialog) {
    var m = Entry.dialog;
    Entry.dialog = null;
    Entry.curSid = null;
    m.close();
  }
  Entry.buf = '';
  renderEntryList();
  openEntryDialog(last.sid);
}

/** 退出录入，回当日成绩 */
function exitEntry() {
  if (Entry.dialog) { Entry.dialog.close(); Entry.dialog = null; }
  if (Entry.el) { Entry.el.remove(); Entry.el = null; }
  var n = Object.keys(Entry.doneIds).length;
  var cb = Entry.onExit;
  var wasOverlay = Entry.overlay;
  Entry.onExit = null;
  Entry.overlay = false;
  Entry.list = []; Entry.doneIds = {}; Entry.history = [];
  Entry.curSid = null; Entry.buf = ''; Entry.busy = false;

  if (n) toast('已录入 ' + n + ' 人');

  if (typeof cb === 'function') {
    // 从计时界面进来的：回到计时界面，不跳页
    cb();
    return;
  }
  if (!wasOverlay) {
    UI.scoreTab = 'day';
    go('score');
  } else {
    render();
  }
}

/* 旧接口保留，内部走新流程 */
function buildEntryQueue(startSid, skipDone, secs, ids) {
  openEntryStart(secs || 60, ids);
  if (startSid) openEntryDialog(startSid);
}
function closeEntry() { exitEntry(); }

/* ---------------- 单人计数 ---------------- */
function pickSingleStudent() {
  var c = curClass();
  var list = sortedStudents(c);
  if (!list.length) { toast('先导入名单'); return; }
  var st = { q: '', scope: 'all' };

  var m = Modal.open(
    '<div class="sheet-h"><div class="sheet-t">选一名学生</div><button class="xbtn" data-close>×</button></div>' +
    '<div class="searchbox">' +
    '<input class="input" id="ssQ" type="search" autocomplete="off" placeholder="打字找学生：姓名或学号">' +
    '</div>' +
    '<div class="seg seg3" id="ssSeg" style="margin:9px 0 6px">' +
    '<button data-sc="all" class="on">全班</button>' +
    '<button data-sc="male">男生</button>' +
    '<button data-sc="female">女生</button>' +
    '</div>' +
    '<div class="pick-meta" id="ssMeta"></div>' +
    '<div class="slist pick-scroll" id="ssList"></div>',
    {});

  var listEl = m.el.querySelector('#ssList');
  var metaEl = m.el.querySelector('#ssMeta');
  var input = m.el.querySelector('#ssQ');

  function matched() {
    var q = st.q.trim().toLowerCase();
    return list.filter(function (s) {
      if (st.scope === 'male' && s.gender !== '男') return false;
      if (st.scope === 'female' && s.gender !== '女') return false;
      if (!q) return true;
      return String(s.name || '').toLowerCase().indexOf(q) >= 0 ||
        String(s.no || '').toLowerCase().indexOf(q) >= 0;
    });
  }

  function paint() {
    var arr = matched();
    var scopeName = st.scope === 'male' ? '男生' : (st.scope === 'female' ? '女生' : '全班');
    metaEl.innerHTML = arr.length === list.length && !st.q
      ? '共 <b>' + list.length + '</b> 人'
      : (scopeName + (st.q ? ' · 找到 <b>' + arr.length + '</b> 人' : ' ' + arr.length + ' 人'));
    if (!arr.length) {
      listEl.innerHTML = emptyBox('没有找到这个学生，换个字试试');
      return;
    }
    listEl.innerHTML = arr.map(function (s) {
      var b = dayBest(c.id, UI.date, s.id);
      return '<div class="srow" data-sid="' + s.id + '">' +
        '<div class="sno">' + esc(s.no || '—') + '</div>' +
        '<div class="grow"><div class="sname">' + esc(s.name) +
        ' <span class="gtag ' + (s.gender === '男' ? 'm' : 'f') + '">' + s.gender + '</span></div>' +
        '<div class="smeta">' + (b == null ? '今天未测' : '今天最好 ' + b + ' 个') + '</div></div>' +
        '<div class="btn-test">选</div></div>';
    }).join('');
  }

  listEl.addEventListener('click', function (e) {
    var row = e.target.closest('.srow');
    if (!row) return;
    m.close();
    openSingleTest(row.dataset.sid);
  });

  input.addEventListener('input', function () {
    st.q = input.value;
    paint();
  });

  m.el.querySelectorAll('#ssSeg button').forEach(function (b) {
    b.onclick = function () {
      m.el.querySelectorAll('#ssSeg button').forEach(function (x) { x.classList.toggle('on', x === b); });
      st.scope = b.dataset.sc;
      paint();
    };
  });

  paint();
}

function openSingleTest(sid) {
  var c = curClass();
  var s = findStudent(c.id, sid);
  if (!s) return;
  askDuration({
    title: s.name + ' · 计时测试', def: 60,
    tip: '开始前有 3 秒读秒；每点一下下半屏记 1 个，响铃并振动；时间到自动保存，中途也能按「停止」。'
  }, function (secs) { startSingle(s, secs); });
}

function startSingle(s, secs) {
  countdown3(secs + ' 秒准备', function () { runSingle(s, secs); }, function () {
    render();
    toast('已返回，未开始计时');
  });
}

var Run = {
  cid: null, s: null, total: 60, endAt: 0, count: 0, raf: 0, el: null,
  lastSec: 0, done: false, lastTap: 0, lastRec: null, paused: false, pauseAt: 0, elapsedSec: 0
};

function runSingle(s, secs) {
  var c = curClass();
  Run.cid = c.id; Run.s = s; Run.total = secs; Run.count = 0;
  Run.done = false; Run.lastTap = 0; Run.lastSec = secs;
  Run.paused = false; Run.elapsedSec = 0;
  Run.endAt = Date.now() + secs * 1000;

  var box = document.createElement('div');
  box.className = 'run';
  box.innerHTML =
    '<div class="run-bar"></div>' +
    '<div class="run-head">' +
    '<button class="stoptag back" id="rsBack">← 返回</button>' +
    '<div class="run-title center"><div class="run-who">' + esc(s.name) + '</div>' +
    '<div class="run-mode">' + secs + ' 秒 · 手动计数</div></div>' +
    '<button class="stoptag" id="rsStop">停止</button></div>' +
    '<div class="run-mid">' +
    '<div class="run-time" id="rsTime">' + secs + '</div>' +
    '</div>' +
    '<div class="tapzone" id="rsZone">' +
    '<div class="run-num" id="rsNum">0</div>' +
    '<div class="run-label">个</div>' +
    '<div class="zt" style="margin-top:10px">点这里计数</div>' +
    '<div class="zs">每按一次 +1</div>' +
    '</div>';
  document.body.appendChild(box);
  Run.el = box;
  keepAwake();

  var zone = box.querySelector('#rsZone');
  var numEl = box.querySelector('#rsNum');
  var timeEl = box.querySelector('#rsTime');
  var bar = box.querySelector('.run-bar');

  function inc() {
    var now = Date.now();
    if (now - Run.lastTap < 45) return;   // 防手抖重复
    Run.lastTap = now;
    Run.count++;
    numEl.textContent = Run.count;
    numEl.classList.remove('pop'); void numEl.offsetWidth; numEl.classList.add('pop');
    zone.classList.add('hit');
    setTimeout(function () { zone.classList.remove('hit'); }, 70);
    sndCount(); vibrate(26);
    if (Run.count % 10 === 0) vibrate([20, 30, 20]);
  }

  zone.addEventListener('pointerdown', function (e) { e.preventDefault(); inc(); });

  function tick() {
    var remain = Math.max(0, (Run.endAt - Date.now()) / 1000);
    var sec = Math.ceil(remain);
    if (sec !== Run.lastSec) {
      Run.lastSec = sec;
      timeEl.textContent = sec;
      timeEl.classList.toggle('warn', sec <= 10);
      if (sec <= 10 && sec > 0) { sndWarn(); vibrate(20); }
    }
    bar.style.width = ((1 - remain / Run.total) * 100) + '%';
    if (remain <= 0) { finishSingle(false); return; }
    Run.raf = requestAnimationFrame(tick);
  }
  Run.raf = requestAnimationFrame(tick);

  /* ---- 中途停止 ---- */
  box.querySelector('#rsStop').onclick = function (e) {
    e.stopPropagation();
    if (Run.done || Run.paused) return;
    Run.pauseAt = Date.now();
    Run.paused = true;
    cancelAnimationFrame(Run.raf);
    var used = Math.max(1, Math.min(Run.total, Math.round(Run.total - Math.max(0, (Run.endAt - Run.pauseAt) / 1000))));

    var m = Modal.open(
      '<div class="sheet-h"><div class="sheet-t">停止计时？</div></div>' +
      '<div class="help" style="margin-bottom:14px">' + esc(s.name) + '：已计 <b>' + Run.count + '</b> 个，用时 <b>' + used + '</b> 秒。</div>' +
      '<button class="btn primary block" id="stSave">停止并保存成绩</button>' +
      '<div style="height:8px"></div>' +
      '<button class="btn block" id="stBack">继续计时</button>' +
      '<div style="height:8px"></div>' +
      '<button class="btn block ghost" id="stDrop">放弃本次，返回</button>',
      { center: true, locked: true });

    m.el.querySelector('#stSave').onclick = function () {
      m.close();
      Run.elapsedSec = used;
      finishSingle(true);
    };
    m.el.querySelector('#stBack').onclick = function () {
      m.close();
      Run.endAt += Date.now() - Run.pauseAt;
      Run.paused = false;
      Run.lastSec = Math.ceil(Math.max(0, (Run.endAt - Date.now()) / 1000)) + 1;
      Run.raf = requestAnimationFrame(tick);
    };
    m.el.querySelector('#stDrop').onclick = function () { m.close(); quitRun(); };
  };

  /* ---- 返回：回到开始测试前的画面，本次作废 ---- */
  box.querySelector('#rsBack').onclick = function (e) {
    e.stopPropagation();
    if (Run.done) return;
    var wasRunning = !Run.paused;
    if (wasRunning) {
      Run.pauseAt = Date.now();
      Run.paused = true;
      cancelAnimationFrame(Run.raf);
    }
    Modal.confirm({
      title: '返回测试前？', ok: '返回',
      html: '本次<b>不保存</b>成绩，' + esc(s.name) + ' 已计的 <b>' + Run.count + '</b> 个会丢弃。'
    }).then(function (ok) {
      if (!ok) {
        if (wasRunning) {
          Run.endAt += Date.now() - Run.pauseAt;
          Run.paused = false;
          Run.lastSec = Math.ceil(Math.max(0, (Run.endAt - Date.now()) / 1000)) + 1;
          Run.raf = requestAnimationFrame(tick);
        }
        return;
      }
      quitRun();
    });
  };

  function quitRun() {
    Run.done = true;
    cancelAnimationFrame(Run.raf);
    if (Run.el) { Run.el.remove(); Run.el = null; }
    releaseAwake();
    render();
  }
}

function finishSingle(early) {
  if (Run.done) return;
  Run.done = true;
  cancelAnimationFrame(Run.raf);
  releaseAwake();
  sndEnd(); vibrate([100, 50, 100, 50, 200]);
  if (Run.el) { Run.el.remove(); Run.el = null; }

  var c = classById(Run.cid);
  var s = findStudent(c.id, Run.s.id);
  var before = dayBest(c.id, UI.date, s.id);
  var pb = bestBefore(c.id, s.id, UI.date);
  var usedSec = early ? (Run.elapsedSec || Run.total) : Run.total;
  addRecord(c.id, s.id, UI.date, Run.count, 'single', usedSec);
  var rec = DB.records[DB.records.length - 1];
  Run.lastRec = rec;

  var box = document.createElement('div');
  box.className = 'result';

  function paint() {
    var cmp = '';
    if (before != null) {
      var d = rec.value - before;
      cmp = d > 0 ? '今天最好 +' + d : (d === 0 ? '和今天最好一样' : '今天最好 ' + (-d) + ' 个未超过');
    }
    var pbLine = '';
    if (pb != null) {
      var dd = rec.value - pb;
      pbLine = dd > 0
        ? '<b style="color:#63e0b4">↑ 破个人最好 +' + dd + '</b>'
        : '<span style="opacity:.6">个人最好 ' + pb + '</span>';
    }
    box.innerHTML =
      '<div class="rw">' + esc(s.name) + ' · ' + Run.total + ' 秒' + (early ? '（提前停止，实跳 ' + usedSec + ' 秒）' : '') + '</div>' +
      '<div class="rn">' + rec.value + '</div>' +
      '<div class="rs">个</div>' +
      (pbLine ? '<div class="rw2">' + pbLine + '</div>' : '') +
      (cmp ? '<div class="rs" style="margin-top:2px">' + cmp + '</div>' : '') +
      '<div style="display:flex;gap:9px;margin-top:26px;flex-wrap:wrap;justify-content:center">' +
      '<button class="btn" id="rsMinus" style="background:rgba(255,255,255,.12);color:#fff;border-color:rgba(255,255,255,.2)">−1</button>' +
      '<button class="btn" id="rsPlus" style="background:rgba(255,255,255,.12);color:#fff;border-color:rgba(255,255,255,.2)">+1</button>' +
      '<button class="btn" id="rsEdit" style="background:rgba(255,255,255,.12);color:#fff;border-color:rgba(255,255,255,.2)">改</button>' +
      '</div>' +
      '<div style="display:flex;gap:9px;margin-top:12px">' +
      '<button class="btn" id="rsAgain" style="background:rgba(255,255,255,.12);color:#fff;border-color:rgba(255,255,255,.2)">再测一次</button>' +
      '<button class="btn teal" id="rsDone">完成</button></div>' +
      '<div class="rs" style="margin-top:14px;font-size:12px">已自动保存到 ' + esc(s.name) + ' 名下</div>';
    box.querySelector('#rsPlus').onclick = function () { rec.value++; saveDB(); paint(); };
    box.querySelector('#rsMinus').onclick = function () { rec.value = Math.max(0, rec.value - 1); saveDB(); paint(); };
    box.querySelector('#rsEdit').onclick = function () {
      Modal.askNumber({ title: '修改成绩', label: '个数', value: rec.value }).then(function (v) {
        if (v == null) return;
        rec.value = Math.max(0, Math.round(v));
        saveDB(); paint();
      });
    };
    box.querySelector('#rsAgain').onclick = function () {
      box.remove();
      startSingle(s, Run.total);
    };
    box.querySelector('#rsDone').onclick = function () {
      box.remove();
      renderDebounced();
      toast('已保存');
    };
  }
  paint();
  document.body.appendChild(box);
}

/* =====================================================================
   七、启动
   ===================================================================== */
function initDateChip() {
  $('#dateChip').onclick = function () {
    var m = Modal.open(
      '<div class="sheet-h"><div class="sheet-t">选择日期</div><button class="xbtn" data-close>×</button></div>' +
      '<div class="field"><label>补录或查看哪一天</label><input class="input" type="date" id="dcDate" value="' + UI.date + '"></div>' +
      '<button class="btn primary block" id="dcOk">确定</button>' +
      '<div style="height:8px"></div>' +
      '<button class="btn block ghost" id="dcToday">回到今天</button>',
      { center: true });
    m.el.querySelector('#dcOk').onclick = function () {
      var v = m.el.querySelector('#dcDate').value;
      if (v) { UI.date = v; m.close(); render(); }
    };
    m.el.querySelector('#dcToday').onclick = function () {
      UI.date = todayStr(); m.close(); render();
    };
  };
}

function init() {
  loadDB();
  initDateChip();
  $$('#tabbar .tab').forEach(function (b) {
    b.onclick = function () { go(b.dataset.page); };
  });

  $('#view').addEventListener('click', function (e) {
    var tabBtn = e.target.closest('[data-tab]');
    if (tabBtn && UI.page === 'score') {
      UI.scoreTab = tabBtn.dataset.tab;
      render();
      return;
    }
    var a = e.target.closest('[data-act]');
    if (!a) return;
    var map = ACTIONS[UI.page];
    if (!map) return;
    var fn = map[a.dataset.act];
    if (fn) fn(a, e);
  });

  render();

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(function () { });
  }
}

document.addEventListener('DOMContentLoaded', init);
