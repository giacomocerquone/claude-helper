import {
  differenceInDays,
  differenceInHours,
  differenceInMinutes,
  format,
} from "date-fns";
import { USAGE_API_URL } from "./paths.js";
import type { KeychainCredentials } from "./keychain.js";
import { getAccessToken } from "./token.js";

export interface UsageWindow {
  utilization: number | null;
  resets_at: string;
  limit_dollars?: number | null;
  used_dollars?: number | null;
  remaining_dollars?: number | null;
}

export interface UsageResponse {
  five_hour: UsageWindow;
  seven_day: UsageWindow;
  limits?: Array<{
    kind: string;
    percent: number;
    resets_at: string;
    is_active: boolean;
  }>;
}

export class UsageApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "UsageApiError";
  }
}

export async function fetchUsage(credentials: KeychainCredentials): Promise<UsageResponse> {
  const token = getAccessToken(credentials);
  const response = await fetch(USAGE_API_URL, {
    headers: {
      Authorization: `Bearer ${token}`,
      "anthropic-beta": "oauth-2025-04-20",
    },
  });

  if (response.status === 401 || response.status === 403) {
    throw new UsageApiError("OAuth token expired or revoked", response.status);
  }

  if (!response.ok) {
    throw new UsageApiError(`Usage API error: ${response.status} ${response.statusText}`, response.status);
  }

  return (await response.json()) as UsageResponse;
}

function formatResetAtLong(resetsAt: string): string {
  return format(new Date(resetsAt), "EEEE, MMM d 'at' h:mm a");
}

export function formatResetsIn(resetsAt: string): string {
  const reset = new Date(resetsAt);
  const now = new Date();
  const long = ` (${formatResetAtLong(resetsAt)})`;

  if (reset.getTime() <= now.getTime()) return `soon${long}`;

  const days = differenceInDays(reset, now);
  if (days >= 1) return `in ${days}d${long}`;

  const hours = differenceInHours(reset, now);
  if (hours >= 1) return `in ${hours}h${long}`;

  const minutes = differenceInMinutes(reset, now);
  if (minutes >= 1) return `in ${minutes}m${long}`;

  return `soon${long}`;
}

export function formatUsageWindow(label: string, window: UsageWindow): string {
  const util =
    window.utilization != null ? `${Math.round(window.utilization)}% used` : "usage n/a";
  return `${label}: ${util}, resets ${formatResetsIn(window.resets_at)}`;
}
