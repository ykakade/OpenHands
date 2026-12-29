import { describe, expect, it } from "vitest";
import { normalizeChatAttachmentDirectory } from "#/utils/chat-attachment-directory";

describe("normalizeChatAttachmentDirectory", () => {
  it.each([
    ["", ""],
    ["  ", ""],
    [".", ""],
    ["artifacts/uploads", "artifacts/uploads"],
    [" ./artifacts//uploads/ ", "artifacts/uploads"],
    ["artifacts\\uploads", "artifacts/uploads"],
    [".uploads/My files", ".uploads/My files"],
    ["v1..v2", "v1..v2"],
  ])("normalizes %j to %j", (value, expected) => {
    expect(normalizeChatAttachmentDirectory(value)).toBe(expected);
  });

  it.each([
    "/etc",
    "\\\\server\\share",
    "C:\\uploads",
    "C:uploads",
    "~/uploads",
    "..",
    "artifacts/../../outside",
    "artifacts\\..\\..\\outside",
    "artifacts/.. /outside",
    "artifacts\nuploads",
  ])("rejects %j, which could leave the workspace", (value) => {
    expect(normalizeChatAttachmentDirectory(value)).toBeNull();
  });
});
