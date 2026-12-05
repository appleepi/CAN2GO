/** A small note shown only in development when no Supabase project is configured (plan §10). */
export function BackendNote() {
  if (process.env.NODE_ENV !== "development") return null;
  return (
    <p data-testid="backend-note" className="mt-6 text-center text-sm text-muted">
      Development: backend not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local.
    </p>
  );
}
