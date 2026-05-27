import { describe, it, expect, beforeEach, vi } from "vitest";
import { SlackPlugin } from "./plugin.js";

// ── Mock @slack/web-api ──────────────────────────────────────────────

const mockPostMessage = vi.fn();
const mockChatUpdate = vi.fn();
const mockChatDelete = vi.fn();
const mockChatScheduleMessage = vi.fn();
const mockChatDeleteScheduledMessage = vi.fn();
const mockReactionsAdd = vi.fn();
const mockReactionsRemove = vi.fn();
const mockConversationsList = vi.fn();
const mockConversationsHistory = vi.fn();
const mockConversationsCreate = vi.fn();
const mockConversationsArchive = vi.fn();
const mockConversationsUnarchive = vi.fn();
const mockConversationsInvite = vi.fn();
const mockConversationsKick = vi.fn();
const mockConversationsSetTopic = vi.fn();
const mockConversationsInfo = vi.fn();
const mockConversationsOpen = vi.fn();
const mockPinsAdd = vi.fn();
const mockPinsRemove = vi.fn();
const mockFilesUploadV2 = vi.fn();
const mockFilesDelete = vi.fn();
const mockUsersLookupByEmail = vi.fn();

vi.mock("@slack/web-api", () => ({
  WebClient: vi.fn().mockImplementation(() => ({
    chat: {
      postMessage: mockPostMessage,
      update: mockChatUpdate,
      delete: mockChatDelete,
      scheduleMessage: mockChatScheduleMessage,
      deleteScheduledMessage: mockChatDeleteScheduledMessage,
    },
    reactions: {
      add: mockReactionsAdd,
      remove: mockReactionsRemove,
    },
    conversations: {
      list: mockConversationsList,
      history: mockConversationsHistory,
      create: mockConversationsCreate,
      archive: mockConversationsArchive,
      unarchive: mockConversationsUnarchive,
      invite: mockConversationsInvite,
      kick: mockConversationsKick,
      setTopic: mockConversationsSetTopic,
      info: mockConversationsInfo,
      open: mockConversationsOpen,
    },
    pins: {
      add: mockPinsAdd,
      remove: mockPinsRemove,
    },
    files: {
      uploadV2: mockFilesUploadV2,
      delete: mockFilesDelete,
    },
    users: {
      lookupByEmail: mockUsersLookupByEmail,
    },
  })),
}));

describe("SlackPlugin", () => {
  let plugin: SlackPlugin;

  beforeEach(() => {
    vi.clearAllMocks();
    plugin = new SlackPlugin();
  });

  // ── initialize ───────────────────────────────────────────────────

  describe("initialize", () => {
    it("initializes with a credentials token", async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test-token" } });
      // Should not throw — plugin is ready
      expect(plugin.name).toBe("slack");
      expect(plugin.version).toBe("0.1.0");
    });

    it("initializes with SLACK_TOKEN env var", async () => {
      const original = process.env.SLACK_TOKEN;
      process.env.SLACK_TOKEN = "xoxb-env-token";
      try {
        await plugin.initialize({});
      } finally {
        if (original === undefined) {
          delete process.env.SLACK_TOKEN;
        } else {
          process.env.SLACK_TOKEN = original;
        }
      }
    });

    it("throws when no token is available", async () => {
      const original = process.env.SLACK_TOKEN;
      delete process.env.SLACK_TOKEN;
      try {
        await expect(plugin.initialize({})).rejects.toThrow("Slack token is required");
      } finally {
        if (original !== undefined) {
          process.env.SLACK_TOKEN = original;
        }
      }
    });
  });

  // ── execute: send-message ────────────────────────────────────────

  describe("send-message", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("posts a message and returns ts and channel", async () => {
      mockPostMessage.mockResolvedValue({ ok: true, channel: "C123", ts: "1234567890.123456" });

      const result = await plugin.execute("send-message", {
        channel: "C123",
        text: "Hello, world!",
      });

      expect(result.success).toBe(true);
      expect(result.data.channel).toBe("C123");
      expect(result.data.ts).toBe("1234567890.123456");
      expect(mockPostMessage).toHaveBeenCalledWith({
        channel: "C123",
        text: "Hello, world!",
      });
    });

    it("passes blocks when provided", async () => {
      mockPostMessage.mockResolvedValue({ ok: true, channel: "C123", ts: "1234567890.999" });

      const blocks = [{ type: "section", text: { type: "mrkdwn", text: "Hello" } }];
      await plugin.execute("send-message", {
        channel: "C123",
        text: "fallback",
        blocks,
      });

      expect(mockPostMessage).toHaveBeenCalledWith(
        expect.objectContaining({ blocks }),
      );
    });
  });

  // ── execute: update-message ──────────────────────────────────────

  describe("update-message", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("updates a message and returns the updated ts", async () => {
      mockConversationsHistory.mockResolvedValue({
        messages: [{ text: "original text", ts: "1234567890.100000" }],
      });
      mockChatUpdate.mockResolvedValue({ ok: true, channel: "C123", ts: "1234567890.100000" });

      const result = await plugin.execute("update-message", {
        channel: "C123",
        ts: "1234567890.100000",
        text: "updated text",
      });

      expect(result.success).toBe(true);
      expect(result.data.ts).toBe("1234567890.100000");
      expect(result.rollbackData?.originalText).toBe("original text");
    });
  });

  // ── execute: add-reaction ────────────────────────────────────────

  describe("add-reaction", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("adds a reaction and returns ok", async () => {
      mockReactionsAdd.mockResolvedValue({ ok: true });

      const result = await plugin.execute("add-reaction", {
        channel: "C123",
        ts: "1234567890.100000",
        emoji: "thumbsup",
      });

      expect(result.success).toBe(true);
      expect(result.data.ok).toBe(true);
      expect(mockReactionsAdd).toHaveBeenCalledWith({
        channel: "C123",
        timestamp: "1234567890.100000",
        name: "thumbsup",
      });
    });
  });

  // ── execute: list-channels ───────────────────────────────────────

  describe("list-channels", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("returns a list of channels", async () => {
      mockConversationsList.mockResolvedValue({
        channels: [
          { id: "C001", name: "general" },
          { id: "C002", name: "random" },
        ],
      });

      const result = await plugin.execute("list-channels", {});

      expect(result.success).toBe(true);
      const channels = result.data.channels as Array<{ id: string; name: string }>;
      expect(channels).toHaveLength(2);
      expect(channels[0]).toEqual({ id: "C001", name: "general" });
    });

    it("respects the limit parameter", async () => {
      mockConversationsList.mockResolvedValue({ channels: [] });

      await plugin.execute("list-channels", { limit: 5 });

      expect(mockConversationsList).toHaveBeenCalledWith(
        expect.objectContaining({ limit: 5 }),
      );
    });
  });

  // ── execute: reply-to-thread ──────────────────────────────────────

  describe("reply-to-thread", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("sends a threaded reply and returns ts and channel", async () => {
      mockPostMessage.mockResolvedValue({ ok: true, channel: "C123", ts: "1234567890.200000" });

      const result = await plugin.execute("reply-to-thread", {
        channel: "C123",
        threadTs: "1234567890.100000",
        text: "Thread reply!",
      });

      expect(result.success).toBe(true);
      expect(result.data.channel).toBe("C123");
      expect(result.data.ts).toBe("1234567890.200000");
      expect(mockPostMessage).toHaveBeenCalledWith({
        channel: "C123",
        text: "Thread reply!",
        thread_ts: "1234567890.100000",
      });
    });
  });

  // ── execute: upload-file ────────────────────────────────────────

  describe("upload-file", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("uploads a file and returns fileId", async () => {
      mockFilesUploadV2.mockResolvedValue({ ok: true, file: { id: "F123" } });

      const result = await plugin.execute("upload-file", {
        channel: "C123",
        content: "file content here",
        filename: "test.txt",
      });

      expect(result.success).toBe(true);
      expect(result.data.fileId).toBe("F123");
      expect(result.data.channel).toBe("C123");
      expect(mockFilesUploadV2).toHaveBeenCalledWith({
        channel_id: "C123",
        content: "file content here",
        filename: "test.txt",
      });
    });

    it("passes optional title and initialComment", async () => {
      mockFilesUploadV2.mockResolvedValue({ ok: true, file: { id: "F456" } });

      await plugin.execute("upload-file", {
        channel: "C123",
        content: "data",
        filename: "report.csv",
        title: "Monthly Report",
        initialComment: "Here is the report",
      });

      expect(mockFilesUploadV2).toHaveBeenCalledWith({
        channel_id: "C123",
        content: "data",
        filename: "report.csv",
        title: "Monthly Report",
        initial_comment: "Here is the report",
      });
    });
  });

  // ── execute: create-channel ─────────────────────────────────────

  describe("create-channel", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("creates a public channel by default", async () => {
      mockConversationsCreate.mockResolvedValue({
        ok: true,
        channel: { id: "C999", name: "new-channel" },
      });

      const result = await plugin.execute("create-channel", {
        name: "new-channel",
      });

      expect(result.success).toBe(true);
      expect(result.data.id).toBe("C999");
      expect(result.data.name).toBe("new-channel");
      expect(mockConversationsCreate).toHaveBeenCalledWith({
        name: "new-channel",
        is_private: false,
      });
    });

    it("creates a private channel when isPrivate is true", async () => {
      mockConversationsCreate.mockResolvedValue({
        ok: true,
        channel: { id: "C888", name: "secret-channel" },
      });

      await plugin.execute("create-channel", {
        name: "secret-channel",
        isPrivate: true,
      });

      expect(mockConversationsCreate).toHaveBeenCalledWith({
        name: "secret-channel",
        is_private: true,
      });
    });
  });

  // ── execute: archive-channel ────────────────────────────────────

  describe("archive-channel", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("archives a channel", async () => {
      mockConversationsArchive.mockResolvedValue({ ok: true });

      const result = await plugin.execute("archive-channel", {
        channel: "C123",
      });

      expect(result.success).toBe(true);
      expect(result.data.ok).toBe(true);
      expect(mockConversationsArchive).toHaveBeenCalledWith({ channel: "C123" });
    });
  });

  // ── execute: invite-to-channel ──────────────────────────────────

  describe("invite-to-channel", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("invites users to a channel", async () => {
      mockConversationsInvite.mockResolvedValue({ ok: true });

      const result = await plugin.execute("invite-to-channel", {
        channel: "C123",
        users: ["U001", "U002"],
      });

      expect(result.success).toBe(true);
      expect(result.data.ok).toBe(true);
      expect(result.data.channel).toBe("C123");
      expect(mockConversationsInvite).toHaveBeenCalledWith({
        channel: "C123",
        users: "U001,U002",
      });
    });
  });

  // ── execute: set-topic ──────────────────────────────────────────

  describe("set-topic", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("sets the channel topic and stores previous for rollback", async () => {
      mockConversationsInfo.mockResolvedValue({
        channel: { topic: { value: "old topic" } },
      });
      mockConversationsSetTopic.mockResolvedValue({
        ok: true,
        channel: { id: "C123" },
      });

      const result = await plugin.execute("set-topic", {
        channel: "C123",
        topic: "new topic",
      });

      expect(result.success).toBe(true);
      expect(result.data.topic).toBe("new topic");
      expect(result.rollbackData?.previousTopic).toBe("old topic");
      expect(mockConversationsSetTopic).toHaveBeenCalledWith({
        channel: "C123",
        topic: "new topic",
      });
    });
  });

  // ── execute: pin-message ────────────────────────────────────────

  describe("pin-message", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("pins a message and returns ok", async () => {
      mockPinsAdd.mockResolvedValue({ ok: true });

      const result = await plugin.execute("pin-message", {
        channel: "C123",
        timestamp: "1234567890.100000",
      });

      expect(result.success).toBe(true);
      expect(result.data.ok).toBe(true);
      expect(mockPinsAdd).toHaveBeenCalledWith({
        channel: "C123",
        timestamp: "1234567890.100000",
      });
    });
  });

  // ── execute: schedule-message ───────────────────────────────────

  describe("schedule-message", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("schedules a message and returns scheduledMessageId", async () => {
      mockChatScheduleMessage.mockResolvedValue({
        ok: true,
        channel: "C123",
        scheduled_message_id: "Q123",
        post_at: 1700000000,
      });

      const result = await plugin.execute("schedule-message", {
        channel: "C123",
        text: "Future message",
        postAt: 1700000000,
      });

      expect(result.success).toBe(true);
      expect(result.data.channel).toBe("C123");
      expect(result.data.scheduledMessageId).toBe("Q123");
      expect(result.data.postAt).toBe(1700000000);
      expect(mockChatScheduleMessage).toHaveBeenCalledWith({
        channel: "C123",
        text: "Future message",
        post_at: 1700000000,
      });
    });
  });

  // ── execute: lookup-user-by-email ───────────────────────────────

  describe("lookup-user-by-email", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("looks up a user by email", async () => {
      mockUsersLookupByEmail.mockResolvedValue({
        ok: true,
        user: {
          id: "U123",
          name: "jdoe",
          real_name: "John Doe",
          profile: { email: "john@example.com" },
        },
      });

      const result = await plugin.execute("lookup-user-by-email", {
        email: "john@example.com",
      });

      expect(result.success).toBe(true);
      expect(result.data.id).toBe("U123");
      expect(result.data.name).toBe("jdoe");
      expect(result.data.realName).toBe("John Doe");
      expect(result.data.email).toBe("john@example.com");
      expect(mockUsersLookupByEmail).toHaveBeenCalledWith({ email: "john@example.com" });
    });
  });

  // ── execute: send-dm ────────────────────────────────────────────

  describe("send-dm", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("opens a DM channel and sends a message", async () => {
      mockConversationsOpen.mockResolvedValue({
        ok: true,
        channel: { id: "D123" },
      });
      mockPostMessage.mockResolvedValue({
        ok: true,
        channel: "D123",
        ts: "1234567890.300000",
      });

      const result = await plugin.execute("send-dm", {
        userId: "U123",
        text: "Hello DM!",
      });

      expect(result.success).toBe(true);
      expect(result.data.channel).toBe("D123");
      expect(result.data.ts).toBe("1234567890.300000");
      expect(mockConversationsOpen).toHaveBeenCalledWith({ users: "U123" });
      expect(mockPostMessage).toHaveBeenCalledWith({
        channel: "D123",
        text: "Hello DM!",
      });
    });
  });

  // ── Unknown action ───────────────────────────────────────────────

  describe("unknown action", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("throws for an unknown action on execute", async () => {
      await expect(plugin.execute("nonexistent", {})).rejects.toThrow("Unknown action: nonexistent");
    });

    it("throws for an unsupported rollback action", async () => {
      await expect(
        plugin.rollback("list-channels", {}, { success: true, data: {} }),
      ).rejects.toThrow("Rollback not supported for action: list-channels");
    });
  });

  // ── rollback: send-message ───────────────────────────────────────

  describe("rollback send-message", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("deletes the sent message", async () => {
      mockChatDelete.mockResolvedValue({ ok: true });

      const actionResult = {
        success: true,
        data: { channel: "C123", ts: "1234567890.123456" },
        rollbackData: { channel: "C123", ts: "1234567890.123456" },
      };

      const undo = await plugin.rollback("send-message", {}, actionResult);
      await undo();

      expect(mockChatDelete).toHaveBeenCalledWith({
        channel: "C123",
        ts: "1234567890.123456",
      });
    });
  });

  // ── rollback: update-message ─────────────────────────────────────

  describe("rollback update-message", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("restores the original message text", async () => {
      mockChatUpdate.mockResolvedValue({ ok: true });

      const actionResult = {
        success: true,
        data: { channel: "C123", ts: "1234567890.100000" },
        rollbackData: {
          channel: "C123",
          ts: "1234567890.100000",
          originalText: "original text",
        },
      };

      const undo = await plugin.rollback(
        "update-message",
        { channel: "C123", ts: "1234567890.100000", text: "updated" },
        actionResult,
      );
      await undo();

      expect(mockChatUpdate).toHaveBeenCalledWith({
        channel: "C123",
        ts: "1234567890.100000",
        text: "original text",
      });
    });
  });

  // ── rollback: add-reaction ───────────────────────────────────────

  describe("rollback add-reaction", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("removes the reaction", async () => {
      mockReactionsRemove.mockResolvedValue({ ok: true });

      const params = { channel: "C123", ts: "1234567890.100000", emoji: "thumbsup" };
      const actionResult = {
        success: true,
        data: { ok: true },
        rollbackData: { channel: "C123", ts: "1234567890.100000", emoji: "thumbsup" },
      };

      const undo = await plugin.rollback("add-reaction", params, actionResult);
      await undo();

      expect(mockReactionsRemove).toHaveBeenCalledWith({
        channel: "C123",
        timestamp: "1234567890.100000",
        name: "thumbsup",
      });
    });
  });

  // ── rollback: reply-to-thread ─────────────────────────────────────

  describe("rollback reply-to-thread", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("deletes the threaded reply", async () => {
      mockChatDelete.mockResolvedValue({ ok: true });

      const actionResult = {
        success: true,
        data: { channel: "C123", ts: "1234567890.200000" },
        rollbackData: { channel: "C123", ts: "1234567890.200000" },
      };

      const undo = await plugin.rollback("reply-to-thread", {}, actionResult);
      await undo();

      expect(mockChatDelete).toHaveBeenCalledWith({
        channel: "C123",
        ts: "1234567890.200000",
      });
    });
  });

  // ── rollback: upload-file ───────────────────────────────────────

  describe("rollback upload-file", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("deletes the uploaded file", async () => {
      mockFilesDelete.mockResolvedValue({ ok: true });

      const actionResult = {
        success: true,
        data: { fileId: "F123", channel: "C123" },
        rollbackData: { fileId: "F123" },
      };

      const undo = await plugin.rollback("upload-file", {}, actionResult);
      await undo();

      expect(mockFilesDelete).toHaveBeenCalledWith({ file: "F123" });
    });
  });

  // ── rollback: create-channel ────────────────────────────────────

  describe("rollback create-channel", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("archives the created channel", async () => {
      mockConversationsArchive.mockResolvedValue({ ok: true });

      const actionResult = {
        success: true,
        data: { id: "C999", name: "new-channel" },
        rollbackData: { channelId: "C999" },
      };

      const undo = await plugin.rollback("create-channel", {}, actionResult);
      await undo();

      expect(mockConversationsArchive).toHaveBeenCalledWith({ channel: "C999" });
    });
  });

  // ── rollback: archive-channel ───────────────────────────────────

  describe("rollback archive-channel", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("unarchives the channel", async () => {
      mockConversationsUnarchive.mockResolvedValue({ ok: true });

      const actionResult = {
        success: true,
        data: { ok: true },
        rollbackData: { channel: "C123" },
      };

      const undo = await plugin.rollback("archive-channel", {}, actionResult);
      await undo();

      expect(mockConversationsUnarchive).toHaveBeenCalledWith({ channel: "C123" });
    });
  });

  // ── rollback: invite-to-channel ─────────────────────────────────

  describe("rollback invite-to-channel", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("kicks all invited users from the channel", async () => {
      mockConversationsKick.mockResolvedValue({ ok: true });

      const params = { channel: "C123", users: ["U001", "U002"] };
      const actionResult = {
        success: true,
        data: { channel: "C123", ok: true },
        rollbackData: { channel: "C123", users: ["U001", "U002"] },
      };

      const undo = await plugin.rollback("invite-to-channel", params, actionResult);
      await undo();

      expect(mockConversationsKick).toHaveBeenCalledTimes(2);
      expect(mockConversationsKick).toHaveBeenCalledWith({ channel: "C123", user: "U001" });
      expect(mockConversationsKick).toHaveBeenCalledWith({ channel: "C123", user: "U002" });
    });
  });

  // ── rollback: set-topic ─────────────────────────────────────────

  describe("rollback set-topic", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("restores the previous topic", async () => {
      mockConversationsSetTopic.mockResolvedValue({ ok: true });

      const actionResult = {
        success: true,
        data: { channel: "C123", topic: "new topic" },
        rollbackData: { channel: "C123", previousTopic: "old topic" },
      };

      const undo = await plugin.rollback("set-topic", {}, actionResult);
      await undo();

      expect(mockConversationsSetTopic).toHaveBeenCalledWith({
        channel: "C123",
        topic: "old topic",
      });
    });
  });

  // ── rollback: pin-message ───────────────────────────────────────

  describe("rollback pin-message", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("unpins the message", async () => {
      mockPinsRemove.mockResolvedValue({ ok: true });

      const params = { channel: "C123", timestamp: "1234567890.100000" };
      const actionResult = {
        success: true,
        data: { ok: true },
        rollbackData: { channel: "C123", timestamp: "1234567890.100000" },
      };

      const undo = await plugin.rollback("pin-message", params, actionResult);
      await undo();

      expect(mockPinsRemove).toHaveBeenCalledWith({
        channel: "C123",
        timestamp: "1234567890.100000",
      });
    });
  });

  // ── rollback: schedule-message ──────────────────────────────────

  describe("rollback schedule-message", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("deletes the scheduled message", async () => {
      mockChatDeleteScheduledMessage.mockResolvedValue({ ok: true });

      const actionResult = {
        success: true,
        data: { channel: "C123", scheduledMessageId: "Q123", postAt: 1700000000 },
        rollbackData: { channel: "C123", scheduledMessageId: "Q123" },
      };

      const undo = await plugin.rollback("schedule-message", {}, actionResult);
      await undo();

      expect(mockChatDeleteScheduledMessage).toHaveBeenCalledWith({
        channel: "C123",
        scheduled_message_id: "Q123",
      });
    });
  });

  // ── rollback: send-dm ───────────────────────────────────────────

  describe("rollback send-dm", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("deletes the DM message", async () => {
      mockChatDelete.mockResolvedValue({ ok: true });

      const actionResult = {
        success: true,
        data: { channel: "D123", ts: "1234567890.300000" },
        rollbackData: { channel: "D123", ts: "1234567890.300000" },
      };

      const undo = await plugin.rollback("send-dm", {}, actionResult);
      await undo();

      expect(mockChatDelete).toHaveBeenCalledWith({
        channel: "D123",
        ts: "1234567890.300000",
      });
    });
  });

  // ── Error handling ───────────────────────────────────────────────

  describe("error handling", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("wraps not_authed errors", async () => {
      mockPostMessage.mockRejectedValue({ data: { error: "not_authed" } });

      await expect(
        plugin.execute("send-message", { channel: "C123", text: "hi" }),
      ).rejects.toThrow("not authenticated");
    });

    it("wraps channel_not_found errors", async () => {
      mockPostMessage.mockRejectedValue({ data: { error: "channel_not_found" } });

      await expect(
        plugin.execute("send-message", { channel: "C999", text: "hi" }),
      ).rejects.toThrow("channel not found");
    });

    it("wraps message_not_found errors", async () => {
      mockConversationsHistory.mockRejectedValue({ data: { error: "message_not_found" } });

      await expect(
        plugin.execute("update-message", { channel: "C123", ts: "000", text: "hi" }),
      ).rejects.toThrow("message not found");
    });

    it("wraps ratelimited errors", async () => {
      mockReactionsAdd.mockRejectedValue({
        data: { error: "ratelimited" },
        headers: { "retry-after": "30" },
      });

      await expect(
        plugin.execute("add-reaction", { channel: "C123", ts: "000", emoji: "x" }),
      ).rejects.toThrow("rate limited");
    });

    it("never leaks tokens in error messages", async () => {
      mockPostMessage.mockRejectedValue(
        new Error("Failed with token xoxb-1234-5678-abcdef"),
      );

      try {
        await plugin.execute("send-message", { channel: "C123", text: "hi" });
      } catch (err) {
        expect((err as Error).message).not.toContain("xoxb-");
        expect((err as Error).message).toContain("[REDACTED]");
      }
    });

    it("throws when executing without initialization", async () => {
      const uninitPlugin = new SlackPlugin();

      await expect(
        uninitPlugin.execute("send-message", { channel: "C1", text: "hi" }),
      ).rejects.toThrow("not initialized");
    });
  });

  // ── discover ─────────────────────────────────────────────────────

  describe("discover", () => {
    beforeEach(async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
    });

    it("returns channel resources", async () => {
      mockConversationsList.mockResolvedValue({
        channels: [
          { id: "C001", name: "general", is_private: false, num_members: 42 },
          { id: "C002", name: "secret", is_private: true, num_members: 3 },
        ],
      });

      const result = await plugin.discover({ credentials: { token: "xoxb-test" } });

      expect(result.provider).toBe("slack");
      expect(result.resources).toHaveLength(2);
      expect(result.resources[0]).toMatchObject({
        id: "C001",
        type: "channel",
        name: "general",
        metadata: { is_private: "false", num_members: "42" },
      });
      expect(result.scannedAt).toBeInstanceOf(Date);
    });
  });

  // ── destroy ──────────────────────────────────────────────────────

  describe("destroy", () => {
    it("clears the client so subsequent calls fail", async () => {
      await plugin.initialize({ credentials: { token: "xoxb-test" } });
      await plugin.destroy!();

      await expect(
        plugin.execute("send-message", { channel: "C1", text: "hi" }),
      ).rejects.toThrow("not initialized");
    });
  });
});
