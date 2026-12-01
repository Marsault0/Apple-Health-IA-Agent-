"""
Couche de stockage abstraite - JSON local d'abord, migrable vers SQLite/PostgreSQL plus tard.
"""
from __future__ import annotations
import json
import os
from datetime import date, datetime
from pathlib import Path
from typing import Any, Generic, TypeVar, Optional, List
from contextlib import contextmanager
import threading

from core.models import (
    UserProfile, WorkoutSession, ExerciseInstance, CompletedExercise, CompletedSet,
    BodyMetrics, RecoveryMetrics, NutritionLog, MealEntry,
    TrainingProgram, WeeklyTemplate, WeeklyDay, ProgressionRule,
    Exercise, DEFAULT_EXERCISES, GoalType, ActivityLevel, EquipmentAccess, Sex,
    ExerciseCategory
)

T = TypeVar('T')


class StorageError(Exception):
    pass


class JSONStorage(Generic[T]):
    """Stockage JSON générique avec verrouillage thread-safe"""

    def __init__(self, base_dir: Path, subdir: str, model_class: type[T], id_field: str = "id"):
        self.base_dir = base_dir
        self.subdir = subdir
        self.model_class = model_class
        self.id_field = id_field
        self.dir_path = base_dir / subdir
        self.dir_path.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._cache: dict[str, T] = {}
        self._loaded = False

    def _file_path(self, id: str) -> Path:
        return self.dir_path / f"{id}.json"

    def _load_all(self) -> None:
        if self._loaded:
            return
        with self._lock:
            if self._loaded:
                return
            self._cache.clear()
            for file in self.dir_path.glob("*.json"):
                try:
                    with open(file, 'r', encoding='utf-8') as f:
                        data = json.load(f)
                    obj = self.model_class(**data)
                    obj_id = getattr(obj, self.id_field)
                    self._cache[str(obj_id)] = obj
                except Exception as e:
                    print(f"Warning: Failed to load {file}: {e}")
            self._loaded = True

    def get(self, id: str) -> Optional[T]:
        self._load_all()
        return self._cache.get(str(id))

    def get_all(self) -> List[T]:
        self._load_all()
        return list(self._cache.values())

    def save(self, obj: T) -> T:
        with self._lock:
            obj_id = str(getattr(obj, self.id_field))
            # Update updated_at if present
            if hasattr(obj, 'updated_at'):
                obj.updated_at = datetime.now()

            file_path = self._file_path(obj_id)
            with open(file_path, 'w', encoding='utf-8') as f:
                json.dump(obj.model_dump(mode='json'), f, indent=2, ensure_ascii=False)

            self._cache[obj_id] = obj
            return obj

    def delete(self, id: str) -> bool:
        with self._lock:
            file_path = self._file_path(id)
            if file_path.exists():
                file_path.unlink()
                self._cache.pop(str(id), None)
                return True
            return False

    def query(self, **filters) -> List[T]:
        """Filtre simple sur les attributs"""
        self._load_all()
        results = []
        for obj in self._cache.values():
            match = True
            for key, value in filters.items():
                if not hasattr(obj, key) or getattr(obj, key) != value:
                    match = False
                    break
            if match:
                results.append(obj)
        return results

    def clear_cache(self):
        with self._lock:
            self._cache.clear()
            self._loaded = False


class DataManager:
    """Gestionnaire centralisé de toutes les données"""

    def __init__(self, data_dir: str | Path = "data"):
        self.base_dir = Path(data_dir).resolve()
        self.base_dir.mkdir(parents=True, exist_ok=True)

        # Storages
        self.profile = JSONStorage[UserProfile](self.base_dir, "profile", UserProfile)
        self.workouts = JSONStorage[WorkoutSession](self.base_dir, "workouts", WorkoutSession)
        self.body_metrics = JSONStorage[BodyMetrics](self.base_dir, "metrics", BodyMetrics)
        self.recovery = JSONStorage[RecoveryMetrics](self.base_dir, "recovery", RecoveryMetrics)
        self.nutrition = JSONStorage[NutritionLog](self.base_dir, "nutrition", NutritionLog)
        self.programs = JSONStorage[TrainingProgram](self.base_dir, "programs", TrainingProgram)
        self.progression_rules = JSONStorage[ProgressionRule](self.base_dir, "progression", ProgressionRule)
        self.custom_exercises = JSONStorage[Exercise](self.base_dir, "exercises", Exercise)

        # Charger règles de progression par défaut
        self._init_default_progression_rules()

    def _init_default_progression_rules(self):
        """Initialise les règles de progression par défaut si absentes"""
        defaults = [
            ProgressionRule(exercise_category=ExerciseCategory.SQUAT, progression_type="double_progression",
                           load_increment_kg=2.5, rep_range=(6, 10), target_rpe=7),
            ProgressionRule(exercise_category=ExerciseCategory.HINGE, progression_type="double_progression",
                           load_increment_kg=2.5, rep_range=(6, 10), target_rpe=7),
            ProgressionRule(exercise_category=ExerciseCategory.PUSH_HORIZONTAL, progression_type="double_progression",
                           load_increment_kg=2.5, rep_range=(8, 12), target_rpe=7),
            ProgressionRule(exercise_category=ExerciseCategory.PUSH_VERTICAL, progression_type="double_progression",
                           load_increment_kg=1.25, rep_range=(8, 12), target_rpe=7),
            ProgressionRule(exercise_category=ExerciseCategory.PULL_HORIZONTAL, progression_type="double_progression",
                           load_increment_kg=2.5, rep_range=(8, 12), target_rpe=7),
            ProgressionRule(exercise_category=ExerciseCategory.PULL_VERTICAL, progression_type="rpe_based",
                           load_increment_kg=2.5, rep_range=(6, 12), target_rpe=7),
            ProgressionRule(exercise_category=ExerciseCategory.CORE_ANTI_EXT, progression_type="linear",
                           load_increment_kg=0, rep_range=(30, 60), target_rpe=8),  # duration
            ProgressionRule(exercise_category=ExerciseCategory.RUN, progression_type="rpe_based",
                           load_increment_kg=0, rep_range=(30, 60), target_rpe=6),
        ]
        for rule in defaults:
            existing = self.progression_rules.query(exercise_category=rule.exercise_category)
            if not existing:
                self.progression_rules.save(rule)

    # ============= PROFILE =============

    def get_profile(self) -> Optional[UserProfile]:
        profiles = self.profile.get_all()
        return profiles[0] if profiles else None

    def save_profile(self, profile: UserProfile) -> UserProfile:
        return self.profile.save(profile)

    def create_initial_profile(self, **kwargs) -> UserProfile:
        """Crée un profil initial avec valeurs par défaut sensées"""
        profile = UserProfile(**kwargs)
        return self.save_profile(profile)

    # ============= WORKOUTS =============

    def get_workout(self, workout_id: str) -> Optional[WorkoutSession]:
        return self.workouts.get(workout_id)

    def get_workouts(self, start_date: Optional[date] = None, end_date: Optional[date] = None,
                     status: Optional[str] = None) -> List[WorkoutSession]:
        workouts = self.workouts.get_all()
        if start_date:
            workouts = [w for w in workouts if w.date >= start_date]
        if end_date:
            workouts = [w for w in workouts if w.date <= end_date]
        if status:
            workouts = [w for w in workouts if w.status.value == status]
        return sorted(workouts, key=lambda w: w.date, reverse=True)

    def get_recent_workouts(self, limit: int = 10) -> List[WorkoutSession]:
        workouts = self.workouts.get_all()
        workouts.sort(key=lambda w: w.date, reverse=True)
        return workouts[:limit]

    def save_workout(self, workout: WorkoutSession) -> WorkoutSession:
        return self.workouts.save(workout)

    def delete_workout(self, workout_id: str) -> bool:
        return self.workouts.delete(workout_id)

    # ============= METRICS =============

    def get_body_metrics(self, start_date: Optional[date] = None,
                         end_date: Optional[date] = None) -> List[BodyMetrics]:
        metrics = self.body_metrics.get_all()
        if start_date:
            metrics = [m for m in metrics if m.date >= start_date]
        if end_date:
            metrics = [m for m in metrics if m.date <= end_date]
        return sorted(metrics, key=lambda m: m.date)

    def get_latest_body_metrics(self) -> Optional[BodyMetrics]:
        metrics = self.get_body_metrics()
        return metrics[-1] if metrics else None

    def save_body_metrics(self, metrics: BodyMetrics) -> BodyMetrics:
        return self.body_metrics.save(metrics)

    def get_recovery(self, start_date: Optional[date] = None,
                     end_date: Optional[date] = None) -> List[RecoveryMetrics]:
        recovery = self.recovery.get_all()
        if start_date:
            recovery = [r for r in recovery if r.date >= start_date]
        if end_date:
            recovery = [r for r in recovery if r.date <= end_date]
        return sorted(recovery, key=lambda r: r.date)

    def get_latest_recovery(self) -> Optional[RecoveryMetrics]:
        recovery = self.get_recovery()
        return recovery[-1] if recovery else None

    def save_recovery(self, recovery: RecoveryMetrics) -> RecoveryMetrics:
        return self.recovery.save(recovery)

    # ============= NUTRITION =============

    def get_nutrition_log(self, date: date) -> Optional[NutritionLog]:
        logs = self.nutrition.query(date=date)
        return logs[0] if logs else None

    def get_nutrition_range(self, start_date: date, end_date: date) -> List[NutritionLog]:
        logs = self.nutrition.get_all()
        return [l for l in logs if start_date <= l.date <= end_date]

    def save_nutrition_log(self, log: NutritionLog) -> NutritionLog:
        log.recalc_totals()
        return self.nutrition.save(log)

    # ============= PROGRAMS =============

    def get_active_program(self) -> Optional[TrainingProgram]:
        programs = self.programs.get_all()
        active = [p for p in programs if p.is_active]
        return active[0] if active else None

    def get_program(self, program_id: str) -> Optional[TrainingProgram]:
        return self.programs.get(program_id)

    def save_program(self, program: TrainingProgram) -> TrainingProgram:
        return self.programs.save(program)

    # ============= EXERCISES =============

    def get_all_exercises(self) -> List[Exercise]:
        """Combine catalogue par défaut + exercices custom"""
        custom = self.custom_exercises.get_all()
        return DEFAULT_EXERCISES + custom

    def get_exercise(self, exercise_id: str) -> Optional[Exercise]:
        # Check custom first
        custom = self.custom_exercises.get(exercise_id)
        if custom:
            return custom
        # Check default
        for ex in DEFAULT_EXERCISES:
            if ex.id == exercise_id:
                return ex
        return None

    def save_custom_exercise(self, exercise: Exercise) -> Exercise:
        return self.custom_exercises.save(exercise)

    # ============= PROGRESSION RULES =============

    def get_progression_rule(self, category: ExerciseCategory) -> Optional[ProgressionRule]:
        rules = self.progression_rules.query(exercise_category=category)
        return rules[0] if rules else None

    def save_progression_rule(self, rule: ProgressionRule) -> ProgressionRule:
        return self.progression_rules.save(rule)

    # ============= UTILITIES =============

    def export_all_data(self, output_path: Path) -> None:
        """Export complet pour backup/migration"""
        data = {
            "exported_at": datetime.now().isoformat(),
            "profile": [p.model_dump(mode='json') for p in self.profile.get_all()],
            "workouts": [w.model_dump(mode='json') for w in self.workouts.get_all()],
            "body_metrics": [m.model_dump(mode='json') for m in self.body_metrics.get_all()],
            "recovery": [r.model_dump(mode='json') for r in self.recovery.get_all()],
            "nutrition": [n.model_dump(mode='json') for n in self.nutrition.get_all()],
            "programs": [p.model_dump(mode='json') for p in self.programs.get_all()],
            "progression_rules": [r.model_dump(mode='json') for r in self.progression_rules.get_all()],
            "custom_exercises": [e.model_dump(mode='json') for e in self.custom_exercises.get_all()],
        }
        with open(output_path, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=2, ensure_ascii=False)

    def import_data(self, input_path: Path) -> None:
        """Import depuis backup"""
        with open(input_path, 'r', encoding='utf-8') as f:
            data = json.load(f)

        # Clear existing
        for storage in [self.workouts, self.body_metrics, self.recovery,
                       self.nutrition, self.programs, self.progression_rules,
                       self.custom_exercises]:
            for obj in storage.get_all():
                storage.delete(str(getattr(obj, 'id')))

        # Import
        for p in data.get("profile", []):
            self.profile.save(UserProfile(**p))
        for w in data.get("workouts", []):
            self.workouts.save(WorkoutSession(**w))
        for m in data.get("body_metrics", []):
            self.body_metrics.save(BodyMetrics(**m))
        for r in data.get("recovery", []):
            self.recovery.save(RecoveryMetrics(**r))
        for n in data.get("nutrition", []):
            self.nutrition.save(NutritionLog(**n))
        for p in data.get("programs", []):
            self.programs.save(TrainingProgram(**p))
        for r in data.get("progression_rules", []):
            self.progression_rules.save(ProgressionRule(**r))
        for e in data.get("custom_exercises", []):
            self.custom_exercises.save(Exercise(**e))


# Instance globale par défaut
_data_manager: Optional[DataManager] = None


def get_data_manager(data_dir: str | Path = "data") -> DataManager:
    global _data_manager
    if _data_manager is None:
        _data_manager = DataManager(data_dir)
    return _data_manager


def set_data_manager(dm: DataManager) -> None:
    global _data_manager
    _data_manager = dm