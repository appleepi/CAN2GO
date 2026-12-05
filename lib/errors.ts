/**
 * Turns database errors into plain-English messages for forms (§8.1, §11).
 *
 * The SQL functions raise stable keys as the error message, sometimes with a
 * detail after a colon (e.g. "DISH_UNAVAILABLE:<dish id>"). The Server Action
 * maps the key to a message here; raw database errors are never shown.
 */

type ErrorLike = { code?: string | null; message?: string | null } | null | undefined;

export const GENERIC_ERROR = "Something went wrong. Please try again.";

/** Shown when a Server Action runs without a configured Supabase project. */
export const BACKEND_UNAVAILABLE = "Accounts aren't available yet: the canteen's online system isn't set up.";

const BY_KEY: Record<string, string> = {
  // accounts (Phase 1)
  LAST_ADMIN: "This is the last active admin. Make another account an admin first.",
  ADMIN_ONLY: "Only the owner (admin) can do that.",
  STAFF_ONLY: "Sign in with a staff account to do that.",
  NOT_SIGNED_IN: "Your session has ended. Sign in again.",
  PRIVACY_CONSENT_REQUIRED: "Tick the box to agree to the privacy notice.",
  FULL_NAME_REQUIRED: "Enter your full name.",
  INVALID_MOBILE: "Enter a Philippine mobile number, like 0917 000 0000, or leave it blank.",
  INVALID_STUDENT_NO: "Enter your student number as it appears on your ID, or leave it blank.",
  USER_NOT_FOUND: "That account no longer exists.",
  CUSTOMER_NOT_FOUND: "That customer no longer exists.",
  NOTE_TOO_LONG: "Keep the note under 1,000 characters.",
  PROTECTED_COLUMN: "You don't have permission to change that.",
  // final review fixes (D-100)
  ACCOUNT_DELETED: "This account's details were deleted at your request, so they can't be changed. Ask the canteen if this is a mistake.",
  ACCOUNT_INACTIVE: "This account is switched off, so nothing can be changed. Ask the canteen if this is a mistake.",
  // menu and settings (Phase 2)
  DISH_NOT_FOUND: "That dish no longer exists. Reload the page.",
  CATEGORY_NOT_FOUND: "That category no longer exists. Reload the page.",
  INVALID_DISH_NAME: "Enter the dish name, up to 60 characters.",
  DESCRIPTION_TOO_LONG: "Keep the description to 160 characters.",
  INVALID_PRICE: "Enter a price from ₱0.01 to ₱9,999.99, like 75 or 75.50.",
  INVALID_PHOTO: "The photo didn't upload properly. Choose it again.",
  INVALID_SORT_ORDER: "Use a whole number from 0 to 9,999 for the order.",
  INVALID_SERVINGS: "Enter servings from 0 to 9,999, or leave it empty.",
  INVALID_AVAILABILITY: "Something went wrong. Please try again.",
  INVALID_CATEGORY_NAME: "Enter the category name, up to 40 characters.",
  INVALID_ICON: "Choose a glyph for the category.",
  INVALID_HOURS: "Closing time must be after opening time.",
  INVALID_SETTING: "One of the values is out of range. Check the fields and try again.",
  PAUSE_MESSAGE_TOO_LONG: "Keep the message to 120 characters.",
  DISH_NAME_TAKEN: "Another dish already has that name (it may be hidden). Edit that dish instead.",
  CATEGORY_NAME_TAKEN: "There is already a category with that name.",
};

/** Shown when a staff menu or settings action runs without a configured Supabase project. */
export const SYSTEM_NOT_SET_UP = "The canteen's online system isn't set up yet, so nothing was saved.";

const BY_CODE: Record<string, string> = {
  "42501": "You don't have permission to do that.",
};

/** The stable key of a database error ("DISH_UNAVAILABLE:12" -> "DISH_UNAVAILABLE"), or null. */
export function errorKey(error: ErrorLike): string | null {
  const message = error?.message ?? "";
  const key = message.split(":")[0].trim();
  return /^[A-Z][A-Z0-9_]+$/.test(key) ? key : null;
}

export function friendlyDbError(error: ErrorLike): string {
  if (!error) return GENERIC_ERROR;
  const key = errorKey(error);
  if (key && BY_KEY[key]) return BY_KEY[key];
  if (error.code && BY_CODE[error.code]) return BY_CODE[error.code];
  return GENERIC_ERROR;
}
