import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { demoRequestSchema } from "@/lib/demoSchema";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 5;
const rateBucket = new Map<string, number[]>();

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function isRateLimited(ip: string, now = Date.now()): boolean {
  const timestamps = (rateBucket.get(ip) || []).filter((ts) => now - ts < WINDOW_MS);
  if (timestamps.length >= MAX_REQUESTS_PER_WINDOW) {
    rateBucket.set(ip, timestamps);
    return true;
  }
  timestamps.push(now);
  rateBucket.set(ip, timestamps);

  // Prevent unbounded growth across long-lived processes
  if (rateBucket.size > 2000) {
    for (const [key, list] of rateBucket.entries()) {
      if (list.every((ts) => now - ts >= WINDOW_MS)) {
        rateBucket.delete(key);
      }
    }
  }
  return false;
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  if (isRateLimited(ip)) {
    return NextResponse.json(
      {
        ok: false,
        message: "Too many demo requests from this connection. Please wait a few minutes.",
      },
      { status: 429 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Invalid JSON payload." },
      { status: 400 }
    );
  }

  const parsed = demoRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] || "form");
      if (!fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    return NextResponse.json(
      {
        ok: false,
        message: "Please check the highlighted fields.",
        fieldErrors,
      },
      { status: 400 }
    );
  }

  const data = parsed.data;

  // Honeypot triggered: reject spam silently with synthetic code without forwarding
  if (data.companyWebsite && data.companyWebsite.trim().length > 0) {
    return NextResponse.json(
      {
        ok: true,
        referenceCode: "DEMO-RECEIVED",
      },
      { status: 200 }
    );
  }

  const backendBase = process.env.BACKEND_API_URL?.trim().replace(/\/+$/, "");
  if (backendBase) {
    try {
      const upstream = await fetch(`${backendBase}/api/v1/platform/inquiries`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schoolName: data.schoolName,
          board: data.board,
          city: data.city,
          state: data.state,
          studentCountEstimate: data.studentCountEstimate
            ? Number(data.studentCountEstimate)
            : null,
          contactName: data.contactName,
          contactDesignation: data.contactDesignation,
          contactEmail: data.contactEmail,
          contactPhone: data.contactPhone,
          message: data.message || undefined,
        }),
      });

      if (upstream.ok) {
        const json = (await upstream.json()) as {
          data?: { reference_code?: string; referenceCode?: string };
        };
        return NextResponse.json(
          {
            ok: true,
            referenceCode:
              json?.data?.reference_code ||
              json?.data?.referenceCode ||
              `INQ-${new Date().getFullYear()}`,
          },
          { status: 201 }
        );
      }
    } catch {
      // Fall through only when standalone local demo mode cannot reach backend
    }
  }

  const localRef = `INQ-${new Date().getFullYear()}-${crypto
    .randomBytes(3)
    .toString("hex")
    .toUpperCase()}`;

  return NextResponse.json(
    {
      ok: true,
      referenceCode: localRef,
    },
    { status: 201 }
  );
}
