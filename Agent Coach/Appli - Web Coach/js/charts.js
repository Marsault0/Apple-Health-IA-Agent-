/**
 * Coach Sportif IA - Charts Module
 * Chart.js visualizations for dashboard and analysis
 * Matches Python analyzer output formats
 */

import { storage } from './storage.js';

// ========================================
// Cardio Trend (Pace + Heart Rate)
// ========================================

export function renderCardioTrend(canvasId, weeks = 4) {
    const canvas = document.getElementById(canvasId);
    const container = document.getElementById('cardio-chart-container');
    if (!canvas) return null;

    destroyChart(canvasId);
    const ctx = canvas.getContext('2d');
    const colors = getThemeColors();

    const sessions = storage.getWorkoutSessions();
    const cardioSessions = sessions.filter(s => (s.workout_type === 'cardio' || s.type === 'cardio'));

    if (cardioSessions.length === 0) {
        if (container) container.style.display = 'none';
        return null;
    }

    if (container) container.style.display = 'block';

    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - weeks * 7);

    const recentCardio = cardioSessions.filter(s => new Date(s.date) >= cutoff);

    // Group by week
    const weeklyData = {};
    recentCardio.forEach(s => {
        const weekKey = getWeekKey(new Date(s.date));
        if (!weeklyData[weekKey]) {
            weeklyData[weekKey] = { pace: [], hr: [], distance: 0, count: 0 };
        }
        const set = s.exercises?.[0]?.completed_sets?.[0];
        if (set?.pace) {
            const [min, sec] = set.pace.split(':').map(Number);
            weeklyData[weekKey].pace.push(min * 60 + sec);
        }
        if (set?.avg_heartrate) {
            weeklyData[weekKey].hr.push(set.avg_heartrate);
        }
        weeklyData[weekKey].distance += set?.distance_km || 0;
        weeklyData[weekKey].count++;
    });

    const sortedWeeks = Object.keys(weeklyData).sort();
    if (sortedWeeks.length === 0) {
        if (container) container.style.display = 'none';
        return null;
    }

    const labels = sortedWeeks.map(w => `Sem ${w.split('-W')[1]}`);
    const avgPace = sortedWeeks.map(w => {
        const p = weeklyData[w].pace;
        return p.length > 0 ? p.reduce((a, b) => a + b, 0) / p.length : null;
    });
    const avgHR = sortedWeeks.map(w => {
        const h = weeklyData[w].hr;
        return h.length > 0 ? Math.round(h.reduce((a, b) => a + b, 0) / h.length) : null;
    });

    // Convert pace to min:sec for display
    const paceLabels = avgPace.map(s => s ? `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}` : null);

    chartInstances[canvasId] = new Chart(ctx, {
        type: 'line',
        data: {
            labels,
            datasets: [{
                label: 'Allure (min/km)',
                data: avgPace,
                borderColor: CHART_COLORS.primary,
                backgroundColor: 'rgba(232,141,141,0.1)',
                borderWidth: 2,
                fill: true,
                tension: 0.3,
                pointRadius: 4,
                pointHoverRadius: 6,
                yAxisID: 'y',
                spanGaps: true
            }, {
                label: 'FC Moyenne (bpm)',
                data: avgHR,
                borderColor: CHART_COLORS.danger,
                backgroundColor: 'rgba(239,68,68,0.1)',
                borderWidth: 2,
                fill: false,
                tension: 0.3,
                pointRadius: 4,
                pointHoverRadius: 6,
                borderDash: [5, 5],
                yAxisID: 'y1',
                spanGaps: true
            }]
        },
        options: {
            ...CHART_DEFAULTS,
            interaction: { mode: 'nearest', axis: 'x', intersect: false },
            scales: {
                ...CHART_DEFAULTS.scales,
                y: {
                    ...CHART_DEFAULTS.scales.y,
                    position: 'left',
                    reverse: true, // Lower pace = faster = better (top)
                    title: { display: true, text: 'Allure (min/km)', color: CHART_COLORS.primary, font: { size: 11 } },
                    ticks: {
                        ...CHART_DEFAULTS.scales.y.ticks,
                        callback: (v) => v ? `${Math.floor(v / 60)}:${(v % 60).toString().padStart(2, '0')}` : ''
                    }
                },
                y1: {
                    position: 'right',
                    grid: { drawOnChartArea: false, color: CHART_COLORS.grid },
                    ticks: { color: CHART_COLORS.muted, font: { size: 11 } },
                    title: { display: true, text: 'FC (bpm)', color: CHART_COLORS.danger, font: { size: 11 } },
                    suggestedMin: 80,
                    suggestedMax: 190
                }
            },
            plugins: {
                ...CHART_DEFAULTS.plugins,
                tooltip: {
                    ...CHART_DEFAULTS.plugins.tooltip,
                    callbacks: {
                        label: (ctx) => {
                            if (ctx.datasetIndex === 0) {
                                const v = ctx.parsed.y;
                                return v ? `Allure: ${Math.floor(v / 60)}:${(v % 60).toString().padStart(2, '0')}/km` : 'Allure: --';
                            }
                            return `FC: ${ctx.parsed.y} bpm`;
                        }
                    }
                }
            }
        }
    });

    return chartInstances[canvasId];
}

let chartInstances = {};

const CHART_COLORS = {
    primary: '#e88d8d',
    primaryLight: '#fad5d5',
    success: '#22c55e',
    warning: '#f59e0b',
    danger: '#ef4444',
    info: '#8b5cf6',
    muted: '#999090',
    grid: 'rgba(45,42,42,0.08)',
    text: '#5a5555'
};

const CHART_DEFAULTS = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { intersect: false, mode: 'index' },
    plugins: {
        legend: { display: false },
        tooltip: {
            backgroundColor: 'rgba(45,42,42,0.9)',
            titleColor: '#f5e8e8',
            bodyColor: '#f5e8e8',
            borderColor: 'rgba(232,141,141,0.3)',
            borderWidth: 1,
            padding: 12,
            cornerRadius: 8,
            displayColors: false,
            titleFont: { size: 13, weight: 600 },
            bodyFont: { size: 12 }
        }
    },
    scales: {
        x: {
            grid: { display: false, color: CHART_COLORS.grid },
            ticks: { color: CHART_COLORS.muted, font: { size: 11 }, maxRotation: 0 },
            border: { display: false }
        },
        y: {
            grid: { color: CHART_COLORS.grid, drawBorder: false },
            ticks: { color: CHART_COLORS.muted, font: { size: 11 }, stepSize: 10 },
            border: { display: false }
        }
    },
    animation: { duration: 300, easing: 'easeOutQuart' }
};

function getThemeColors() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark' ||
                   (window.matchMedia('(prefers-color-scheme: dark)').matches &&
                    document.documentElement.getAttribute('data-theme') !== 'light');
    return {
        ...CHART_COLORS,
        text: isDark ? '#d4c8c8' : '#5a5555',
        muted: isDark ? '#998888' : '#999090',
        grid: isDark ? 'rgba(245,232,232,0.08)' : 'rgba(45,42,42,0.08)',
        bg: isDark ? 'rgba(42,38,38,0.8)' : 'rgba(254,252,252,0.8)'
    };
}

function destroyChart(key) {
    if (chartInstances[key]) {
        chartInstances[key].destroy();
        chartInstances[key] = null;
    }
}

function createGradient(ctx, color1, color2) {
    const gradient = ctx.createLinearGradient(0, 0, 0, 250);
    gradient.addColorStop(0, color1);
    gradient.addColorStop(1, color2);
    return gradient;
}

// ========================================
// Readiness Gauge (Radial)
// ========================================

export function renderReadinessGauge(canvasId, score, label = 'Readiness') {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return null;

    destroyChart(canvasId);
    const ctx = canvas.getContext('2d');
    const colors = getThemeColors();

    const getScoreColor = (s) => {
        if (s >= 85) return CHART_COLORS.success;
        if (s >= 70) return CHART_COLORS.warning;
        if (s >= 55) return '#f97316';
        return CHART_COLORS.danger;
    };

    const scoreColor = getScoreColor(score);

    chartInstances[canvasId] = new Chart(ctx, {
        type: 'doughnut',
        data: {
            datasets: [{
                data: [score, 100 - score],
                backgroundColor: [
                    scoreColor,
                    'rgba(0,0,0,0.03)'
                ],
                borderWidth: 0,
                cutout: '75%',
                circumference: 360,
                rotation: -90
            }]
        },
        options: {
            ...CHART_DEFAULTS,
            plugins: {
                ...CHART_DEFAULTS.plugins,
                tooltip: { enabled: false }
            },
            layout: { padding: 20 }
        },
        plugins: [{
            id: 'centerText',
            afterDraw: (chart) => {
                const { ctx, chartArea } = chart;
                ctx.save();
                ctx.font = 'bold 2.5rem var(--font-mono)';
                ctx.fillStyle = scoreColor;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                const centerX = (chartArea.left + chartArea.right) / 2;
                const centerY = (chartArea.top + chartArea.bottom) / 2;
                ctx.fillText(`${Math.round(score)}`, centerX, centerY - 8);
                ctx.font = '0.7rem var(--font-sans)';
                ctx.fillStyle = colors.muted;
                ctx.fillText(label.toUpperCase(), centerX, centerY + 22);
                ctx.restore();
            }
        }]
    });

    return chartInstances[canvasId];
}

// ========================================
// Readiness Trend (Line)
// ========================================

export function renderReadinessTrend(canvasId, days = 30) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return null;

    destroyChart(canvasId);
    const ctx = canvas.getContext('2d');
    const colors = getThemeColors();

    const trend = storage.getReadinessTrend(days);
    if (trend.length === 0) {
        canvas.parentElement.innerHTML = '<p class="text-muted text-center py-4">No readiness data yet</p>';
        return null;
    }

    const labels = trend.map(d => {
        const date = new Date(d.date);
        return date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
    });
    const scores = trend.map(d => d.score);
    const factors = trend.map(d => d.factors || {});

    const gradient = createGradient(ctx,
        'rgba(232,141,141,0.3)',
        'rgba(232,141,141,0)'
    );

    chartInstances[canvasId] = new Chart(ctx, {
        type: 'line',
        data: {
            labels,
            datasets: [{
                label: 'Readiness Score',
                data: scores,
                borderColor: CHART_COLORS.primary,
                backgroundColor: gradient,
                borderWidth: 2,
                fill: true,
                tension: 0.3,
                pointRadius: 0,
                pointHoverRadius: 6,
                pointBackgroundColor: CHART_COLORS.primary,
                pointBorderColor: colors.bg,
                pointBorderWidth: 2
            }]
        },
        options: {
            ...CHART_DEFAULTS,
            scales: {
                ...CHART_DEFAULTS.scales,
                y: {
                    ...CHART_DEFAULTS.scales.y,
                    min: 0,
                    max: 100,
                    ticks: { ...CHART_DEFAULTS.scales.y.ticks, callback: v => v }
                }
            },
            plugins: {
                ...CHART_DEFAULTS.plugins,
                tooltip: {
                    ...CHART_DEFAULTS.plugins.tooltip,
                    callbacks: {
                        label: (ctx) => `Score: ${ctx.parsed.y}`,
                        afterLabel: (ctx) => {
                            const f = factors[ctx.dataIndex];
                            if (!f) return '';
                            return Object.entries(f)
                                .filter(([k]) => k !== 'readiness_score')
                                .map(([k, v]) => `${k}: ${v}/10`)
                                .join(', ');
                        }
                    }
                }
            }
        }
    });

    return chartInstances[canvasId];
}

// ========================================
// Workout Volume (Bar)
// ========================================

export function renderVolumeChart(canvasId, weeks = 12) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return null;

    destroyChart(canvasId);
    const ctx = canvas.getContext('2d');
    const colors = getThemeColors();

    const sessions = storage.getWorkoutSessions();
    if (sessions.length === 0) {
        canvas.parentElement.innerHTML = '<p class="text-muted text-center py-4">No workout data yet</p>';
        return null;
    }

    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - weeks * 7);

    const strengthSessions = sessions.filter(s => (s.workout_type === 'strength' || s.type === 'strength') && new Date(s.date) >= cutoff);
    const cardioSessions = sessions.filter(s => (s.workout_type === 'cardio' || s.type === 'cardio') && new Date(s.date) >= cutoff);

    const hasStrength = strengthSessions.length > 0;
    const hasCardio = cardioSessions.length > 0;

    const weeklyStrength = {};
    const weeklyCardioDist = {};
    const weeklyCardioTime = {};

    strengthSessions.forEach(s => {
        const weekKey = getWeekKey(new Date(s.date));
        weeklyStrength[weekKey] = (weeklyStrength[weekKey] || 0) + (s.total_volume_kg || 0);
    });

    cardioSessions.forEach(s => {
        const weekKey = getWeekKey(new Date(s.date));
        const dist = s.exercises?.[0]?.completed_sets?.[0]?.distance_km || 0;
        const time = s.duration_min || 0;
        weeklyCardioDist[weekKey] = (weeklyCardioDist[weekKey] || 0) + dist;
        weeklyCardioTime[weekKey] = (weeklyCardioTime[weekKey] || 0) + time;
    });

    const allWeeks = new Set([...Object.keys(weeklyStrength), ...Object.keys(weeklyCardioDist)]).sort();
    const labels = Array.from(allWeeks).map(w => `Sem ${w.split('-W')[1]}`);

    const datasets = [];

    if (hasStrength) {
        const strengthData = Array.from(allWeeks).map(w => Math.round(weeklyStrength[w] || 0));
        datasets.push({
            label: 'Volume Force (kg)',
            data: strengthData,
            backgroundColor: strengthData.map((v, i) => {
                const avg = strengthData.filter(x => x > 0).reduce((a, b) => a + b, 0) / Math.max(1, strengthData.filter(x => x > 0).length);
                return v >= avg ? CHART_COLORS.primary : CHART_COLORS.primaryLight;
            }),
            borderRadius: 6,
            borderSkipped: false,
            maxBarThickness: 30,
            yAxisID: 'y'
        });
    }

    if (hasCardio) {
        const cardioDistData = Array.from(allWeeks).map(w => Math.round((weeklyCardioDist[w] || 0) * 10) / 10);
        datasets.push({
            label: 'Distance Cardio (km)',
            data: cardioDistData,
            backgroundColor: CHART_COLORS.info,
            borderColor: CHART_COLORS.info,
            borderWidth: 1,
            borderRadius: 6,
            borderSkipped: false,
            maxBarThickness: 30,
            type: 'line',
            fill: false,
            tension: 0.2,
            pointRadius: 4,
            pointHoverRadius: 6,
            pointBackgroundColor: CHART_COLORS.info,
            yAxisID: 'y1'
        });
    }

    const chartOptions = {
        ...CHART_DEFAULTS,
        scales: {
            ...CHART_DEFAULTS.scales,
            y: {
                ...CHART_DEFAULTS.scales.y,
                position: 'left',
                title: { display: true, text: hasStrength ? 'Volume (kg)' : '', color: colors.text, font: { size: 11 } },
                suggestedMin: 0
            }
        },
        plugins: {
            ...CHART_DEFAULTS.plugins,
            tooltip: {
                ...CHART_DEFAULTS.plugins.tooltip,
                callbacks: {
                    label: (ctx) => {
                        if (ctx.dataset.label.includes('Force')) {
                            return `Volume: ${ctx.parsed.y.toLocaleString()} kg`;
                        }
                        return `Distance: ${ctx.parsed.y.toFixed(1)} km`;
                    }
                }
            }
        }
    };

    if (hasCardio) {
        chartOptions.scales.y1 = {
            position: 'right',
            grid: { drawOnChartArea: false, color: CHART_COLORS.grid },
            ticks: { color: CHART_COLORS.muted, font: { size: 11 } },
            title: { display: true, text: 'Distance (km)', color: CHART_COLORS.info, font: { size: 11 } },
            suggestedMin: 0
        };
    }

    chartInstances[canvasId] = new Chart(ctx, {
        type: 'bar',
        data: { labels, datasets },
        options: chartOptions
    });

    return chartInstances[canvasId];
}

function getWeekKey(date) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + 4 - (d.getDay() || 7));
    const yearStart = new Date(d.getFullYear(), 0, 1);
    const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
    return `${d.getFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

// ========================================
// Exercise Progression (Line with 1RM)
// ========================================

export function renderExerciseProgression(canvasId, exerciseId, sessions = 50) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return null;

    destroyChart(canvasId);
    const ctx = canvas.getContext('2d');
    const colors = getThemeColors();

    const workoutSessions = storage.getWorkoutSessions();
    const exerciseData = [];

    workoutSessions.slice(0, sessions).forEach(ws => {
        ws.exercises?.forEach(ex => {
            if (ex.exercise_id === exerciseId && ex.completed_sets) {
                ex.completed_sets.forEach(set => {
                    if (set.weight_kg && set.reps) {
                        const epley1RM = Math.round(set.weight_kg * (1 + set.reps / 30) * 100) / 100;
                        exerciseData.push({
                            date: ws.date,
                            weight: set.weight_kg,
                            reps: set.reps,
                            rpe: set.rpe,
                            epley_1rm: epley1RM,
                            volume: set.weight_kg * set.reps
                        });
                    }
                });
            }
        });
    });

    if (exerciseData.length === 0) {
        canvas.parentElement.innerHTML = '<p class="text-muted text-center py-4">No data for this exercise</p>';
        return null;
    }

    // Group by date, take best set
    const byDate = {};
    exerciseData.forEach(d => {
        if (!byDate[d.date] || d.epley_1rm > byDate[d.date].epley_1rm) {
            byDate[d.date] = d;
        }
    });

    const sorted = Object.entries(byDate).sort(([a], [b]) => new Date(a) - new Date(b));
    const labels = sorted.map(([d]) => new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }));
    const epleyData = sorted.map(([, v]) => v.epley_1rm);
    const weightData = sorted.map(([, v]) => v.weight);
    const volumeData = sorted.map(([, v]) => v.volume);

    chartInstances[canvasId] = new Chart(ctx, {
        type: 'line',
        data: {
            labels,
            datasets: [{
                label: 'Est. 1RM (Epley)',
                data: epleyData,
                borderColor: CHART_COLORS.primary,
                backgroundColor: 'rgba(232,141,141,0.1)',
                borderWidth: 2,
                fill: true,
                tension: 0.2,
                yAxisID: 'y',
                pointRadius: 4,
                pointHoverRadius: 6
            }, {
                label: 'Working Weight',
                data: weightData,
                borderColor: CHART_COLORS.info,
                backgroundColor: 'rgba(139,92,246,0.1)',
                borderWidth: 1.5,
                borderDash: [5, 5],
                fill: false,
                tension: 0.2,
                yAxisID: 'y',
                pointRadius: 3,
                pointHoverRadius: 5
            }]
        },
        options: {
            ...CHART_DEFAULTS,
            interaction: { mode: 'nearest', axis: 'x', intersect: false },
            scales: {
                ...CHART_DEFAULTS.scales,
                y: {
                    ...CHART_DEFAULTS.scales.y,
                    type: 'linear',
                    position: 'left',
                    title: { display: true, text: 'Weight (kg)', color: colors.text, font: { size: 11 } }
                }
            },
            plugins: {
                ...CHART_DEFAULTS.plugins,
                tooltip: {
                    ...CHART_DEFAULTS.plugins.tooltip,
                    callbacks: {
                        label: (ctx) => {
                            const idx = ctx.dataIndex;
                            const d = sorted[idx][1];
                            if (ctx.datasetIndex === 0) {
                                return `Est. 1RM: ${d.epley_1rm} kg (${d.weight}kg x ${d.reps} @ RPE ${d.rpe})`;
                            }
                            return `Weight: ${d.weight} kg x ${d.reps}`;
                        }
                    }
                }
            }
        }
    });

    return chartInstances[canvasId];
}

// ========================================
// Muscle Volume (Horizontal Bar)
// ========================================

export function renderMuscleVolume(canvasId, weeks = 4) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return null;

    destroyChart(canvasId);
    const ctx = canvas.getContext('2d');
    const colors = getThemeColors();

    const sessions = storage.getWorkoutSessions();
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - weeks * 7);

    const muscleVolume = {};
    const exerciseCatalog = storage.getExerciseCatalog();

    sessions.filter(s => new Date(s.date) >= cutoff).forEach(ws => {
        ws.exercises?.forEach(ex => {
            const catalogEx = exerciseCatalog.find(c => c.id === ex.exercise_id);
            if (!catalogEx) return;

            const allMuscles = [...catalogEx.primary_muscles, ...catalogEx.secondary_muscles];
            const volume = ex.completed_sets?.reduce((sum, set) => sum + (set.weight_kg || 0) * (set.reps || 0), 0) || 0;

            allMuscles.forEach(m => {
                muscleVolume[m] = (muscleVolume[m] || 0) + volume;
            });
        });
    });

    if (Object.keys(muscleVolume).length === 0) {
        canvas.parentElement.innerHTML = '<p class="text-muted text-center py-4">No volume data yet</p>';
        return null;
    }

    const sorted = Object.entries(muscleVolume).sort(([, a], [, b]) => b - a).slice(0, 12);
    const labels = sorted.map(([m]) => formatMuscleName(m));
    const data = sorted.map(([, v]) => Math.round(v));

    const maxVal = Math.max(...data);

    chartInstances[canvasId] = new Chart(ctx, {
        type: 'bar',
        data: {
            labels,
            datasets: [{
                label: 'Volume (kg)',
                data: data,
                backgroundColor: data.map(v => `rgba(232,141,141,${0.4 + 0.6 * (v / maxVal)})`),
                borderColor: CHART_COLORS.primary,
                borderWidth: 1,
                borderRadius: 4,
                indexAxis: 'y',
                maxBarThickness: 30
            }]
        },
        options: {
            ...CHART_DEFAULTS,
            indexAxis: 'y',
            scales: {
                ...CHART_DEFAULTS.scales,
                x: { ...CHART_DEFAULTS.scales.x, grid: { ...CHART_DEFAULTS.scales.x.grid, display: true } },
                y: { ...CHART_DEFAULTS.scales.y, grid: { display: false } }
            },
            plugins: { ...CHART_DEFAULTS.plugins, tooltip: { ...CHART_DEFAULTS.plugins.tooltip, callbacks: { label: ctx => `Volume: ${ctx.parsed.x.toLocaleString()} kg` } } }
        }
    });

    return chartInstances[canvasId];
}

function formatMuscleName(muscle) {
    const names = {
        chest: 'Pectoraux', back: 'Dos', quads: 'Quadriceps', hamstrings: 'Ischios',
        glutes: 'Fessiers', shoulders: 'Épaules', triceps: 'Triceps', biceps: 'Biceps',
        calves: 'Mollets', abs: 'Abdominaux', forearms: 'Avant-bras', adductors: 'Adducteurs',
        abductors: 'Abducteurs', lower_back: 'Lombaires', traps: 'Trapèzes', rear_delts: 'Post. Épaules'
    };
    return names[muscle] || muscle;
}

// ========================================
// Body Composition Trend (Multi-line)
// ========================================

export function renderBodyCompTrend(canvasId, days = 90) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return null;

    destroyChart(canvasId);
    const ctx = canvas.getContext('2d');
    const colors = getThemeColors();

    const trend = storage.getBodyWeightTrend(days);
    if (trend.length === 0) {
        canvas.parentElement.innerHTML = '<p class="text-muted text-center py-4">No body metrics yet</p>';
        return null;
    }

    const labels = trend.map(d => new Date(d.date).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }));
    const weights = trend.map(d => d.weight);
    const bodyFats = trend.map(d => d.body_fat).filter(Boolean);

    const datasets = [{
        label: 'Poids (kg)',
        data: weights,
        borderColor: CHART_COLORS.primary,
        backgroundColor: 'rgba(232,141,141,0.1)',
        borderWidth: 2,
        fill: true,
        tension: 0.2,
        yAxisID: 'y',
        pointRadius: 3,
        pointHoverRadius: 5
    }];

    if (bodyFats.length > 0) {
        datasets.push({
            label: 'Masse grasse (%)',
            data: trend.map(d => d.body_fat || null),
            borderColor: CHART_COLORS.info,
            backgroundColor: 'rgba(139,92,246,0.1)',
            borderWidth: 2,
            borderDash: [5, 5],
            fill: false,
            tension: 0.2,
            yAxisID: 'y1',
            pointRadius: 3,
            pointHoverRadius: 5
        });
    }

    chartInstances[canvasId] = new Chart(ctx, {
        type: 'line',
        data: { labels, datasets },
        options: {
            ...CHART_DEFAULTS,
            interaction: { mode: 'nearest', axis: 'x', intersect: false },
            scales: {
                ...CHART_DEFAULTS.scales,
                y: {
                    ...CHART_DEFAULTS.scales.y,
                    position: 'left',
                    title: { display: true, text: 'Poids (kg)', color: colors.text, font: { size: 11 } },
                    suggestedMin: Math.min(...weights) - 2,
                    suggestedMax: Math.max(...weights) + 2
                },
                y1: {
                    position: 'right',
                    grid: { drawOnChartArea: false, color: CHART_COLORS.grid },
                    ticks: { color: CHART_COLORS.muted, font: { size: 11 } },
                    title: { display: true, text: 'Masse grasse (%)', color: CHART_COLORS.info, font: { size: 11 } },
                    min: 0, max: 40
                }
            }
        }
    });

    return chartInstances[canvasId];
}

// ========================================
// Readiness Factors Radar
// ========================================

export function renderReadinessRadar(canvasId, factors = null) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return null;

    destroyChart(canvasId);
    const ctx = canvas.getContext('2d');
    const colors = getThemeColors();

    const latest = factors || storage.getLatestRecoveryMetric()?.factors || {};
    const labels = ['Sommeil', 'HRV', 'Fatigue', 'Courbatures', 'Motivation', 'Stress', 'ACWR'];
    const keys = ['sleep_quality', 'hrv_score', 'fatigue', 'soreness', 'motivation', 'stress', 'acwr'];
    const data = keys.map(k => {
        const v = latest[k];
        if (v === undefined) return 5;
        // Invert fatigue, soreness, stress, acwr (lower is better)
        if (['fatigue', 'soreness', 'stress', 'acwr'].includes(k)) {
            return Math.max(0, 10 - v);
        }
        return v;
    });

    chartInstances[canvasId] = new Chart(ctx, {
        type: 'radar',
        data: {
            labels,
            datasets: [{
                label: 'Readiness Factors',
                data,
                backgroundColor: 'rgba(232,141,141,0.15)',
                borderColor: CHART_COLORS.primary,
                borderWidth: 2,
                pointBackgroundColor: CHART_COLORS.primary,
                pointBorderColor: colors.bg,
                pointBorderWidth: 2,
                pointRadius: 4
            }]
        },
        options: {
            ...CHART_DEFAULTS,
            scales: {
                r: {
                    min: 0,
                    max: 10,
                    ticks: { display: false },
                    grid: { color: CHART_COLORS.grid },
                    angleLines: { color: CHART_COLORS.grid },
                    pointLabels: { color: colors.text, font: { size: 11 } }
                }
            },
            plugins: { ...CHART_DEFAULTS.plugins, tooltip: { ...CHART_DEFAULTS.plugins.tooltip, callbacks: { label: ctx => `${ctx.label}: ${ctx.parsed.r}/10` } } }
        }
    });

    return chartInstances[canvasId];
}

// ========================================
// Weekly Summary (Small Multiples)
// ========================================

export function renderWeeklySummary(canvasId) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return null;

    destroyChart(canvasId);
    const ctx = canvas.getContext('2d');
    const colors = getThemeColors();

    const stats = storage.getWorkoutStats();
    if (stats.total === 0) {
        canvas.parentElement.innerHTML = '<p class="text-muted text-center py-4">No data yet</p>';
        return null;
    }

    // This is a simple stat display, not a chart
    // Rendered via HTML instead
    return null;
}

// ========================================
// Nutrition Macro Pie
// ========================================

export function renderMacroPie(canvasId, date = null) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return null;

    destroyChart(canvasId);
    const ctx = canvas.getContext('2d');

    const targetDate = date || new Date().toISOString().split('T')[0];
    const summary = storage.getDailyNutritionSummary(targetDate);

    const proteinCals = (summary.protein_g || 0) * 4;
    const carbCals = (summary.carbs_g || 0) * 4;
    const fatCals = (summary.fat_g || 0) * 9;
    const total = proteinCals + carbCals + fatCals;

    if (total === 0) {
        canvas.parentElement.innerHTML = '<p class="text-muted text-center py-4">No nutrition data</p>';
        return null;
    }

    chartInstances[canvasId] = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: ['Protéines', 'Glucides', 'Lipides'],
            datasets: [{
                data: [
                    Math.round(proteinCals / total * 100),
                    Math.round(carbCals / total * 100),
                    Math.round(fatCals / total * 100)
                ],
                backgroundColor: [CHART_COLORS.primary, CHART_COLORS.info, CHART_COLORS.warning],
                borderWidth: 0,
                cutout: '65%'
            }]
        },
        options: {
            ...CHART_DEFAULTS,
            plugins: {
                ...CHART_DEFAULTS.plugins,
                tooltip: {
                    ...CHART_DEFAULTS.plugins.tooltip,
                    callbacks: {
                        label: (ctx) => {
                            const vals = [summary.protein_g, summary.carbs_g, summary.fat_g];
                            return `${ctx.label}: ${ctx.parsed}% (${vals[ctx.dataIndex]}g)`;
                        }
                    }
                },
                legend: { display: true, position: 'bottom', labels: { color: colors.text, font: { size: 11 }, padding: 16, usePointStyle: true } }
            }
        },
        plugins: [{
            id: 'centerText',
            afterDraw: (chart) => {
                const { ctx, chartArea } = chart;
                ctx.save();
                ctx.font = 'bold 1.5rem var(--font-mono)';
                ctx.fillStyle = colors.text;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                const centerX = (chartArea.left + chartArea.right) / 2;
                const centerY = (chartArea.top + chartArea.bottom) / 2;
                ctx.fillText(`${total} kcal`, centerX, centerY);
                ctx.font = '0.75rem var(--font-sans)';
                ctx.fillStyle = colors.muted;
                ctx.fillText('Aujourd\'hui', centerX, centerY + 22);
                ctx.restore();
            }
        }]
    });

    return chartInstances[canvasId];
}

// ========================================
// Hydration Progress (Linear)
// ========================================

export function renderHydrationProgress(canvasId, date = null) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return null;

    destroyChart(canvasId);
    const ctx = canvas.getContext('2d');
    const colors = getThemeColors();

    const targetDate = date || new Date().toISOString().split('T')[0];
    const summary = storage.getDailyNutritionSummary(targetDate);
    const target = 3000; // ml
    const current = summary.water_ml || 0;
    const pct = Math.min(100, (current / target) * 100);

    chartInstances[canvasId] = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: ['Hydratation'],
            datasets: [{
                label: 'Actuel',
                data: [current],
                backgroundColor: CHART_COLORS.info,
                borderRadius: 8,
                maxBarThickness: 60
            }, {
                label: 'Objectif',
                data: [target],
                backgroundColor: 'rgba(0,0,0,0.03)',
                borderColor: colors.muted,
                borderWidth: 1,
                borderDash: [5, 5],
                borderRadius: 8,
                maxBarThickness: 60
            }]
        },
        options: {
            ...CHART_DEFAULTS,
            indexAxis: 'y',
            scales: {
                x: { ...CHART_DEFAULTS.scales.x, max: target, ticks: { ...CHART_DEFAULTS.scales.x.ticks, callback: v => `${v/1000}L` } },
                y: { ...CHART_DEFAULTS.scales.y, display: false }
            },
            plugins: {
                ...CHART_DEFAULTS.plugins,
                tooltip: { enabled: false },
                legend: { display: false }
            }
        },
        plugins: [{
            id: 'progressLabel',
            afterDraw: (chart) => {
                const { ctx, chartArea, scales } = chart;
                const xScale = scales.x;
                const yScale = scales.y;
                const barX = xScale.getPixelForValue(current);
                const barY = yScale.getPixelForValue(0);
                const barHeight = yScale.getPixelForValue(1) - barY;

                ctx.save();
                ctx.font = 'bold 1rem var(--font-mono)';
                ctx.fillStyle = colors.text;
                ctx.textAlign = current > target * 0.6 ? 'right' : 'left';
                ctx.textBaseline = 'middle';
                ctx.fillText(`${Math.round(pct)}% (${current}ml / ${target}ml)`, barX + (current > target * 0.6 ? -10 : 10), barY + barHeight / 2);
                ctx.restore();
            }
        }]
    });

    return chartInstances[canvasId];
}

// ========================================
// Cleanup
// ========================================

export function destroyAllCharts() {
    Object.keys(chartInstances).forEach(destroyChart);
}

// Theme change handler
window.addEventListener('themechange', () => {
    Object.keys(chartInstances).forEach(key => {
        if (chartInstances[key]) {
            chartInstances[key].update('none');
        }
    });
});

export { chartInstances, CHART_COLORS, CHART_DEFAULTS };