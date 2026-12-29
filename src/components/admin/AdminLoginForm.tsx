"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Eye, EyeOff, Loader2, Lock } from "lucide-react";
import Logo from "@/components/logo";

interface Props {
  configured: boolean;
  usernameRequired: boolean;
  nextPath: string;
}

export default function AdminLoginForm({ configured, usernameRequired, nextPath }: Props) {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!configured) return;
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ username, password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(typeof data.error === "string" ? data.error : "Sign-in failed.");
        return;
      }
      const target = nextPath.startsWith("/admin/") ? nextPath : "/admin/analytics";
      router.replace(target);
      router.refresh();
    } catch {
      setError("Could not reach the authentication server.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#fafafa] px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-line bg-white p-6 shadow-soft sm:p-8">
        <div className="mb-6 flex items-center justify-between gap-3">
          <Link href="/" className="inline-flex items-center text-lg font-bold tracking-tight">
            <Logo />
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-neutral-50 px-3 py-1 text-[11px] font-semibold text-neutral-700">
            <Lock size={12} /> Admin only
          </span>
        </div>

        <h1 className="text-xl font-semibold tracking-tight text-neutral-950">Private analytics sign in</h1>
        <p className="mt-1.5 text-sm text-neutral-500">
          Enter administrator credentials to view PENCode traffic, link, QR, and barcode analytics.
        </p>

        {!configured && (
          <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-800">
            <strong>Admin access is not configured.</strong> Set{" "}
            <code className="font-mono font-semibold">ADMIN_PASSWORD</code> in your environment variables (and optionally{" "}
            <code className="font-mono font-semibold">ADMIN_USERNAME</code> and{" "}
            <code className="font-mono font-semibold">ADMIN_SESSION_SECRET</code>) before signing in.
          </div>
        )}

        {error && (
          <div className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          {usernameRequired && (
            <div>
              <label htmlFor="admin-username" className="mb-1.5 block text-xs font-semibold text-neutral-700">
                Administrator username
              </label>
              <input
                id="admin-username"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                disabled={!configured || submitting}
                className="w-full rounded-xl border border-line bg-neutral-50 px-4 py-3 text-base outline-none focus:border-neutral-500 focus:bg-white sm:text-sm"
              />
            </div>
          )}

          <div>
            <label htmlFor="admin-password" className="mb-1.5 block text-xs font-semibold text-neutral-700">
              Administrator password
            </label>
            <div className="flex items-center overflow-hidden rounded-xl border border-line bg-neutral-50 focus-within:border-neutral-500 focus-within:bg-white">
              <input
                id="admin-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                disabled={!configured || submitting}
                className="min-w-0 flex-1 bg-transparent px-4 py-3 text-base outline-none sm:text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="px-3.5 py-3 text-neutral-500 hover:text-neutral-900"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={!configured || submitting}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-ink px-4 py-3 text-sm font-semibold text-white hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting && <Loader2 size={16} className="animate-spin" />}
            {submitting ? "Signing in..." : "Sign in to analytics"}
          </button>
        </form>

        <div className="mt-6 border-t border-line pt-4 text-center">
          <Link href="/" className="text-xs font-medium text-neutral-500 hover:text-neutral-900">
            Return to public workspace
          </Link>
        </div>
      </div>
    </main>
  );
}
