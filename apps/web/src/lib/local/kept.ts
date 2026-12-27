import type { AdminApp, EnvironmentHealth } from "@repo/schemas";

const PLAN_PREFIX = "neithly-studio.local-plan";
const HEALTH_PREFIX = "neithly-studio.local-health";

/**
 * The last health of Local in which its runs were read, kept in this browser: what the dashboard
 * shows, greyed, while the project on this machine is not started.
 */
export function lastLocalHealth(environmentId: string): EnvironmentHealth | null {
  try {
    const kept: EnvironmentHealth | null = JSON.parse(
      window.localStorage.getItem(`${HEALTH_PREFIX}.${environmentId}`) ?? "null",
    );
    return kept;
  } catch {
    return null;
  }
}

export function keepHealth(environmentId: string, health: EnvironmentHealth) {
  if (health.environment.state !== "up") {
    return;
  }
  try {
    window.localStorage.setItem(`${HEALTH_PREFIX}.${environmentId}`, JSON.stringify(health));
  } catch {
    // This browser keeps nothing: nothing to show greyed.
  }
}

/** A description an app of Local gave, at the address it answered at, and when. */
interface KeptPlan {
  url: string;
  app: AdminApp;
  at: string;
}

/** The descriptions this browser keeps, by deployment: read from its storage once, then here. */
const plans = new Map<string, KeptPlan | null>();

function storedPlan(deploymentId: string) {
  if (!plans.has(deploymentId)) {
    let kept: KeptPlan | null = null;
    try {
      kept = JSON.parse(window.localStorage.getItem(`${PLAN_PREFIX}.${deploymentId}`) ?? "null");
    } catch {
      // This browser keeps nothing, or something that is no description: none kept.
    }
    plans.set(deploymentId, kept);
  }
  return plans.get(deploymentId) ?? null;
}

/** The last description an app of Local gave, kept in this browser while it is at that address. */
export function keptPlan(deploymentId: string, url: string) {
  const kept = storedPlan(deploymentId);
  return Promise.resolve(kept?.url === url ? { plan: kept.app, readAt: new Date(kept.at) } : null);
}

export function keepPlan(deploymentId: string, url: string, app: AdminApp) {
  // Called once per read of the description: the reader keeps it only when it was read anew.
  const kept = { url, app, at: new Date().toISOString() };
  plans.set(deploymentId, kept);
  try {
    window.localStorage.setItem(`${PLAN_PREFIX}.${deploymentId}`, JSON.stringify(kept));
  } catch {
    // This browser keeps nothing: the plan is read again.
  }
  return Promise.resolve();
}

/** Forgets the descriptions held here, not those of the storage: for the tests. */
export const forgetPlans = () => plans.clear();
