/* =========================================================
   今日任务板 · 极简护眼分类任务核心逻辑
   离线持久化 / 每日自动刷新 / 家长密码锁 / GitHub Gist 双向同步
   ========================================================= */

(() => {
  'use strict';

  const STORAGE_KEY = 'kids_ipad_schedule_v3';
  const SYNC_STORAGE_KEY = 'kids_ipad_sync_v1';
  const GIST_FILENAME = 'schedule.json';

  const DEFAULT_TASKS = [
    { id: 't1', category: '每日额外训练', icon: '🌅', title: '每日语文晨读', note: '大声朗读，开启元气一天', stars: 2 },
    { id: 't2', category: '每日额外训练', icon: '🎧', title: '一篇英语听力理解', note: '专心听清楚再作答', stars: 2 },
    { id: 't3', category: '每日额外训练', icon: '📄', title: '一篇英语阅读理解', note: '认真读短文，圈出关键词', stars: 2 },
    { id: 't4', category: '每日额外训练', icon: '📐', title: '一道数学练习题', note: '仔细审题，写清解题步骤', stars: 2 },
    { id: 't5', category: '每日额外训练', icon: '📖', title: '课外自主阅读 30 分钟', note: '安静看喜欢的绘本或故事书', stars: 2 },

    { id: 't6', category: '每日学校作业', icon: '📝', title: '语文作业', note: '字迹工整，认真检查', stars: 2 },
    { id: 't7', category: '每日学校作业', icon: '🔢', title: '数学作业', note: '计算细心，写完验算', stars: 2 },
    { id: 't8', category: '每日学校作业', icon: '🔤', title: '英语作业', note: '规范书写，大声拼读', stars: 2 },
    { id: 't9', category: '每日学校作业', icon: '🔬', title: '科学作业', note: '多思考、勤观察', stars: 2 },

    { id: 't10', category: '运动护眼', icon: '🏃', title: '户外运动 30 分钟', note: '跳绳、散步或骑车都可以', stars: 2 },
    { id: 't11', category: '运动护眼', icon: '👀', title: '远眺护眼 / 眼保健操', note: '用眼之后让眼睛充分休息', stars: 1 },

    { id: 't12', category: '生活好习惯', icon: '🌅', title: '起床叠被子与洗漱', note: '自己的事情自己做', stars: 2 },
    { id: 't13', category: '生活好习惯', icon: '🧹', title: '整理书包与书桌', note: '准备好明天的课本和文具', stars: 2 },
    { id: 't14', category: '生活好习惯', icon: '🌙', title: '按时洗漱早睡', note: '早睡早起，明天元气满满', stars: 2 }
  ];

  const THEMES = [
    { id: 'paper', label: '暖纸护眼', icon: '🌿', metaColor: '#F5F1E8' },
    { id: 'sage', label: '豆沙护眼', icon: '🍃', metaColor: '#E6EFE8' },
    { id: 'night', label: '夜间护眼', icon: '🌙', metaColor: '#1C201D' }
  ];

  const ENCOURAGEMENTS = [
    '太棒啦！又完成一项任务',
    '做得真好，继续加油',
    '自律小达人，为你点赞',
    '真棒，离今日全勤更近一步',
    '稳稳完成，收获闪亮小星星'
  ];

  const DEFAULT_STATE = {
    settings: {
      childName: '宝贝',
      rewardText: '可以找爸爸妈妈兑换 20 分钟自由时间',
      pin: '1234',
      theme: 'paper',
      soundEnabled: true,
      lockDone: false,
      alarmEnabled: true,
      alarmTime: '06:40',
      alarmLabel: '早上好！该起床晨读啦'
    },
    tasks: DEFAULT_TASKS,
    history: {},
    configUpdatedAt: 0,
    historyUpdatedAt: 0
  };

  let state = loadState();
  let syncConfig = loadSyncConfig();
  let pinBuffer = '';
  let pinCallback = null;
  let toastTimer = null;
  let pushTimer = null;
  let isSyncing = false;
  let audioCtx = null;
  let alarmLoopTimer = null;
  let alarmAutoStopTimer = null;
  let lastAlarmDateKey = '';
  let currentDateKey = getTodayKey();
  let celebratedToday = false;

  const el = {
    boardTitle: document.getElementById('board-title'),
    dateDisplay: document.getElementById('date-display'),
    clockTime: document.getElementById('clock-time'),
    alarmIndicator: document.getElementById('alarm-indicator'),
    cloudIndicator: document.getElementById('cloud-indicator'),
    themeBtn: document.getElementById('theme-btn'),
    themeIcon: document.getElementById('theme-icon'),
    themeLabel: document.getElementById('theme-label'),
    themeColorMeta: document.getElementById('theme-color-meta'),
    soundBtn: document.getElementById('sound-btn'),
    soundIcon: document.getElementById('sound-icon'),
    soundLabel: document.getElementById('sound-label'),
    kioskGuideBtn: document.getElementById('kiosk-guide-btn'),
    parentBtn: document.getElementById('parent-btn'),

    progressSummary: document.getElementById('progress-summary'),
    overallBarFill: document.getElementById('overall-bar-fill'),
    badgesRow: document.getElementById('badges-row'),
    todayStars: document.getElementById('today-stars'),
    categoryBoard: document.getElementById('category-board'),

    celebrationToast: document.getElementById('celebration-toast'),
    celebrationText: document.getElementById('celebration-text'),

    alarmModal: document.getElementById('alarm-modal'),
    alarmModalTime: document.getElementById('alarm-modal-time'),
    alarmModalLabel: document.getElementById('alarm-modal-label'),
    stopAlarmBtn: document.getElementById('stop-alarm-btn'),

    allDoneModal: document.getElementById('all-done-modal'),
    allDoneStarsText: document.getElementById('all-done-stars-text'),
    allDoneRewardText: document.getElementById('all-done-reward-text'),
    closeAllDoneBtn: document.getElementById('close-all-done-btn'),

    pinModal: document.getElementById('pin-modal'),
    pinModalTitle: document.getElementById('pin-modal-title'),
    pinHint: document.getElementById('pin-hint'),
    pinDots: document.querySelectorAll('#pin-dots .pin-dot'),
    pinError: document.getElementById('pin-error'),
    pinPad: document.getElementById('pin-pad'),
    closePinBtn: document.getElementById('close-pin-btn'),

    parentModal: document.getElementById('parent-modal'),
    closeParentBtn: document.getElementById('close-parent-btn'),
    adminTabs: document.querySelectorAll('.admin-tab'),
    adminPanels: document.querySelectorAll('.admin-panel'),
    taskForm: document.getElementById('task-form'),
    editTaskId: document.getElementById('edit-task-id'),
    taskCategory: document.getElementById('task-category'),
    categorySuggestions: document.getElementById('category-suggestions'),
    taskIcon: document.getElementById('task-icon'),
    taskStars: document.getElementById('task-stars'),
    taskTitle: document.getElementById('task-title'),
    taskNote: document.getElementById('task-note'),
    saveTaskBtn: document.getElementById('save-task-btn'),
    cancelEditBtn: document.getElementById('cancel-edit-btn'),
    adminTaskList: document.getElementById('admin-task-list'),
    resetTodayBtn: document.getElementById('reset-today-btn'),
    restoreDefaultBtn: document.getElementById('restore-default-btn'),

    settingChildName: document.getElementById('setting-child-name'),
    settingRewardText: document.getElementById('setting-reward-text'),
    settingAlarmEnabled: document.getElementById('setting-alarm-enabled'),
    settingAlarmTime: document.getElementById('setting-alarm-time'),
    settingAlarmLabel: document.getElementById('setting-alarm-label'),
    testAlarmBtn: document.getElementById('test-alarm-btn'),
    settingLockDone: document.getElementById('setting-lock-done'),
    settingNewPin: document.getElementById('setting-new-pin'),
    savePinBtn: document.getElementById('save-pin-btn'),
    saveSettingsBtn: document.getElementById('save-settings-btn'),
    settingsFeedback: document.getElementById('settings-feedback'),

    syncStatusBadge: document.getElementById('sync-status-badge'),
    syncLastTime: document.getElementById('sync-last-time'),
    syncGistId: document.getElementById('sync-gist-id'),
    syncToken: document.getElementById('sync-token'),
    saveSyncBtn: document.getElementById('save-sync-btn'),
    syncPullBtn: document.getElementById('sync-pull-btn'),
    syncPushBtn: document.getElementById('sync-push-btn'),
    syncFeedback: document.getElementById('sync-feedback'),

    statTotalStars: document.getElementById('stat-total-stars'),
    statFullDays: document.getElementById('stat-full-days'),
    statAvgRate: document.getElementById('stat-avg-rate'),
    statsChart: document.getElementById('stats-chart'),

    kioskModal: document.getElementById('kiosk-modal'),
    closeKioskBtn: document.getElementById('close-kiosk-btn'),
    okKioskBtn: document.getElementById('ok-kiosk-btn')
  };

  // ---------- 本地存储与工具 ----------

  function normalizeTasks(tasks) {
    return tasks.map((t, i) => ({
      id: t.id || `t_${i}`,
      category: (t.category || '每日任务').trim(),
      icon: t.icon || '⭐',
      title: t.title || '未命名任务',
      note: t.note || '',
      stars: Number(t.stars) || 2
    }));
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_STATE);
      const parsed = JSON.parse(raw);
      return {
        settings: { ...DEFAULT_STATE.settings, ...(parsed.settings || {}) },
        tasks: Array.isArray(parsed.tasks) && parsed.tasks.length ? normalizeTasks(parsed.tasks) : structuredClone(DEFAULT_TASKS),
        history: parsed.history || {},
        configUpdatedAt: Number(parsed.configUpdatedAt || 0),
        historyUpdatedAt: Number(parsed.historyUpdatedAt || 0)
      };
    } catch {
      return structuredClone(DEFAULT_STATE);
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function loadSyncConfig() {
    try {
      const raw = localStorage.getItem(SYNC_STORAGE_KEY);
      if (!raw) return { gistId: '', token: '', lastSyncAt: '' };
      const parsed = JSON.parse(raw);
      return {
        gistId: String(parsed.gistId || '').trim(),
        token: String(parsed.token || '').trim(),
        lastSyncAt: String(parsed.lastSyncAt || '')
      };
    } catch {
      return { gistId: '', token: '', lastSyncAt: '' };
    }
  }

  function saveSyncConfig() {
    localStorage.setItem(SYNC_STORAGE_KEY, JSON.stringify(syncConfig));
  }

  function getTodayKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function ensureTodayRecord() {
    const key = getTodayKey();
    if (!state.history[key]) {
      state.history[key] = {
        doneIds: [],
        totalTasks: state.tasks.length,
        earnedStars: 0
      };
      saveState();
    } else {
      state.history[key].totalTasks = state.tasks.length;
    }
    return state.history[key];
  }

  function formatSyncClock(date = new Date()) {
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    const ss = String(date.getSeconds()).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ---------- GitHub Gist 云端双向同步 ----------

  function updateSyncStatusUI(statusText = '', isError = false) {
    const configured = Boolean(syncConfig.gistId);
    el.cloudIndicator.classList.toggle('hidden', !configured);
    if (configured) {
      el.cloudIndicator.textContent = isError
        ? '☁️ 同步离线'
        : syncConfig.lastSyncAt
        ? `☁️ 已同步 ${syncConfig.lastSyncAt.slice(0, 5)}`
        : '☁️ 已连接';
    }

    if (el.syncStatusBadge) {
      if (!configured) {
        el.syncStatusBadge.textContent = '未配置远程同步';
        el.syncStatusBadge.classList.remove('connected');
      } else if (isError) {
        el.syncStatusBadge.textContent = '连接异常（离线模式）';
        el.syncStatusBadge.classList.remove('connected');
      } else {
        el.syncStatusBadge.textContent = syncConfig.token ? '双向云端同步已开启' : '仅拉取模式（未填令牌）';
        el.syncStatusBadge.classList.add('connected');
      }
    }
    if (el.syncLastTime) {
      el.syncLastTime.textContent = syncConfig.lastSyncAt ? `最近同步：${syncConfig.lastSyncAt}` : '';
    }
    if (statusText && el.syncFeedback) {
      el.syncFeedback.textContent = statusText;
    }
  }

  function buildCloudPayload() {
    return {
      configUpdatedAt: state.configUpdatedAt || Date.now(),
      historyUpdatedAt: state.historyUpdatedAt || Date.now(),
      settings: {
        childName: state.settings.childName,
        rewardText: state.settings.rewardText,
        lockDone: state.settings.lockDone,
        alarmEnabled: state.settings.alarmEnabled,
        alarmTime: state.settings.alarmTime,
        alarmLabel: state.settings.alarmLabel
      },
      tasks: state.tasks,
      history: state.history
    };
  }

  async function pullFromCloud(silent = true) {
    if (!syncConfig.gistId || isSyncing) return false;
    isSyncing = true;
    try {
      const headers = { Accept: 'application/vnd.github+json' };
      if (syncConfig.token) headers.Authorization = `Bearer ${syncConfig.token}`;
      const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(syncConfig.gistId)}`, {
        method: 'GET',
        headers,
        cache: 'no-store'
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const file = data.files && data.files[GIST_FILENAME];
      if (!file || !file.content) throw new Error('未找到 schedule.json');
      const remote = JSON.parse(file.content);

      let changed = false;
      if (Number(remote.configUpdatedAt || 0) > Number(state.configUpdatedAt || 0)) {
        if (Array.isArray(remote.tasks) && remote.tasks.length) {
          state.tasks = normalizeTasks(remote.tasks);
        }
        if (remote.settings) {
          state.settings.childName = remote.settings.childName || state.settings.childName;
          state.settings.rewardText = remote.settings.rewardText || state.settings.rewardText;
          if (typeof remote.settings.lockDone === 'boolean') state.settings.lockDone = remote.settings.lockDone;
          if (typeof remote.settings.alarmEnabled === 'boolean') state.settings.alarmEnabled = remote.settings.alarmEnabled;
          if (remote.settings.alarmTime) state.settings.alarmTime = remote.settings.alarmTime;
          if (remote.settings.alarmLabel) state.settings.alarmLabel = remote.settings.alarmLabel;
        }
        state.configUpdatedAt = Number(remote.configUpdatedAt);
        changed = true;
      }

      if (Number(remote.historyUpdatedAt || 0) > Number(state.historyUpdatedAt || 0)) {
        if (remote.history && typeof remote.history === 'object') {
          state.history = remote.history;
          state.historyUpdatedAt = Number(remote.historyUpdatedAt);
          changed = true;
        }
      }

      syncConfig.lastSyncAt = formatSyncClock();
      saveSyncConfig();
      if (changed) {
        saveState();
        renderAll();
        if (!el.parentModal.classList.contains('hidden')) {
          renderAdminTaskList();
          loadSettingsToForm();
          renderStats();
        }
      }
      updateSyncStatusUI(silent ? '' : '✓ 已从云端拉取最新任务');
      return true;
    } catch (err) {
      updateSyncStatusUI(silent ? '' : `拉取失败：${err.message}`, true);
      return false;
    } finally {
      isSyncing = false;
    }
  }

  async function pushToCloud(silent = true) {
    if (!syncConfig.gistId || !syncConfig.token) {
      if (!silent) updateSyncStatusUI('请先填写 Gist ID 和 GitHub 令牌', true);
      return false;
    }
    if (isSyncing) return false;
    isSyncing = true;
    try {
      const payload = buildCloudPayload();
      const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(syncConfig.gistId)}`, {
        method: 'PATCH',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${syncConfig.token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          files: {
            [GIST_FILENAME]: {
              content: JSON.stringify(payload, null, 2)
            }
          }
        })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      syncConfig.lastSyncAt = formatSyncClock();
      saveSyncConfig();
      updateSyncStatusUI(silent ? '' : '✓ 已推送到云端，iPad 将自动更新');
      return true;
    } catch (err) {
      updateSyncStatusUI(silent ? '' : `推送失败：${err.message}`, true);
      return false;
    } finally {
      isSyncing = false;
    }
  }

  function schedulePush() {
    if (!syncConfig.gistId || !syncConfig.token) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => pushToCloud(true), 700);
  }

  function markConfigChanged() {
    state.configUpdatedAt = Date.now();
    saveState();
    schedulePush();
  }

  function markHistoryChanged() {
    state.historyUpdatedAt = Date.now();
    saveState();
    schedulePush();
  }

  // ---------- 轻柔风铃音效 & 屏幕常亮 ----------

  function playChime(type = 'check') {
    if (!state.settings.soundEnabled) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!audioCtx) audioCtx = new AudioContextClass();
      if (audioCtx.state === 'suspended') audioCtx.resume();

      const now = audioCtx.currentTime;
      const notes = type === 'celebrate' ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25];
      notes.forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.11);
        gain.gain.setValueAtTime(0.001, now + idx * 0.11);
        gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.11 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.11 + 0.5);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + idx * 0.11);
        osc.stop(now + idx * 0.11 + 0.55);
      });
    } catch {}
  }

  function playMorningMelody() {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!audioCtx) audioCtx = new AudioContextClass();
      if (audioCtx.state === 'suspended') audioCtx.resume();

      const now = audioCtx.currentTime;
      // 轻快柔和的晨起五声音阶旋律（C5-D5-E5-G5-E5-G5-C6）
      const melody = [
        [523.25, 0.0],
        [587.33, 0.22],
        [659.25, 0.44],
        [783.99, 0.68],
        [659.25, 0.96],
        [783.99, 1.18],
        [1046.5, 1.44]
      ];
      melody.forEach(([freq, offset]) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + offset);
        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.22, now + offset + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + offset + 0.6);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.65);
      });
    } catch {}
  }

  function startAlarm(isTest = false) {
    stopAlarm();
    const timeStr = state.settings.alarmTime || '06:40';
    const labelStr = state.settings.alarmLabel || '早上好！该起床晨读啦';
    el.alarmModalTime.textContent = isTest ? `${timeStr} (试听)` : timeStr;
    el.alarmModalLabel.textContent = labelStr;
    el.alarmModal.classList.remove('hidden');

    playMorningMelody();
    alarmLoopTimer = setInterval(playMorningMelody, 3200);
    alarmAutoStopTimer = setTimeout(stopAlarm, 60000);
  }

  function stopAlarm() {
    clearInterval(alarmLoopTimer);
    clearTimeout(alarmAutoStopTimer);
    alarmLoopTimer = null;
    alarmAutoStopTimer = null;
    el.alarmModal.classList.add('hidden');
  }

  async function requestWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
      await navigator.wakeLock.request('screen');
    } catch {}
  }

  // ---------- 主题与界面渲染 ----------

  function applyTheme(themeId) {
    const theme = THEMES.find(t => t.id === themeId) || THEMES[0];
    document.documentElement.setAttribute('data-theme', theme.id);
    el.themeIcon.textContent = theme.icon;
    el.themeLabel.textContent = theme.label;
    el.themeColorMeta.setAttribute('content', theme.metaColor);
    state.settings.theme = theme.id;
    saveState();
  }

  function updateClock() {
    const now = new Date();
    const todayKey = getTodayKey(now);
    if (todayKey !== currentDateKey) {
      currentDateKey = todayKey;
      celebratedToday = false;
      ensureTodayRecord();
      renderAll();
      return;
    }
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const curHHMM = `${hh}:${mm}`;
    el.clockTime.textContent = curHHMM;
    const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
    el.dateDisplay.textContent = `${now.getMonth() + 1}月${now.getDate()}日 · ${weekdays[now.getDay()]}`;

    // 每日起床闹钟触发检查
    if (
      state.settings.alarmEnabled &&
      state.settings.alarmTime &&
      curHHMM === state.settings.alarmTime &&
      lastAlarmDateKey !== todayKey
    ) {
      lastAlarmDateKey = todayKey;
      startAlarm(false);
    }
  }

  function renderTopBar() {
    const name = (state.settings.childName || '宝贝').trim();
    el.boardTitle.textContent = `${name}的今日任务`;
    el.soundIcon.textContent = state.settings.soundEnabled ? '🔔' : '🔕';
    el.soundLabel.textContent = state.settings.soundEnabled ? '音效开' : '已静音';
    if (state.settings.alarmEnabled && state.settings.alarmTime) {
      el.alarmIndicator.textContent = `⏰ ${state.settings.alarmTime}`;
      el.alarmIndicator.classList.remove('hidden');
    } else {
      el.alarmIndicator.classList.add('hidden');
    }
  }

  function renderSummary() {
    const record = ensureTodayRecord();
    const doneSet = new Set(record.doneIds);
    const total = state.tasks.length;
    const doneCount = state.tasks.filter(t => doneSet.has(t.id)).length;
    const earnedStars = state.tasks
      .filter(t => doneSet.has(t.id))
      .reduce((sum, t) => sum + Number(t.stars || 1), 0);

    record.earnedStars = earnedStars;
    record.totalTasks = total;
    saveState();

    const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;
    el.progressSummary.textContent = `${doneCount} / ${total} 项`;
    el.todayStars.textContent = earnedStars;
    el.overallBarFill.style.width = `${pct}%`;

    const badges = [
      { icon: '🌱', label: '起步小苗', earned: doneCount >= 1 },
      { icon: '🌟', label: '自律半程', earned: total > 0 && doneCount >= Math.ceil(total / 2) },
      { icon: '🏅', label: '今日全勤', earned: total > 0 && doneCount === total }
    ];

    el.badgesRow.innerHTML = badges
      .map(b => `<span class="mini-badge ${b.earned ? 'earned' : ''}">${b.icon} ${b.label}</span>`)
      .join('');
  }

  function groupTasksByCategory() {
    const groups = new Map();
    state.tasks.forEach(t => {
      const cat = (t.category || '每日任务').trim();
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat).push(t);
    });
    return groups;
  }

  function renderBoard() {
    const record = ensureTodayRecord();
    const doneSet = new Set(record.doneIds);
    const groups = groupTasksByCategory();

    if (!groups.size) {
      el.categoryBoard.innerHTML = `<div class="empty-state">还没有添加今日任务，请点击右上角「🔒 家长模式」添加</div>`;
      return;
    }

    const html = [];
    groups.forEach((tasks, category) => {
      const catDone = tasks.filter(t => doneSet.has(t.id)).length;
      const allCatDone = tasks.length > 0 && catDone === tasks.length;

      const itemsHtml = tasks
        .map(t => {
          const isDone = doneSet.has(t.id);
          return `
            <button
              class="task-item ${isDone ? 'is-done' : ''}"
              type="button"
              data-toggle-id="${t.id}"
              aria-pressed="${isDone}"
            >
              <span class="task-check-circle" aria-hidden="true">✓</span>
              <span class="task-emoji" aria-hidden="true">${t.icon}</span>
              <span class="task-body">
                <div class="task-title">${escapeHtml(t.title)}</div>
                ${t.note ? `<div class="task-note">${escapeHtml(t.note)}</div>` : ''}
              </span>
              <span class="task-star-tag">+${t.stars} ★</span>
            </button>
          `;
        })
        .join('');

      html.push(`
        <section class="category-card ${allCatDone ? 'all-cat-done' : ''}">
          <div class="category-header">
            <div class="category-title-wrap">
              <span class="category-badge-dot" aria-hidden="true"></span>
              <h2 class="category-title">${escapeHtml(category)}</h2>
            </div>
            <span class="category-count">${allCatDone ? '全部完成 ✓' : `${catDone} / ${tasks.length}`}</span>
          </div>
          <div class="category-tasks">
            ${itemsHtml}
          </div>
        </section>
      `);
    });

    el.categoryBoard.innerHTML = html.join('');
  }

  function showToast(msg) {
    el.celebrationText.textContent = msg;
    el.celebrationToast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.celebrationToast.classList.add('hidden'), 2400);
  }

  function toggleTaskDone(taskId) {
    const task = state.tasks.find(t => t.id === taskId);
    if (!task) return;
    const record = ensureTodayRecord();
    const idx = record.doneIds.indexOf(taskId);

    if (idx >= 0) {
      if (state.settings.lockDone) {
        openPinModal('输入家长密码以取消该打卡', () => {
          const curIdx = record.doneIds.indexOf(taskId);
          if (curIdx >= 0) {
            record.doneIds.splice(curIdx, 1);
            celebratedToday = false;
            markHistoryChanged();
            renderAll();
          }
        });
        return;
      }
      record.doneIds.splice(idx, 1);
      celebratedToday = false;
      markHistoryChanged();
      renderAll();
      return;
    }

    record.doneIds.push(taskId);
    markHistoryChanged();
    renderAll();

    const allDone = state.tasks.length > 0 && state.tasks.every(t => record.doneIds.includes(t.id));
    if (allDone && !celebratedToday) {
      celebratedToday = true;
      playChime('celebrate');
      el.allDoneStarsText.textContent = `今天一共收获了 ${record.earnedStars} 颗闪亮的小星星`;
      el.allDoneRewardText.textContent = state.settings.rewardText || '享受属于你的自由时间吧！';
      el.allDoneModal.classList.remove('hidden');
    } else {
      playChime('check');
      const praise = ENCOURAGEMENTS[Math.floor(Math.random() * ENCOURAGEMENTS.length)];
      showToast(`${praise} · +${task.stars} 颗星`);
    }
  }

  function renderAll() {
    renderTopBar();
    renderSummary();
    renderBoard();
    updateClock();
  }

  // ---------- 家长 PIN 密码弹窗 ----------

  function openPinModal(title, onSuccess) {
    pinBuffer = '';
    pinCallback = onSuccess;
    el.pinModalTitle.textContent = title || '输入家长密码';
    el.pinHint.textContent =
      state.settings.pin === '1234'
        ? '请输入 4 位家长密码（默认密码：1234，建议进入后修改）'
        : '请输入 4 位家长密码以继续';
    el.pinError.textContent = '';
    updatePinDots();
    el.pinModal.classList.remove('hidden');
  }

  function closePinModal() {
    el.pinModal.classList.add('hidden');
    pinBuffer = '';
    pinCallback = null;
  }

  function updatePinDots() {
    el.pinDots.forEach((dot, i) => dot.classList.toggle('filled', i < pinBuffer.length));
  }

  function handlePinInput(num) {
    if (pinBuffer.length >= 4) return;
    pinBuffer += num;
    el.pinError.textContent = '';
    updatePinDots();
    if (pinBuffer.length === 4) {
      if (pinBuffer === state.settings.pin) {
        const cb = pinCallback;
        closePinModal();
        if (cb) cb();
      } else {
        el.pinError.textContent = '密码不正确，请重试';
        setTimeout(() => {
          pinBuffer = '';
          updatePinDots();
        }, 380);
      }
    }
  }

  // ---------- 家长管理后台 ----------

  function openParentModal() {
    resetTaskForm();
    renderAdminTaskList();
    loadSettingsToForm();
    loadSyncToForm();
    renderStats();
    el.parentModal.classList.remove('hidden');
  }

  function closeParentModal() {
    el.parentModal.classList.add('hidden');
    renderAll();
  }

  function updateCategorySuggestions() {
    const defaults = ['每日额外训练', '每日学校作业', '运动护眼', '生活好习惯', '兴趣特长'];
    const existing = state.tasks.map(t => t.category);
    const allCats = [...new Set([...defaults, ...existing])];
    el.categorySuggestions.innerHTML = allCats.map(c => `<option value="${escapeHtml(c)}"></option>`).join('');
  }

  function resetTaskForm() {
    el.editTaskId.value = '';
    el.taskCategory.value = state.tasks[0]?.category || '学习任务';
    el.taskIcon.value = '✏️';
    el.taskStars.value = '2';
    el.taskTitle.value = '';
    el.taskNote.value = '';
    el.saveTaskBtn.textContent = '+ 添加任务';
    el.cancelEditBtn.classList.add('hidden');
    updateCategorySuggestions();
  }

  function renderAdminTaskList() {
    updateCategorySuggestions();
    el.adminTaskList.innerHTML = state.tasks
      .map(
        t => `
        <div class="admin-task-item">
          <div class="admin-task-left">
            <span class="admin-cat-tag">${escapeHtml(t.category)}</span>
            <span>${t.icon}</span>
            <span class="admin-task-name">${escapeHtml(t.title)}</span>
            <span class="task-star-tag">+${t.stars}★</span>
          </div>
          <div class="admin-task-btns">
            <button class="mini-action-btn" type="button" data-edit-id="${t.id}">编辑</button>
            <button class="mini-action-btn danger" type="button" data-delete-id="${t.id}">删除</button>
          </div>
        </div>
      `
      )
      .join('');
  }

  function loadSettingsToForm() {
    el.settingChildName.value = state.settings.childName || '';
    el.settingRewardText.value = state.settings.rewardText || '';
    el.settingAlarmEnabled.checked = state.settings.alarmEnabled !== false;
    el.settingAlarmTime.value = state.settings.alarmTime || '06:40';
    el.settingAlarmLabel.value = state.settings.alarmLabel || '早上好！该起床晨读啦';
    el.settingLockDone.checked = Boolean(state.settings.lockDone);
    el.settingNewPin.value = '';
    el.settingsFeedback.textContent = '';
  }

  function loadSyncToForm() {
    el.syncGistId.value = syncConfig.gistId || '';
    el.syncToken.value = syncConfig.token || '';
    el.syncFeedback.textContent = '';
    updateSyncStatusUI();
  }

  function renderStats() {
    const allRecords = Object.values(state.history);
    const totalStars = allRecords.reduce((sum, r) => sum + Number(r.earnedStars || 0), 0);
    el.statTotalStars.textContent = totalStars;

    const days = [];
    const today = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = getTodayKey(d);
      const rec = state.history[key];
      const total = rec ? rec.totalTasks : state.tasks.length;
      const done = rec ? rec.doneIds.length : 0;
      const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
      days.push({
        label: i === 0 ? '今天' : `${d.getMonth() + 1}/${d.getDate()}`,
        pct,
        full: total > 0 && done >= total
      });
    }

    el.statFullDays.textContent = `${days.filter(d => d.full).length} 天`;
    el.statAvgRate.textContent = `${Math.round(days.reduce((s, d) => s + d.pct, 0) / days.length)}%`;

    el.statsChart.innerHTML = days
      .map(
        d => `
        <div class="bar-col">
          <div class="bar-pct">${d.pct}%</div>
          <div class="bar-track">
            <div class="bar-fill" style="height:${d.pct}%"></div>
          </div>
          <div class="bar-day">${d.label}</div>
        </div>
      `
      )
      .join('');
  }

  // ---------- 事件绑定 ----------

  el.themeBtn.addEventListener('click', () => {
    const idx = THEMES.findIndex(t => t.id === state.settings.theme);
    applyTheme(THEMES[(idx + 1) % THEMES.length].id);
  });

  el.soundBtn.addEventListener('click', () => {
    state.settings.soundEnabled = !state.settings.soundEnabled;
    saveState();
    renderTopBar();
    if (state.settings.soundEnabled) playChime('check');
  });

  el.kioskGuideBtn.addEventListener('click', () => el.kioskModal.classList.remove('hidden'));
  el.closeKioskBtn.addEventListener('click', () => el.kioskModal.classList.add('hidden'));
  el.okKioskBtn.addEventListener('click', () => el.kioskModal.classList.add('hidden'));

  el.parentBtn.addEventListener('click', () => openPinModal('输入家长密码', openParentModal));

  el.categoryBoard.addEventListener('click', e => {
    const card = e.target.closest('[data-toggle-id]');
    if (!card) return;
    toggleTaskDone(card.dataset.toggleId);
  });

  el.closeAllDoneBtn.addEventListener('click', () => el.allDoneModal.classList.add('hidden'));
  el.stopAlarmBtn.addEventListener('click', stopAlarm);
  el.testAlarmBtn.addEventListener('click', () => {
    state.settings.alarmTime = el.settingAlarmTime.value || '06:40';
    state.settings.alarmLabel = el.settingAlarmLabel.value.trim() || '早上好！该起床晨读啦';
    startAlarm(true);
  });
  el.closePinBtn.addEventListener('click', closePinModal);

  el.pinPad.addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.num !== undefined) handlePinInput(btn.dataset.num);
    else if (btn.dataset.action === 'clear') {
      pinBuffer = '';
      el.pinError.textContent = '';
      updatePinDots();
    } else if (btn.dataset.action === 'back') {
      pinBuffer = pinBuffer.slice(0, -1);
      el.pinError.textContent = '';
      updatePinDots();
    }
  });

  el.closeParentBtn.addEventListener('click', closeParentModal);

  el.adminTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      el.adminTabs.forEach(t => t.classList.remove('active'));
      el.adminPanels.forEach(p => p.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById(`tab-${tab.dataset.tab}`).classList.add('active');
      if (tab.dataset.tab === 'stats') renderStats();
    });
  });

  el.taskForm.addEventListener('submit', e => {
    e.preventDefault();
    const title = el.taskTitle.value.trim();
    const category = el.taskCategory.value.trim() || '每日任务';
    if (!title) return;
    const icon = el.taskIcon.value;
    const stars = Number(el.taskStars.value) || 2;
    const note = el.taskNote.value.trim();
    const editId = el.editTaskId.value;

    if (editId) {
      const target = state.tasks.find(t => t.id === editId);
      if (target) Object.assign(target, { category, icon, stars, title, note });
    } else {
      state.tasks.push({ id: 't_' + Date.now(), category, icon, stars, title, note });
    }

    markConfigChanged();
    resetTaskForm();
    renderAdminTaskList();
    renderAll();
  });

  el.cancelEditBtn.addEventListener('click', resetTaskForm);

  el.adminTaskList.addEventListener('click', e => {
    const editBtn = e.target.closest('[data-edit-id]');
    if (editBtn) {
      const t = state.tasks.find(item => item.id === editBtn.dataset.editId);
      if (!t) return;
      el.editTaskId.value = t.id;
      el.taskCategory.value = t.category;
      el.taskIcon.value = t.icon;
      el.taskStars.value = String(t.stars);
      el.taskTitle.value = t.title;
      el.taskNote.value = t.note || '';
      el.saveTaskBtn.textContent = '保存修改';
      el.cancelEditBtn.classList.remove('hidden');
      return;
    }

    const delBtn = e.target.closest('[data-delete-id]');
    if (delBtn) {
      const id = delBtn.dataset.deleteId;
      state.tasks = state.tasks.filter(item => item.id !== id);
      const rec = ensureTodayRecord();
      rec.doneIds = rec.doneIds.filter(d => d !== id);
      markConfigChanged();
      renderAdminTaskList();
      renderAll();
    }
  });

  el.resetTodayBtn.addEventListener('click', () => {
    const rec = ensureTodayRecord();
    rec.doneIds = [];
    rec.earnedStars = 0;
    celebratedToday = false;
    markHistoryChanged();
    renderAll();
    showToast('已重置今日打卡记录');
  });

  el.restoreDefaultBtn.addEventListener('click', () => {
    state.tasks = structuredClone(DEFAULT_TASKS);
    const rec = ensureTodayRecord();
    rec.doneIds = [];
    rec.earnedStars = 0;
    celebratedToday = false;
    state.historyUpdatedAt = Date.now();
    markConfigChanged();
    renderAdminTaskList();
    renderAll();
    showToast('已恢复推荐分类模板');
  });

  el.savePinBtn.addEventListener('click', () => {
    const newPin = el.settingNewPin.value.trim();
    if (!/^\d{4}$/.test(newPin)) {
      el.settingsFeedback.textContent = '请输入 4 位纯数字密码';
      return;
    }
    state.settings.pin = newPin;
    saveState();
    el.settingNewPin.value = '';
    el.settingsFeedback.textContent = '✓ 家长密码已更新';
  });

  el.saveSettingsBtn.addEventListener('click', () => {
    state.settings.childName = el.settingChildName.value.trim() || '宝贝';
    state.settings.rewardText = el.settingRewardText.value.trim() || '可以找爸爸妈妈兑换 20 分钟自由时间';
    state.settings.alarmEnabled = el.settingAlarmEnabled.checked;
    state.settings.alarmTime = el.settingAlarmTime.value || '06:40';
    state.settings.alarmLabel = el.settingAlarmLabel.value.trim() || '早上好！该起床晨读啦';
    state.settings.lockDone = el.settingLockDone.checked;
    lastAlarmDateKey = '';
    markConfigChanged();
    renderAll();
    el.settingsFeedback.textContent = '✓ 设置已保存';
  });

  el.saveSyncBtn.addEventListener('click', async () => {
    syncConfig.gistId = el.syncGistId.value.trim();
    syncConfig.token = el.syncToken.value.trim();
    saveSyncConfig();
    if (!syncConfig.gistId) {
      updateSyncStatusUI('已清除远程同步配置');
      return;
    }
    el.syncFeedback.textContent = '正在连接云端...';
    const ok = await pullFromCloud(false);
    if (ok && syncConfig.token) {
      el.syncFeedback.textContent = '✓ 连接成功，双向自动同步已开启！';
    }
  });

  el.syncPullBtn.addEventListener('click', async () => {
    syncConfig.gistId = el.syncGistId.value.trim();
    syncConfig.token = el.syncToken.value.trim();
    saveSyncConfig();
    el.syncFeedback.textContent = '正在拉取...';
    await pullFromCloud(false);
  });

  el.syncPushBtn.addEventListener('click', async () => {
    syncConfig.gistId = el.syncGistId.value.trim();
    syncConfig.token = el.syncToken.value.trim();
    saveSyncConfig();
    state.configUpdatedAt = Date.now();
    state.historyUpdatedAt = Date.now();
    saveState();
    el.syncFeedback.textContent = '正在推送...';
    await pushToCloud(false);
  });

  // ---------- 初始化 ----------

  function init() {
    ensureTodayRecord();
    applyTheme(state.settings.theme);
    renderAll();
    requestWakeLock();
    updateSyncStatusUI();

    if (syncConfig.gistId) pullFromCloud(true);

    setInterval(updateClock, 1000);
    setInterval(() => {
      if (syncConfig.gistId && document.visibilityState === 'visible' && el.parentModal.classList.contains('hidden')) {
        pullFromCloud(true);
      }
    }, 30000);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        requestWakeLock();
        if (syncConfig.gistId) pullFromCloud(true);
      }
    });

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
      });
    }
  }

  // 首次轻触页面时解锁 iPad Safari 音频上下文，确保闹钟能正常发声
  document.addEventListener(
    'touchstart',
    () => {
      try {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (AudioContextClass && !audioCtx) audioCtx = new AudioContextClass();
        if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
      } catch {}
    },
    { once: true, passive: true }
  );

  init();
})();
