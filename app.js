class Scheduler {
    constructor(dayStartStr, dayEndStr) {
        this.dayStart = this.timeToMinutes(dayStartStr);
        this.dayEnd = this.timeToMinutes(dayEndStr);
        this.totalMinutes = 1440;
    }

    timeToMinutes(timeStr) {
        const [hours, minutes] = timeStr.split(':').map(Number);
        return hours * 60 + minutes;
    }

    minutesToTime(minutes) {
        const h = Math.floor(minutes / 60);
        const m = minutes % 60;
        return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
    }

    schedule(tasks) {
        const timeline = new Array(this.totalMinutes).fill(null);
        for (let i = 0; i < this.dayStart; i++) timeline[i] = 'REST';
        for (let i = this.dayEnd; i < this.totalMinutes; i++) timeline[i] = 'REST';

        const scheduledTasks = [];
        const unscheduledTasks = [];

        const fixedTasks = tasks.filter(t => t.fixed);
        const flexibleTasks = tasks.filter(t => !t.fixed)
            .sort((a, b) => {
                if (a.priority !== b.priority) return a.priority - b.priority;
                return b.duration - a.duration;
            });

        for (const task of fixedTasks) {
            const start = this.timeToMinutes(task.startTime);
            const end = start + task.duration;
            let canPlace = true;
            for (let i = start; i < end; i++) {
                if (i >= this.totalMinutes || timeline[i] !== null) {
                    canPlace = false;
                    break;
                }
            }
            if (canPlace) {
                for (let i = start; i < end; i++) timeline[i] = task.id;
                scheduledTasks.push({ ...task, start, end, actualDuration: task.duration });
            } else {
                unscheduledTasks.push({ ...task, error: 'Kolizja' });
            }
        }

        for (const task of flexibleTasks) {
            let remainingDuration = task.duration;
            let currentTaskParts = [];
            for (let i = this.dayStart; i < this.dayEnd && remainingDuration > 0; i++) {
                if (timeline[i] === null) {
                    let gapStart = i;
                    let gapEnd = i;
                    while (gapEnd < this.dayEnd && timeline[gapEnd] === null && (gapEnd - gapStart) < remainingDuration) {
                        gapEnd++;
                    }
                    const partDuration = gapEnd - gapStart;
                    if (partDuration > 0) {
                        for (let j = gapStart; j < gapEnd; j++) timeline[j] = task.id;
                        currentTaskParts.push({ ...task, start: gapStart, end: gapEnd, actualDuration: partDuration, isSplitPart: true });
                        remainingDuration -= partDuration;
                        i = gapEnd - 1;
                    }
                }
            }
            if (remainingDuration === 0) {
                if (currentTaskParts.length === 1) {
                    currentTaskParts[0].isSplitPart = false;
                    scheduledTasks.push(currentTaskParts[0]);
                } else {
                    scheduledTasks.push(...currentTaskParts);
                }
            } else {
                currentTaskParts.forEach(part => { for (let j = part.start; j < part.end; j++) timeline[j] = null; });
                unscheduledTasks.push({ ...task, error: 'Brak miejsca' });
            }
        }
        return { scheduledTasks, unscheduledTasks };
    }
}

class DailyPlanerApp {
    constructor() {
        this.tasks = JSON.parse(localStorage.getItem('tasks')) || [];
        this.dayStart = localStorage.getItem('dayStart') || '08:00';
        this.dayEnd = localStorage.getItem('dayEnd') || '22:00';

        this.initElements();
        this.initEventListeners();
        this.render();
    }

    initElements() {
        this.form = document.getElementById('task-form');
        this.nameInput = document.getElementById('task-name');
        this.durationInput = document.getElementById('task-duration');
        this.priorityInput = document.getElementById('task-priority');
        this.fixedCheckbox = document.getElementById('task-fixed');
        this.fixedTimeContainer = document.getElementById('fixed-time-container');
        this.fixedTimeInput = document.getElementById('task-time');
        this.endTimeInput = document.getElementById('task-end-time');
        this.dayStartInput = document.getElementById('day-start');
        this.dayEndInput = document.getElementById('day-end');
        this.taskList = document.getElementById('task-list');
        this.timelineGrid = document.getElementById('timeline-grid');
        this.generateBtn = document.getElementById('generate-btn');
        this.clearBtn = document.getElementById('clear-btn');
        this.statsText = document.getElementById('stats');
        this.currentDateText = document.getElementById('current-date');

        if (this.dayStartInput) this.dayStartInput.value = this.dayStart;
        if (this.dayEndInput) this.dayEndInput.value = this.dayEnd;
        if (this.currentDateText) {
            this.currentDateText.innerText = new Date().toLocaleDateString('pl-PL', { 
                weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' 
            });
        }
    }

    initEventListeners() {
        if (this.fixedCheckbox) {
            this.fixedCheckbox.addEventListener('change', (e) => {
                this.fixedTimeContainer.classList.toggle('hidden', !e.target.checked);
            });
        }

        if (this.form) {
            this.form.addEventListener('submit', (e) => {
                e.preventDefault();
                this.addTask();
                return false;
            });
        }

        if (this.generateBtn) this.generateBtn.addEventListener('click', () => this.generatePlan());
        if (this.clearBtn) this.clearBtn.addEventListener('click', () => this.clearAll());
        
        if (this.fixedTimeInput) {
            this.fixedTimeInput.addEventListener('change', () => this.updateDurationFromInterval());
        }
        if (this.endTimeInput) {
            this.endTimeInput.addEventListener('change', () => this.updateDurationFromInterval());
        }
        if (this.durationInput) {
            this.durationInput.addEventListener('change', () => this.updateEndTimeFromDuration());
        }

        if (this.dayStartInput) {
            this.dayStartInput.addEventListener('change', (e) => {
                this.dayStart = e.target.value;
                localStorage.setItem('dayStart', this.dayStart);
                this.generatePlan();
            });
        }

        if (this.dayEndInput) {
            this.dayEndInput.addEventListener('change', (e) => {
                this.dayEnd = e.target.value;
                localStorage.setItem('dayEnd', this.dayEnd);
                this.generatePlan();
            });
        }
    }

    updateDurationFromInterval() {
        if (!this.fixedTimeInput.value || !this.endTimeInput.value) return;
        
        const start = this.timeToMin(this.fixedTimeInput.value);
        const end = this.timeToMin(this.endTimeInput.value);
        
        if (end > start) {
            this.durationInput.value = end - start;
        }
    }

    updateEndTimeFromDuration() {
        if (!this.fixedTimeInput.value || !this.durationInput.value) return;
        
        const start = this.timeToMin(this.fixedTimeInput.value);
        const end = start + parseInt(this.durationInput.value);
        
        if (end < 1440) {
            this.endTimeInput.value = this.minToTime(end);
        }
    }

    timeToMin(timeStr) {
        const [h, m] = timeStr.split(':').map(Number);
        return h * 60 + m;
    }

    minToTime(min) {
        const h = Math.floor(min / 60);
        const m = min % 60;
        return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
    }

    addTask() {
        if (!this.nameInput.value.trim()) return;

        let duration = parseInt(this.durationInput.value);
        let startTime = this.fixedTimeInput.value;

        if (this.fixedCheckbox.checked) {
            if (!startTime || !this.endTimeInput.value) {
                alert('Podaj godzinę rozpoczęcia i zakończenia dla zadania stałego.');
                return;
            }
            const start = this.timeToMin(startTime);
            const end = this.timeToMin(this.endTimeInput.value);
            if (end <= start) {
                alert('Godzina zakończenia musi być po godzinie rozpoczęcia.');
                return;
            }
            duration = end - start;
        }

        const task = {
            id: Date.now().toString(),
            name: this.nameInput.value,
            duration: duration,
            priority: parseInt(this.priorityInput.value),
            fixed: this.fixedCheckbox.checked,
            startTime: startTime
        };

        this.tasks.push(task);
        this.saveTasks();
        this.nameInput.value = ''; 
        this.render();
    }

    removeTask(id) {
        this.tasks = this.tasks.filter(t => t.id !== id);
        this.saveTasks();
        this.render();
    }

    saveTasks() {
        localStorage.setItem('tasks', JSON.stringify(this.tasks));
    }

    clearAll() {
        if (confirm('Czy na pewno chcesz usunąć wszystkie zadania?')) {
            this.tasks = [];
            this.saveTasks();
            this.render();
        }
    }

    generatePlan() {
        const scheduler = new Scheduler(this.dayStart, this.dayEnd);
        const { scheduledTasks, unscheduledTasks } = scheduler.schedule(this.tasks);
        this.renderTimeline(scheduledTasks, scheduler);
    }

    render() {
        this.renderTaskList();
        this.generatePlan();
        if (window.lucide) window.lucide.createIcons();
    }

    renderTaskList() {
        if (!this.taskList) return;
        this.taskList.innerHTML = '';
        this.tasks.forEach(task => {
            const li = document.createElement('li');
            li.className = 'task-item';
            li.innerHTML = `
                <div class="task-info">
                    <h4>${task.name}</h4>
                    <p>${task.duration} min | ${this.getPriorityLabel(task.priority)} ${task.fixed ? '| ' + task.startTime : ''}</p>
                </div>
                <button class="btn-icon-danger" onclick="window.app.removeTask('${task.id}')">
                    <i data-lucide="trash-2"></i>
                </button>
            `;
            this.taskList.appendChild(li);
        });
    }

    getPriorityLabel(p) {
        return p === 1 ? 'Wysoki' : p === 2 ? 'Średni' : 'Niski';
    }

    renderTimeline(scheduledTasks, scheduler) {
        if (!this.timelineGrid) return;
        this.timelineGrid.innerHTML = '';
        
        const startHour = parseInt(this.dayStart.split(':')[0]);
        const endHour = Math.min(23, parseInt(this.dayEnd.split(':')[0]) + 1);

        for (let h = startHour; h <= endHour; h++) {
            const row = document.createElement('div');
            row.className = 'time-row';
            row.innerHTML = `
                <div class="time-label">${h.toString().padStart(2, '0')}:00</div>
                <div class="time-slots"></div>
            `;
            this.timelineGrid.appendChild(row);
        }

        if (this.tasks.length === 0) {
            this.statsText.innerText = 'Brak zadań';
            return;
        }

        const timelineStartMin = startHour * 60;
        scheduledTasks.forEach(task => {
            const taskDiv = document.createElement('div');
            taskDiv.className = `scheduled-task ${task.fixed ? 'fixed' : ''} ${task.isSplitPart ? 'split' : ''}`;
            const minFromStart = task.start - timelineStartMin;
            const top = (minFromStart / 60) * 80;
            const height = (task.actualDuration / 60) * 80;
            taskDiv.style.top = `${top}px`;
            taskDiv.style.height = `${height}px`;
            taskDiv.innerHTML = `
                <h4>${task.name} ${task.isSplitPart ? '<small>(Część)</small>' : ''}</h4>
                <div class="time">${scheduler.minutesToTime(task.start)} - ${scheduler.minutesToTime(task.end)}</div>
            `;
            this.timelineGrid.appendChild(taskDiv);
        });

        const totalWorkTime = scheduledTasks.reduce((acc, t) => acc + t.actualDuration, 0);
        const dayCapacity = (scheduler.dayEnd - scheduler.dayStart);
        const fillPercent = Math.round((totalWorkTime / dayCapacity) * 100) || 0;
        this.statsText.innerText = `Wypełnienie: ${fillPercent}% (${totalWorkTime} / ${dayCapacity} min)`;
    }
}

// Inicjalizacja po załadowaniu DOM
document.addEventListener('DOMContentLoaded', () => {
    window.app = new DailyPlanerApp();
});
