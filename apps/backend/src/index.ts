// Load environment variables FIRST before any other imports
import dotenv from "dotenv";
dotenv.config();

// Now import everything else
import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import cors from "cors";
import helmet from "helmet";
import path from "path";
import postgres from "postgres";
import { drizzle as drizzleMigrate } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { setupSocketHandlers, shutdownMatchmaking } from "./sockets";
import { apiRouter } from "./routes";
import { errorHandler } from "./middleware/errorHandler";
import { logger } from "./utils/logger";
import { db, startConnectionMonitoring } from "./db";
import { sql } from "drizzle-orm";
import { memoryMonitor } from "./utils/memoryMonitor";
import { getErrorMessage, getErrorProperties } from "./utils/errors";

// Log environment info after logger is available
logger.info("🔍 Environment check:", {
  nodeEnv: process.env.NODE_ENV,
  hasDatabaseUrl: !!process.env.DATABASE_URL,
  port: process.env.PORT,
});

const app = express();
const httpServer = createServer(app);

// Socket.IO setup with support for multiple origins
const defaultOrigins = ["http://localhost:3000", "http://localhost:3001", "https://playmate-dev.vercel.app"];
const envOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(",").map((origin) => origin.trim())
  : [];

// Merge environment origins with defaults to ensure dev environments work properly
// even if CORS_ORIGIN is set in production
const allowedOrigins = [...new Set([...envOrigins, ...defaultOrigins])];

// Log CORS configuration for debugging
logger.info("CORS Configuration:", {
  allowedOrigins,
  corsEnabled: true,
  envOrigins: envOrigins.length,
});

// PRODUCTION OPTIMIZATION: Socket.IO configured for 1000+ concurrent connections
const io = new Server(httpServer, {
  cors: {
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps or Postman)
      if (!origin) {
        return callback(null, true);
      }

      // Check if origin is in allowed list
      const isAllowed = allowedOrigins.some(allowed => {
        if (allowed === "*") return true;
        // Handle wildcard subdomains
        if (allowed.startsWith("*.")) {
          const domain = allowed.slice(2);
          return origin.endsWith(domain) || origin.endsWith("." + domain);
        }
        return origin === allowed;
      });

      if (isAllowed) {
        callback(null, true);
      } else {
        logger.warn(`CORS blocked request from origin: ${origin}`, {
          allowedOrigins,
        });
        callback(new Error(`CORS policy violation: ${origin}`), false);
      }
    },
    credentials: true,
    methods: ["GET", "POST"],
  },
  // Connection management settings - optimized for resilience and 1000+ concurrent connections
  allowEIO3: true,
  pingTimeout: 90000,        // 90 seconds - tolerant of GC pauses during AI computation (was 60s)
  pingInterval: 25000,       // 25 seconds - balance between responsiveness and overhead
  connectTimeout: 15000,     // 15 seconds - reasonable timeout for initial connection
  upgradeTimeout: 30000,     // 30 seconds - allow time for transport upgrades
  transports: ["websocket", "polling"], // Prefer WebSocket, fallback to polling
  allowUpgrades: true,       // Explicitly allow transport upgrades

  // PERFORMANCE: Enable compression for reduced bandwidth (5-10x smaller payloads)
  perMessageDeflate: {
    threshold: 1024,         // Only compress messages > 1KB
    zlibDeflateOptions: {
      level: 6,              // Balanced compression level (1=fast, 9=best compression)
    },
  },
  httpCompression: {
    threshold: 1024,         // Only compress responses > 1KB
  },

  // PRODUCTION CRITICAL: Limits to prevent resource exhaustion
  maxHttpBufferSize: 2e6,    // 2MB max payload size

  // PRODUCTION: Optimized for high throughput
  cookie: false,             // Disable cookies to reduce overhead
  serveClient: false,        // Don't serve client files (use CDN)

  // Note: Socket.IO doesn't have built-in connection limits
  // Use OS-level limits (ulimit) or reverse proxy (nginx) for hard limits
});

// Socket.IO authentication middleware
import { socketAuthMiddleware } from "./middleware/socketAuth";
io.use(socketAuthMiddleware);

// PRODUCTION: Rate limiting (TEMPORARILY DISABLED - DEBUGGING TIMEOUT ISSUE)
// import { rateLimitMiddleware, healthRateLimitMiddleware } from "./middleware/rateLimiter";

// Middleware
app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  })
);

// PRODUCTION: Parse JSON with size limit to prevent payload attacks
app.use(express.json({ limit: '1mb' }));

// PERFORMANCE: Response time tracking header for monitoring
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    res.setHeader('X-Response-Time', `${duration}ms`);
    // Log slow requests for debugging
    if (duration > 500) {
      logger.warn(`Slow request: ${req.method} ${req.path} took ${duration}ms`);
    }
  });
  next();
});

// SECURITY: Add helmet for security headers (with relaxed CSP for iframe embedding)
app.use(helmet({
  contentSecurityPolicy: false, // Disabled to allow embedding in Farcaster frames
  crossOriginEmbedderPolicy: false,
}));

// PRODUCTION: Rate limiting (DISABLED - CAUSING TIMEOUT ISSUES)
// app.use('/api/metrics', healthRateLimitMiddleware);
// app.use('/api', rateLimitMiddleware);

// Health check
app.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// API routes
app.use("/api", apiRouter);

// Error handling
app.use(errorHandler);

// Setup Socket.IO handlers
setupSocketHandlers(io);

// Test database connection
async function testDatabaseConnection() {
  try {
    await db.execute(sql`SELECT 1`);
    logger.info("✅ Database connection successful");
    return true;
  } catch (error: unknown) {
    const props = getErrorProperties(error);
    logger.error("❌ Database connection failed:", {
      error: props.message,
      stack: props.stack,
    });
    return false;
  }
}

async function runMigrations() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    logger.error("DATABASE_URL is not defined. Cannot run migrations.");
    throw new Error("DATABASE_URL environment variable is required");
  }

  const migrationsPath = path.resolve(__dirname, "../drizzle");
  logger.info("🗂️ Running database migrations...");

  const migrationClient = postgres(databaseUrl, { max: 1 });

  try {
    await migrate(drizzleMigrate(migrationClient), {
      migrationsFolder: migrationsPath,
    });
    logger.info("✅ Database migrations completed");
  } catch (error: unknown) {
    // Check if this is an "already exists" error - these are safe to ignore
    // as they indicate the database is already in the correct state
    const errMsg = getErrorMessage(error);
    const isAlreadyExistsError = errMsg.includes("already exists") ||
      errMsg.includes("duplicate_object") ||
      errMsg.includes("duplicate key");

    if (isAlreadyExistsError) {
      logger.warn("⚠️ Migration encountered 'already exists' error (database state is likely correct):", {
        error: errMsg,
      });
      logger.info("✅ Continuing with server startup - database schema appears up-to-date");
    } else {
      const props = getErrorProperties(error);
      logger.error("❌ Database migration failed:", {
        error: props.message,
        stack: props.stack,
      });
      throw error;
    }
  } finally {
    await migrationClient.end();
  }
}

// Start server
const PORT = process.env.PORT || 3001;

// Track whether migrations have completed so we can warn if the server
// receives requests before the schema is fully up-to-date.
let migrationsComplete = false;

// Optional health-check endpoint that reports readiness based on migration status.
// Aeroplane will ping this instead of a raw TCP probe once the server is listening.
app.get("/ready", (req, res) => {
  if (migrationsComplete) {
    res.json({ status: "ready", timestamp: new Date().toISOString() });
  } else {
    res.status(503).json({ status: "starting", timestamp: new Date().toISOString() });
  }
});

async function startServer() {
  // PRODUCTION: Log environment configuration
  logger.info("🔧 Environment Configuration:", {
    nodeEnv: process.env.NODE_ENV,
    port: PORT,
    heapLimit: process.env.NODE_OPTIONS?.includes('--max-old-space-size') ?
      process.env.NODE_OPTIONS.match(/--max-old-space-size=(\d+)/)?.[1] + 'MB' :
      '1024MB (default)',
    aiConcurrency: process.env.AI_MOVE_CONCURRENCY || '5 (default)',
    corsOrigins: allowedOrigins.length,
  });

  // ── STEP 1: Bind the Express server IMMEDIATELY ─────────────────────────
  // This allows Aeroplane's health check to pass as soon as the container
  // starts, preventing the 20 s TCP/HTTP probe timeout.
  httpServer.listen(PORT, () => {
    logger.info(`🚀 Server running on port ${PORT}`);
    logger.info(`📡 Socket.IO server ready`);
    logger.info(`🎯 Production optimizations enabled`);

    // Log system resource usage on startup
    const memUsage = process.memoryUsage();
    logger.info(`💾 Initial memory: ${Math.round(memUsage.heapUsed / 1024 / 1024)}MB / ${Math.round(memUsage.heapTotal / 1024 / 1024)}MB`);
  });

  // ── STEP 2: Run migrations in the background ────────────────────────────
  // Everything else runs after the server is already listening, so the
  // deployment health probe succeeds within milliseconds.
  logger.info("🗂️ Background: running database migrations …");

  try {
    await runMigrations();
    migrationsComplete = true;
    logger.info("✅ Database migrations completed (background) ");
  } catch (error: unknown) {
    const props = getErrorProperties(error);
    logger.error("❌ Background migration failed:", {
      error: props.message,
      stack: props.stack,
    });
    // Abort the process — the server is listening but migrations are required.
    logger.error("🚫 Terminating process after migration failure");
    process.exit(1);
  }

  // ── STEP 3: Verify DB connection, start monitors & services ────────────
  const dbConnected = await testDatabaseConnection();

  if (!dbConnected) {
    logger.warn("⚠️ Server is running but database connection unavailable");
  }

  // Start connection monitoring for automatic reconnection
  startConnectionMonitoring();
  logger.info("🔄 Database connection monitoring started");

  // Initialize memory monitor
  memoryMonitor.checkNow();
  logger.info("🔍 Memory monitoring initialized");

  // Initialize contract configuration (tokens, etc.)
  try {
    const { initializeContract } = await import("./utils/contractInitializer");
    await initializeContract();

    // Start Tournament Event Listener
    const { TournamentEventListener } = await import("./services/TournamentEventListener");
    const tournamentListener = new TournamentEventListener();
    await tournamentListener.start();
    logger.info("🏆 Tournament Event Listener started");

    // Start Tournament Cron Service for Archiving
    const { TournamentCronService } = await import("./services/TournamentCronService");
    const tournamentCron = new TournamentCronService();
    tournamentCron.start();
    logger.info("🕒 Tournament Cron Service started");
  } catch (error: unknown) {
    const props = getErrorProperties(error);
    logger.error("❌ Contract/Tournament initialization failed (non-fatal):", {
      error: props.message,
      stack: props.stack,
    });
    // Don't crash on contract init failure — backend can still run
    // (though games won't work until contract is initialized)
  }
}

startServer();

// Graceful shutdown
process.on("SIGTERM", async () => {
  logger.info("SIGTERM signal received: closing HTTP server and database connections");

  // Stop matchmaking interval before closing connections
  shutdownMatchmaking();

  httpServer.close(async () => {
    logger.info("HTTP server closed");

    try {
      const { queryClient } = await import("./db");
      await queryClient.end({ timeout: 5 });
      logger.info("Database connections closed");
    } catch (error) {
      logger.error("Error closing database connections:", error);
    }

    process.exit(0);
  });
});

// Handle unhandled promise rejections
process.on("unhandledRejection", (reason: any, promise: Promise<any>) => {
  logger.error("Unhandled Promise Rejection detected:", {
    reason: reason?.message || reason,
    stack: reason?.stack,
    promise: promise.toString(),
  });

  // Log detailed error information for debugging
  if (reason instanceof Error) {
    logger.error("Error details:", {
      name: reason.name,
      message: reason.message,
      stack: reason.stack,
    });
  }
});

// Handle uncaught exceptions - LOG BUT DON'T CRASH
// This prevents the server from going down during gameplay
process.on("uncaughtException", async (error: Error) => {
  logger.error("⚠️ Uncaught Exception detected (non-fatal):", {
    name: error.name,
    message: error.message,
    stack: error.stack,
  });

  // Log the error but continue operating
  // Most uncaught exceptions are recoverable (e.g., database timeouts, query failures)
  // The alternative (crashing) causes worse UX than continuing with degraded state

  // Check if database is still healthy
  const { isDatabaseHealthy, checkDatabaseHealth } = await import("./db");
  const dbHealthy = await checkDatabaseHealth();

  if (!dbHealthy) {
    logger.error("⚠️ Database connection lost after uncaught exception - attempting to recover");
    // Database monitoring will attempt reconnection automatically
  } else {
    logger.info("✅ Database connection still healthy despite exception");
  }

  // Continue running - don't crash the server
  logger.warn("⚠️ Continuing server operation despite exception (gameplay preserved)");
});

export { io };
