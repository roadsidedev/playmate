import { z } from "zod";

export const tournamentSchema = z.object({
    name: z.string().min(1, "Tournament name is required"),
    description: z.string().optional(),
    tournamentType: z.enum(["0", "1"]),
    gameType: z.enum(["checkers", "chess", "poker"]),
    maxPlayers: z.string(),
    minPlayers: z.string(),
    registrationMode: z.enum(["0", "1"]),
    entryFee: z.string().superRefine((val, ctx) => {
        if (val === "" || val === "0") return;
        const parsed = parseFloat(val);
        if (isNaN(parsed) || parsed < 0) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Entry fee must be a valid positive number",
            });
        }
    }),
    prizePool: z.string().superRefine((val, ctx) => {
        if (val === "" || val === "0") {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Prize pool is required and must be greater than 0 USDC",
            });
            return;
        }
        const parsed = parseFloat(val);
        if (isNaN(parsed) || parsed <= 0) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Prize pool must be a valid positive number greater than 0",
            });
        }
    }),
    startDate: z.string().optional(),
    startTime24h: z.string().optional(),
    endDate: z.string().optional(),
    endTime24h: z.string().optional(),
    autoStart: z.boolean(),
    isPrivate: z.boolean(),
    passcode: z.string().optional(),
}).superRefine((data, ctx) => {
    if (data.registrationMode === "1") {
        const fee = parseFloat(data.entryFee);
        if (isNaN(fee) || fee <= 0) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Paid tournaments must have an entry fee greater than 0 USDC",
                path: ["entryFee"],
            });
        }
    }
    if (data.isPrivate && (!data.passcode || data.passcode.length < 4)) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Private tournaments must have a passcode (min 4 chars)",
            path: ["passcode"],
        });
    }
    const hasStartDate = !!(data.startDate && data.startDate.trim() !== "");
    const hasStartTime = !!(data.startTime24h && data.startTime24h.trim() !== "");

    if (hasStartDate || hasStartTime) {
        if (!hasStartDate) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Start date is required when a start time is set",
                path: ["startDate"],
            });
        }
        if (!hasStartTime) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Start time (HH:MM, 24h) is required when a start date is set",
                path: ["startTime24h"],
            });
        }

        const dateIsValid = !hasStartDate || /^\d{4}-\d{2}-\d{2}$/.test(data.startDate!.trim());
        const timeIsValid =
            !hasStartTime || /^([01]\d|2[0-3]):[0-5]\d$/.test(data.startTime24h!.trim());

        if (hasStartDate && !dateIsValid) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Start date must be in YYYY-MM-DD format",
                path: ["startDate"],
            });
        }

        if (hasStartTime && !timeIsValid) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Start time must be in HH:MM 24-hour format",
                path: ["startTime24h"],
            });
        }

        if (hasStartDate && hasStartTime && dateIsValid && timeIsValid) {
            const startDateTime = new Date(`${data.startDate!.trim()}T${data.startTime24h!.trim()}:00`);
            const now = new Date();

            if (isNaN(startDateTime.getTime())) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: "Invalid date/time",
                    path: ["startTime24h"],
                });
            } else if (startDateTime <= now) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: "Start time must be in the future",
                    path: ["startTime24h"],
                });
            }
        }
    }

    const hasEndDate = !!(data.endDate && data.endDate.trim() !== "");
    const hasEndTime = !!(data.endTime24h && data.endTime24h.trim() !== "");

    if (hasEndDate || hasEndTime) {
        if (!hasEndDate) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "End date is required when an end time is set",
                path: ["endDate"],
            });
        }
        if (!hasEndTime) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "End time (HH:MM, 24h) is required when an end date is set",
                path: ["endTime24h"],
            });
        }

        const endDateIsValid = !hasEndDate || /^\d{4}-\d{2}-\d{2}$/.test(data.endDate!.trim());
        const endTimeIsValid =
            !hasEndTime || /^([01]\d|2[0-3]):[0-5]\d$/.test(data.endTime24h!.trim());

        if (hasEndDate && !endDateIsValid) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "End date must be in YYYY-MM-DD format",
                path: ["endDate"],
            });
        }

        if (hasEndTime && !endTimeIsValid) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "End time must be in HH:MM 24-hour format",
                path: ["endTime24h"],
            });
        }

        if (hasEndDate && hasEndTime && endDateIsValid && endTimeIsValid) {
            const endDateTime = new Date(`${data.endDate!.trim()}T${data.endTime24h!.trim()}:00`);
            const now = new Date();

            if (isNaN(endDateTime.getTime())) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: "Invalid end date/time",
                    path: ["endTime24h"],
                });
            } else if (endDateTime <= now) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: "End time must be in the future",
                    path: ["endTime24h"],
                });
            }

            const hasStartDate = !!(data.startDate && data.startDate.trim() !== "");
            const hasStartTime = !!(data.startTime24h && data.startTime24h.trim() !== "");
            
            if (hasStartDate && hasStartTime) {
                const startDateTime = new Date(`${data.startDate!.trim()}T${data.startTime24h!.trim()}:00`);
                if (!isNaN(startDateTime.getTime()) && endDateTime <= startDateTime) {
                    ctx.addIssue({
                        code: z.ZodIssueCode.custom,
                        message: "End time must be after start time",
                        path: ["endTime24h"],
                    });
                }
            }
        }
    }

    const minPlayers = parseInt(data.minPlayers);
    const maxPlayers = parseInt(data.maxPlayers);
    if (!isNaN(minPlayers) && !isNaN(maxPlayers) && minPlayers > maxPlayers) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Minimum players cannot exceed maximum players",
            path: ["minPlayers"],
        });
    }
});

export type TournamentFormData = z.infer<typeof tournamentSchema>;
