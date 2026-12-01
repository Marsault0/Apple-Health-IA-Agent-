"""
Analyseur de performance - Tendances, progression, fatigue, readiness.
"""
from __future__ import annotations
from datetime import date, datetime, timedelta
from typing import Optional
from collections import defaultdict
from dataclasses import dataclass
import statistics
import math

from core.models import (
    WorkoutSession, CompletedExercise, CompletedSet, BodyMetrics, RecoveryMetrics,
    ExerciseCategory, MuscleGroup, GoalType, RPEScale, SessionStatus
)
from core.storage import DataManager, get_data_manager


@dataclass
class ExerciseProgression:
    """Progression sur un exercice spécifique"""
    exercise_name: str
    category: ExerciseCategory
    dates: list[date]
    volumes: list[float]           # Volume charge (kg x reps x sets)
    avg_rpes: list[float]
    estimated_1rm: list[float]
    best_set_weight: list[float]
    best_set_reps: list[int]
    trend: Literal["improving", "stable", "declining", "insufficient_data"]
    weekly_gain_kg: Optional[float] = None


@dataclass
class MuscleGroupVolume:
    """Volume par groupe musculaire sur une période"""
    muscle: MuscleGroup
    total_sets: int
    total_volume_kg: float
    frequency_per_week: float
    trend: Literal["increasing", "stable", "decreasing"]


@dataclass
class ReadinessAnalysis:
    """Analyse de readiness pour aujourd'hui"""
    score: float  # 0-100
    factors: dict[str, float]
    recommendation: Literal["train_hard", "train_moderate", "train_light", "rest", "active_recovery"]
    notes: list[str]


@dataclass
class BodyCompositionTrend:
    """Tendance composition corporelle"""
    weight_trend: Literal["gaining", "stable", "losing"]
    weight_change_kg_per_week: float
    body_fat_trend: Optional[Literal["decreasing", "stable", "increasing"]] = None
    lean_mass_trend: Optional[Literal["increasing", "stable", "decreasing"]] = None
    projected_date_goal: Optional[date] = None


class PerformanceAnalyzer:
    """Analyse complète de la performance et récupération"""

    def __init__(self, data_manager: Optional[DataManager] = None):
        self.dm = data_manager or get_data_manager()
        self.profile = self.dm.get_profile()

    # ============= EXERCISE PROGRESSION =============

    def analyze_exercise_progression(self, exercise_name: str,
                                     days: int = 90) -> Optional[ExerciseProgression]:
        """Analyse la progression sur un exercice donné"""
        end_date = date.today()
        start_date = end_date - timedelta(days=days)

        workouts = self.dm.get_workouts(start_date=start_date, end_date=end_date, status="completed")

        # Collecter toutes les séries pour cet exercice
        exercise_data = []
        for wo in workouts:
            for ex in wo.completed_exercises:
                if ex.exercise_name.lower() == exercise_name.lower():
                    for s in ex.sets:
                        if s.weight_kg is not None and s.reps > 0:
                            exercise_data.append({
                                'date': wo.date,
                                'weight': s.weight_kg,
                                'reps': s.reps,
                                'rpe': s.rpe.value if s.rpe else None,
                                'volume': s.weight_kg * s.reps,
                            })

        if len(exercise_data) < 3:
            return None

        # Grouper par date (meilleure série du jour)
        by_date = defaultdict(list)
        for d in exercise_data:
            by_date[d['date']].append(d)

        dates = []
        volumes = []
        avg_rpes = []
        est_1rms = []
        best_weights = []
        best_reps = []

        for d in sorted(by_date.keys()):
            sets = by_date[d]
            best = max(sets, key=lambda s: s['weight'] * s['reps'])
            dates.append(d)
            volumes.append(sum(s['volume'] for s in sets))
            rpes = [s['rpe'] for s in sets if s['rpe']]
            avg_rpes.append(statistics.mean(rpes) if rpes else 7.0)

            # Estimation 1RM (Epley)
            est_1rm = best['weight'] * (1 + best['reps'] / 30)
            est_1rms.append(est_1rm)
            best_weights.append(best['weight'])
            best_reps.append(best['reps'])

        # Tendance sur 1RM estimé
        trend = self._calculate_trend(est_1rms)

        # Gain hebdo moyen (kg/sem sur 1RM)
        weekly_gain = None
        if len(est_1rms) >= 4:
            weeks = (dates[-1] - dates[0]).days / 7
            if weeks > 0:
                weekly_gain = (est_1rms[-1] - est_1rms[0]) / weeks

        # Déterminer catégorie
        category = ExerciseCategory.OTHER
        for ex in workouts[0].completed_exercises:
            if ex.exercise_name.lower() == exercise_name.lower():
                category = ex.category
                break

        return ExerciseProgression(
            exercise_name=exercise_name,
            category=category,
            dates=dates,
            volumes=volumes,
            avg_rpes=avg_rpes,
            estimated_1rm=est_1rms,
            best_set_weight=best_weights,
            best_set_reps=best_reps,
            trend=trend,
            weekly_gain_kg=weekly_gain,
        )

    def _calculate_trend(self, values: list[float], min_points: int = 4) -> str:
        """Détermine la tendance via régression linéaire simple"""
        if len(values) < min_points:
            return "insufficient_data"

        n = len(values)
        x = list(range(n))
        x_mean = statistics.mean(x)
        y_mean = statistics.mean(values)

        numerator = sum((x[i] - x_mean) * (values[i] - y_mean) for i in range(n))
        denominator = sum((x[i] - x_mean) ** 2 for i in range(n))

        if denominator == 0:
            return "stable"

        slope = numerator / denominator
        # Normaliser par écart-type
        y_std = statistics.stdev(values) if n > 1 else 1
        normalized_slope = slope / y_std if y_std > 0 else 0

        if normalized_slope > 0.05:
            return "improving"
        elif normalized_slope < -0.05:
            return "declining"
        return "stable"

    def get_all_exercise_progressions(self, days: int = 90) -> list[ExerciseProgression]:
        """Progression sur tous les exercices pratiqués récemment"""
        end_date = date.today()
        start_date = end_date - timedelta(days=days)
        workouts = self.dm.get_workouts(start_date=start_date, end_date=end_date, status="completed")

        # Collecter noms uniques
        exercise_names = set()
        for wo in workouts:
            for ex in wo.completed_exercises:
                exercise_names.add(ex.exercise_name)

        results = []
        for name in exercise_names:
            prog = self.analyze_exercise_progression(name, days)
            if prog:
                results.append(prog)

        # Trier: improving first, puis par gain hebdo
        results.sort(key=lambda p: (p.trend != "improving", -(p.weekly_gain_kg or 0)))
        return results

    # ============= MUSCLE GROUP VOLUME =============

    def analyze_muscle_volume(self, days: int = 28) -> list[MuscleGroupVolume]:
        """Volume d'entraînement par groupe musculaire"""
        end_date = date.today()
        start_date = end_date - timedelta(days=days)
        workouts = self.dm.get_workouts(start_date=start_date, end_date=end_date, status="completed")

        # Map exercise category -> muscle groups
        cat_to_muscles = {
            ExerciseCategory.SQUAT: [MuscleGroup.QUADS, MuscleGroup.GLUTES],
            ExerciseCategory.HINGE: [MuscleGroup.HAMSTRINGS, MuscleGroup.GLUTES, MuscleGroup.BACK_LOWER],
            ExerciseCategory.PUSH_HORIZONTAL: [MuscleGroup.CHEST, MuscleGroup.SHOULDERS_ANTERIOR, MuscleGroup.TRICEPS],
            ExerciseCategory.PUSH_VERTICAL: [MuscleGroup.SHOULDERS_ANTERIOR, MuscleGroup.SHOULDERS_LATERAL, MuscleGroup.TRICEPS],
            ExerciseCategory.PULL_HORIZONTAL: [MuscleGroup.BACK_LATS, MuscleGroup.BACK_UPPER, MuscleGroup.BICEPS, MuscleGroup.SHOULDERS_POSTERIOR],
            ExerciseCategory.PULL_VERTICAL: [MuscleGroup.BACK_LATS, MuscleGroup.BICEPS, MuscleGroup.FOREARMS],
            ExerciseCategory.CORE_ANTI_EXT: [MuscleGroup.ABS],
            ExerciseCategory.CORE_ANTI_LAT: [MuscleGroup.OBLIQUES],
            ExerciseCategory.CORE_ROTATION: [MuscleGroup.OBLIQUES, MuscleGroup.ABS],
            ExerciseCategory.CARRY: [MuscleGroup.FOREARMS, MuscleGroup.BACK_UPPER, MuscleGroup.CALVES],
        }

        muscle_stats = defaultdict(lambda: {'sets': 0, 'volume': 0.0, 'sessions': set()})

        for wo in workouts:
            for ex in wo.completed_exercises:
                muscles = cat_to_muscles.get(ex.category, [])
                session_volume = 0.0
                session_sets = 0
                for s in ex.sets:
                    if s.weight_kg and s.reps:
                        session_volume += s.weight_kg * s.reps
                        session_sets += 1

                for muscle in muscles:
                    muscle_stats[muscle]['sets'] += session_sets
                    muscle_stats[muscle]['volume'] += session_volume
                    muscle_stats[muscle]['sessions'].add(wo.date)

        results = []
        weeks = days / 7
        for muscle, stats in muscle_stats.items():
            freq = len(stats['sessions']) / weeks if weeks > 0 else 0
            # Tendance simplifiée: comparer 1ère vs 2ème moitié
            trend = "stable"
            results.append(MuscleGroupVolume(
                muscle=muscle,
                total_sets=stats['sets'],
                total_volume_kg=round(stats['volume'], 1),
                frequency_per_week=round(freq, 1),
                trend=trend,
            ))

        results.sort(key=lambda m: m.total_volume_kg, reverse=True)
        return results

    # ============= READINESS =============

    def analyze_readiness(self) -> ReadinessAnalysis:
        """Analyse readiness pour aujourd'hui"""
        today = date.today()

        # Récupération du jour
        recovery = self.dm.get_recovery(end_date=today, start_date=today)
        today_recovery = recovery[0] if recovery else None

        # Historique récent (7 jours)
        week_ago = today - timedelta(days=7)
        recent_recovery = self.dm.get_recovery(start_date=week_ago, end_date=today)

        # Séances récentes
        recent_workouts = self.dm.get_workouts(start_date=week_ago, end_date=today, status="completed")

        factors = {}
        notes = []

        # 1. Sleep
        if today_recovery and today_recovery.sleep_hours:
            sleep_score = min(today_recovery.sleep_hours / 8 * 100, 100)
            factors['sleep'] = sleep_score
            if sleep_score < 70:
                notes.append(f"Sommeil court ({today_recovery.sleep_hours:.1f}h)")
        elif recent_recovery:
            avg_sleep = statistics.mean([r.sleep_hours for r in recent_recovery if r.sleep_hours])
            if avg_sleep:
                factors['sleep'] = min(avg_sleep / 8 * 100, 100)

        # 2. HRV
        if today_recovery and today_recovery.hrv_ms:
            hrv_score = min(today_recovery.hrv_ms / 80 * 100, 100)
            factors['hrv'] = hrv_score
            if hrv_score < 60:
                notes.append(f"HRV basse ({today_recovery.hrv_ms}ms)")
        elif recent_recovery:
            hrv_vals = [r.hrv_ms for r in recent_recovery if r.hrv_ms]
            if hrv_vals:
                factors['hrv'] = min(statistics.mean(hrv_vals) / 80 * 100, 100)

        # 3. Fatigue/Soreness subjectif
        if today_recovery:
            if today_recovery.fatigue:
                factors['fatigue'] = (11 - today_recovery.fatigue) * 10
                if today_recovery.fatigue >= 7:
                    notes.append(f"Fatigue élevée ({today_recovery.fatigue}/10)")
            if today_recovery.soreness:
                factors['soreness'] = (11 - today_recovery.soreness) * 10
                if today_recovery.soreness >= 6:
                    notes.append(f"Courbatures ({today_recovery.soreness}/10)")
            if today_recovery.motivation:
                factors['motivation'] = today_recovery.motivation * 10
            if today_recovery.stress:
                factors['stress'] = (11 - today_recovery.stress) * 10
                if today_recovery.stress >= 7:
                    notes.append(f"Stress élevé ({today_recovery.stress}/10)")
            if today_recovery.illness_injury:
                factors['health'] = 10
                notes.append("Maladie/Blessure déclarée")

        # 4. Charge d'entraînement récente (acute:chronic ratio)
        acute_load = sum(w.volume_load_kg for w in recent_workouts[-3:])  # 3 derniers jours
        chronic_load = sum(w.volume_load_kg for w in recent_workouts) / max(len(recent_workouts), 1) * 7

        if chronic_load > 0:
            acwr = acute_load / (chronic_load / 7 * 3)  # Ratio charge aigue/chronique sur 3j
            factors['acwr'] = min(100, max(0, 100 - abs(acwr - 1.0) * 100))
            if acwr > 1.3:
                notes.append(f"Charge aiguë élevée (ACWR: {acwr:.2f})")
            elif acwr < 0.7:
                notes.append(f"Sous-entraînement relatif (ACWR: {acwr:.2f})")

        # Score global
        if factors:
            score = statistics.mean(factors.values())
        else:
            score = 70  # Default neutre

        # Recommandation
        if score >= 85:
            rec = "train_hard"
        elif score >= 70:
            rec = "train_moderate"
        elif score >= 55:
            rec = "train_light"
        elif score >= 40:
            rec = "active_recovery"
        else:
            rec = "rest"

        if not notes:
            notes.append("Tous les indicateurs sont dans la norme")

        return ReadinessAnalysis(
            score=round(score, 1),
            factors={k: round(v, 1) for k, v in factors.items()},
            recommendation=rec,
            notes=notes,
        )

    # ============= BODY COMPOSITION =============

    def analyze_body_composition(self, days: int = 90) -> Optional[BodyCompositionTrend]:
        """Analyse tendance composition corporelle"""
        end_date = date.today()
        start_date = end_date - timedelta(days=days)
        metrics = self.dm.get_body_metrics(start_date=start_date, end_date=end_date)

        if len(metrics) < 3:
            return None

        # Poids
        weights = [(m.date, m.weight_kg) for m in metrics if m.weight_kg]
        if len(weights) < 3:
            return None

        dates_num = [(d - weights[0][0]).days for d, _ in weights]
        weight_vals = [w for _, w in weights]

        # Régression linéaire
        n = len(weights)
        x_mean = statistics.mean(dates_num)
        y_mean = statistics.mean(weight_vals)
        numerator = sum((dates_num[i] - x_mean) * (weight_vals[i] - y_mean) for i in range(n))
        denominator = sum((d - x_mean) ** 2 for d in dates_num)

        if denominator == 0:
            weight_trend = "stable"
            weight_change = 0
        else:
            slope = numerator / denominator
            weight_change = slope * 7  # kg/semaine
            if weight_change > 0.15:
                weight_trend = "gaining"
            elif weight_change < -0.15:
                weight_trend = "losing"
            else:
                weight_trend = "stable"

        # Body fat
        bf_trend = None
        bf_vals = [(m.date, m.body_fat_pct) for m in metrics if m.body_fat_pct]
        if len(bf_vals) >= 3:
            bf_dates = [(d - bf_vals[0][0]).days for d, _ in bf_vals]
            bf_numbers = [b for _, b in bf_vals]
            bf_num = sum((bf_dates[i] - statistics.mean(bf_dates)) * (bf_numbers[i] - statistics.mean(bf_numbers)) for i in range(len(bf_vals)))
            bf_den = sum((d - statistics.mean(bf_dates)) ** 2 for d in bf_dates)
            if bf_den > 0:
                bf_slope = bf_num / bf_den
                if bf_slope < -0.05:
                    bf_trend = "decreasing"
                elif bf_slope > 0.05:
                    bf_trend = "increasing"
                else:
                    bf_trend = "stable"

        # Projection objectif
        projected_date = None
        if self.profile and self.profile.current_weight_kg:
            target = self.profile.current_weight_kg  # placeholder - à définir
            # TODO: ajouter target_weight dans profile

        return BodyCompositionTrend(
            weight_trend=weight_trend,
            weight_change_kg_per_week=round(weight_change, 2),
            body_fat_trend=bf_trend,
            projected_date_goal=projected_date,
        )

    # ============= WEEKLY SUMMARY =============

    def weekly_summary(self, week_start: Optional[date] = None) -> dict:
        """Résumé hebdomadaire complet"""
        if week_start is None:
            today = date.today()
            week_start = today - timedelta(days=today.weekday())  # Lundi

        week_end = week_start + timedelta(days=6)
        workouts = self.dm.get_workouts(start_date=week_start, end_date=week_end, status="completed")
        recovery = self.dm.get_recovery(start_date=week_start, end_date=week_end)
        nutrition = self.dm.get_nutrition_range(week_start, week_end)

        strength_sessions = [w for w in workouts if w.is_strength_session]
        cardio_sessions = [w for w in workouts if not w.is_strength_session and w.session_type != "mobility"]

        total_volume = sum(w.volume_load_kg for w in strength_sessions)
        total_sets = sum(w.total_sets for w in strength_sessions)
        avg_rpe = statistics.mean([w.session_rpe.value for w in workouts if w.session_rpe]) if any(w.session_rpe for w in workouts) else None

        avg_sleep = statistics.mean([r.sleep_hours for r in recovery if r.sleep_hours]) if any(r.sleep_hours for r in recovery) else None
        avg_hrv = statistics.mean([r.hrv_ms for r in recovery if r.hrv_ms]) if any(r.hrv_ms for r in recovery) else None
        avg_readiness = statistics.mean([r.readiness_score for r in recovery if r.readiness_score]) if any(r.readiness_score for r in recovery) else None

        avg_calories = statistics.mean([n.total_calories for n in nutrition]) if nutrition else None
        avg_protein = statistics.mean([n.total_protein_g for n in nutrition]) if nutrition else None

        return {
            "week": f"{week_start} to {week_end}",
            "strength_sessions": len(strength_sessions),
            "cardio_sessions": len(cardio_sessions),
            "mobility_sessions": len([w for w in workouts if w.session_type == "mobility"]),
            "total_volume_kg": round(total_volume, 1),
            "total_sets": total_sets,
            "avg_session_rpe": round(avg_rpe, 1) if avg_rpe else None,
            "avg_sleep_hours": round(avg_sleep, 1) if avg_sleep else None,
            "avg_hrv_ms": round(avg_hrv) if avg_hrv else None,
            "avg_readiness": round(avg_readiness, 1) if avg_readiness else None,
            "avg_calories": round(avg_calories) if avg_calories else None,
            "avg_protein_g": round(avg_protein, 1) if avg_protein else None,
            "adherence": f"{len(workouts)}/{self.profile.training_days_per_week if self.profile else '?'}" if self.profile else f"{len(workouts)} sessions",
        }

    # ============= PLATEAU DETECTION =============

    def detect_plateaus(self, days: int = 60) -> list[dict]:
        """Détecte les exercices en plateau"""
        progressions = self.get_all_exercise_progressions(days)
        plateaus = []

        for prog in progressions:
            if prog.trend == "stable" and len(prog.estimated_1rm) >= 6:
                # Vérifier si stagnation depuis 3+ semaines
                recent_1rms = prog.estimated_1rm[-3:]
                if max(recent_1rms) - min(recent_1rms) < 1.0:  # < 1kg variation
                    plateaus.append({
                        "exercise": prog.exercise_name,
                        "category": prog.category.value,
                        "weeks_stagnant": len(prog.dates) // 7,
                        "current_1rm": round(prog.estimated_1rm[-1], 1),
                        "suggestion": self._plateau_suggestion(prog),
                    })

        return plateaus

    def _plateau_suggestion(self, prog: ExerciseProgression) -> str:
        suggestions = [
            "Changer de variante d'exercice (ex: Back Squat → Front Squat)",
            "Augmenter volume (ajouter 1 série)",
            "Changer plage de reps (ex: 6-8 → 8-12)",
            "Ajouter pause/délestage 1 semaine",
            "Travailler point faible (accessoire ciblé)",
            "Améliorer sommeil/nutrition",
        ]
        return suggestions[hash(prog.exercise_name) % len(suggestions)]


def quick_analysis(data_manager: Optional[DataManager] = None) -> dict:
    """Analyse rapide pour affichage dashboard"""
    analyzer = PerformanceAnalyzer(data_manager)
    readiness = analyzer.analyze_readiness()
    progressions = analyzer.get_all_exercise_progressions(60)
    muscle_vol = analyzer.analyze_muscle_volume(28)
    body_comp = analyzer.analyze_body_composition(90)
    plateaus = analyzer.detect_plateaus(60)
    week_summary = analyzer.weekly_summary()

    improving = sum(1 for p in progressions if p.trend == "improving")
    declining = sum(1 for p in progressions if p.trend == "declining")

    return {
        "readiness": readiness,
        "exercise_progress": {
            "total_tracked": len(progressions),
            "improving": improving,
            "stable": len(progressions) - improving - declining,
            "declining": declining,
            "top_improving": [p.exercise_name for p in progressions[:3] if p.trend == "improving"],
        },
        "muscle_volume": [
            {"muscle": m.muscle.value, "sets": m.total_sets, "volume_kg": m.total_volume_kg, "freq/week": m.frequency_per_week}
            for m in muscle_vol[:10]
        ],
        "body_composition": {
            "weight_trend": body_comp.weight_trend if body_comp else "unknown",
            "weight_change_kg_per_week": body_comp.weight_change_kg_per_week if body_comp else 0,
            "body_fat_trend": body_comp.body_fat_trend if body_comp else None,
        } if body_comp else None,
        "plateaus": plateaus[:5],
        "weekly_summary": week_summary,
    }