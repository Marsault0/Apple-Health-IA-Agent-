/**
 * Coach Sportif IA - Planner Module
 * Ported from Python ProgramPlanner
 * Handles periodization, workout generation, exercise selection, progression
 */

import { storage } from './storage.js';

// ========================================
// Enums & Constants (matching Python models)
// ========================================

export const Sex = { MALE: 'male', FEMALE: 'female' };
export const ActivityLevel = {
    SEDENTARY: 'sedentary',
    LIGHTLY_ACTIVE: 'lightly_active',
    MODERATELY_ACTIVE: 'moderately_active',
    VERY_ACTIVE: 'very_active',
    EXTREMELY_ACTIVE: 'extremely_active'
};
export const GoalType = {
    STRENGTH: 'strength',
    HYPERTROPHY: 'hypertrophy',
    POWER: 'power',
    ENDURANCE: 'endurance',
    GENERAL_FITNESS: 'general_fitness',
    FAT_LOSS: 'fat_loss',
    RECOMPOSITION: 'recomposition'
};
export const EquipmentAccess = {
    NONE: 'none',
    MINIMAL: 'minimal',
    HOME_GYM: 'home_gym',
    COMMERCIAL: 'commercial'
};
export const ExerciseCategory = {
    COMPOUND: 'compound',
    ISOLATION: 'isolation',
    CARDIO: 'cardio',
    MOBILITY: 'mobility',
    CARRY: 'carry',
    CORE: 'core'
};
export const MuscleGroup = {
    CHEST: 'chest', BACK: 'back', QUADS: 'quads', HAMSTRINGS: 'hamstrings',
    GLUTES: 'glutes', SHOULDERS: 'shoulders', TRICEPS: 'triceps', BICEPS: 'biceps',
    CALVES: 'calves', ABS: 'abs', FOREARMS: 'forearms', ADDUCTORS: 'adductors',
    ABDUCTORS: 'abductors', LOWER_BACK: 'lower_back', TRAPS: 'traps', NECK: 'neck'
};
export const RPEScale = {
    VERY_EASY: 1, EASY: 2, MODERATE: 3, SOMEWHAT_HARD: 4, HARD: 5,
    VERY_HARD: 6, EXTREMELY_HARD: 7, NEAR_MAX: 8, MAX: 9, BEYOND_MAX: 10
};
export const SessionStatus = {
    PLANNED: 'planned', IN_PROGRESS: 'in_progress', COMPLETED: 'completed',
    SKIPPED: 'skipped', CANCELLED: 'cancelled'
};
export const ProgressionType = {
    DOUBLE_PROGRESSION: 'double_progression',
    LINEAR: 'linear',
    RPE_BASED: 'rpe_based',
    WAVE: 'wave'
};
export const MesocyclePhase = {
    ACCUMULATION: 'accumulation',
    INTENSIFICATION: 'intensification',
    REALIZATION: 'realization',
    DELOD: 'deload'
};

// ========================================
// Exercise Catalog (matching Python)
// ========================================

const EXERCISE_CATALOG = [
    // Compound Upper Push
    { id: 'bench_press', name: 'Bench Press', category: ExerciseCategory.COMPOUND, primary_muscles: [MuscleGroup.CHEST], secondary_muscles: [MuscleGroup.TRICEPS, MuscleGroup.SHOULDERS], equipment: ['barbell', 'bench'], min_equipment: EquipmentAccess.COMMERCIAL, movement_pattern: 'horizontal_push', bilateral: true },
    { id: 'db_bench_press', name: 'Dumbbell Bench Press', category: ExerciseCategory.COMPOUND, primary_muscles: [MuscleGroup.CHEST], secondary_muscles: [MuscleGroup.TRICEPS, MuscleGroup.SHOULDERS], equipment: ['dumbbells', 'bench'], min_equipment: EquipmentAccess.HOME_GYM, movement_pattern: 'horizontal_push', bilateral: false },
    { id: 'incline_bench_press', name: 'Incline Bench Press', category: ExerciseCategory.COMPOUND, primary_muscles: [MuscleGroup.CHEST], secondary_muscles: [MuscleGroup.TRICEPS, MuscleGroup.SHOULDERS], equipment: ['barbell', 'incline_bench'], min_equipment: EquipmentAccess.COMMERCIAL, movement_pattern: 'incline_push', bilateral: true },
    { id: 'db_incline_press', name: 'Dumbbell Incline Press', category: ExerciseCategory.COMPOUND, primary_muscles: [MuscleGroup.CHEST], secondary_muscles: [MuscleGroup.TRICEPS, MuscleGroup.SHOULDERS], equipment: ['dumbbells', 'incline_bench'], min_equipment: EquipmentAccess.HOME_GYM, movement_pattern: 'incline_push', bilateral: false },
    { id: 'overhead_press', name: 'Overhead Press', category: ExerciseCategory.COMPOUND, primary_muscles: [MuscleGroup.SHOULDERS], secondary_muscles: [MuscleGroup.TRICEPS, MuscleGroup.TRAPS], equipment: ['barbell'], min_equipment: EquipmentAccess.HOME_GYM, movement_pattern: 'vertical_push', bilateral: true },
    { id: 'db_overhead_press', name: 'Dumbbell Overhead Press', category: ExerciseCategory.COMPOUND, primary_muscles: [MuscleGroup.SHOULDERS], secondary_muscles: [MuscleGroup.TRICEPS, MuscleGroup.TRAPS], equipment: ['dumbbells'], min_equipment: EquipmentAccess.HOME_GYM, movement_pattern: 'vertical_push', bilateral: false },
    { id: 'push_ups', name: 'Push-ups', category: ExerciseCategory.COMPOUND, primary_muscles: [MuscleGroup.CHEST], secondary_muscles: [MuscleGroup.TRICEPS, MuscleGroup.SHOULDERS], equipment: [], min_equipment: EquipmentAccess.NONE, movement_pattern: 'horizontal_push', bilateral: true },

    // Compound Upper Pull
    { id: 'pull_ups', name: 'Pull-ups', category: ExerciseCategory.COMPOUND, primary_muscles: [MuscleGroup.BACK], secondary_muscles: [MuscleGroup.BICEPS, MuscleGroup.FOREARMS], equipment: ['pullup_bar'], min_equipment: EquipmentAccess.HOME_GYM, movement_pattern: 'vertical_pull', bilateral: true },
    { id: 'chin_ups', name: 'Chin-ups', category: ExerciseCategory.COMPOUND, primary_muscles: [MuscleGroup.BACK], secondary_muscles: [MuscleGroup.BICEPS, MuscleGroup.FOREARMS], equipment: ['pullup_bar'], min_equipment: EquipmentAccess.HOME_GYM, movement_pattern: 'vertical_pull', bilateral: true },
    { id: 'lat_pulldown', name: 'Lat Pulldown', category: ExerciseCategory.COMPOUND, primary_muscles: [MuscleGroup.BACK], secondary_muscles: [MuscleGroup.BICEPS, MuscleGroup.FOREARMS], equipment: ['cable_machine'], min_equipment: EquipmentAccess.COMMERCIAL, movement_pattern: 'vertical_pull', bilateral: true },
    { id: 'barbell_row', name: 'Barbell Row', category: ExerciseCategory.COMPOUND, primary_muscles: [MuscleGroup.BACK], secondary_muscles: [MuscleGroup.BICEPS, MuscleGroup.FOREARMS, MuscleGroup.REAR_DELTS], equipment: ['barbell'], min_equipment: EquipmentAccess.HOME_GYM, movement_pattern: 'horizontal_pull', bilateral: true },
    { id: 'db_row', name: 'Dumbbell Row', category: ExerciseCategory.COMPOUND, primary_muscles: [MuscleGroup.BACK], secondary_muscles: [MuscleGroup.BICEPS, MuscleGroup.FOREARMS], equipment: ['dumbbells', 'bench'], min_equipment: EquipmentAccess.HOME_GYM, movement_pattern: 'horizontal_pull', bilateral: false },
    { id: 'cable_row', name: 'Cable Row', category: ExerciseCategory.COMPOUND, primary_muscles: [MuscleGroup.BACK], secondary_muscles: [MuscleGroup.BICEPS, MuscleGroup.FOREARMS], equipment: ['cable_machine'], min_equipment: EquipmentAccess.COMMERCIAL, movement_pattern: 'horizontal_pull', bilateral: true },
    { id: 'inverted_row', name: 'Inverted Row', category: ExerciseCategory.COMPOUND, primary_muscles: [MuscleGroup.BACK], secondary_muscles: [MuscleGroup.BICEPS, MuscleGroup.FOREARMS], equipment: ['bar', 'rack'], min_equipment: EquipmentAccess.HOME_GYM, movement_pattern: 'horizontal_pull', bilateral: true },

    // Compound Lower
    { id: 'back_squat', name: 'Back Squat', category: ExerciseCategory.COMPOUND, primary_muscles: [MuscleGroup.QUADS, MuscleGroup.GLUTES], secondary_muscles: [MuscleGroup.HAMSTRINGS, MuscleGroup.ABDOMINALS], equipment: ['barbell', 'rack'], min_equipment: EquipmentAccess.COMMERCIAL, movement_pattern: 'squat', bilateral: true },
    { id: 'front_squat', name: 'Front Squat', category: ExerciseCategory.COMPOUND, primary_muscles: [MuscleGroup.QUADS, MuscleGroup.GLUTES], secondary_muscles: [MuscleGroup.HAMSTRINGS, MuscleGroup.ABDOMINALS], equipment: ['barbell', 'rack'], min_equipment: EquipmentAccess.COMMERCIAL, movement_pattern: 'squat', bilateral: true },
    { id: 'goblet_squat', name: 'Goblet Squat', category: ExerciseCategory.COMPOUND, primary_muscles: [MuscleGroup.QUADS, MuscleGroup.GLUTES], secondary_muscles: [MuscleGroup.HAMSTRINGS, MuscleGroup.ABDOMINALS], equipment: ['dumbbell', 'kettlebell'], min_equipment: EquipmentAccess.MINIMAL, movement_pattern: 'squat', bilateral: true },
    { id: 'bulgarian_split_squat', name: 'Bulgarian Split Squat', category: ExerciseCategory.COMPOUND, primary_muscles: [MuscleGroup.QUADS, MuscleGroup.GLUTES], secondary_muscles: [MuscleGroup.HAMSTRINGS], equipment: ['dumbbells', 'bench'], min_equipment: EquipmentAccess.HOME_GYM, movement_pattern: 'lunge', bilateral: false },
    { id: 'lunges', name: 'Lunges', category: ExerciseCategory.COMPOUND, primary_muscles: [MuscleGroup.QUADS, MuscleGroup.GLUTES], secondary_muscles: [MuscleGroup.HAMSTRINGS], equipment: ['dumbbells'], min_equipment: EquipmentAccess.HOME_GYM, movement_pattern: 'lunge', bilateral: false },
    { id: 'deadlift', name: 'Deadlift', category: ExerciseCategory.COMPOUND, primary_muscles: [MuscleGroup.HAMSTRINGS, MuscleGroup.GLUTES, MuscleGroup.LOWER_BACK], secondary_muscles: [MuscleGroup.BACK, MuscleGroup.FOREARMS], equipment: ['barbell'], min_equipment: EquipmentAccess.HOME_GYM, movement_pattern: 'hinge', bilateral: true },
    { id: 'rdl', name: 'Romanian Deadlift', category: ExerciseCategory.COMPOUND, primary_muscles: [MuscleGroup.HAMSTRINGS, MuscleGroup.GLUTES], secondary_muscles: [MuscleGroup.LOWER_BACK], equipment: ['barbell', 'dumbbells'], min_equipment: EquipmentAccess.HOME_GYM, movement_pattern: 'hinge', bilateral: true },
    { id: 'hip_thrust', name: 'Hip Thrust', category: ExerciseCategory.COMPOUND, primary_muscles: [MuscleGroup.GLUTES], secondary_muscles: [MuscleGroup.HAMSTRINGS, MuscleGroup.QUADS], equipment: ['barbell', 'bench'], min_equipment: EquipmentAccess.HOME_GYM, movement_pattern: 'hinge', bilateral: true },
    { id: 'leg_press', name: 'Leg Press', category: ExerciseCategory.COMPOUND, primary_muscles: [MuscleGroup.QUADS, MuscleGroup.GLUTES], secondary_muscles: [MuscleGroup.HAMSTRINGS], equipment: ['leg_press_machine'], min_equipment: EquipmentAccess.COMMERCIAL, movement_pattern: 'squat', bilateral: true },

    // Isolation
    { id: 'db_fly', name: 'Dumbbell Fly', category: ExerciseCategory.ISOLATION, primary_muscles: [MuscleGroup.CHEST], secondary_muscles: [], equipment: ['dumbbells', 'bench'], min_equipment: EquipmentAccess.HOME_GYM, movement_pattern: 'fly', bilateral: false },
    { id: 'cable_fly', name: 'Cable Fly', category: ExerciseCategory.ISOLATION, primary_muscles: [MuscleGroup.CHEST], secondary_muscles: [], equipment: ['cable_machine'], min_equipment: EquipmentAccess.COMMERCIAL, movement_pattern: 'fly', bilateral: false },
    { id: 'lateral_raise', name: 'Lateral Raise', category: ExerciseCategory.ISOLATION, primary_muscles: [MuscleGroup.SHOULDERS], secondary_muscles: [], equipment: ['dumbbells'], min_equipment: EquipmentAccess.MINIMAL, movement_pattern: 'lateral_raise', bilateral: false },
    { id: 'face_pull', name: 'Face Pull', category: ExerciseCategory.ISOLATION, primary_muscles: [MuscleGroup.REAR_DELTS], secondary_muscles: [MuscleGroup.TRAPS], equipment: ['cable_machine', 'rope'], min_equipment: EquipmentAccess.COMMERCIAL, movement_pattern: 'face_pull', bilateral: true },
    { id: 'db_curl', name: 'Dumbbell Curl', category: ExerciseCategory.ISOLATION, primary_muscles: [MuscleGroup.BICEPS], secondary_muscles: [], equipment: ['dumbbells'], min_equipment: EquipmentAccess.MINIMAL, movement_pattern: 'curl', bilateral: false },
    { id: 'hammer_curl', name: 'Hammer Curl', category: ExerciseCategory.ISOLATION, primary_muscles: [MuscleGroup.BICEPS, MuscleGroup.FOREARMS], secondary_muscles: [], equipment: ['dumbbells'], min_equipment: EquipmentAccess.MINIMAL, movement_pattern: 'curl', bilateral: false },
    { id: 'tricep_extension', name: 'Tricep Extension', category: ExerciseCategory.ISOLATION, primary_muscles: [MuscleGroup.TRICEPS], secondary_muscles: [], equipment: ['dumbbell', 'cable_machine'], min_equipment: EquipmentAccess.MINIMAL, movement_pattern: 'extension', bilateral: false },
    { id: 'skull_crusher', name: 'Skull Crusher', category: ExerciseCategory.ISOLATION, primary_muscles: [MuscleGroup.TRICEPS], secondary_muscles: [], equipment: ['barbell', 'dumbbells', 'bench'], min_equipment: EquipmentAccess.HOME_GYM, movement_pattern: 'extension', bilateral: true },
    { id: 'leg_extension', name: 'Leg Extension', category: ExerciseCategory.ISOLATION, primary_muscles: [MuscleGroup.QUADS], secondary_muscles: [], equipment: ['leg_extension_machine'], min_equipment: EquipmentAccess.COMMERCIAL, movement_pattern: 'extension', bilateral: true },
    { id: 'leg_curl', name: 'Leg Curl', category: ExerciseCategory.ISOLATION, primary_muscles: [MuscleGroup.HAMSTRINGS], secondary_muscles: [], equipment: ['leg_curl_machine'], min_equipment: EquipmentAccess.COMMERCIAL, movement_pattern: 'curl', bilateral: true },
    { id: 'calf_raise', name: 'Calf Raise', category: ExerciseCategory.ISOLATION, primary_muscles: [MuscleGroup.CALVES], secondary_muscles: [], equipment: ['dumbbells', 'calf_machine'], min_equipment: EquipmentAccess.MINIMAL, movement_pattern: 'calf_raise', bilateral: true },
    { id: 'plank', name: 'Plank', category: ExerciseCategory.CORE, primary_muscles: [MuscleGroup.ABS], secondary_muscles: [], equipment: [], min_equipment: EquipmentAccess.NONE, movement_pattern: 'plank', bilateral: true },
    { id: 'hanging_leg_raise', name: 'Hanging Leg Raise', category: ExerciseCategory.CORE, primary_muscles: [MuscleGroup.ABS], secondary_muscles: [], equipment: ['pullup_bar'], min_equipment: EquipmentAccess.HOME_GYM, movement_pattern: 'leg_raise', bilateral: true },

    // Cardio
    { id: 'running', name: 'Running', category: ExerciseCategory.CARDIO, primary_muscles: [MuscleGroup.QUADS, MuscleGroup.HAMSTRINGS, MuscleGroup.CALVES, MuscleGroup.GLUTES], secondary_muscles: [], equipment: [], min_equipment: EquipmentAccess.NONE, movement_pattern: 'running', bilateral: true },
    { id: 'cycling', name: 'Cycling', category: ExerciseCategory.CARDIO, primary_muscles: [MuscleGroup.QUADS, MuscleGroup.HAMSTRINGS, MuscleGroup.CALVES, MuscleGroup.GLUTES], secondary_muscles: [], equipment: ['bike'], min_equipment: EquipmentAccess.HOME_GYM, movement_pattern: 'cycling', bilateral: true },
    { id: 'rowing', name: 'Rowing', category: ExerciseCategory.CARDIO, primary_muscles: [MuscleGroup.BACK, MuscleGroup.QUADS, MuscleGroup.HAMSTRINGS, MuscleGroup.GLUTES], secondary_muscles: [MuscleGroup.BICEPS, MuscleGroup.FOREARMS], equipment: ['rower'], min_equipment: EquipmentAccess.HOME_GYM, movement_pattern: 'rowing', bilateral: true },
    { id: 'swimming', name: 'Swimming', category: ExerciseCategory.CARDIO, primary_muscles: [MuscleGroup.BACK, MuscleGroup.CHEST, MuscleGroup.SHOULDERS, MuscleGroup.QUADS, MuscleGroup.HAMSTRINGS], secondary_muscles: [], equipment: ['pool'], min_equipment: EquipmentAccess.COMMERCIAL, movement_pattern: 'swimming', bilateral: true },

    // Mobility
    { id: 'foam_rolling', name: 'Foam Rolling', category: ExerciseCategory.MOBILITY, primary_muscles: [], secondary_muscles: [], equipment: ['foam_roller'], min_equipment: EquipmentAccess.MINIMAL, movement_pattern: 'smr', bilateral: true },
    { id: 'dynamic_stretching', name: 'Dynamic Stretching', category: ExerciseCategory.MOBILITY, primary_muscles: [], secondary_muscles: [], equipment: [], min_equipment: EquipmentAccess.NONE, movement_pattern: 'dynamic_stretch', bilateral: true },
    { id: 'yoga', name: 'Yoga', category: ExerciseCategory.MOBILITY, primary_muscles: [], secondary_muscles: [], equipment: ['yoga_mat'], min_equipment: EquipmentAccess.MINIMAL, movement_pattern: 'yoga', bilateral: true },
];

// ========================================
// Equipment Hierarchy
// ========================================

const EQUIPMENT_HIERARCHY = {
    [EquipmentAccess.NONE]: 0,
    [EquipmentAccess.MINIMAL]: 1,
    [EquipmentAccess.HOME_GYM]: 2,
    [EquipmentAccess.COMMERCIAL]: 3
};

// ========================================
// Periodization Config
// ========================================

const PHASE_CONFIG = {
    [MesocyclePhase.ACCUMULATION]: { weeks: 4, volume_mult: 1.0, intensity_mult: 0.85, rpe_target: 7, focus: 'Volume & Work Capacity' },
    [MesocyclePhase.INTENSIFICATION]: { weeks: 3, volume_mult: 0.8, intensity_mult: 1.0, rpe_target: 8, focus: 'Strength & Intensity' },
    [MesocyclePhase.REALIZATION]: { weeks: 2, volume_mult: 0.6, intensity_mult: 1.1, rpe_target: 9, focus: 'Peak Performance' },
    [MesocyclePhase.DELOD]: { weeks: 1, volume_mult: 0.4, intensity_mult: 0.6, rpe_target: 5, focus: 'Recovery & Adaptation' }
};

const SPLIT_TEMPLATES = {
    full_body: {
        days: 3,
        pattern: ['A', 'B', 'A', 'B', 'A', 'B', 'rest'],
        session_types: { A: 'full_body', B: 'full_body' }
    },
    upper_lower: {
        days: 4,
        pattern: ['upper', 'lower', 'rest', 'upper', 'lower', 'rest', 'rest'],
        session_types: { upper: 'upper', lower: 'lower' }
    },
    push_pull_legs: {
        days: 6,
        pattern: ['push', 'pull', 'legs', 'rest', 'push', 'pull', 'legs'],
        session_types: { push: 'push', pull: 'pull', legs: 'legs' }
    },
    hybrid: {
        days: 5,
        pattern: ['upper', 'lower', 'rest', 'push', 'pull', 'legs', 'rest'],
        session_types: { upper: 'upper', lower: 'lower', push: 'push', pull: 'pull', legs: 'legs' }
    }
};

// ========================================
// Progression Rules per Phase
// ========================================

const PROGRESSION_RULES = {
    [MesocyclePhase.ACCUMULATION]: { type: ProgressionType.DOUBLE_PROGRESSION, rep_range: [10, 12], sets: 3, weight_increment: 1.25 },
    [MesocyclePhase.INTENSIFICATION]: { type: ProgressionType.LINEAR, rep_range: [6, 8], sets: 4, weight_increment: 2.5 },
    [MesocyclePhase.REALIZATION]: { type: ProgressionType.RPE_BASED, rep_range: [3, 5], sets: 5, weight_increment: 2.5 },
    [MesocyclePhase.DELOD]: { type: ProgressionType.WAVE, rep_range: [8, 10], sets: 2, weight_increment: 0 }
};

// ========================================
// Main Planner Class
// ========================================

export class ProgramPlanner {
    constructor(userProfile = null) {
        this.userProfile = userProfile || storage.getUserProfile().profile;
        this.exerciseCatalog = storage.getExerciseCatalog().length > 0
            ? storage.getExerciseCatalog()
            : EXERCISE_CATALOG;
        storage.setExerciseCatalog(this.exerciseCatalog);
    }

    // ========================================
    // Exercise Filtering
    // ========================================

    getAvailableExercises(category = null, muscleGroup = null, equipmentFilter = null) {
        let exercises = this.exerciseCatalog;

        const userEquipmentLevel = EQUIPMENT_HIERARCHY[this.userProfile.equipment_access] || 0;
        const injuries = this.userProfile.injuries || [];

        exercises = exercises.filter(ex => {
            const exEquipmentLevel = EQUIPMENT_HIERARCHY[ex.min_equipment] || 0;
            if (exEquipmentLevel > userEquipmentLevel) return false;

            if (injuries.length > 0) {
                const affectedMuscles = [...ex.primary_muscles, ...ex.secondary_muscles];
                if (injuries.some(injury => affectedMuscles.includes(injury.toLowerCase()))) {
                    return false;
                }
            }
            return true;
        });

        if (category) {
            exercises = exercises.filter(ex => ex.category === category);
        }
        if (muscleGroup) {
            exercises = exercises.filter(ex =>
                ex.primary_muscles.includes(muscleGroup) || ex.secondary_muscles.includes(muscleGroup)
            );
        }
        if (equipmentFilter) {
            exercises = exercises.filter(ex => ex.equipment.includes(equipmentFilter));
        }

        return exercises;
    }

    getMainLifts(splitType, dayType) {
        const available = this.getAvailableExercises(ExerciseCategory.COMPOUND);
        const lifts = [];

        const pushMuscles = [MuscleGroup.CHEST, MuscleGroup.SHOULDERS, MuscleGroup.TRICEPS];
        const pullMuscles = [MuscleGroup.BACK, MuscleGroup.BICEPS, MuscleGroup.REAR_DELTS];
        const legsMuscles = [MuscleGroup.QUADS, MuscleGroup.HAMSTRINGS, MuscleGroup.GLUTES];

        const getBestLift = (muscles, pattern) => {
            return available
                .filter(ex => ex.movement_pattern === pattern && muscles.some(m => ex.primary_muscles.includes(m)))
                .sort((a, b) => EQUIPMENT_HIERARCHY[b.min_equipment] - EQUIPMENT_HIERARCHY[a.min_equipment])[0];
        };

        switch (dayType) {
            case 'upper':
            case 'push':
                lifts.push(getBestLift([MuscleGroup.CHEST], 'horizontal_push'));
                lifts.push(getBestLift([MuscleGroup.SHOULDERS], 'vertical_push'));
                break;
            case 'lower':
            case 'legs':
                lifts.push(getBestLift([MuscleGroup.QUADS, MuscleGroup.GLUTES], 'squat'));
                lifts.push(getBestLift([MuscleGroup.HAMSTRINGS, MuscleGroup.GLUTES], 'hinge'));
                break;
            case 'pull':
                lifts.push(getBestLift([MuscleGroup.BACK], 'vertical_pull'));
                lifts.push(getBestLift([MuscleGroup.BACK], 'horizontal_pull'));
                break;
            case 'full_body':
                lifts.push(getBestLift([MuscleGroup.CHEST], 'horizontal_push'));
                lifts.push(getBestLift([MuscleGroup.BACK], 'vertical_pull'));
                lifts.push(getBestLift([MuscleGroup.QUADS, MuscleGroup.GLUTES], 'squat'));
                lifts.push(getBestLift([MuscleGroup.HAMSTRINGS, MuscleGroup.GLUTES], 'hinge'));
                break;
        }

        return lifts.filter(Boolean);
    }

    getAccessoryExercises(mainLifts, dayType, count = 3) {
        const usedMuscles = new Set(mainLifts.flatMap(l => [...l.primary_muscles, ...l.secondary_muscles]));
        const available = this.getAvailableExercises(ExerciseCategory.ISOLATION);

        const pushMuscles = [MuscleGroup.CHEST, MuscleGroup.SHOULDERS, MuscleGroup.TRICEPS];
        const pullMuscles = [MuscleGroup.BACK, MuscleGroup.BICEPS, MuscleGroup.REAR_DELTS];

        const targetMuscles = {
            push: [...pushMuscles],
            pull: [...pullMuscles],
            legs: [MuscleGroup.QUADS, MuscleGroup.HAMSTRINGS, MuscleGroup.GLUTES, MuscleGroup.CALVES],
            upper: [...pushMuscles, ...pullMuscles],
            lower: [MuscleGroup.QUADS, MuscleGroup.HAMSTRINGS, MuscleGroup.GLUTES, MuscleGroup.CALVES],
            full_body: [...pushMuscles, ...pullMuscles, MuscleGroup.QUADS, MuscleGroup.HAMSTRINGS, MuscleGroup.GLUTES]
        };

        const targets = targetMuscles[dayType] || [];
        const filtered = available.filter(ex =>
            ex.primary_muscles.some(m => targets.includes(m)) &&
            !ex.primary_muscles.some(m => usedMuscles.has(m))
        );

        // Prioritize different muscles
        const selected = [];
        const usedAccessoryMuscles = new Set();
        for (const ex of filtered) {
            if (selected.length >= count) break;
            const primary = ex.primary_muscles[0];
            if (!usedAccessoryMuscles.has(primary)) {
                selected.push(ex);
                usedAccessoryMuscles.add(primary);
            }
        }

        return selected;
    }

    // ========================================
    // Session Building
    // ========================================

    buildStrengthSession(dayType, phase, weekInPhase, weekInMesocycle) {
        const config = PHASE_CONFIG[phase];
        const progRule = PROGRESSION_RULES[phase];
        const mainLifts = this.getMainLifts(this.userProfile.preferences.preferred_split, dayType);
        const accessories = this.getAccessoryExercises(mainLifts, dayType);

        const session = {
            type: 'strength',
            day_type: dayType,
            phase,
            week_in_mesocycle: weekInMesocycle,
            exercises: []
        };

        // Main lifts
        mainLifts.forEach((lift, idx) => {
            const repRange = progRule.rep_range;
            const targetReps = repRange[1] - Math.floor(weekInPhase / Math.max(1, config.weeks / 2));
            const rpe = config.rpe_target + (idx === 0 ? 0.5 : 0);

            session.exercises.push({
                exercise_id: lift.id,
                exercise_name: lift.name,
                order: idx + 1,
                sets: progRule.sets,
                target_reps: Math.max(targetReps, repRange[0]),
                target_rpe: Math.min(rpe, 9.5),
                rest_sec: 180,
                is_main_lift: true,
                progression: progRule.type,
                weight_increment: progRule.weight_increment,
                notes: `Phase: ${phase}, Week: ${weekInMesocycle}`
            });
        });

        // Accessories
        accessories.forEach((acc, idx) => {
            session.exercises.push({
                exercise_id: acc.id,
                exercise_name: acc.name,
                order: mainLifts.length + idx + 1,
                sets: 3,
                target_reps: 12,
                target_rpe: 8,
                rest_sec: 90,
                is_main_lift: false,
                progression: ProgressionType.DOUBLE_PROGRESSION,
                weight_increment: 1.25,
                notes: `Accessory for ${dayType}`
            });
        });

        // Core
        const coreEx = this.getAvailableExercises(ExerciseCategory.CORE).find(e => e.id === 'plank') ||
                       this.getAvailableExercises(ExerciseCategory.CORE)[0];
        if (coreEx) {
            session.exercises.push({
                exercise_id: coreEx.id,
                exercise_name: coreEx.name,
                order: session.exercises.length + 1,
                sets: 3,
                target_reps: 45,
                target_rpe: 7,
                rest_sec: 60,
                is_main_lift: false,
                is_timed: true,
                notes: 'Core finisher'
            });
        }

        return session;
    }

    buildCardioSession(dayType, phase) {
        const config = PHASE_CONFIG[phase];
        const cardioTypes = ['running', 'cycling', 'rowing', 'swimming'];
        const availableCardio = this.getAvailableExercises(ExerciseCategory.CARDIO);
        const cardio = availableCardio.find(c => cardioTypes.includes(c.id)) || availableCardio[0];

        const session = {
            type: 'cardio',
            day_type: dayType,
            phase,
            exercises: []
        };

        if (!cardio) return session;

        const durations = {
            [MesocyclePhase.ACCUMULATION]: 45,
            [MesocyclePhase.INTENSIFICATION]: 35,
            [MesocyclePhase.REALIZATION]: 30,
            [MesocyclePhase.DELOD]: 25
        };

        const intensities = {
            [MesocyclePhase.ACCUMULATION]: { zone: 2, rpe: 5 },
            [MesocyclePhase.INTENSIFICATION]: { zone: 3, rpe: 6 },
            [MesocyclePhase.REALIZATION]: { zone: 4, rpe: 7 },
            [MesocyclePhase.DELOD]: { zone: 1, rpe: 3 }
        };

        session.exercises.push({
            exercise_id: cardio.id,
            exercise_name: cardio.name,
            order: 1,
            duration_min: durations[phase],
            target_zone: intensities[phase].zone,
            target_rpe: intensities[phase].rpe,
            notes: `Polarized cardio - Zone ${intensities[phase].zone}`
        });

        return session;
    }

    buildMobilitySession(dayType, phase) {
        const mobilityExercises = this.getAvailableExercises(ExerciseCategory.MOBILITY);
        const session = { type: 'mobility', day_type: dayType, phase, exercises: [] };

        mobilityExercises.slice(0, 5).forEach((ex, idx) => {
            session.exercises.push({
                exercise_id: ex.id,
                exercise_name: ex.name,
                order: idx + 1,
                duration_sec: 60,
                target_rpe: 3,
                notes: 'Mobility / Recovery'
            });
        });

        return session;
    }

    // ========================================
    // Weekly Template Generation
    // ========================================

    generateWeeklyTemplate(splitType, phase, weekInMesocycle) {
        const template = SPLIT_TEMPLATES[splitType];
        if (!template) throw new Error(`Unknown split: ${splitType}`);

        const week = { days: [] };
        const sessionMap = new Map();

        template.pattern.forEach((dayLabel, dayIdx) => {
            if (dayLabel === 'rest') {
                week.days.push({ day: dayIdx + 1, label: 'Rest', type: 'rest', sessions: [] });
                return;
            }

            const sessionType = template.session_types[dayLabel];
            let sessions = [];

            if (sessionType === 'full_body' || sessionType === 'upper' || sessionType === 'lower' ||
                sessionType === 'push' || sessionType === 'pull' || sessionType === 'legs') {
                sessions.push(this.buildStrengthSession(sessionType, phase, 0, weekInMesocycle));
            }

            // Add cardio on some days
            const cardioFreq = this.userProfile.preferences.cardio_frequency || 2;
            if (dayIdx % Math.max(1, Math.floor(7 / cardioFreq)) === 0) {
                sessions.push(this.buildCardioSession('cardio', phase));
            }

            // Add mobility
            const mobilityFreq = this.userProfile.preferences.mobility_frequency || 1;
            if (dayIdx % Math.max(1, Math.floor(7 / mobilityFreq)) === 0) {
                sessions.push(this.buildMobilitySession('mobility', phase));
            }

            week.days.push({
                day: dayIdx + 1,
                label: dayLabel.charAt(0).toUpperCase() + dayLabel.slice(1),
                type: sessionType,
                sessions
            });
        });

        return week;
    }

    // ========================================
    // Mesocycle Generation
    // ========================================

    generateMesocycle(startDate = null, splitType = null, lengthWeeks = null) {
        const profile = this.userProfile;
        const split = splitType || profile.preferences.preferred_split || 'upper_lower';
        const totalWeeks = lengthWeeks || 10;
        const start = startDate ? new Date(startDate) : new Date();

        const phases = [
            { phase: MesocyclePhase.ACCUMULATION, weeks: 4 },
            { phase: MesocyclePhase.INTENSIFICATION, weeks: 3 },
            { phase: MesocyclePhase.REALIZATION, weeks: 2 },
            { phase: MesocyclePhase.DELOD, weeks: 1 }
        ];

        // Adjust phase lengths based on total weeks
        const totalPhaseWeeks = phases.reduce((sum, p) => sum + p.weeks, 0);
        const scale = totalWeeks / totalPhaseWeeks;
        phases.forEach(p => { p.weeks = Math.round(p.weeks * scale); });

        const mesocycle = {
            id: `meso-${Date.now()}`,
            name: `${profile.goal_type} Mesocycle`,
            split_type: split,
            start_date: start.toISOString().split('T')[0],
            total_weeks: totalWeeks,
            phases: [],
            weeks: []
        };

        let currentDate = new Date(start);
        let weekInMesocycle = 1;

        for (const phaseInfo of phases) {
            const phase = phaseInfo.phase;
            const phaseWeeks = phaseInfo.weeks;

            mesocycle.phases.push({
                phase,
                start_week: weekInMesocycle,
                weeks: phaseWeeks,
                config: PHASE_CONFIG[phase]
            });

            for (let w = 0; w < phaseWeeks; w++) {
                const weekStart = new Date(currentDate);
                const weekTemplate = this.generateWeeklyTemplate(split, phase, weekInMesocycle);

                mesocycle.weeks.push({
                    week_number: weekInMesocycle,
                    phase,
                    start_date: weekStart.toISOString().split('T')[0],
                    end_date: new Date(weekStart.getTime() + 6 * 86400000).toISOString().split('T')[0],
                    template: weekTemplate
                });

                currentDate.setDate(currentDate.getDate() + 7);
                weekInMesocycle++;
            }
        }

        mesocycle.end_date = new Date(currentDate.getTime() - 86400000).toISOString().split('T')[0];
        return mesocycle;
    }

    // ========================================
    // Next Mesocycle (Auto-progression)
    // ========================================

    generateNextMesocycle(currentMesocycle, completedWeeks) {
        const lastPhase = currentMesocycle.phases[currentMesocycle.phases.length - 1].phase;
        const nextPhaseOrder = [MesocyclePhase.ACCUMULATION, MesocyclePhase.INTENSIFICATION, MesocyclePhase.REALIZATION, MesocyclePhase.DELOD];
        const lastIdx = nextPhaseOrder.indexOf(lastPhase);
        const nextPhase = nextPhaseOrder[(lastIdx + 1) % nextPhaseOrder.length];

        // Analyze progress to adjust
        const sessions = storage.getWorkoutSessionsByDateRange(
            currentMesocycle.start_date,
            currentMesocycle.end_date
        );

        let adjustVolume = 0;
        if (sessions.length > 0) {
            const avgRPE = sessions.reduce((sum, s) => sum + (s.avg_rpe || 0), 0) / sessions.length;
            if (avgRPE > 8.5) adjustVolume = -1;
            else if (avgRPE < 6.5) adjustVolume = 1;
        }

        return this.generateMesocycle(
            currentMesocycle.end_date,
            currentMesocycle.split_type,
            10 + adjustVolume
        );
    }

    // ========================================
    // Workout for Specific Date
    // ========================================

    generateWorkoutForDate(date, mesocycle) {
        const targetDate = new Date(date);
        const startDate = new Date(mesocycle.start_date);
        const diffDays = Math.floor((targetDate - startDate) / 86400000);

        if (diffDays < 0 || diffDays >= mesocycle.total_weeks * 7) {
            return null;
        }

        const weekIndex = Math.floor(diffDays / 7);
        const dayIndex = diffDays % 7;

        if (weekIndex >= mesocycle.weeks.length) return null;

        const week = mesocycle.weeks[weekIndex];
        const day = week.template.days[dayIndex];

        if (day.type === 'rest') {
            return { date: date, type: 'rest', sessions: [], is_rest: true };
        }

        return {
            date: date,
            week: week.week_number,
            phase: week.phase,
            day: day.day,
            label: day.label,
            type: day.type,
            sessions: day.sessions,
            is_rest: false
        };
    }

    // ========================================
    // Progression Application
    // ========================================

    applyWeeklyProgression(previousSession, currentWeek, phase) {
        const progRule = PROGRESSION_RULES[phase];
        const progressed = JSON.parse(JSON.stringify(previousSession));

        progressed.exercises.forEach(ex => {
            if (ex.is_main_lift && ex.last_weight) {
                switch (progRule.type) {
                    case ProgressionType.DOUBLE_PROGRESSION:
                        if (ex.last_reps >= ex.target_reps && ex.last_rpe <= ex.target_rpe) {
                            ex.target_weight = (ex.last_weight || 0) + ex.weight_increment;
                        } else {
                            ex.target_weight = ex.last_weight;
                        }
                        break;
                    case ProgressionType.LINEAR:
                        ex.target_weight = (ex.last_weight || 0) + ex.weight_increment;
                        break;
                    case ProgressionType.RPE_BASED:
                        if (ex.last_rpe < ex.target_rpe - 0.5) {
                            ex.target_weight = (ex.last_weight || 0) + ex.weight_increment;
                        } else if (ex.last_rpe > ex.target_rpe + 0.5) {
                            ex.target_weight = Math.max(0, (ex.last_weight || 0) - ex.weight_increment);
                        } else {
                            ex.target_weight = ex.last_weight;
                        }
                        break;
                    case ProgressionType.WAVE:
                        const waveWeek = currentWeek % 3;
                        const multipliers = [1.0, 1.02, 0.98];
                        ex.target_weight = Math.round((ex.last_weight || 0) * multipliers[waveWeek] * 100) / 100;
                        break;
                }
            }
        });

        return progressed;
    }

    // ========================================
    // 1RM Estimation (Epley)
    // ========================================

    static estimate1RM(weight, reps) {
        if (reps <= 1) return weight;
        return Math.round(weight * (1 + reps / 30) * 100) / 100;
    }

    static estimateRepsAtWeight(weight, targetWeight, reps) {
        const oneRM = this.estimate1RM(weight, reps);
        if (targetWeight >= oneRM) return 1;
        return Math.max(1, Math.round(30 * (oneRM / targetWeight - 1)));
    }

    // ========================================
    // Volume Calculation
    // ========================================

    calculateSessionVolume(session) {
        return session.exercises.reduce((sum, ex) => {
            if (ex.target_weight && ex.target_reps && ex.sets) {
                return sum + ex.target_weight * ex.target_reps * ex.sets;
            }
            return sum;
        }, 0);
    }

    calculateWeeklyVolume(week) {
        return week.template.days.reduce((sum, day) => {
            return sum + day.sessions.reduce((s, sess) => s + this.calculateSessionVolume(sess), 0);
        }, 0);
    }
}

// ========================================
// Export singleton instance
// ========================================

export const planner = new ProgramPlanner();
export { EXERCISE_CATALOG, EQUIPMENT_HIERARCHY, PHASE_CONFIG, SPLIT_TEMPLATES, PROGRESSION_RULES };