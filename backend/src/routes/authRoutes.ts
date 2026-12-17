import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User, IUser } from '../models/User';
import { asyncHandler } from '../middleware/errorHandler';
import { requireAuth, signToken } from '../middleware/auth';
import { authRateLimiter } from '../middleware/rateLimiter';
import { env } from '../config/env';
import { UserRole } from '../types/shipment';

const router = Router();

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(4),
});

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters'),
  email: z.string().trim().email('Please provide a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  role: z.enum(['dispatcher', 'warehouse_operator', 'driver']).default('dispatcher'),
  warehouseIds: z.array(z.string()).optional(),
});

async function verifyWithSupabaseAuth(
  email: string,
  password: string
): Promise<{ name: string; email: string } | null> {
  if (!env.supabaseUrl || !env.supabasePublishableKey) return null;

  try {
    const res = await fetch(
      `${env.supabaseUrl.replace(/\/$/, '')}/auth/v1/token?grant_type=password`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: env.supabasePublishableKey,
        },
        body: JSON.stringify({ email: email.toLowerCase(), password }),
        signal: AbortSignal.timeout(5000),
      }
    );

    if (!res.ok) return null;
    const data = (await res.json()) as any;
    if (!data?.user?.email) return null;

    const fullName =
      data.user.user_metadata?.full_name ||
      data.user.user_metadata?.name ||
      email.split('@')[0];
    return { name: String(fullName), email: String(data.user.email).toLowerCase() };
  } catch {
    return null;
  }
}

function buildAuthResponse(user: IUser) {
  const payload = {
    userId: user._id.toString(),
    email: user.email,
    name: user.name,
    role: user.role,
    driverId: user.driverId,
    warehouseIds: user.warehouseIds || [],
  };
  return {
    token: signToken(payload),
    user: payload,
  };
}

router.post(
  '/login',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const normalizedEmail = email.toLowerCase();

    let user = await User.findOne({ email: normalizedEmail, active: true });
    let valid = user ? await bcrypt.compare(password, user.passwordHash) : false;

    // Fallback: if user exists in Supabase Auth, validate via Supabase and sync to PostgreSQL users
    if (!valid) {
      const supaUser = await verifyWithSupabaseAuth(normalizedEmail, password);
      if (supaUser) {
        const passwordHash = await bcrypt.hash(password, 10);
        const role: UserRole = user?.role || 'dispatcher';
        user = await User.upsertExternalUser({
          email: supaUser.email,
          passwordHash,
          name: user?.name || supaUser.name,
          role,
          driverId: user?.driverId,
        });
        valid = true;
      }
    }

    if (!user || !valid) {
      res.status(401).json({ success: false, error: 'Invalid email or password.' });
      return;
    }

    res.json({
      success: true,
      data: buildAuthResponse(user),
    });
  })
);

router.post(
  '/register',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const { name, email, password, role, warehouseIds } = registerSchema.parse(req.body);
    const normalizedEmail = email.toLowerCase();

    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      res.status(409).json({
        success: false,
        error: 'An account with this email already exists. Please sign in instead.',
      });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const driverId = role === 'driver' ? 'DRV-001' : undefined;
    const assignedWarehouses =
      role === 'warehouse_operator'
        ? warehouseIds && warehouseIds.length > 0
          ? warehouseIds
          : ['WH-BLR-01']
        : undefined;

    const user = await User.create({
      email: normalizedEmail,
      passwordHash,
      name,
      role,
      driverId,
      warehouseIds: assignedWarehouses,
      active: true,
    });

    res.status(201).json({
      success: true,
      data: buildAuthResponse(user),
    });
  })
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: { user: req.user },
    });
  })
);

export default router;
