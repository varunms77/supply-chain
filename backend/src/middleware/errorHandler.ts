import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

export type AsyncRouteHandler = (
  req: Request,
  res: Response,
  next: NextFunction
) => Promise<void>;

export function asyncHandler(fn: AsyncRouteHandler) {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function errorHandler(
  err: any,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      error: 'Validation failed',
      details: err.errors.map((e) => ({
        path: e.path.join('.'),
        message: e.message,
      })),
    });
    return;
  }

  if (err?.code === '23505') {
    res.status(409).json({
      success: false,
      error: 'Duplicate record conflict',
      details: err.detail || err.constraint,
    });
    return;
  }

  const statusCode = err?.statusCode || 500;
  const message = err?.message || 'Internal server error';

  if (statusCode >= 500) {
    console.error('[API Error]', err);
  }

  res.status(statusCode).json({
    success: false,
    error: message,
  });
}
