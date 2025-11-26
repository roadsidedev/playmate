/**
 * @fileoverview API Key authentication middleware
 * @module apiKeyAuth
 *
 * Provides API key authentication for sensitive endpoints
 */

import { Request, Response, NextFunction } from "express";
import { createLogger } from "../utils/logger";

const logger = createLogger("ApiKeyAuth");

/**
 * Middleware to require API key for sensitive endpoints
 *
 * API key should be provided in:
 * - Header: x-api-key
 * - Query parameter: api_key (for testing only)
 *
 * Set API_KEY environment variable to enable API key authentication
 * If API_KEY is not set, the middleware will allow all requests (development mode)
 */
export function requireApiKey(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const API_KEY = process.env.API_KEY;

  // If no API key is configured, allow all requests (development mode)
  if (!API_KEY) {
    logger.warn(
      "API_KEY not configured - authentication disabled (development mode only!)",
    );
    next();
    return;
  }

  // Get API key from header or query parameter
  const providedKey =
    (req.headers["x-api-key"] as string) || (req.query.api_key as string);

  if (!providedKey) {
    logger.warn("API key missing", {
      path: req.path,
      ip: req.ip,
    });

    res.status(401).json({
      success: false,
      error: {
        message: "API key required",
        code: "UNAUTHORIZED",
      },
      timestamp: Date.now(),
    });
    return;
  }

  if (providedKey !== API_KEY) {
    logger.warn("Invalid API key attempt", {
      path: req.path,
      ip: req.ip,
      providedKeyPrefix: providedKey.substring(0, 8) + "...",
    });

    res.status(401).json({
      success: false,
      error: {
        message: "Invalid API key",
        code: "UNAUTHORIZED",
      },
      timestamp: Date.now(),
    });
    return;
  }

  // Valid API key
  logger.debug("API key authenticated", {
    path: req.path,
  });

  next();
}

/**
 * Optional API key middleware - authenticates if key is provided, but doesn't require it
 */
export function optionalApiKey(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const API_KEY = process.env.API_KEY;

  // If no API key is configured, skip authentication
  if (!API_KEY) {
    next();
    return;
  }

  const providedKey =
    (req.headers["x-api-key"] as string) || (req.query.api_key as string);

  // If no key provided, continue without authentication
  if (!providedKey) {
    next();
    return;
  }

  // If key provided, validate it
  if (providedKey !== API_KEY) {
    logger.warn("Invalid API key attempt (optional)", {
      path: req.path,
      ip: req.ip,
    });

    res.status(401).json({
      success: false,
      error: {
        message: "Invalid API key",
        code: "UNAUTHORIZED",
      },
      timestamp: Date.now(),
    });
    return;
  }

  next();
}
