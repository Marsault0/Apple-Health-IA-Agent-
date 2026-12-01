/**
 * Coach Sportif IA - Main Application Entry Point
 * Initializes all modules, handles navigation, UI updates, and event binding
 */

import { storage, STORAGE_KEYS, DEFAULT_USER_PROFILE } from './storage.js';
import { planner, ProgramPlanner, MesocyclePhase, ExerciseCategory, MuscleGroup, ProgressionType, PHASE_CONFIG } from './planner.js';
import {
    renderReadinessGauge,
    renderReadinessTrend,
    renderVolumeChart,
    renderExerciseProgression,
    renderMuscleVolume,
    renderBodyCompTrend as renderBodyCompTrendChart,
    renderReadinessRadar,
    renderMacroPie,
    renderHydrationProgress,
    renderCardioTrend,
    destroyAllCharts,
    chartInstances
} from './charts.js';
import { stravaImporter } from './strava-importer.js';

let currentTab = 'dashboard';
let currentWorkoutDate = new Date().toISOString().split('T')[0];
let currentNutritionDate = new Date().toISOString().split('T')[0];
let currentProgramView = null;

async function init() {
    console.log('[Coach IA] Initializing...');
    await initializeDefaults();
    setupTabNavigation();
    setupDashboard();
    setupTodayTab();
    setupLogTab();
    setupMetricsTabs();
    setupNutritionTab();
    setupAnalysisTab();
    setupProgramTab();
    setupSettingsTab();
    setupModals();
    renderAll();
    setupStorageSubscriptions();
    applyTheme(storage.getSettings().theme);
    console.log('[Coach IA] Ready');
}

function initializeDefaults() {
    const profile = storage.getUserProfile();
    if (!profile.profile.name) {
        storage.setUserProfile(DEFAULT_USER_PROFILE);
    }
    if (storage.getExerciseCatalog().length === 0) {
        storage.setExerciseCatalog(planner.exerciseCatalog);
    }
    if (!storage.getTrainingProgram()) {
        generateAndSaveProgram();
    }
    // Load nutrition toggle from settings
    const settings = storage.getSettings();
    if (settings.showNutrition === undefined) {
        storage.updateSetting('showNutrition', true);
    }
    updateNutritionTabVisibility(settings.showNutrition);
}

function setupStorageSubscriptions() {
    storage.subscribe(STORAGE_KEYS.WORKOUT_SESSIONS, () => renderAll());
    storage.subscribe(STORAGE_KEYS.BODY_METRICS, () => renderAll());
    storage.subscribe(STORAGE_KEYS.RECOVERY_METRICS, () => renderAll());
    storage.subscribe(STORAGE_KEYS.NUTRITION_LOGS, () => renderAll());
    storage.subscribe(STORAGE_KEYS.TRAINING_PROGRAM, () => renderProgramTab());
    storage.subscribe(STORAGE_KEYS.USER_PROFILE, () => renderAll());
    storage.subscribe(STORAGE_KEYS.SETTINGS, (settings) => {
        applyTheme(settings.theme);
        if (settings.showNutrition !== undefined) {
            updateNutritionTabVisibility(settings.showNutrition);
        }
    });
}

function setupTabNavigation() {
    document.querySelectorAll('.nav-link').forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const tab = link.dataset.tab;
            switchTab(tab);
        });
    });
}

function switchTab(tabName) {
    document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
    document.querySelector(`.nav-link[data-tab="${tabName}"]`)?.classList.add('active');
    document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
    document.getElementById(`tab-${tabName}`)?.classList.add('active');
    currentTab = tabName;
    switch (tabName) {
        case 'dashboard': renderDashboard(); break;
        case 'today': renderTodayTab(); break;
        case 'log': renderLogTab(); break;
        case 'metrics': renderMetricsTab(); break;
        case 'nutrition': renderNutritionTab(); break;
        case 'analysis': renderAnalysisTab(); break;
        case 'program': renderProgramTab(); break;
        case 'settings': renderSettingsTab(); break;
    }
}

function renderAll() {
    renderDashboard();
    renderTodayTab();
    renderLogTab();
    renderMetricsTab();
    renderNutritionTab();
    renderAnalysisTab();
    renderProgramTab();
    renderSettingsTab();
}

function applyTheme(theme) {
    if (theme === 'system') {
        document.documentElement.removeAttribute('data-theme');
    } else {
        document.documentElement.setAttribute('data-theme', theme);
    }
    window.dispatchEvent(new Event('themechange'));
}

function updateNutritionTabVisibility(show) {
    const navLink = document.getElementById('nav-nutrition');
    const tabContent = document.getElementById('tab-nutrition');
    if (navLink) navLink.style.display = show ? '' : 'none';
    if (tabContent) tabContent.style.display = show ? '' : 'none';
    // If nutrition is hidden and we're on that tab, switch to dashboard
    if (!show && currentTab === 'nutrition') {
        switchTab('dashboard');
    }
}

// ========================================
// Helpers
// ========================================

function formatDate(dateStr) {
    const d = new Date(dateStr);
    return d.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit' });
}

function getReadinessClass(score) {
    if (score >= 85) return 'readiness-excellent';
    if (score >= 70) return 'readiness-good';
    if (score >= 55) return 'readiness-moderate';
    if (score >= 40) return 'readiness-low';
    return 'readiness-critical';
}

function calculateReadiness(factors) {
    if (!factors) return null;
    const weights = { sleep_quality: 0.25, hrv_score: 0.2, fatigue: 0.15, soreness: 0.1, motivation: 0.1, stress: 0.1, acwr: 0.1 };
    let score = 0;
    let totalWeight = 0;
    for (const [key, weight] of Object.entries(weights)) {
        const v = factors[key];
        if (v === undefined) continue;
        let normalized = v;
        if (['fatigue', 'soreness', 'stress', 'acwr'].includes(key)) normalized = 10 - v;
        score += normalized * weight * 10;
        totalWeight += weight;
    }
    return totalWeight > 0 ? Math.round(score / totalWeight) : null;
}

// ========================================
// Dashboard
// ========================================

function renderDashboard() {
    const sessions = storage.getWorkoutSessions();
    const bodyMetrics = storage.getBodyMetrics();
    const recoveryMetrics = storage.getRecoveryMetrics();
    const nutritionLogs = storage.getNutritionLogs();
    const profile = storage.getUserProfile().profile;

    // Separate strength and cardio sessions
    const strengthSessions = sessions.filter(s => s.workout_type === 'strength' || s.type === 'strength');
    const cardioSessions = sessions.filter(s => s.workout_type === 'cardio' || s.type === 'cardio');

    // Stats cards - Strength
    const weekAgo = new Date(); weekAgo.setDate(weekAgo.getDate() - 7);
    const thisWeekStrength = strengthSessions.filter(s => new Date(s.date) >= weekAgo);
    const thisWeekCardio = cardioSessions.filter(s => new Date(s.date) >= weekAgo);
    const weeklyVolume = thisWeekStrength.reduce((sum, s) => sum + (s.total_volume_kg || 0), 0);

    // Cardio stats
    const weeklyDistance = thisWeekCardio.reduce((sum, s) => {
        const dist = s.exercises?.[0]?.completed_sets?.[0]?.distance_km || 0;
        return sum + dist;
    }, 0);
    const weeklyDuration = thisWeekCardio.reduce((sum, s) => sum + (s.duration_min || 0), 0);
    const weeklyCardioCount = thisWeekCardio.length;

    // Average pace (weighted by distance)
    let avgPace = null;
    if (weeklyDistance > 0) {
        const totalPaceSec = thisWeekCardio.reduce((sum, s) => {
            const set = s.exercises?.[0]?.completed_sets?.[0];
            if (set?.pace) {
                const [min, sec] = set.pace.split(':').map(Number);
                return sum + (min * 60 + sec) * (set.distance_km || 0);
            }
            return sum;
        }, 0);
        const avgSec = Math.round(totalPaceSec / weeklyDistance);
        avgPace = `${Math.floor(avgSec / 60)}:${(avgSec % 60).toString().padStart(2, '0')}`;
    }

    // Average heart rate
    const hrSessions = thisWeekCardio.filter(s => s.exercises?.[0]?.completed_sets?.[0]?.avg_heartrate);
    const avgHR = hrSessions.length ? Math.round(hrSessions.reduce((sum, s) => sum + (s.exercises[0].completed_sets[0].avg_heartrate || 0), 0) / hrSessions.length) : null;

    const recentRecovery = recoveryMetrics.slice(0, 7);
    const avgSleep = recentRecovery.length ? recentRecovery.reduce((sum, r) => sum + (r.sleep_hours || 0), 0) / recentRecovery.length : 0;
    const avgProtein = nutritionLogs.filter(l => new Date(l.date) >= weekAgo).reduce((sum, l) => sum + (l.protein_g || 0), 0) / 7;

    // Progression count (exercises with improving 1RM trend)
    let progressCount = 0;
    const exerciseCatalog = storage.getExerciseCatalog();
    exerciseCatalog.forEach(ex => {
        const data = sessions.flatMap(s => s.exercises?.filter(e => e.exercise_id === ex.id && e.completed_sets) || []);
        if (data.length >= 4) {
            const recent = data.slice(0, 2).reduce((sum, d) => sum + (d.completed_sets?.[0]?.weight_kg || 0), 0) / 2;
            const older = data.slice(2, 4).reduce((sum, d) => sum + (d.completed_sets?.[0]?.weight_kg || 0), 0) / 2;
            if (recent > older * 1.02) progressCount++;
        }
    });

    // Plateaus
    let plateaus = 0;
    exerciseCatalog.forEach(ex => {
        const data = sessions.flatMap(s => s.exercises?.filter(e => e.exercise_id === ex.id && e.completed_sets) || []);
        if (data.length >= 6) {
            const recent = data.slice(0, 3);
            const sameWeight = recent.every(d => d.completed_sets?.[0]?.weight_kg === recent[0].completed_sets?.[0]?.weight_kg);
            const sameReps = recent.every(d => d.completed_sets?.[0]?.reps === recent[0].completed_sets?.[0]?.reps);
            if (sameWeight && sameReps) plateaus++;
        }
    });

    // Update stat cards
    document.getElementById('stat-workouts-week').textContent = thisWeekStrength.length + thisWeekCardio.length;
    document.getElementById('stat-volume-week').textContent = weeklyVolume > 0 ? `${Math.round(weeklyVolume).toLocaleString()} kg` : (weeklyDistance > 0 ? `${weeklyDistance.toFixed(1)} km` : '--');
    document.getElementById('stat-progress-count').textContent = progressCount;
    document.getElementById('stat-sleep-avg').textContent = avgSleep ? `${avgSleep.toFixed(1)}h` : '--h';
    document.getElementById('stat-protein-avg').textContent = avgProtein ? `${Math.round(avgProtein)}g` : '--g';
    document.getElementById('stat-plateaus').textContent = plateaus;

    // Add cardio stats if any cardio sessions
    const statsGrid = document.getElementById('stats-grid');
    if (weeklyCardioCount > 0 && !document.getElementById('stat-cardio-distance')) {
        // Add cardio stat cards dynamically
        const cardioCards = `
            <article class="stat-card" id="stat-cardio-distance">
                <div class="stat-info">
                    <span class="stat-value">${weeklyDistance.toFixed(1)}</span>
                    <span class="stat-label">Distance (km) - 7j</span>
                </div>
            </article>
            <article class="stat-card" id="stat-cardio-duration">
                <div class="stat-info">
                    <span class="stat-value">${weeklyDuration} min</span>
                    <span class="stat-label">Temps cardio - 7j</span>
                </div>
            </article>
            <article class="stat-card" id="stat-cardio-pace">
                <div class="stat-info">
                    <span class="stat-value">${avgPace || '--'}</span>
                    <span class="stat-label">Allure moy. (min/km)</span>
                </div>
            </article>
            <article class="stat-card" id="stat-cardio-hr">
                <div class="stat-info">
                    <span class="stat-value">${avgHR || '--'}</span>
                    <span class="stat-label">FC moy. (bpm)</span>
                </div>
            </article>
        `;
        statsGrid.insertAdjacentHTML('beforeend', cardioCards);
    } else if (weeklyCardioCount > 0) {
        // Update existing cardio cards
        document.getElementById('stat-cardio-distance').querySelector('.stat-value').textContent = weeklyDistance.toFixed(1);
        document.getElementById('stat-cardio-duration').querySelector('.stat-value').textContent = `${weeklyDuration} min`;
        document.getElementById('stat-cardio-pace').querySelector('.stat-value').textContent = avgPace || '--';
        document.getElementById('stat-cardio-hr').querySelector('.stat-value').textContent = avgHR || '--';
    } else {
        // Remove cardio cards if no cardio
        ['stat-cardio-distance', 'stat-cardio-duration', 'stat-cardio-pace', 'stat-cardio-hr'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.remove();
        });
    }

    // Readiness badge
    const latestRecovery = recoveryMetrics[0];
    const readinessScore = latestRecovery?.readiness_score ?? calculateReadiness(latestRecovery?.factors);
    const badge = document.getElementById('readiness-badge');
    const scoreEl = document.getElementById('readiness-score');
    if (readinessScore !== null) {
        scoreEl.textContent = readinessScore;
        badge.className = 'readiness-badge ' + getReadinessClass(readinessScore);
    } else {
        scoreEl.textContent = '--';
        badge.className = 'readiness-badge';
    }

    // Charts
    renderReadinessGauge('chart-readiness-gauge', readinessScore || 50);
    renderVolumeChart('chart-weekly-volume', 4);
    renderReadinessTrend('chart-readiness-trend', 14);
    renderCardioTrend('chart-cardio-trend', 4);

    // Today's advice
    renderTodayAdvice();

    // Recent workouts
    renderRecentWorkouts();
}

function renderTodayAdvice() {
    const advice = generateAdvice();
    const container = document.getElementById('today-advice');
    const countEl = document.getElementById('advice-count');
    countEl.textContent = advice.length;
    if (advice.length === 0) {
        container.innerHTML = '<p class="text-muted text-center py-2">Aucun conseil pour aujourd\'hui</p>';
        return;
    }
    container.innerHTML = advice.map(a => `
        <div class="advice-item" style="padding: var(--space-sm); border-left: 3px solid var(--color-${a.type}); background: var(--color-${a.type}-light); border-radius: var(--radius-md); margin-bottom: var(--space-xs); cursor: pointer;" data-advice="${a.id}">
            <strong>${a.title}</strong>
            <p style="margin: 4px 0 0; font-size: 0.875rem; color: var(--text-secondary);">${a.message}</p>
        </div>
    `).join('');

    container.querySelectorAll('.advice-item').forEach(el => {
        el.addEventListener('click', () => openAdviceModal(el.dataset.advice));
    });
}

function generateAdvice() {
    const advice = [];
    const recovery = storage.getRecoveryMetrics()[0];
    const body = storage.getBodyMetrics()[0];
    const sessions = storage.getWorkoutSessions();
    const nutrition = storage.getNutritionLogsByDate(new Date().toISOString().split('T')[0]);
    const profile = storage.getUserProfile().profile;

    if (recovery) {
        const f = recovery.factors || {};
        if (f.sleep_quality <= 5) advice.push({ id: 'sleep', type: 'warning', title: 'Sommeil insuffisant', message: `QualitÃ© ${f.sleep_quality}/10. Vise 7-9h de sommeil de qualitÃ©.` });
        if (f.hrv_score && f.hrv_score <= 4) advice.push({ id: 'hrv', type: 'danger', title: 'HRV basse', message: 'Ton systÃ¨me nerveux est fatiguÃ©. PrivilÃ©gie rÃ©cupÃ©ration active.' });
        if (f.fatigue >= 7) advice.push({ id: 'fatigue', type: 'warning', title: 'Fatigue Ã©levÃ©e', message: 'Envisage une sÃ©ance plus lÃ©gÃ¨re ou un jour de repos.' });
        if (f.stress >= 7) advice.push({ id: 'stress', type: 'warning', title: 'Stress Ã©levÃ©', message: 'Respiration, marche, ou sÃ©ance mobilitÃ© recommandÃ©e.' });
        if (f.motivation <= 4) advice.push({ id: 'motivation', type: 'info', title: 'Motivation basse', message: 'Fais juste l\'Ã©chauffement, souvent Ã§a repart.' });
    }

    if (body) {
        const daysSinceWeigh = body.date ? Math.floor((new Date() - new Date(body.date)) / 86400000) : 999;
        if (daysSinceWeigh > 14) advice.push({ id: 'weigh', type: 'info', title: 'Mesure corps', message: 'DerniÃ¨re pesÃ©e > 14j. Pense Ã  te peser ce matin.' });
    }

    const todaySessions = sessions.filter(s => s.date === new Date().toISOString().split('T')[0]);
    if (todaySessions.length === 0) {
        const program = storage.getTrainingProgram();
        if (program) {
            const todayWorkout = planner.generateWorkoutForDate(new Date().toISOString().split('T')[0], program);
            if (todayWorkout && !todayWorkout.is_rest) {
                advice.push({ id: 'workout', type: 'success', title: 'SÃ©ance planifiÃ©e', message: `${todayWorkout.label} - ${todayWorkout.sessions.length} session(s) au programme.` });
            } else if (todayWorkout?.is_rest) {
                advice.push({ id: 'rest', type: 'info', title: 'Jour de repos', message: 'Profites-en pour rÃ©cupÃ©rer, mobilitÃ©, marche.' });
            }
        }
    }

    const proteinToday = nutrition.reduce((sum, m) => sum + (m.protein_g || 0), 0);
    const targetProtein = profile.weight_kg * (profile.protein_target_g_per_kg || 2.0);
    if (proteinToday < targetProtein * 0.5) {
        advice.push({ id: 'protein', type: 'warning', title: 'ProtÃ©ines basses', message: `${Math.round(proteinToday)}g / ${Math.round(targetProtein)}g cible. Ajoute une source protÃ©inÃ©e.` });
    }

    const waterToday = nutrition.reduce((sum, m) => sum + (m.water_ml || 0), 0);
    if (waterToday < 1500) {
        advice.push({ id: 'water', type: 'info', title: 'Hydratation', message: `${waterToday}ml aujourd'hui. Vise 2.5-3L.` });
    }

    return advice.slice(0, 5);
}

function openAdviceModal(adviceId) {
    const modal = document.getElementById('modal-advice-detail');
    const titleEl = document.getElementById('modal-advice-title');
    const contentEl = document.getElementById('modal-advice-content');
    const advice = generateAdvice().find(a => a.id === adviceId);
    if (!advice) return;
    titleEl.textContent = advice.title;
    contentEl.innerHTML = `<p>${advice.message}</p><hr><p class="text-muted"><small>BasÃ© sur tes donnÃ©es de rÃ©cupÃ©ration, nutrition et programme actuels.</small></p>`;
    modal.showModal();
}

function renderRecentWorkouts() {
    const sessions = storage.getWorkoutSessions().slice(0, 5);
    const container = document.getElementById('recent-workouts');
    if (sessions.length === 0) {
        container.innerHTML = '<p class="text-muted text-center py-2">Aucune sÃ©ance enregistrÃ©e</p>';
        return;
    }
    container.innerHTML = sessions.map(s => `
        <div class="workout-item" style="display: flex; justify-content: space-between; align-items: center; padding: var(--space-sm); border-bottom: 1px solid var(--border-light);">
            <div>
                <strong>${s.workout_name || s.type || 'SÃ©ance'}</strong>
                <span class="text-muted" style="margin-left: var(--space-sm); font-size: 0.875rem;">${formatDate(s.date)}</span>
            </div>
            <div style="display: flex; gap: var(--space-sm); align-items: center; font-size: 0.8125rem; font-family: var(--font-mono);">
                <span>${s.duration_min || 0}min</span>
                <span>${(s.total_volume_kg || 0).toLocaleString()}kg</span>
                <span class="badge" style="background: var(--color-${s.workout_type === 'strength' ? 'primary' : s.workout_type === 'cardio' ? 'info' : 'success'}-light); color: var(--color-${s.workout_type === 'strength' ? 'primary' : s.workout_type === 'cardio' ? 'info' : 'success'});">${s.workout_type || 'strength'}</span>
            </div>
        </div>
    `).join('');
}

function setupDashboard() {
    // No event listeners needed for dashboard (read-only)
}

function setupModals() {
    // Close buttons for all modals
    document.querySelectorAll('[data-close]').forEach(btn => {
        btn.addEventListener('click', () => {
            const modal = btn.closest('dialog');
            if (modal) modal.close();
        });
    });
    // Click backdrop to close
    document.querySelectorAll('dialog').forEach(modal => {
        modal.addEventListener('click', (e) => {
            if (e.target === modal) modal.close();
        });
    });
}

// ========================================
// Today Tab
// ========================================

function renderTodayTab() {
    const program = storage.getTrainingProgram();
    if (!program) {
        document.getElementById('today-workout').innerHTML = '<p class="text-muted text-center py-4">Aucun programme gÃ©nÃ©rÃ©. Va dans <strong>Programme</strong> pour en crÃ©er un.</p>';
        document.getElementById('today-completed').style.display = 'none';
        return;
    }

    // Populate date selector with next 14 days
    populateDateSelector();

    // Render workout for current date
    renderWorkoutForDate(currentWorkoutDate);
}

function populateDateSelector() {
    const select = document.getElementById('workout-date-select');
    const program = storage.getTrainingProgram();
    if (!program) return;

    const startDate = new Date(program.start_date);
    const endDate = new Date(program.end_date);
    const today = new Date();

    let options = '';
    for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
        const dateStr = d.toISOString().split('T')[0];
        const label = d.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit' });
        const isToday = dateStr === today.toISOString().split('T')[0];
        const isSelected = dateStr === currentWorkoutDate;
        options += `<option value="${dateStr}" ${isSelected ? 'selected' : ''}>${label} ${isToday ? '(aujourd\'hui)' : ''}</option>`;
    }
    select.innerHTML = options;
    document.getElementById('workout-date').textContent = new Date(currentWorkoutDate).toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: 'long' });
}

function renderWorkoutForDate(dateStr) {
    const program = storage.getTrainingProgram();
    if (!program) return;

    const workout = planner.generateWorkoutForDate(dateStr, program);
    const sessions = storage.getWorkoutSessions();
    const completedSession = sessions.find(s => s.date === dateStr);

    const workoutContainer = document.getElementById('today-workout');
    const completedContainer = document.getElementById('today-completed');
    const completedDetail = document.getElementById('completed-detail');

    document.getElementById('workout-date').textContent = new Date(dateStr).toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: 'long' });

    if (completedSession) {
        // Show completed workout
        workoutContainer.style.display = 'none';
        completedContainer.style.display = 'block';
        completedDetail.innerHTML = renderCompletedWorkout(completedSession);
        return;
    }

    // Show planned workout
    workoutContainer.style.display = 'block';
    completedContainer.style.display = 'none';

    if (!workout || workout.is_rest) {
        workoutContainer.innerHTML = `
            <div class="workout-header">
                <span class="workout-type rest">Repos</span>
            </div>
            <div style="text-align: center; padding: var(--space-xl); color: var(--text-muted);">
                <p style="font-size: 1.25rem; margin-bottom: var(--space-sm);">ðŸ˜´ Jour de repos</p>
                <p>Profites-en pour rÃ©cupÃ©rer, faire de la mobilitÃ© ou une promenade.</p>
            </div>
        `;
        return;
    }

    workoutContainer.innerHTML = `
        <div class="workout-header">
            <span class="workout-type ${workout.sessions[0]?.type || 'strength'}">${workout.label}</span>
            <div class="workout-focus">
                ${workout.sessions.map(s => `<span>${s.type === 'strength' ? 'ðŸ‹ï¸ Force' : s.type === 'cardio' ? 'ðŸƒ Cardio' : 'ðŸ§˜ MobilitÃ©'}</span>`).join('')}
            </div>
        </div>
        ${workout.sessions.map((session, si) => renderSession(session, si)).join('')}
        <button class="btn-primary" id="btn-log-today-workout" style="width:100%;margin-top:var(--space-lg);">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path>
                <polyline points="17 21 17 13 7 13 7 21"></polyline>
                <polyline points="7 3 7 8 15 8"></polyline>
            </svg>
            Logger cette sÃ©ance
        </button>
    `;

    // Add click handlers for exercise details
    workoutContainer.querySelectorAll('.exercise-header').forEach(header => {
        header.addEventListener('click', () => {
            const card = header.closest('.exercise-card');
            card.classList.toggle('expanded');
        });
    });

    // Log button
    document.getElementById('btn-log-today-workout')?.addEventListener('click', () => {
        currentWorkoutDate = dateStr;
        switchTab('log');
    });
}

function renderSession(session, sessionIndex) {
    if (!session.exercises || session.exercises.length === 0) return '';

    return `
        <div class="exercise-card" data-session="${sessionIndex}">
            ${session.exercises.map((ex, ei) => `
                <div class="exercise-header">
                    <div class="exercise-main">
                        <span class="exercise-order">${ei + 1}</span>
                        <div class="exercise-info">
                            <h4 class="exercise-name">${ex.exercise_name}</h4>
                            <span class="exercise-category">${ex.category || 'strength'}</span>
                        </div>
                    </div>
                    <div class="exercise-targets">
                        ${ex.is_main_lift ? '<span class="target-item"><span class="label">Principal</span></span>' : ''}
                        <span class="target-item"><span class="label">${ex.sets || 3}</span> <span class="value">sÃ©ries</span></span>
                        <span class="target-item"><span class="label">${ex.target_reps || ex.duration_min ? ex.target_reps + ' reps' : ex.duration_min + ' min'}</span></span>
                        ${ex.target_rpe ? `<span class="target-item"><span class="label">RPE</span> <span class="value">${ex.target_rpe}</span></span>` : ''}
                        ${ex.rest_sec ? `<span class="target-item"><span class="label">${ex.rest_sec}s</span> <span class="value">repos</span></span>` : ''}
                    </div>
                    <svg class="exercise-toggle" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
                </div>
                <div class="exercise-details">
                    ${ex.notes ? `<div class="exercise-notes">${ex.notes}</div>` : ''}
                    ${ex.primary_muscles ? `<div class="exercise-muscles">${ex.primary_muscles.map(m => `<span class="muscle-tag">${m}</span>`).join('')}</div>` : ''}
                    ${ex.secondary_muscles && ex.secondary_muscles.length ? `<div class="exercise-muscles" style="margin-top:4px">${ex.secondary_muscles.map(m => `<span class="muscle-tag" style="background:var(--color-info-light);color:var(--color-info)">${m}</span>`).join('')}</div>` : ''}
                </div>
            `).join('')}
        </div>
    `;
}

function renderCompletedWorkout(session) {
    if (!session.exercises || session.exercises.length === 0) return '<p>Aucun dÃ©tail</p>';

    return session.exercises.map(ex => `
        <div style="margin-bottom: var(--space-md); padding: var(--space-md); background: var(--bg-secondary); border-radius: var(--radius-md);">
            <h4 style="margin: 0 0 var(--space-sm);">${ex.exercise_name}</h4>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(80px, 1fr)); gap: var(--space-sm); font-size: 0.875rem;">
                ${ex.completed_sets?.map((set, i) => `
                    <div style="background: var(--bg-card); padding: var(--space-xs); border-radius: var(--radius-sm); text-align: center;">
                        <div style="font-weight: 600; font-family: var(--font-mono);">${set.weight_kg || 0}kg Ã— ${set.reps || 0}</div>
                        <div style="color: var(--text-muted); font-size: 0.75rem;">RPE ${set.rpe || '-'}</div>
                    </div>
                `).join('') || '<span class="text-muted">Non complÃ©tÃ©</span>'}
            </div>
        </div>
    `).join('');
}

function setupTodayTab() {
    const select = document.getElementById('workout-date-select');
    select?.addEventListener('change', (e) => {
        currentWorkoutDate = e.target.value;
        renderWorkoutForDate(currentWorkoutDate);
    });
}

// ========================================
// Log Tab
// ========================================

function renderLogTab() {
    const program = storage.getTrainingProgram();
    if (!program) {
        document.getElementById('log-workout-form').innerHTML = '<p class="text-muted text-center py-4">Aucun programme. Va dans <strong>Programme</strong> pour en crÃ©er un.</p>';
        document.getElementById('log-success').style.display = 'none';
        return;
    }

    const workout = planner.generateWorkoutForDate(currentWorkoutDate, program);
    const sessions = storage.getWorkoutSessions();
    const completedSession = sessions.find(s => s.date === currentWorkoutDate);

    if (completedSession) {
        // Already logged - show success with option to re-log
        document.getElementById('log-workout-form').style.display = 'none';
        showLogSuccess(completedSession);
        return;
    }

    if (!workout || workout.is_rest) {
        document.getElementById('log-workout-form').innerHTML = '<p class="text-muted text-center py-4">Jour de repos â€” rien Ã  logger.</p>';
        document.getElementById('log-success').style.display = 'none';
        return;
    }

    // Show form
    document.getElementById('log-workout-form').style.display = 'block';
    document.getElementById('log-success').style.display = 'none';

    // Build exercise log forms
    let exercisesHtml = '';
    workout.sessions.forEach((session, si) => {
        session.exercises?.forEach((ex, ei) => {
            const sets = ex.sets || 3;
            const targetReps = ex.target_reps || 10;
            const targetRPE = ex.target_rpe || 8;
            let setRows = '';
            for (let s = 0; s < sets; s++) {
                setRows += `
                    <div class="log-set-row" data-exercise="${ex.exercise_id}" data-set="${s}">
                        <span class="log-set-num">SÃ©rie ${s + 1}</span>
                        <div class="log-set-input"><input type="number" step="0.5" min="0" max="500" placeholder="Poids (kg)" data-field="weight"></div>
                        <div class="log-set-input"><input type="number" min="1" max="100" placeholder="Reps" value="${targetReps}" data-field="reps"></div>
                        <div class="log-set-input"><input type="number" step="0.5" min="1" max="10" placeholder="RPE" value="${targetRPE}" data-field="rpe"></div>
                        <div class="log-set-input"><input type="checkbox" data-field="completed" title="ComplÃ©tÃ©e"></div>
                    </div>
                `;
            }
            exercisesHtml += `
                <div class="log-exercise" data-exercise-id="${ex.exercise_id}">
                    <div class="log-exercise-header">
                        <span class="log-exercise-name">${ex.exercise_name}</span>
                        <span class="log-exercise-target">${sets} sÃ©ries Ã— ${targetReps} reps @ RPE ${targetRPE}</span>
                    </div>
                    <div class="log-sets">
                        <div class="log-set-row header">
                            <span class="log-set-num">SÃ©rie</span>
                            <span>Poids (kg)</span>
                            <span>Reps</span>
                            <span>RPE</span>
                            <span style="width:40px">âœ“</span>
                        </div>
                        ${setRows}
                    </div>
                </div>
            `;
        });
    });

    document.getElementById('log-exercises').innerHTML = exercisesHtml;

    // Reset session meta to defaults
    document.getElementById('log-duration').value = workout.sessions.reduce((sum, s) => sum + (s.exercises?.length || 0) * 5, 45);
    document.getElementById('log-session-rpe').value = 7;
    document.getElementById('log-rpe-value').textContent = 7;
    document.getElementById('log-mood-pre').value = 7;
    document.getElementById('log-mood-pre-value').textContent = 7;
    document.getElementById('log-mood-post').value = 7;
    document.getElementById('log-mood-post-value').textContent = 7;
    document.getElementById('log-sleep').value = '';
    document.getElementById('log-hrv').value = '';
}

function showLogSuccess(session) {
    document.getElementById('log-workout-form').style.display = 'none';
    const successDiv = document.getElementById('log-success');
    successDiv.style.display = 'block';
    const summary = session.exercises?.map(ex => {
        const vol = ex.completed_sets?.reduce((sum, set) => sum + (set.weight_kg || 0) * (set.reps || 0), 0) || 0;
        return `${ex.exercise_name}: ${vol.toLocaleString()} kg`;
    }).join('<br>') || 'SÃ©ance enregistrÃ©e';
    document.getElementById('log-summary').innerHTML = summary;
}

function setupLogTab() {
    // Range output updates
    ['log-session-rpe', 'log-mood-pre', 'log-mood-post'].forEach(id => {
        const input = document.getElementById(id);
        const output = document.getElementById(id + '-value');
        input?.addEventListener('input', () => output.textContent = input.value);
    });

    // Save workout button
    document.getElementById('btn-save-workout')?.addEventListener('click', saveWorkout);

    // Log another button
    document.getElementById('btn-log-another')?.addEventListener('click', () => {
        document.getElementById('log-success').style.display = 'none';
        document.getElementById('log-workout-form').style.display = 'block';
    });

    // Strava import
    document.getElementById('btn-import-strava')?.addEventListener('click', () => {
        document.getElementById('strava-file-input').click();
    });
    document.getElementById('strava-file-input')?.addEventListener('change', handleStravaImport);
}

function saveWorkout() {
    const program = storage.getTrainingProgram();
    const workout = planner.generateWorkoutForDate(currentWorkoutDate, program);
    if (!workout || workout.is_rest) return;

    // Collect exercise data
    const exercises = [];
    const exerciseCards = document.querySelectorAll('.log-exercise');
    exerciseCards.forEach(card => {
        const exerciseId = card.dataset.exerciseId;
        const planEx = workout.sessions.flatMap(s => s.exercises).find(e => e.exercise_id === exerciseId);
        if (!planEx) return;

        const sets = [];
        card.querySelectorAll('.log-set-row[data-set]').forEach(row => {
            const weight = parseFloat(row.querySelector('[data-field="weight"]').value) || 0;
            const reps = parseInt(row.querySelector('[data-field="reps"]').value) || 0;
            const rpe = parseFloat(row.querySelector('[data-field="rpe"]').value) || 0;
            const completed = row.querySelector('[data-field="completed"]').checked;
            if (completed || weight > 0 || reps > 0) {
                sets.push({ weight_kg: weight, reps, rpe, completed });
            }
        });

        if (sets.length > 0) {
            exercises.push({
                exercise_id: exerciseId,
                exercise_name: planEx.exercise_name,
                order: planEx.order,
                sets: planEx.sets,
                target_reps: planEx.target_reps,
                target_rpe: planEx.target_rpe,
                rest_sec: planEx.rest_sec,
                is_main_lift: planEx.is_main_lift,
                completed_sets: sets
            });
        }
    });

    // Session meta
    const duration = parseInt(document.getElementById('log-duration').value) || 60;
    const sessionRPE = parseFloat(document.getElementById('log-session-rpe').value) || 7;
    const moodPre = parseInt(document.getElementById('log-mood-pre').value) || 7;
    const moodPost = parseInt(document.getElementById('log-mood-post').value) || 7;
    const sleep = parseFloat(document.getElementById('log-sleep').value) || null;
    const hrv = parseInt(document.getElementById('log-hrv').value) || null;

    // Calculate total volume
    const totalVolume = exercises.reduce((sum, ex) => sum + ex.completed_sets.reduce((s, set) => s + (set.weight_kg || 0) * (set.reps || 0), 0), 0);

    // Create session object
    const session = {
        date: currentWorkoutDate,
        workout_name: workout.label,
        workout_type: workout.sessions[0]?.type || 'strength',
        type: workout.sessions[0]?.type || 'strength',
        duration_min: duration,
        avg_rpe: sessionRPE,
        total_volume_kg: totalVolume,
        exercises,
        mood_pre: moodPre,
        mood_post: moodPost,
        sleep_hours: sleep,
        hrv: hrv,
        status: 'completed'
    };

    // Save
    storage.addWorkoutSession(session);

    // Also save recovery metric for today if sleep/hrv provided
    if (sleep || hrv) {
        const recovery = storage.getRecoveryMetrics().find(m => m.date === currentWorkoutDate);
        const recoveryData = {
            date: currentWorkoutDate,
            sleep_hours: sleep,
            hrv: hrv,
            mood_pre: moodPre,
            mood_post: moodPost,
            session_rpe: sessionRPE
        };
        if (recovery) {
            storage.updateRecoveryMetric(recovery.id, recoveryData);
        } else {
            storage.addRecoveryMetric(recoveryData);
        }
    }

    // Show success
    showLogSuccess(session);
}

// ========================================
// Metrics Tab
// ========================================

function renderMetricsTab() {
    // Set default dates to today
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('body-date').value = today;
    document.getElementById('rec-date').value = today;

    renderBodyMetrics();
    renderRecoveryMetrics();
}

function renderBodyMetrics() {
    // History table
    const metrics = storage.getBodyMetrics();
    const tbody = document.getElementById('body-history-tbody');
    tbody.innerHTML = metrics.map(m => `
        <tr>
            <td>${formatDate(m.date)}</td>
            <td>${m.weight_kg ? m.weight_kg.toFixed(1) : 'â€”'}</td>
            <td>${m.body_fat_pct ? m.body_fat_pct.toFixed(1) : 'â€”'}</td>
            <td>${m.waist_cm ? m.waist_cm.toFixed(1) : 'â€”'}</td>
            <td>${m.hip_cm ? m.hip_cm.toFixed(1) : 'â€”'}</td>
            <td>${m.chest_cm ? m.chest_cm.toFixed(1) : 'â€”'}</td>
            <td>${m.arm_cm ? m.arm_cm.toFixed(1) : 'â€”'}</td>
            <td>${m.thigh_cm ? m.thigh_cm.toFixed(1) : 'â€”'}</td>
            <td>${m.method || 'â€”'}</td>
            <td><button class="btn-outline" style="padding:2px 8px;font-size:0.75rem" onclick="deleteBodyMetric('${m.id}')">ðŸ—‘ï¸</td>
        </tr>
    `).join('') || '<tr><td colspan="10" class="text-center text-muted py-3">Aucune mesure</td></tr>';
}

function renderRecoveryMetrics() {
    // History table (last 14 days)
    const metrics = storage.getRecoveryMetrics().slice(0, 14);
    const tbody = document.getElementById('recovery-history-tbody');
    tbody.innerHTML = metrics.map(m => {
        const f = m.factors || {};
        const readiness = m.readiness_score ?? calculateReadiness(f);
        const readinessClass = readiness ? getReadinessClass(readiness) : '';
        return `
            <tr>
                <td>${formatDate(m.date)}</td>
                <td>${m.sleep_hours ? m.sleep_hours.toFixed(1) + 'h' : 'â€”'}</td>
                <td>${f.sleep_quality ?? 'â€”'}/10</td>
                <td>${m.hrv ?? 'â€”'}</td>
                <td>${m.resting_hr ?? 'â€”'}</td>
                <td>${f.fatigue ?? 'â€”'}/10</td>
                <td>${f.soreness ?? 'â€”'}/10</td>
                <td>${f.motivation ?? 'â€”'}/10</td>
                <td>${f.stress ?? 'â€”'}/10</td>
                <td><span class="badge ${readinessClass}" style="font-size:0.75rem">${readiness ?? 'â€”'}</span></td>
                <td><button class="btn-outline" style="padding:2px 8px;font-size:0.75rem" onclick="deleteRecoveryMetric('${m.id}')">ðŸ—‘ï¸</td>
            </tr>
        `;
    }).join('') || '<tr><td colspan="11" class="text-center text-muted py-3">Aucune rÃ©cupÃ©ration</td></tr>';
}

function setupMetricsTabs() {
    // Sub-tab switching
    document.querySelectorAll('.metrics-tab').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.metrics-tab').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            document.querySelectorAll('.metric-panel').forEach(p => p.classList.remove('active'));
            document.getElementById(`metric-${btn.dataset.metricTab}`).classList.add('active');
        });
    });

    // Range output updates
    ['rec-sleep-quality', 'rec-fatigue', 'rec-soreness', 'rec-motivation', 'rec-stress'].forEach(id => {
        const input = document.getElementById(id);
        const output = document.getElementById(id + '-value');
        input?.addEventListener('input', () => output.textContent = input.value);
    });

    // Real-time readiness preview
    const previewInputs = ['rec-sleep', 'rec-sleep-quality', 'rec-hrv', 'rec-rhr', 'rec-fatigue', 'rec-soreness', 'rec-motivation', 'rec-stress'];
    previewInputs.forEach(id => {
        const el = document.getElementById(id);
        el?.addEventListener('input', updateReadinessPreview);
    });

    // Save buttons
    document.getElementById('btn-save-body')?.addEventListener('click', saveBodyMetric);
    document.getElementById('btn-save-recovery')?.addEventListener('click', saveRecoveryMetric);
}

function updateReadinessPreview() {
    const f = {
        sleep_hours: parseFloat(document.getElementById('rec-sleep').value) || 0,
        sleep_quality: parseInt(document.getElementById('rec-sleep-quality').value) || 0,
        hrv: parseInt(document.getElementById('rec-hrv').value) || null,
        resting_hr: parseInt(document.getElementById('rec-rhr').value) || null,
        fatigue: parseInt(document.getElementById('rec-fatigue').value) || 0,
        soreness: parseInt(document.getElementById('rec-soreness').value) || 0,
        motivation: parseInt(document.getElementById('rec-motivation').value) || 0,
        stress: parseInt(document.getElementById('rec-stress').value) || 0,
    };

    // Convert to factors format for calculateReadiness
    const factors = {
        sleep_quality: f.sleep_quality,
        hrv_score: f.hrv ? Math.min(10, Math.max(1, Math.round(f.hrv / 20))) : undefined,
        fatigue: f.fatigue,
        soreness: f.soreness,
        motivation: f.motivation,
        stress: f.stress,
        acwr: undefined // would need workout data
    };

    const readiness = calculateReadiness(factors);
    const previewEl = document.getElementById('preview-readiness');
    if (readiness !== null) {
        previewEl.textContent = readiness;
        previewEl.className = getReadinessClass(readiness);
    } else {
        previewEl.textContent = '--';
        previewEl.className = '';
    }
}

function saveBodyMetric() {
    const date = document.getElementById('body-date').value;
    const weight = parseFloat(document.getElementById('body-weight').value);
    if (!date || !weight) {
        alert('Date et Poids sont obligatoires');
        return;
    }

    const metric = {
        date,
        weight_kg: weight,
        body_fat_pct: parseFloat(document.getElementById('body-fat').value) || null,
        waist_cm: parseFloat(document.getElementById('body-waist').value) || null,
        hip_cm: parseFloat(document.getElementById('body-hip').value) || null,
        chest_cm: parseFloat(document.getElementById('body-chest').value) || null,
        arm_cm: parseFloat(document.getElementById('body-arm').value) || null,
        thigh_cm: parseFloat(document.getElementById('body-thigh').value) || null,
        method: document.getElementById('body-method').value,
        notes: document.getElementById('body-notes').value
    };

    // Check if updating existing
    const existing = storage.getBodyMetrics().find(m => m.date === date);
    if (existing) {
        storage.updateBodyMetric(existing.id, metric);
    } else {
        storage.addBodyMetric(metric);
    }

    // Clear form (keep date)
    ['body-weight', 'body-fat', 'body-waist', 'body-hip', 'body-chest', 'body-arm', 'body-thigh', 'body-notes'].forEach(id => {
        document.getElementById(id).value = '';
    });

    renderBodyMetrics();
    // Dashboard will auto-update via storage subscription
}

function saveRecoveryMetric() {
    const date = document.getElementById('rec-date').value;
    const sleep = parseFloat(document.getElementById('rec-sleep').value);
    if (!date || !sleep) {
        alert('Date et Heures de sommeil sont obligatoires');
        return;
    }

    const factors = {
        sleep_quality: parseInt(document.getElementById('rec-sleep-quality').value),
        hrv_score: parseInt(document.getElementById('rec-hrv').value) ? Math.min(10, Math.max(1, Math.round(parseInt(document.getElementById('rec-hrv').value) / 20))) : undefined,
        fatigue: parseInt(document.getElementById('rec-fatigue').value),
        soreness: parseInt(document.getElementById('rec-soreness').value),
        motivation: parseInt(document.getElementById('rec-motivation').value),
        stress: parseInt(document.getElementById('rec-stress').value),
    };

    const metric = {
        date,
        sleep_hours: sleep,
        sleep_quality: factors.sleep_quality,
        hrv: parseInt(document.getElementById('rec-hrv').value) || null,
        resting_hr: parseInt(document.getElementById('rec-rhr').value) || null,
        factors,
        illness: document.getElementById('rec-illness').checked,
        notes: document.getElementById('rec-notes').value,
        readiness_score: calculateReadiness(factors)
    };

    const existing = storage.getRecoveryMetrics().find(m => m.date === date);
    if (existing) {
        storage.updateRecoveryMetric(existing.id, metric);
    } else {
        storage.addRecoveryMetric(metric);
    }

    // Clear form (keep date)
    ['rec-sleep', 'rec-hrv', 'rec-rhr', 'rec-notes'].forEach(id => document.getElementById(id).value = '');
    document.getElementById('rec-illness').checked = false;
    // Reset ranges to defaults
    document.getElementById('rec-sleep-quality').value = 7; document.getElementById('rec-sleep-quality-value').textContent = 7;
    document.getElementById('rec-fatigue').value = 3; document.getElementById('rec-fatigue-value').textContent = 3;
    document.getElementById('rec-soreness').value = 2; document.getElementById('rec-soreness-value').textContent = 2;
    document.getElementById('rec-motivation').value = 7; document.getElementById('rec-motivation-value').textContent = 7;
    document.getElementById('rec-stress').value = 4; document.getElementById('rec-stress-value').textContent = 4;

    updateReadinessPreview();
    renderRecoveryMetrics();
}

// Global delete functions (called from onclick in rendered HTML)
window.deleteBodyMetric = function(id) {
    if (confirm('Supprimer cette mesure ?')) {
        storage.deleteBodyMetric(id);
        renderBodyMetrics();
    }
};

window.deleteRecoveryMetric = function(id) {
    if (confirm('Supprimer cette entrÃ©e rÃ©cupÃ©ration ?')) {
        storage.deleteRecoveryMetric(id);
        renderRecoveryMetrics();
    }
};

// ========================================
// Nutrition Tab
// ========================================

function renderNutritionTab() {
    const today = new Date().toISOString().split('T')[0];
    currentNutritionDate = document.getElementById('nutrition-date').value || today;
    document.getElementById('nutrition-date').value = currentNutritionDate;

    renderNutritionSummary();
    renderMealsList();
    renderNutritionExtras();
}

function renderNutritionSummary() {
    const summary = storage.getDailyNutritionSummary(currentNutritionDate);
    const profile = storage.getUserProfile().profile;
    const targetProtein = profile.weight_kg * (profile.protein_target_g_per_kg || 2.0);
    const targetCalories = profile.calories_target || calculateTDEE(profile);

    const proteinCals = summary.protein_g * 4;
    const carbCals = summary.carbs_g * 4;
    const fatCals = summary.fat_g * 9;
    const totalCals = proteinCals + carbCals + fatCals;

    document.getElementById('nutrition-date-summary').textContent = new Date(currentNutritionDate).toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: 'long' });

    const summaryEl = document.getElementById('nutrition-summary');
    summaryEl.innerHTML = `
        <div class="nutrition-card ${totalCals >= targetCalories * 0.9 ? 'value' : ''}">
            <div class="nutrition-card-value">${Math.round(totalCals)}</div>
            <div class="nutrition-card-label">Calories / ${targetCalories}</div>
        </div>
        <div class="nutrition-card ${summary.protein_g >= targetProtein * 0.9 ? 'value' : ''}">
            <div class="nutrition-card-value">${summary.protein_g.toFixed(1)}g</div>
            <div class="nutrition-card-label">ProtÃ©ines / ${Math.round(targetProtein)}g</div>
        </div>
        <div class="nutrition-card">
            <div class="nutrition-card-value">${summary.carbs_g.toFixed(1)}g</div>
            <div class="nutrition-card-label">Glucides</div>
        </div>
        <div class="nutrition-card">
            <div class="nutrition-card-value">${summary.fat_g.toFixed(1)}g</div>
            <div class="nutrition-card-label">Lipides</div>
        </div>
        <div class="nutrition-card">
            <div class="nutrition-card-value">${summary.fiber_g.toFixed(1)}g</div>
            <div class="nutrition-card-label">Fibres / 25g</div>
        </div>
        <div class="nutrition-card">
            <div class="nutrition-card-value">${(summary.water_ml / 1000).toFixed(1)}L</div>
            <div class="nutrition-card-label">Eau / 3L</div>
        </div>
    `;

    // Macro pie chart
    renderMacroPie('chart-macro-pie', currentNutritionDate);
    // Hydration progress
    renderHydrationProgress('chart-hydration', currentNutritionDate);
}

function renderMealsList() {
    const meals = storage.getNutritionLogsByDate(currentNutritionDate);
    const container = document.getElementById('meals-list');

    if (meals.length === 0) {
        container.innerHTML = '<p class="text-muted text-center py-2">Aucun repas enregistrÃ©</p>';
        return;
    }

    const typeLabels = { breakfast: 'Petit-dÃ©j', lunch: 'DÃ©jeuner', dinner: 'DÃ®ner', pre_workout: 'Pre-WO', post_workout: 'Post-WO', snack: 'Collation' };
    const typeColors = { breakfast: 'pastel-peach', lunch: 'pastel-coral', dinner: 'pastel-mauve', pre_workout: 'warning', post_workout: 'success', snack: 'info' };

    container.innerHTML = meals.map(meal => `
        <div class="meal-item">
            <span class="meal-type-badge ${meal.meal_type}" style="background: var(--color-${typeColors[meal.meal_type]}-light); color: var(--color-${typeColors[meal.meal_type]});">${typeLabels[meal.meal_type]}</span>
            <div class="meal-info">
                <div class="meal-name">${meal.name}</div>
                <div class="meal-macros">${meal.calories || 0} kcal â€¢ ${meal.protein_g || 0}g P â€¢ ${meal.carbs_g || 0}g G â€¢ ${meal.fat_g || 0}g L ${meal.fiber_g ? `â€¢ ${meal.fiber_g}g F` : ''} ${meal.estimated ? 'âš ï¸ estimÃ©' : ''}</div>
            </div>
            <div class="meal-actions">
                <button class="btn-outline" style="padding:4px 8px;font-size:0.75rem" onclick="deleteMeal('${meal.id}')">ðŸ—‘ï¸</button>
            </div>
        </div>
    `).join('');
}

function renderNutritionExtras() {
    const meals = storage.getNutritionLogsByDate(currentNutritionDate);
    const waterMeal = meals.find(m => m.meal_type === 'water');
    const suppMeal = meals.find(m => m.meal_type === 'supplements');

    document.getElementById('water-l').value = waterMeal ? (waterMeal.water_ml / 1000).toFixed(1) : '0';
    document.getElementById('supplements').value = suppMeal?.name || '';
}

function setupNutritionTab() {
    // Date change
    document.getElementById('nutrition-date')?.addEventListener('change', (e) => {
        currentNutritionDate = e.target.value;
        renderNutritionTab();
    });

    // Add meal
    document.getElementById('btn-add-meal')?.addEventListener('click', addMeal);

    // Save extras (water + supplements)
    document.getElementById('btn-save-nutrition-extras')?.addEventListener('click', saveNutritionExtras);
}

function addMeal() {
    const type = document.getElementById('meal-type').value;
    const name = document.getElementById('meal-name').value.trim();
    if (!name) { alert('Nom du repas requis'); return; }

    const meal = {
        date: currentNutritionDate,
        meal_type: type,
        name,
        calories: parseInt(document.getElementById('meal-calories').value) || 0,
        protein_g: parseFloat(document.getElementById('meal-protein').value) || 0,
        carbs_g: parseFloat(document.getElementById('meal-carbs').value) || 0,
        fat_g: parseFloat(document.getElementById('meal-fat').value) || 0,
        fiber_g: parseFloat(document.getElementById('meal-fiber').value) || 0,
        time: document.getElementById('meal-time').value || null,
        estimated: document.getElementById('meal-estimated').checked,
        water_ml: 0
    };

    storage.addNutritionLog(meal);

    // Reset form
    document.getElementById('meal-name').value = '';
    document.getElementById('meal-calories').value = 0;
    document.getElementById('meal-protein').value = 0;
    document.getElementById('meal-carbs').value = 0;
    document.getElementById('meal-fat').value = 0;
    document.getElementById('meal-fiber').value = 0;
    document.getElementById('meal-time').value = '';
    document.getElementById('meal-estimated').checked = false;

    renderNutritionTab();
}

function saveNutritionExtras() {
    const waterL = parseFloat(document.getElementById('water-l').value) || 0;
    const supplements = document.getElementById('supplements').value.trim();

    // Save water as a special meal entry
    if (waterL > 0) {
        const existing = storage.getNutritionLogsByDate(currentNutritionDate).find(m => m.meal_type === 'water');
        const waterMeal = {
            date: currentNutritionDate,
            meal_type: 'water',
            name: 'Hydratation',
            water_ml: Math.round(waterL * 1000),
            calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0
        };
        if (existing) storage.updateNutritionLog(existing.id, waterMeal);
        else storage.addNutritionLog(waterMeal);
    }

    // Save supplements
    if (supplements) {
        const existing = storage.getNutritionLogsByDate(currentNutritionDate).find(m => m.meal_type === 'supplements');
        const suppMeal = {
            date: currentNutritionDate,
            meal_type: 'supplements',
            name: supplements,
            calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0
        };
        if (existing) storage.updateNutritionLog(existing.id, suppMeal);
        else storage.addNutritionLog(suppMeal);
    }

    renderNutritionExtras();
    renderNutritionSummary();
}

window.deleteMeal = function(id) {
    if (confirm('Supprimer ce repas ?')) {
        storage.deleteNutritionLog(id);
        renderNutritionTab();
    }
};

function calculateTDEE(profile) {
    const weight = profile.weight_kg || 75;
    const height = profile.height_cm || 175;
    const age = profile.age || 30;
    const sex = profile.sex === 'female' ? -161 : 5;
    const bmr = 10 * weight + 6.25 * height - 5 * age + sex;
    const activityMult = { sedentary: 1.2, lightly_active: 1.375, moderately_active: 1.55, very_active: 1.725, extremely_active: 1.9 };
    return Math.round(bmr * (activityMult[profile.activity_level] || 1.55));
}

// ========================================
// Analysis Tab
// ========================================

function renderAnalysisTab() {
    renderExerciseProgress();
    renderMuscleVolumeTable();
    renderReadinessDetail();
    renderBodyCompTrend();
    renderPlateaus();
    renderWeeklySummary();
}

function renderExerciseProgress() {
    const sessions = storage.getWorkoutSessions();
    const catalog = storage.getExerciseCatalog();
    const container = document.getElementById('exercise-progress-list');

    // Get exercises with enough data
    const exerciseData = {};
    sessions.forEach(s => {
        s.exercises?.forEach(ex => {
            if (ex.completed_sets) {
                ex.completed_sets.forEach(set => {
                    if (set.weight_kg && set.reps) {
                        const epley1RM = Math.round(set.weight_kg * (1 + set.reps / 30) * 100) / 100;
                        if (!exerciseData[ex.exercise_id]) exerciseData[ex.exercise_id] = [];
                        exerciseData[ex.exercise_id].push({ date: s.date, epley_1rm: epley1RM, weight: set.weight_kg, reps: set.reps });
                    }
                });
            }
        });
    });

    // Group by date, keep best per day
    const progressItems = [];
    for (const [exId, data] of Object.entries(exerciseData)) {
        if (data.length < 2) continue;
        const byDate = {};
        data.forEach(d => { if (!byDate[d.date] || d.epley_1rm > byDate[d.date].epley_1rm) byDate[d.date] = d; });
        const sorted = Object.entries(byDate).sort(([a], [b]) => new Date(a) - new Date(b));
        if (sorted.length < 2) continue;

        const first = sorted[0][1].epley_1rm;
        const last = sorted[sorted.length - 1][1].epley_1rm;
        const change = ((last - first) / first) * 100;
        const trend = change > 2 ? 'improving' : change < -2 ? 'declining' : 'stable';

        const ex = catalog.find(c => c.id === exId);
        if (ex) progressItems.push({ name: ex.name, change: change.toFixed(1), trend, dataPoints: sorted.length });
    }

    if (progressItems.length === 0) {
        container.innerHTML = '<p class="text-muted text-center py-3">Pas assez de donnÃ©es (min 2 sÃ©ances par exercice)</p>';
        return;
    }

    progressItems.sort((a, b) => b.change - a.change);
    container.innerHTML = progressItems.map(item => `
        <div class="exercise-progress-item">
            <span class="exercise-progress-name">${item.name}</span>
            <span class="exercise-progress-trend ${item.trend}">
                ${item.trend === 'improving' ? 'â–²' : item.trend === 'declining' ? 'â–¼' : 'â—'}
                ${item.change > 0 ? '+' : ''}${item.change}% (${item.dataPoints} pts)
            </span>
        </div>
    `).join('');
}

function renderMuscleVolumeTable() {
    const sessions = storage.getWorkoutSessions();
    const catalog = storage.getExerciseCatalog();
    const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 28);
    const recentSessions = sessions.filter(s => new Date(s.date) >= cutoff);

    const muscleStats = {};
    recentSessions.forEach(s => {
        s.exercises?.forEach(ex => {
            const catEx = catalog.find(c => c.id === ex.exercise_id);
            if (!catEx) return;
            const volume = ex.completed_sets?.reduce((sum, set) => sum + (set.weight_kg || 0) * (set.reps || 0), 0) || 0;
            const sets = ex.completed_sets?.length || 0;
            const muscles = [...catEx.primary_muscles, ...catEx.secondary_muscles];
            muscles.forEach(m => {
                if (!muscleStats[m]) muscleStats[m] = { volume: 0, sets: 0, sessions: new Set() };
                muscleStats[m].volume += volume;
                muscleStats[m].sets += sets;
                muscleStats[m].sessions.add(s.date);
            });
        });
    });

    const tbody = document.getElementById('muscle-volume-tbody');
    const muscleNames = { chest: 'Pectoraux', back: 'Dos', quads: 'Quadriceps', hamstrings: 'Ischios', glutes: 'Fessiers', shoulders: 'Ã‰paules', triceps: 'Triceps', biceps: 'Biceps', calves: 'Mollets', abs: 'Abdominaux', forearms: 'Avant-bras', adductors: 'Adducteurs', abductors: 'Abducteurs', lower_back: 'Lombaires', traps: 'TrapÃ¨zes', rear_delts: 'Post. Ã‰paules' };

    tbody.innerHTML = Object.entries(muscleStats)
        .sort(([,a], [,b]) => b.volume - a.volume)
        .map(([muscle, stats]) => `
            <tr>
                <td>${muscleNames[muscle] || muscle}</td>
                <td>${stats.sets}</td>
                <td>${Math.round(stats.volume).toLocaleString()}</td>
                <td>${(stats.sessions.size / 4).toFixed(1)}</td>
            </tr>
        `).join('') || '<tr><td colspan="4" class="text-center text-muted py-3">Aucun volume</td></tr>';
}

function renderReadinessDetail() {
    const recovery = storage.getRecoveryMetrics()[0];
    const container = document.getElementById('readiness-detail');

    if (!recovery) {
        container.innerHTML = '<p class="text-muted text-center py-3">Aucune donnÃ©e rÃ©cupÃ©ration</p>';
        return;
    }

    const f = recovery.factors || {};
    const readiness = recovery.readiness_score ?? calculateReadiness(f);
    const factors = [
        { key: 'sleep_quality', label: 'QualitÃ© sommeil', value: f.sleep_quality, max: 10, invert: false },
        { key: 'hrv_score', label: 'HRV', value: f.hrv_score, max: 10, invert: false },
        { key: 'fatigue', label: 'Fatigue (inversÃ©)', value: f.fatigue, max: 10, invert: true },
        { key: 'soreness', label: 'Courbatures (inversÃ©)', value: f.soreness, max: 10, invert: true },
        { key: 'motivation', label: 'Motivation', value: f.motivation, max: 10, invert: false },
        { key: 'stress', label: 'Stress (inversÃ©)', value: f.stress, max: 10, invert: true },
    ];

    container.innerHTML = `
        <div class="readiness-factors">
            ${factors.map(fac => {
                const v = fac.value ?? 0;
                const normalized = fac.invert ? 10 - v : v;
                const pct = (normalized / fac.max) * 100;
                const color = normalized >= 7 ? 'success' : normalized >= 5 ? 'warning' : 'danger';
                return `
                    <div class="readiness-factor">
                        <div class="readiness-factor-label">${fac.label}</div>
                        <div class="readiness-factor-value" style="color: var(--color-${color})">${v}/${fac.max}</div>
                        <div class="readiness-factor-bar"><div class="readiness-factor-fill" style="width:${pct}%;background:var(--color-${color})"></div></div>
                    </div>
                `;
            }).join('')}
        </div>
        <div style="margin-top:var(--space-md);text-align:center">
            <strong>Score global: </strong><span class="badge ${getReadinessClass(readiness)}" style="font-size:1rem;padding:8px 16px">${readiness}/100</span>
        </div>
    `;
}

function renderBodyCompTrend() {
    const trend = storage.getBodyWeightTrend(90);
    const container = document.getElementById('body-comp-trend');

    if (trend.length === 0) {
        container.innerHTML = '<p class="text-muted text-center py-3">Aucune donnÃ©e corporelle</p>';
        renderWeightTrendChart('chart-weight-trend');
        return;
    }

    const latest = trend[trend.length - 1];
    const oldest = trend[0];
    const weightDiff = latest.weight - oldest.weight;
    const fatDiff = (latest.body_fat || 0) - (oldest.body_fat || 0);

    container.innerHTML = `
        <div class="body-comp-item">
            <span class="body-comp-label">Poids</span>
            <span class="body-comp-value ${weightDiff > 0.5 ? 'gaining' : weightDiff < -0.5 ? 'losing' : 'stable'}">${latest.weight.toFixed(1)} kg ${weightDiff > 0 ? '+' : ''}${weightDiff.toFixed(1)}kg (90j)</span>
        </div>
        ${latest.body_fat ? `
        <div class="body-comp-item">
            <span class="body-comp-label">% Gras</span>
            <span class="body-comp-value ${fatDiff > 0.5 ? 'gaining' : fatDiff < -0.5 ? 'losing' : 'stable'}">${latest.body_fat.toFixed(1)}% ${fatDiff > 0 ? '+' : ''}${fatDiff.toFixed(1)}%</span>
        </div>
        ` : ''}
        <div class="body-comp-item">
            <span class="body-comp-label">IMC</span>
            <span class="body-comp-value">${calculateBMI(latest.weight, storage.getUserProfile().profile.height_cm || 175).toFixed(1)}</span>
        </div>
    `;

    renderWeightTrendChart('chart-weight-trend');
}

function calculateBMI(weight, height) {
    const h = height / 100;
    return weight / (h * h);
}

function renderWeightTrendChart(canvasId) {
    const trend = storage.getBodyWeightTrend(90);
    const canvas = document.getElementById(canvasId);
    if (!canvas || trend.length === 0) return;

    const labels = trend.map(d => new Date(d.date).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }));
    const weights = trend.map(d => d.weight);
    const fats = trend.map(d => d.body_fat || null);

    const { Chart } = window;
    if (!Chart) return;

    const existing = Chart.getChart(canvas);
    if (existing) existing.destroy();

    const datasets = [{
        label: 'Poids (kg)',
        data: weights,
        borderColor: '#e88d8d',
        backgroundColor: 'rgba(232,141,141,0.1)',
        borderWidth: 2,
        fill: true,
        tension: 0.2,
        yAxisID: 'y',
        pointRadius: 3
    }];

    if (fats.some(f => f !== null)) {
        datasets.push({
            label: 'Masse grasse (%)',
            data: fats,
            borderColor: '#8b5cf6',
            backgroundColor: 'rgba(139,92,246,0.1)',
            borderWidth: 2,
            borderDash: [5, 5],
            fill: false,
            tension: 0.2,
            yAxisID: 'y1',
            pointRadius: 3
        });
    }

    new Chart(canvas, {
        type: 'line',
        data: { labels, datasets },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { intersect: false, mode: 'index' },
            plugins: { legend: { display: true, position: 'bottom', labels: { font: { size: 11 } } } },
            scales: {
                x: { grid: { display: false }, ticks: { font: { size: 10 } } },
                y: { title: { display: true, text: 'Poids (kg)' }, suggestedMin: Math.min(...weights) - 2, suggestedMax: Math.max(...weights) + 2 },
                y1: { position: 'right', grid: { drawOnChartArea: false }, title: { display: true, text: '% Gras', color: '#8b5cf6' }, min: 0, max: 40 }
            }
        }
    });
}

function renderPlateaus() {
    const sessions = storage.getWorkoutSessions();
    const catalog = storage.getExerciseCatalog();
    const container = document.getElementById('plateaus-list');

    const plateaus = [];
    catalog.forEach(ex => {
        const data = sessions.flatMap(s => s.exercises?.filter(e => e.exercise_id === ex.id && e.completed_sets) || []);
        if (data.length >= 6) {
            const recent = data.slice(0, 3);
            const sameWeight = recent.every(d => d.completed_sets?.[0]?.weight_kg === recent[0].completed_sets?.[0]?.weight_kg);
            const sameReps = recent.every(d => d.completed_sets?.[0]?.reps === recent[0].completed_sets?.[0]?.reps);
            if (sameWeight && sameReps) {
                plateaus.push({
                    name: ex.name,
                    weight: recent[0].completed_sets[0].weight_kg,
                    reps: recent[0].completed_sets[0].reps,
                    weeks: 3
                });
            }
        }
    });

    if (plateaus.length === 0) {
        container.innerHTML = '<p class="text-success text-center py-3">âœ… Aucun plateau dÃ©tectÃ©</p>';
        return;
    }

    container.innerHTML = plateaus.map(p => `
        <div class="plateau-item">
            <div class="plateau-header">
                <span class="plateau-exercise">${p.name}</span>
                <span class="plateau-duration">${p.semaines} semaines bloquÃ©</span>
            </div>
            <div class="plateau-suggestion">Dernier: ${p.weight}kg Ã— ${p.reps}. Suggestion: +1-2 reps/semaine ou deload 1 semaine puis rÃ©augmenter.</div>
        </div>
    `).join('');
}

function renderWeeklySummary() {
    const sessions = storage.getWorkoutSessions();
    const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 7);
    const weekSessions = sessions.filter(s => new Date(s.date) >= cutoff);

    const totalVolume = weekSessions.reduce((sum, s) => sum + (s.total_volume_kg || 0), 0);
    const totalDuration = weekSessions.reduce((sum, s) => sum + (s.duration_min || 0), 0);
    const strengthCount = weekSessions.filter(s => s.workout_type === 'strength').length;
    const cardioCount = weekSessions.filter(s => s.workout_type === 'cardio').length;
    const avgRPE = weekSessions.length ? weekSessions.reduce((sum, s) => sum + (s.avg_rpe || 0), 0) / weekSessions.length : 0;

    const container = document.getElementById('weekly-summary');
    container.innerHTML = `
        <div class="weekly-summary-grid">
            <div class="weekly-summary-item"><div class="weekly-summary-value">${weekSessions.length}</div><div class="weekly-summary-label">SÃ©ances</div></div>
            <div class="weekly-summary-item"><div class="weekly-summary-value">${Math.round(totalVolume).toLocaleString()}</div><div class="weekly-summary-label">Volume (kg)</div></div>
            <div class="weekly-summary-item"><div class="weekly-summary-value">${totalDuration}</div><div class="weekly-summary-label">Minutes</div></div>
            <div class="weekly-summary-item"><div class="weekly-summary-value">${avgRPE.toFixed(1)}</div><div class="weekly-summary-label">RPE moyen</div></div>
            <div class="weekly-summary-item"><div class="weekly-summary-value">${strengthCount}</div><div class="weekly-summary-label">Force</div></div>
            <div class="weekly-summary-item"><div class="weekly-summary-value">${cardioCount}</div><div class="weekly-summary-label">Cardio</div></div>
        </div>
    `;
}

function setupAnalysisTab() {
    // No specific event listeners needed (mostly read-only charts/tables)
    // Charts are rendered in renderAnalysisTab
}

// ========================================
// Program Tab
// ========================================

function renderProgramTab() {
    const program = storage.getTrainingProgram();
    if (!program) {
        document.getElementById('training-program').innerHTML = '<p class="text-muted text-center py-4">Aucun programme. Clique "GÃ©nÃ©rer / RÃ©gÃ©nÃ©rer" pour en crÃ©er un.</p>';
        return;
    }

    currentProgramView = program;

    // Fill config form with current values
    document.getElementById('program-weeks').value = program.total_weeks || 6;
    document.getElementById('program-meso-type').value = program.phases?.[0]?.phase || 'accumulation';
    document.getElementById('program-start-date').value = program.start_date || new Date().toISOString().split('T')[0];

    // Render weeks
    renderProgramWeeks(program);
}

function renderProgramWeeks(program) {
    const container = document.getElementById('training-program');
    const today = new Date().toISOString().split('T')[0];

    const phaseLabels = {
        accumulation: { label: 'Accumulation', color: 'success' },
        intensification: { label: 'Intensification', color: 'warning' },
        realization: { label: 'RÃ©alisation', color: 'danger' },
        deload: { label: 'DÃ©loc', color: 'info' }
    };

    const dayLabels = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

    container.innerHTML = program.weeks.map((week, wi) => {
        const weekStart = new Date(week.start_date);
        const phaseInfo = phaseLabels[week.phase] || { label: week.phase, color: 'primary' };
        const weekVolume = calculateWeekVolume(week.template);

        return `
            <article class="program-week ${week.phase === 'deload' ? 'recovery' : ''}">
                <div class="program-week-header">
                    <div>
                        <div class="program-week-label">Semaine ${week.week_number} â€¢ ${phaseInfo.label}</div>
                        <div class="program-week-focus">${PHASE_CONFIG[week.phase]?.focus || ''}</div>
                    </div>
                    <span class="program-week-volume">${Math.round(weekVolume).toLocaleString()} kg</span>
                </div>
                <div class="program-week-sessions">
                    ${week.template.days.map((day, di) => {
                        const date = new Date(weekStart);
                        date.setDate(date.getDate() + di);
                        const dateStr = date.toISOString().split('T')[0];
                        const isToday = dateStr === today;
                        const isPast = date < new Date(today);
                        const hasWorkout = day.sessions && day.sessions.length > 0;
                        const completed = storage.getWorkoutSessions().some(s => s.date === dateStr);

                        if (day.type === 'rest') {
                            return `<div class="program-day ${isToday ? 'today' : ''}"><div class="program-day-header">${dayLabels[di]}</div><div class="program-session rest">Repos</div></div>`;
                        }

                        return `
                            <div class="program-day ${isToday ? 'today' : ''} ${completed ? 'completed' : ''} ${isPast && !completed ? 'missed' : ''}">
                                <div class="program-day-header">${dayLabels[di]} ${isToday ? 'ðŸ“' : ''}</div>
                                <div class="program-session">
                                    ${day.sessions.map(sess => `
                                        <div class="program-session-card">
                                            <div class="program-session-type ${sess.type}">${sess.type === 'strength' ? 'ðŸ‹ï¸ Force' : sess.type === 'cardio' ? 'ðŸƒ Cardio' : 'ðŸ§˜ MobilitÃ©'}</div>
                                            <div class="program-session-detail">${sess.exercises?.length || 0} ex â€¢ ~${estimateSessionDuration(sess)}min</div>
                                        </div>
                                    `).join('')}
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </article>
        `;
    }).join('');
}

function calculateWeekVolume(weekTemplate) {
    let volume = 0;
    weekTemplate.days.forEach(day => {
        day.sessions?.forEach(sess => {
            sess.exercises?.forEach(ex => {
                if (ex.target_weight && ex.target_reps && ex.sets) {
                    volume += ex.target_weight * ex.target_reps * ex.sets;
                }
            });
        });
    });
    return volume;
}

function estimateSessionDuration(session) {
    const base = session.exercises?.length * 5 || 0;
    return base + (session.type === 'cardio' ? session.exercises?.[0]?.duration_min || 30 : 0);
}

function setupProgramTab() {
    // Generate/Regenerate
    document.getElementById('btn-generate-program')?.addEventListener('click', () => {
        generateAndSaveProgram();
        renderProgramTab();
    });

    // Next mesocycle
    document.getElementById('btn-next-mesocycle')?.addEventListener('click', () => {
        const current = storage.getTrainingProgram();
        if (!current) return;
        const completedWeeks = current.weeks.filter(w => new Date(w.start_date) < new Date()).length;
        const next = planner.generateNextMesocycle(current, completedWeeks);
        storage.setTrainingProgram(next);
        currentProgramView = next;
        renderProgramTab();
    });

    // Apply config
    document.getElementById('btn-apply-program-config')?.addEventListener('click', () => {
        const weeks = parseInt(document.getElementById('program-weeks').value);
        const mesoType = document.getElementById('program-meso-type').value;
        const startDate = document.getElementById('program-start-date').value || new Date().toISOString().split('T')[0];

        // Get current split from profile
        const profile = storage.getUserProfile().profile;
        const split = profile.preferences?.preferred_split || 'upper_lower';

        const program = planner.generateMesocycle(startDate, split, weeks);
        // Adjust first phase to match selected type
        if (program.phases.length > 0) {
            program.phases[0].phase = mesoType;
            program.phases[0].config = PHASE_CONFIG[mesoType];
        }
        storage.setTrainingProgram(program);
        currentProgramView = program;
        renderProgramTab();
    });
}

// ========================================
// Settings Tab
// ========================================

function renderSettingsTab() {
    const profile = storage.getUserProfile().profile;
    const settings = storage.getSettings();

    // Fill profile form
    document.getElementById('profile-name').value = profile.name || '';
    document.getElementById('profile-birth').value = profile.birth_date || '';
    document.getElementById('profile-sex').value = profile.sex || 'male';
    document.getElementById('profile-height').value = profile.height_cm || '';
    document.getElementById('profile-weight').value = profile.weight_kg || '';
    document.getElementById('profile-bf').value = profile.body_fat_pct || '';
    document.getElementById('profile-activity').value = profile.activity_level || 'moderately_active';
    document.getElementById('profile-equipment').value = profile.equipment_access || 'home_gym';
    document.getElementById('profile-days').value = profile.preferences?.sessions_per_week || 3;
    document.getElementById('profile-duration').value = profile.preferences?.session_duration_min || 60;
    document.getElementById('profile-split').value = profile.preferences?.preferred_split || '';
    document.getElementById('profile-protein').value = profile.protein_target_g_per_kg || 2.0;
    document.getElementById('profile-calories').value = profile.calories_target || '';
    document.getElementById('profile-injuries').value = (profile.injuries || []).join(', ');

    // Nutrition toggle
    document.getElementById('toggle-nutrition').checked = settings.showNutrition !== false;

    // Goals multi-select
    const goalsSelect = document.getElementById('profile-goals');
    const userGoals = profile.goals || [profile.goal_type || 'hypertrophy'];
    Array.from(goalsSelect.options).forEach(opt => {
        opt.selected = userGoals.includes(opt.value);
    });

    // Theme setting
    const themeSelect = document.getElementById('theme-select');
    if (themeSelect) themeSelect.value = settings.theme;
}

function setupSettingsTab() {
    // Save profile
    document.getElementById('btn-save-profile')?.addEventListener('click', saveProfile);

    // Nutrition toggle
    document.getElementById('toggle-nutrition')?.addEventListener('change', (e) => {
        storage.updateSetting('showNutrition', e.target.checked);
    });

    // Export data
    document.getElementById('btn-export-data')?.addEventListener('click', exportData);

    // Import data
    document.getElementById('btn-import-data')?.addEventListener('click', () => {
        document.getElementById('import-json-file').click();
    });
    document.getElementById('import-json-file')?.addEventListener('change', importData);

    // Clear all data
    document.getElementById('btn-clear-data')?.addEventListener('click', clearAllData);

    // Theme change
    addThemeSelector();
}

function addThemeSelector() {
    const dataSection = document.querySelector('.settings-section:nth-child(2)');
    if (!dataSection) return;

    const themeHtml = `
        <div class="form-group" style="margin-top: var(--space-lg); padding-top: var(--space-lg); border-top: 1px solid var(--border-light);">
            <label>ThÃ¨me</label>
            <select id="theme-select" style="width: auto;">
                <option value="system">SystÃ¨me</option>
                <option value="light">Clair</option>
                <option value="dark">Sombre</option>
            </select>
        </div>
    `;
    dataSection.querySelector('.settings-actions').insertAdjacentHTML('beforebegin', themeHtml);

    const select = document.getElementById('theme-select');
    const settings = storage.getSettings();
    select.value = settings.theme;
    select.addEventListener('change', (e) => {
        storage.updateSetting('theme', e.target.value);
        applyTheme(e.target.value);
    });
}

function saveProfile() {
    const goals = Array.from(document.getElementById('profile-goals').selectedOptions).map(o => o.value);
    const injuries = document.getElementById('profile-injuries').value.split(',').map(s => s.trim()).filter(Boolean);

    const profile = {
        name: document.getElementById('profile-name').value.trim(),
        birth_date: document.getElementById('profile-birth').value || null,
        sex: document.getElementById('profile-sex').value,
        height_cm: parseInt(document.getElementById('profile-height').value) || null,
        weight_kg: parseFloat(document.getElementById('profile-weight').value) || null,
        body_fat_pct: parseFloat(document.getElementById('profile-bf').value) || null,
        activity_level: document.getElementById('profile-activity').value,
        equipment_access: document.getElementById('profile-equipment').value,
        injuries,
        goals,
        goal_type: goals[0] || 'hypertrophy',
        protein_target_g_per_kg: parseFloat(document.getElementById('profile-protein').value) || 2.0,
        calories_target: parseInt(document.getElementById('profile-calories').value) || null,
        preferences: {
            sessions_per_week: parseInt(document.getElementById('profile-days').value) || 3,
            session_duration_min: parseInt(document.getElementById('profile-duration').value) || 60,
            preferred_split: document.getElementById('profile-split').value || 'upper_lower',
            cardio_frequency: 2,
            mobility_frequency: 1
        }
    };

    // Calculate age from birth_date
    if (profile.birth_date) {
        const birth = new Date(profile.birth_date);
        const today = new Date();
        profile.age = today.getFullYear() - birth.getFullYear() - (today.getMonth() < birth.getMonth() || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate()) ? 1 : 0);
    }

    storage.updateUserProfile({ profile });
    alert('Profil sauvegardÃ© ! Le programme sera rÃ©gÃ©nÃ©rÃ© au prochain onglet Programme.');

    // Regenerate program with new preferences
    generateAndSaveProgram();
}

function exportData() {
    const data = storage.exportAllData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `coach-sportif-backup-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
}

function importData(e) {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
        try {
            const data = JSON.parse(event.target.result);
            if (confirm('Importer ces donnÃ©es ? Cela remplacera tout.')) {
                storage.importData(data, false);
                alert('DonnÃ©es importÃ©es ! Recharge la page.');
                location.reload();
            }
        } catch (err) {
            alert('Fichier invalide : ' + err.message);
        }
        e.target.value = '';
    };
    reader.readAsText(file);
}

function clearAllData() {
    if (confirm('âš ï¸ TOUTES les donnÃ©es seront effacÃ©es dÃ©finitivement. Confirmer ?')) {
        if (confirm('DerniÃ¨re confirmation : tout effacer ?')) {
            storage.clear();
            alert('DonnÃ©es effacÃ©es. Recharge la page.');
            location.reload();
        }
    }
}

// ========================================
// Strava Import Functions
// ========================================

async function handleStravaImport(e) {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;

    const previewEl = document.getElementById('strava-import-preview');
    previewEl.style.display = 'block';
    previewEl.innerHTML = '<div style="text-align:center; padding: var(--space-lg);">Importation en cours...</div>';

    try {
        const { sessions, errors } = await stravaImporter.processFiles(files);

        if (sessions.length === 0 && errors.length === 0) {
            previewEl.innerHTML = '<div class="text-warning" style="padding: var(--space-md);">Aucune activite trouvee dans les fichiers.</div>';
            return;
        }

        let html = '';
        if (sessions.length > 0) {
            html += `<div style="margin-bottom: var(--space-md);"><strong>${sessions.length} seance(s) trouvee(s) :</strong></div>`;
            html += sessions.map((s, i) => `
                <div style="display: flex; justify-content: space-between; align-items: center; padding: var(--space-sm) var(--space-md); background: var(--bg-bubble); border-radius: var(--radius-md); margin-bottom: var(--space-xs); border: 1px solid var(--border-light);">
                    <div>
                        <div style="font-weight: 600;">${s.workout_name}</div>
                        <div style="font-size: 0.8125rem; color: var(--text-muted); font-family: var(--font-mono);">
                            ${formatDate(s.date)} &bull; ${s.duration_min} min &bull; ${s.exercises[0]?.completed_sets[0]?.distance_km?.toFixed(2) || 0} km
                            ${s.exercises[0]?.completed_sets[0]?.pace ? ` &bull; ${s.exercises[0].completed_sets[0].pace} min/km` : ''}
                            ${s.exercises[0]?.completed_sets[0]?.avg_heartrate ? ` &bull; FC moy: ${s.exercises[0].completed_sets[0].avg_heartrate}` : ''}
                        </div>
                    </div>
                    <button class="btn-primary btn-import-session" data-index="${i}" style="padding: 4px 12px; font-size: 0.8125rem;">Importer</button>
                </div>
            `).join('');
        }

        if (errors.length > 0) {
            html += `<div style="margin-top: var(--space-md); padding: var(--space-md); background: var(--color-danger-light); border-radius: var(--radius-md); border: 1px solid var(--color-danger);">`;
            html += `<strong style="color: var(--color-danger);">Erreurs :</strong><ul style="margin: var(--space-sm) 0 0; padding-left: var(--space-lg);">`;
            html += errors.map(err => `<li style="color: var(--text-secondary); font-size: 0.8125rem;">${err}</li>`).join('');
            html += `</ul></div>`;
        }

        previewEl.innerHTML = html;

        previewEl.querySelectorAll('.btn-import-session').forEach(btn => {
            btn.addEventListener('click', () => {
                const index = parseInt(btn.dataset.index);
                importStravaSession(sessions[index]);
            });
        });

    } catch (err) {
        previewEl.innerHTML = `<div class="text-danger" style="padding: var(--space-md);">Erreur: ${err.message}</div>`;
    }

    e.target.value = '';
}

function importStravaSession(session) {
    storage.addWorkoutSession(session);
    alert('Seance importee avec succes !');
    document.getElementById('strava-import-preview').style.display = 'none';
    renderAll();
}

// ========================================
// Init complete
// ========================================

document.addEventListener('DOMContentLoaded', init);
window.CoachApp = { storage, planner, charts: { chartInstances }, stravaImporter };

function generateAndSaveProgram() {
    const program = planner.generateMesocycle();
    storage.setTrainingProgram(program);
    currentProgramView = program;
}
