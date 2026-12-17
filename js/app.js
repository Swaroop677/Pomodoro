/**
 * Pomofocus — Pomodoro Timer & Task Tracker
 * Modular vanilla JavaScript (Storage, Audio/Notifications, Timer, Tasks, UI)
 */
(() => {
  'use strict';

  /* ========================================================================
     1. Storage Module
     ======================================================================== */
  const STORAGE_KEYS = {
    TASKS: 'pomofocus_tasks_v1',
    ACTIVE_TASK_ID: 'pomofocus_active_task_v1',
    SETTINGS: 'pomofocus_settings_v1',
    STATS: 'pomofocus_stats_v1',
    THEME: 'pomofocus_theme_v1',
  };

  const ACCENT_COLORS = ['coral', 'orange', 'green', 'blue', 'purple'];

  const DEFAULT_SETTINGS = {
    focus: 25,
    shortBreak: 5,
    longBreak: 15,
    dailyGoal: 8,
    accentColor: 'coral',
    soundEnabled: true,
    notificationsEnabled: false,
  };

  const getTodayKey = () => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const Storage = {
    get(key, fallback) {
      try {
        const raw = window.localStorage.getItem(key);
        if (raw === null) return fallback;
        return JSON.parse(raw);
      } catch (err) {
        console.warn(`Failed to read "${key}" from localStorage:`, err);
        return fallback;
      }
    },

    set(key, value) {
      try {
        window.localStorage.setItem(key, JSON.stringify(value));
      } catch (err) {
        console.warn(`Failed to write "${key}" to localStorage:`, err);
      }
    },

    remove(key) {
      try {
        window.localStorage.removeItem(key);
      } catch (err) {
        console.warn(`Failed to remove "${key}" from localStorage:`, err);
      }
    },
  };

  /* ========================================================================
     2. Audio & Browser Notifications
     ======================================================================== */
  const Notifier = {
    playChime() {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;

        const ctx = new AudioCtx();
        const now = ctx.currentTime;

        // Soft two-note chime (C5 -> G5)
        const notes = [523.25, 783.99];
        notes.forEach((freq, index) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();

          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + index * 0.16);

          gain.gain.setValueAtTime(0.0001, now + index * 0.16);
          gain.gain.exponentialRampToValueAtTime(0.14, now + index * 0.16 + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + index * 0.16 + 0.65);

          osc.connect(gain);
          gain.connect(ctx.destination);

          osc.start(now + index * 0.16);
          osc.stop(now + index * 0.16 + 0.7);
        });
      } catch (err) {
        console.warn('Unable to play chime:', err);
      }
    },

    async requestPermission() {
      try {
        if (typeof Notification === 'undefined') return false;
        if (Notification.permission === 'granted') return true;
        if (Notification.permission === 'denied') return false;
        const result = await Notification.requestPermission();
        return result === 'granted';
      } catch (err) {
        console.warn('Notification permission check failed:', err);
        return false;
      }
    },

    send(title, body) {
      try {
        if (typeof Notification === 'undefined') return;
        if (Notification.permission === 'granted') {
          new Notification(title, { body });
        }
      } catch (err) {
        console.warn('Unable to send notification:', err);
      }
    },
  };

  /* ========================================================================
     3. Application State
     ======================================================================== */
  const MODE_META = {
    focus: {
      label: 'Focus',
      settingKey: 'focus',
      maxMinutes: 120,
      presets: [15, 25, 45, 60],
    },
    'short-break': {
      label: 'Short Break',
      settingKey: 'shortBreak',
      maxMinutes: 60,
      presets: [3, 5, 10, 15],
    },
    'long-break': {
      label: 'Long Break',
      settingKey: 'longBreak',
      maxMinutes: 90,
      presets: [10, 15, 20, 30],
    },
  };

  const SESSIONS_BEFORE_LONG_BREAK = 4;

  const state = {
    settings: { ...DEFAULT_SETTINGS, ...Storage.get(STORAGE_KEYS.SETTINGS, {}) },
    tasks: Storage.get(STORAGE_KEYS.TASKS, []),
    activeTaskId: Storage.get(STORAGE_KEYS.ACTIVE_TASK_ID, null),
    filter: 'all',
    stats: loadTodayStats(),
    theme: Storage.get(STORAGE_KEYS.THEME, null),
    timer: {
      mode: 'focus',
      isRunning: false,
      totalMs: 25 * 60 * 1000,
      remainingMs: 25 * 60 * 1000,
      endTimestamp: null,
      intervalId: null,
      focusSessionsInCycle: 0,
    },
  };

  function loadTodayStats() {
    const today = getTodayKey();
    const saved = Storage.get(STORAGE_KEYS.STATS, null);
    if (saved && saved.date === today) {
      return {
        date: today,
        pomodoros: Number(saved.pomodoros) || 0,
        focusMinutes: Number(saved.focusMinutes) || 0,
      };
    }
    return { date: today, pomodoros: 0, focusMinutes: 0 };
  }

  function ensureStatsDate() {
    const today = getTodayKey();
    if (state.stats.date !== today) {
      state.stats = { date: today, pomodoros: 0, focusMinutes: 0 };
      Storage.set(STORAGE_KEYS.STATS, state.stats);
    }
  }

  /* ========================================================================
     4. DOM References
     ======================================================================== */
  const els = {
    html: document.documentElement,
    modeTabs: document.querySelectorAll('.mode-tab'),
    timerDisplay: document.getElementById('timer-display'),
    timerModeLabel: document.getElementById('timer-mode-label'),
    sessionCycleLabel: document.getElementById('session-cycle-label'),
    timerSrStatus: document.getElementById('timer-sr-status'),
    progressCircle: document.getElementById('timer-progress-circle'),
    startPauseBtn: document.getElementById('start-pause-btn'),
    startPauseLabel: document.getElementById('start-pause-label'),
    playIcon: document.getElementById('play-icon'),
    pauseIcon: document.getElementById('pause-icon'),
    resetBtn: document.getElementById('reset-btn'),
    skipBtn: document.getElementById('skip-btn'),
    durationDecBtn: document.getElementById('duration-dec-btn'),
    durationIncBtn: document.getElementById('duration-inc-btn'),
    quickDurationInput: document.getElementById('quick-duration-input'),
    durationPresets: document.getElementById('duration-presets'),
    currentFocusTitle: document.getElementById('current-focus-title'),

    // Tasks & Stats
    taskForm: document.getElementById('task-form'),
    taskInput: document.getElementById('task-input'),
    taskEstInput: document.getElementById('task-est-input'),
    taskList: document.getElementById('task-list'),
    tasksEmpty: document.getElementById('tasks-empty'),
    emptyStateMessage: document.getElementById('empty-state-message'),
    filterBtns: document.querySelectorAll('.filter-btn'),
    clearCompletedBtn: document.getElementById('clear-completed-btn'),
    taskCountBadge: document.getElementById('task-count-badge'),
    statPomodoros: document.getElementById('stat-pomodoros'),
    statTasks: document.getElementById('stat-tasks'),
    statFocusTime: document.getElementById('stat-focus-time'),
    goalProgressbar: document.getElementById('goal-progressbar'),
    goalProgressFill: document.getElementById('goal-progress-fill'),
    goalCaption: document.getElementById('goal-caption'),
    goalReachedBadge: document.getElementById('goal-reached-badge'),

    // Theme & Settings Modal
    themeToggleBtn: document.getElementById('theme-toggle-btn'),
    settingsToggleBtn: document.getElementById('settings-toggle-btn'),
    settingsBackdrop: document.getElementById('settings-backdrop'),
    settingsCloseBtn: document.getElementById('settings-close-btn'),
    settingsForm: document.getElementById('settings-form'),
    settingFocus: document.getElementById('setting-focus'),
    settingShortBreak: document.getElementById('setting-short-break'),
    settingLongBreak: document.getElementById('setting-long-break'),
    settingDailyGoal: document.getElementById('setting-daily-goal'),
    accentSwatches: document.querySelectorAll('.accent-swatch'),
    settingSound: document.getElementById('setting-sound'),
    settingNotifications: document.getElementById('setting-notifications'),
    settingsResetDefaults: document.getElementById('settings-reset-defaults'),
  };

  // Ring geometry
  const RING_RADIUS = 106;
  const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
  els.progressCircle.style.strokeDasharray = `${RING_CIRCUMFERENCE}`;
  els.progressCircle.style.strokeDashoffset = '0';

  /* ========================================================================
     5. Timer Module (Timestamp-accurate)
     ======================================================================== */
  const Timer = {
    getDurationMs(mode) {
      const key = MODE_META[mode].settingKey;
      const minutes = Math.max(1, Number(state.settings[key]) || DEFAULT_SETTINGS[key]);
      return minutes * 60 * 1000;
    },

    setMode(mode, { announce = false } = {}) {
      this.pause({ silent: true });
      state.timer.mode = mode;
      state.timer.totalMs = this.getDurationMs(mode);
      state.timer.remainingMs = state.timer.totalMs;
      els.html.setAttribute('data-mode', mode);
      UI.renderTimer();
      UI.renderModeTabs();
      UI.renderQuickDuration();
      if (announce) {
        UI.announce(`${MODE_META[mode].label} mode selected.`);
      }
    },

    setActiveDuration(minutes) {
      const mode = state.timer.mode;
      const meta = MODE_META[mode];
      const clamped = Math.min(meta.maxMinutes, Math.max(1, Math.round(Number(minutes) || 1)));

      state.settings[meta.settingKey] = clamped;
      Storage.set(STORAGE_KEYS.SETTINGS, state.settings);

      this.pause({ silent: true });
      state.timer.totalMs = clamped * 60 * 1000;
      state.timer.remainingMs = state.timer.totalMs;
      UI.renderTimer();
      UI.renderQuickDuration();
      UI.announce(`${meta.label} duration set to ${clamped} minutes.`);
    },

    start() {
      if (state.timer.isRunning) return;
      if (state.timer.remainingMs <= 0) {
        state.timer.remainingMs = state.timer.totalMs;
      }

      state.timer.isRunning = true;
      state.timer.endTimestamp = Date.now() + state.timer.remainingMs;

      state.timer.intervalId = window.setInterval(() => {
        this.tick();
      }, 200);

      UI.renderTimerControls();
      UI.announce(`${MODE_META[state.timer.mode].label} timer started.`);
    },

    pause({ silent = false } = {}) {
      if (!state.timer.isRunning) return;
      state.timer.remainingMs = Math.max(0, state.timer.endTimestamp - Date.now());
      state.timer.isRunning = false;
      state.timer.endTimestamp = null;

      if (state.timer.intervalId !== null) {
        window.clearInterval(state.timer.intervalId);
        state.timer.intervalId = null;
      }

      UI.renderTimer();
      UI.renderTimerControls();
      if (!silent) {
        UI.announce('Timer paused.');
      }
    },

    toggle() {
      if (state.timer.isRunning) {
        this.pause();
      } else {
        this.start();
      }
    },

    reset() {
      this.pause({ silent: true });
      state.timer.totalMs = this.getDurationMs(state.timer.mode);
      state.timer.remainingMs = state.timer.totalMs;
      UI.renderTimer();
      UI.announce('Timer reset.');
    },

    tick() {
      if (!state.timer.isRunning) return;
      const remaining = state.timer.endTimestamp - Date.now();

      if (remaining <= 0) {
        state.timer.remainingMs = 0;
        this.completeSession();
        return;
      }

      state.timer.remainingMs = remaining;
      UI.renderTimer();
    },

    completeSession() {
      this.pause({ silent: true });
      const completedMode = state.timer.mode;

      if (state.settings.soundEnabled) {
        Notifier.playChime();
      }

      let nextMode = 'focus';

      if (completedMode === 'focus') {
        ensureStatsDate();
        state.stats.pomodoros += 1;
        state.stats.focusMinutes += Math.max(1, Number(state.settings.focus) || 25);
        Storage.set(STORAGE_KEYS.STATS, state.stats);

        // Credit active task
        if (state.activeTaskId) {
          Tasks.incrementPomodoro(state.activeTaskId);
        }

        state.timer.focusSessionsInCycle += 1;
        if (state.timer.focusSessionsInCycle >= SESSIONS_BEFORE_LONG_BREAK) {
          nextMode = 'long-break';
        } else {
          nextMode = 'short-break';
        }

        if (state.settings.notificationsEnabled) {
          Notifier.send(
            'Focus session complete!',
            nextMode === 'long-break'
              ? 'Great work! Time for a long break.'
              : 'Nice job! Take a short break.'
          );
        }
      } else {
        if (completedMode === 'long-break') {
          state.timer.focusSessionsInCycle = 0;
        }
        nextMode = 'focus';

        if (state.settings.notificationsEnabled) {
          Notifier.send('Break is over', 'Ready to start your next focus session?');
        }
      }

      UI.renderStats();
      this.setMode(nextMode);
      UI.announce(`${MODE_META[completedMode].label} complete. Switched to ${MODE_META[nextMode].label}.`);
    },

    skip() {
      const current = state.timer.mode;
      let nextMode = 'focus';
      if (current === 'focus') {
        nextMode =
          state.timer.focusSessionsInCycle + 1 >= SESSIONS_BEFORE_LONG_BREAK
            ? 'long-break'
            : 'short-break';
      } else if (current === 'long-break') {
        state.timer.focusSessionsInCycle = 0;
      }
      this.setMode(nextMode, { announce: true });
    },
  };

  /* ========================================================================
     6. Tasks Module
     ======================================================================== */
  const Tasks = {
    generateId() {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        return window.crypto.randomUUID();
      }
      return `task_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    },

    save() {
      Storage.set(STORAGE_KEYS.TASKS, state.tasks);
      Storage.set(STORAGE_KEYS.ACTIVE_TASK_ID, state.activeTaskId);
    },

    add(title, estimatedPomodoros = 1) {
      const cleanTitle = title.trim();
      if (!cleanTitle) return;

      const est = Math.min(20, Math.max(1, parseInt(estimatedPomodoros, 10) || 1));
      const newTask = {
        id: this.generateId(),
        title: cleanTitle,
        completed: false,
        estimatedPomodoros: est,
        completedPomodoros: 0,
        createdAt: Date.now(),
      };

      state.tasks.unshift(newTask);

      // Automatically select as current focus if none is active
      if (!state.activeTaskId) {
        state.activeTaskId = newTask.id;
      }

      this.save();
      UI.renderTasks();
      UI.renderCurrentFocus();
      UI.renderStats();
    },

    toggleComplete(id) {
      const task = state.tasks.find((t) => t.id === id);
      if (!task) return;
      task.completed = !task.completed;
      this.save();
      UI.renderTasks();
      UI.renderCurrentFocus();
      UI.renderStats();
    },

    updateTitle(id, newTitle) {
      const clean = newTitle.trim();
      if (!clean) return;
      const task = state.tasks.find((t) => t.id === id);
      if (!task) return;
      task.title = clean;
      this.save();
      UI.renderTasks();
      UI.renderCurrentFocus();
    },

    remove(id) {
      state.tasks = state.tasks.filter((t) => t.id !== id);
      if (state.activeTaskId === id) {
        const nextActive = state.tasks.find((t) => !t.completed) || state.tasks[0] || null;
        state.activeTaskId = nextActive ? nextActive.id : null;
      }
      this.save();
      UI.renderTasks();
      UI.renderCurrentFocus();
      UI.renderStats();
    },

    setActive(id) {
      state.activeTaskId = state.activeTaskId === id ? null : id;
      this.save();
      UI.renderTasks();
      UI.renderCurrentFocus();
    },

    incrementPomodoro(id) {
      const task = state.tasks.find((t) => t.id === id);
      if (!task) return;
      task.completedPomodoros += 1;
      this.save();
      UI.renderTasks();
    },

    clearCompleted() {
      state.tasks = state.tasks.filter((t) => !t.completed);
      if (state.activeTaskId && !state.tasks.some((t) => t.id === state.activeTaskId)) {
        state.activeTaskId = state.tasks[0] ? state.tasks[0].id : null;
      }
      this.save();
      UI.renderTasks();
      UI.renderCurrentFocus();
      UI.renderStats();
    },

    setFilter(filter) {
      state.filter = filter;
      UI.renderTasks();
    },
  };

  /* ========================================================================
     7. UI Module
     ======================================================================== */
  const UI = {
    formatTime(ms) {
      const totalSeconds = Math.ceil(ms / 1000);
      const minutes = Math.floor(totalSeconds / 60);
      const seconds = totalSeconds % 60;
      return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    },

    formatDurationMinutes(totalMinutes) {
      if (totalMinutes < 60) return `${totalMinutes}m`;
      const hours = Math.floor(totalMinutes / 60);
      const mins = totalMinutes % 60;
      return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
    },

    announce(message) {
      els.timerSrStatus.textContent = message;
    },

    renderTimer() {
      const formatted = this.formatTime(state.timer.remainingMs);
      const modeLabel = MODE_META[state.timer.mode].label;

      els.timerDisplay.textContent = formatted;
      els.timerModeLabel.textContent = modeLabel;
      document.title = `${formatted} - ${modeLabel} | Pomofocus`;

      const currentSession = Math.min(
        SESSIONS_BEFORE_LONG_BREAK,
        state.timer.focusSessionsInCycle + (state.timer.mode === 'focus' ? 1 : 0)
      );
      els.sessionCycleLabel.textContent = `Session ${Math.max(1, currentSession)} of ${SESSIONS_BEFORE_LONG_BREAK}`;

      // Update SVG progress ring
      const ratio =
        state.timer.totalMs > 0 ? state.timer.remainingMs / state.timer.totalMs : 0;
      const offset = RING_CIRCUMFERENCE * (1 - Math.max(0, Math.min(1, ratio)));
      els.progressCircle.style.strokeDashoffset = `${offset}`;
    },

    renderTimerControls() {
      const running = state.timer.isRunning;
      els.startPauseLabel.textContent = running ? 'Pause' : 'Start';
      els.startPauseBtn.setAttribute(
        'aria-label',
        running ? 'Pause timer (Space)' : 'Start timer (Space)'
      );
      els.playIcon.classList.toggle('hidden', running);
      els.pauseIcon.classList.toggle('hidden', !running);
    },

    renderModeTabs() {
      els.modeTabs.forEach((tab) => {
        const active = tab.dataset.mode === state.timer.mode;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-selected', String(active));
      });
    },

    renderQuickDuration() {
      const meta = MODE_META[state.timer.mode];
      const currentMinutes = Math.max(1, Number(state.settings[meta.settingKey]) || DEFAULT_SETTINGS[meta.settingKey]);

      els.quickDurationInput.max = String(meta.maxMinutes);
      els.quickDurationInput.value = String(currentMinutes);
      els.durationDecBtn.disabled = currentMinutes <= 1;
      els.durationIncBtn.disabled = currentMinutes >= meta.maxMinutes;

      els.durationPresets.textContent = '';
      meta.presets.forEach((presetMinutes) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'preset-chip';
        if (presetMinutes === currentMinutes) {
          btn.classList.add('is-active');
        }
        btn.textContent = `${presetMinutes}m`;
        btn.setAttribute('aria-label', `Set ${meta.label} duration to ${presetMinutes} minutes`);
        btn.addEventListener('click', () => Timer.setActiveDuration(presetMinutes));
        els.durationPresets.appendChild(btn);
      });
    },

    renderCurrentFocus() {
      const activeTask = state.tasks.find((t) => t.id === state.activeTaskId);
      if (activeTask) {
        els.currentFocusTitle.textContent = activeTask.title;
        els.currentFocusTitle.classList.remove('is-empty');
      } else {
        els.currentFocusTitle.textContent = 'Select a task to focus on';
        els.currentFocusTitle.classList.add('is-empty');
      }
    },

    renderStats() {
      ensureStatsDate();
      const completedTasksCount = state.tasks.filter((t) => t.completed).length;
      const pomodorosToday = state.stats.pomodoros;
      const dailyGoal = Math.min(24, Math.max(1, Number(state.settings.dailyGoal) || DEFAULT_SETTINGS.dailyGoal));
      const pct = Math.min(100, Math.round((pomodorosToday / dailyGoal) * 100));

      els.statPomodoros.textContent = String(pomodorosToday);
      els.statTasks.textContent = String(completedTasksCount);
      els.statFocusTime.textContent = this.formatDurationMinutes(state.stats.focusMinutes);

      els.goalProgressbar.setAttribute('aria-valuemax', String(dailyGoal));
      els.goalProgressbar.setAttribute('aria-valuenow', String(pomodorosToday));
      els.goalProgressFill.style.width = `${pct}%`;
      els.goalCaption.textContent = `${pomodorosToday} / ${dailyGoal} pomodoros today`;
      els.goalReachedBadge.classList.toggle('hidden', pomodorosToday < dailyGoal);
    },

    renderTasks() {
      // Update filter buttons
      els.filterBtns.forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.filter === state.filter);
      });

      const hasCompleted = state.tasks.some((t) => t.completed);
      els.clearCompletedBtn.disabled = !hasCompleted;

      const filtered = state.tasks.filter((task) => {
        if (state.filter === 'active') return !task.completed;
        if (state.filter === 'completed') return task.completed;
        return true;
      });

      const activeCount = state.tasks.filter((t) => !t.completed).length;
      els.taskCountBadge.textContent = `${activeCount} remaining`;

      // Clear and rebuild list safely using textContent
      els.taskList.textContent = '';

      if (filtered.length === 0) {
        els.tasksEmpty.classList.remove('hidden');
        if (state.tasks.length === 0) {
          els.emptyStateMessage.textContent = 'No tasks yet. Add one above to get started!';
        } else if (state.filter === 'active') {
          els.emptyStateMessage.textContent = 'All tasks are completed. Nice work!';
        } else {
          els.emptyStateMessage.textContent = 'No completed tasks yet.';
        }
        return;
      }

      els.tasksEmpty.classList.add('hidden');

      filtered.forEach((task) => {
        const li = document.createElement('li');
        li.className = 'task-item';
        if (task.completed) li.classList.add('is-completed');
        if (task.id === state.activeTaskId) li.classList.add('is-active-focus');

        // Checkbox
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'task-checkbox';
        checkbox.checked = task.completed;
        checkbox.setAttribute('aria-label', `Mark "${task.title}" as ${task.completed ? 'incomplete' : 'complete'}`);
        checkbox.addEventListener('change', () => Tasks.toggleComplete(task.id));

        // Title container (double-click to edit)
        const content = document.createElement('div');
        content.className = 'task-content';

        const titleSpan = document.createElement('span');
        titleSpan.className = 'task-title-text';
        titleSpan.textContent = task.title;
        titleSpan.title = 'Double-click to edit';
        titleSpan.addEventListener('dblclick', () => this.startInlineEdit(content, task));
        content.appendChild(titleSpan);

        // Meta & actions
        const meta = document.createElement('div');
        meta.className = 'task-meta';

        const pomoBadge = document.createElement('span');
        pomoBadge.className = 'task-pomo-badge';
        pomoBadge.textContent = `${task.completedPomodoros}/${task.estimatedPomodoros}`;
        pomoBadge.title = `${task.completedPomodoros} completed of ${task.estimatedPomodoros} estimated pomodoros`;

        const focusBtn = document.createElement('button');
        focusBtn.type = 'button';
        focusBtn.className = 'task-action-btn';
        if (task.id === state.activeTaskId) focusBtn.classList.add('is-focused');
        focusBtn.setAttribute(
          'aria-label',
          task.id === state.activeTaskId
            ? `Unselect "${task.title}" as current focus`
            : `Set "${task.title}" as current focus`
        );
        focusBtn.title = task.id === state.activeTaskId ? 'Current focus' : 'Set as current focus';
        focusBtn.innerHTML =
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>';
        focusBtn.addEventListener('click', () => Tasks.setActive(task.id));

        const deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.className = 'task-action-btn is-delete';
        deleteBtn.setAttribute('aria-label', `Delete "${task.title}"`);
        deleteBtn.title = 'Delete task';
        deleteBtn.innerHTML =
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>';
        deleteBtn.addEventListener('click', () => Tasks.remove(task.id));

        meta.appendChild(pomoBadge);
        meta.appendChild(focusBtn);
        meta.appendChild(deleteBtn);

        li.appendChild(checkbox);
        li.appendChild(content);
        li.appendChild(meta);
        els.taskList.appendChild(li);
      });
    },

    startInlineEdit(container, task) {
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'task-edit-input';
      input.value = task.title;
      input.maxLength = 140;
      input.setAttribute('aria-label', 'Edit task title');

      container.textContent = '';
      container.appendChild(input);
      input.focus();
      input.select();

      let committed = false;
      const commit = () => {
        if (committed) return;
        committed = true;
        const val = input.value.trim();
        if (val && val !== task.title) {
          Tasks.updateTitle(task.id, val);
        } else {
          this.renderTasks();
        }
      };

      input.addEventListener('blur', commit);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
        } else if (e.key === 'Escape') {
          committed = true;
          this.renderTasks();
        }
      });
    },

    applyTheme(theme) {
      if (theme === 'light' || theme === 'dark') {
        els.html.setAttribute('data-theme', theme);
      } else {
        els.html.removeAttribute('data-theme');
      }

      const isDark =
        theme === 'dark' ||
        (!theme &&
          window.matchMedia &&
          window.matchMedia('(prefers-color-scheme: dark)').matches);

      els.themeToggleBtn.setAttribute('aria-pressed', String(isDark));
    },

    toggleTheme() {
      const currentlyDark =
        els.html.getAttribute('data-theme') === 'dark' ||
        (!els.html.getAttribute('data-theme') &&
          window.matchMedia &&
          window.matchMedia('(prefers-color-scheme: dark)').matches);

      const nextTheme = currentlyDark ? 'light' : 'dark';
      state.theme = nextTheme;
      Storage.set(STORAGE_KEYS.THEME, nextTheme);
      this.applyTheme(nextTheme);
    },

    applyAccent(color) {
      const valid = ACCENT_COLORS.includes(color) ? color : DEFAULT_SETTINGS.accentColor;
      els.html.setAttribute('data-accent', valid);
      els.accentSwatches.forEach((swatch) => {
        swatch.checked = swatch.value === valid;
      });
    },

    openSettings() {
      els.settingFocus.value = state.settings.focus;
      els.settingShortBreak.value = state.settings.shortBreak;
      els.settingLongBreak.value = state.settings.longBreak;
      els.settingDailyGoal.value = Math.min(24, Math.max(1, Number(state.settings.dailyGoal) || DEFAULT_SETTINGS.dailyGoal));
      this.applyAccent(state.settings.accentColor);
      els.settingSound.checked = Boolean(state.settings.soundEnabled);
      els.settingNotifications.checked = Boolean(state.settings.notificationsEnabled);

      els.settingsBackdrop.classList.remove('hidden');
      els.settingsBackdrop.setAttribute('aria-hidden', 'false');
      els.settingsToggleBtn.setAttribute('aria-expanded', 'true');
      els.settingFocus.focus();
    },

    closeSettings() {
      els.settingsBackdrop.classList.add('hidden');
      els.settingsBackdrop.setAttribute('aria-hidden', 'true');
      els.settingsToggleBtn.setAttribute('aria-expanded', 'false');
      els.settingsToggleBtn.focus();
    },
  };

  /* ========================================================================
     8. Event Listeners & Initialization
     ======================================================================== */
  function bindEvents() {
    // Mode tabs
    els.modeTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        Timer.setMode(tab.dataset.mode, { announce: true });
      });
    });

    // Timer controls
    els.startPauseBtn.addEventListener('click', () => Timer.toggle());
    els.resetBtn.addEventListener('click', () => Timer.reset());
    els.skipBtn.addEventListener('click', () => Timer.skip());

    // Quick duration controls
    els.durationDecBtn.addEventListener('click', () => {
      const key = MODE_META[state.timer.mode].settingKey;
      Timer.setActiveDuration((Number(state.settings[key]) || 1) - 1);
    });

    els.durationIncBtn.addEventListener('click', () => {
      const key = MODE_META[state.timer.mode].settingKey;
      Timer.setActiveDuration((Number(state.settings[key]) || 1) + 1);
    });

    els.quickDurationInput.addEventListener('change', () => {
      Timer.setActiveDuration(els.quickDurationInput.value);
    });

    els.quickDurationInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        Timer.setActiveDuration(els.quickDurationInput.value);
        els.quickDurationInput.blur();
      }
    });

    // Task form
    els.taskForm.addEventListener('submit', (e) => {
      e.preventDefault();
      Tasks.add(els.taskInput.value, els.taskEstInput.value);
      els.taskInput.value = '';
      els.taskEstInput.value = '1';
      els.taskInput.focus();
    });

    // Filters & clear completed
    els.filterBtns.forEach((btn) => {
      btn.addEventListener('click', () => Tasks.setFilter(btn.dataset.filter));
    });

    els.clearCompletedBtn.addEventListener('click', () => Tasks.clearCompleted());

    // Theme toggle
    els.themeToggleBtn.addEventListener('click', () => UI.toggleTheme());

    // Settings modal
    els.settingsToggleBtn.addEventListener('click', () => UI.openSettings());
    els.settingsCloseBtn.addEventListener('click', () => UI.closeSettings());
    els.settingsBackdrop.addEventListener('click', (e) => {
      if (e.target === els.settingsBackdrop) {
        UI.closeSettings();
      }
    });

    els.accentSwatches.forEach((swatch) => {
      swatch.addEventListener('change', () => {
        if (!swatch.checked) return;
        const chosen = ACCENT_COLORS.includes(swatch.value)
          ? swatch.value
          : DEFAULT_SETTINGS.accentColor;
        state.settings.accentColor = chosen;
        Storage.set(STORAGE_KEYS.SETTINGS, state.settings);
        UI.applyAccent(chosen);
        UI.announce(`Accent color set to ${chosen}.`);
      });
    });

    els.settingsResetDefaults.addEventListener('click', () => {
      els.settingFocus.value = DEFAULT_SETTINGS.focus;
      els.settingShortBreak.value = DEFAULT_SETTINGS.shortBreak;
      els.settingLongBreak.value = DEFAULT_SETTINGS.longBreak;
      els.settingDailyGoal.value = DEFAULT_SETTINGS.dailyGoal;
      state.settings.accentColor = DEFAULT_SETTINGS.accentColor;
      Storage.set(STORAGE_KEYS.SETTINGS, state.settings);
      UI.applyAccent(DEFAULT_SETTINGS.accentColor);
      els.settingSound.checked = DEFAULT_SETTINGS.soundEnabled;
      els.settingNotifications.checked = DEFAULT_SETTINGS.notificationsEnabled;
    });

    els.settingsForm.addEventListener('submit', async (e) => {
      e.preventDefault();

      const focus = Math.min(120, Math.max(1, parseInt(els.settingFocus.value, 10) || 25));
      const shortBreak = Math.min(60, Math.max(1, parseInt(els.settingShortBreak.value, 10) || 5));
      const longBreak = Math.min(90, Math.max(1, parseInt(els.settingLongBreak.value, 10) || 15));
      const dailyGoal = Math.min(24, Math.max(1, parseInt(els.settingDailyGoal.value, 10) || 8));
      const selectedSwatch = document.querySelector('.accent-swatch:checked');
      const accentColor =
        selectedSwatch && ACCENT_COLORS.includes(selectedSwatch.value)
          ? selectedSwatch.value
          : state.settings.accentColor;
      const soundEnabled = els.settingSound.checked;
      let notificationsEnabled = els.settingNotifications.checked;

      if (notificationsEnabled) {
        notificationsEnabled = await Notifier.requestPermission();
      }

      state.settings = {
        focus,
        shortBreak,
        longBreak,
        dailyGoal,
        accentColor,
        soundEnabled,
        notificationsEnabled,
      };
      Storage.set(STORAGE_KEYS.SETTINGS, state.settings);

      // Update current timer duration if not currently running
      if (!state.timer.isRunning) {
        state.timer.totalMs = Timer.getDurationMs(state.timer.mode);
        state.timer.remainingMs = state.timer.totalMs;
        UI.renderTimer();
      }
      UI.renderQuickDuration();
      UI.renderStats();

      UI.closeSettings();
      UI.announce('Settings saved.');
    });

    // Global keyboard shortcuts (Space = start/pause, R = reset, Escape = close modal)
    document.addEventListener('keydown', (e) => {
      const target = e.target;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (e.key === 'Escape' && !els.settingsBackdrop.classList.contains('hidden')) {
        UI.closeSettings();
        return;
      }

      if (isTyping) return;
      if (!els.settingsBackdrop.classList.contains('hidden')) return;

      if (e.code === 'Space') {
        e.preventDefault();
        Timer.toggle();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        Timer.reset();
      }
    });
  }

  function init() {
    UI.applyTheme(state.theme);
    UI.applyAccent(state.settings.accentColor);
    Timer.setMode('focus');
    UI.renderTimerControls();
    UI.renderTasks();
    UI.renderCurrentFocus();
    UI.renderStats();
    bindEvents();
  }

  init();
})();
