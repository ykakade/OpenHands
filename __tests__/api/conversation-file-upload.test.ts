import { beforeEach, describe, expect, it, vi } from "vitest";
import { RemoteWorkspace } from "@openhands/typescript-client/workspace/remote-workspace";
import {
  __resetActiveStoreForTests,
  setActiveSelection,
  setRegisteredBackends,
} from "#/api/backend-registry/active-store";
import type { Backend } from "#/api/backend-registry/types";
import { uploadFilesToConversation } from "#/api/conversation-file-upload.api";
import { clearAgentServerHomeDirCache } from "#/api/agent-server-home";
import SettingsService from "#/api/settings-service/settings-service.api";

const fileUploadMock = vi.fn();
const getHomeMock = vi.fn();
const getConversationMock = vi.fn();
const getSettingsMock = vi.fn();

vi.mock("@openhands/typescript-client/workspace/remote-workspace", () => ({
  RemoteWorkspace: vi.fn(function RemoteWorkspaceMock() {
    return { fileUpload: fileUploadMock };
  }),
}));

vi.mock("@openhands/typescript-client/clients", () => ({
  ConversationClient: vi.fn(function ConversationClientMock() {
    return { getConversation: getConversationMock };
  }),
  FileClient: vi.fn(function FileClientMock() {
    return { getHome: getHomeMock };
  }),
  SettingsClient: vi.fn(function SettingsClientMock() {
    return { getSettings: getSettingsMock };
  }),
}));

const localBackend: Backend = {
  id: "local-1",
  name: "Local",
  host: "http://127.0.0.1:18000",
  apiKey: "local-key",
  kind: "local",
};

/** Settings as the local agent-server returns them. */
function storeAttachmentDirectory(directory?: string) {
  getSettingsMock.mockResolvedValue({
    agent_settings: {},
    conversation_settings: {},
    llm_api_key_is_set: false,
    misc_settings: {
      app_preferences: { chat_attachment_directory: directory },
    },
  });
}

const batchGetCloudConversations = vi.fn();

vi.mock("#/api/cloud/conversation-service.api", () => ({
  batchGetCloudConversations: (...args: unknown[]) =>
    batchGetCloudConversations(...args),
}));

const cloudBackend: Backend = {
  id: "cloud-1",
  name: "Cloud",
  host: "https://app.all-hands.dev",
  apiKey: "cloud-token",
  kind: "cloud",
};

function makeFile(name: string) {
  return new File(["content"], name, { type: "text/plain" });
}

describe("uploadFilesToConversation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    __resetActiveStoreForTests();
    clearAgentServerHomeDirCache();
    fileUploadMock.mockResolvedValue(undefined);
    batchGetCloudConversations.mockReset();
    SettingsService.invalidateCache();
    getSettingsMock.mockReset();
    storeAttachmentDirectory(undefined);
    getHomeMock.mockReset();
    getHomeMock.mockResolvedValue({ home: "/Users/test" });
    getConversationMock.mockResolvedValue({workspace: {working_dir: "workspace/project"}});
  });

  it("stops before uploading if the organization changes during runtime lookup", async () => {
    setRegisteredBackends([cloudBackend]);
    setActiveSelection({ backendId: cloudBackend.id, orgId: "original" });
    batchGetCloudConversations.mockImplementation(async () => {
      setActiveSelection({ backendId: cloudBackend.id, orgId: "other" });
      return [
        {
          id: "conv-1",
          conversation_url:
            "https://runtime.example.test/api/conversations/conv-1",
          session_api_key: "fixture",
          workspace: { working_dir: "/workspace" },
        },
      ];
    });
    await expect(
      uploadFilesToConversation("conv-1", [makeFile("notes.txt")]),
    ).rejects.toThrow("CONVERSATION$START_ENVIRONMENT_CHANGED");
    expect(fileUploadMock).not.toHaveBeenCalled();
  });

  it("does not upload after an environment switch while resolving the upload path", async () => {
    setRegisteredBackends([cloudBackend]);
    setActiveSelection({ backendId: cloudBackend.id, orgId: "original" });
    batchGetCloudConversations.mockResolvedValue([
      {
        id: "conv-1",
        conversation_url:
          "https://runtime.example.test/api/conversations/conv-1",
        session_api_key: "fixture",
        workspace: { working_dir: "workspace/project" },
      },
    ]);
    getHomeMock.mockImplementation(async () => {
      setActiveSelection({ backendId: cloudBackend.id, orgId: "other" });
      return { home: "/home/test" };
    });
    const result = await uploadFilesToConversation("conv-1", [
      makeFile("notes.txt"),
    ]);
    expect(fileUploadMock).not.toHaveBeenCalled();
    expect(result.skipped_files).toEqual([
      { name: "notes.txt", reason: "CONVERSATION$START_ENVIRONMENT_CHANGED" },
    ]);
  });

  // @spec WUP-001 — Default-fallback relative working dirs are resolved
  // against /api/file/home, not the filesystem root.
  it("uploads local conversations under the agent-server home dir when working dir is relative", async () => {
    setRegisteredBackends([
      {
        id: "local-1",
        name: "Local",
        host: "http://127.0.0.1:18000",
        apiKey: "local-key",
        kind: "local",
      },
    ]);
    setActiveSelection({ backendId: "local-1" });

    const result = await uploadFilesToConversation("conv-1", [
      makeFile("a.txt"),
    ]);

    expect(fileUploadMock).toHaveBeenCalledWith(
      expect.objectContaining({ name: "a.txt" }),
      "/Users/test/workspace/project/a.txt",
    );
    expect(result.uploaded_files).toEqual(["a.txt"]);
    expect(batchGetCloudConversations).not.toHaveBeenCalled();
    expect(getHomeMock).toHaveBeenCalled();
  });

  // @spec WUP-001 — Absolute working dirs (e.g. the conversation's own
  // `workspace.working_dir`) pass through without a /api/file/home round-trip.
  it("respects an absolute conversation working_dir verbatim", async () => {
    setRegisteredBackends([
      {
        id: "local-1",
        name: "Local",
        host: "http://127.0.0.1:18000",
        apiKey: "local-key",
        kind: "local",
      },
    ]);
    setActiveSelection({ backendId: "local-1" });

    const result = await uploadFilesToConversation(
      "conv-1",
      [makeFile("notes.md")],
      {
        id: "conv-1",
        workspace: { working_dir: "/Users/test/projects/foo" },
      } as never,
    );

    expect(fileUploadMock).toHaveBeenCalledWith(
      expect.objectContaining({ name: "notes.md" }),
      "/Users/test/projects/foo/notes.md",
    );
    expect(result.uploaded_files).toEqual(["notes.md"]);
    expect(getHomeMock).not.toHaveBeenCalled();
  });

  it("uploads cloud conversations against the provisioned runtime URL", async () => {
    getConversationMock.mockResolvedValue({workspace: {working_dir: "/workspace/project"}});
    setRegisteredBackends([cloudBackend]);
    setActiveSelection({ backendId: cloudBackend.id });
    batchGetCloudConversations.mockResolvedValue([
      {
        id: "1717df59-63ee-43bf-b32a-83428d3efdc8",
        conversation_url:
          "http://runtime.example.dev/api/conversations/1717df59-63ee-43bf-b32a-83428d3efdc8",
        session_api_key: "runtime-session-key",
        workspace: { working_dir: "/workspace/project" },
      },
    ]);

    const conversationId = "1717df59-63ee-43bf-b32a-83428d3efdc8";
    const result = await uploadFilesToConversation(conversationId, [
      makeFile("notes.md"),
    ]);

    expect(batchGetCloudConversations).toHaveBeenCalledWith([conversationId]);
    expect(RemoteWorkspace).toHaveBeenCalledWith(
      expect.objectContaining({
        host: "http://runtime.example.dev",
        apiKey: "runtime-session-key",
      }),
    );
    expect(fileUploadMock).toHaveBeenCalledWith(
      expect.objectContaining({ name: "notes.md" }),
      "/workspace/project/notes.md",
    );
    expect(result.uploaded_files).toEqual(["notes.md"]);
  });

  it("uses the runtime workspace when cloud app metadata omits it", async () => {
    setRegisteredBackends([cloudBackend]);
    setActiveSelection({ backendId: cloudBackend.id });
    const id = "1717df5963ee43bfb32a83428d3efdc8";
    batchGetCloudConversations.mockResolvedValue([{
      id, conversation_url: `https://runtime.example.test/api/conversations/${id}`,
      session_api_key: "fixture",
    }]);
    getConversationMock.mockResolvedValue({workspace: {working_dir: "/workspace/project/actual"}});
    await uploadFilesToConversation(id, [makeFile("notes.txt")]);
    expect(fileUploadMock).toHaveBeenCalledWith(
      expect.objectContaining({name: "notes.txt"}), "/workspace/project/actual/notes.txt",
    );
  });

  it("uploads using only the basename of user-provided file names", async () => {
    const result = await uploadFilesToConversation("conv-1", [
      makeFile("../../evil.txt"),
    ]);

    expect(fileUploadMock).toHaveBeenCalledWith(
      expect.objectContaining({ name: "../../evil.txt" }),
      "/Users/test/workspace/project/evil.txt",
    );
    expect(result).toEqual({
      uploaded_files: ["evil.txt"],
      skipped_files: [],
    });
  });

  it("uses the conversation session key and reports per-file failures", async () => {
    fileUploadMock
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("too large"));

    const result = await uploadFilesToConversation(
      "conv-1",
      [makeFile("ok.txt"), makeFile("bad.txt")],
      { id: "conv-1", session_api_key: "session-key" } as never,
    );

    expect(RemoteWorkspace).toHaveBeenCalledWith(
      expect.objectContaining({ apiKey: "session-key" }),
    );
    expect(result).toEqual({
      uploaded_files: ["ok.txt"],
      skipped_files: [{ name: "bad.txt", reason: "too large" }],
    });
  });

  it("uploads files in bounded batches", async () => {
    let activeUploads = 0;
    let maxActiveUploads = 0;
    fileUploadMock.mockImplementation(async () => {
      activeUploads += 1;
      maxActiveUploads = Math.max(maxActiveUploads, activeUploads);
      await Promise.resolve();
      activeUploads -= 1;
    });

    const files = Array.from({ length: 7 }, (_, index) =>
      makeFile(`file-${String(index)}.txt`),
    );

    const result = await uploadFilesToConversation("conv-1", files);

    expect(fileUploadMock).toHaveBeenCalledTimes(7);
    expect(maxActiveUploads).toBe(5);
    expect(result.uploaded_files).toEqual(files.map((file) => file.name));
    expect(result.skipped_files).toEqual([]);
  });

  describe("with a configured attachment directory", () => {
    const conversation = {
      id: "conv-1",
      workspace: { working_dir: "/projects/my-repo" },
    } as never;

    beforeEach(() => {
      setRegisteredBackends([localBackend, cloudBackend]);
      setActiveSelection({ backendId: localBackend.id });
      storeAttachmentDirectory("artifacts/uploads");
    });

    it("saves the file there and reports its path relative to the workspace", async () => {
      const result = await uploadFilesToConversation(
        "conv-1",
        [makeFile("../requirements.md")],
        conversation,
      );

      expect(fileUploadMock).toHaveBeenCalledWith(
        expect.anything(),
        "/projects/my-repo/artifacts/uploads/requirements.md",
      );
      expect(result).toEqual({
        uploaded_files: ["artifacts/uploads/requirements.md"],
        skipped_files: [],
      });
    });

    it("resolves it under the agent-server home when the working dir is relative", async () => {
      await uploadFilesToConversation("conv-1", [makeFile("a.txt")]);

      expect(fileUploadMock).toHaveBeenCalledWith(
        expect.anything(),
        "/Users/test/workspace/project/artifacts/uploads/a.txt",
      );
    });

    it("keeps files in the workspace when the stored value points outside it", async () => {
      storeAttachmentDirectory("../../outside");

      const result = await uploadFilesToConversation(
        "conv-1",
        [makeFile("a.txt")],
        conversation,
      );

      expect(fileUploadMock).toHaveBeenCalledWith(
        expect.anything(),
        "/projects/my-repo/a.txt",
      );
      expect(result.uploaded_files).toEqual(["a.txt"]);
    });

    it("skips the files instead of using the workspace root when settings cannot be read", async () => {
      getSettingsMock.mockRejectedValue(new Error("settings unavailable"));

      const result = await uploadFilesToConversation(
        "conv-1",
        [makeFile("a.txt"), makeFile("b.txt")],
        conversation,
      );

      expect(fileUploadMock).not.toHaveBeenCalled();
      expect(result).toEqual({
        uploaded_files: [],
        skipped_files: [
          { name: "a.txt", reason: "settings unavailable" },
          { name: "b.txt", reason: "settings unavailable" },
        ],
      });
    });

    it("does not upload when the backend changes while settings load", async () => {
      getSettingsMock.mockImplementation(async () => {
        setActiveSelection({ backendId: cloudBackend.id });
        return { agent_settings: {}, conversation_settings: {} };
      });

      await expect(
        uploadFilesToConversation("conv-1", [makeFile("a.txt")], conversation),
      ).rejects.toThrow("CONVERSATION$START_ENVIRONMENT_CHANGED");
      expect(fileUploadMock).not.toHaveBeenCalled();
    });
  });
});
