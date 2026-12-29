/** Matches characters no supported filesystem path should carry. */
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/;

/**
 * Normalize the workspace-relative directory chat attachments are saved to.
 *
 * Returns the directory with `/` separators and no redundant segments, an
 * empty string for the workspace root, or `null` when the value could leave
 * the workspace: an absolute path, a home (`~`) or drive prefix, or any `..`.
 */
export function normalizeChatAttachmentDirectory(value: string): string | null {
  const trimmed = value.trim();
  if (
    /^([/\\~]|[a-zA-Z]:)/.test(trimmed) ||
    CONTROL_CHARACTER_PATTERN.test(trimmed)
  ) {
    return null;
  }

  // Both separators split, as in `getSafeUploadFileName`: the agent-server may
  // run on Windows, where `..\` climbs out of the workspace as `../` does.
  const segments = trimmed
    .split(/[\\/]+/)
    .filter((segment) => segment !== "" && segment !== ".");
  // Windows drops trailing dots and spaces from a segment, so `.. ` is `..`.
  if (segments.some((segment) => /^\.\.[. ]*$/.test(segment))) return null;

  return segments.join("/");
}
