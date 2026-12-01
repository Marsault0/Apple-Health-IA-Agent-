"""
Moteur de planification - Génère des programmes d'entraînement personnalisés
basés sur le profil, objectifs, historique, et fatigue.
"""
from __future__ import annotations
from datetime import date, timedelta
from typing import Optional, Literal
from collections import defaultdict
import random

from core.models import (
    UserProfile, Exercise, ExerciseInstance, ExerciseCategory, MuscleGroup,
    WeeklyTemplate, WeeklyDay, TrainingProgram, ProgressionRule,
    GoalType, ActivityLevel, EquipmentAccess, SessionStatus,
    WorkoutSession,
    DEFAULT_EXERCISES, get_exercises_by_equipment, get_exercise_by_name
)
from core.storage import DataManager, get_data_manager


class ProgramPlanner:
    """Générateur de programmes d'entraînement adaptatifs"""

    def __init__(self, data_manager: Optional[DataManager] = None):
        self.dm = data_manager or get_data_manager()
        self.profile = self.dm.get_profile()
        if not self.profile:
            raise ValueError("Profil utilisateur requis. Créez-le d'abord.")

    # ============= SELECTION EXERCICES =============

    def _get_available_exercises(self) -> list[Exercise]:
        """Filtre exercices selon équipement et limitations"""
        equipment_map = {
            EquipmentAccess.NONE: [],
            EquipmentAccess.MINIMAL: ["dumbbell", "kettlebell", "band", "bench", "pullup_bar"],
            EquipmentAccess.HOME_GYM: ["dumbbell", "kettlebell", "band", "bench", "pullup_bar",
                                       "barbell", "rack", "landmine", "dip_station"],
            EquipmentAccess.COMMERCIAL_GYM: ["dumbbell", "kettlebell", "band", "bench", "pullup_bar",
                                             "barbell", "rack", "landmine", "dip_station",
                                             "cable_machine", "lat_pulldown_machine", "leg_press_machine",
                                             "chest_supported_row_machine", "assisted_pullup_machine",
                                             "ab_wheel", "rower", "bike"],
        }
        available_equip = equipment_map.get(self.profile.equipment_access, [])
        exercises = get_exercises_by_equipment(available_equip)

        # Exclure exercices disliked
        disliked = set(e.lower() for e in self.profile.disliked_exercises)
        exercises = [e for e in exercises if e.name.lower() not in disliked]

        # Exclure selon blessures
        injuries = [i.lower() for i in self.profile.injuries_limitations]
        filtered = []
        for ex in exercises:
            skip = False
            for inj in injuries:
                if "epaule" in inj or "shoulder" in inj:
                    if ex.category in (ExerciseCategory.PUSH_VERTICAL, ExerciseCategory.PULL_VERTICAL):
                        skip = True
                if "dos" in inj or "back" in inj or "lombaire" in inj:
                    if ex.category in (ExerciseCategory.HINGE, ExerciseCategory.PULL_HORIZONTAL):
                        skip = True
                if "genou" in inj or "knee" in inj:
                    if ex.category == ExerciseCategory.SQUAT:
                        skip = True
            if not skip:
                filtered.append(ex)
        return filtered

    def _select_main_lifts(self, exercises: list[Exercise], pattern: ExerciseCategory,
                           count: int = 1) -> list[Exercise]:
        """Sélectionne les exercices principaux pour un pattern"""
        candidates = [e for e in exercises if e.category == pattern]
        if not candidates:
            return []

        # Prioriser: composés > unilatéraux > machines > bodyweight
        def priority(ex: Exercise) -> tuple:
            score = 0
            if ex.loadable:
                score += 100
            if not ex.is_unilateral and not ex.is_bodyweight:
                score += 50
            elif ex.is_unilateral:
                score += 20
            if "barbell" in ex.equipment_needed:
                score += 30
            return (-score, ex.name)

        candidates.sort(key=priority)
        return candidates[:count]

    def _select_accessory(self, exercises: list[Exercise], category: ExerciseCategory,
                          exclude: list[str], count: int = 1) -> list[Exercise]:
        """Sélectionne exercices accessoires"""
        candidates = [e for e in exercises if e.category == category and e.name not in exclude]
        if not candidates:
            return []
        # Variété: privilégier unilatéraux/machines pour accessoires
        candidates.sort(key=lambda e: (0 if e.is_unilateral else 1, e.name))
        return candidates[:count]

    # ============= BUILD SESSIONS =============

    def build_strength_session(self, focus: list[MuscleGroup],
                               session_num: int, week_num: int) -> list[ExerciseInstance]:
        """Construit une séance de force selon focus musculaire"""
        exercises_avail = self._get_available_exercises()
        session = []
        order = 0
        used_names = set()

        # Map focus -> patterns principaux
        focus_to_patterns = {
            MuscleGroup.QUADS: [ExerciseCategory.SQUAT],
            MuscleGroup.GLUTES: [ExerciseCategory.HINGE, ExerciseCategory.SQUAT],
            MuscleGroup.HAMSTRINGS: [ExerciseCategory.HINGE],
            MuscleGroup.CHEST: [ExerciseCategory.PUSH_HORIZONTAL],
            MuscleGroup.BACK_LATS: [ExerciseCategory.PULL_VERTICAL, ExerciseCategory.PULL_HORIZONTAL],
            MuscleGroup.BACK_UPPER: [ExerciseCategory.PULL_HORIZONTAL, ExerciseCategory.PULL_VERTICAL],
            MuscleGroup.SHOULDERS_ANTERIOR: [ExerciseCategory.PUSH_VERTICAL, ExerciseCategory.PUSH_HORIZONTAL],
            MuscleGroup.SHOULDERS_LATERAL: [ExerciseCategory.PUSH_VERTICAL],
            MuscleGroup.SHOULDERS_POSTERIOR: [ExerciseCategory.PULL_HORIZONTAL],
            MuscleGroup.TRICEPS: [ExerciseCategory.PUSH_HORIZONTAL, ExerciseCategory.PUSH_VERTICAL],
            MuscleGroup.BICEPS: [ExerciseCategory.PULL_VERTICAL, ExerciseCategory.PULL_HORIZONTAL],
        }

        # 1. Exercice principal (compound) pour le focus principal
        primary_focus = focus[0] if focus else MuscleGroup.QUADS
        main_patterns = focus_to_patterns.get(primary_focus, [ExerciseCategory.SQUAT])

        for pattern in main_patterns[:1]:
            mains = self._select_main_lifts(exercises_avail, pattern, 1)
            for ex in mains:
                rule = self.dm.get_progression_rule(pattern)
                rep_range = rule.rep_range if rule else (6, 10)
                target_rpe = rule.target_rpe if rule else 7

                session.append(ExerciseInstance(
                    exercise_id=ex.id,
                    exercise_name=ex.name,
                    category=ex.category,
                    order=order,
                    target_sets=3 if pattern in (ExerciseCategory.SQUAT, ExerciseCategory.HINGE) else 3,
                    target_reps_min=rep_range[0],
                    target_reps_max=rep_range[1],
                    target_rpe=target_rpe,
                    rest_sec=180 if pattern in (ExerciseCategory.SQUAT, ExerciseCategory.HINGE) else 120,
                ))
                used_names.add(ex.name)
                order += 1

        # 2. Secondaire (autre pattern majeur)
        secondary_patterns = [ExerciseCategory.HINGE, ExerciseCategory.PUSH_HORIZONTAL,
                             ExerciseCategory.PULL_VERTICAL, ExerciseCategory.PULL_HORIZONTAL,
                             ExerciseCategory.PUSH_VERTICAL]
        for pattern in secondary_patterns:
            if pattern in main_patterns:
                continue
            mains = self._select_main_lifts(exercises_avail, pattern, 1)
            for ex in mains:
                if ex.name in used_names:
                    continue
                rule = self.dm.get_progression_rule(pattern)
                rep_range = rule.rep_range if rule else (8, 12)
                session.append(ExerciseInstance(
                    exercise_id=ex.id,
                    exercise_name=ex.name,
                    category=ex.category,
                    order=order,
                    target_sets=3,
                    target_reps_min=rep_range[0],
                    target_reps_max=rep_range[1],
                    target_rpe=rule.target_rpe if rule else 7,
                    rest_sec=120,
                ))
                used_names.add(ex.name)
                order += 1
                break  # Un seul secondaire

        # 3. Accessoires (2-3)
        accessory_patterns = [
            (ExerciseCategory.PUSH_HORIZONTAL, MuscleGroup.CHEST in focus or MuscleGroup.TRICEPS in focus),
            (ExerciseCategory.PULL_HORIZONTAL, MuscleGroup.BACK_UPPER in focus or MuscleGroup.SHOULDERS_POSTERIOR in focus),
            (ExerciseCategory.CORE_ANTI_EXT, True),
            (ExerciseCategory.CARRY, True),
        ]

        for pattern, condition in accessory_patterns:
            if len(session) >= 6:  # Max exercices par séance
                break
            if not condition:
                continue
            accessories = self._select_accessory(exercises_avail, pattern, list(used_names), 1)
            for ex in accessories:
                rule = self.dm.get_progression_rule(pattern)
                rep_range = rule.rep_range if rule else (10, 15)
                session.append(ExerciseInstance(
                    exercise_id=ex.id,
                    exercise_name=ex.name,
                    category=ex.category,
                    order=order,
                    target_sets=2 if pattern == ExerciseCategory.CARRY else 3,
                    target_reps_min=rep_range[0],
                    target_reps_max=rep_range[1],
                    target_rpe=8,
                    rest_sec=90,
                ))
                used_names.add(ex.name)
                order += 1

        return session

    def build_cardio_session(self, session_type: Literal["easy", "tempo", "intervals", "long"],
                             week_num: int) -> list[ExerciseInstance]:
        """Construit une séance cardio"""
        exercises_avail = self._get_available_exercises()
        cardio_exercises = [e for e in exercises_avail if e.category in
                           (ExerciseCategory.RUN, ExerciseCategory.BIKE, ExerciseCategory.ROW,
                            ExerciseCategory.SWIM, ExerciseCategory.WALK, ExerciseCategory.HIIT)]
        if not cardio_exercises:
            return []

        # Préférer course si dispo, sinon vélo/rower
        preferred_order = [ExerciseCategory.RUN, ExerciseCategory.BIKE, ExerciseCategory.ROW,
                          ExerciseCategory.SWIM, ExerciseCategory.WALK]
        cardio_exercises.sort(key=lambda e: preferred_order.index(e.category) if e.category in preferred_order else 99)
        main_cardio = cardio_exercises[0]

        session = []
        if session_type == "easy":
            session.append(ExerciseInstance(
                exercise_id=main_cardio.id,
                exercise_name=main_cardio.name,
                category=main_cardio.category,
                order=0,
                target_sets=1,
                target_reps_min=30,
                target_reps_max=45,
                target_rpe=4,
                rest_sec=0,
            ))
        elif session_type == "tempo":
            session.append(ExerciseInstance(
                exercise_id=main_cardio.id,
                exercise_name=f"{main_cardio.name} - Tempo",
                category=main_cardio.category,
                order=0,
                target_sets=1,
                target_reps_min=20,
                target_reps_max=30,
                target_rpe=6,
                rest_sec=0,
            ))
        elif session_type == "intervals":
            # Intervalle type: 4-6 x 3-5min à RPE 8-9
            session.append(ExerciseInstance(
                exercise_id=main_cardio.id,
                exercise_name=f"{main_cardio.name} - Intervals",
                category=ExerciseCategory.HIIT,
                order=0,
                target_sets=1,
                target_reps_min=4,
                target_reps_max=6,
                target_rpe=8,
                rest_sec=180,  # récup entre intervalles
            ))
        elif session_type == "long":
            session.append(ExerciseInstance(
                exercise_id=main_cardio.id,
                exercise_name=f"{main_cardio.name} - Long",
                category=main_cardio.category,
                order=0,
                target_sets=1,
                target_reps_min=45,
                target_reps_max=90,
                target_rpe=3,
                rest_sec=0,
            ))
        return session

    def build_mobility_session(self) -> list[ExerciseInstance]:
        """Séance mobilité/récovery"""
        exercises_avail = self._get_available_exercises()
        mobility_exercises = [e for e in exercises_avail if e.category == ExerciseCategory.MOBILITY]
        if not mobility_exercises:
            return []

        session = []
        for i, ex in enumerate(mobility_exercises[:5]):
            session.append(ExerciseInstance(
                exercise_id=ex.id,
                exercise_name=ex.name,
                category=ex.category,
                order=i,
                target_sets=1,
                target_reps_min=5,
                target_reps_max=10,
                target_rpe=3,
                rest_sec=30,
            ))
        return session

    # ============= WEEKLY TEMPLATE =============

    def generate_weekly_template(self) -> WeeklyTemplate:
        """Génère un template hebdomadaire selon profil et objectifs"""
        days_per_week = self.profile.training_days_per_week
        goals = self.profile.primary_goals

        # Déterminer split
        if self.profile.preferred_split:
            split = self.profile.preferred_split
        else:
            # Auto-select based on frequency and goals
            if days_per_week <= 3:
                split = "full_body"
            elif days_per_week == 4:
                split = "upper_lower"
            else:
                split = "push_pull_legs"

        template = WeeklyTemplate(days=[])

        if split == "full_body":
            template = self._template_full_body(days_per_week)
        elif split == "upper_lower":
            template = self._template_upper_lower(days_per_week)
        elif split == "push_pull_legs":
            template = self._template_push_pull_legs(days_per_week)
        elif split == "hybrid":
            template = self._template_hybrid(days_per_week)

        # Ajouter cardio selon objectifs
        if GoalType.ENDURANCE in goals or GoalType.VO2MAX in goals or GoalType.FAT_LOSS in goals:
            self._add_cardio_to_template(template, goals)

        return template

    def _template_full_body(self, days: int) -> WeeklyTemplate:
        """Full body 2-3j/sem"""
        day_indices = [0, 2, 4][:days]  # Lun, Mer, Ven
        template = WeeklyTemplate(days=[])

        for i, day_idx in enumerate(day_indices):
            focus = [MuscleGroup.QUADS, MuscleGroup.CHEST, MuscleGroup.BACK_LATS] if i % 2 == 0 else \
                    [MuscleGroup.HAMSTRINGS, MuscleGroup.SHOULDERS_ANTERIOR, MuscleGroup.BACK_UPPER]

            exercises = self.build_strength_session(focus, i, 0)
            template.days.append(WeeklyDay(
                weekday=day_idx,
                session_type="strength",
                focus=focus,
                planned_exercises=exercises,
                planned_duration_min=self.profile.session_duration_min,
            ))

        # Jours rest = mobilité optionnelle
        for d in range(7):
            if d not in day_indices:
                template.days.append(WeeklyDay(
                    weekday=d,
                    session_type="mobility",
                    planned_exercises=self.build_mobility_session(),
                    planned_duration_min=15,
                    is_optional=True,
                ))
        return template

    def _template_upper_lower(self, days: int) -> WeeklyTemplate:
        """Upper/Lower 4j/sem"""
        # Lun: Lower, Mar: Upper, Mer: Off, Jeu: Lower, Ven: Upper
        schedule = [
            (0, "lower", [MuscleGroup.QUADS, MuscleGroup.GLUTES, MuscleGroup.HAMSTRINGS]),
            (1, "upper", [MuscleGroup.CHEST, MuscleGroup.BACK_LATS, MuscleGroup.SHOULDERS_ANTERIOR]),
            (3, "lower", [MuscleGroup.HAMSTRINGS, MuscleGroup.GLUTES, MuscleGroup.QUADS]),
            (4, "upper", [MuscleGroup.BACK_UPPER, MuscleGroup.SHOULDERS_LATERAL, MuscleGroup.CHEST]),
        ]

        template = WeeklyTemplate(days=[])
        for day_idx, _, focus in schedule[:days]:
            exercises = self.build_strength_session(focus, day_idx, 0)
            template.days.append(WeeklyDay(
                weekday=day_idx,
                session_type="strength",
                focus=focus,
                planned_exercises=exercises,
                planned_duration_min=self.profile.session_duration_min,
            ))

        # Jours off = mobilité
        for d in range(7):
            if not any(day.weekday == d for day in template.days):
                template.days.append(WeeklyDay(
                    weekday=d,
                    session_type="mobility",
                    planned_exercises=self.build_mobility_session(),
                    planned_duration_min=15,
                    is_optional=True,
                ))
        return template

    def _template_push_pull_legs(self, days: int) -> WeeklyTemplate:
        """PPL 5-6j/sem"""
        schedule = [
            (0, "push", [MuscleGroup.CHEST, MuscleGroup.SHOULDERS_ANTERIOR, MuscleGroup.TRICEPS]),
            (1, "pull", [MuscleGroup.BACK_LATS, MuscleGroup.BACK_UPPER, MuscleGroup.BICEPS]),
            (2, "legs", [MuscleGroup.QUADS, MuscleGroup.GLUTES, MuscleGroup.HAMSTRINGS]),
            (3, "push", [MuscleGroup.SHOULDERS_LATERAL, MuscleGroup.CHEST, MuscleGroup.TRICEPS]),
            (4, "pull", [MuscleGroup.BACK_LATS, MuscleGroup.BACK_UPPER, MuscleGroup.BICEPS]),
            (5, "legs", [MuscleGroup.HAMSTRINGS, MuscleGroup.GLUTES, MuscleGroup.QUADS]),
        ]

        template = WeeklyTemplate(days=[])
        for day_idx, _, focus in schedule[:days]:
            exercises = self.build_strength_session(focus, day_idx, 0)
            template.days.append(WeeklyDay(
                weekday=day_idx,
                session_type="strength",
                focus=focus,
                planned_exercises=exercises,
                planned_duration_min=self.profile.session_duration_min,
            ))

        if days < 7:
            for d in range(7):
                if not any(day.weekday == d for day in template.days):
                    template.days.append(WeeklyDay(
                        weekday=d,
                        session_type="mobility",
                        planned_exercises=self.build_mobility_session(),
                        planned_duration_min=15,
                        is_optional=True,
                    ))
        return template

    def _template_hybrid(self, days: int) -> WeeklyTemplate:
        """Hybride force + cardio (ex: 3 force + 2 cardio)"""
        # 3 force (full body), 2 cardio, 2 mobilité
        strength_days = [0, 2, 4]  # Lun, Mer, Ven
        cardio_days = [1, 5]        # Mar, Sam

        template = WeeklyTemplate(days=[])

        for i, day_idx in enumerate(strength_days):
            focus = [MuscleGroup.QUADS, MuscleGroup.CHEST, MuscleGroup.BACK_LATS] if i % 2 == 0 else \
                    [MuscleGroup.HAMSTRINGS, MuscleGroup.SHOULDERS_ANTERIOR, MuscleGroup.BACK_UPPER]
            exercises = self.build_strength_session(focus, i, 0)
            template.days.append(WeeklyDay(
                weekday=day_idx,
                session_type="strength",
                focus=focus,
                planned_exercises=exercises,
                planned_duration_min=self.profile.session_duration_min,
            ))

        goals = self.profile.primary_goals
        for i, day_idx in enumerate(cardio_days):
            cardio_type = "intervals" if GoalType.VO2MAX in goals else "easy"
            if i == 1:
                cardio_type = "tempo"
            exercises = self.build_cardio_session(cardio_type, 0)
            template.days.append(WeeklyDay(
                weekday=day_idx,
                session_type="cardio",
                planned_exercises=exercises,
                planned_duration_min=45,
            ))

        # Mobilité jours restants
        for d in range(7):
            if not any(day.weekday == d for day in template.days):
                template.days.append(WeeklyDay(
                    weekday=d,
                    session_type="mobility",
                    planned_exercises=self.build_mobility_session(),
                    planned_duration_min=15,
                    is_optional=True,
                ))
        return template

    def _add_cardio_to_template(self, template: WeeklyTemplate, goals: list[GoalType]):
        """Ajoute séances cardio aux jours de repos/optionnels"""
        has_vo2max = GoalType.VO2MAX in goals
        has_endurance = GoalType.ENDURANCE in goals
        has_fat_loss = GoalType.FAT_LOSS in goals

        # Trouver jours "rest" ou "mobility" optionnels
        for day in template.days:
            if day.session_type in ("rest", "mobility") and day.is_optional:
                if has_vo2max and random.random() < 0.5:
                    day.session_type = "cardio"
                    day.planned_exercises = self.build_cardio_session("intervals", 0)
                    day.planned_duration_min = 35
                    day.is_optional = False
                elif (has_endurance or has_fat_loss) and random.random() < 0.7:
                    day.session_type = "cardio"
                    day.planned_exercises = self.build_cardio_session("easy", 0)
                    day.planned_duration_min = 40
                    day.is_optional = False

    # ============= MESOCYCLE / PROGRAM =============

    def generate_mesocycle(self, weeks: int = 6,
                          mesocycle_type: Literal["accumulation", "intensification", "realization", "deload", "maintenance"] = "accumulation",
                          start_date: Optional[date] = None) -> TrainingProgram:
        """Génère un mésocycle complet (4-8 semaines)"""
        if start_date is None:
            start_date = date.today()
            # Aligner au lundi prochain
            days_ahead = (7 - start_date.weekday()) % 7
            if days_ahead == 0:
                days_ahead = 7
            start_date += timedelta(days=days_ahead)

        end_date = start_date + timedelta(weeks=weeks)

        template = self.generate_weekly_template()

        # Adapter selon type de mésocycle
        if mesocycle_type == "deload":
            for day in template.days:
                for ex in day.planned_exercises:
                    ex.target_sets = max(1, ex.target_sets - 1)
                    if ex.target_rpe:
                        ex.target_rpe = min(ex.target_rpe + 2, 10)  # Plus facile
        elif mesocycle_type == "intensification":
            for day in template.days:
                for ex in day.planned_exercises:
                    if ex.target_rpe:
                        ex.target_rpe = max(6, ex.target_rpe - 1)  # Plus dur
        elif mesocycle_type == "realization":
            for day in template.days:
                for ex in day.planned_exercises:
                    if ex.target_rpe:
                        ex.target_rpe = max(5, ex.target_rpe - 1)

        goals = self.profile.primary_goals

        program = TrainingProgram(
            name=f"{mesocycle_type.title()} {start_date.strftime('%Y-%m-%d')}",
            start_date=start_date,
            end_date=end_date,
            mesocycle_type=mesocycle_type,
            primary_focus=goals,
            weekly_template=template,
            periodization_notes=self._generate_periodization_notes(mesocycle_type, weeks),
        )

        return program

    def _generate_periodization_notes(self, meso_type: str, weeks: int) -> str:
        notes = {
            "accumulation": f"Phase d'accumulation ({weeks} sem) - Volume modéré/élevé, RPE 6-7. Focus technique et base.",
            "intensification": f"Phase d'intensification ({weeks} sem) - Volume réduit, intensité élevée (RPE 7-8). Force/Puissance.",
            "realization": f"Phase de réalisation ({weeks} sem) - Pic de performance, test 1RM ou performance cible.",
            "deload": f"Semaine de délestage ({weeks} sem) - Volume -40-50%, intensité -10-20%. Récupération active.",
            "maintenance": f"Phase de maintien ({weeks} sem) - Volume/intensité modérés. Stabilité acquis.",
        }
        return notes.get(meso_type, "")

    def generate_next_mesocycle(self) -> TrainingProgram:
        """Détermine le mésocycle suivant basé sur l'historique"""
        active = self.dm.get_active_program()
        if not active:
            return self.generate_mesocycle(mesocycle_type="accumulation")

        # Logique simple de progression mesocycles
        sequence = ["accumulation", "intensification", "realization", "deload"]
        current_idx = sequence.index(active.mesocycle_type) if active.mesocycle_type in sequence else 0
        next_idx = (current_idx + 1) % len(sequence)
        next_type = sequence[next_idx]

        weeks = 4 if next_type == "deload" else 6
        start_date = active.end_date + timedelta(days=1)

        return self.generate_mesocycle(weeks=weeks, mesocycle_type=next_type, start_date=start_date)

    # ============= DAILY WORKOUT GENERATION =============

    def generate_workout_for_date(self, target_date: date) -> WorkoutSession:
        """Génère la séance planifiée pour une date donnée"""
        program = self.dm.get_active_program()
        if not program:
            program = self.generate_next_mesocycle()
            self.dm.save_program(program)

        # Trouver le jour dans le template
        weekday = target_date.weekday()  # 0=Lundi
        template_day = program.weekly_template.get_day(weekday)

        if not template_day or template_day.session_type == "rest":
            return WorkoutSession(
                date=target_date,
                status=SessionStatus.PLANNED,
                session_type="rest",
                planned_duration_min=0,
            )

        # Calculer semaine du programme pour progression
        week_num = (target_date - program.start_date).days // 7

        # Appliquer progression hebdomadaire
        exercises = []
        for ex in template_day.planned_exercises:
            progressed_ex = self._apply_weekly_progression(ex, week_num, program.mesocycle_type)
            exercises.append(progressed_ex)

        return WorkoutSession(
            date=target_date,
            status=SessionStatus.PLANNED,
            session_type=template_day.session_type,
            focus=template_day.focus,
            planned_exercises=exercises,
            planned_duration_min=template_day.planned_duration_min,
        )

    def _apply_weekly_progression(self, ex: ExerciseInstance, week_num: int,
                                  meso_type: str) -> ExerciseInstance:
        """Applique la progression semaine par semaine"""
        rule = self.dm.get_progression_rule(ex.category)
        if not rule:
            return ex

        # Copie pour modification
        new_ex = ex.model_copy()

        if rule.progression_type == "linear":
            # +charge chaque semaine
            if new_ex.target_weight_kg:
                new_ex.target_weight_kg += rule.load_increment_kg * week_num

        elif rule.progression_type == "double_progression":
            # Semaines 1-3: monter reps, semaine 4: +charge, reset reps
            cycle_week = (week_num % 4)
            if cycle_week == 0 and week_num > 0:
                # Semaine de charge
                if new_ex.target_weight_kg:
                    new_ex.target_weight_kg += rule.load_increment_kg
                # Reset reps au min
                new_ex.target_reps_min = rule.rep_range[0]
                new_ex.target_reps_max = rule.rep_range[0] + 2
            else:
                # Monter reps progressivement
                rep_increase = cycle_week
                new_ex.target_reps_min = min(rule.rep_range[0] + rep_increase, rule.rep_range[1])
                new_ex.target_reps_max = min(rule.rep_range[1], rule.rep_range[0] + rep_increase + 2)

        elif rule.progression_type == "rpe_based":
            # Ajuster pour maintenir RPE cible
            # (nécessite historique - simplifié ici)
            pass

        # Deload weeks
        if rule.deload_every_weeks > 0 and week_num > 0 and week_num % rule.deload_every_weeks == 0:
            new_ex.target_sets = max(1, int(new_ex.target_sets * rule.deload_volume_pct))
            if new_ex.target_weight_kg:
                new_ex.target_weight_kg *= rule.deload_intensity_pct
            if new_ex.target_rpe:
                new_ex.target_rpe = min(new_ex.target_rpe + 2, 10)

        return new_ex


def create_initial_program(profile: UserProfile, data_manager: DataManager) -> TrainingProgram:
    """Helper pour créer le premier programme"""
    planner = ProgramPlanner(data_manager)
    return planner.generate_mesocycle(mesocycle_type="accumulation")