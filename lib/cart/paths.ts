/** Where checkout lives, and the sign-in link that comes back to it (§5.3). */
export const CHECKOUT_PATH = "/checkout";
export const SIGN_IN_FOR_CHECKOUT = `/login?next=${encodeURIComponent(CHECKOUT_PATH)}`;
