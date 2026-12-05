/**
 * The current privacy notice version (RA 10173, plan §5.9, §12).
 *
 * Registration stores it with the consent time (customers.privacy_notice_version).
 * Bump it whenever the text of /privacy changes. It stays here, next to the
 * text it versions, rather than in the settings table (D-28): an admin could
 * change a setting without changing the notice. The privacy contact is a
 * setting (settings.privacy_contact).
 */
export const PRIVACY_NOTICE_VERSION = "v1";
