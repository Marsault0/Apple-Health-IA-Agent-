#!/usr/bin/env python3
"""
Point d'entrée CLI principal pour le Coach Sportif IA.
"""
from __future__ import annotations
import sys
import argparse
from datetime import date, datetime, timedelta
from pathlib import Path

# Ajouter le répertoire parent au path pour imports
sys.path.insert(0, str(Path(__file__).parent.parent))

from core.models import (
    UserProfile, WorkoutSession, ExerciseInstance, CompletedExercise, CompletedSet,
    BodyMetrics, RecoveryMetrics, NutritionLog, MealEntry, MealType,
    GoalType, ActivityLevel, EquipmentAccess, Sex, MuscleGroup, ExerciseCategory,
    SessionStatus, RPEScale, TrainingProgram
)
from core.storage import DataManager, get_data_manager, set_data_manager
from core.planner import ProgramPlanner, create_initial_program
from core.analyzer import PerformanceAnalyzer, quick_analysis
from core.advisor import Advisor, generate_daily_report


def setup_data_dir(data_dir: str) -> DataManager:
    """Initialise le gestionnaire de données"""
    dm = DataManager(data_dir)
    set_data_manager(dm)
    return dm


def cmd_init(args):
    """Initialise un nouveau profil utilisateur"""
    dm = setup_data_dir(args.data_dir)

    print("🏋️  INITIALISATION PROFIL COACH IA")
    print("=" * 50)

    # Collecte interactive si pas d'args
    name = args.name or input("Prénom: ").strip()
    if not name:
        print("❌ Nom requis")
        return 1

    # Date de naissance
    birth_date_str = args.birth_date or input("Date naissance (YYYY-MM-DD): ").strip()
    try:
        birth_date = datetime.strptime(birth_date_str, "%Y-%m-%d").date()
    except ValueError:
        print("❌ Format date invalide (YYYY-MM-DD)")
        return 1

    # Sexe
    sex_map = {"h": Sex.MALE, "f": Sex.FEMALE, "o": Sex.OTHER}
    sex_input = (args.sex or input("Sexe (H/F/O): ").strip().lower())[0]
    sex = sex_map.get(sex_input, Sex.MALE)

    # Taille
    height = float(args.height or input("Taille (cm): ").strip() or "175")

    # Poids actuel
    weight = None
    weight_input = args.weight or input("Poids actuel (kg, optionnel): ").strip()
    if weight_input:
        weight = float(weight_input)

    # Body fat
    bf = None
    bf_input = args.body_fat or input("% Gras (optionnel): ").strip()
    if bf_input:
        bf = float(bf_input)

    # Objectifs
    print("\nObjectifs disponibles:")
    for i, g in enumerate(GoalType, 1):
        print(f"  {i}. {g.value}")
    goals_input = args.goals or input("Objectifs principaux (numéros séparés par virgules, max 3): ").strip()
    goal_indices = [int(x.strip()) - 1 for x in goals_input.split(",") if x.strip().isdigit()]
    primary_goals = [list(GoalType)[i] for i in goal_indices if 0 <= i < len(GoalType)]
    if not primary_goals:
        primary_goals = [GoalType.HYPERTROPHY, GoalType.HEALTH]

    # Niveau activité
    print("\nNiveau d'activité:")
    for i, a in enumerate(ActivityLevel, 1):
        print(f"  {i}. {a.value}")
    act_input = args.activity or input("Activité (1-5, défaut 2): ").strip() or "2"
    activity_level = list(ActivityLevel)[int(act_input) - 1] if act_input.isdigit() else ActivityLevel.LIGHT

    # Équipement
    print("\nAccès équipement:")
    for i, e in enumerate(EquipmentAccess, 1):
        print(f"  {i}. {e.value}")
    eq_input = args.equipment or input("Équipement (1-4, défaut 2): ").strip() or "2"
    equipment_access = list(EquipmentAccess)[int(eq_input) - 1] if eq_input.isdigit() else EquipmentAccess.MINIMAL

    # Fréquence
    days = int(args.days or input("Jours entraînement/semaine (1-7, défaut 3): ").strip() or "3")
    session_duration = int(args.duration or input("Durée séance (min, défaut 60): ").strip() or "60")

    # Split préféré
    splits = ["full_body", "upper_lower", "push_pull_legs", "body_part", "hybrid"]
    print(f"\nSplit préféré: {', '.join(splits)} (optionnel)")
    split = args.split or input("Split: ").strip() or None

    # Blessures/limitations
    injuries = []
    inj_input = args.injuries or input("Blessures/limitations (séparés par virgules): ").strip()
    if inj_input:
        injuries = [i.strip() for i in inj_input.split(",")]

    # Créer profil
    profile = dm.create_initial_profile(
        name=name,
        birth_date=birth_date,
        sex=sex,
        height_cm=height,
        primary_goals=primary_goals,
        activity_level=activity_level,
        equipment_access=equipment_access,
        training_days_per_week=days,
        session_duration_min=session_duration,
        preferred_split=split,
        injuries_limitations=injuries,
        current_weight_kg=weight,
        current_body_fat_pct=bf,
    )

    # Générer programme initial
    print("\n🔄 Génération du programme initial...")
    planner = ProgramPlanner(dm)
    program = planner.generate_mesocycle(mesocycle_type="accumulation")
    dm.save_program(program)

    print(f"\n✅ Profil créé pour {profile.name}!")
    print(f"   Âge: {profile.age} ans | TDEE estimé: {profile.estimated_tdee()} kcal")
    print(f"   Objectifs: {[g.value for g in profile.primary_goals]}")
    print(f"   Programme: {program.name} ({program.mesocycle_type})")
    print(f"\n📁 Données dans: {dm.base_dir}")
    print("\nProchaines étapes:")
    print("  python -m cli.main today     # Séance du jour")
    print("  python -m cli.main report    # Rapport quotidien")
    print("  python -m cli.main log       # Logger une séance")
    return 0


def cmd_today(args):
    """Affiche la séance d'aujourd'hui"""
    dm = setup_data_dir(args.data_dir)
    profile = dm.get_profile()

    if not profile:
        print("❌ Aucun profil. Lance: python -m cli.main init")
        return 1

    planner = ProgramPlanner(dm)
    workout = planner.generate_workout_for_date(date.today())

    print(f"🏋️  SÉANCE DU {date.today().strftime('%A %d %B %Y').upper()}")
    print("=" * 50)
    print(f"Type: {workout.session_type.upper()} | Durée: ~{workout.planned_duration_min}min")
    print(f"Status: {workout.status.value}")

    if workout.focus:
        print(f"Focus: {', '.join([m.value for m in workout.focus])}")

    if workout.planned_exercises:
        print("\n📋 EXERCICES PRÉVUS:")
        for ex in workout.planned_exercises:
            rpe_str = f" @RPE{ex.target_rpe.value}" if ex.target_rpe else ""
            weight_str = f" @{ex.target_weight_kg}kg" if ex.target_weight_kg else ""
            print(f"  {ex.order+1}. {ex.exercise_name} ({ex.category.value})")
            print(f"     {ex.target_sets} séries x {ex.target_reps_min}-{ex.target_reps_max} reps{rpe_str}{weight_str} | Repos: {ex.rest_sec}s")
            if ex.notes:
                print(f"     💬 {ex.notes}")
    else:
        print("\n🧘 Jour de repos / mobilité optionnelle")

    # Si déjà complété
    existing = dm.get_workouts(start_date=date.today(), end_date=date.today())
    if existing and existing[0].status == SessionStatus.COMPLETED:
        wo = existing[0]
        print(f"\n✅ DÉJÀ EFFECTUÉE (RPE: {wo.session_rpe.value if wo.session_rpe else 'N/A'})")
        for ex in wo.completed_exercises:
            sets_str = ", ".join([f"{s.reps}×{s.weight_kg}kg" for s in ex.sets if s.weight_kg])
            print(f"  • {ex.exercise_name}: {sets_str}")

    return 0


def cmd_report(args):
    """Génère le rapport quotidien"""
    dm = setup_data_dir(args.data_dir)
    profile = dm.get_profile()

    if not profile:
        print("❌ Aucun profil. Lance: python -m cli.main init")
        return 1

    report = generate_daily_report(dm)
    print(report)
    return 0


def cmd_log(args):
    """Log une séance terminée"""
    dm = setup_data_dir(args.data_dir)
    profile = dm.get_profile()

    if not profile:
        print("❌ Aucun profil. Lance: python -m cli.main init")
        return 1

    # Récupérer séance planifiée
    planner = ProgramPlanner(dm)
    planned = planner.generate_workout_for_date(date.today())

    existing = dm.get_workouts(start_date=date.today(), end_date=date.today())
    if existing and existing[0].status == SessionStatus.COMPLETED:
        print("⚠️  Séance déjà loguée pour aujourd'hui. Écraser ? (o/N)")
        if input().lower() != 'o':
            return 0
        workout = existing[0]
    else:
        workout = WorkoutSession(
            date=date.today(),
            status=SessionStatus.COMPLETED,
            session_type=planned.session_type,
            focus=planned.focus,
            planned_exercises=planned.planned_exercises,
            planned_duration_min=planned.planned_duration_min,
            completed_at=datetime.now(),
        )

    print(f"📝 LOG SÉANCE - {workout.session_type.upper()}")
    print("=" * 50)

    completed_exercises = []
    for planned_ex in planned.planned_exercises:
        print(f"\n--- {planned_ex.exercise_name} ({planned_ex.target_sets}x{planned_ex.target_reps_min}-{planned_ex.target_reps_max}) ---")

        sets = []
        for set_num in range(1, planned_ex.target_sets + 1):
            print(f"  Série {set_num}:")
            reps = int(input(f"    Reps (cible {planned_ex.target_reps_min}-{planned_ex.target_reps_max}): ") or planned_ex.target_reps_min)
            weight = None
            if planned_ex.target_weight_kg is not None:
                w = input(f"    Poids (kg, cible {planned_ex.target_weight_kg}): ").strip()
                if w:
                    weight = float(w)
            rpe_input = input(f"    RPE 1-10 (cible {planned_ex.target_rpe.value if planned_ex.target_rpe else '?'}) : ").strip()
            rpe = RPEScale(int(rpe_input)) if rpe_input.isdigit() else None

            sets.append(CompletedSet(
                set_number=set_num,
                reps=reps,
                weight_kg=weight,
                rpe=rpe,
            ))

        completed_exercises.append(CompletedExercise(
            exercise_instance_id=planned_ex.exercise_id,
            exercise_name=planned_ex.exercise_name,
            category=planned_ex.category,
            order=planned_ex.order,
            sets=sets,
        ))

    # Métriques séance
    duration = int(input("\nDurée réelle (min): ").strip() or str(workout.planned_duration_min or 60))
    session_rpe_input = input("RPE global séance 1-10: ").strip()
    session_rpe = RPEScale(int(session_rpe_input)) if session_rpe_input.isdigit() else None

    workout.completed_exercises = completed_exercises
    workout.actual_duration_min = duration
    workout.session_rpe = session_rpe
    workout.status = SessionStatus.COMPLETED
    workout.completed_at = datetime.now()

    dm.save_workout(workout)
    print(f"\n✅ Séance sauvegardée ! Volume: {workout.volume_load_kg:.0f}kg | {workout.total_sets} séries")
    return 0


def cmd_metrics(args):
    """Log métriques corporelles / récupération"""
    dm = setup_data_dir(args.data_dir)
    profile = dm.get_profile()

    if not profile:
        print("❌ Aucun profil. Lance: python -m cli.main init")
        return 1

    sub = args.subcommand

    if sub == "body":
        print("📏 MÉTRIQUES CORPORELLES")
        print("=" * 30)
        weight = float(input("Poids (kg): ").strip())
        bf = None
        bf_in = input("% Gras: ").strip()
        if bf_in:
            bf = float(bf_in)
        waist = None
        w_in = input("Tour taille (cm): ").strip()
        if w_in:
            waist = float(w_in)

        metrics = BodyMetrics(
            date=date.today(),
            weight_kg=weight,
            body_fat_pct=bf,
            waist_cm=waist,
        )
        dm.save_body_metrics(metrics)
        print("✅ Sauvegardé")

    elif sub == "recovery":
        print("😴 RÉCUPÉRATION QUOTIDIENNE")
        print("=" * 30)
        sleep = float(input("Heures sommeil: ").strip() or "0")
        sleep_q = int(input("Qualité sommeil 1-10: ").strip() or "5")
        hrv = None
        hrv_in = input("HRV (ms): ").strip()
        if hrv_in:
            hrv = int(hrv_in)
        rhr = None
        rhr_in = input("FC repos (bpm): ").strip()
        if rhr_in:
            rhr = int(rhr_in)
        fatigue = int(input("Fatigue 1-10 (1=frais): ").strip() or "3")
        soreness = int(input("Courbatures 1-10: ").strip() or "2")
        motivation = int(input("Motivation 1-10: ").strip() or "7")
        stress = int(input("Stress 1-10: ").strip() or "4")

        rec = RecoveryMetrics(
            date=date.today(),
            sleep_hours=sleep,
            sleep_quality=sleep_q,
            hrv_ms=hrv,
            resting_hr=rhr,
            fatigue=fatigue,
            soreness=soreness,
            motivation=motivation,
            stress=stress,
        )
        dm.save_recovery(rec)
        print(f"✅ Sauvegardé | Readiness: {rec.readiness_score}/100")

    return 0


def cmd_nutrition(args):
    """Log nutrition"""
    dm = setup_data_dir(args.data_dir)
    profile = dm.get_profile()

    if not profile:
        print("❌ Aucun profil. Lance: python -m cli.main init")
        return 1

    today_log = dm.get_nutrition_log(date.today())
    if not today_log:
        today_log = NutritionLog(date=date.today())

    print("🍽️  LOG NUTRITION")
    print("=" * 30)
    print("Types repas: breakfast, lunch, dinner, pre_workout, post_workout, snack")

    while True:
        meal_type = input("\nType repas (ou 'fin'): ").strip().lower()
        if meal_type == 'fin':
            break
        try:
            mt = MealType(meal_type)
        except ValueError:
            print("❌ Type invalide")
            continue

        name = input("Nom/description: ").strip()
        cals = int(input("Calories: ").strip() or "0")
        prot = float(input("Protéines (g): ").strip() or "0")
        carbs = float(input("Glucides (g): ").strip() or "0")
        fats = float(input("Lipides (g): ").strip() or "0")
        fiber = float(input("Fibres (g): ").strip() or "0")

        meal = MealEntry(
            meal_type=mt,
            name=name,
            calories=cals,
            protein_g=prot,
            carbs_g=carbs,
            fat_g=fats,
            fiber_g=fiber,
        )
        today_log.meals.append(meal)

    today_log.recalc_totals()
    dm.save_nutrition_log(today_log)
    print(f"\n✅ Total: {today_log.total_calories} kcal | P: {today_log.total_protein_g}g | C: {today_log.total_carbs_g}g | F: {today_log.total_fat_g}g")
    return 0


def cmd_analysis(args):
    """Analyse performance"""
    dm = setup_data_dir(args.data_dir)
    profile = dm.get_profile()

    if not profile:
        print("❌ Aucun profil")
        return 1

    analysis = quick_analysis(dm)

    print("📊 ANALYSE PERFORMANCE")
    print("=" * 50)

    # Readiness
    r = analysis['readiness']
    print(f"\n🎯 Readiness: {r.score}/100 → {r.recommendation}")
    for k, v in r.factors.items():
        print(f"   {k}: {v}")

    # Progression
    ep = analysis['exercise_progress']
    print(f"\n📈 PROGRESSION EXERCICES ({ep['total_tracked']} trackés)")
    print(f"   📈 En progression: {ep['improving']} | ➡️ Stables: {ep['stable']} | 📉 En baisse: {ep['declining']}")
    if ep['top_improving']:
        print(f"   Top: {', '.join(ep['top_improving'])}")

    # Volume musculaire
    print(f"\n💪 VOLUME MUSCULAIRE (28j)")
    for m in analysis['muscle_volume'][:8]:
        print(f"   {m['muscle']:20s}: {m['sets']:3d} séries | {m['volume_kg']:7.0f}kg | {m['freq/week']:.1f}x/sem")

    # Body comp
    if analysis['body_composition']:
        bc = analysis['body_composition']
        print(f"\n⚖️  COMPOSITION CORPORELLE")
        print(f"   Poids: {bc['weight_trend']} ({bc['weight_change_kg_per_week']:+.2f}kg/sem)")
        if bc['body_fat_trend']:
            print(f"   % Gras: {bc['body_fat_trend']}")

    # Plateaux
    if analysis['plateaus']:
        print(f"\n⚠️  PLATEAUX DÉTECTÉS")
        for p in analysis['plateaus']:
            print(f"   • {p['exercise']} ({p['category']}) - {p['weeks_stagnant']} sem | 1RM: {p['current_1rm']}kg")
            print(f"     💡 {p['suggestion']}")

    # Résumé semaine
    ws = analysis['weekly_summary']
    print(f"\n📅 SEMAINE ACTUELLE")
    print(f"   Force: {ws['strength_sessions']} | Cardio: {ws['cardio_sessions']} | Mobilité: {ws['mobility_sessions']}")
    print(f"   Volume: {ws['total_volume_kg']:.0f}kg | Séries: {ws['total_sets']} | RPE moy: {ws['avg_session_rpe'] or 'N/A'}")
    print(f"   Sommeil: {ws['avg_sleep_hours'] or 'N/A'}h | HRV: {ws['avg_hrv_ms'] or 'N/A'}ms | Readiness: {ws['avg_readiness'] or 'N/A'}")
    print(f"   Calories: {ws['avg_calories'] or 'N/A'} | Protéines: {ws['avg_protein_g'] or 'N/A'}g")
    print(f"   Adhérence: {ws['adherence']}")

    return 0


def cmd_program(args):
    """Gestion programmes"""
    dm = setup_data_dir(args.data_dir)
    profile = dm.get_profile()

    if not profile:
        print("❌ Aucun profil")
        return 1

    if args.action == "current":
        prog = dm.get_active_program()
        if prog:
            print(f"📋 PROGRAMME ACTIF: {prog.name}")
            print(f"   Type: {prog.mesocycle_type} | {prog.start_date} → {prog.end_date}")
            print(f"   Focus: {[g.value for g in prog.primary_focus]}")
            print(f"   Notes: {prog.periodization_notes}")
            for day in prog.weekly_template.days:
                days_fr = ["Lun","Mar","Mer","Jeu","Ven","Sam","Dim"]
                ex_count = len(day.planned_exercises)
                print(f"   {days_fr[day.weekday]}: {day.session_type} ({ex_count} ex) {'⭐' if day.is_optional else ''}")
        else:
            print("Aucun programme actif")

    elif args.action == "next":
        planner = ProgramPlanner(dm)
        next_prog = planner.generate_next_mesocycle()
        dm.save_program(next_prog)
        print(f"✅ Nouveau programme: {next_prog.name} ({next_prog.mesocycle_type})")
        print(f"   {next_prog.start_date} → {next_prog.end_date}")

    return 0


def cmd_export(args):
    """Export données"""
    dm = setup_data_dir(args.data_dir)
    output = Path(args.output or f"backup_{date.today().isoformat()}.json")
    dm.export_all_data(output)
    print(f"✅ Exporté vers {output}")
    return 0


def cmd_import(args):
    """Import données"""
    dm = setup_data_dir(args.data_dir)
    input_path = Path(args.input)
    if not input_path.exists():
        print(f"❌ Fichier introuvable: {input_path}")
        return 1
    dm.import_data(input_path)
    print(f"✅ Importé depuis {input_path}")
    return 0


def main():
    parser = argparse.ArgumentParser(
        prog="coach",
        description="🏋️ Coach Sportif IA - Entraînement personnalisé local",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Exemples:
  coach init                    # Créer profil
  coach today                   # Séance du jour
  coach report                  # Rapport quotidien
  coach log                     # Logger séance
  coach metrics body            # Poids/mensurations
  coach metrics recovery        # Sommeil/HRV/fatigue
  coach nutrition               # Tracker repas
  coach analysis                # Analyse performance
  coach program current         # Programme actuel
  coach program next            # Prochain mésocycle
  coach export                  # Backup JSON
  coach import backup.json      # Restore
        """
    )
    parser.add_argument("--data-dir", default="data", help="Répertoire données (défaut: ./data)")

    subparsers = parser.add_subparsers(dest="command", required=True)

    # init
    p_init = subparsers.add_parser("init", help="Créer profil initial")
    p_init.add_argument("--name", help="Prénom")
    p_init.add_argument("--birth-date", help="YYYY-MM-DD")
    p_init.add_argument("--sex", choices=["h", "f", "o"], help="H/F/O")
    p_init.add_argument("--height", type=float, help="Taille cm")
    p_init.add_argument("--weight", type=float, help="Poids kg")
    p_init.add_argument("--body-fat", type=float, help="Pourcent gras")
    p_init.add_argument("--goals", help="Numéros objectifs séparés par virgules")
    p_init.add_argument("--activity", choices=["1","2","3","4","5"], help="Niveau activité")
    p_init.add_argument("--equipment", choices=["1","2","3","4"], help="Équipement")
    p_init.add_argument("--days", type=int, help="Jours/semaine")
    p_init.add_argument("--duration", type=int, help="Durée séance min")
    p_init.add_argument("--split", choices=["full_body","upper_lower","push_pull_legs","body_part","hybrid"])
    p_init.add_argument("--injuries", help="Blessures séparées par virgules")
    p_init.set_defaults(func=cmd_init)

    # today
    p_today = subparsers.add_parser("today", help="Séance du jour")
    p_today.set_defaults(func=cmd_today)

    # report
    p_report = subparsers.add_parser("report", help="Rapport quotidien complet")
    p_report.set_defaults(func=cmd_report)

    # log
    p_log = subparsers.add_parser("log", help="Logger séance effectuée")
    p_log.set_defaults(func=cmd_log)

    # metrics
    p_metrics = subparsers.add_parser("metrics", help="Métriques corps/récup")
    p_metrics.add_argument("subcommand", choices=["body", "recovery"])
    p_metrics.set_defaults(func=cmd_metrics)

    # nutrition
    p_nut = subparsers.add_parser("nutrition", help="Tracker nutrition")
    p_nut.set_defaults(func=cmd_nutrition)

    # analysis
    p_ana = subparsers.add_parser("analysis", help="Analyse performance")
    p_ana.set_defaults(func=cmd_analysis)

    # program
    p_prog = subparsers.add_parser("program", help="Gestion programmes")
    p_prog.add_argument("action", choices=["current", "next"])
    p_prog.set_defaults(func=cmd_program)

    # export
    p_exp = subparsers.add_parser("export", help="Export backup JSON")
    p_exp.add_argument("output", nargs="?", help="Fichier sortie")
    p_exp.set_defaults(func=cmd_export)

    # import
    p_imp = subparsers.add_parser("import", help="Import backup JSON")
    p_imp.add_argument("input", help="Fichier entrée")
    p_imp.set_defaults(func=cmd_import)

    args = parser.parse_args()
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())