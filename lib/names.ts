/** "Ana Reyes" -> "Ana"; an empty name gives the fallback. */
export function firstName(fullName: string | null | undefined, fallback = "there"): string {
  return (fullName ?? "").trim().split(/\s+/)[0] || fallback;
}
