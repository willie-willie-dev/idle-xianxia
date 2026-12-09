const EXPRESSIONS = ['正常', '开心', '大笑', '冷淡', '愤怒', '厌恶', '害羞', '惊恐'];
const STYLES = [
  ['cel', '当前模板 · 国漫赛璐璐'],
  ['gongbi', '工笔'],
  ['pixel', '像素'],
  ['realistic', '写实'],
  ['complex', '精细厚涂'],
  ['custom', '自定义'],
];
const STYLE_LABEL = Object.fromEntries(STYLES);
const WORLD_KINDS = [
  ['', '全部'],
  ['land', '灵地'],
  ['plant', '灵植'],
  ['beast', '灵兽'],
  ['artifact', '神器'],
];
const ROOTS = [
  ['qian', '乾白'],
  ['kun', '坤黑'],
  ['fire', '火'],
  ['water', '水'],
  ['wood', '木'],
  ['metal', '金'],
  ['earth', '土'],
];
const REALMS = ['炼气', '筑基', '金丹', '元婴', '化神'];
const DEFAULT_ROOTS = { qian: 15, kun: 10, fire: 15, water: 15, wood: 15, metal: 15, earth: 15 };
const PAGES = [
  ['avatars', '头像生成'],
  ['world', '世界物品'],
  ['npcs', '同世'],
  ['characters', '角色'],
  ['events', '事件'],
  ['tune', '调整'],
  ['system', '系统'],
];

const state = {
  page: 'avatars',
  token: readToken(),
  cards: [],
  cardId: '',
  card: null,
  sets: [],
  jobs: [],
  activeJobId: '',
  activeJob: null,
  style: 'realistic',
  styleText: '',
  seeds: 1,
  expressions: new Set(EXPRESSIONS),
  logOpen: false,
  characters: [],
  charMode: '',
  charDraft: null,
  events: [],
  kindFilter: '',
  companyFilter: '',
  realmFilter: '',
  eventId: '',
  eventDetail: null,
  play: null,
  system: null,
  world: null,
  worldKind: '',
  worldSig: '',
  pollTimer: 0,
  building: false,
};

function readToken() {
  try {
    return sessionStorage.getItem('dengxian-admin-token') || '';
  } catch {
    return '';
  }
}

function saveToken(token) {
  state.token = token;
  try {
    if (token) sessionStorage.setItem('dengxian-admin-token', token);
    else sessionStorage.removeItem('dengxian-admin-token');
  } catch {
    /* 隐私模式可能拒绝 sessionStorage，令牌只留在本次内存里 */
  }
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function toast(message, isError) {
  const node = document.querySelector('#toast');
  node.textContent = message;
  node.className = isError ? 'show error' : 'show';
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    node.className = '';
  }, 3200);
}

async function api(pathname, options) {
  const opts = options || {};
  const headers = { ...(opts.headers || {}) };
  if (state.token) headers['x-admin-token'] = state.token;
  let body = opts.body;
  if (body != null && typeof body !== 'string') {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(body);
  }
  const res = await fetch(pathname, { method: opts.method || 'GET', headers, body });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data.error || ('请求失败 ' + res.status));
    error.status = res.status;
    throw error;
  }
  return data;
}

function statusLabel(job) {
  const done = job.progress ? job.progress.done : 0;
  const total = job.progress ? job.progress.total : 0;
  if (job.status === 'queued') return '排队中';
  if (job.status === 'running') return '运行中 ' + done + '/' + total;
  if (job.status === 'done') return '完成 ' + done + '/' + total;
  return '失败';
}

function styleName(job) {
  if (!job || !job.style) return '';
  if (job.style === 'custom') return job.styleText ? '自定义 · ' + job.styleText : '自定义';
  return STYLE_LABEL[job.style] || job.style;
}

function statusClass(status) {
  if (status === 'done') return 'ok';
  if (status === 'failed') return 'bad';
  if (status === 'running') return 'run';
  return 'warn';
}

function formatBytes(n) {
  const size = Number(n) || 0;
  if (size < 1024) return size + ' B';
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB';
  return (size / 1024 / 1024).toFixed(1) + ' MB';
}

function rootsText(roots) {
  if (!roots) return '';
  return ROOTS.map(([key, label]) => label + (roots[key] ?? 0)).join(' ');
}

function splitList(value) {
  return String(value || '').split(/[,，、]/).map((item) => item.trim()).filter(Boolean);
}

function joinList(list) {
  return (list || []).join('、');
}

function renderShell() {
  const titles = Object.fromEntries(PAGES);
  document.querySelector('#sidebar').innerHTML =
    '<p class="brand"><strong>登仙</strong><span>ADMIN · 本地</span></p><nav>' +
    PAGES.map(([id, label]) =>
      '<button type="button" data-action="page" data-page="' + id + '"' +
      (state.page === id ? ' aria-current="page"' : '') + '>' + label + '</button>').join('') +
    '</nav><div class="side-actions"><a href="/">打开游戏</a>' +
    '<button type="button" data-action="rebuild"' + (state.building ? ' disabled' : '') + '>重建前端</button></div>';
  document.querySelector('#topbar').innerHTML =
    '<h1>' + titles[state.page] + '</h1><p class="hint">本地开发工具，不要映射到公网</p>';
}

function stopPoll() {
  if (state.pollTimer) clearInterval(state.pollTimer);
  state.pollTimer = 0;
}

function startPoll() {
  stopPoll();
  state.pollTimer = setInterval(() => {
    if (state.page === 'avatars') pollAvatars();
    if (state.page === 'world' || state.page === 'npcs') pollWorld();
  }, 2000);
}

async function showPage(page) {
  state.page = page;
  renderShell();
  const view = document.querySelector('#view');
  view.innerHTML = '<p class="empty">读取中…</p>';
  try {
    if (page === 'avatars') await renderAvatars();
    else if (page === 'world') await renderWorld();
    else if (page === 'npcs') await renderNpcs();
    else if (page === 'characters') await renderCharacters();
    else if (page === 'events') await renderEvents();
    else if (page === 'tune') renderTune();
    else await renderSystem();
    if (page === 'avatars' || page === 'world' || page === 'npcs') startPoll();
    else stopPoll();
  } catch (err) {
    stopPoll();
    view.innerHTML = '<div class="panel"><p>' + esc(err.message) + '</p>' +
      (err.status === 401 ? tokenBox() : '') + '</div>';
  }
}

function tokenBox() {
  return '<form id="token-form" class="fields"><label class="field">令牌<input name="token" type="password" autocomplete="off"></label><button class="btn" type="submit">保存令牌</button></form>';
}

async function renderAvatars() {
  const [cards, jobs, sets] = await Promise.all([
    api('/api/cards'),
    api('/api/avatars/jobs'),
    api('/api/avatars/sets'),
  ]);
  state.cards = cards.cards || [];
  state.jobs = jobs.jobs || [];
  state.sets = sets.sets || [];
  if (!state.cardId && state.cards[0]) state.cardId = state.cards[0].id;
  if (state.cardId) state.card = await api('/api/cards/' + encodeURIComponent(state.cardId));
  if (!state.activeJobId && state.jobs[0]) state.activeJobId = state.jobs[0].id;
  if (state.activeJobId) {
    try {
      state.activeJob = await api('/api/avatars/jobs/' + encodeURIComponent(state.activeJobId));
    } catch {
      state.activeJob = null;
    }
  }
  const view = document.querySelector('#view');
  view.innerHTML =
    '<section class="split"><div class="panel"><h2>角色卡</h2><ul class="card-list">' +
    (state.cards.length ? state.cards.map((card) =>
      '<li><button type="button" data-action="pick-card" data-id="' + esc(card.id) + '" aria-pressed="' +
      (card.id === state.cardId ? 'true' : 'false') + '">' + esc(card.file) + '</button></li>').join('') :
      '<li class="empty">没有角色卡</li>') +
    '</ul><div id="card-brief"></div></div><div class="stack"><form id="gen-form" class="panel fields"><h2>参数</h2>' +
    '<div class="choices">' + STYLES.map(([id, label]) =>
      '<label><input type="radio" name="style" value="' + id + '"' + (state.style === id ? ' checked' : '') + '>' + label + '</label>').join('') +
    '</div><label class="field">自定义画风<textarea name="styleText" maxlength="200" placeholder="选「自定义」时，这段会整段写进定妆的画风">' +
    esc(state.styleText) + '</textarea></label>' +
    '<p class="hint">当前世界的画风是写实。不改选项时，定妆、建号头像和世界物品都按写实生成。画风写在提示的开头和结尾。自定义只在选中「自定义」时生效。</p>' +
    '<div class="checks">' + EXPRESSIONS.map((name) =>
      '<label><input type="checkbox" name="expr" value="' + name + '"' + (state.expressions.has(name) ? ' checked' : '') + '>' + name + '</label>').join('') +
    '</div><label class="field">定妆候选数（1-3）<input name="seeds" type="number" min="1" max="3" step="1" value="' + state.seeds + '"></label>' +
    '<p class="hint">定妆候选数大于 1 时，生成器只出定妆、不派生表情。生成会消耗 xAI 额度。</p>' +
    '<div class="row"><button class="btn secondary" type="button" data-action="generate" data-mode="master">仅出定妆</button>' +
    '<button class="btn" type="button" data-action="generate" data-mode="set">生成整套</button></div></form>' +
    '<div class="panel" id="job-panel"></div><div class="panel" id="result-panel"></div></div></section>';
  paintBrief();
  paintJobs();
  paintResults();
}

function paintBrief() {
  const node = document.querySelector('#card-brief');
  if (!node) return;
  const card = state.card && state.card.card;
  if (!card) {
    node.innerHTML = '';
    return;
  }
  node.innerHTML = '<dl class="kv" style="margin-top:16px"><dt>名字</dt><dd>' + esc(card.name || state.cardId) +
    '</dd><dt>色调</dt><dd>' + esc(card.theme || '—') + '</dd><dt>气质</dt><dd>' + esc(card.persona || '—') + '</dd></dl>';
}

function paintJobs() {
  const node = document.querySelector('#job-panel');
  if (!node) return;
  const job = state.activeJob;
  const list = state.jobs.map((item) =>
    '<li><button type="button" data-action="pick-job" data-id="' + esc(item.id) + '" aria-pressed="' +
    (item.id === state.activeJobId ? 'true' : 'false') + '">#' + esc(item.id) + ' ' + esc(item.cardId) +
    ' · ' + esc(styleName(item)) +
    ' <span class="badge ' + statusClass(item.status) + '">' + esc(statusLabel(item)) + '</span></button></li>').join('');
  let detail = '<p class="empty">还没有任务</p>';
  if (job) {
    const logs = (job.logs || []).join('\n');
    detail = '<div class="row"><strong>任务 #' + esc(job.id) + ' · ' + esc(styleName(job)) + '</strong><span class="badge ' + statusClass(job.status) + '">' +
      esc(statusLabel(job)) + '</span><button class="btn secondary" type="button" data-action="toggle-log">日志</button></div>' +
      (job.error ? '<p class="hint">' + esc(job.error) + '</p>' : '') +
      '<pre class="log"' + (state.logOpen ? '' : ' hidden') + '>' + esc(logs || '（暂无输出）') + '</pre>';
  }
  node.innerHTML = '<h2>任务</h2>' + detail + (list ? '<ul class="job-list" style="margin-top:12px">' + list + '</ul>' : '');
}

function imagesForCard() {
  if (state.activeJob && state.activeJob.name === state.cardId && state.activeJob.artifacts && state.activeJob.artifacts.length) {
    return state.activeJob.artifacts;
  }
  const set = state.sets.find((item) => item.name === state.cardId);
  return set ? set.images : [];
}

function whiteText(value) {
  if (value === true) return '<span class="badge ok">白底</span>';
  if (value === false) return '<span class="badge bad">非白底</span>';
  return '<span class="badge">未检</span>';
}

function paintResults() {
  const node = document.querySelector('#result-panel');
  if (!node) return;
  const images = imagesForCard();
  node.innerHTML = '<h2>结果</h2>' + (images.length ? '<div class="grid">' + images.map((image) =>
    '<button type="button" class="thumb" data-action="zoom" data-src="' + esc(image.url) + '" data-cap="' + esc(image.file) + '">' +
    '<img src="' + esc(image.url) + '" alt="' + esc(image.file) + '"><span>' + esc(image.expression || image.file) + ' ' + whiteText(image.whiteBg) + '</span></button>').join('') +
    '</div>' : '<p class="empty">这个角色卡还没有套装</p>');
}

async function pollAvatars() {
  try {
    const list = await api('/api/avatars/jobs');
    state.jobs = list.jobs || [];
    if (state.activeJobId) {
      const prev = state.activeJob && state.activeJob.status;
      state.activeJob = await api('/api/avatars/jobs/' + encodeURIComponent(state.activeJobId));
      if ((state.activeJob.status === 'done' || state.activeJob.status === 'failed') && prev !== state.activeJob.status) {
        const sets = await api('/api/avatars/sets');
        state.sets = sets.sets || [];
      }
    }
    paintJobs();
    paintResults();
  } catch (err) {
    if (err.status === 401) toast(err.message, true);
  }
}

async function generate(mode) {
  if (!state.cardId) {
    toast('先选一张角色卡', true);
    return;
  }
  const form = document.querySelector('#gen-form');
  const style = (form.querySelector('input[name="style"]:checked') || {}).value || 'cel';
  const styleText = (form.styleText && form.styleText.value || '').trim();
  const seeds = Number(form.seeds.value);
  const expressions = [...form.querySelectorAll('input[name="expr"]:checked')].map((node) => node.value);
  state.style = style;
  state.styleText = styleText;
  state.seeds = seeds;
  state.expressions = new Set(expressions);
  if (style === 'custom' && !styleText) {
    toast('自定义风格要写一段画风', true);
    return;
  }
  const onlyMaster = mode === 'master';
  if (!Number.isInteger(seeds) || seeds < 1 || seeds > 3) {
    toast('定妆候选数必须是 1 到 3 的整数', true);
    return;
  }
  if (!onlyMaster && seeds === 1 && expressions.length === 0) {
    toast('至少选一个表情', true);
    return;
  }
  const noun = onlyMaster ? '只出 ' + seeds + ' 张定妆' : (seeds > 1 ? '定妆候选数大于 1，生成器只会出定妆' : '生成定妆和所选表情');
  if (!window.confirm(noun + '，会消耗 xAI 额度。确定开始？')) return;
  const created = await api('/api/avatars/jobs', {
    method: 'POST',
    body: { cardId: state.cardId, style, styleText, expressions, seeds, onlyMaster },
  });
  state.activeJobId = created.jobId;
  state.logOpen = true;
  state.activeJob = await api('/api/avatars/jobs/' + encodeURIComponent(created.jobId));
  const jobs = await api('/api/avatars/jobs');
  state.jobs = jobs.jobs || [];
  paintJobs();
  paintResults();
  toast('任务 #' + created.jobId + ' 已加入队列');
}

async function renderCharacters() {
  const [list, sets] = await Promise.all([api('/api/characters'), api('/api/avatars/sets')]);
  state.characters = list.characters || [];
  state.sets = sets.sets || [];
  const rows = state.characters.map((character) =>
    '<tr><td>' + esc(character.id) + '</td><td>' + esc(character.name) + '</td><td>' + esc(character.realm) +
    '</td><td>' + esc(rootsText(character.roots)) + '</td><td>' + esc(character.avatarSet || '—') +
    '</td><td class="row"><button class="btn secondary" type="button" data-action="edit-character" data-id="' + esc(character.id) +
    '">编辑</button><button class="btn danger" type="button" data-action="delete-character" data-id="' + esc(character.id) +
    '" data-name="' + esc(character.name) + '">删除</button></td></tr>').join('');
  document.querySelector('#view').innerHTML =
    '<div class="stack"><div class="panel"><div class="row" style="justify-content:space-between"><h2>列表</h2>' +
    '<button class="btn" type="button" data-action="new-character">新建</button></div>' +
    (rows ? '<table><thead><tr><th>id</th><th>名字</th><th>境界</th><th>灵根</th><th>头像套装</th><th>操作</th></tr></thead><tbody>' +
      rows + '</tbody></table>' : '<p class="empty">还没有角色</p>') +
    '</div><div id="char-form"></div></div>';
  paintCharacterForm();
}

function paintCharacterForm() {
  const node = document.querySelector('#char-form');
  if (!node || !state.charMode) {
    if (node) node.innerHTML = '';
    return;
  }
  const draft = state.charDraft || {
    name: '',
    realm: '炼气',
    roots: { ...DEFAULT_ROOTS },
    tags: [],
    note: '',
    avatarSet: '',
  };
  const realms = REALMS.includes(draft.realm) ? REALMS : [draft.realm, ...REALMS];
  const setNames = [...new Set([...(state.sets || []).map((item) => item.name), draft.avatarSet].filter(Boolean))];
  node.innerHTML = '<form id="character-form" class="panel fields"><h2>' + (state.charMode === 'edit' ? '编辑' : '新建') +
    '</h2><label class="field">名字<input name="name" type="text" required value="' + esc(draft.name) + '"></label>' +
    '<label class="field">境界<select name="realm">' + realms.map((realm) =>
      '<option value="' + esc(realm) + '"' + (realm === draft.realm ? ' selected' : '') + '>' + esc(realm) + '</option>').join('') +
    '</select></label><div class="roots">' + ROOTS.map(([key, label]) =>
      '<label class="field">' + label + '<input name="root-' + key + '" type="number" min="0" max="100" step="1" value="' +
      esc(draft.roots[key] ?? 0) + '"></label>').join('') +
    '</div><p class="sum" id="root-sum"></p><label class="field">性情标签<input name="tags" type="text" value="' +
    esc(joinList(draft.tags)) + '" placeholder="用逗号分隔"></label><label class="field">备注<textarea name="note">' +
    esc(draft.note || '') + '</textarea></label><label class="field">绑定头像套装<select name="avatarSet"><option value="">不绑定</option>' +
    setNames.map((name) => '<option value="' + esc(name) + '"' + (name === draft.avatarSet ? ' selected' : '') + '>' + esc(name) + '</option>').join('') +
    '</select></label><div class="row"><button class="btn" type="submit">保存</button>' +
    '<button class="btn secondary" type="button" data-action="cancel-character">取消</button></div></form>';
  updateRootSum();
}

function updateRootSum() {
  const form = document.querySelector('#character-form');
  const node = document.querySelector('#root-sum');
  if (!form || !node) return;
  const sum = ROOTS.reduce((total, [key]) => total + Number(form.elements['root-' + key].value || 0), 0);
  const ok = Math.abs(sum - 100) <= 0.01;
  node.className = 'sum ' + (ok ? 'ok' : 'bad');
  node.textContent = '灵根合计 ' + sum + (ok ? '，可以保存' : '，必须等于 100');
}

function characterPayload(form) {
  const roots = {};
  for (const [key] of ROOTS) roots[key] = Number(form.elements['root-' + key].value);
  return {
    name: form.name.value.trim(),
    realm: form.realm.value,
    roots,
    tags: splitList(form.tags.value),
    note: form.note.value,
    avatarSet: form.avatarSet.value,
  };
}

const PLAY_ORDER = ['fire', 'water', 'wood', 'metal', 'earth'];
const PLAY_TIERS = [
  ['huge-success', '大成', 7],
  ['success', '成功', 30],
  ['failure', '失手', 60],
  ['huge-failure', '大败', 90],
];
const LAND_QI = { 金脉: '金', 青林: '木', 灵泉: '水', 火山: '火', 厚土: '土', 空寂: '空', 混沌: '混沌' };

function eventVisible(event) {
  if (state.kindFilter && event.kind !== state.kindFilter) return false;
  if (state.companyFilter === 'solo' && event.together) return false;
  if (state.companyFilter === 'together' && !event.together) return false;
  if (state.realmFilter && event.realm !== state.realmFilter) return false;
  return true;
}

function narrationPages(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return [];
  const parts = trimmed.split(/\n+/u).map((part) => part.trim()).filter(Boolean);
  return parts.length ? parts : [trimmed];
}

const MEETING_LABELS = [
  ['stranger', '不认识'],
  ['familiar', '熟悉'],
  ['friend', '朋友'],
  ['sect', '同门'],
  ['grudge', '仇'],
];
const SAMPLE_GRUDGE = '上一回，你拿走了不该拿的东西。这已是第二次，仇积到二。';

function faceSlot(text, name, grudge) {
  let raw = String(text || '');
  if (raw.includes('〈grudge〉')) raw = raw.replaceAll('〈grudge〉', grudge || SAMPLE_GRUDGE);
  if (!name || !raw.includes('〈npc〉')) return raw;
  return raw.replaceAll('〈npc〉', name);
}

function castNpc() {
  const key = state.play && state.play.npcKey;
  const rows = state.world && state.world.npcs;
  if (!key || !rows) return null;
  return rows.find((row) => row.key === key) || null;
}

function storySlotRows(event, kind, person) {
  const slots = Array.isArray(event.slots) ? event.slots : [];
  const story = slots.filter((slot) => (slot.phase || 'story') === 'story' && slot.text);
  if (!story.length) return [];
  const meeting = event.meetings && event.meetings[kind || 'stranger'];
  const override = new Map(((meeting && meeting.slots) || []).map((slot) => [slot.label, slot]));
  const name = person && person.name;
  const grudge = kind === 'grudge' ? SAMPLE_GRUDGE : '';
  return story.map((slot) => {
    const chosen = override.get(slot.label) || slot;
    return { label: chosen.label || slot.label, text: faceSlot(chosen.text, name, grudge) };
  });
}

function storyPages(event, kind, person) {
  const rows = storySlotRows(event, kind, person);
  if (rows.length) return rows.map((row) => ({ kind: 'narration', text: row.text, label: row.label }));
  const name = person && person.name;
  const spoken = event.together === true;
  const meeting = event.meetings && event.meetings[kind || 'stranger'];
  const opening = event.lead && meeting ? event.lead + meeting.tail : (event.background || event.text);
  const beats = meeting ? meeting.performance : (event.performance || []);
  const face = (text) => faceSlot(text, name, kind === 'grudge' ? SAMPLE_GRUDGE : '');
  const pages = [];
  for (const text of narrationPages(face(opening))) pages.push({ kind: 'narration', text });
  for (const beat of beats) {
    for (const text of narrationPages(face(beat.action))) pages.push({ kind: 'narration', text });
    for (const line of beat.lines || []) {
      pages.push({ kind: spoken ? 'speech' : 'thought', speaker: face(line.speaker), text: face(line.text) });
    }
  }
  if (!pages.length) pages.push({ kind: 'narration', text: '……' });
  return pages;
}

function pairedResponses(event, element) {
  const responses = event.responses || [];
  const order = [element, ...PLAY_ORDER.filter((key) => key !== element)];
  for (const key of order) {
    const yang = responses.find((row) => row.element === key && row.side === 'yang');
    const yin = responses.find((row) => row.element === key && row.side === 'yin');
    if (yang && yin) return [yang, yin];
  }
  return [];
}

function optionForWord(event, word) {
  const options = event.options || [];
  const index = options.findIndex((option) => String(option.text || '').includes(word));
  return index < 0 ? null : { option: options[index], index };
}

function outcomePages(event, word, tier) {
  const person = castNpc();
  const name = person && person.name;
  const response = (event.responses || []).find((row) => row.word === word);
  const result = response && response.results ? response.results[tier] : null;
  const found = optionForWord(event, word);
  const text = result ? result.text : (found ? found.option.outcome : '');
  const pages = narrationPages(faceSlot(text, name)).map((line) => ({ kind: 'narration', text: line }));
  if (!pages.length) pages.push({ kind: 'narration', text: '……' });
  return pages;
}

function stopPlay() {
  if (state.play && state.play.timer) window.clearInterval(state.play.timer);
  if (state.play) state.play.timer = 0;
}

function playPages() {
  const play = state.play;
  if (!play) return [];
  return play.phase === 'result' ? play.story.concat(play.outcome) : play.story;
}

function playAtStop() {
  const pages = playPages();
  const play = state.play;
  if (!play || !pages.length) return true;
  if (play.phase === 'story') return play.index >= play.gate;
  return play.index >= pages.length - 1;
}

function fillPlayText(host, text) {
  host.textContent = '';
  const pattern = /（([^）]*)）/g;
  let last = 0;
  for (const match of String(text).matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > last) host.append(document.createTextNode(text.slice(last, index)));
    const inner = match[1] || '';
    const end = index + match[0].length;
    const personality = inner.startsWith('性格：') || inner.startsWith('性格:');
    const trailing = text.slice(end).trim().length === 0;
    const span = document.createElement('span');
    span.className = personality ? 'paren-note' : trailing ? 'paren-callout is-block' : 'paren-callout';
    span.textContent = personality ? '（' + inner + '）' : inner;
    host.append(span);
    last = end;
  }
  if (last < text.length) host.append(document.createTextNode(text.slice(last)));
  if (last === 0) host.textContent = text;
}

function mountPlayVoice(card, page) {
  const spoken = page.kind === 'speech';
  const name = page.speaker || '你';
  const person = castNpc();
  const setName = person && name === person.name ? person.avatarSet || '' : '';
  card.className = 'play-voice' + (spoken ? ' is-speech' : ' is-thought') + (name === '你' ? ' is-player' : '');
  const face = document.createElement('div');
  face.className = 'play-face';
  const seal = document.createElement('span');
  seal.className = 'play-seal';
  seal.textContent = name.trim().slice(0, 1) || '道';
  face.append(seal);
  if (setName) {
    const img = document.createElement('img');
    img.className = 'play-avatar';
    img.alt = name + '的头像';
    img.addEventListener('error', () => {
      img.remove();
      seal.classList.remove('hidden');
    });
    seal.classList.add('hidden');
    img.src = '/avatars/' + encodeURIComponent(setName) + '/' + encodeURIComponent('定妆-1.jpg');
    face.append(img);
  }
  const body = document.createElement('div');
  const head = document.createElement('div');
  head.className = 'play-voice-head';
  const who = document.createElement('span');
  who.className = 'play-voice-name';
  who.textContent = name;
  const mode = document.createElement('span');
  mode.className = 'play-voice-mode';
  mode.textContent = spoken ? '对话' : '心理活动';
  if (!spoken) {
    const cue = document.createElement('span');
    cue.className = 'play-thought';
    cue.append(document.createElement('i'), document.createElement('i'), document.createElement('i'));
    mode.append(cue);
  }
  head.append(who, mode);
  const said = document.createElement('p');
  said.className = 'play-say';
  const line = spoken ? (page.text.startsWith('「') ? page.text : '「' + page.text + '」') : page.text;
  fillPlayText(said, line);
  body.append(head, said);
  card.append(face, body);
}

function playNum(value) {
  const rounded = Math.round(Number(value) * 100) / 100;
  return String(rounded);
}

function resultFacts(event, word, tier) {
  const response = (event.responses || []).find((row) => row.word === word);
  const result = response && response.results ? response.results[tier] : null;
  const found = optionForWord(event, word);
  const option = found ? found.option : {};
  const factor = result && typeof result.cultivationFactor === 'number' ? result.cultivationFactor : 1;
  const base = typeof option.cultivationGain === 'number' ? option.cultivationGain : (result ? result.cultivationGain : 0);
  const gain = typeof option.cultivationGain === 'number' ? option.cultivationGain * factor : base;
  const stamina = typeof option.staminaCost === 'number' ? option.staminaCost : 0;
  const element = response ? response.element : '';
  const words = PERSONALITY_WORDS[element] || ['', ''];
  const roll = (PLAY_TIERS.find((row) => row[0] === tier) || [tier, tier, 0])[2];
  const factorText = factor === 0.25 ? '0.25' : String(factor);
  const tierName = (PLAY_TIERS.find((row) => row[0] === tier) || [tier, tier])[1];
  return { response, gain, stamina, element, words, roll, factorText, base, tierName };
}

const PERSON_SLOT = /^(初遇|行为|登场|4e|4f)/;

function paintBreak() {
  const host = document.querySelector('#event-break');
  const reader = document.querySelector('#play-reader');
  const event = state.eventDetail;
  const play = state.play;
  if (!host || !event || !play) return;
  const kind = play.relation || 'stranger';
  const rows = storySlotRows(event, kind, castNpc());
  host.hidden = rows.length === 0;
  if (reader) reader.classList.toggle('hidden', rows.length > 0);
  host.textContent = '';
  if (!rows.length) return;
  const inputs = event.inputs || {};
  const bits = [inputs.place, inputs.spot, inputs.item, inputs.technique, inputs.person, inputs.meeting, inputs.ownWord, inputs.relation].filter(Boolean);
  if (bits.length) {
    const line = document.createElement('p');
    line.className = 'break-inputs';
    line.textContent = bits.join(' · ');
    host.append(line);
  }
  const tierName = (PLAY_TIERS.find((row) => row[0] === play.tier) || [play.tier, play.tier])[1];
  const name = castNpc() && castNpc().name;
  rows.forEach((row) => addBreakBeat(host, row.label, row.text, PERSON_SLOT.test(row.label)));
  (event.options || []).forEach((option) => {
    const response = (event.responses || []).find((item) => option.text && item.word && String(option.text).includes(item.word));
    const word = response ? response.word : '选项';
    const live = Boolean(response && response.element === play.root);
    addBreakBeat(host, '选项 · ' + word, faceSlot(option.text || '', name), live);
    const result = response && response.results ? response.results[play.tier] : null;
    const outcome = result && result.text ? result.text : (option.outcome || '');
    if (outcome) addBreakBeat(host, '结果 · ' + word + ' · ' + tierName, faceSlot(outcome, name), live);
  });
}

function addBreakBeat(parent, label, text, live) {
  const row = document.createElement('p');
  const debut = label === '登场';
  row.className = 'beat-row' + (debut ? ' is-debut' : '') + (live && !debut ? ' is-live' : '');
  const chip = document.createElement('span');
  chip.className = 'beat-chip' + (debut ? ' is-debut' : '');
  chip.textContent = label;
  const body = document.createElement('span');
  body.className = 'beat-body';
  body.textContent = text;
  row.append(chip, body);
  parent.append(row);
}

function paintReader() {
  const event = state.eventDetail;
  const play = state.play;
  paintBreak();
  const pageNode = document.querySelector('#play-page');
  if (!event || !play || !pageNode) return;
  const pages = playPages();
  const page = pages[play.index];
  pageNode.textContent = '';
  if (page && page.kind === 'narration') {
    const line = document.createElement('p');
    line.className = 'play-narration';
    fillPlayText(line, page.text);
    pageNode.append(line);
  } else if (page) {
    const card = document.createElement('article');
    mountPlayVoice(card, page);
    pageNode.append(card);
  }
  const stopped = playAtStop();
  const hint = document.querySelector('#play-hint');
  const index = document.querySelector('#play-index');
  const prev = document.querySelector('#play-prev');
  const next = document.querySelector('#play-next');
  const skip = document.querySelector('#play-skip');
  if (hint) hint.classList.toggle('hidden', stopped);
  if (index) index.textContent = (play.index + 1) + ' / ' + Math.max(pages.length, 1);
  if (prev) prev.disabled = play.index <= 0;
  if (next) next.disabled = stopped;
  if (skip) {
    skip.disabled = stopped && !play.timer;
    skip.textContent = play.timer ? '停止' : '快进';
    skip.classList.toggle('is-on', Boolean(play.timer));
  }
  const options = document.querySelector('#play-options');
  if (options) {
    options.textContent = '';
    const showChoices = play.phase === 'story' && play.index === play.gate;
    if (showChoices) {
      const pair = pairedResponses(event, play.root);
      const choices = pair.length === 2
        ? pair.map((response) => ({ response, found: optionForWord(event, response.word) }))
        : (event.options || []).slice(0, 2).map((option, optionIndex) => ({ response: null, found: { option, index: optionIndex } }));
      for (const choice of choices) {
        if (!choice.found) continue;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'play-option';
        button.dataset.action = 'reader-choice';
        button.dataset.word = choice.response ? choice.response.word : choice.found.option.text;
        fillPlayText(button, faceSlot(choice.found.option.text, castNpc() && castNpc().name));
        options.append(button);
      }
    }
  }
  const result = document.querySelector('#play-result');
  if (result) {
    const showResult = play.phase === 'result' && play.index === pages.length - 1;
    result.classList.toggle('hidden', !showResult);
    result.textContent = '';
    if (showResult) {
      const facts = resultFacts(event, play.word, play.tier);
      const choice = document.createElement('p');
      choice.className = 'play-result-choice';
      choice.textContent = facts.response ? facts.response.word + ' · ' + facts.tierName : '你的选择';
      result.append(choice);
      if (facts.response) {
        const check = document.createElement('div');
        check.className = 'play-check';
        const lines = [
          '性格：' + (QI_LABEL[facts.element] || '') + ' ' + facts.words[0] + ' 0 − ' + facts.words[1] + ' 0 = 0',
          '掷点：' + facts.roll + ' − 0 = ' + facts.roll,
          '档线：<15 大成 · <45 成功 · <75 失手 · 其余大败',
          '灵气：' + playNum(facts.base) + ' × ' + facts.factorText + ' = ' + playNum(facts.gain) + ' · ' + facts.tierName,
        ];
        lines.forEach((line, lineIndex) => {
          const row = document.createElement('p');
          if (lineIndex === lines.length - 1) row.className = 'is-tier';
          row.textContent = line;
          check.append(row);
        });
        result.append(check);
      }
      const deltas = document.createElement('div');
      deltas.className = 'play-deltas';
      if (facts.gain > 0) {
        const qi = LAND_QI[event.location] || '';
        const pill = document.createElement('span');
        pill.textContent = qi + '灵气 +' + playNum(facts.gain);
        deltas.append(pill);
      }
      if (facts.stamina > 0) {
        const pill = document.createElement('span');
        pill.textContent = '体力 -' + facts.stamina;
        deltas.append(pill);
      }
      result.append(deltas);
    }
  }
  const rootNote = document.querySelector('#play-root-note');
  if (rootNote) {
    const pair = pairedResponses(event, play.root);
    const shown = pair[0];
    rootNote.textContent = shown && shown.element !== play.root
      ? '这条灵根在这场没有成对的说法，画面按' + (QI_LABEL[shown.element] || '') + '来。阴阳相平，掷点取落在所选档里的一个数。'
      : '阴阳相平。掷点取落在所选档里的一个数，用来把结果页摊开。';
  }
  document.querySelectorAll('[data-action="reader-root"]').forEach((button) => {
    button.classList.toggle('is-on', button.dataset.root === play.root);
  });
  document.querySelectorAll('[data-action="reader-tier"]').forEach((button) => {
    button.classList.toggle('is-on', button.dataset.tier === play.tier);
  });
  document.querySelectorAll('[data-action="reader-relation"]').forEach((button) => {
    button.classList.toggle('is-on', button.dataset.relation === (play.relation || 'stranger'));
  });
}

async function renderEvents() {
  if (!state.world) state.world = await api('/api/world');
  const data = await api('/api/events');
  state.events = data.events || [];
  const realms = [...new Set(state.events.map((event) => event.realm))];
  const filtered = state.events.filter(eventVisible);
  document.querySelector('#view').innerHTML =
    '<div class="event-workspace"><div class="panel event-list"><div class="filters"><select id="kind-filter"><option value="">全部类型</option>' +
    '<option value="story"' + (state.kindFilter === 'story' ? ' selected' : '') + '>奇遇</option>' +
    '<option value="daily"' + (state.kindFilter === 'daily' ? ' selected' : '') + '>日常</option></select>' +
    '<select id="company-filter"><option value="">单人与双人</option>' +
    '<option value="solo"' + (state.companyFilter === 'solo' ? ' selected' : '') + '>单人</option>' +
    '<option value="together"' + (state.companyFilter === 'together' ? ' selected' : '') + '>双人</option></select>' +
    '<select id="realm-filter"><option value="">全部境界</option>' + realms.map((realm) =>
      '<option value="' + esc(realm) + '"' + (state.realmFilter === realm ? ' selected' : '') + '>' + esc(realm) + '</option>').join('') +
    '</select><span class="hint">' + filtered.length + ' / ' + state.events.length + '</span></div>' +
    '<p class="hint">点一行，右边按句槽把这场拆开。</p>' +
    '<table><thead><tr><th>标题</th><th>出场</th><th>境界</th><th>阶段</th><th>灵地</th><th>覆盖</th></tr></thead><tbody>' +
    filtered.map((event) => '<tr class="' + (event.id === state.eventId ? 'selected' : '') + '" data-action="pick-event" data-id="' + esc(event.id) + '"><td>' +
      esc(event.title) + '</td><td>' + (event.together ? '双人' : '单人') + '</td><td>' + esc(event.realm) + '</td><td>' + esc(event.stage) +
      '</td><td>' + esc(event.location || '—') + '</td><td>' +
      (event.hasOverride ? '<span class="badge warn">有覆盖</span>' : '—') + '</td></tr>').join('') +
    '</tbody></table></div><div id="event-detail"></div></div>';
  if (state.eventId) {
    try {
      await loadEvent(state.eventId);
    } catch (err) {
      state.eventId = '';
      state.play = null;
      toast(err.message, true);
    }
  }
}

function syncGenForm() {
  const form = document.querySelector('#gen-form');
  if (!form) return;
  const style = form.querySelector('input[name="style"]:checked');
  if (style) state.style = style.value;
  if (form.styleText) state.styleText = form.styleText.value;
  if (form.seeds) state.seeds = Number(form.seeds.value) || 1;
  state.expressions = new Set([...form.querySelectorAll('input[name="expr"]:checked')].map((node) => node.value));
}

async function loadEvent(id) {
  stopPlay();
  state.eventId = id;
  state.eventDetail = await api('/api/events/' + encodeURIComponent(id));
  const keepRoot = state.play && state.play.root;
  const keepTier = state.play && state.play.tier;
  const relation = (state.play && state.play.relation) || 'stranger';
  let npcKey = (state.play && state.play.npcKey) || '';
  if (!npcKey && state.eventDetail.together && state.eventDetail.inputs && state.world) {
    const person = state.eventDetail.inputs.person;
    const hit = (state.world.npcs || []).find((row) => row.name === person);
    if (hit) npcKey = hit.key;
  }
  state.play = { npcKey };
  const story = storyPages(state.eventDetail, relation, castNpc());
  state.play = {
    id,
    relation,
    npcKey,
    story,
    outcome: [],
    index: 0,
    gate: story.length - 1,
    phase: 'story',
    root: keepRoot || 'fire',
    tier: keepTier || 'success',
    word: '',
    timer: 0,
  };
  document.querySelectorAll('#view tr[data-id]').forEach((row) => {
    row.classList.toggle('selected', row.dataset.id === id);
  });
  paintEvent();
}

function paintEvent() {
  const node = document.querySelector('#event-detail');
  const event = state.eventDetail;
  if (!node || !event) return;
  const place = event.location ? event.location + (LAND_QI[event.location] ? ' · ' + LAND_QI[event.location] + '灵气' : '') : '';
  const person = castNpc();
  const company = event.together ? '同行 · ' + (person ? person.name : '未定') : '';
  const roots = PLAY_ORDER.filter((key) => pairedResponses(event, key).some((row) => row.element === key));
  const rootButtons = (roots.length ? roots : PLAY_ORDER).map((key) =>
    '<button type="button" class="play-chip" data-action="reader-root" data-root="' + key + '">' + esc(QI_LABEL[key] || key) + '</button>').join('');
  const tierButtons = PLAY_TIERS.map(([key, label]) =>
    '<button type="button" class="play-chip" data-action="reader-tier" data-tier="' + key + '">' + label + '</button>').join('');
  const options = (event.options || []).map((option, index) =>
    '<fieldset class="option-block"><legend>选项 ' + (index + 1) + '</legend>' +
    '<label class="field">文字<textarea name="opt-' + index + '-text">' + esc(option.text || '') + '</textarea></label>' +
    '<label class="field">结果<textarea name="opt-' + index + '-outcome">' + esc(option.outcome || '') + '</textarea></label>' +
    '<div class="roots"><label class="field">修为<input name="opt-' + index + '-cultivationGain" type="number" min="0" step="1" value="' +
    esc(option.cultivationGain ?? '') + '"></label><label class="field">体力<input name="opt-' + index + '-staminaCost" type="number" min="0" step="1" value="' +
    esc(option.staminaCost ?? '') + '"></label><label class="field">plotFlag<input name="opt-' + index + '-plotFlag" type="text" value="' +
    esc(option.plotFlag || '') + '"></label></div><label class="field">grants<input name="opt-' + index + '-grants" type="text" value="' +
    esc(joinList(option.grants)) + '"></label><label class="field">消耗品 itemGrants<input name="opt-' + index + '-itemGrants" type="text" value="' +
    esc(joinList(option.itemGrants)) + '"></label></fieldset>').join('');
  node.innerHTML = '<section class="play panel"><div class="play-head"><h2>' + esc(event.title) + '</h2>' +
    '<span class="play-kind' + (event.kind === 'daily' ? ' is-daily' : '') + '">' + (event.kind === 'daily' ? '日常' : '奇遇') + '</span>' +
    '<div class="play-axes">' + (place ? '<span>' + esc(place) + '</span>' : '') + (company ? '<span>' + esc(company) + '</span>' : '') +
    '<span>' + esc(event.realm) + ' · ' + esc(event.stage) + '</span><span>' + (event.together ? '双人' : '单人') + '</span></div>' +
    '<p class="hint">' + esc(event.id) + '</p></div>' +
    '<div id="event-break" class="event-break"></div>' +
    '<div class="play-reader" id="play-reader"><div id="play-scroll"><div id="play-page" data-action="reader-next"></div>' +
    '<div id="play-options"></div><div id="play-result" class="hidden"></div></div>' +
    '<div class="play-bar"><span id="play-hint" class="play-hint">点击继续</span>' +
    '<button type="button" id="play-prev" class="btn secondary" data-action="reader-prev">上一段</button>' +
    '<span id="play-index"></span>' +
    '<button type="button" id="play-next" class="btn secondary" data-action="reader-next">下一段</button>' +
    '<button type="button" id="play-skip" class="btn secondary" data-action="reader-skip">快进</button>' +
    '<button type="button" class="btn secondary" data-action="reader-restart">从头</button></div></div>' +
    '<div class="play-controls"><div class="play-control"><span>灵根</span>' + rootButtons + '</div>' +
    (event.together && event.meetings
      ? '<div class="play-control"><span>关系</span>' + MEETING_LABELS.map(([key, label]) =>
        '<button type="button" class="play-chip" data-action="reader-relation" data-relation="' + key + '">' + label + '</button>').join('') + '</div>' +
        '<div class="play-control"><span>出场</span><select id="play-npc"><option value="">未定</option>' +
        ((state.world && state.world.npcs) || []).map((npc) =>
          '<option value="' + esc(npc.key) + '"' + (state.play && state.play.npcKey === npc.key ? ' selected' : '') + '>' + esc(npc.name) + '</option>').join('') +
        '</select></div>'
      : '') +
    '<div class="play-control"><span>结果档</span>' + tierButtons + '</div>' +
    '<p id="play-root-note" class="hint"></p></div></section>' +
    '<form id="event-form" class="panel fields"><div class="row" style="justify-content:space-between"><h2>文案与数值</h2>' +
    (event.hasOverride ? '<span class="badge warn">有覆盖</span>' : '') + '</div>' +
    '<label class="field">标题<input name="title" type="text" value="' + esc(event.title) + '"></label>' +
    '<label class="field">正文<textarea name="text">' + esc(event.text || '') + '</textarea></label>' + options +
    '<div class="row"><button class="btn" type="submit">保存覆盖</button>' +
    '<button class="btn secondary" type="button" data-action="clear-override" data-id="' + esc(event.id) + '"' +
    (event.hasOverride ? '' : ' disabled') + '>撤销覆盖</button></div>' +
    '<p class="hint">只写 data/event-overrides.json，不改 mvp 源码。数值与文案按选项下标覆盖。翻页用的是背景和出演，覆盖只改标题、正文和选项。</p></form>';
  paintReader();
}

function buildOverride(event, form) {
  const source = event.source;
  const override = {};
  if (form.title.value !== source.title) override.title = form.title.value;
  if (form.text.value !== source.text) override.text = form.text.value;
  const options = [];
  let changed = false;
  source.options.forEach((option, index) => {
    const patch = {};
    const text = form.elements['opt-' + index + '-text'].value;
    const outcome = form.elements['opt-' + index + '-outcome'].value;
    const plotFlag = form.elements['opt-' + index + '-plotFlag'].value;
    const cultRaw = form.elements['opt-' + index + '-cultivationGain'].value;
    const staminaRaw = form.elements['opt-' + index + '-staminaCost'].value;
    const grants = splitList(form.elements['opt-' + index + '-grants'].value);
    const itemGrants = splitList(form.elements['opt-' + index + '-itemGrants'].value);
    if (text !== (option.text || '')) patch.text = text;
    if (outcome !== (option.outcome || '')) patch.outcome = outcome;
    if (plotFlag !== (option.plotFlag || '')) patch.plotFlag = plotFlag;
    const cult = cultRaw === '' ? null : Number(cultRaw);
    const cultSrc = option.cultivationGain == null ? null : Number(option.cultivationGain);
    if (cult !== cultSrc) {
      if (cult == null || !Number.isFinite(cult) || cult < 0) throw new Error('修为必须是大于等于 0 的数字');
      patch.cultivationGain = cult;
    }
    const stamina = staminaRaw === '' ? null : Number(staminaRaw);
    const staminaSrc = option.staminaCost == null ? null : Number(option.staminaCost);
    if (stamina !== staminaSrc) {
      if (stamina == null || !Number.isFinite(stamina) || stamina < 0) throw new Error('体力必须是大于等于 0 的数字');
      patch.staminaCost = stamina;
    }
    if (grants.join('\n') !== (option.grants || []).join('\n')) patch.grants = grants;
    if (itemGrants.join('\n') !== (option.itemGrants || []).join('\n')) patch.itemGrants = itemGrants;
    options.push(patch);
    if (Object.keys(patch).length) changed = true;
  });
  if (changed) override.options = options;
  return override;
}

const KIND_LABEL = { land: '灵地', plant: '灵植', beast: '灵兽', artifact: '神器' };
const PERSONALITY_WORDS = {
  fire: ['热血', '贪婪'],
  water: ['包容', '沉溺'],
  wood: ['传承', '侵夺'],
  metal: ['守正', '冷酷'],
  earth: ['厚德', '吝啬'],
};
const PERSONALITY_ORDER = ['metal', 'wood', 'water', 'fire', 'earth'];
const QI_LABEL = { metal: '金', wood: '木', water: '水', fire: '火', earth: '土', void: '空', chaos: '混沌' };

function worldSignature(data) {
  const jobs = (data.jobs || []).map((job) => job.id + job.status + (job.error || '')).join('|');
  const npcJobs = (data.npcJobs || []).map((job) => job.id + job.status + (job.error || '')).join('|');
  const images = (data.items || []).map((item) => item.image).join('|');
  const faces = (data.npcs || []).map((npc) => npc.image).join('|');
  return jobs + '#' + npcJobs + '#' + images + '#' + faces;
}

function eventLine(item) {
  const list = item.events || [];
  if (!list.length) return '还没有对应事件';
  const shown = list.slice(0, 4).map((event) => event.title + (event.together ? '（双人）' : '（单人）')).join('、');
  return shown + (list.length > 4 ? ' 等 ' + list.length + ' 条' : '');
}

async function renderWorld() {
  state.world = await api('/api/world');
  state.worldSig = worldSignature(state.world);
  paintWorld();
}

function paintWorld() {
  const data = state.world || { items: [], jobs: [] };
  const items = (data.items || []).filter((item) => !state.worldKind || item.kind === state.worldKind);
  const jobs = (data.jobs || []).map((job) => {
    const label = job.status === 'queued' ? '排队中' : job.status === 'running' ? '生成中' : job.status === 'done' ? '完成' : '失败';
    return '<li>#' + esc(job.id) + ' ' + esc(job.name) + ' <span class="badge ' + statusClass(job.status) + '">' +
      esc(label) + '</span>' + (job.error ? ' <span class="hint">' + esc(job.error) + '</span>' : '') + '</li>';
  }).join('');
  const cards = items.map((item) => {
    const busy = (data.jobs || []).some((job) => job.key === item.key && (job.status === 'queued' || job.status === 'running'));
    const facts = item.kind === 'land'
      ? '主灵气 ' + esc(QI_LABEL[item.dominant] || item.dominant)
      : esc(item.color) + ' · ' + esc(item.form) + '<br>' + esc(item.nature) + '<br>' + esc(item.landName) +
        '<br><strong>来历</strong> ' + esc(item.origin || '') +
        '<br><strong>灵气</strong> ' + esc(item.qi || '');
    const img = item.image
      ? '<button type="button" class="thumb" data-action="zoom" data-src="' + esc(item.image) + '" data-cap="' + esc(item.name) + '"><img src="' + esc(item.image) + '" alt="' + esc(item.name) + '"></button>'
      : '<p class="empty">还没有图</p>';
    return '<article class="panel world-card"><div class="row" style="justify-content:space-between"><h2>' + esc(item.name) +
      '</h2><span class="badge">' + esc(KIND_LABEL[item.kind] || item.kind) + '</span></div>' +
      img + '<p>' + facts + '</p><p class="hint">' + esc(eventLine(item)) + '</p>' +
      '<button class="btn secondary" type="button" data-action="gen-icon" data-key="' + esc(item.key) + '" data-name="' + esc(item.name) + '"' +
      (busy ? ' disabled' : '') + '>' + (busy ? '生成中' : '生成图') + '</button></article>';
  }).join('');
  document.querySelector('#view').innerHTML =
    '<div class="stack"><div class="panel"><div class="row">' +
    WORLD_KINDS.map(([id, label]) =>
      '<button type="button" class="btn secondary" data-action="world-kind" data-kind="' + id + '"' +
      (state.worldKind === id ? ' aria-current="page"' : '') + '>' + label + '</button>').join('') +
    '<span class="hint">' + items.length + ' 条。当前世界画风是' + esc(data.styleLabel || '写实') + '，图按来历、灵气、颜色和形态来画。</span></div>' +
    (jobs ? '<ul class="job-list" style="margin-top:12px">' + jobs + '</ul>' : '') +
    '</div><div class="world-grid">' + (cards || '<p class="empty">这一类还没有条目</p>') + '</div></div>';
}

async function pollWorld() {
  try {
    const data = await api('/api/world');
    const sig = worldSignature(data);
    if (sig === state.worldSig) return;
    state.world = data;
    state.worldSig = sig;
    if (state.page === 'world') paintWorld();
    if (state.page === 'npcs') paintNpcs();
  } catch (err) {
    if (err.status === 401) toast(err.message, true);
  }
}

async function renderNpcs() {
  state.world = await api('/api/world');
  state.worldSig = worldSignature(state.world);
  paintNpcs();
}

function paintNpcs() {
  const data = state.world || { npcs: [], npcJobs: [] };
  const jobs = (data.npcJobs || []).map((job) => {
    const label = job.status === 'queued' ? '排队中' : job.status === 'running' ? '生成中' : job.status === 'done' ? '完成' : '失败';
    return '<li>#' + esc(job.id) + ' ' + esc(job.name) + ' <span class="badge ' + statusClass(job.status) + '">' +
      esc(label) + '</span>' + (job.error ? ' <span class="hint">' + esc(job.error) + '</span>' : '') + '</li>';
  }).join('');
  const cards = (data.npcs || []).map((npc) => {
    const busy = (data.npcJobs || []).some((job) => job.key === npc.key && (job.status === 'queued' || job.status === 'running'));
    const roots = PERSONALITY_ORDER.map((key) => (QI_LABEL[key] || key) + (npc.roots ? npc.roots[key] : 0)).join(' ');
    const personality = PERSONALITY_ORDER.map((key) => {
      const pole = (npc.personality && npc.personality[key]) || { yang: 0, yin: 0 };
      const words = PERSONALITY_WORDS[key];
      return (QI_LABEL[key] || key) + ' ' + words[0] + ' ' + pole.yang + ' / ' + words[1] + ' ' + pole.yin;
    }).join('，');
    const img = npc.image
      ? '<button type="button" class="thumb" data-action="zoom" data-src="' + esc(npc.image) + '" data-cap="' + esc(npc.name) + '"><img src="' + esc(npc.image) + '" alt="' + esc(npc.name) + '"></button>'
      : '<p class="empty">还没有头像</p>';
    return '<article class="panel world-card"><div class="row" style="justify-content:space-between"><h2>' + esc(npc.name) +
      '</h2><span class="badge">' + (npc.walk ? '随行' : '同世') + '</span></div>' +
      img + '<p>' + esc(npc.gender === 'male' ? '男' : '女') + ' · ' + esc(npc.age) + ' 岁' +
      '<br>灵根 ' + esc(roots) + '<br>性格 ' + esc(personality) + '</p>' +
      '<button class="btn secondary" type="button" data-action="gen-npc" data-key="' + esc(npc.key) + '" data-name="' + esc(npc.name) + '"' +
      (busy ? ' disabled' : '') + '>' + (busy ? '生成中' : '生成头像') + '</button></article>';
  }).join('');
  document.querySelector('#view').innerHTML =
    '<div class="stack"><div class="panel"><p class="hint">同世只记人本身。性格和主角一样，由五行灵根定阳面和阴面。头像按世界画风「' +
    esc(data.styleLabel || '写实') + '」生成。标成随行的五人，会跟着新角色一起走。</p>' +
    (jobs ? '<ul class="job-list">' + jobs + '</ul>' : '') +
    '</div><div class="world-grid">' + cards + '</div></div>';
}

function renderTune() {
  document.querySelector('#view').innerHTML =
    '<iframe class="tune-frame" title="调整" src="/admin/tune/event-gen-canvas-pair.html"></iframe>';
}

async function renderSystem() {
  state.system = await api('/api/system');
  const info = state.system;
  const jobs = (info.recentJobs || []).map((job) =>
    '<tr><td>#' + esc(job.id) + '</td><td>' + esc(job.cardId) + '</td><td><span class="badge ' + statusClass(job.status) + '">' +
    esc(statusLabel(job)) + '</span></td><td>' + esc(job.createdAt) + '</td></tr>').join('');
  document.querySelector('#view').innerHTML =
    '<div class="stack"><div class="panel"><dl class="kv">' +
    '<dt>端口</dt><dd>' + esc(info.port) + '</dd><dt>绑定地址</dt><dd>' + esc(info.bind) + '</dd>' +
    '<dt>当前用户</dt><dd>' + esc(info.user || '—') + '</dd><dt>Node</dt><dd>' + esc(info.node) + '</dd>' +
    '<dt>tools/avatar-gen</dt><dd>' + (info.avatarGen && info.avatarGen.executable ? '<span class="badge ok">可调用</span> ' : '<span class="badge bad">不可调用</span> ') +
    esc(info.avatarGen && info.avatarGen.path) + '</dd><dt>assets/avatars</dt><dd>' + formatBytes(info.avatarsBytes) + '</dd>' +
    '<dt>令牌</dt><dd>' + (info.tokenRequired ? '已要求' : '未设置，接口不校验') + '</dd>' +
    '<dt>游戏 dist</dt><dd>' + (info.distBuilt ? '<span class="badge ok">已构建</span>' : '<span class="badge bad">未构建</span>') +
    ' ' + esc(info.distMtime || '—') + '</dd></dl>' +
    '<form id="token-form" class="fields" style="margin-top:16px"><label class="field">ADMIN_TOKEN<input name="token" type="password" autocomplete="off" placeholder="只存在本次会话"></label>' +
    '<div class="row"><button class="btn secondary" type="submit">在本页保存令牌</button></div></form></div>' +
    '<div class="panel"><h2>最近任务</h2>' + (jobs ? '<table><thead><tr><th>任务</th><th>卡</th><th>状态</th><th>创建</th></tr></thead><tbody>' +
      jobs + '</tbody></table>' : '<p class="empty">还没有任务</p>') +
    '<div class="row" style="margin-top:12px"><button class="btn secondary" type="button" data-action="reload-system">刷新</button></div></div></div>';
}

document.addEventListener('click', (event) => {
  const target = event.target.closest('[data-action]');
  if (!target) {
    const row = event.target.closest('[data-action="pick-event"], tr[data-id]');
    if (row && row.dataset.action === 'pick-event') {
      loadEvent(row.dataset.id).catch((err) => toast(err.message, true));
    }
    return;
  }
  const action = target.dataset.action;
  if (action === 'page') {
    showPage(target.dataset.page);
    return;
  }
  if (action === 'pick-event') {
    loadEvent(target.dataset.id).catch((err) => toast(err.message, true));
    return;
  }
  if (action === 'reader-prev') {
    stopPlay();
    if (state.play && state.play.index > 0) state.play.index -= 1;
    paintReader();
    return;
  }
  if (action === 'reader-next') {
    if (!state.play || playAtStop()) return;
    state.play.index += 1;
    paintReader();
    if (playAtStop()) stopPlay();
    return;
  }
  if (action === 'reader-skip') {
    if (!state.play) return;
    if (state.play.timer) {
      stopPlay();
      paintReader();
      return;
    }
    if (playAtStop()) return;
    state.play.timer = window.setInterval(() => {
      if (!state.play || playAtStop()) {
        stopPlay();
        paintReader();
        return;
      }
      state.play.index += 1;
      paintReader();
    }, 140);
    paintReader();
    return;
  }
  if (action === 'reader-restart') {
    stopPlay();
    if (state.play) {
      state.play.index = 0;
      state.play.phase = 'story';
      state.play.word = '';
      state.play.outcome = [];
    }
    paintReader();
    return;
  }
  if (action === 'reader-relation') {
    if (!state.play || !state.eventDetail) return;
    stopPlay();
    state.play.relation = target.dataset.relation;
    state.play.story = storyPages(state.eventDetail, state.play.relation, castNpc());
    state.play.gate = state.play.story.length - 1;
    state.play.index = 0;
    state.play.phase = 'story';
    state.play.word = '';
    state.play.outcome = [];
    paintReader();
    return;
  }
  if (action === 'reader-root') {
    if (!state.play) return;
    stopPlay();
    state.play.root = target.dataset.root;
    state.play.phase = 'story';
    state.play.word = '';
    state.play.outcome = [];
    if (state.play.index > state.play.gate) state.play.index = state.play.gate;
    paintReader();
    return;
  }
  if (action === 'reader-tier') {
    if (!state.play || !state.eventDetail) return;
    state.play.tier = target.dataset.tier;
    if (state.play.phase === 'result' && state.play.word) {
      state.play.outcome = outcomePages(state.eventDetail, state.play.word, state.play.tier);
      state.play.index = state.play.story.length;
    }
    paintReader();
    return;
  }
  if (action === 'reader-choice') {
    if (!state.play || !state.eventDetail) return;
    stopPlay();
    state.play.word = target.dataset.word;
    state.play.outcome = outcomePages(state.eventDetail, state.play.word, state.play.tier);
    state.play.phase = 'result';
    state.play.index = state.play.story.length;
    paintReader();
    return;
  }
  if (action === 'pick-card') {
    syncGenForm();
    state.cardId = target.dataset.id;
    api('/api/cards/' + encodeURIComponent(state.cardId)).then((card) => {
      state.card = card;
      renderAvatars().catch((err) => toast(err.message, true));
    }).catch((err) => toast(err.message, true));
    return;
  }
  if (action === 'pick-job') {
    state.activeJobId = target.dataset.id;
    api('/api/avatars/jobs/' + encodeURIComponent(state.activeJobId)).then((job) => {
      state.activeJob = job;
      paintJobs();
      paintResults();
    }).catch((err) => toast(err.message, true));
    return;
  }
  if (action === 'toggle-log') {
    state.logOpen = !state.logOpen;
    paintJobs();
    return;
  }
  if (action === 'generate') {
    generate(target.dataset.mode).catch((err) => toast(err.message, true));
    return;
  }
  if (action === 'world-kind') {
    state.worldKind = target.dataset.kind || '';
    paintWorld();
    return;
  }
  if (action === 'gen-icon') {
    const name = target.dataset.name || target.dataset.key;
    if (!window.confirm('给「' + name + '」生成一张图，会消耗 xAI 额度。确定开始？')) return;
    api('/api/world/icons', { method: 'POST', body: { key: target.dataset.key } })
      .then(() => pollWorld())
      .catch((err) => toast(err.message, true));
    return;
  }
  if (action === 'gen-npc') {
    const name = target.dataset.name || target.dataset.key;
    if (!window.confirm('给「' + name + '」按写实画风生成头像，会消耗 xAI 额度。确定开始？')) return;
    api('/api/world/npcs/avatars', { method: 'POST', body: { key: target.dataset.key } })
      .then(() => pollWorld())
      .catch((err) => toast(err.message, true));
    return;
  }
  if (action === 'zoom') {
    const box = document.querySelector('#lightbox');
    document.querySelector('#lightbox-img').src = target.dataset.src;
    document.querySelector('#lightbox-img').alt = target.dataset.cap || '';
    document.querySelector('#lightbox-cap').textContent = target.dataset.cap || '';
    box.showModal();
    return;
  }
  if (action === 'new-character') {
    state.charMode = 'new';
    state.charDraft = null;
    paintCharacterForm();
    return;
  }
  if (action === 'cancel-character') {
    state.charMode = '';
    state.charDraft = null;
    paintCharacterForm();
    return;
  }
  if (action === 'edit-character') {
    const found = state.characters.find((item) => item.id === target.dataset.id);
    if (!found) return;
    state.charMode = 'edit';
    state.charDraft = found;
    paintCharacterForm();
    return;
  }
  if (action === 'delete-character') {
    if (!window.confirm('确定删除角色「' + (target.dataset.name || target.dataset.id) + '」？此操作不可恢复。')) return;
    api('/api/characters/' + encodeURIComponent(target.dataset.id), { method: 'DELETE' }).then(() => {
      state.charMode = '';
      toast('已删除');
      return renderCharacters();
    }).catch((err) => toast(err.message, true));
    return;
  }
  if (action === 'clear-override') {
    api('/api/events/' + encodeURIComponent(target.dataset.id) + '/override', { method: 'DELETE' }).then(() => {
      toast('已撤销覆盖');
      return renderEvents();
    }).catch((err) => toast(err.message, true));
    return;
  }
  if (action === 'reload-system') renderSystem().catch((err) => toast(err.message, true));
  if (action === 'rebuild') rebuildFrontend();
});

async function rebuildFrontend() {
  if (state.building) return;
  state.building = true;
  renderShell();
  const panel = document.querySelector('#build-panel');
  panel.hidden = false;
  panel.innerHTML = '<h2>重建前端</h2><p>正在执行 npm run build …</p>';
  try {
    const result = await api('/api/system/build', { method: 'POST' });
    const code = result.exitCode == null ? '无' : String(result.exitCode);
    panel.innerHTML = '<h2>重建前端</h2><p>exitCode ' + esc(code) + '</p><pre class="log">' + esc(result.log || '') + '</pre>';
    toast(result.ok ? '前端已重建，exitCode ' + code : '构建失败，exitCode ' + code, !result.ok);
    if (state.page === 'system') renderSystem().catch((err) => toast(err.message, true));
  } catch (err) {
    panel.innerHTML = '<h2>重建前端</h2><p>' + esc(err.message) + '</p>';
    toast(err.message, true);
  } finally {
    state.building = false;
    renderShell();
  }
}

document.addEventListener('change', (event) => {
  if (event.target.id === 'kind-filter') {
    state.kindFilter = event.target.value;
    state.eventDetail = null;
    renderEvents().catch((err) => toast(err.message, true));
  }
  if (event.target.id === 'company-filter') {
    state.companyFilter = event.target.value;
    renderEvents().catch((err) => toast(err.message, true));
  }
  if (event.target.id === 'play-npc') {
    if (!state.play || !state.eventDetail) return;
    state.play.npcKey = event.target.value;
    const index = state.play.index;
    state.play.story = storyPages(state.eventDetail, state.play.relation, castNpc());
    state.play.gate = state.play.story.length - 1;
    if (state.play.phase === 'story') state.play.index = Math.min(index, state.play.gate);
    paintEvent();
    return;
  }
  if (event.target.id === 'realm-filter') {
    state.realmFilter = event.target.value;
    state.eventDetail = null;
    renderEvents().catch((err) => toast(err.message, true));
  }
  if (event.target.name && String(event.target.name).startsWith('root-')) updateRootSum();
});

document.addEventListener('submit', (event) => {
  const form = event.target;
  if (form.id === 'token-form') {
    event.preventDefault();
    saveToken(form.token.value.trim());
    toast(state.token ? '令牌已保存在本次会话' : '已清除令牌');
    showPage(state.page);
    return;
  }
  if (form.id === 'character-form') {
    event.preventDefault();
    const payload = characterPayload(form);
    const sum = ROOTS.reduce((total, [key]) => total + payload.roots[key], 0);
    if (Math.abs(sum - 100) > 0.01) {
      toast('灵根合计必须为 100', true);
      return;
    }
    const editing = state.charMode === 'edit' && state.charDraft;
    const request = editing
      ? api('/api/characters/' + encodeURIComponent(state.charDraft.id), { method: 'PUT', body: payload })
      : api('/api/characters', { method: 'POST', body: payload });
    request.then(() => {
      state.charMode = '';
      state.charDraft = null;
      toast('已保存');
      return renderCharacters();
    }).catch((err) => toast(err.message, true));
    return;
  }
  if (form.id === 'event-form') {
    event.preventDefault();
    let override;
    try {
      override = buildOverride(state.eventDetail, form);
    } catch (err) {
      toast(err.message, true);
      return;
    }
    const id = state.eventDetail.id;
    const request = Object.keys(override).length
      ? api('/api/events/' + encodeURIComponent(id), { method: 'PUT', body: override })
      : api('/api/events/' + encodeURIComponent(id) + '/override', { method: 'DELETE' });
    request.then(() => {
      toast('已保存');
      return renderEvents();
    }).catch((err) => toast(err.message, true));
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && document.querySelector('#lightbox').open) {
    document.querySelector('#lightbox').close();
  }
});

const params = new URLSearchParams(location.search);
if (params.get('token')) {
  saveToken(params.get('token'));
  params.delete('token');
  const query = params.toString();
  history.replaceState(null, '', location.pathname + (query ? '?' + query : ''));
}

showPage('avatars');
