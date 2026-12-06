"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Skeleton } from "@/components/ui/skeleton";

interface AuthGuardProps {
  children: React.ReactNode;
  /** What shows while the session is checked; the legacy shell's skeleton when not given. The new
   *  look's shell passes its own outline (`NextShellSkeleton`), so it never paints the old shape. */
  fallback?: React.ReactNode;
}

/**
 * Client-side authentication guard and loading state handler.
 *
 * The middleware handles primary auth enforcement (redirecting unauth users
 * to /login). This component is the client-side safety net that:
 * 1. Shows the full-page skeleton while checking session
 * 2. Handles edge cases where middleware might not catch (e.g., session expires mid-use)
 * 3. Subscribes to auth state changes for real-time session monitoring
 */
export function AuthGuard({ children, fallback }: AuthGuardProps) {
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();

    async function checkSession() {
      const { data: { session } } = await supabase.auth.getSession();

      if (!session) {
        // Edge case: middleware should have caught this, but handle gracefully
        router.replace("/login");
        return;
      }

      setIsLoading(false);
    }

    checkSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (event === "SIGNED_OUT" || !session) {
          // WR-04: single owner of the post-logout redirect. Go to /login
          // (consistent with checkSession's no-session path and the
          // middleware's unauth redirect) rather than "/", so the explicit
          // sign-out handler in the Sidebar can simply call signOut() and let
          // this fire the one authoritative navigation.
          router.replace("/login");
        }
      }
    );

    return () => subscription.unsubscribe();
  }, [router]);

  if (isLoading) {
    return fallback ?? <AppShellSkeleton />;
  }

  return <>{children}</>;
}

/**
 * Skeleton layout matching the app shell structure.
 * Shows while auth is being verified.
 */
function AppShellSkeleton() {
  return (
    <div className="flex h-screen bg-background">
      {/* Sidebar skeleton - hidden on mobile */}
      <div className="hidden w-[248px] shrink-0 flex-col border-r border-white/[0.06] bg-background-elevated p-4 md:flex">
        <Skeleton className="mb-6 h-6 w-6" />
        <div className="mt-6 space-y-2">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-10 w-full" />
        </div>
        <div className="mt-4 space-y-2">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-10 w-full" />
        </div>
        <div className="mt-4">
          <Skeleton className="h-10 w-full" />
        </div>
        <div className="flex-1" />
        <div className="space-y-2">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
        </div>
        <Skeleton className="mx-auto mt-2 h-3 w-16" />
      </div>
      {/* Main content skeleton */}
      <div className="flex-1 p-6">
        <div className="flex items-center justify-between">
          <Skeleton className="h-8 w-32" />
          <div className="flex gap-2">
            <Skeleton className="h-8 w-28 rounded-full" />
            <Skeleton className="h-8 w-28 rounded-full" />
          </div>
        </div>
        <Skeleton className="mt-4 h-[calc(100%-56px)] w-full rounded-lg" />
      </div>
    </div>
  );
}
