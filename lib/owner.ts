/**
 * The one platform-owner account allowed into the admin control panel.
 *
 * This is deliberately stricter than the generic `is_admin` database flag:
 * being marked admin does not grant control-panel access. Access requires
 * signing in as the exact configured owner account.
 *
 * Set `PLATFORM_OWNER_USER_ID` in production for the strongest binding
 * (numeric users.id). If it is unset, `PLATFORM_OWNER_USERNAME` is used
 * (defaults to the original owner account, @admin_kola).
 */
export function isPlatformOwner(user: any | null | undefined): boolean {
  if (!user) return false;

  const ownerId = Number(process.env.PLATFORM_OWNER_USER_ID ?? "");
  if (Number.isInteger(ownerId) && ownerId > 0) {
    return Number(user.id) === ownerId;
  }

  const ownerUsername = (process.env.PLATFORM_OWNER_USERNAME || "admin_kola").trim().toLowerCase();
  return String(user.username ?? "").toLowerCase() === ownerUsername;
}
