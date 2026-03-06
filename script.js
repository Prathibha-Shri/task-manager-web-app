"use strict";

/* ---------------------
   DOM refs
   ---------------------*/
const taskForm = document.getElementById('taskForm');
const titleInput = document.getElementById('title');
const notesInput = document.getElementById('notes');
const dateInput = document.getElementById('date');
const hourSelect = document.getElementById('hour');
const minuteSelect = document.getElementById('minute');
const ampmSelect = document.getElementById('ampm');
const remindInput = document.getElementById('remindMinutes');
const notifyInAppCheckbox = document.getElementById('notifyInApp');
const markCompleteOnDue = document.getElementById('markCompleteOnDue');

const saveBtn = document.getElementById('saveBtn');
const clearBtn = document.getElementById('clearBtn');
const requestPerm = document.getElementById('requestPerm');
const clearAll = document.getElementById('clearAll');

const taskList = document.getElementById('taskList');
const taskIdInput = document.getElementById('taskId');

const filterSelect = document.getElementById('filterSelect');
const searchInput = document.getElementById('searchInput');

const pingSound = document.getElementById('pingSound');

const STORAGE_KEY = 'todo_scheduler_v1';

/* ---------------------
   Initialize time selects
   ---------------------*/
function populateTimeOptions(){
  for(let h=1; h<=12; h++){
    const opt = document.createElement('option');
    opt.value = String(h).padStart(2,'0');
    opt.textContent = String(h);
    hourSelect.appendChild(opt);
  }
  for(let m=0; m<60; m+=1){
    const opt = document.createElement('option');
    opt.value = String(m).padStart(2,'0');
    opt.textContent = String(m).padStart(2,'0');
    minuteSelect.appendChild(opt);
  }
}
populateTimeOptions();

/* ---------------------
   Safe storage wrapper
   ---------------------*/
function safeStorage() {
  try {
    localStorage.setItem("__test", "ok");
    localStorage.removeItem("__test");
    return localStorage;
  } catch (e) {
    console.warn("localStorage disabled, using in-memory fallback.");
    let store = {};
    return {
      setItem: (k, v) => { store[k] = String(v); },
      getItem: (k) => (k in store) ? store[k] : null,
      removeItem: (k) => { delete store[k]; },
      clear: () => { store = {}; }
    };
  }
}
const storage = safeStorage();

/* ---------------------
   Data
   ---------------------*/
let tasks = []; // single declaration

function saveTasks() {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  } catch (e) {
    console.error("Error saving tasks:", e);
  }
}

function loadTasks() {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    tasks = raw ? JSON.parse(raw) : [];
    // normalize and coerce values to expected shape
    tasks = tasks.map(t => ({
      id: t.id || (Date.now().toString(36) + Math.random().toString(36).slice(2,8)),
      title: t.title || 'Untitled',
      notes: t.notes || '',
      date: t.date || (new Date()).toISOString().slice(0,10),
      hour: (typeof t.hour !== 'undefined') ? String(t.hour) : (t.time ? String(t.time.split(':')[0]) : '12'),
      minute: (typeof t.minute !== 'undefined') ? String(t.minute) : (t.time ? String(t.time.split(':')[1]||'00') : '00'),
      ampm: t.ampm || (t.time && t.time.toLowerCase().includes('pm') ? 'PM' : 'AM'),
      remindMinutes: Number(t.remindMinutes) || 0,
      createdAt: t.createdAt || Date.now(),
      completed: !!t.completed,
      _reminderNotified: !!t._reminderNotified,
      _overdueNotified: !!t._overdueNotified
    }));
  } catch (e) {
    console.error("Error loading tasks:", e);
    tasks = [];
  }
}

/* ---------------------
   Time helpers
   ---------------------*/
function toDateObj(task){
  // robust conversion from stored fields to JS Date
  try {
    if (task && task.date && task.hour !== undefined && task.minute !== undefined && task.ampm !== undefined) {
      const [y,m,d] = task.date.split('-').map(Number);
      let hh = Number(task.hour);
      if (task.ampm.toUpperCase() === 'AM') {
        if (hh === 12) hh = 0;
      } else {
        if (hh !== 12) hh += 12;
      }
      return new Date(y, m-1, d, hh, Number(task.minute), 0, 0);
    }
    // fallback: try `time` field as "HH:MM" or ISO
    if (task && task.date && task.time) {
      const iso = `${task.date}T${task.time}`;
      const dt = new Date(iso);
      if (!isNaN(dt)) return dt;
      // fallback parse hh:mm AM/PM
      const parts = (task.time || '').match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
      if (parts) {
        let hh = Number(parts[1]);
        const mm = Number(parts[2]);
        const ap = parts[3];
        if (ap) {
          if (ap.toUpperCase() === 'AM') { if (hh === 12) hh = 0; }
          else { if (hh !== 12) hh += 12; }
        }
        const [y,m,d] = task.date.split('-').map(Number);
        return new Date(y, m-1, d, hh, mm, 0, 0);
      }
    }
  } catch (e) {
    console.error("toDateObj error:", e);
  }
  return new Date(); // final fallback
}

function formatLocalDateTime(dt){
  const options = { month:'short', day:'numeric', year:'numeric', hour:'numeric', minute:'2-digit' };
  return dt.toLocaleString(undefined, options);
}

/* ---------------------
   Render
   ---------------------*/
function renderTasks(){
  taskList.innerHTML = '';
  const now = new Date();
  const todayStr = now.toISOString().slice(0,10);
  const filter = filterSelect ? filterSelect.value : 'all';
  const search = searchInput ? searchInput.value.trim().toLowerCase() : '';

  // preserve current scroll
  const scrollTop = taskList.scrollTop;

  tasks.forEach(task => {
    const dueDt = toDateObj(task);
    const isOverdue = !task.completed && dueDt.getTime() < Date.now();
    const isToday = task.date === todayStr;

    // filtering
    if (filter === 'today' && !isToday) return;
    if (filter === 'overdue' && !isOverdue) return;
    if (filter === 'completed' && !task.completed) return;

    // search
    const hay = (task.title + ' ' + (task.notes||'')).toLowerCase();
    if (search && !hay.includes(search)) return;

    const li = document.createElement('li');
    li.className = 'task-item';
    li.draggable = true;
    li.dataset.id = task.id;

    if (isOverdue) li.classList.add('overdue');
    else {
      const diff = dueDt.getTime() - Date.now();
      if (diff <= (1000 * 60 * 60 * 24)) li.classList.add('upcoming');
    }
    if (task.completed) li.classList.add('completed');

    li.innerHTML = `
      <div class="left">
        <h3>${escapeHtml(task.title)}</h3>
        <div class="task-meta">
          <span>${formatLocalDateTime(dueDt)}</span>
          ${task.remindMinutes ? ` • remind ${task.remindMinutes} min before` : ''}
          ${task.notes ? `<div class="small-muted">${escapeHtml(task.notes)}</div>` : ''}
        </div>
      </div>
      <div class="controls">
        <button class="btn-complete" title="Toggle complete">${task.completed ? 'Unmark' : 'Complete'}</button>
        <button class="btn-edit" title="Edit">Edit</button>
        <button class="btn-delete" title="Delete">Delete</button>
      </div>
    `;

    li.querySelector('.btn-delete').addEventListener('click', () => deleteTask(task.id));
    li.querySelector('.btn-edit').addEventListener('click', () => populateFormForEdit(task.id));
    li.querySelector('.btn-complete').addEventListener('click', () => toggleComplete(task.id));

    // drag
    li.addEventListener('dragstart', handleDragStart);
    li.addEventListener('dragover', handleDragOver);
    li.addEventListener('drop', handleDrop);
    li.addEventListener('dragend', handleDragEnd);

    taskList.appendChild(li);
  });

  // restore scroll
  taskList.scrollTop = scrollTop;
}

/* ---------------------
   Form handling
   ---------------------*/
taskForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const id = taskIdInput.value;
  const title = titleInput.value.trim();
  if(!title) return alert('Please enter a task title');
  const date = dateInput.value;
  if(!date) return alert('Please choose a date');

  const hour = hourSelect.value;
  const minute = minuteSelect.value;
  const ampm = ampmSelect.value;
  const notes = notesInput.value.trim();
  const remindMinutes = Number(remindInput.value) || 0;

  const newTask = {
    id: id || (Date.now().toString(36) + Math.random().toString(36).slice(2,8)),
    title,
    notes,
    date,
    hour,
    minute,
    ampm,
    remindMinutes,
    createdAt: Date.now(),
    completed: false,
    _reminderNotified: false,
    _overdueNotified: false
  };

  if(id){
    const idx = tasks.findIndex(t => t.id === id);
    if(idx !== -1){
      // preserve previously-notified flags
      newTask._reminderNotified = tasks[idx]._reminderNotified || false;
      newTask._overdueNotified = tasks[idx]._overdueNotified || false;
      tasks[idx] = {...tasks[idx], ...newTask};
      taskIdInput.value = '';
      saveBtn.textContent = 'Add Task';
    }
  } else {
    tasks.push(newTask);
  }

  saveTasks();
  renderTasks();
  taskForm.reset();
  dateInput.value = (new Date()).toISOString().slice(0,10);
});

clearBtn.addEventListener('click', () => {
  taskForm.reset();
  taskIdInput.value = '';
  saveBtn.textContent = 'Add Task';
});

function populateFormForEdit(id){
  const t = tasks.find(x => x.id === id);
  if(!t) return;
  taskIdInput.value = t.id;
  titleInput.value = t.title;
  notesInput.value = t.notes || '';
  dateInput.value = t.date;
  hourSelect.value = t.hour;
  minuteSelect.value = t.minute;
  ampmSelect.value = t.ampm || 'AM';
  remindInput.value = t.remindMinutes || '';
  saveBtn.textContent = 'Save Changes';
  window.scrollTo({top:0, behavior:'smooth'});
}

/* ---------------------
   Task operations
   ---------------------*/
function deleteTask(id){
  if(!confirm('Delete this task?')) return;
  tasks = tasks.filter(t => t.id !== id);
  saveTasks();
  renderTasks();
}

function toggleComplete(id){
  const t = tasks.find(x => x.id === id);
  if(!t) return;
  t.completed = !t.completed;
  // reset flags if unmarking
  if (!t.completed) {
    t._overdueNotified = false;
    t._reminderNotified = false;
  }
  saveTasks();
  renderTasks();
}

clearAll.addEventListener('click', () => {
  if(!confirm('Delete ALL tasks?')) return;
  tasks = [];
  saveTasks();
  renderTasks();
});

/* ---------------------
   Drag & Drop reorder
   ---------------------*/
let dragSrcEl = null;
function handleDragStart(e){
  this.classList.add('dragging');
  dragSrcEl = this;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', this.dataset.id);
}
function handleDragOver(e){
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  return false;
}
function handleDrop(e){
  e.stopPropagation();
  const srcId = e.dataTransfer.getData('text/plain');
  const tgtId = this.dataset.id;
  if(srcId === tgtId) return;
  const srcIndex = tasks.findIndex(t => t.id === srcId);
  const tgtIndex = tasks.findIndex(t => t.id === tgtId);
  if(srcIndex === -1 || tgtIndex === -1) return;
  const [moved] = tasks.splice(srcIndex, 1);
  tasks.splice(tgtIndex, 0, moved);
  saveTasks();
  renderTasks();
}
function handleDragEnd(){
  this.classList.remove('dragging');
}

/* ---------------------
   Notifications & reminders
   ---------------------*/
async function requestNotificationPermission(){
  if(!('Notification' in window)) {
    alert('This browser does not support system notifications.');
    return;
  }
  try {
    const p = await Notification.requestPermission();
    if(p === 'granted') {
      alert('Notifications enabled. You may need to allow them in browser settings.');
    } else {
      alert('Notifications blocked. You can still use in-app alerts.');
    }
  } catch(err){
    console.error(err);
  }
}
if (requestPerm) requestPerm.addEventListener('click', requestNotificationPermission);

function sendNotification(title, body){
  if (notifyInAppCheckbox && !notifyInAppCheckbox.checked) {
    // user disabled in-app/system notifications
    return;
  }
  if (Notification.permission === 'granted') {
    try {
      new Notification(title, { body, silent: false });
    } catch (e) {
      console.warn('Notification failed', e);
    }
  }
  // play optional sound
  try { if (pingSound) { pingSound.currentTime = 0; pingSound.play().catch(()=>{}); } } catch(e){}
}

/* Single checker handles both overdue and reminder logic */
function checkOverdueAndReminders() {
  const nowMs = Date.now();
  const nowDate = new Date();
  let changed = false;

  tasks.forEach(t => {
    if (!t) return;
    const dueDt = toDateObj(t);
    const dueMs = dueDt.getTime();

    // --- Overdue handling ---
    if (!t.completed && dueMs <= nowMs && !t._overdueNotified) {
      // Auto-mark ALWAYS (change to condition below if you want checkbox-controlled behavior)
      // If you want to require the checkbox: replace the next line with:
      // if (!markCompleteOnDue || markCompleteOnDue.checked) { ... }
      t.completed = true;
      t._overdueNotified = true;
      changed = true;
      console.log(`Auto-marking overdue task "${t.title}" (${t.id}) as completed. due: ${dueDt.toISOString()}`);
      if (notifyInAppCheckbox && notifyInAppCheckbox.checked) {
        sendNotification('Task overdue: ' + t.title, `Was due ${formatLocalDateTime(dueDt)}`);
      }
    }

    // --- Reminder handling ---
    if (!t.completed && t.remindMinutes && !t._reminderNotified) {
      const reminderMs = dueMs - (t.remindMinutes * 60 * 1000);
      const windowMs = 60 * 1000; // 1 minute window
      if (nowMs >= reminderMs && nowMs < (reminderMs + windowMs)) {
        t._reminderNotified = true;
        changed = true;
        console.log(`Sending reminder for "${t.title}" (${t.id}). due at ${dueDt.toISOString()}`);
        if (notifyInAppCheckbox && notifyInAppCheckbox.checked) {
          sendNotification('Upcoming: ' + t.title, `Due at ${formatLocalDateTime(dueDt)} (in ${t.remindMinutes} minutes)`);
        }
      }
    }
  });

  if (changed) {
    saveTasks();
    renderTasks();
  }
}

/* ---------------------
   Helpers
   ---------------------*/
function escapeHtml(unsafe){
  return String(unsafe).replace(/[&<"'>]/g, function(m){
    return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]);
  });
}

/* ---------------------
   Init
   ---------------------*/
function init(){
  dateInput.value = (new Date()).toISOString().slice(0,10);
  loadTasks();
  renderTasks();

  // wire filters / search
  if (filterSelect) filterSelect.addEventListener('change', renderTasks);
  if (searchInput) searchInput.addEventListener('input', renderTasks);

  // run once immediately and then repeatedly
  checkOverdueAndReminders();
  // check frequently so you can test quickly (every 15s)
  setInterval(checkOverdueAndReminders, 15 * 1000);
}
init();
