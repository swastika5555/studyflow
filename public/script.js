/* =====================================================
   StudyFlow - script.js
   Talks to the Express API at /api/tasks using fetch()
   ===================================================== */

// ===== Config =====
const API_URL = '/api/tasks';          // same server, so no full URL needed
const USER_NAME = 'Swastika';          // change this to your name
const RING_LENGTH = 339.29;            // circumference of the progress circle (2 * PI * 54)

// ===== App state =====
let tasks = [];                        // all tasks loaded from MongoDB
let pendingDeleteId = null;            // task waiting for delete confirmation

// ===== Grab elements =====
const $ = (id) => document.getElementById(id);

const el = {
  sidebar: $('sidebar'),
  backdrop: $('backdrop'),
  menuToggle: $('menuToggle'),
  navLinks: document.querySelectorAll('.nav-link'),
  searchInput: $('searchInput'),
  todayDate: $('todayDate'),
  greeting: $('greeting'),
  addTaskBtn: $('addTaskBtn'),
  emptyAddBtn: $('emptyAddBtn'),

  statTotal: $('statTotal'),
  statCompleted: $('statCompleted'),
  statPending: $('statPending'),
  statOverdue: $('statOverdue'),

  statusFilter: $('statusFilter'),
  priorityFilter: $('priorityFilter'),
  resultCount: $('resultCount'),
  loadingState: $('loadingState'),
  taskList: $('taskList'),
  emptyState: $('emptyState'),
  emptyTitle: $('emptyTitle'),
  emptyText: $('emptyText'),

  progressRing: $('progressRing'),
  progressPercent: $('progressPercent'),
  legendCompleted: $('legendCompleted'),
  legendPending: $('legendPending'),
  legendOverdue: $('legendOverdue'),
  sidebarBar: $('sidebarBar'),
  sidebarText: $('sidebarText'),

  taskModal: $('taskModal'),
  modalTitle: $('modalTitle'),
  closeModal: $('closeModal'),
  cancelBtn: $('cancelBtn'),
  saveBtn: $('saveBtn'),
  taskForm: $('taskForm'),
  taskId: $('taskId'),
  title: $('title'),
  description: $('description'),
  subject: $('subject'),
  priority: $('priority'),
  dueDate: $('dueDate'),
  titleError: $('titleError'),
  dueDateError: $('dueDateError'),

  confirmModal: $('confirmModal'),
  confirmText: $('confirmText'),
  confirmCancel: $('confirmCancel'),
  confirmDelete: $('confirmDelete'),

  confirmTitle: $('confirmTitle'),
  themeToggle: $('themeToggle'),
  sortFilter: $('sortFilter'),
  exportBtn: $('exportBtn'),
  clearCompletedBtn: $('clearCompletedBtn'),
  subjectBars: $('subjectBars'),

  toastContainer: $('toastContainer')
  // Date picker (yyyy-mm-dd). If Flatpickr didn't load, the box stays a plain text field.

};
if (window.flatpickr) {
  flatpickr(el.dueDate, { dateFormat: 'Y-m-d', disableMobile: true });
}

function setDueDate(value) {
  if (el.dueDate._flatpickr) el.dueDate._flatpickr.setDate(value, true);
  else el.dueDate.value = value;
}

function clearDueDate() {
  if (el.dueDate._flatpickr) el.dueDate._flatpickr.clear();
  else el.dueDate.value = '';
}

// =====================================================
// Helper functions
// =====================================================

// Re-draw Lucide icons after the page content changes
function refreshIcons() {
  if (window.lucide) lucide.createIcons();
}

// Stop task text from being treated as HTML (basic XSS protection)
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text == null ? '' : String(text);
  return div.innerHTML;
}

// Today's date as "YYYY-MM-DD" in the user's local time
function todayString() {
  const d = new Date();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

// The task's due date as "YYYY-MM-DD" (first 10 characters of the ISO string)
function dueDateString(task) {
  return String(task.dueDate).slice(0, 10);
}

// Number of days from date string a to date string b
function daysBetween(a, b) {
  const [m1, y1, d1] = a.split('-').map(Number);
  const [m2, y2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(m2, y2, d2) - Date.UTC(m1, y1, d1)) / 86400000);
}

// "30 Oct 2026"
function formatDate(dateStr) {
  return dateStr;   // already yyyy-mm-dd
}

// A task is overdue if it is NOT completed and its due date is before today
function isOverdue(task) {
  return !task.completed && dueDateString(task) < todayString();
}

// =====================================================
// Toast notifications
// =====================================================
function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  const icon = type === 'success' ? 'check-circle-2' : 'alert-circle';
  toast.innerHTML = `<i data-lucide="${icon}"></i><span>${escapeHtml(message)}</span>`;
  el.toastContainer.appendChild(toast);
  refreshIcons();

  setTimeout(() => {
    toast.classList.add('hide');
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

// =====================================================
// API calls (Fetch API)
// =====================================================
async function api(url, options = {}) {
  // Ask Clerk for the signed-in user's session token
  let token = null;
  try { token = await Clerk.session.getToken(); } catch (err) { /* not signed in */ }

  let response;
  try {
    response = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {})
      }
    });
  } catch (err) {
    // The request never reached the server
    throw new Error('Cannot reach the server. Is it running?');
  }

  if (response.status === 401) {
    window.location.replace('/login.html');
    throw new Error('Please sign in again.');
  }

  let data = null;
  try { data = await response.json(); } catch (err) { /* no JSON body */ }

  if (!response.ok) {
    throw new Error((data && data.message) || 'Something went wrong');
  }
  return data;
}

async function loadTasks() {
  try {
    tasks = await api(API_URL);
    el.loadingState.hidden = true;
    render();
  } catch (err) {
    el.loadingState.hidden = true;
    showToast(err.message, 'error');
    el.taskList.innerHTML = '';
    el.emptyTitle.textContent = "Couldn't load tasks";
    el.emptyText.textContent = 'Check that the server and database are running, then refresh the page.';
    el.emptyAddBtn.hidden = true;
    el.emptyState.hidden = false;
    refreshIcons();
  }
}

// =====================================================
// Rendering
// =====================================================

// Apply search, status and priority filters
function getVisibleTasks() {
  const search = el.searchInput.value.trim().toLowerCase();
  const status = el.statusFilter.value;
  const priority = el.priorityFilter.value;

  return tasks
    .filter((t) => t.title.toLowerCase().includes(search))
    .filter((t) => {
      if (status === 'completed') return t.completed;
      if (status === 'pending') return !t.completed;
      if (status === 'overdue') return isOverdue(t);
      return true;
    })
    .filter((t) => priority === 'all' || t.priority === priority)
        .sort((a, b) => {
      // Pending tasks always come before completed ones
      if (a.completed !== b.completed) return a.completed ? 1 : -1;

      const sort = el.sortFilter.value;
      if (sort === 'priority') {
        const rank = { High: 0, Medium: 1, Low: 2 };
        return (rank[a.priority] - rank[b.priority]) ||
               dueDateString(a).localeCompare(dueDateString(b));
      }
      if (sort === 'newest') return new Date(b.createdAt) - new Date(a.createdAt);
      if (sort === 'title') return a.title.localeCompare(b.title);
      return dueDateString(a).localeCompare(dueDateString(b)); // due date
    });
}

// Build the HTML for one task
function taskHTML(task) {
  const overdue = isOverdue(task);
  const priority = task.priority || 'Medium';
  const dueStr = dueDateString(task);
  const diff = daysBetween(todayString(), dueStr);

  const classes = ['task-item', `priority-${priority.toLowerCase()}`];
  if (task.completed) classes.push('completed');
  if (overdue) classes.push('overdue');

  let dueBadge;
  if (overdue) {
    const days = Math.abs(diff);
    dueBadge = `<span class="badge badge-overdue"><i data-lucide="alert-triangle"></i>Overdue by ${days} day${days === 1 ? '' : 's'}</span>`;
  } else {
    let text = `Due ${formatDate(dueStr)}`;
    if (!task.completed && diff === 0) text = 'Due today';
    if (!task.completed && diff === 1) text = 'Due tomorrow';
    dueBadge = `<span class="badge badge-due"><i data-lucide="calendar"></i>${text}</span>`;
  }

  const toggleLabel = task.completed ? 'Mark as pending' : 'Mark as completed';

  return `
    <li class="${classes.join(' ')}" data-id="${task._id}">
      <button class="check-btn" data-action="toggle" title="${toggleLabel}" aria-label="${toggleLabel}">
        <i data-lucide="check"></i>
      </button>
      <div class="task-body">
        <h3 class="task-title">${escapeHtml(task.title)}</h3>
        ${task.description ? `<p class="task-desc">${escapeHtml(task.description)}</p>` : ''}
        <div class="task-meta">
          <span class="badge badge-${priority.toLowerCase()}"><i data-lucide="flag"></i>${escapeHtml(priority)}</span>
          <span class="badge badge-subject"><i data-lucide="book-open"></i>${escapeHtml(task.subject || 'General')}</span>
          ${dueBadge}
        </div>
      </div>
      <div class="task-actions">
        <button class="icon-btn" data-action="edit" title="Edit task" aria-label="Edit task"><i data-lucide="pencil"></i></button>
        <button class="icon-btn danger" data-action="delete" title="Delete task" aria-label="Delete task"><i data-lucide="trash-2"></i></button>
      </div>
    </li>`;
}

// Draw the task list and the empty state
function renderTasks() {
  const visible = getVisibleTasks();
  el.resultCount.textContent = `${visible.length} task${visible.length === 1 ? '' : 's'}`;

  if (visible.length === 0) {
    el.taskList.innerHTML = '';
    if (tasks.length === 0) {
      el.emptyTitle.textContent = 'No tasks yet';
      el.emptyText.textContent = 'Add your first task to start planning your study schedule.';
      el.emptyAddBtn.hidden = false;
    } else {
      el.emptyTitle.textContent = 'No matching tasks';
      el.emptyText.textContent = 'Try changing your search or filters.';
      el.emptyAddBtn.hidden = true;
    }
    el.emptyState.hidden = false;
  } else {
    el.emptyState.hidden = true;
    el.taskList.innerHTML = visible.map(taskHTML).join('');
  }
}

// Calculate stats from the real task data
function renderStats() {
  const total = tasks.length;
  const completed = tasks.filter((t) => t.completed).length;
  const pending = total - completed;                 // pending = not completed
  const overdue = tasks.filter(isOverdue).length;    // overdue = pending + past due date
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);

  el.statTotal.textContent = total;
  el.statCompleted.textContent = completed;
  el.statPending.textContent = pending;
  el.statOverdue.textContent = overdue;

  el.legendCompleted.textContent = completed;
  el.legendPending.textContent = pending;
  el.legendOverdue.textContent = overdue;

  // Progress ring: smaller dashoffset = more of the ring is filled
  el.progressPercent.textContent = `${percent}%`;
  el.progressRing.style.strokeDashoffset = RING_LENGTH * (1 - percent / 100);

  // Sidebar mini progress bar
  el.sidebarBar.style.width = `${percent}%`;
  el.sidebarText.textContent = total === 0
    ? 'No tasks yet'
    : `${completed} of ${total} task${total === 1 ? '' : 's'} completed`;
}

// Group tasks by subject and show completion per subject
function renderSubjects() {
  const groups = {};
  tasks.forEach((t) => {
    const name = t.subject || 'General';
    if (!groups[name]) groups[name] = { total: 0, done: 0 };
    groups[name].total++;
    if (t.completed) groups[name].done++;
  });

  const names = Object.keys(groups).sort((a, b) => groups[b].total - groups[a].total);
  if (names.length === 0) {
    el.subjectBars.innerHTML = '<li class="subject-empty">No subjects yet</li>';
    return;
  }

  el.subjectBars.innerHTML = names.map((name) => {
    const g = groups[name];
    const pct = Math.round((g.done / g.total) * 100);
    return `
      <li>
        <div class="subject-top"><span>${escapeHtml(name)}</span><strong>${g.done}/${g.total}</strong></div>
        <div class="subject-track"><div class="subject-fill" style="width:${pct}%"></div></div>
      </li>`;
  }).join('');
}
function render() {
  renderTasks();
  renderStats();
  renderSubjects();
  renderUpcoming();
     if (typeof pages !== 'undefined' && !pages.calendar.hidden) renderCalendar();
}

// =====================================================
// Add / Edit modal
// =====================================================
function clearErrors() {
  el.titleError.textContent = '';
  el.dueDateError.textContent = '';
  el.title.closest('.field').classList.remove('invalid');
  el.dueDate.closest('.field').classList.remove('invalid');
}

function openTaskModal(task = null) {
  clearErrors();

  if (task) {
    // Edit mode: fill the form with the existing task
    el.modalTitle.textContent = 'Edit Task';
    el.saveBtn.textContent = 'Update Task';
    el.taskId.value = task._id;
    el.title.value = task.title;
    el.description.value = task.description || '';
    el.subject.value = task.subject || '';
    el.priority.value = task.priority;
    setDueDate(dueDateString(task));
  } else {
    // Add mode: empty form
    el.modalTitle.textContent = 'Add Task';
    el.saveBtn.textContent = 'Save Task';
    el.taskForm.reset();
    clearDueDate();
    el.taskId.value = '';
    el.priority.value = 'Medium';
  }

  el.taskModal.classList.add('open');
  setTimeout(() => el.title.focus(), 150);
}

function closeTaskModal() {
  el.taskModal.classList.remove('open');
}

function validateForm() {
  clearErrors();
  let valid = true;

  if (!el.title.value.trim()) {
    el.titleError.textContent = 'Please enter a title';
    el.title.closest('.field').classList.add('invalid');
    valid = false;
  }
  if (!el.dueDate.value) {
    el.dueDateError.textContent = 'Please choose a due date';
    el.dueDate.closest('.field').classList.add('invalid');
    valid = false;
  }
  return valid;
}

async function saveTask(event) {
  event.preventDefault();
  if (!validateForm()) return;

  const payload = {
    title: el.title.value.trim(),
    description: el.description.value.trim(),
    subject: el.subject.value.trim() || 'General',
    priority: el.priority.value,
    dueDate: el.dueDate.value
  };

  const id = el.taskId.value;
  const isEdit = Boolean(id);

  el.saveBtn.disabled = true;
  el.saveBtn.textContent = 'Saving...';

  try {
    if (isEdit) {
      // UPDATE
      const updated = await api(`${API_URL}/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
      tasks = tasks.map((t) => (t._id === id ? updated : t));
      showToast('Task updated successfully');
    } else {
      // CREATE
      const created = await api(API_URL, { method: 'POST', body: JSON.stringify(payload) });
      tasks.unshift(created);
      showToast('Task added successfully');
    }
    closeTaskModal();
    render();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    el.saveBtn.disabled = false;
    el.saveBtn.textContent = isEdit ? 'Update Task' : 'Save Task';
  }
}

// =====================================================
// Toggle and delete
// =====================================================
async function toggleTask(id) {
  try {
    const updated = await api(`${API_URL}/${id}/toggle`, { method: 'PATCH' });
    tasks = tasks.map((t) => (t._id === id ? updated : t));
    render();
    showToast(updated.completed ? 'Task marked as completed' : 'Task marked as pending');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function askDelete(id) {
  const task = tasks.find((t) => t._id === id);
  if (!task) return;
  pendingDeleteId = id;
  el.confirmTitle.textContent = 'Delete this task?';
  el.confirmText.textContent = `"${task.title}" will be permanently deleted. This cannot be undone.`;
  el.confirmModal.classList.add('open');
}

function askClearCompleted() {
  const count = tasks.filter((t) => t.completed).length;
  if (count === 0) {
    showToast('There are no completed tasks to clear', 'error');
    return;
  }
  pendingDeleteId = 'completed';   // special value: means "delete all completed"
  el.confirmTitle.textContent = 'Clear completed tasks?';
  el.confirmText.textContent = `${count} completed task${count === 1 ? '' : 's'} will be permanently deleted.`;
  el.confirmModal.classList.add('open');
}
function closeConfirm() {
  el.confirmModal.classList.remove('open');
  pendingDeleteId = null;
}

async function deleteTask() {
  const id = pendingDeleteId;
  if (!id) return;

  el.confirmDelete.disabled = true;
  try {
    if (id === 'completed') {
      await api(`${API_URL}/completed`, { method: 'DELETE' });
      tasks = tasks.filter((t) => !t.completed);
      showToast('Completed tasks cleared');
    } else {
      await api(`${API_URL}/${id}`, { method: 'DELETE' });
      tasks = tasks.filter((t) => t._id !== id);
      showToast('Task deleted');
    }
    closeConfirm();
    render();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    el.confirmDelete.disabled = false;
  }
}
// =====================================================
// Sidebar navigation and mobile menu
// =====================================================
function setView(view) {
  el.statusFilter.value = view;
  syncNav();
  renderTasks();
  refreshIcons();
}

// Highlight the sidebar link that matches the status filter
function syncNav() {
  el.navLinks.forEach((link) => {
    link.classList.toggle('active', link.dataset.view === el.statusFilter.value);
  });
}

function toggleSidebar(open) {
  el.sidebar.classList.toggle('open', open);
  el.backdrop.classList.toggle('show', open);
}
// =====================================================
// Export to CSV
// =====================================================
function exportCSV() {
  if (tasks.length === 0) {
    showToast('No tasks to export', 'error');
    return;
  }
  const quote = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
  const header = ['Title', 'Description', 'Subject', 'Priority', 'Due Date', 'Status'];
  const rows = tasks.map((t) => [
    t.title, t.description, t.subject, t.priority, dueDateString(t),
    t.completed ? 'Completed' : (isOverdue(t) ? 'Overdue' : 'Pending')
  ].map(quote).join(','));

  const csv = '\uFEFF' + [header.join(','), ...rows].join('\r\n');   // \uFEFF helps Excel read it
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'studyflow-tasks.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  showToast('Tasks exported as CSV');
}

// =====================================================
// Dark mode
// =====================================================
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  el.themeToggle.innerHTML = `<i data-lucide="${theme === 'dark' ? 'sun' : 'moon'}"></i>`;
  refreshIcons();
  try { localStorage.setItem('studyflow-theme', theme); } catch (e) { /* storage blocked */ }
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  applyTheme(current === 'dark' ? 'light' : 'dark');
}

// =====================================================
// Event listeners
// =====================================================
el.addTaskBtn.addEventListener('click', () => openTaskModal());
el.emptyAddBtn.addEventListener('click', () => openTaskModal());
el.closeModal.addEventListener('click', closeTaskModal);
el.cancelBtn.addEventListener('click', closeTaskModal);
el.taskForm.addEventListener('submit', saveTask);

// Clicking the dark area outside a modal closes it
el.taskModal.addEventListener('click', (e) => { if (e.target === el.taskModal) closeTaskModal(); });
el.confirmModal.addEventListener('click', (e) => { if (e.target === el.confirmModal) closeConfirm(); });

el.confirmCancel.addEventListener('click', closeConfirm);
el.confirmDelete.addEventListener('click', deleteTask);

// Escape key closes any open modal
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeTaskModal();
    closeConfirm();
    toggleSidebar(false);
  }
});

// Search and filters
el.searchInput.addEventListener('input', renderTasks);
el.searchInput.addEventListener('input', refreshIcons);
el.statusFilter.addEventListener('change', () => { syncNav(); renderTasks(); refreshIcons(); });
el.priorityFilter.addEventListener('change', () => { renderTasks(); refreshIcons(); });
el.sortFilter.addEventListener('change', () => { renderTasks(); refreshIcons(); });
el.exportBtn.addEventListener('click', exportCSV);
el.clearCompletedBtn.addEventListener('click', askClearCompleted);
el.themeToggle.addEventListener('click', toggleTheme);
// Buttons inside the task list (one listener for all tasks = event delegation)
el.taskList.addEventListener('click', (e) => {
  const button = e.target.closest('[data-action]');
  if (!button) return;
  const item = button.closest('.task-item');
  const id = item.dataset.id;

  if (button.dataset.action === 'toggle') toggleTask(id);
  if (button.dataset.action === 'delete') askDelete(id);
  if (button.dataset.action === 'edit') {
    const task = tasks.find((t) => t._id === id);
    if (task) openTaskModal(task);
  }
});

// Sidebar links
el.navLinks.forEach((link) => {
  link.addEventListener('click', (e) => {
    e.preventDefault();
    setView(link.dataset.view);
    toggleSidebar(false);
  });
});

el.menuToggle.addEventListener('click', () => toggleSidebar(true));
el.backdrop.addEventListener('click', () => toggleSidebar(false));
// =====================================================
// Upcoming deadlines widget
// =====================================================
const upcomingList = $('upcomingList');

function renderUpcoming() {
  const today = todayString();

  // Not completed AND due within the next 7 days (overdue tasks are included)
  const items = tasks
    .filter((t) => !t.completed && daysBetween(today, dueDateString(t)) <= 7)
    .sort((a, b) => dueDateString(a).localeCompare(dueDateString(b)))
    .slice(0, 5);

  if (items.length === 0) {
    upcomingList.innerHTML = '<li class="upcoming-empty">Nothing due in the next 7 days. Nice work!</li>';
    return;
  }

  upcomingList.innerHTML = items.map((t) => {
    const diff = daysBetween(today, dueDateString(t));
    let when = `In ${diff} days`;
    let cls = '';
    if (diff < 0)        { when = `${-diff} day${diff === -1 ? '' : 's'} late`; cls = 'late'; }
    else if (diff === 0) { when = 'Today'; cls = 'today'; }
    else if (diff === 1) { when = 'Tomorrow'; }

    return `
      <li class="upcoming-item ${cls}">
        <div class="upcoming-info">
          <div class="upcoming-title">${escapeHtml(t.title)}</div>
          <div class="upcoming-sub">${escapeHtml(t.subject || 'General')} &middot; ${escapeHtml(t.priority)} priority</div>
        </div>
        <span class="upcoming-when">${when}</span>
      </li>`;
  }).join('');
}

// =====================================================
// Focus timer (Pomodoro)
// =====================================================
const POMO_MODES = {
  focus: { label: 'Focus session', minutes: 25 },
  short: { label: 'Short break',   minutes: 5 },
  long:  { label: 'Long break',    minutes: 15 }
};

const pomo = {
  mode: 'focus',
  remaining: POMO_MODES.focus.minutes * 60,   // seconds left
  running: false,
  endTime: 0,                                 // timestamp when the timer should hit zero
  timerId: null
};

const pomoEl = {
  time: $('pomoTime'),
  mode: $('pomoMode'),
  toggle: $('pomoToggle'),
  reset: $('pomoReset'),
  count: $('pomoCount'),
  modeButtons: document.querySelectorAll('.pomo-mode-btn')
};

const PAGE_TITLE = document.title;

function formatTime(totalSeconds) {
  const m = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
  const s = String(totalSeconds % 60).padStart(2, '0');
  return `${m}:${s}`;
}

// Completed focus sessions are saved per day in the browser (localStorage)
function pomoKey() { return `studyflow-pomo-${todayString()}`; }

function getSessions() {
  try { return Number(localStorage.getItem(pomoKey())) || 0; } catch (e) { return 0; }
}

function addSession() {
  const next = getSessions() + 1;
  try { localStorage.setItem(pomoKey(), String(next)); } catch (e) { /* storage blocked */ }
  return next;
}

function updatePomoUI() {
  const text = formatTime(pomo.remaining);
  pomoEl.time.textContent = text;
  pomoEl.mode.textContent = POMO_MODES[pomo.mode].label;
  pomoEl.count.textContent = getSessions();
  document.title = pomo.running ? `${text} - ${PAGE_TITLE}` : PAGE_TITLE;

  pomoEl.toggle.innerHTML = pomo.running
    ? '<i data-lucide="pause"></i><span>Pause</span>'
    : '<i data-lucide="play"></i><span>Start</span>';
  refreshIcons();

  pomoEl.modeButtons.forEach((b) => b.classList.toggle('active', b.dataset.mode === pomo.mode));
}

// A short beep using the browser's Web Audio API (no sound file needed)
function beep() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 880;
    gain.gain.value = 0.15;
    osc.start();
    osc.stop(ctx.currentTime + 0.5);
  } catch (e) { /* sound not available */ }
}

function setPomoMode(mode) {
  pausePomo();
  pomo.mode = mode;
  pomo.remaining = POMO_MODES[mode].minutes * 60;
  updatePomoUI();
}

function startPomo() {
  if (pomo.running) return;
  pomo.running = true;
  pomo.endTime = Date.now() + pomo.remaining * 1000;
  pomo.timerId = setInterval(tickPomo, 250);
  updatePomoUI();
}

function pausePomo() {
  pomo.running = false;
  clearInterval(pomo.timerId);
  pomo.timerId = null;
  updatePomoUI();
}

function tickPomo() {
  // Using the end time (not "subtract 1 every tick") keeps the clock accurate
  pomo.remaining = Math.max(0, Math.round((pomo.endTime - Date.now()) / 1000));
  updatePomoUI();
  if (pomo.remaining === 0) finishPomo();
}

function finishPomo() {
  pausePomo();
  beep();

  if (pomo.mode === 'focus') {
    const sessions = addSession();
    showToast('Focus session complete! Time for a break.');
    // Every 4th session earns a long break
    setPomoMode(sessions % 4 === 0 ? 'long' : 'short');
  } else {
    showToast('Break over. Ready to focus?');
    setPomoMode('focus');
  }
}

pomoEl.toggle.addEventListener('click', () => (pomo.running ? pausePomo() : startPomo()));
pomoEl.reset.addEventListener('click', () => setPomoMode(pomo.mode));
pomoEl.modeButtons.forEach((b) => b.addEventListener('click', () => setPomoMode(b.dataset.mode)));

updatePomoUI();
// =====================================================
// Extra pages: Insights, Weekly Progress, Calendar
// =====================================================
const pages = {
  dashboard: $('page-dashboard'),
  insights: $('page-insights'),
  weekly: $('page-weekly'),
  calendar: $('page-calendar')
};
const pageLinks = document.querySelectorAll('.page-link');

function pad2(n) { return String(n).padStart(2, '0'); }

// Add (or subtract) days from a "YYYY-MM-DD" string
function addDaysStr(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + n);
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
}

function weekdayShort(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: 'short' });
}

// Show one page and hide the others
function showPage(name) {
  Object.keys(pages).forEach((key) => { pages[key].hidden = key !== name; });
  pageLinks.forEach((link) => link.classList.toggle('active', link.dataset.page === name));

  if (name === 'dashboard') syncNav();
  else el.navLinks.forEach((link) => link.classList.remove('active'));

  window.scrollTo(0, 0);
  if (name === 'insights') loadInsights();
  if (name === 'weekly') loadWeekly();
  if (name === 'calendar') renderCalendar();
  refreshIcons();
}

// A small summary card (same look as the dashboard cards)
function kpiCard(icon, color, label, value, sub) {
  return `
    <article class="stat-card">
      <div class="stat-icon ${color}"><i data-lucide="${icon}"></i></div>
      <div>
        <p class="stat-label">${label}</p>
        <h3 class="stat-value">${value}</h3>
        ${sub ? `<p class="stat-sub">${sub}</p>` : ''}
      </div>
    </article>`;
}

// One progress bar row
function barRow(label, done, total, colorClass) {
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  return `
    <li>
      <div class="subject-top"><span>${escapeHtml(label)}</span><strong>${done}/${total} &middot; ${pct}%</strong></div>
      <div class="subject-track"><div class="subject-fill ${colorClass}" style="width:${pct}%"></div></div>
    </li>`;
}

// ---------- Insights ----------
const insEl = {
  kpis: $('insKpis'),
  priority: $('insPriority'),
  subject: $('insSubject'),
  body: $('insBody'),
  empty: $('insEmpty')
};

async function loadInsights() {
  try {
    const stats = await api(`${API_URL}/stats?today=${todayString()}`);
    renderInsights(stats);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderInsights(s) {
  insEl.empty.hidden = s.total !== 0;
  insEl.body.hidden = s.total === 0;
  if (s.total === 0) return;

  const high = s.byPriority.find((p) => p.priority === 'High');
  const highPending = high ? high.total - high.completed : 0;

  insEl.kpis.innerHTML =
    kpiCard('target', 'indigo', 'Completion rate', `${s.completionRate}%`) +
    kpiCard('clock', 'amber', 'Pending', s.pending) +
    kpiCard('alert-triangle', 'red', 'Overdue', s.overdue) +
    kpiCard('flag', 'indigo', 'High priority pending', highPending);

  insEl.priority.innerHTML = ['High', 'Medium', 'Low'].map((name) => {
    const p = s.byPriority.find((x) => x.priority === name) || { total: 0, completed: 0 };
    return barRow(`${name} priority`, p.completed, p.total, `fill-${name.toLowerCase()}`);
  }).join('');

  insEl.subject.innerHTML = s.bySubject
    .map((sub) => barRow(sub.subject || 'General', sub.completed, sub.total, ''))
    .join('');

  refreshIcons();
}

// ---------- Weekly progress ----------
const wkEl = { kpis: $('wkKpis'), chart: $('wkChart'), hint: $('wkHint') };

async function loadWeekly() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const rows = await api(`${API_URL}/activity?tz=${encodeURIComponent(tz)}`);
    renderWeekly(rows);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderWeekly(rows) {
  const counts = {};                        // { '2026-10-25': 3, ... }
  rows.forEach((r) => { counts[r.date] = r.count; });

  const today = todayString();

  // The last 7 days, oldest first
  const week = [];
  for (let i = 6; i >= 0; i--) {
    const date = addDaysStr(today, -i);
    week.push({ date, count: counts[date] || 0 });
  }
  const thisWeek = week.reduce((sum, d) => sum + d.count, 0);

  let lastWeek = 0;
  for (let i = 13; i >= 7; i--) lastWeek += counts[addDaysStr(today, -i)] || 0;

  // Streak = consecutive days with at least one completed task.
  // If nothing is done yet today, the streak is still alive from yesterday.
  let cursor = counts[today] ? today : addDaysStr(today, -1);
  let streak = 0;
  while (counts[cursor] > 0) {
    streak++;
    cursor = addDaysStr(cursor, -1);
  }

  const best = week.reduce((a, b) => (b.count > a.count ? b : a), week[0]);
  const bestText = best.count === 0 ? '-' : `${weekdayShort(best.date)} (${best.count})`;

  const diff = thisWeek - lastWeek;
  const trend = diff === 0 ? 'Same as last week' : `${diff > 0 ? '+' : ''}${diff} vs last week`;

  wkEl.kpis.innerHTML =
    kpiCard('check-circle-2', 'green', 'Completed this week', thisWeek, trend) +
    kpiCard('flame', 'amber', 'Current streak', `${streak} day${streak === 1 ? '' : 's'}`,
            streak > 0 ? 'Keep it going!' : 'Complete a task to start one') +
    kpiCard('trophy', 'indigo', 'Best day', bestText) +
    kpiCard('activity', 'red', 'Daily average', (thisWeek / 7).toFixed(1));

  const max = Math.max(...week.map((d) => d.count), 1);
  wkEl.chart.innerHTML = week.map((d) => {
    const pct = Math.round((d.count / max) * 100);
    const isToday = d.date === today;
    return `
      <div class="bar-col">
        <span class="bar-val">${d.count}</span>
        <div class="bar-track"><div class="bar-fill ${isToday ? 'today' : ''}" style="height:${pct}%"></div></div>
        <span class="bar-label ${isToday ? 'today' : ''}">${weekdayShort(d.date)}</span>
        <span class="bar-date">${Number(d.date.slice(8))}</span>
      </div>`;
  }).join('');

  wkEl.hint.hidden = thisWeek > 0;
  refreshIcons();
}

// ---------- Calendar ----------
const calEl = {
  title: $('calTitle'),
  grid: $('calGrid'),
  dayTitle: $('calDayTitle'),
  daySub: $('calDaySub'),
  dayList: $('calDayList'),
  addBtn: $('calAddBtn')
};

const calState = {
  year: new Date().getFullYear(),
  month: new Date().getMonth(),     // 0 = January
  selected: todayString()
};

function renderCalendar() {
  const { year, month } = calState;
  const first = new Date(year, month, 1);
  const startOffset = (first.getDay() + 6) % 7;          // Monday = 0 ... Sunday = 6
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const today = todayString();

  // Group tasks by their due date
  const byDate = {};
  tasks.forEach((t) => {
    const d = dueDateString(t);
    (byDate[d] = byDate[d] || []).push(t);
  });

  calEl.title.textContent = first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

  let html = '';
  for (let i = 0; i < startOffset; i++) html += '<div class="cal-cell empty"></div>';

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${year}-${pad2(month + 1)}-${pad2(day)}`;
    const list = (byDate[dateStr] || []).slice().sort((a, b) => a.completed - b.completed);

    const chips = list.slice(0, 2).map((t) => {
      const cls = [`chip-${(t.priority || 'Medium').toLowerCase()}`];
      if (t.completed) cls.push('done');
      else if (isOverdue(t)) cls.push('late');
      return `<span class="cal-chip ${cls.join(' ')}" data-id="${t._id}">${escapeHtml(t.title)}</span>`;
    }).join('');
    const more = list.length > 2 ? `<span class="cal-more">+${list.length - 2} more</span>` : '';
    const count = list.length ? `<span class="cal-count">${list.length}</span>` : '';

    const classes = ['cal-cell'];
    if (dateStr === today) classes.push('today');
    if (dateStr === calState.selected) classes.push('selected');

    html += `<div class="${classes.join(' ')}" data-date="${dateStr}">
               <span class="cal-num">${day}</span>${chips}${more}${count}
             </div>`;
  }

  calEl.grid.innerHTML = html;
  renderCalendarDay();
  refreshIcons();
}

// The side panel: tasks due on the selected day
function renderCalendarDay() {
  const date = calState.selected;
  const [y, m, d] = date.split('-').map(Number);
  calEl.dayTitle.textContent = new Date(y, m - 1, d).toLocaleDateString('en-IN', {
    weekday: 'long', day: 'numeric', month: 'long'
  });

  const list = tasks
    .filter((t) => dueDateString(t) === date)
    .sort((a, b) => a.completed - b.completed);
  calEl.daySub.textContent = `${list.length} task${list.length === 1 ? '' : 's'} due`;

  calEl.dayList.innerHTML = list.length === 0
    ? '<li class="page-empty">Nothing due on this day.</li>'
    : list.map((t) => {
        const status = t.completed ? ' &middot; Done' : (isOverdue(t) ? ' &middot; Overdue' : '');
        return `
          <li class="cal-day-item priority-${(t.priority || 'Medium').toLowerCase()} ${t.completed ? 'completed' : ''}" data-id="${t._id}">
            <div class="cal-day-title">${escapeHtml(t.title)}</div>
            <div class="cal-day-meta">${escapeHtml(t.subject || 'General')} &middot; ${escapeHtml(t.priority)}${status}</div>
          </li>`;
      }).join('');
}

function moveMonth(step) {
  calState.month += step;
  if (calState.month < 0) { calState.month = 11; calState.year--; }
  if (calState.month > 11) { calState.month = 0; calState.year++; }
  calState.selected = `${calState.year}-${pad2(calState.month + 1)}-01`;
  renderCalendar();
}

// ---------- Listeners for the extra pages ----------
pageLinks.forEach((link) => {
  link.addEventListener('click', (e) => {
    e.preventDefault();
    showPage(link.dataset.page);
    toggleSidebar(false);
  });
});

// The old sidebar links (Dashboard, Pending, ...) always return to the dashboard
el.navLinks.forEach((link) => {
  if (link.dataset.view) link.addEventListener('click', () => showPage('dashboard'));
});

$('calPrev').addEventListener('click', () => moveMonth(-1));
$('calNext').addEventListener('click', () => moveMonth(1));
$('calToday').addEventListener('click', () => {
  const now = new Date();
  calState.year = now.getFullYear();
  calState.month = now.getMonth();
  calState.selected = todayString();
  renderCalendar();
});

// Click a task chip = edit it; click a day = select it
calEl.grid.addEventListener('click', (e) => {
  const chip = e.target.closest('.cal-chip');
  if (chip) {
    const task = tasks.find((t) => t._id === chip.dataset.id);
    if (task) openTaskModal(task);
    return;
  }
  const cell = e.target.closest('.cal-cell[data-date]');
  if (cell) {
    calState.selected = cell.dataset.date;
    renderCalendar();
  }
});

calEl.dayList.addEventListener('click', (e) => {
  const item = e.target.closest('.cal-day-item');
  if (!item) return;
  const task = tasks.find((t) => t._id === item.dataset.id);
  if (task) openTaskModal(task);
});

// Add a task with the selected day already filled in
calEl.addBtn.addEventListener('click', () => {
  openTaskModal();
  setDueDate(calState.selected);
});


// =====================================================
// Start the app
// =====================================================
async function init() {
  // Apply the saved theme first so the page doesn't flash
  let savedTheme = 'light';
  try { savedTheme = localStorage.getItem('studyflow-theme') || 'light'; } catch (e) { /* ignore */ }
  applyTheme(savedTheme);

  // Load Clerk and check who is signed in
  let clerk;
  try {
    clerk = await initClerk();
  } catch (err) {
    document.getElementById('authGate').innerHTML =
      `<p style="max-width:360px;text-align:center;color:#d64557;font-weight:600">${escapeHtml(err.message)}</p>`;
    return;
  }

  if (!clerk.isSignedIn) {
    window.location.replace('/login.html');
    return;
  }

  // If the user signs out (here or in another tab), go back to the login page
  clerk.addListener(({ user }) => {
    if (!user) window.location.replace('/login.html');
  });

  // Personalise the page
  const user = clerk.user;
  const name = user.firstName || user.username || 'Student';
  const email = user.primaryEmailAddress ? user.primaryEmailAddress.emailAddress : '';

  const now = new Date();
  const hour = now.getHours();
  const timeOfDay = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  el.greeting.textContent = `${timeOfDay}, ${name}`;
  el.todayDate.textContent = now.toLocaleDateString('en-IN', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  });
  document.querySelector('.profile-name').textContent = name;
  document.querySelector('.profile-role').textContent = email;

  // Clerk's avatar button (profile + sign out)
    clerk.mountUserButton(document.getElementById('userButton'), { afterSignOutUrl: '/login.html?signedout=1' });

    // Our own sign out button: ends every session, then goes to the login page
  const signOutBtn = document.getElementById('signOutBtn');
  if (signOutBtn) {
    signOutBtn.addEventListener('click', async () => {
      signOutBtn.disabled = true;
      try { await clerk.signOut(); } catch (err) { console.error('signOut failed:', err); }
      // Safety net: end any session that is still alive
      try {
        for (const s of clerk.client.sessions) await s.end();
      } catch (err) { console.error('session end failed:', err); }
      window.location.replace('/login.html?signedout=1');
    });
  }

  document.getElementById('authGate').hidden = true;
  loadTasks();
}

init();