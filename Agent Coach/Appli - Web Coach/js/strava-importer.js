/**
 * The Eye Sports - Strava Importer
 * Parse TCX/FIT files and convert to workout sessions
 */

// Simple TCX parser for running activities
export class StravaImporter {
    constructor() {
        this.supportedTypes = ['Running', 'Cycling', 'Swimming', 'Rowing'];
    }

    // Parse TCX file content (XML string)
    parseTCX(xmlString) {
        const parser = new DOMParser();
        const xmlDoc = parser.parseFromString(xmlString, 'application/xml');

        const activities = xmlDoc.getElementsByTagName('Activity');
        if (activities.length === 0) {
            throw new Error('Aucune activité trouvée dans le fichier TCX');
        }

        const results = [];
        for (const activity of activities) {
            const sport = activity.getAttribute('Sport');
            const idEl = activity.getElementsByTagName('Id')[0];
            const startTime = idEl ? idEl.textContent : new Date().toISOString();

            const laps = activity.getElementsByTagName('Lap');
            let totalDistance = 0;
            let totalTime = 0;
            let totalCalories = 0;
            let maxSpeed = 0;
            let avgHeartRate = 0;
            let maxHeartRate = 0;
            let hrCount = 0;

            for (const lap of laps) {
                const distEl = lap.getElementsByTagName('DistanceMeters')[0];
                const timeEl = lap.getElementsByTagName('TotalTimeSeconds')[0];
                const calEl = lap.getElementsByTagName('Calories')[0];
                const maxSpeedEl = lap.getElementsByTagName('MaximumSpeed')[0];
                const avgHrEl = lap.getElementsByTagName('AverageHeartRateBpm');
                const maxHrEl = lap.getElementsByTagName('MaximumHeartRateBpm');

                if (distEl) totalDistance += parseFloat(distEl.textContent) || 0;
                if (timeEl) totalTime += parseFloat(timeEl.textContent) || 0;
                if (calEl) totalCalories += parseInt(calEl.textContent) || 0;
                if (maxSpeedEl) maxSpeed = Math.max(maxSpeed, parseFloat(maxSpeedEl.textContent) || 0);

                if (avgHrEl.length > 0) {
                    const valEl = avgHrEl[0].getElementsByTagName('Value')[0];
                    if (valEl) {
                        avgHeartRate += parseInt(valEl.textContent) || 0;
                        hrCount++;
                    }
                }
                if (maxHrEl.length > 0) {
                    const valEl = maxHrEl[0].getElementsByTagName('Value')[0];
                    if (valEl) maxHeartRate = Math.max(maxHeartRate, parseInt(valEl.textContent) || 0);
                }
            }

            if (hrCount > 0) avgHeartRate = Math.round(avgHeartRate / hrCount);

            // Calculate pace (min/km) for running
            let pace = null;
            if (sport === 'Running' && totalDistance > 0 && totalTime > 0) {
                const paceSecPerKm = (totalTime / (totalDistance / 1000));
                const paceMin = Math.floor(paceSecPerKm / 60);
                const paceSec = Math.round(paceSecPerKm % 60);
                pace = `${paceMin}:${paceSec.toString().padStart(2, '0')}`;
            }

            results.push({
                type: sport.toLowerCase(),
                date: startTime.split('T')[0],
                datetime: startTime,
                sport,
                distance_km: totalDistance / 1000,
                duration_min: Math.round(totalTime / 60),
                calories: totalCalories || null,
                max_speed: maxSpeed,
                avg_heartrate: avgHeartRate || null,
                max_heartrate: maxHeartRate || null,
                pace_min_per_km: pace,
                source: 'strava_tcx'
            });
        }

        return results;
    }

    // Parse FIT file (basic - requires array buffer)
    async parseFIT(arrayBuffer) {
        // For now, we'll use a simple approach - in production you'd use a FIT parser library
        // This is a placeholder that returns basic info from filename
        throw new Error('Parsing FIT non implémenté - utilisez les fichiers TCX exportés depuis Strava');
    }

    // Convert parsed activity to workout session format
    activityToWorkoutSession(activity) {
        const workoutTypes = {
            running: 'cardio',
            cycling: 'cardio',
            swimming: 'cardio',
            rowing: 'cardio'
        };

        const session = {
            date: activity.date,
            workout_name: `${this.formatSportName(activity.sport)} - ${activity.distance_km.toFixed(2)} km`,
            workout_type: workoutTypes[activity.type] || 'cardio',
            type: workoutTypes[activity.type] || 'cardio',
            duration_min: activity.duration_min,
            avg_rpe: this.estimateRPE(activity),
            total_volume_kg: 0, // Cardio doesn't have weight volume
            exercises: [{
                exercise_id: `strava_${activity.type}`,
                exercise_name: this.formatSportName(activity.sport),
                order: 1,
                sets: 1,
                target_reps: null,
                target_rpe: this.estimateRPE(activity),
                rest_sec: 0,
                is_main_lift: false,
                completed_sets: [{
                    weight_kg: 0,
                    reps: 1,
                    rpe: this.estimateRPE(activity),
                    completed: true,
                    distance_km: activity.distance_km,
                    duration_min: activity.duration_min,
                    pace: activity.pace_min_per_km,
                    avg_heartrate: activity.avg_heartrate,
                    max_heartrate: activity.max_heartrate,
                    calories: activity.calories
                }],
                notes: `Importé depuis Strava (${activity.source})`
            }],
            mood_pre: 7,
            mood_post: 7,
            sleep_hours: null,
            hrv: null,
            status: 'completed',
            source: 'strava',
            strava_data: activity
        };

        return session;
    }

    formatSportName(sport) {
        const names = {
            Running: 'Course à pied',
            Cycling: 'Vélo',
            Swimming: 'Natation',
            Rowing: 'Aviron'
        };
        return names[sport] || sport;
    }

    estimateRPE(activity) {
        // Estimate RPE from heart rate data if available
        if (activity.avg_heartrate && activity.max_heartrate) {
            const pctMax = activity.avg_heartrate / activity.max_heartrate;
            if (pctMax > 0.9) return 9;
            if (pctMax > 0.85) return 8;
            if (pctMax > 0.8) return 7;
            if (pctMax > 0.75) return 6;
            if (pctMax > 0.7) return 5;
            return 4;
        }
        // Default based on pace for running
        if (activity.type === 'running' && activity.pace_min_per_km) {
            const [min, sec] = activity.pace_min_per_km.split(':').map(Number);
            const paceSec = min * 60 + sec;
            if (paceSec < 240) return 9; // < 4:00/km
            if (paceSec < 300) return 8; // < 5:00/km
            if (paceSec < 360) return 7; // < 6:00/km
            if (paceSec < 420) return 6; // < 7:00/km
            return 5;
        }
        return 6; // Default moderate
    }

    // Process multiple TCX files from file inputs
    async processFiles(files) {
        const allSessions = [];
        const errors = [];

        for (const file of files) {
            try {
                if (file.name.endsWith('.tcx')) {
                    const text = await file.text();
                    const activities = this.parseTCX(text);
                    for (const activity of activities) {
                        allSessions.push(this.activityToWorkoutSession(activity));
                    }
                } else if (file.name.endsWith('.fit')) {
                    const buffer = await file.arrayBuffer();
                    // Try to parse FIT - for now skip with message
                    errors.push(`${file.name}: Format FIT non supporté, utilisez l'export TCX depuis Strava`);
                }
            } catch (err) {
                errors.push(`${file.name}: ${err.message}`);
            }
        }

        return { sessions: allSessions, errors };
    }
}

export const stravaImporter = new StravaImporter();