# 🏋️ Coach Sportif IA - Entraînement Personnalisé Local

Un coach sportif intelligent qui génère des programmes d'entraînement et donne des conseils personnalisés basés sur tes performances, objectifs, récupération et nutrition.

## Fonctionnalités

- **📋 Programmes adaptatifs** : Périodisation (accumulation → intensification → réalisation → deload), split selon fréquence (full-body, upper/lower, PPL, hybride)
- **🏋️ Séances générées** : Exercices sélectionnés selon équipement dispo, blessures, préférences
- **📊 Analyse performance** : Progression par exercice (1RM estimé), volume par groupe musculaire, détection plateaux
- **🎯 Readiness quotidienne** : Score basé sur sommeil, HRV, fatigue, courbatures, stress, charge aiguë/chronique
- **💡 Conseils contextuels** : Nutrition (calories, protéines, timing), récupération, progression, mindset
- **🍽️ Tracking nutrition** : Repas, macros, hydratation, timing peri-entraînement
- **😴 Métriques récupération** : Sommeil, HRV, FC repos, fatigue subjective, motivation, stress
- **⚖️ Composition corporelle** : Poids, % gras, mensurations, tendances
- **💾 Données locales** : Stockage JSON (migrable SQLite/PostgreSQL), export/import backup

## Installation

```bash
cd sport-coach
pip install -r requirements.txt
```

## Utilisation

### Première utilisation - Créer ton profil
```bash
python -m cli.main init
# Ou avec dossier données custom:
python -m cli.main --data-dir mes_donnees init
```

### Commandes quotidiennes
```bash
# Séance du jour
python -m cli.main today

# Rapport complet (readiness + conseils + séance)
python -m cli.main report

# Logger une séance effectuée
python -m cli.main log

# Métriques corporelles (poids, % gras, mensurations)
python -m cli.main metrics body

# Récupération (sommeil, HRV, fatigue, stress...)
python -m cli.main metrics recovery

# Nutrition (repas, macros)
python -m cli.main nutrition
```

### Analyse & Programmes
```bash
# Analyse performance complète
python -m cli.main analysis

# Programme actuel
python -m cli.main program current

# Générer prochain mésocycle
python -m cli.main program next
```

### Backup / Restore
```bash
# Export complet
python -m cli.main export

# Import backup
python -m cli.main import backup_2026-11-16.json
```

## Architecture

```
sport-coach/
├── core/
│   ├── models.py          # Modèles Pydantic (Profile, Workout, Metrics, Nutrition, Program...)
│   ├── storage.py         # Couche stockage JSON (abstraite, thread-safe)
│   ├── planner.py         # Générateur programmes/séances (périodisation, progression)
│   ├── analyzer.py        # Analyse performance, volume, readiness, plateaux
│   └── advisor.py         # Conseils personnalisés (nutrition, récup, training, lifestyle)
├── cli/
│   └── main.py            # Interface ligne de commande
├── data/                  # Données locales (créé auto)
│   ├── profile/
│   ├── workouts/
│   ├── metrics/
│   ├── recovery/
│   ├── nutrition/
│   ├── programs/
│   ├── progression/
│   └── exercises/
├── requirements.txt
└── README.md
```

## Migration future vers Web

L'architecture est modulaire pour faciliter la migration :
- `DataManager` abstrait le stockage (JSON → SQLite → PostgreSQL)
- `core/` sans dépendances CLI, réutilisable comme backend API
- Modèles Pydantic = sérialisation JSON native + validation
- `ProgramPlanner`, `PerformanceAnalyzer`, `Advisor` = services injectables

## Exemple de workflow

1. `coach init` → Crée profil (objectifs, équipement, blessures, split)
2. `coach today` → Affiche séance générée (exercices, séries, reps, RPE, repos)
3. Entraîne-toi
4. `coach log` → Enregistre vraies séries/poids/RPE
5. `coach metrics recovery` → Log sommeil/HRV/fatigue chaque matin
6. `coach metrics body` → Poids/mensurations 1x/semaine
7. `coach nutrition` → Track repas (optionnel mais recommandé)
8. `coach report` → Chaque matin : readiness + conseils + séance du jour
9. `coach analysis` → Hebdo : progression, volume, plateaux, tendances
10. `coach program next` → Tous les 4-6 semaines : nouveau mésocycle

## Philosophie

- **Local-first** : Tes données ne quittent jamais ta machine
- **Adaptatif** : Le programme s'ajuste à TA récupération, TES plateaux, TES contraintes
- **Actionnable** : Chaque conseil = une action concrète à faire maintenant
- **Basé sur la science** : Périodisation, RPE, double progression, ACWR, timing nutriments
- **Évolutif** : Commence simple, ajoute métriques au fur et à mesure