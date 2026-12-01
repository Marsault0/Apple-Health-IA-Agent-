from __future__ import annotations
"""
Modèles de données core pour le coach sportif IA.
Utilise Pydantic pour validation, sérialisation, et migration future.
"""
from datetime import date, datetime, time
from enum import Enum
from typing import Optional, Literal
from pydantic import BaseModel, Field, field_validator
import uuid


# ============= ENUMS =============

class Sex(str, Enum):
    MALE = "male"
    FEMALE = "female"
    OTHER = "other"


class ActivityLevel(str, Enum):
    SEDENTARY = "sedentary"           # Peu ou pas d'exercice
    LIGHT = "light"                   # Exercice léger 1-3j/sem
    MODERATE = "moderate"             # Exercice modéré 3-5j/sem
    ACTIVE = "active"                 # Exercice intense 6-7j/sem
    VERY_ACTIVE = "very_active"       # Exercice très intense, travail physique


class GoalType(str, Enum):
    STRENGTH = "strength"                 # Force pure
    HYPERTROPHY = "hypertrophy"           # Prise de muscle
    POWER = "power"                       # Puissance/explosivité
    ENDURANCE = "endurance"               # Endurance fondamentale
    VO2MAX = "vo2max"                     # Vitesse/VO2max
    FAT_LOSS = "fat_loss"                 # Perte de graisse
    RECOMPOSITION = "recomposition"       # Recomposition corporelle
    MOBILITY = "mobility"                 # Mobilité/souplesse
    HEALTH = "health"                     # Santé longévité
    SPORT_SPECIFIC = "sport_specific"     # Performance sport spécifique


class EquipmentAccess(str, Enum):
    NONE = "none"               # Poids de corps seulement
    MINIMAL = "minimal"         # Haltères, bandes, tapis
    HOME_GYM = "home_gym"       # Rack, barre, banc, poulies basiques
    COMMERCIAL_GYM = "commercial_gym"  # Salle complète


class ExerciseCategory(str, Enum):
    # Force - Mouvements fondamentaux
    SQUAT = "squat"                 # Squat, goblet, front, bulgarian
    HINGE = "hinge"                 # Deadlift, RDL, good morning, swing
    PUSH_HORIZONTAL = "push_horizontal"  # Bench press, push-up, dip
    PUSH_VERTICAL = "push_vertical"      # OHP, handstand push-up, pike push-up
    PULL_HORIZONTAL = "pull_horizontal"  # Row, face pull, rear delt
    PULL_VERTICAL = "pull_vertical"      # Pull-up, lat pulldown, chin-up
    CARRY = "carry"                 # Farmer's walk, suitcase carry
    CORE_ANTI_EXT = "core_anti_extension"  # Plank, ab wheel, dead bug
    CORE_ANTI_LAT = "core_anti_lateral"    # Side plank, suitcase carry
    CORE_ROTATION = "core_rotation"        # Russian twist, pallof press
    # Cardio
    RUN = "run"
    BIKE = "bike"
    SWIM = "swim"
    ROW = "row"
    WALK = "walk"
    HIIT = "hiit"
    # Autre
    MOBILITY = "mobility"
    PLYOMETRIC = "plyometric"
    OTHER = "other"


class MuscleGroup(str, Enum):
    QUADS = "quads"
    GLUTES = "glutes"
    HAMSTRINGS = "hamstrings"
    CALVES = "calves"
    CHEST = "chest"
    BACK_LATS = "back_lats"
    BACK_UPPER = "back_upper"       # Trapèzes, rhomboïdes
    BACK_LOWER = "back_lower"       # Lombaires
    SHOULDERS_ANTERIOR = "shoulders_anterior"
    SHOULDERS_LATERAL = "shoulders_lateral"
    SHOULDERS_POSTERIOR = "shoulders_posterior"
    TRICEPS = "triceps"
    BICEPS = "biceps"
    FOREARMS = "forearms"
    ABS = "abs"
    OBLIQUES = "obliques"
    SERRATUS = "serratus"
    ADDUCTORS = "adductors"
    ABDUCTORS = "abductors"


class RPEScale(int, Enum):
    """Rate of Perceived Exertion 1-10"""
    VERY_EASY = 1
    EASY = 2
    MODERATE_EASY = 3
    MODERATE = 4
    MODERATE_HARD = 5
    HARD = 6
    VERY_HARD = 7
    EXTREMELY_HARD = 8
    NEAR_MAX = 9
    MAXIMAL = 10


class SessionStatus(str, Enum):
    PLANNED = "planned"
    COMPLETED = "completed"
    SKIPPED = "skipped"
    PARTIAL = "partial"


class MealType(str, Enum):
    BREAKFAST = "breakfast"
    LUNCH = "lunch"
    DINNER = "dinner"
    PRE_WORKOUT = "pre_workout"
    POST_WORKOUT = "post_workout"
    SNACK = "snack"


# ============= MODELS =============

class UserProfile(BaseModel):
    """Profil utilisateur complet"""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    created_at: datetime = Field(default_factory=datetime.now)
    updated_at: datetime = Field(default_factory=datetime.now)

    # Identité
    name: str
    birth_date: date
    sex: Sex
    height_cm: float = Field(gt=50, lt=250)

    # Objectifs (ordonnés par priorité)
    primary_goals: list[GoalType] = Field(min_length=1, max_length=3)
    secondary_goals: list[GoalType] = Field(default_factory=list)
    sport_specific: Optional[str] = None  # Si SPORT_SPECIFIC dans goals

    # Contexte vie
    activity_level: ActivityLevel
    equipment_access: EquipmentAccess
    training_days_per_week: int = Field(ge=1, le=7)
    session_duration_min: int = Field(ge=20, le=180)

    # Préférences / Contraintes
    preferred_split: Optional[Literal["full_body", "upper_lower", "push_pull_legs", "body_part", "hybrid"]] = None
    injuries_limitations: list[str] = Field(default_factory=list)
    disliked_exercises: list[str] = Field(default_factory=list)
    liked_exercises: list[str] = Field(default_factory=list)

    # Nutrition
    dietary_restrictions: list[str] = Field(default_factory=list)  # vegan, gluten-free, allergies...
    target_calories: Optional[int] = None  # Si None, calculé auto
    target_protein_g_per_kg: float = Field(default=2.0, ge=1.0, le=3.5)

    # Métriques de départ (baseline)
    current_weight_kg: Optional[float] = Field(default=None, gt=30, lt=300)
    current_body_fat_pct: Optional[float] = Field(default=None, ge=3, le=50)

    # Cardio baseline
    resting_hr: Optional[int] = Field(default=None, ge=30, le=120)
    max_hr: Optional[int] = Field(default=None, ge=120, le=220)
    vo2max_estimate: Optional[float] = Field(default=None, ge=20, le=90)
    vma_kmh: Optional[float] = Field(default=None, ge=5, le=25)

    @property
    def age(self) -> int:
        today = date.today()
        return today.year - self.birth_date.year - (
            (today.month, today.day) < (self.birth_date.month, self.birth_date.day)
        )

    @property
    def bmi(self) -> Optional[float]:
        if self.current_weight_kg:
            return round(self.current_weight_kg / ((self.height_cm / 100) ** 2), 1)
        return None

    def estimated_tdee(self) -> int:
        """Estimation TDEE via Mifflin-St Jeor + activité"""
        if not self.current_weight_kg:
            return 2500
        weight = self.current_weight_kg
        height = self.height_cm
        age = self.age
        if self.sex == Sex.MALE:
            bmr = 10 * weight + 6.25 * height - 5 * age + 5
        else:
            bmr = 10 * weight + 6.25 * height - 5 * age - 161
        multipliers = {
            ActivityLevel.SEDENTARY: 1.2,
            ActivityLevel.LIGHT: 1.375,
            ActivityLevel.MODERATE: 1.55,
            ActivityLevel.ACTIVE: 1.725,
            ActivityLevel.VERY_ACTIVE: 1.9,
        }
        return int(bmr * multipliers[self.activity_level])


class Exercise(BaseModel):
    """Définition d'un exercice (catalogue)"""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    category: ExerciseCategory
    primary_muscles: list[MuscleGroup]
    secondary_muscles: list[MuscleGroup] = Field(default_factory=list)
    equipment_needed: list[str] = Field(default_factory=list)
    is_unilateral: bool = False
    is_bodyweight: bool = False
    description: str = ""
    video_url: Optional[str] = None

    # Pour progression
    default_rep_range: tuple[int, int] = (8, 12)  # min, max
    default_sets: int = 3
    loadable: bool = True  # False pour pure bodyweight/mobility


class ExerciseInstance(BaseModel):
    """Un exercice dans une séance (avec params spécifiques)"""
    exercise_id: str
    exercise_name: str  # Dénormalisé pour affichage rapide
    category: ExerciseCategory
    order: int
    target_sets: int
    target_reps_min: int
    target_reps_max: int
    target_rpe: Optional[RPEScale] = None
    target_weight_kg: Optional[float] = None
    target_distance_m: Optional[float] = None
    target_duration_sec: Optional[int] = None
    target_hr_zone: Optional[int] = None  # 1-5
    rest_sec: int = 90
    notes: str = ""
    is_warmup: bool = False


class CompletedSet(BaseModel):
    """Une série réellement effectuée"""
    set_number: int
    reps: int
    weight_kg: Optional[float] = None
    distance_m: Optional[float] = None
    duration_sec: Optional[int] = None
    rpe: Optional[RPEScale] = None
    hr_avg: Optional[int] = None
    completed_at: datetime = Field(default_factory=datetime.now)
    notes: str = ""


class CompletedExercise(BaseModel):
    """Exercice complété avec toutes ses séries"""
    exercise_instance_id: str  # Lien vers ExerciseInstance planned
    exercise_name: str
    category: ExerciseCategory
    order: int
    sets: list[CompletedSet] = Field(default_factory=list)
    actual_rest_sec: Optional[int] = None
    felt_good: Optional[bool] = None  # Subjectif global
    notes: str = ""


class WorkoutSession(BaseModel):
    """Une séance d'entraînement (planifiée ou complétée)"""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    date: date
    status: SessionStatus = SessionStatus.PLANNED
    created_at: datetime = Field(default_factory=datetime.now)
    completed_at: Optional[datetime] = None

    # Planifié
    planned_exercises: list[ExerciseInstance] = Field(default_factory=list)
    focus: list[MuscleGroup] = Field(default_factory=list)  # Focus musculaire
    session_type: Literal["strength", "cardio", "mixed", "mobility", "sport"] = "strength"
    planned_duration_min: Optional[int] = None

    # Réalisé
    completed_exercises: list[CompletedExercise] = Field(default_factory=list)
    actual_duration_min: Optional[int] = None
    session_rpe: Optional[RPEScale] = None  # RPE global séance
    mood_pre: Optional[int] = Field(default=None, ge=1, le=10)
    mood_post: Optional[int] = Field(default=None, ge=1, le=10)
    sleep_hours: Optional[float] = None
    hrv_ms: Optional[int] = None
    notes: str = ""

    @property
    def volume_load_kg(self) -> float:
        """Volume charge total (poids x reps) pour exercices de force"""
        total = 0.0
        for ex in self.completed_exercises:
            for s in ex.sets:
                if s.weight_kg and s.reps:
                    total += s.weight_kg * s.reps
        return total

    @property
    def total_sets(self) -> int:
        return sum(len(ex.sets) for ex in self.completed_exercises)

    @property
    def is_strength_session(self) -> bool:
        return self.session_type in ("strength", "mixed")


class BodyMetrics(BaseModel):
    """Métriques corporelles à une date"""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    date: date
    weight_kg: Optional[float] = Field(default=None, gt=30, lt=300)
    body_fat_pct: Optional[float] = Field(default=None, ge=3, le=50)
    muscle_mass_kg: Optional[float] = None
    waist_cm: Optional[float] = None
    hip_cm: Optional[float] = None
    chest_cm: Optional[float] = None
    arm_cm: Optional[float] = None
    thigh_cm: Optional[float] = None
    calf_cm: Optional[float] = None
    neck_cm: Optional[float] = None
    measured_at: datetime = Field(default_factory=datetime.now)
    method: Literal["scale_bioimpedance", "caliper", "dexa", "tape_measure", "visual_estimate", "other"] = "scale_bioimpedance"
    notes: str = ""


class RecoveryMetrics(BaseModel):
    """Métriques de récupération quotidiennes"""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    date: date
    sleep_hours: Optional[float] = Field(default=None, ge=0, le=16)
    sleep_quality: Optional[int] = Field(default=None, ge=1, le=10)  # 1-10
    hrv_ms: Optional[int] = Field(default=None, ge=10, le=200)
    resting_hr: Optional[int] = Field(default=None, ge=30, le=120)
    fatigue: Optional[int] = Field(default=None, ge=1, le=10)  # 1=frais, 10=épuisé
    soreness: Optional[int] = Field(default=None, ge=1, le=10)  # Courbatures
    motivation: Optional[int] = Field(default=None, ge=1, le=10)
    stress: Optional[int] = Field(default=None, ge=1, le=10)
    illness_injury: bool = False
    notes: str = ""
    recorded_at: datetime = Field(default_factory=datetime.now)

    @property
    def readiness_score(self) -> Optional[float]:
        """Score de readiness 0-100 basé on verfügbar metrics"""
        scores = []
        if self.sleep_hours is not None:
            scores.append(min(self.sleep_hours / 8 * 100, 100))
        if self.sleep_quality is not None:
            scores.append(self.sleep_quality * 10)
        if self.hrv_ms is not None:
            # HRV très individuel, mais on normalise grossièrement
            scores.append(min(self.hrv_ms / 80 * 100, 100))
        if self.fatigue is not None:
            scores.append((11 - self.fatigue) * 10)
        if self.soreness is not None:
            scores.append((11 - self.soreness) * 10)
        if self.motivation is not None:
            scores.append(self.motivation * 10)
        if self.stress is not None:
            scores.append((11 - self.stress) * 10)
        if self.illness_injury:
            return 10.0
        return round(sum(scores) / len(scores), 1) if scores else None


class NutritionLog(BaseModel):
    """Log nutritionnel quotidien"""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    date: date
    meals: list[MealEntry] = Field(default_factory=list)
    total_calories: int = 0
    total_protein_g: float = 0.0
    total_carbs_g: float = 0.0
    total_fat_g: float = 0.0
    total_fiber_g: float = 0.0
    water_l: float = 0.0
    supplements: list[str] = Field(default_factory=list)
    notes: str = ""
    logged_at: datetime = Field(default_factory=datetime.now)

    def recalc_totals(self):
        self.total_calories = sum(m.calories for m in self.meals)
        self.total_protein_g = round(sum(m.protein_g for m in self.meals), 1)
        self.total_carbs_g = round(sum(m.carbs_g for m in self.meals), 1)
        self.total_fat_g = round(sum(m.fat_g for m in self.meals), 1)
        self.total_fiber_g = round(sum(m.fiber_g for m in self.meals), 1)


class MealEntry(BaseModel):
    """Un repas / collation"""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    meal_type: MealType
    name: str  # "Poulet riz brocoli", "Whey + banana", etc.
    calories: int = 0
    protein_g: float = 0.0
    carbs_g: float = 0.0
    fat_g: float = 0.0
    fiber_g: float = 0.0
    time: Optional[time] = None
    is_estimated: bool = True  # True si pas pesé/scanné


class TrainingProgram(BaseModel):
    """Programme d'entraînement sur plusieurs semaines (mésocycle)"""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    created_at: datetime = Field(default_factory=datetime.now)
    start_date: date
    end_date: date
    mesocycle_type: Literal["accumulation", "intensification", "realization", "deload", "maintenance"] = "accumulation"
    primary_focus: list[GoalType] = Field(default_factory=list)
    weekly_template: WeeklyTemplate
    periodization_notes: str = ""
    is_active: bool = True


class WeeklyTemplate(BaseModel):
    """Template hebdomadaire réutilisable"""
    days: list[WeeklyDay] = Field(default_factory=list)

    def get_day(self, weekday: int) -> Optional[WeeklyDay]:  # 0=Monday
        for d in self.days:
            if d.weekday == weekday:
                return d
        return None


class WeeklyDay(BaseModel):
    """Un jour type dans le template hebdo"""
    weekday: int = Field(ge=0, le=6)  # 0=Lundi
    session_type: Literal["strength", "cardio", "mixed", "mobility", "rest", "sport"] = "rest"
    focus: list[MuscleGroup] = Field(default_factory=list)
    planned_exercises: list[ExerciseInstance] = Field(default_factory=list)
    planned_duration_min: Optional[int] = None
    notes: str = ""
    is_optional: bool = False


class ProgressionRule(BaseModel):
    """Règle de progression pour un exercice/mouvement"""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    exercise_category: ExerciseCategory
    progression_type: Literal["linear", "double_progression", "rpe_based", "percentage_based", "wave"] = "double_progression"
    # Linear: +2.5kg/semaine
    # Double: augmenter reps jusqu'au max, puis +charge, reset reps
    # RPE based: viser RPE cible, ajuster charge
    # Percentage: % de 1RM estimé
    # Wave: undulating
    load_increment_kg: float = 2.5
    rep_range: tuple[int, int] = (6, 12)
    target_rpe: RPEScale = RPEScale.HARD  # 7
    deload_every_weeks: int = 6
    deload_volume_pct: float = 0.6
    deload_intensity_pct: float = 0.8


# ============= CATALOGUE EXERCICES PAR DÉFAUT =============

DEFAULT_EXERCISES: list[Exercise] = [
    # SQUAT pattern
    Exercise(name="Goblet Squat", category=ExerciseCategory.SQUAT,
             primary_muscles=[MuscleGroup.QUADS, MuscleGroup.GLUTES],
             secondary_muscles=[MuscleGroup.CALVES, MuscleGroup.ABS],
             equipment_needed=["dumbbell", "kettlebell"],
             default_rep_range=(8, 15), default_sets=3),
    Exercise(name="Barbell Back Squat", category=ExerciseCategory.SQUAT,
             primary_muscles=[MuscleGroup.QUADS, MuscleGroup.GLUTES],
             secondary_muscles=[MuscleGroup.CALVES, MuscleGroup.ABS, MuscleGroup.BACK_LOWER],
             equipment_needed=["barbell", "rack"],
             default_rep_range=(5, 10), default_sets=3, loadable=True),
    Exercise(name="Front Squat", category=ExerciseCategory.SQUAT,
             primary_muscles=[MuscleGroup.QUADS, MuscleGroup.GLUTES, MuscleGroup.ABS],
             secondary_muscles=[MuscleGroup.SHOULDERS_ANTERIOR, MuscleGroup.BACK_UPPER],
             equipment_needed=["barbell", "rack"],
             default_rep_range=(5, 8), default_sets=3),
    Exercise(name="Bulgarian Split Squat", category=ExerciseCategory.SQUAT,
             primary_muscles=[MuscleGroup.QUADS, MuscleGroup.GLUTES],
             secondary_muscles=[MuscleGroup.CALVES, MuscleGroup.ABDUCTORS],
             equipment_needed=["dumbbell", "bench"], is_unilateral=True,
             default_rep_range=(8, 12), default_sets=3),
    Exercise(name="Leg Press", category=ExerciseCategory.SQUAT,
             primary_muscles=[MuscleGroup.QUADS, MuscleGroup.GLUTES],
             secondary_muscles=[MuscleGroup.CALVES],
             equipment_needed=["leg_press_machine"],
             default_rep_range=(10, 15), default_sets=3),

    # HINGE pattern
    Exercise(name="Romanian Deadlift (DB)", category=ExerciseCategory.HINGE,
             primary_muscles=[MuscleGroup.HAMSTRINGS, MuscleGroup.GLUTES],
             secondary_muscles=[MuscleGroup.BACK_LOWER, MuscleGroup.FOREARMS],
             equipment_needed=["dumbbell"],
             default_rep_range=(8, 12), default_sets=3),
    Exercise(name="Barbell Deadlift", category=ExerciseCategory.HINGE,
             primary_muscles=[MuscleGroup.HAMSTRINGS, MuscleGroup.GLUTES, MuscleGroup.BACK_LOWER, MuscleGroup.BACK_UPPER],
             secondary_muscles=[MuscleGroup.FOREARMS, MuscleGroup.CALVES],
             equipment_needed=["barbell"],
             default_rep_range=(5, 8), default_sets=3, loadable=True),
    Exercise(name="Single-Leg RDL (DB)", category=ExerciseCategory.HINGE,
             primary_muscles=[MuscleGroup.HAMSTRINGS, MuscleGroup.GLUTES],
             secondary_muscles=[MuscleGroup.CALVES, MuscleGroup.ABDUCTORS],
             equipment_needed=["dumbbell"], is_unilateral=True,
             default_rep_range=(8, 10), default_sets=3),
    Exercise(name="Kettlebell Swing", category=ExerciseCategory.HINGE,
             primary_muscles=[MuscleGroup.GLUTES, MuscleGroup.HAMSTRINGS],
             secondary_muscles=[MuscleGroup.BACK_LOWER, MuscleGroup.SHOULDERS_POSTERIOR],
             equipment_needed=["kettlebell"],
             default_rep_range=(15, 25), default_sets=3),
    Exercise(name="Hip Thrust", category=ExerciseCategory.HINGE,
             primary_muscles=[MuscleGroup.GLUTES],
             secondary_muscles=[MuscleGroup.HAMSTRINGS, MuscleGroup.QUADS],
             equipment_needed=["barbell", "bench"],
             default_rep_range=(8, 15), default_sets=3),

    # PUSH HORIZONTAL
    Exercise(name="Push-Up", category=ExerciseCategory.PUSH_HORIZONTAL,
             primary_muscles=[MuscleGroup.CHEST, MuscleGroup.SHOULDERS_ANTERIOR, MuscleGroup.TRICEPS],
             secondary_muscles=[MuscleGroup.ABS, MuscleGroup.SERRATUS],
             equipment_needed=[], is_bodyweight=True,
             default_rep_range=(8, 20), default_sets=3),
    Exercise(name="Dumbbell Bench Press", category=ExerciseCategory.PUSH_HORIZONTAL,
             primary_muscles=[MuscleGroup.CHEST, MuscleGroup.SHOULDERS_ANTERIOR, MuscleGroup.TRICEPS],
             secondary_muscles=[MuscleGroup.SERRATUS],
             equipment_needed=["dumbbell", "bench"],
             default_rep_range=(8, 12), default_sets=3),
    Exercise(name="Barbell Bench Press", category=ExerciseCategory.PUSH_HORIZONTAL,
             primary_muscles=[MuscleGroup.CHEST, MuscleGroup.SHOULDERS_ANTERIOR, MuscleGroup.TRICEPS],
             secondary_muscles=[MuscleGroup.SERRATUS],
             equipment_needed=["barbell", "bench", "rack"],
             default_rep_range=(5, 10), default_sets=3, loadable=True),
    Exercise(name="Incline DB Press", category=ExerciseCategory.PUSH_HORIZONTAL,
             primary_muscles=[MuscleGroup.CHEST, MuscleGroup.SHOULDERS_ANTERIOR, MuscleGroup.TRICEPS],
             equipment_needed=["dumbbell", "incline_bench"],
             default_rep_range=(8, 12), default_sets=3),
    Exercise(name="Dip", category=ExerciseCategory.PUSH_HORIZONTAL,
             primary_muscles=[MuscleGroup.CHEST, MuscleGroup.TRICEPS, MuscleGroup.SHOULDERS_ANTERIOR],
             equipment_needed=["dip_station"], is_bodyweight=True,
             default_rep_range=(6, 15), default_sets=3),

    # PUSH VERTICAL
    Exercise(name="Overhead Press (Standing)", category=ExerciseCategory.PUSH_VERTICAL,
             primary_muscles=[MuscleGroup.SHOULDERS_ANTERIOR, MuscleGroup.SHOULDERS_LATERAL, MuscleGroup.TRICEPS],
             secondary_muscles=[MuscleGroup.ABS, MuscleGroup.SERRATUS],
             equipment_needed=["barbell", "rack"],
             default_rep_range=(5, 10), default_sets=3, loadable=True),
    Exercise(name="Seated DB Overhead Press", category=ExerciseCategory.PUSH_VERTICAL,
             primary_muscles=[MuscleGroup.SHOULDERS_ANTERIOR, MuscleGroup.SHOULDERS_LATERAL, MuscleGroup.TRICEPS],
             equipment_needed=["dumbbell", "bench"],
             default_rep_range=(8, 12), default_sets=3),
    Exercise(name="Pike Push-Up", category=ExerciseCategory.PUSH_VERTICAL,
             primary_muscles=[MuscleGroup.SHOULDERS_ANTERIOR, MuscleGroup.TRICEPS],
             equipment_needed=[], is_bodyweight=True,
             default_rep_range=(5, 12), default_sets=3),
    Exercise(name="Landmine Press", category=ExerciseCategory.PUSH_VERTICAL,
             primary_muscles=[MuscleGroup.SHOULDERS_ANTERIOR, MuscleGroup.SHOULDERS_LATERAL, MuscleGroup.TRICEPS],
             equipment_needed=["barbell", "landmine"],
             default_rep_range=(8, 12), default_sets=3),

    # PULL HORIZONTAL
    Exercise(name="Single-Arm DB Row", category=ExerciseCategory.PULL_HORIZONTAL,
             primary_muscles=[MuscleGroup.BACK_LATS, MuscleGroup.BACK_UPPER, MuscleGroup.BICEPS],
             secondary_muscles=[MuscleGroup.FOREARMS, MuscleGroup.SHOULDERS_POSTERIOR],
             equipment_needed=["dumbbell", "bench"], is_unilateral=True,
             default_rep_range=(8, 12), default_sets=3),
    Exercise(name="Seated Cable Row", category=ExerciseCategory.PULL_HORIZONTAL,
             primary_muscles=[MuscleGroup.BACK_LATS, MuscleGroup.BACK_UPPER, MuscleGroup.BICEPS],
             equipment_needed=["cable_machine"],
             default_rep_range=(10, 15), default_sets=3),
    Exercise(name="Chest-Supported Row", category=ExerciseCategory.PULL_HORIZONTAL,
             primary_muscles=[MuscleGroup.BACK_LATS, MuscleGroup.BACK_UPPER, MuscleGroup.BICEPS],
             equipment_needed=["chest_supported_row_machine", "dumbbell"],
             default_rep_range=(8, 12), default_sets=3),
    Exercise(name="Face Pull", category=ExerciseCategory.PULL_HORIZONTAL,
             primary_muscles=[MuscleGroup.SHOULDERS_POSTERIOR, MuscleGroup.BACK_UPPER],
             secondary_muscles=[MuscleGroup.BACK_LATS],
             equipment_needed=["cable_machine", "rope"],
             default_rep_range=(12, 20), default_sets=3),

    # PULL VERTICAL
    Exercise(name="Pull-Up", category=ExerciseCategory.PULL_VERTICAL,
             primary_muscles=[MuscleGroup.BACK_LATS, MuscleGroup.BICEPS, MuscleGroup.FOREARMS],
             secondary_muscles=[MuscleGroup.SHOULDERS_POSTERIOR, MuscleGroup.ABS],
             equipment_needed=["pullup_bar"], is_bodyweight=True,
             default_rep_range=(5, 12), default_sets=3),
    Exercise(name="Chin-Up", category=ExerciseCategory.PULL_VERTICAL,
             primary_muscles=[MuscleGroup.BACK_LATS, MuscleGroup.BICEPS, MuscleGroup.FOREARMS],
             equipment_needed=["pullup_bar"], is_bodyweight=True,
             default_rep_range=(5, 12), default_sets=3),
    Exercise(name="Lat Pulldown", category=ExerciseCategory.PULL_VERTICAL,
             primary_muscles=[MuscleGroup.BACK_LATS, MuscleGroup.BICEPS],
             equipment_needed=["lat_pulldown_machine"],
             default_rep_range=(8, 15), default_sets=3),
    Exercise(name="Assisted Pull-Up", category=ExerciseCategory.PULL_VERTICAL,
             primary_muscles=[MuscleGroup.BACK_LATS, MuscleGroup.BICEPS],
             equipment_needed=["assisted_pullup_machine", "band"],
             default_rep_range=(6, 12), default_sets=3),

    # CORE
    Exercise(name="Plank", category=ExerciseCategory.CORE_ANTI_EXT,
             primary_muscles=[MuscleGroup.ABS],
             secondary_muscles=[MuscleGroup.SHOULDERS_ANTERIOR, MuscleGroup.GLUTES],
             equipment_needed=[], is_bodyweight=True,
             default_rep_range=(30, 60), default_sets=3),  # duration in sec
    Exercise(name="Side Plank", category=ExerciseCategory.CORE_ANTI_LAT,
             primary_muscles=[MuscleGroup.OBLIQUES, MuscleGroup.ABS],
             equipment_needed=[], is_bodyweight=True, is_unilateral=True,
             default_rep_range=(20, 45), default_sets=3),
    Exercise(name="Dead Bug", category=ExerciseCategory.CORE_ANTI_EXT,
             primary_muscles=[MuscleGroup.ABS],
             equipment_needed=[], is_bodyweight=True,
             default_rep_range=(8, 12), default_sets=3),
    Exercise(name="Ab Wheel Rollout", category=ExerciseCategory.CORE_ANTI_EXT,
             primary_muscles=[MuscleGroup.ABS],
             equipment_needed=["ab_wheel"],
             default_rep_range=(5, 12), default_sets=3),
    Exercise(name="Hanging Leg Raise", category=ExerciseCategory.CORE_ANTI_EXT,
             primary_muscles=[MuscleGroup.ABS, MuscleGroup.OBLIQUES],
             equipment_needed=["pullup_bar"],
             default_rep_range=(6, 12), default_sets=3),
    Exercise(name="Pallof Press", category=ExerciseCategory.CORE_ROTATION,
             primary_muscles=[MuscleGroup.OBLIQUES, MuscleGroup.ABS],
             equipment_needed=["cable_machine", "band"],
             default_rep_range=(8, 12), default_sets=3, is_unilateral=True),

    # CARRY
    Exercise(name="Farmer's Walk", category=ExerciseCategory.CARRY,
             primary_muscles=[MuscleGroup.FOREARMS, MuscleGroup.BACK_UPPER, MuscleGroup.CALVES],
             secondary_muscles=[MuscleGroup.ABS, MuscleGroup.SHOULDERS_LATERAL],
             equipment_needed=["dumbbell", "kettlebell"],
             default_rep_range=(30, 60), default_sets=3),  # distance/meters or time

    # CARDIO
    Exercise(name="Easy Run", category=ExerciseCategory.RUN,
             primary_muscles=[], secondary_muscles=[],
             equipment_needed=[], is_bodyweight=True,
             default_rep_range=(30, 60), default_sets=1),  # duration min
    Exercise(name="Interval Run (VO2max)", category=ExerciseCategory.HIIT,
             primary_muscles=[], secondary_muscles=[],
             equipment_needed=[], is_bodyweight=True,
             default_rep_range=(4, 8), default_sets=1),  # reps = intervals
    Exercise(name="Tempo Run", category=ExerciseCategory.RUN,
             primary_muscles=[], secondary_muscles=[],
             equipment_needed=[], is_bodyweight=True,
             default_rep_range=(20, 40), default_sets=1),
    Exercise(name="Cycling (Zone 2)", category=ExerciseCategory.BIKE,
             primary_muscles=[], secondary_muscles=[],
             equipment_needed=["bike"], is_bodyweight=True,
             default_rep_range=(45, 120), default_sets=1),
    Exercise(name="Rowing", category=ExerciseCategory.ROW,
             primary_muscles=[], secondary_muscles=[],
             equipment_needed=["rower"], is_bodyweight=True,
             default_rep_range=(20, 45), default_sets=1),
    Exercise(name="Swimming", category=ExerciseCategory.SWIM,
             primary_muscles=[], secondary_muscles=[],
             equipment_needed=["pool"], is_bodyweight=True,
             default_rep_range=(30, 60), default_sets=1),
    Exercise(name="Brisk Walk", category=ExerciseCategory.WALK,
             primary_muscles=[], secondary_muscles=[],
             equipment_needed=[], is_bodyweight=True,
             default_rep_range=(30, 60), default_sets=1),

    # MOBILITY
    Exercise(name="Hip Mobility Flow", category=ExerciseCategory.MOBILITY,
             primary_muscles=[], secondary_muscles=[],
             equipment_needed=[], is_bodyweight=True,
             default_rep_range=(5, 10), default_sets=1),
    Exercise(name="Thoracic Rotation", category=ExerciseCategory.MOBILITY,
             primary_muscles=[], secondary_muscles=[],
             equipment_needed=[], is_bodyweight=True,
             default_rep_range=(8, 12), default_sets=2, is_unilateral=True),
    Exercise(name="Ankle Dorsiflexion", category=ExerciseCategory.MOBILITY,
             primary_muscles=[], secondary_muscles=[],
             equipment_needed=[], is_bodyweight=True,
             default_rep_range=(10, 15), default_sets=2, is_unilateral=True),
]


def get_exercise_by_name(name: str) -> Optional[Exercise]:
    for ex in DEFAULT_EXERCISES:
        if ex.name.lower() == name.lower():
            return ex
    return None


def get_exercises_by_category(category: ExerciseCategory) -> list[Exercise]:
    return [ex for ex in DEFAULT_EXERCISES if ex.category == category]


def get_exercises_by_equipment(equipment: list[str]) -> list[Exercise]:
    """Filtre exercices faisables avec l'équipement dispo"""
    available = set(equipment)
    result = []
    for ex in DEFAULT_EXERCISES:
        if not ex.equipment_needed:
            result.append(ex)
        elif all(eq in available for eq in ex.equipment_needed):
            result.append(ex)
    return result