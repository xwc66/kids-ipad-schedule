/* =========================================================
   今日日程板 · 核心逻辑
   离线持久化 / 每日自动刷新 / 温和风铃与语音提醒 / 家长密码锁
   ========================================================= */

(() => {
  'use strict';

  const STORAGE_KEY = 'kids_ipad_schedule_v1';
  const SYNC_STORAGE_KEY = 'kids_ipad_sync_v1';
  const GIST_FILENAME = 'schedule.json';

  const DEFAULT_TASKS = [
    { id: 't1', start: '07:30', end: '08:00', icon: '🌅', title: '起床、叠被子与洗漱', note: '自己刷牙洗脸，开启元气一天', stars: 2 },
    { id: 't2', start: '08:00', end: '08:30', icon: '🥣', title: '专心吃营养早餐', note: '不挑食，好好吃饭身体棒', stars: 1 },
    { id: 't3', start: '16:30', end: '17:20', icon: '✏️', title: '专注完成今日作业', note: '坐姿端正，眼睛离书本一尺', stars: 3 },
    { id: 't4', start: '17:30', end: '18:10', icon: '🏃', title: '户外运动 / 远眺护眼', note: '跳绳、散步或骑车，让眼睛休息', stars: 2 },
    { id: 't5', start: '19:00', end: '19:30', icon: '📖', title: '课外自主阅读 30 分钟', note: '安静看一本喜欢的绘本或故事书', stars: 2 },
    { id: 't6', start: '20:00', end: '20:30', icon: '🧹', title: '整理书包与书桌', note: '准备好明天的课本和文具', stars: 2 },
    { id: 't7', start: '20:30', end: '21:00', icon: '🌙', title: '洗漱上床，准备晚安', note: '早睡早起，明天继续加油', stars: 2 }
  ];

  const THEMES = [
    { id: 'paper', label: '暖纸护眼', icon: '🌿', metaColor: '#F5F1E8' },
    { id: 'sage', label: '豆沙护眼', icon: '🍃', metaColor: '#E6EFE8' },
    { id: 'night', label: '夜间护眼', icon: '🌙', metaColor: '#1C201D' }
  ];

  const ENCOURAGEMENTS = [
    '太棒啦！又完成一项任务',
    '做得真好，继续保持节奏',
    '自律小达人，为你点赞',
    '稳稳推进，离徽章更近一步',
    '真专注，收获闪亮小星星'
  ];

  const DEFAULT_STATE = {
    settings: {
      childName: '宝贝',
      rewardText: '可以找爸爸妈妈兑换 20 分钟自由时间',
      pin: '1234',
      theme: 'paper',
      soundEnabled: true,
      voiceEnabled: false,
      lockDone: false
    },
    tasks: DEFAULT_TASKS,
    // history: { 'YYYY-MM-DD': { doneIds: ['t1', ...], totalTasks: 7, earnedStars: 2 } }
    history: {},
    configUpdatedAt: 0,
    historyUpdatedAt: 0
  };

  let state = loadState();
  let syncConfig = loadSyncConfig();
  let currentFilter = 'all';
  let pinBuffer = '';
  let pinCallback = null;
  let lastRemindedKey = '';
  let toastTimer = null;
  let pushTimer = null;
  let isSyncing = false;
  let audioCtx = null;
  let wakeLock = null;
  let currentDateKey = getTodayKey();
  let celebratedToday = false;

  // DOM 缓存
  const el = {
    boardTitle: document.getElementById('board-title'),
    dateDisplay: document.getElementById('date-display'),
    themeBtn: document.getElementById('theme-btn'),
    themeIcon: document.getElementById('theme-icon'),
    themeLabel: document.getElementById('theme-label'),
    themeColorMeta: document.getElementById('theme-color-meta'),
    soundBtn: document.getElementById('sound-btn'),
    soundIcon: document.getElementById('sound-icon'),
    soundLabel: document.getElementById('sound-label'),
    kioskGuideBtn: document.getElementById('kiosk-guide-btn'),
    parentBtn: document.getElementById('parent-btn'),

    reminderBanner: document.getElementById('reminder-banner'),
    reminderEmoji: document.getElementById('reminder-emoji'),
    reminderTitle: document.getElementById('reminder-title'),
    reminderSub: document.getElementById('reminder-sub'),
    dismissReminderBtn: document.getElementById('dismiss-reminder-btn'),

    periodBadge: document.getElementById('period-badge'),
    cloudIndicator: document.getElementById('cloud-indicator'),
    wakeIndicator: document.getElementById('wake-indicator'),
    clockTime: document.getElementById('clock-time'),
    clockSeconds: document.getElementById('clock-seconds'),
    nextHint: document.getElementById('next-hint'),

    focusTag: document.getElementById('focus-tag'),
    focusTimeRange: document.getElementById('focus-time-range'),
    focusIcon: document.getElementById('focus-icon'),
    focusTitle: document.getElementById('focus-title'),
    focusNote: document.getElementById('focus-note'),
    focusProgressWrap: document.getElementById('focus-progress-wrap'),
    focusProgressFill: document.getElementById('focus-progress-fill'),
    focusProgressText: document.getElementById('focus-progress-text'),
    focusCompleteBtn: document.getElementById('focus-complete-btn'),
    focusCompleteLabel: document.getElementById('focus-complete-label'),

    progressSummary: document.getElementById('progress-summary'),
    todayStars: document.getElementById('today-stars'),
    overallBarFill: document.getElementById('overall-bar-fill'),
    badgesRow: document.getElementById('badges-row'),

    timelineList: document.getElementById('timeline-list'),
    filterPills: document.querySelectorAll('.filter-pill'),

    celebrationToast: document.getElementById('celebration-toast'),
    celebrationText: document.getElementById('celebration-text'),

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
    taskStart: document.getElementById('task-start'),
    taskEnd: document.getElementById('task-end'),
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
    settingLockDone: document.getElementById('setting-lock-done'),
    settingVoice: document.getElementById('setting-voice'),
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

  // ---------- 数据存储与工具函数 ----------

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_STATE);
      const parsed = JSON.parse(raw);
      return {
        settings: { ...DEFAULT_STATE.settings, ...(parsed.settings || {}) },
        tasks: Array.isArray(parsed.tasks) && parsed.tasks.length ? parsed.tasks : structuredClone(DEFAULT_TASKS),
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

  function formatSyncClock(date = new Date()) {
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    const ss = String(date.getSeconds()).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }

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
        voiceEnabled: state.settings.voiceEnabled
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
      if (syncConfig.token) {
        headers.Authorization = `Bearer ${syncConfig.token}`;
      }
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
          state.tasks = remote.tasks;
        }
        if (remote.settings) {
          state.settings.childName = remote.settings.childName || state.settings.childName;
          state.settings.rewardText = remote.settings.rewardText || state.settings.rewardText;
          if (typeof remote.settings.lockDone === 'boolean') state.settings.lockDone = remote.settings.lockDone;
          if (typeof remote.settings.voiceEnabled === 'boolean') state.settings.voiceEnabled = remote.settings.voiceEnabled;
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
      updateSyncStatusUI(silent ? '' : '✓ 已从云端拉取最新日程');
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
    pushTimer = setTimeout(() => {
      pushToCloud(true);
    }, 700);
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

  function timeToMinutes(hhmm) {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  }

  function getSortedTasks() {
    return [...state.tasks].sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start));
  }

  function getCurrentMinutes(now = new Date()) {
    return now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  }

  // ---------- 温和风铃音效 & 语音播报 ----------

  function playChime(type = 'check') {
    if (!state.settings.soundEnabled) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!audioCtx) audioCtx = new AudioContextClass();
      if (audioCtx.state === 'suspended') audioCtx.resume();

      const now = audioCtx.currentTime;
      const notes =
        type === 'celebrate'
          ? [523.25, 659.25, 783.99, 1046.5] // C5 E5 G5 C6
          : type === 'remind'
          ? [587.33, 880.0] // D5 A5 柔和风铃
          : [523.25, 659.25]; // C5 E5 轻柔打卡音

      notes.forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.12);

        gain.gain.setValueAtTime(0.001, now + idx * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.12 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.12 + 0.55);

        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + idx * 0.12);
        osc.stop(now + idx * 0.12 + 0.6);
      });
    } catch {
      // 忽略静音或浏览器自动播放策略限制
    }
  }

  function speakText(text) {
    if (!state.settings.soundEnabled || !state.settings.voiceEnabled) return;
    if (!('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'zh-CN';
      utter.rate = 0.92;
      utter.pitch = 1.05;
      window.speechSynthesis.speak(utter);
    } catch {
      // 忽略语音播报异常
    }
  }

  // ---------- 护眼常亮（Screen Wake Lock） ----------

  async function requestWakeLock() {
    if (!('wakeLock' in navigator)) {
      el.wakeIndicator.textContent = '● 护眼模式';
      return;
    }
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      el.wakeIndicator.textContent = '● 护眼常亮';
      wakeLock.addEventListener('release', () => {
        el.wakeIndicator.textContent = '○ 息屏待机';
      });
    } catch {
      el.wakeIndicator.textContent = '● 护眼模式';
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      requestWakeLock();
    }
  });

  // ---------- 主题与头部渲染 ----------

  function applyTheme(themeId) {
    const theme = THEMES.find(t => t.id === themeId) || THEMES[0];
    document.documentElement.setAttribute('data-theme', theme.id);
    el.themeIcon.textContent = theme.icon;
    el.themeLabel.textContent = theme.label;
    el.themeColorMeta.setAttribute('content', theme.metaColor);
    state.settings.theme = theme.id;
    saveState();
  }

  function renderTopBar() {
    const name = (state.settings.childName || '宝贝').trim();
    el.boardTitle.textContent = `${name}的每日日程板`;

    el.soundIcon.textContent = state.settings.soundEnabled ? '🔔' : '🔕';
    el.soundLabel.textContent = state.settings.soundEnabled ? '提醒开' : '已静音';
  }

  // ---------- 核心时钟 & 焦点任务渲染 ----------

  function getActiveOrNextTask(sortedTasks, doneSet, nowMin) {
    // 1. 优先找正在时间段内且未完成的任务
    const ongoingUndone = sortedTasks.find(t => {
      const s = timeToMinutes(t.start);
      const e = timeToMinutes(t.end);
      return nowMin >= s && nowMin < e && !doneSet.has(t.id);
    });
    if (ongoingUndone) return { task: ongoingUndone, mode: 'ongoing' };

    // 2. 找下一个即将开始的未完成任务
    const upcoming = sortedTasks.find(t => timeToMinutes(t.start) > nowMin && !doneSet.has(t.id));
    if (upcoming) return { task: upcoming, mode: 'upcoming' };

    // 3. 找还有未完成（已过时间）的任务
    const overdue = sortedTasks.find(t => !doneSet.has(t.id));
    if (overdue) return { task: overdue, mode: 'overdue' };

    // 4. 全部完成
    return { task: null, mode: 'all-done' };
  }

  function updateClockAndFocus() {
    const now = new Date();
    const todayKey = getTodayKey(now);

    // 跨午夜自动切换到新的一天
    if (todayKey !== currentDateKey) {
      currentDateKey = todayKey;
      celebratedToday = false;
      ensureTodayRecord();
      renderAll();
      return;
    }

    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    el.clockTime.textContent = `${hh}:${mm}`;
    el.clockSeconds.textContent = `${ss} 秒`;

    const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
    el.dateDisplay.textContent = `${now.getMonth() + 1}月${now.getDate()}日 · ${weekdays[now.getDay()]}`;

    const hour = now.getHours();
    let period = '晚上好';
    if (hour >= 5 && hour < 9) period = '早上好';
    else if (hour >= 9 && hour < 12) period = '上午好';
    else if (hour >= 12 && hour < 14) period = '中午好';
    else if (hour >= 14 && hour < 18) period = '下午好';
    el.periodBadge.textContent = period;

    const record = ensureTodayRecord();
    const doneSet = new Set(record.doneIds);
    const sorted = getSortedTasks();
    const nowMin = getCurrentMinutes(now);

    // 检查是否正好到达某项未完成任务的开始时间（每分钟触发一次）
    const currentHHMM = `${hh}:${mm}`;
    const remindKey = `${todayKey}_${currentHHMM}`;
    if (now.getSeconds() === 0 && lastRemindedKey !== remindKey) {
      const startingTask = sorted.find(t => t.start === currentHHMM && !doneSet.has(t.id));
      if (startingTask) {
        lastRemindedKey = remindKey;
        showReminder(startingTask);
      }
    }

    renderFocusCard(sorted, doneSet, nowMin);
  }

  function renderFocusCard(sorted, doneSet, nowMin) {
    const { task, mode } = getActiveOrNextTask(sorted, doneSet, nowMin);

    if (mode === 'all-done') {
      el.focusTag.textContent = '今日达成';
      el.focusTimeRange.textContent = '全部完成';
      el.focusIcon.textContent = '🏆';
      el.focusTitle.textContent = '今天所有任务都完成啦！';
      el.focusNote.textContent = state.settings.rewardText || '好好休息，享受自由时间吧';
      el.focusProgressWrap.classList.add('hidden');
      el.focusCompleteBtn.disabled = true;
      el.focusCompleteLabel.textContent = '今日任务已全部打卡 ✓';
      el.focusCompleteBtn.dataset.taskId = '';
      el.nextHint.textContent = '今日自律满分';
      return;
    }

    el.focusCompleteBtn.disabled = false;
    el.focusCompleteBtn.dataset.taskId = task.id;
    el.focusTimeRange.textContent = `${task.start} - ${task.end}`;
    el.focusIcon.textContent = task.icon;
    el.focusTitle.textContent = task.title;
    el.focusNote.textContent = task.note || `完成后可获得 ${task.stars} 颗小星星`;
    el.focusCompleteLabel.textContent = `完成这项任务 (+${task.stars} ★)`;

    const sMin = timeToMinutes(task.start);
    const eMin = timeToMinutes(task.end);

    if (mode === 'ongoing') {
      el.focusTag.textContent = '正在进行';
      el.focusProgressWrap.classList.remove('hidden');
      const total = Math.max(1, eMin - sMin);
      const elapsed = Math.min(total, Math.max(0, nowMin - sMin));
      const pct = Math.round((elapsed / total) * 100);
      const leftMin = Math.max(1, Math.ceil(eMin - nowMin));
      el.focusProgressFill.style.width = `${pct}%`;
      el.focusProgressText.textContent = `还剩 ${leftMin} 分钟`;
      el.nextHint.textContent = `专注当前：${task.title}`;
    } else if (mode === 'upcoming') {
      el.focusTag.textContent = '下一项预告';
      el.focusProgressWrap.classList.add('hidden');
      const waitMin = Math.max(1, Math.ceil(sMin - nowMin));
      const waitText = waitMin >= 60 ? `${Math.floor(waitMin / 60)} 小时 ${waitMin % 60} 分钟后开始` : `${waitMin} 分钟后开始`;
      el.nextHint.textContent = waitText;
    } else {
      el.focusTag.textContent = '待补打卡';
      el.focusProgressWrap.classList.add('hidden');
      el.nextHint.textContent = '完成后别忘了点一下打卡哦';
    }
  }

  function showReminder(task) {
    el.reminderEmoji.textContent = task.icon;
    el.reminderTitle.textContent = `到时间啦：${task.title}`;
    el.reminderSub.textContent = task.note || `${task.start} - ${task.end}，准备开始吧`;
    el.reminderBanner.classList.remove('hidden');
    playChime('remind');
    speakText(`现在是${task.start}，该${task.title}啦`);
  }

  // ---------- 进度、星星、徽章与时间轴渲染 ----------

  function renderRewards() {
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
      .map(
        b => `<span class="mini-badge ${b.earned ? 'earned' : ''}">${b.icon} ${b.label}</span>`
      )
      .join('');
  }

  function renderTimeline() {
    const record = ensureTodayRecord();
    const doneSet = new Set(record.doneIds);
    const sorted = getSortedTasks();
    const nowMin = getCurrentMinutes();

    const filtered = sorted.filter(t => {
      const isDone = doneSet.has(t.id);
      if (currentFilter === 'todo') return !isDone;
      if (currentFilter === 'done') return isDone;
      return true;
    });

    if (!filtered.length) {
      el.timelineList.innerHTML = `<div class="empty-state">${
        currentFilter === 'todo'
          ? '太棒了，待完成任务都清空啦！🎉'
          : currentFilter === 'done'
          ? '还没有完成的任务，从第一项开始吧 🌱'
          : '暂无日程任务，请点击右上角「家长模式」添加'
      }</div>`;
      return;
    }

    el.timelineList.innerHTML = filtered
      .map(t => {
        const isDone = doneSet.has(t.id);
        const sMin = timeToMinutes(t.start);
        const eMin = timeToMinutes(t.end);
        const isCurrent = !isDone && nowMin >= sMin && nowMin < eMin;

        return `
          <article class="task-card ${isDone ? 'is-done' : ''} ${isCurrent ? 'is-current' : ''}" data-id="${t.id}">
            <div class="task-time-col">
              <div class="task-start-time">${t.start}</div>
              <div class="task-end-time">至 ${t.end}</div>
            </div>
            <div class="task-emoji" aria-hidden="true">${t.icon}</div>
            <div class="task-info">
              <div class="task-title-row">
                <h3 class="task-title">${escapeHtml(t.title)}</h3>
                ${isCurrent ? '<span class="task-now-pill">正在进行</span>' : ''}
              </div>
              <div class="task-meta-row">
                <span class="task-star-tag">+${t.stars} ★</span>
                ${t.note ? `<span>${escapeHtml(t.note)}</span>` : ''}
              </div>
            </div>
            <button
              class="task-check-btn"
              type="button"
              data-toggle-id="${t.id}"
              aria-label="${isDone ? '已完成' : '标记完成'} ${escapeHtml(t.title)}"
            >✓</button>
          </article>
        `;
      })
      .join('');
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(msg) {
    el.celebrationText.textContent = msg;
    el.celebrationToast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.celebrationToast.classList.add('hidden');
    }, 2600);
  }

  function toggleTaskDone(taskId) {
    const task = state.tasks.find(t => t.id === taskId);
    if (!task) return;
    const record = ensureTodayRecord();
    const idx = record.doneIds.indexOf(taskId);

    if (idx >= 0) {
      // 取消打卡：如果开启了防误触锁定，需家长输密码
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

    // 标记完成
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
    renderRewards();
    renderTimeline();
    updateClockAndFocus();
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
    el.pinDots.forEach((dot, i) => {
      dot.classList.toggle('filled', i < pinBuffer.length);
    });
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

  function resetTaskForm() {
    el.editTaskId.value = '';
    el.taskStart.value = '16:00';
    el.taskEnd.value = '16:30';
    el.taskIcon.value = '📖';
    el.taskStars.value = '2';
    el.taskTitle.value = '';
    el.taskNote.value = '';
    el.saveTaskBtn.textContent = '+ 添加任务';
    el.cancelEditBtn.classList.add('hidden');
  }

  function renderAdminTaskList() {
    const sorted = getSortedTasks();
    el.adminTaskList.innerHTML = sorted
      .map(
        t => `
        <div class="admin-task-item">
          <div class="admin-task-left">
            <span class="admin-task-time">${t.start}-${t.end}</span>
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
    el.settingLockDone.checked = Boolean(state.settings.lockDone);
    el.settingVoice.checked = Boolean(state.settings.voiceEnabled);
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

    const fullDays = days.filter(d => d.full).length;
    const avgRate = Math.round(days.reduce((s, d) => s + d.pct, 0) / days.length);

    el.statFullDays.textContent = `${fullDays} 天`;
    el.statAvgRate.textContent = `${avgRate}%`;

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
    const next = THEMES[(idx + 1) % THEMES.length];
    applyTheme(next.id);
  });

  el.soundBtn.addEventListener('click', () => {
    state.settings.soundEnabled = !state.settings.soundEnabled;
    saveState();
    renderTopBar();
    if (state.settings.soundEnabled) playChime('check');
  });

  el.kioskGuideBtn.addEventListener('click', () => {
    el.kioskModal.classList.remove('hidden');
  });

  el.closeKioskBtn.addEventListener('click', () => el.kioskModal.classList.add('hidden'));
  el.okKioskBtn.addEventListener('click', () => el.kioskModal.classList.add('hidden'));

  el.parentBtn.addEventListener('click', () => {
    openPinModal('输入家长密码', openParentModal);
  });

  el.dismissReminderBtn.addEventListener('click', () => {
    el.reminderBanner.classList.add('hidden');
  });

  el.focusCompleteBtn.addEventListener('click', () => {
    const id = el.focusCompleteBtn.dataset.taskId;
    if (id) toggleTaskDone(id);
  });

  el.timelineList.addEventListener('click', e => {
    const btn = e.target.closest('[data-toggle-id]');
    if (!btn) return;
    toggleTaskDone(btn.dataset.toggleId);
  });

  el.filterPills.forEach(pill => {
    pill.addEventListener('click', () => {
      el.filterPills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      currentFilter = pill.dataset.filter;
      renderTimeline();
    });
  });

  el.closeAllDoneBtn.addEventListener('click', () => {
    el.allDoneModal.classList.add('hidden');
  });

  el.closePinBtn.addEventListener('click', closePinModal);
  el.pinPad.addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.num !== undefined) {
      handlePinInput(btn.dataset.num);
    } else if (btn.dataset.action === 'clear') {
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
    if (!title) return;
    const start = el.taskStart.value;
    const end = el.taskEnd.value;
    const icon = el.taskIcon.value;
    const stars = Number(el.taskStars.value) || 2;
    const note = el.taskNote.value.trim();
    const editId = el.editTaskId.value;

    if (editId) {
      const target = state.tasks.find(t => t.id === editId);
      if (target) {
        Object.assign(target, { start, end, icon, stars, title, note });
      }
    } else {
      state.tasks.push({
        id: 't_' + Date.now(),
        start,
        end,
        icon,
        stars,
        title,
        note
      });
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
      el.taskStart.value = t.start;
      el.taskEnd.value = t.end;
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
    showToast('已恢复推荐日程模板');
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
    state.settings.lockDone = el.settingLockDone.checked;
    state.settings.voiceEnabled = el.settingVoice.checked;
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

  // ---------- 初始化与 PWA Service Worker 注册 ----------

  function init() {
    ensureTodayRecord();
    applyTheme(state.settings.theme);
    renderAll();
    requestWakeLock();
    updateSyncStatusUI();

    if (syncConfig.gistId) {
      pullFromCloud(true);
    }

    setInterval(updateClockAndFocus, 1000);
    setInterval(() => {
      if (syncConfig.gistId && document.visibilityState === 'visible' && el.parentModal.classList.contains('hidden')) {
        pullFromCloud(true);
      }
    }, 30000);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && syncConfig.gistId) {
        pullFromCloud(true);
      }
    });

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
      });
    }
  }

  init();
})();
