/**
 * Coach Sportif IA - Storage Module
 * localStorage wrapper matching Python data models
 * Compatible with Python backend JSON export/import
 */

const STORAGE_KEYS = {
    USER_PROFILE: 'coach_user_profile',
    WORKOUT_SESSIONS: 'coach_workout_sessions',
    BODY_METRICS: 'coach_body_metrics',
    RECOVERY_METRICS: 'coach_recovery_metrics',
    NUTRITION_LOGS: 'coach_nutrition_logs',
    TRAINING_PROGRAM: 'coach_training_program',
    SETTINGS: 'coach_settings',
    EXERCISE_CATALOG: 'coach_exercise_catalog'
};

const DEFAULT_SETTINGS = {
    theme: 'system',
    units: 'metric',
    language: 'fr',
    notifications: true,
    autoBackup: false
};

const DEFAULT_USER_PROFILE = {
    version: '1.0',
    profile: {
        name: '',
        sex: 'male',
        age: 30,
        height_cm: 175,
        activity_level: 'moderately_active',
        goal_type: 'hypertrophy',
        equipment_access: 'home_gym',
        injuries: [],
        preferences: {
            session_duration_min: 60,
            sessions_per_week: 4,
            preferred_split: 'upper_lower',
            cardio_frequency: 2,
            mobility_frequency: 1
        }
    },
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
};

class Storage {
    constructor() {
        this.listeners = new Map();
    }

    // ========================================
    // Core localStorage operations
    // ========================================

    get(key, defaultValue = null) {
        try {
            const item = localStorage.getItem(key);
            return item ? JSON.parse(item) : defaultValue;
        } catch (e) {
            console.error(`Storage get error for ${key}:`, e);
            return defaultValue;
        }
    }

    set(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
            this.notify(key, value);
            return true;
        } catch (e) {
            console.error(`Storage set error for ${key}:`, e);
            return false;
        }
    }

    remove(key) {
        try {
            localStorage.removeItem(key);
            this.notify(key, null);
            return true;
        } catch (e) {
            console.error(`Storage remove error for ${key}:`, e);
            return false;
        }
    }

    clear() {
        try {
            Object.values(STORAGE_KEYS).forEach(key => localStorage.removeItem(key));
            this.notifyAll(null);
            return true;
        } catch (e) {
            console.error('Storage clear error:', e);
            return false;
        }
    }

    // ========================================
    // Event system for reactive UI
    // ========================================

    subscribe(key, callback) {
        if (!this.listeners.has(key)) {
            this.listeners.set(key, new Set());
        }
        this.listeners.get(key).add(callback);
        return () => this.unsubscribe(key, callback);
    }

    unsubscribe(key, callback) {
        if (this.listeners.has(key)) {
            this.listeners.get(key).delete(callback);
        }
    }

    notify(key, value) {
        if (this.listeners.has(key)) {
            this.listeners.get(key).forEach(cb => cb(value));
        }
    }

    notifyAll(value) {
        this.listeners.forEach((callbacks, key) => {
            callbacks.forEach(cb => cb(value));
        });
    }

    // ========================================
    // User Profile
    // ========================================

    getUserProfile() {
        return this.get(STORAGE_KEYS.USER_PROFILE, DEFAULT_USER_PROFILE);
    }

    setUserProfile(profile) {
        const data = {
            ...profile,
            updated_at: new Date().toISOString()
        };
        return this.set(STORAGE_KEYS.USER_PROFILE, data);
    }

    updateUserProfile(updates) {
        const current = this.getUserProfile();
        const merged = this.deepMerge(current, updates);
        merged.updated_at = new Date().toISOString();
        return this.set(STORAGE_KEYS.USER_PROFILE, merged);
    }

    // ========================================
    // Workout Sessions
    // ========================================

    getWorkoutSessions() {
        return this.get(STORAGE_KEYS.WORKOUT_SESSIONS, []);
    }

    setWorkoutSessions(sessions) {
        return this.set(STORAGE_KEYS.WORKOUT_SESSIONS, sessions);
    }

    addWorkoutSession(session) {
        const sessions = this.getWorkoutSessions();
        const newSession = {
            ...session,
            id: session.id || this.generateId(),
            created_at: session.created_at || new Date().toISOString(),
            updated_at: new Date().toISOString()
        };
        sessions.unshift(newSession);
        this.setWorkoutSessions(sessions);
        return newSession;
    }

    updateWorkoutSession(id, updates) {
        const sessions = this.getWorkoutSessions();
        const index = sessions.findIndex(s => s.id === id);
        if (index === -1) return null;
        sessions[index] = { ...sessions[index], ...updates, updated_at: new Date().toISOString() };
        this.setWorkoutSessions(sessions);
        return sessions[index];
    }

    deleteWorkoutSession(id) {
        const sessions = this.getWorkoutSessions().filter(s => s.id !== id);
        return this.setWorkoutSessions(sessions);
    }

    getWorkoutSession(id) {
        return this.getWorkoutSessions().find(s => s.id === id) || null;
    }

    getWorkoutSessionsByDateRange(startDate, endDate) {
        const sessions = this.getWorkoutSessions();
        const start = new Date(startDate).getTime();
        const end = new Date(endDate).getTime();
        return sessions.filter(s => {
            const sessionDate = new Date(s.date).getTime();
            return sessionDate >= start && sessionDate <= end;
        });
    }

    getRecentWorkoutSessions(limit = 10) {
        return this.getWorkoutSessions().slice(0, limit);
    }

    // ========================================
    // Body Metrics
    // ========================================

    getBodyMetrics() {
        return this.get(STORAGE_KEYS.BODY_METRICS, []);
    }

    setBodyMetrics(metrics) {
        return this.set(STORAGE_KEYS.BODY_METRICS, metrics);
    }

    addBodyMetric(metric) {
        const metrics = this.getBodyMetrics();
        const newMetric = {
            ...metric,
            id: metric.id || this.generateId(),
            date: metric.date || new Date().toISOString().split('T')[0],
            created_at: new Date().toISOString()
        };
        metrics.unshift(newMetric);
        this.setBodyMetrics(metrics);
        return newMetric;
    }

    updateBodyMetric(id, updates) {
        const metrics = this.getBodyMetrics();
        const index = metrics.findIndex(m => m.id === id);
        if (index === -1) return null;
        metrics[index] = { ...metrics[index], ...updates };
        this.setBodyMetrics(metrics);
        return metrics[index];
    }

    deleteBodyMetric(id) {
        const metrics = this.getBodyMetrics().filter(m => m.id !== id);
        return this.setBodyMetrics(metrics);
    }

    getLatestBodyMetric() {
        const metrics = this.getBodyMetrics();
        return metrics.length > 0 ? metrics[0] : null;
    }

    getBodyMetricsByDateRange(startDate, endDate) {
        const metrics = this.getBodyMetrics();
        const start = new Date(startDate).getTime();
        const end = new Date(endDate).getTime();
        return metrics.filter(m => {
            const date = new Date(m.date).getTime();
            return date >= start && date <= end;
        });
    }

    // ========================================
    // Recovery Metrics
    // ========================================

    getRecoveryMetrics() {
        return this.get(STORAGE_KEYS.RECOVERY_METRICS, []);
    }

    setRecoveryMetrics(metrics) {
        return this.set(STORAGE_KEYS.RECOVERY_METRICS, metrics);
    }

    addRecoveryMetric(metric) {
        const metrics = this.getRecoveryMetrics();
        const newMetric = {
            ...metric,
            id: metric.id || this.generateId(),
            date: metric.date || new Date().toISOString().split('T')[0],
            created_at: new Date().toISOString()
        };
        metrics.unshift(newMetric);
        this.setRecoveryMetrics(metrics);
        return newMetric;
    }

    updateRecoveryMetric(id, updates) {
        const metrics = this.getRecoveryMetrics();
        const index = metrics.findIndex(m => m.id === id);
        if (index === -1) return null;
        metrics[index] = { ...metrics[index], ...updates };
        this.setRecoveryMetrics(metrics);
        return metrics[index];
    }

    deleteRecoveryMetric(id) {
        const metrics = this.getRecoveryMetrics().filter(m => m.id !== id);
        return this.setRecoveryMetrics(metrics);
    }

    getLatestRecoveryMetric() {
        const metrics = this.getRecoveryMetrics();
        return metrics.length > 0 ? metrics[0] : null;
    }

    getRecoveryMetricsByDateRange(startDate, endDate) {
        const metrics = this.getRecoveryMetrics();
        const start = new Date(startDate).getTime();
        const end = new Date(endDate).getTime();
        return metrics.filter(m => {
            const date = new Date(m.date).getTime();
            return date >= start && date <= end;
        });
    }

    // ========================================
    // Nutrition Logs
    // ========================================

    getNutritionLogs() {
        return this.get(STORAGE_KEYS.NUTRITION_LOGS, []);
    }

    setNutritionLogs(logs) {
        return this.set(STORAGE_KEYS.NUTRITION_LOGS, logs);
    }

    addNutritionLog(log) {
        const logs = this.getNutritionLogs();
        const newLog = {
            ...log,
            id: log.id || this.generateId(),
            date: log.date || new Date().toISOString().split('T')[0],
            created_at: new Date().toISOString()
        };
        logs.unshift(newLog);
        this.setNutritionLogs(logs);
        return newLog;
    }

    updateNutritionLog(id, updates) {
        const logs = this.getNutritionLogs();
        const index = logs.findIndex(l => l.id === id);
        if (index === -1) return null;
        logs[index] = { ...logs[index], ...updates };
        this.setNutritionLogs(logs);
        return logs[index];
    }

    deleteNutritionLog(id) {
        const logs = this.getNutritionLogs().filter(l => l.id !== id);
        return this.setNutritionLogs(logs);
    }

    getNutritionLogsByDate(date) {
        return this.getNutritionLogs().filter(l => l.date === date);
    }

    getNutritionLogsByDateRange(startDate, endDate) {
        const logs = this.getNutritionLogs();
        const start = new Date(startDate).getTime();
        const end = new Date(endDate).getTime();
        return logs.filter(l => {
            const date = new Date(l.date).getTime();
            return date >= start && date <= end;
        });
    }

    getDailyNutritionSummary(date) {
        const logs = this.getNutritionLogsByDate(date);
        return logs.reduce((acc, log) => {
            acc.calories += log.calories || 0;
            acc.protein_g += log.protein_g || 0;
            acc.carbs_g += log.carbs_g || 0;
            acc.fat_g += log.fat_g || 0;
            acc.fiber_g += log.fiber_g || 0;
            acc.water_ml += log.water_ml || 0;
            return acc;
        }, { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0, water_ml: 0 });
    }

    // ========================================
    // Training Program
    // ========================================

    getTrainingProgram() {
        return this.get(STORAGE_KEYS.TRAINING_PROGRAM, null);
    }

    setTrainingProgram(program) {
        const data = program ? {
            ...program,
            updated_at: new Date().toISOString()
        } : null;
        return this.set(STORAGE_KEYS.TRAINING_PROGRAM, data);
    }

    clearTrainingProgram() {
        return this.remove(STORAGE_KEYS.TRAINING_PROGRAM);
    }

    // ========================================
    // Settings
    // ========================================

    getSettings() {
        return this.get(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS);
    }

    setSettings(settings) {
        return this.set(STORAGE_KEYS.SETTINGS, { ...DEFAULT_SETTINGS, ...settings });
    }

    updateSetting(key, value) {
        const settings = this.getSettings();
        settings[key] = value;
        return this.setSettings(settings);
    }

    // ========================================
    // Exercise Catalog (cached from Python)
    // ========================================

    getExerciseCatalog() {
        return this.get(STORAGE_KEYS.EXERCISE_CATALOG, []);
    }

    setExerciseCatalog(catalog) {
        return this.set(STORAGE_KEYS.EXERCISE_CATALOG, catalog);
    }

    // ========================================
    // Export / Import (Python compatible)
    // ========================================

    exportAllData() {
        return {
            version: '1.0',
            exported_at: new Date().toISOString(),
            user_profile: this.getUserProfile(),
            workout_sessions: this.getWorkoutSessions(),
            body_metrics: this.getBodyMetrics(),
            recovery_metrics: this.getRecoveryMetrics(),
            nutrition_logs: this.getNutritionLogs(),
            training_program: this.getTrainingProgram(),
            settings: this.getSettings(),
            exercise_catalog: this.getExerciseCatalog()
        };
    }

    importData(data, merge = false) {
        if (!data || !data.version) {
            throw new Error('Invalid data format');
        }

        if (merge) {
            if (data.user_profile) this.setUserProfile(data.user_profile);
            if (data.workout_sessions) this.setWorkoutSessions(data.workout_sessions);
            if (data.body_metrics) this.setBodyMetrics(data.body_metrics);
            if (data.recovery_metrics) this.setRecoveryMetrics(data.recovery_metrics);
            if (data.nutrition_logs) this.setNutritionLogs(data.nutrition_logs);
            if (data.training_program) this.setTrainingProgram(data.training_program);
            if (data.settings) this.setSettings(data.settings);
            if (data.exercise_catalog) this.setExerciseCatalog(data.exercise_catalog);
        } else {
            if (data.user_profile) this.setUserProfile(data.user_profile);
            if (data.workout_sessions) this.setWorkoutSessions(data.workout_sessions);
            if (data.body_metrics) this.setBodyMetrics(data.body_metrics);
            if (data.recovery_metrics) this.setRecoveryMetrics(data.recovery_metrics);
            if (data.nutrition_logs) this.setNutritionLogs(data.nutrition_logs);
            if (data.training_program) this.setTrainingProgram(data.training_program);
            if (data.settings) this.setSettings(data.settings);
            if (data.exercise_catalog) this.setExerciseCatalog(data.exercise_catalog);
        }

        return true;
    }

    // ========================================
    // Utility
    // ========================================

    generateId() {
        return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    }

    deepMerge(target, source) {
        const result = { ...target };
        for (const key of Object.keys(source)) {
            if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
                result[key] = this.deepMerge(target[key] || {}, source[key]);
            } else {
                result[key] = source[key];
            }
        }
        return result;
    }

    // ========================================
    // Analytics helpers
    // ========================================

    getWorkoutStats() {
        const sessions = this.getWorkoutSessions();
        const total = sessions.length;
        const thisWeek = sessions.filter(s => {
            const sessionDate = new Date(s.date);
            const weekAgo = new Date();
            weekAgo.setDate(weekAgo.getDate() - 7);
            return sessionDate >= weekAgo;
        }).length;
        const thisMonth = sessions.filter(s => {
            const sessionDate = new Date(s.date);
            const monthAgo = new Date();
            monthAgo.setMonth(monthAgo.getMonth() - 1);
            return sessionDate >= monthAgo;
        }).length;

        const byType = sessions.reduce((acc, s) => {
            acc[s.workout_type] = (acc[s.workout_type] || 0) + 1;
            return acc;
        }, {});

        const totalVolume = sessions.reduce((acc, s) => acc + (s.total_volume_kg || 0), 0);
        const totalDuration = sessions.reduce((acc, s) => acc + (s.duration_min || 0), 0);

        return { total, thisWeek, thisMonth, byType, totalVolume, totalDuration };
    }

    getReadinessTrend(days = 30) {
        const metrics = this.getRecoveryMetrics();
        const cutoff = new Date();
        cutoff.setDate(cutoff.getDate() - days);
        return metrics
            .filter(m => new Date(m.date) >= cutoff)
            .map(m => ({ date: m.date, score: m.readiness_score, factors: m.factors }))
            .sort((a, b) => new Date(a.date) - new Date(b.date));
    }

    getBodyWeightTrend(days = 90) {
        const metrics = this.getBodyMetrics();
        const cutoff = new Date();
        cutoff.setDate(cutoff.getDate() - days);
        return metrics
            .filter(m => new Date(m.date) >= cutoff && m.weight_kg)
            .map(m => ({ date: m.date, weight: m.weight_kg, body_fat: m.body_fat_pct }))
            .sort((a, b) => new Date(a.date) - new Date(b.date));
    }
}

// Singleton instance
export const storage = new Storage();

// Export keys for external access
export { STORAGE_KEYS, DEFAULT_SETTINGS, DEFAULT_USER_PROFILE };