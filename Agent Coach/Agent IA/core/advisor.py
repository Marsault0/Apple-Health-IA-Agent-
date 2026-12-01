"""
Moteur de conseils personnalisés - Nutrition, récupération, progression, lifestyle.
"""
from __future__ import annotations
from datetime import date, datetime, timedelta
from typing import Optional, Literal
from dataclasses import dataclass
from enum import Enum
import random

from core.models import (
    UserProfile, GoalType, ActivityLevel, Sex, MuscleGroup, ExerciseCategory,
    WorkoutSession, BodyMetrics, RecoveryMetrics, NutritionLog, RPEScale
)
from core.storage import DataManager, get_data_manager
from core.analyzer import PerformanceAnalyzer, ReadinessAnalysis


class AdviceCategory(str, Enum):
    TRAINING = "training"
    NUTRITION = "nutrition"
    RECOVERY = "recovery"
    LIFESTYLE = "lifestyle"
    MINDSET = "mindset"


class AdvicePriority(str, Enum):
    CRITICAL = "critical"    # Bloquant / risque blessure
    HIGH = "high"            # Important pour progression
    MEDIUM = "medium"        # Optimisation
    LOW = "low"              # Nice to have


@dataclass
class Advice:
    """Un conseil actionnable"""
    id: str
    category: AdviceCategory
    priority: AdvicePriority
    title: str
    message: str
    action: str           # Action concrète à faire
    context: str          # Pourquoi ce conseil maintenant
    expires_days: int = 7  # Validité du conseil
    related_metrics: list[str] = None

    def __post_init__(self):
        if self.related_metrics is None:
            self.related_metrics = []


class Advisor:
    """Générateur de conseils personnalisés contextuels"""

    def __init__(self, data_manager: Optional[DataManager] = None):
        self.dm = data_manager or get_data_manager()
        self.profile = self.dm.get_profile()
        self.analyzer = PerformanceAnalyzer(self.dm)

    def get_daily_advice(self) -> list[Advice]:
        """Conseils pour aujourd'hui basés sur readiness + contexte"""
        advice = []

        # 1. Readiness-based
        readiness = self.analyzer.analyze_readiness()
        advice.extend(self._readiness_advice(readiness))

        # 2. Séance du jour
        today_workout = self._get_todays_workout()
        if today_workout:
            advice.extend(self._workout_advice(today_workout, readiness))

        # 3. Nutrition du jour
        today_nutrition = self.dm.get_nutrition_log(date.today())
        advice.extend(self._nutrition_advice(today_nutrition))

        # 4. Récupération
        advice.extend(self._recovery_advice())

        # 5. Progression / Plateaux
        advice.extend(self._progression_advice())

        # 6. Body composition
        advice.extend(self._body_comp_advice())

        # Trier par priorité
        priority_order = {AdvicePriority.CRITICAL: 0, AdvicePriority.HIGH: 1,
                         AdvicePriority.MEDIUM: 2, AdvicePriority.LOW: 3}
        advice.sort(key=lambda a: priority_order[a.priority])

        return advice

    def _readiness_advice(self, readiness: ReadinessAnalysis) -> list[Advice]:
        advice = []
        rec = readiness.recommendation

        if rec == "rest":
            advice.append(Advice(
                id=f"rest_{date.today()}",
                category=AdviceCategory.RECOVERY,
                priority=AdvicePriority.CRITICAL,
                title="Repos obligatoire aujourd'hui",
                message=f"Ton score de readiness est de {readiness.score}/100. Plusieurs indicateurs (fatigue, HRV, sommeil) suggèrent un surentraînement ou maladie naissante.",
                action="Annule ta séance. Fais une marche légère 20min max, étirements doux, early bedtime.",
                context="Readiness critique: " + "; ".join(readiness.notes),
            ))
        elif rec == "active_recovery":
            advice.append(Advice(
                id=f"active_rec_{date.today()}",
                category=AdviceCategory.RECOVERY,
                priority=AdvicePriority.HIGH,
                title="Récupération active recommandée",
                message=f"Readiness {readiness.score}/100. Ton corps a besoin de récupérer mais le mouvement léger aidera.",
                action="Remplace ta séance par: mobilité 20min + marche 30min + respiration/NASAL breathing 10min.",
                context="Readiness bas: " + "; ".join(readiness.notes),
            ))
        elif rec == "train_light":
            advice.append(Advice(
                id=f"train_light_{date.today()}",
                category=AdviceCategory.TRAINING,
                priority=AdvicePriority.MEDIUM,
                title="Séance allégée aujourd'hui",
                message=f"Readiness {readiness.score}/100. Tu peux t'entraîner mais réduit l'intensité.",
                action="Garde ta séance prévue mais: -1 série par exercice, RPE cible -1, repos +30s.",
                context="Readiness modéré: " + "; ".join(readiness.notes),
            ))
        elif rec == "train_hard":
            advice.append(Advice(
                id=f"train_hard_{date.today()}",
                category=AdviceCategory.TRAINING,
                priority=AdvicePriority.LOW,
                title="Feu vert pour séance intense",
                message=f"Readiness {readiness.score}/100. Tous les feux sont verts pour une grosse séance.",
                action="Exécute ta séance normalement. Vise les RPE cibles. Si tu te sens bien, tente un PR technique.",
                context="Readiness optimal",
            ))

        return advice

    def _get_todays_workout(self) -> Optional[WorkoutSession]:
        """Récupère la séance planifiée ou complétée aujourd'hui"""
        workouts = self.dm.get_workouts(start_date=date.today(), end_date=date.today())
        return workouts[0] if workouts else None

    def _workout_advice(self, workout: WorkoutSession, readiness: ReadinessAnalysis) -> list[Advice]:
        advice = []

        if workout.status == SessionStatus.PLANNED:
            # Conseils pré-séance
            if workout.session_type == "strength":
                advice.append(Advice(
                    id=f"pre_strength_{date.today()}",
                    category=AdviceCategory.TRAINING,
                    priority=AdvicePriority.MEDIUM,
                    title="Pré-séance force",
                    message=f"Séance force prévue: {len(workout.planned_exercises)} exercices, ~{workout.planned_duration_min}min.",
                    action="Échauffement: 5min cardio léger + 2 séries légères premier exercice. Boire 300-500ml eau 30min avant.",
                    context="Séance planifiée",
                ))
            elif workout.session_type == "cardio":
                advice.append(Advice(
                    id=f"pre_cardio_{date.today()}",
                    category=AdviceCategory.TRAINING,
                    priority=AdvicePriority.MEDIUM,
                    title="Pré-séance cardio",
                    message="Séance cardio prévue.",
                    action="Échauffement progressif 10min. Si intervalles: 3-4 accelerations progressives. Gel/eau dispo.",
                    context="Séance planifiée",
                ))

        elif workout.status == SessionStatus.COMPLETED:
            # Post-séance
            if workout.session_rpe and workout.session_rpe.value >= 9:
                advice.append(Advice(
                    id=f"post_hard_{date.today()}",
                    category=AdviceCategory.RECOVERY,
                    priority=AdvicePriority.HIGH,
                    title="Séance très intense - Récupération prioritaire",
                    message=f"RPE séance: {workout.session_rpe.value}/10. Fatigue système nerveux élevée.",
                    action="Protéine 30-40g dans l'heure. Hydratation + électrolytes. Si possible: sieste 20min ou NSDR. Coucher 30min plus tôt.",
                    context="Post-séance RPE élevé",
                ))

            # Volume élevé
            if workout.volume_load_kg > 15000:  # Seuil arbitraire
                advice.append(Advice(
                    id=f"high_volume_{date.today()}",
                    category=AdviceCategory.NUTRITION,
                    priority=AdvicePriority.MEDIUM,
                    title="Volume d'entraînement élevé",
                    message=f"Volume charge: {workout.volume_load_kg:.0f}kg. Besoins caloriques/protéiques augmentés aujourd'hui.",
                    action="+300-500 kcal vs maintenance. Protéine 2.2-2.5g/kg. Glucides autour séance (pre/intra/post).",
                    context="Volume élevé détecté",
                ))

        return advice

    def _nutrition_advice(self, nutrition: Optional[NutritionLog]) -> list[Advice]:
        advice = []
        if not self.profile:
            return advice

        target_cals = self.profile.target_calories or self.profile.estimated_tdee()
        target_protein = self.profile.current_weight_kg * self.profile.target_protein_g_per_kg if self.profile.current_weight_kg else 160

        if nutrition:
            # Calories
            cal_diff = nutrition.total_calories - target_cals
            if cal_diff < -300:
                advice.append(Advice(
                    id=f"low_cals_{date.today()}",
                    category=AdviceCategory.NUTRITION,
                    priority=AdvicePriority.HIGH,
                    title="Apport calorique insuffisant",
                    message=f"Mangé {nutrition.total_calories} kcal vs cible {target_cals} kcal ({cal_diff:+.0f}). Risque sous-récupération/perte muscle.",
                    action="Ajoute 1-2 collations caloriques: beurre cacahuète, huile d'olive, avocat, fruits secs, shake protéiné + banane + avoine.",
                    context="Déficit calorique >300 kcal",
                ))
            elif cal_diff > 500 and GoalType.FAT_LOSS in self.profile.primary_goals:
                advice.append(Advice(
                    id=f"high_cals_{date.today()}",
                    category=AdviceCategory.NUTRITION,
                    priority=AdvicePriority.MEDIUM,
                    title="Surplus calorique pour perte de gras",
                    message=f"Mangé {nutrition.total_calories} kcal vs cible {target_cals} kcal (+{cal_diff:.0f}). Ralentit la perte de gras.",
                    action="Réduis glucides/fats du soir. Augmente légumes volume. Boire 500ml eau avant repas. Marche 15min post-déjeuner.",
                    context="Surplus en phase perte de gras",
                ))

            # Protéines
            protein_diff = nutrition.total_protein_g - target_protein
            if protein_diff < -30:
                advice.append(Advice(
                    id=f"low_protein_{date.today()}",
                    category=AdviceCategory.NUTRITION,
                    priority=AdvicePriority.HIGH,
                    title="Protéines insuffisantes",
                    message=f"{nutrition.total_protein_g:.0f}g vs cible {target_protein:.0f}g ({protein_diff:+.0f}g). Compromet récupération/hypertrophie.",
                    action="Ajoute source protéique à chaque repas: 150g poulet/poisson/tofu, 3 œufs, 200g fromage blanc, 1 scoop whey, 100g lentilles.",
                    context="Déficit protéines >30g",
                ))

            # Timing
            pre_workout = [m for m in nutrition.meals if m.meal_type.value == "pre_workout"]
            post_workout = [m for m in nutrition.meals if m.meal_type.value == "post_workout"]
            today_wo = self._get_todays_workout()
            if today_wo and today_wo.status == SessionStatus.COMPLETED:
                if not post_workout:
                    advice.append(Advice(
                        id=f"no_post_wo_{date.today()}",
                        category=AdviceCategory.NUTRITION,
                        priority=AdvicePriority.MEDIUM,
                        title="Pas de nutrition post-entraînement",
                        message="Fenêtre anabolique: protéines + glucides dans les 2h post-séance optimisent récupération.",
                        action="Mange maintenant: 30-40g protéines + 40-60g glucides (ex: whey + banane + avoine, ou repas complet).",
                        context="Séance terminée sans post-wo",
                    ))
        else:
            # Pas de log du tout
            advice.append(Advice(
                id=f"no_nutrition_log_{date.today()}",
                category=AdviceCategory.NUTRITION,
                priority=AdvicePriority.MEDIUM,
                title="Nutrition non trackée aujourd'hui",
                message="Pas de log alimentaire. Le tracking même approximatif améliore l'adhérence.",
                action="Log au moins les 3 repas principaux + protéines. Estime portions: paume = protéine, poing = glucides, pouce = fats.",
                context="Aucun log nutrition",
            ))

        # Hydratation
        if nutrition and nutrition.water_l < 2.5:
            advice.append(Advice(
                id=f"low_water_{date.today()}",
                category=AdviceCategory.NUTRITION,
                priority=AdvicePriority.MEDIUM,
                title="Hydratation insuffisante",
                message=f"{nutrition.water_l:.1f}L bus. Cible: 3-4L/jour (plus si entraînement).",
                action="Bois 500ml maintenant. Garde bouteille visible. 1 verre à chaque repas + 1 entre repas.",
                context="Hydratation < 2.5L",
            ))

        return advice

    def _recovery_advice(self) -> list[Advice]:
        advice = []
        today_recovery = self.dm.get_recovery(end_date=date.today(), start_date=date.today())
        today_rec = today_recovery[0] if today_recovery else None

        if today_rec:
            if today_rec.sleep_hours and today_rec.sleep_hours < 7:
                advice.append(Advice(
                    id=f"low_sleep_{date.today()}",
                    category=AdviceCategory.RECOVERY,
                    priority=AdvicePriority.HIGH,
                    title="Sommeil insuffisant",
                    message=f"{today_rec.sleep_hours:.1f}h de sommeil. <7h réduit testostérone, GH, sensibilité insuline, récupération CNS.",
                    action="Priorité absolue ce soir: 8h+ au lit. Pas écrans 1h avant. Chambre 18-20°C, noir total. Suppléments si besoin: magnésium glycinate 300mg, glycine 3g, théanine 200mg.",
                    context=f"Sommeil {today_rec.sleep_hours:.1f}h",
                ))

            if today_rec.hrv_ms and today_rec.hrv_ms < 50:
                advice.append(Advice(
                    id=f"low_hrv_{date.today()}",
                    category=AdviceCategory.RECOVERY,
                    priority=AdvicePriority.HIGH,
                    title="HRV basse - Stress système nerveux",
                    message=f"HRV: {today_rec.hrv_ms}ms. Indique dominance sympathique (stress/fatigue).",
                    action="Aujourd'hui: respiration cohérence cardiaque 5min x3/jour. Marche nature 20min. Évite caféine après 14h. Séance light ou repos.",
                    context=f"HRV {today_rec.hrv_ms}ms",
                ))

            if today_rec.stress and today_rec.stress >= 7:
                advice.append(Advice(
                    id=f"high_stress_{date.today()}",
                    category=AdviceCategory.LIFESTYLE,
                    priority=AdvicePriority.HIGH,
                    title="Stress élevé détecté",
                    message=f"Stress subjectif: {today_rec.stress}/10. Cortisol chronique catabolise muscle, stocke gras abdominal, dégrade sommeil.",
                    action="Protocol anti-stress: 1) Brain dump 5min (écrire tout). 2) Box breathing 4-4-4-4 x5. 3) Marche 15min sans téléphone. 4) Identifie 1 chose à déléguer/supprimer aujourd'hui.",
                    context=f"Stress {today_rec.stress}/10",
                ))

        # Conseils généraux récupération
        week_recovery = self.dm.get_recovery(start_date=date.today() - timedelta(days=7))
        avg_sleep = statistics.mean([r.sleep_hours for r in week_recovery if r.sleep_hours]) if week_recovery else 0
        if avg_sleep and avg_sleep < 7.5:
            advice.append(Advice(
                id=f"weekly_sleep_{date.today()}",
                category=AdviceCategory.RECOVERY,
                priority=AdvicePriority.MEDIUM,
                title="Dette de sommeil hebdomadaire",
                message=f"Moyenne 7j: {avg_sleep:.1f}h/nuit. Cible 8h pour performance optimale.",
                action="Cette semaine: +30min/nuit = 3.5h récupérées. Coucher fixe. Réveil lumière progressive. Sieste 20min si possible.",
                context=f"Moyenne sommeil {avg_sleep:.1f}h",
            ))

        return advice

    def _progression_advice(self) -> list[Advice]:
        advice = []
        plateaus = self.analyzer.detect_plateaus(60)

        for plateau in plateaus[:3]:  # Top 3 plateaux
            advice.append(Advice(
                id=f"plateau_{plateau['exercise']}_{date.today()}",
                category=AdviceCategory.TRAINING,
                priority=AdvicePriority.HIGH,
                title=f"Plateau détecté: {plateau['exercise']}",
                message=f"Stagnation depuis ~{plateau['weeks_stagnant']} semaines. 1RM estimé: {plateau['current_1rm']}kg.",
                action=plateau['suggestion'],
                context=f"Plateau {plateau['exercise']}",
                related_metrics=[plateau['exercise']],
            ))

        # Progression positive
        progressions = self.analyzer.get_all_exercise_progressions(30)
        improving = [p for p in progressions if p.trend == "improving"]
        if improving:
            best = improving[0]
            advice.append(Advice(
                id=f"progress_{best.exercise_name}_{date.today()}",
                category=AdviceCategory.MINDSET,
                priority=AdvicePriority.LOW,
                title=f"Progression solide: {best.exercise_name}",
                message=f"+{best.weekly_gain_kg:.1f}kg/sem sur 1RM estimé. Continue !",
                action="Maintien le cap. Note ce qui marche (sommeil, nutrition, RPE, variante). Réplique sur autres exercices.",
                context="Progression positive",
                related_metrics=[best.exercise_name],
            ))

        return advice

    def _body_comp_advice(self) -> list[Advice]:
        advice = []
        trend = self.analyzer.analyze_body_composition(90)

        if not trend or not self.profile:
            return advice

        goals = self.profile.primary_goals

        if GoalType.FAT_LOSS in goals:
            if trend.weight_trend == "gaining" or trend.weight_change_kg_per_week > 0.2:
                advice.append(Advice(
                    id=f"fat_loss_stall_{date.today()}",
                    category=AdviceCategory.NUTRITION,
                    priority=AdvicePriority.HIGH,
                    title="Perte de gras stalling / prise de poids",
                    message=f"Tendance poids: {trend.weight_change_kg_per_week:+.2f}kg/sem. Objectif: -0.3 à -0.5kg/sem.",
                    action="Réduis 200-300 kcal/jour (principalement glucides/fats). Augmente NEAT: +3000 pas/jour. 1 séance cardio zone 2 supplémentaire. Re-évalue dans 2 semaines.",
                    context="Fat loss stall",
                ))
            elif trend.weight_trend == "losing" and trend.weight_change_kg_per_week < -0.7:
                advice.append(Advice(
                    id=f"fat_loss_too_fast_{date.today()}",
                    category=AdviceCategory.NUTRITION,
                    priority=AdvicePriority.MEDIUM,
                    title="Perte de poids trop rapide - risque muscle",
                    message=f"Perte {abs(trend.weight_change_kg_per_week):.2f}kg/sem. >0.7% poids corporel/sem = perte muscle probable.",
                    action="Augmente calories +200-300. Protéines 2.5-3g/kg. Réduit cardio intense. Priorité force lourde.",
                    context="Perte trop rapide",
                ))

        elif GoalType.HYPERTROPHY in goals or GoalType.STRENGTH in goals:
            if trend.weight_trend == "losing" or trend.weight_change_kg_per_week < 0.1:
                advice.append(Advice(
                    id=f"bulk_stall_{date.today()}",
                    category=AdviceCategory.NUTRITION,
                    priority=AdvicePriority.HIGH,
                    title="Prise de masse stalling",
                    message=f"Poids stable/perte ({trend.weight_change_kg_per_week:+.2f}kg/sem). Surplus calorique nécessaire pour hypertrophie.",
                    action="Ajoute 300-500 kcal/jour (glucides autour entraînement, fats sains). Shake matin: avoine + whey + beurre cacahuète + banane + lait. Vise +0.2-0.3kg/sem.",
                    context="Bulk stall",
                ))

        # Body fat trend
        if trend.body_fat_trend == "increasing" and GoalType.FAT_LOSS in goals:
            advice.append(Advice(
                id=f"bf_increasing_{date.today()}",
                category=AdviceCategory.NUTRITION,
                priority=AdvicePriority.MEDIUM,
                title="% Gras en augmentation",
                message="Tendance % gras à la hausse malgré objectif perte de gras.",
                action="Audit nutrition: track 3j pesé exact. Vérifie huiles/cuissons, snacks invisibles, alcohol. Augmente protéines à 2.5g/kg. Ajoute 2x/sem cardio zone 2.",
                context="Body fat trend up",
            ))

        return advice

    def get_weekly_review_advice(self) -> list[Advice]:
        """Conseils pour revue hebdomadaire (dimanche/lundi)"""
        advice = []
        summary = self.analyzer.weekly_summary()

        # Adhérence
        planned = self.profile.training_days_per_week if self.profile else 4
        done = summary['strength_sessions'] + summary['cardio_sessions']
        adherence = done / planned if planned > 0 else 1

        if adherence < 0.75:
            advice.append(Advice(
                id=f"weekly_adherence_{date.today()}",
                category=AdviceCategory.TRAINING,
                priority=AdvicePriority.HIGH,
                title=f"Adhérence faible: {done}/{planned} séances",
                message=f"Seulement {adherence:.0%} des séances prévues effectuées. La constance > intensité.",
                action="Identifie les blocages: temps ? fatigue ? motivation ? planning ? Simplifie: séances 30min, à la maison, horaire fixe. 'Mieux fait que parfait'.",
                context=f"Adhérence {adherence:.0%}",
            ))
        elif adherence >= 0.9:
            advice.append(Advice(
                id=f"weekly_great_adherence_{date.today()}",
                category=AdviceCategory.MINDSET,
                priority=AdvicePriority.LOW,
                title=f"Excellente adhérence: {done}/{planned} !",
                message="Semaine solide. La constance construit les résultats.",
                action="Continue. Note ce qui a bien marché cette semaine pour reproduire.",
                context=f"Adhérence {adherence:.0%}",
            ))

        # Volume
        if summary['total_sets'] > 0:
            sets_per_session = summary['total_sets'] / max(done, 1)
            if sets_per_session > 25:
                advice.append(Advice(
                    id=f"weekly_high_volume_{date.today()}",
                    category=AdviceCategory.TRAINING,
                    priority=AdvicePriority.MEDIUM,
                    title="Volume hebdomadaire très élevé",
                    message=f"{summary['total_sets']} séries totales ({sets_per_session:.0f}/séance). Risque surentraînement si soutenu.",
                    action="Vérifie RPE moyen. Si >8: déleste semaine prochaine (-30% volume). Si <7: OK mais surveille fatigue.",
                    context=f"Volume élevé",
                ))

        # Nutrition moyennes
        if summary['avg_protein_g'] and self.profile and self.profile.current_weight_kg:
            target_p = self.profile.current_weight_kg * self.profile.target_protein_g_per_kg
            if summary['avg_protein_g'] < target_p * 0.9:
                advice.append(Advice(
                    id=f"weekly_low_protein_{date.today()}",
                    category=AdviceCategory.NUTRITION,
                    priority=AdvicePriority.HIGH,
                    title=f"Protéines moyennes insuffisantes: {summary['avg_protein_g']:.0f}g vs {target_p:.0f}g cible",
                    message="Moyenne hebdo sous cible. Compromet récupération sur la durée.",
                    action="Cette semaine: protéine à CHAQUE repas. Prep repas dimanche. Shake matin + soir si besoin. Cible hit 6/7 jours.",
                    context="Protéines hebdo basses",
                ))

        # Sommeil
        if summary['avg_sleep_hours'] and summary['avg_sleep_hours'] < 7.5:
            advice.append(Advice(
                id=f"weekly_sleep_debt_{date.today()}",
                category=AdviceCategory.RECOVERY,
                priority=AdvicePriority.HIGH,
                title=f"Dette sommeil hebdo: {summary['avg_sleep_hours']:.1f}h/nuit",
                message="Sommeil = quand la magie opère (GH, testostérone, consolidation moteur, glycogène).",
                action="Objectif cette semaine: +30min/nuit. Coucher 22h30 max. Pas café après 14h. Magnésium/glycine. Track sommeil.",
                context=f"Moyenne sommeil {summary['avg_sleep_hours']:.1f}h",
            ))

        return advice


def generate_daily_report(data_manager: Optional[DataManager] = None) -> str:
    """Génère un rapport journalier formaté texte"""
    dm = data_manager or get_data_manager()
    advisor = Advisor(dm)
    analyzer = PerformanceAnalyzer(dm)

    advice = advisor.get_daily_advice()
    readiness = analyzer.analyze_readiness()
    today_wo = dm.get_workouts(start_date=date.today(), end_date=date.today())
    workout = today_wo[0] if today_wo else None

    lines = []
    lines.append("=" * 60)
    lines.append(f"📋 COACH IA - RAPPORT QUOTIDIEN - {date.today().strftime('%A %d %B %Y')}")
    lines.append("=" * 60)

    # Readiness
    lines.append(f"\n🎯 READINESS: {readiness.score}/100 → {readiness.recommendation.upper().replace('_', ' ')}")
    for factor, value in readiness.factors.items():
        bar = "█" * int(value / 10) + "░" * (10 - int(value / 10))
        lines.append(f"   {factor:12s}: {value:5.1f} [{bar}]")
    for note in readiness.notes:
        lines.append(f"   ⚠️  {note}")

    # Séance du jour
    if workout:
        lines.append(f"\n🏋️  SÉANCE: {workout.session_type.upper()} - {workout.status.value}")
        if workout.planned_exercises:
            lines.append("   Prévu:")
            for ex in workout.planned_exercises:
                rpe_str = f" @RPE{ex.target_rpe.value}" if ex.target_rpe else ""
                lines.append(f"   • {ex.exercise_name}: {ex.target_sets}x{ex.target_reps_min}-{ex.target_reps_max}{rpe_str} ({ex.rest_sec}s repos)")
        if workout.completed_exercises:
            lines.append("   Effectué:")
            for ex in workout.completed_exercises:
                sets_str = ", ".join([f"{s.reps}×{s.weight_kg}kg" for s in ex.sets if s.weight_kg])
                if sets_str:
                    lines.append(f"   • {ex.exercise_name}: {sets_str}")

    # Conseils
    if advice:
        lines.append(f"\n💡 CONSEILS ({len(advice)}):")
        for i, a in enumerate(advice, 1):
            priority_emoji = {"critical": "🔴", "high": "🟠", "medium": "🟡", "low": "🟢"}[a.priority.value]
            lines.append(f"\n   {i}. {priority_emoji} [{a.category.value.upper()}] {a.title}")
            lines.append(f"      {a.message}")
            lines.append(f"      ✅ ACTION: {a.action}")

    # Métriques rapides
    body_trend = analyzer.analyze_body_composition(30)
    if body_trend:
        lines.append(f"\n📊 TENDANCE POIDS: {body_trend.weight_trend} ({body_trend.weight_change_kg_per_week:+.2f}kg/sem)")

    plateaus = analyzer.detect_plateaus(30)
    if plateaus:
        lines.append(f"\n⚠️  PLATEAUX DÉTECTÉS: {', '.join([p['exercise'] for p in plateaus[:3]])}")

    lines.append("\n" + "=" * 60)

    return "\n".join(lines)


# Import statistics pour advisor
import statistics