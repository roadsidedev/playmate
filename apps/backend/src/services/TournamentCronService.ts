import { eq, and, lt, inArray } from "drizzle-orm";
import { db } from "../db";
import { tournaments, tournament_players } from "../db/schema";
import { createLogger } from "../utils/logger";

const logger = createLogger("TournamentCronService");

export class TournamentCronService {
    private intervalId?: NodeJS.Timeout;
    private readonly INTERVAL_MS = 12 * 60 * 60 * 1000; // 12 hours

    public start() {
        if (this.intervalId) {
            return;
        }

        logger.info(`Starting TournamentCronService (interval: 12 hours)`);
        
        // Run immediately on start
        this.runArchiveJob().catch(err => {
            logger.error("Error in initial runArchiveJob:", err);
        });

        // Schedule periodic runs
        this.intervalId = setInterval(() => {
            this.runArchiveJob().catch(err => {
                logger.error("Error in scheduled runArchiveJob:", err);
            });
        }, this.INTERVAL_MS);
    }

    public stop() {
        if (this.intervalId) {
            clearInterval(this.intervalId);
            this.intervalId = undefined;
            logger.info("TournamentCronService stopped");
        }
    }

    private async runArchiveJob() {
        logger.info("Running tournament archiving job...");
        try {
            const now = new Date();

            // Find all active tournaments past their end time
            const expiredTournaments = await db
                .select()
                .from(tournaments)
                .where(
                    and(
                        inArray(tournaments.status, ["registration", "running"]),
                        lt(tournaments.end_time, now)
                    )
                );

            if (expiredTournaments.length === 0) {
                logger.info("No expired tournaments found to archive.");
                return;
            }

            logger.info(`Found ${expiredTournaments.length} expired tournaments. Processing...`);

            for (const tournament of expiredTournaments) {
                try {
                    // If still in registration, it means it never started (e.g. didn't meet quota) -> cancel
                    if (tournament.status === "registration") {
                        await db
                            .update(tournaments)
                            .set({ 
                                status: "cancelled",
                                completed_at: now
                            })
                            .where(eq(tournaments.id, tournament.id));
                        logger.info(`Archived (cancelled) un-started tournament: ${tournament.id} (${tournament.name})`);
                    } 
                    // If running, it means it was active -> complete
                    else if (tournament.status === "running") {
                        await db
                            .update(tournaments)
                            .set({ 
                                status: "completed",
                                completed_at: now
                            })
                            .where(eq(tournaments.id, tournament.id));
                        logger.info(`Archived (completed) running tournament: ${tournament.id} (${tournament.name})`);
                    }
                } catch (err) {
                    logger.error(`Failed to archive tournament ${tournament.id}:`, err);
                }
            }

            logger.info("Tournament archiving job completed.");
        } catch (error) {
            logger.error("Failed to run tournament archiving job:", error);
        }
    }
}
