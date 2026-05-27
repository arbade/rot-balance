import { WebClient } from "@slack/web-api";
import type {
  Plugin,
  PluginConfig,
  ActionDefinition,
  ActionResult,
  UndoFunction,
  DiscoveryResult,
} from "@rot-balance/core";

/**
 * Wraps Slack API errors into a safe message that never leaks tokens.
 */
function safeSlackError(err: unknown): Error {
  if (
    err &&
    typeof err === "object" &&
    "data" in err &&
    typeof (err as Record<string, unknown>).data === "object"
  ) {
    const data = (err as { data: Record<string, unknown> }).data;
    const code = typeof data.error === "string" ? data.error : "unknown_error";

    switch (code) {
      case "not_authed":
        return new Error("Slack API error: not authenticated — check your token configuration");
      case "channel_not_found":
        return new Error("Slack API error: channel not found");
      case "message_not_found":
        return new Error("Slack API error: message not found");
      case "ratelimited": {
        const retryAfter = (err as { headers?: Record<string, string> }).headers?.["retry-after"];
        return new Error(
          `Slack API error: rate limited${retryAfter ? ` — retry after ${retryAfter}s` : ""}`,
        );
      }
      default:
        return new Error(`Slack API error: ${code}`);
    }
  }

  if (err instanceof Error) {
    // Scrub any token that might appear in the message
    const cleaned = err.message.replace(/xoxb-[A-Za-z0-9-]+/g, "[REDACTED]");
    return new Error(cleaned);
  }

  return new Error("Unknown Slack API error");
}

const SEND_MESSAGE: ActionDefinition = {
  name: "send-message",
  description: "Post a message to a Slack channel",
  inputSchema: {
    type: "object",
    properties: {
      channel: { type: "string", description: "Channel ID or name" },
      text: { type: "string", description: "Message text" },
      blocks: {
        type: "array",
        description: "Optional Block Kit blocks",
        items: { type: "object" },
      },
    },
    required: ["channel", "text"],
  },
  outputSchema: {
    type: "object",
    properties: {
      channel: { type: "string" },
      ts: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const UPDATE_MESSAGE: ActionDefinition = {
  name: "update-message",
  description: "Update an existing Slack message",
  inputSchema: {
    type: "object",
    properties: {
      channel: { type: "string", description: "Channel ID" },
      ts: { type: "string", description: "Timestamp of the message to update" },
      text: { type: "string", description: "New message text" },
      blocks: {
        type: "array",
        description: "Optional Block Kit blocks",
        items: { type: "object" },
      },
    },
    required: ["channel", "ts", "text"],
  },
  outputSchema: {
    type: "object",
    properties: {
      channel: { type: "string" },
      ts: { type: "string" },
    },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

const ADD_REACTION: ActionDefinition = {
  name: "add-reaction",
  description: "Add an emoji reaction to a message",
  inputSchema: {
    type: "object",
    properties: {
      channel: { type: "string", description: "Channel ID" },
      ts: { type: "string", description: "Timestamp of the message to react to" },
      emoji: { type: "string", description: "Emoji name without colons" },
    },
    required: ["channel", "ts", "emoji"],
  },
  outputSchema: {
    type: "object",
    properties: {
      ok: { type: "boolean" },
    },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

const LIST_CHANNELS: ActionDefinition = {
  name: "list-channels",
  description: "List Slack channels the bot has access to",
  inputSchema: {
    type: "object",
    properties: {
      limit: { type: "number", description: "Maximum number of channels to return" },
    },
  },
  outputSchema: {
    type: "object",
    properties: {
      channels: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            name: { type: "string" },
          },
        },
      },
    },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: false,
};

const REPLY_TO_THREAD: ActionDefinition = {
  name: "reply-to-thread",
  description: "Send a threaded reply to a message",
  inputSchema: {
    type: "object",
    properties: {
      channel: { type: "string", description: "Channel ID" },
      threadTs: { type: "string", description: "Timestamp of the parent message" },
      text: { type: "string", description: "Reply text" },
    },
    required: ["channel", "threadTs", "text"],
  },
  outputSchema: {
    type: "object",
    properties: {
      channel: { type: "string" },
      ts: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const UPLOAD_FILE: ActionDefinition = {
  name: "upload-file",
  description: "Upload a file to a Slack channel",
  inputSchema: {
    type: "object",
    properties: {
      channel: { type: "string", description: "Channel ID" },
      content: { type: "string", description: "File content as a string" },
      filename: { type: "string", description: "Name of the file" },
      title: { type: "string", description: "Title of the file" },
      initialComment: { type: "string", description: "Initial comment to add with the file" },
    },
    required: ["channel", "content", "filename"],
  },
  outputSchema: {
    type: "object",
    properties: {
      fileId: { type: "string" },
      channel: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const CREATE_CHANNEL: ActionDefinition = {
  name: "create-channel",
  description: "Create a new Slack channel",
  inputSchema: {
    type: "object",
    properties: {
      name: { type: "string", description: "Channel name" },
      isPrivate: { type: "boolean", description: "Whether the channel is private" },
    },
    required: ["name"],
  },
  outputSchema: {
    type: "object",
    properties: {
      id: { type: "string" },
      name: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const ARCHIVE_CHANNEL: ActionDefinition = {
  name: "archive-channel",
  description: "Archive a Slack channel",
  inputSchema: {
    type: "object",
    properties: {
      channel: { type: "string", description: "Channel ID" },
    },
    required: ["channel"],
  },
  outputSchema: {
    type: "object",
    properties: {
      ok: { type: "boolean" },
    },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

const INVITE_TO_CHANNEL: ActionDefinition = {
  name: "invite-to-channel",
  description: "Invite users to a Slack channel",
  inputSchema: {
    type: "object",
    properties: {
      channel: { type: "string", description: "Channel ID" },
      users: {
        type: "array",
        description: "Array of user IDs to invite",
        items: { type: "string" },
      },
    },
    required: ["channel", "users"],
  },
  outputSchema: {
    type: "object",
    properties: {
      channel: { type: "string" },
      ok: { type: "boolean" },
    },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

const SET_TOPIC: ActionDefinition = {
  name: "set-topic",
  description: "Set the topic of a Slack channel",
  inputSchema: {
    type: "object",
    properties: {
      channel: { type: "string", description: "Channel ID" },
      topic: { type: "string", description: "New topic text" },
    },
    required: ["channel", "topic"],
  },
  outputSchema: {
    type: "object",
    properties: {
      channel: { type: "string" },
      topic: { type: "string" },
    },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

const PIN_MESSAGE: ActionDefinition = {
  name: "pin-message",
  description: "Pin a message in a Slack channel",
  inputSchema: {
    type: "object",
    properties: {
      channel: { type: "string", description: "Channel ID" },
      timestamp: { type: "string", description: "Timestamp of the message to pin" },
    },
    required: ["channel", "timestamp"],
  },
  outputSchema: {
    type: "object",
    properties: {
      ok: { type: "boolean" },
    },
  },
  idempotent: true,
  reversible: true,
  dryRunSupported: false,
};

const SCHEDULE_MESSAGE: ActionDefinition = {
  name: "schedule-message",
  description: "Schedule a message to be sent at a future time",
  inputSchema: {
    type: "object",
    properties: {
      channel: { type: "string", description: "Channel ID" },
      text: { type: "string", description: "Message text" },
      postAt: { type: "number", description: "Unix timestamp for when to send the message" },
    },
    required: ["channel", "text", "postAt"],
  },
  outputSchema: {
    type: "object",
    properties: {
      channel: { type: "string" },
      scheduledMessageId: { type: "string" },
      postAt: { type: "number" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

const LOOKUP_USER_BY_EMAIL: ActionDefinition = {
  name: "lookup-user-by-email",
  description: "Find a Slack user by their email address",
  inputSchema: {
    type: "object",
    properties: {
      email: { type: "string", description: "Email address to look up" },
    },
    required: ["email"],
  },
  outputSchema: {
    type: "object",
    properties: {
      id: { type: "string" },
      name: { type: "string" },
      realName: { type: "string" },
      email: { type: "string" },
    },
  },
  idempotent: true,
  reversible: false,
  dryRunSupported: false,
};

const SEND_DM: ActionDefinition = {
  name: "send-dm",
  description: "Send a direct message to a user",
  inputSchema: {
    type: "object",
    properties: {
      userId: { type: "string", description: "User ID to send the DM to" },
      text: { type: "string", description: "Message text" },
    },
    required: ["userId", "text"],
  },
  outputSchema: {
    type: "object",
    properties: {
      channel: { type: "string" },
      ts: { type: "string" },
    },
  },
  idempotent: false,
  reversible: true,
  dryRunSupported: false,
};

export class SlackPlugin implements Plugin {
  readonly name = "slack";
  readonly version = "0.1.0";
  readonly description = "Slack integration with transactional rollback support";
  readonly actions: Record<string, ActionDefinition> = {
    "send-message": SEND_MESSAGE,
    "update-message": UPDATE_MESSAGE,
    "add-reaction": ADD_REACTION,
    "list-channels": LIST_CHANNELS,
    "reply-to-thread": REPLY_TO_THREAD,
    "upload-file": UPLOAD_FILE,
    "create-channel": CREATE_CHANNEL,
    "archive-channel": ARCHIVE_CHANNEL,
    "invite-to-channel": INVITE_TO_CHANNEL,
    "set-topic": SET_TOPIC,
    "pin-message": PIN_MESSAGE,
    "schedule-message": SCHEDULE_MESSAGE,
    "lookup-user-by-email": LOOKUP_USER_BY_EMAIL,
    "send-dm": SEND_DM,
  };

  private client: WebClient | null = null;

  async initialize(config: PluginConfig): Promise<void> {
    const token = config.credentials?.token ?? process.env.SLACK_TOKEN;

    if (!token) {
      throw new Error(
        "Slack token is required — provide credentials.token or set SLACK_TOKEN env var",
      );
    }

    this.client = new WebClient(token);
  }

  async execute(action: string, params: Record<string, unknown>): Promise<ActionResult> {
    const client = this.requireClient();

    switch (action) {
      case "send-message":
        return this.sendMessage(client, params);
      case "update-message":
        return this.updateMessage(client, params);
      case "add-reaction":
        return this.addReaction(client, params);
      case "list-channels":
        return this.listChannels(client, params);
      case "reply-to-thread":
        return this.replyToThread(client, params);
      case "upload-file":
        return this.uploadFile(client, params);
      case "create-channel":
        return this.createChannel(client, params);
      case "archive-channel":
        return this.archiveChannel(client, params);
      case "invite-to-channel":
        return this.inviteToChannel(client, params);
      case "set-topic":
        return this.setTopic(client, params);
      case "pin-message":
        return this.pinMessage(client, params);
      case "schedule-message":
        return this.scheduleMessage(client, params);
      case "lookup-user-by-email":
        return this.lookupUserByEmail(client, params);
      case "send-dm":
        return this.sendDm(client, params);
      default:
        throw new Error(`Unknown action: ${action}`);
    }
  }

  async rollback(
    action: string,
    params: Record<string, unknown>,
    result: ActionResult,
  ): Promise<UndoFunction> {
    const client = this.requireClient();

    switch (action) {
      case "send-message":
        return this.rollbackSendMessage(client, result);
      case "update-message":
        return this.rollbackUpdateMessage(client, params, result);
      case "add-reaction":
        return this.rollbackAddReaction(client, params);
      case "reply-to-thread":
        return this.rollbackReplyToThread(client, result);
      case "upload-file":
        return this.rollbackUploadFile(client, result);
      case "create-channel":
        return this.rollbackCreateChannel(client, result);
      case "archive-channel":
        return this.rollbackArchiveChannel(client, result);
      case "invite-to-channel":
        return this.rollbackInviteToChannel(client, params, result);
      case "set-topic":
        return this.rollbackSetTopic(client, result);
      case "pin-message":
        return this.rollbackPinMessage(client, params);
      case "schedule-message":
        return this.rollbackScheduleMessage(client, result);
      case "send-dm":
        return this.rollbackSendDm(client, result);
      default:
        throw new Error(`Rollback not supported for action: ${action}`);
    }
  }

  async discover(config: PluginConfig): Promise<DiscoveryResult> {
    // Re-initialize if needed
    if (!this.client) {
      await this.initialize(config);
    }
    const client = this.requireClient();

    try {
      const response = await client.conversations.list({
        types: "public_channel,private_channel",
        exclude_archived: true,
        limit: 1000,
      });

      const resources = (response.channels ?? []).map((ch) => ({
        id: ch.id ?? "",
        type: "channel",
        name: ch.name ?? "",
        metadata: {
          is_private: String(ch.is_private ?? false),
          num_members: String(ch.num_members ?? 0),
        },
      }));

      return {
        provider: "slack",
        resources,
        scannedAt: new Date(),
      };
    } catch (err) {
      throw safeSlackError(err);
    }
  }

  async destroy(): Promise<void> {
    this.client = null;
  }

  // ── Private helpers ────────────────────────────────────────────────

  private requireClient(): WebClient {
    if (!this.client) {
      throw new Error("SlackPlugin is not initialized — call initialize() first");
    }
    return this.client;
  }

  private async sendMessage(
    client: WebClient,
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const channel = params.channel as string;
    const text = params.text as string;
    const blocks = params.blocks as Record<string, unknown>[] | undefined;

    try {
      const response = await client.chat.postMessage({
        channel,
        text,
        ...(blocks ? { blocks: blocks as never } : {}),
      });

      return {
        success: true,
        data: {
          channel: response.channel ?? channel,
          ts: response.ts ?? "",
        },
        rollbackData: {
          channel: response.channel ?? channel,
          ts: response.ts ?? "",
        },
      };
    } catch (err) {
      throw safeSlackError(err);
    }
  }

  private async updateMessage(
    client: WebClient,
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const channel = params.channel as string;
    const ts = params.ts as string;
    const text = params.text as string;
    const blocks = params.blocks as Record<string, unknown>[] | undefined;

    try {
      // Fetch the original message so we can store it for rollback
      const history = await client.conversations.history({
        channel,
        latest: ts,
        inclusive: true,
        limit: 1,
      });

      const originalMessage = history.messages?.[0];
      const originalText = originalMessage?.text ?? "";
      const originalBlocks = originalMessage?.blocks;

      const response = await client.chat.update({
        channel,
        ts,
        text,
        ...(blocks ? { blocks: blocks as never } : {}),
      });

      return {
        success: true,
        data: {
          channel: response.channel ?? channel,
          ts: response.ts ?? ts,
        },
        rollbackData: {
          channel,
          ts,
          originalText,
          ...(originalBlocks ? { originalBlocks } : {}),
        },
      };
    } catch (err) {
      throw safeSlackError(err);
    }
  }

  private async addReaction(
    client: WebClient,
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const channel = params.channel as string;
    const ts = params.ts as string;
    const emoji = params.emoji as string;

    try {
      await client.reactions.add({ channel, timestamp: ts, name: emoji });

      return {
        success: true,
        data: { ok: true },
        rollbackData: { channel, ts, emoji },
      };
    } catch (err) {
      throw safeSlackError(err);
    }
  }

  private async listChannels(
    client: WebClient,
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const limit = (params.limit as number) ?? 100;

    try {
      const response = await client.conversations.list({
        types: "public_channel,private_channel",
        exclude_archived: true,
        limit,
      });

      const channels = (response.channels ?? []).map((ch) => ({
        id: ch.id ?? "",
        name: ch.name ?? "",
      }));

      return {
        success: true,
        data: { channels },
      };
    } catch (err) {
      throw safeSlackError(err);
    }
  }

  private async replyToThread(
    client: WebClient,
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const channel = params.channel as string;
    const threadTs = params.threadTs as string;
    const text = params.text as string;

    try {
      const response = await client.chat.postMessage({
        channel,
        text,
        thread_ts: threadTs,
      });

      return {
        success: true,
        data: {
          channel: response.channel ?? channel,
          ts: response.ts ?? "",
        },
        rollbackData: {
          channel: response.channel ?? channel,
          ts: response.ts ?? "",
        },
      };
    } catch (err) {
      throw safeSlackError(err);
    }
  }

  private async uploadFile(
    client: WebClient,
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const channel = params.channel as string;
    const content = params.content as string;
    const filename = params.filename as string;
    const title = params.title as string | undefined;
    const initialComment = params.initialComment as string | undefined;

    try {
      const response = await client.files.uploadV2({
        channel_id: channel,
        content,
        filename,
        ...(title ? { title } : {}),
        ...(initialComment ? { initial_comment: initialComment } : {}),
      });

      // files.uploadV2 returns { ok, files: [{ id, ... }] }
      const file = (response as unknown as { file?: { id?: string } }).file;
      const fileId = file?.id ?? "";

      return {
        success: true,
        data: {
          fileId,
          channel,
        },
        rollbackData: {
          fileId,
        },
      };
    } catch (err) {
      throw safeSlackError(err);
    }
  }

  private async createChannel(
    client: WebClient,
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const name = params.name as string;
    const isPrivate = (params.isPrivate as boolean) ?? false;

    try {
      const response = await client.conversations.create({
        name,
        is_private: isPrivate,
      });

      const channelId = response.channel?.id ?? "";
      const channelName = response.channel?.name ?? name;

      return {
        success: true,
        data: {
          id: channelId,
          name: channelName,
        },
        rollbackData: {
          channelId,
        },
      };
    } catch (err) {
      throw safeSlackError(err);
    }
  }

  private async archiveChannel(
    client: WebClient,
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const channel = params.channel as string;

    try {
      await client.conversations.archive({ channel });

      return {
        success: true,
        data: { ok: true },
        rollbackData: { channel },
      };
    } catch (err) {
      throw safeSlackError(err);
    }
  }

  private async inviteToChannel(
    client: WebClient,
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const channel = params.channel as string;
    const users = params.users as string[];

    try {
      await client.conversations.invite({
        channel,
        users: users.join(","),
      });

      return {
        success: true,
        data: { channel, ok: true },
        rollbackData: { channel, users },
      };
    } catch (err) {
      throw safeSlackError(err);
    }
  }

  private async setTopic(
    client: WebClient,
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const channel = params.channel as string;
    const topic = params.topic as string;

    try {
      // Fetch current topic for rollback
      const info = await client.conversations.info({ channel });
      const previousTopic = (info.channel as { topic?: { value?: string } })?.topic?.value ?? "";

      const response = await client.conversations.setTopic({
        channel,
        topic,
      });

      return {
        success: true,
        data: {
          channel: (response.channel as { id?: string })?.id ?? channel,
          topic,
        },
        rollbackData: {
          channel,
          previousTopic,
        },
      };
    } catch (err) {
      throw safeSlackError(err);
    }
  }

  private async pinMessage(
    client: WebClient,
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const channel = params.channel as string;
    const timestamp = params.timestamp as string;

    try {
      await client.pins.add({ channel, timestamp });

      return {
        success: true,
        data: { ok: true },
        rollbackData: { channel, timestamp },
      };
    } catch (err) {
      throw safeSlackError(err);
    }
  }

  private async scheduleMessage(
    client: WebClient,
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const channel = params.channel as string;
    const text = params.text as string;
    const postAt = params.postAt as number;

    try {
      const response = await client.chat.scheduleMessage({
        channel,
        text,
        post_at: postAt,
      });

      return {
        success: true,
        data: {
          channel: response.channel ?? channel,
          scheduledMessageId: response.scheduled_message_id ?? "",
          postAt: response.post_at ?? postAt,
        },
        rollbackData: {
          channel: response.channel ?? channel,
          scheduledMessageId: response.scheduled_message_id ?? "",
        },
      };
    } catch (err) {
      throw safeSlackError(err);
    }
  }

  private async lookupUserByEmail(
    client: WebClient,
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const email = params.email as string;

    try {
      const response = await client.users.lookupByEmail({ email });

      return {
        success: true,
        data: {
          id: response.user?.id ?? "",
          name: response.user?.name ?? "",
          realName: response.user?.real_name ?? "",
          email: response.user?.profile?.email ?? email,
        },
      };
    } catch (err) {
      throw safeSlackError(err);
    }
  }

  private async sendDm(
    client: WebClient,
    params: Record<string, unknown>,
  ): Promise<ActionResult> {
    const userId = params.userId as string;
    const text = params.text as string;

    try {
      // Open a DM channel with the user
      const openResponse = await client.conversations.open({ users: userId });
      const dmChannel = openResponse.channel?.id ?? "";

      const response = await client.chat.postMessage({
        channel: dmChannel,
        text,
      });

      return {
        success: true,
        data: {
          channel: response.channel ?? dmChannel,
          ts: response.ts ?? "",
        },
        rollbackData: {
          channel: response.channel ?? dmChannel,
          ts: response.ts ?? "",
        },
      };
    } catch (err) {
      throw safeSlackError(err);
    }
  }

  // ── Rollback helpers ───────────────────────────────────────────────

  private rollbackSendMessage(client: WebClient, result: ActionResult): Promise<UndoFunction> {
    const channel = result.rollbackData?.channel as string;
    const ts = result.rollbackData?.ts as string;

    return Promise.resolve(async () => {
      try {
        await client.chat.delete({ channel, ts });
      } catch (err) {
        throw safeSlackError(err);
      }
    });
  }

  private rollbackUpdateMessage(
    client: WebClient,
    _params: Record<string, unknown>,
    result: ActionResult,
  ): Promise<UndoFunction> {
    const channel = result.rollbackData?.channel as string;
    const ts = result.rollbackData?.ts as string;
    const originalText = result.rollbackData?.originalText as string;
    const originalBlocks = result.rollbackData?.originalBlocks as
      | Record<string, unknown>[]
      | undefined;

    return Promise.resolve(async () => {
      try {
        await client.chat.update({
          channel,
          ts,
          text: originalText,
          ...(originalBlocks ? { blocks: originalBlocks as never } : {}),
        });
      } catch (err) {
        throw safeSlackError(err);
      }
    });
  }

  private rollbackAddReaction(
    client: WebClient,
    params: Record<string, unknown>,
  ): Promise<UndoFunction> {
    const channel = params.channel as string;
    const ts = params.ts as string;
    const emoji = params.emoji as string;

    return Promise.resolve(async () => {
      try {
        await client.reactions.remove({ channel, timestamp: ts, name: emoji });
      } catch (err) {
        throw safeSlackError(err);
      }
    });
  }

  private rollbackReplyToThread(client: WebClient, result: ActionResult): Promise<UndoFunction> {
    const channel = result.rollbackData?.channel as string;
    const ts = result.rollbackData?.ts as string;

    return Promise.resolve(async () => {
      try {
        await client.chat.delete({ channel, ts });
      } catch (err) {
        throw safeSlackError(err);
      }
    });
  }

  private rollbackUploadFile(client: WebClient, result: ActionResult): Promise<UndoFunction> {
    const fileId = result.rollbackData?.fileId as string;

    return Promise.resolve(async () => {
      try {
        await client.files.delete({ file: fileId });
      } catch (err) {
        throw safeSlackError(err);
      }
    });
  }

  private rollbackCreateChannel(client: WebClient, result: ActionResult): Promise<UndoFunction> {
    const channelId = result.rollbackData?.channelId as string;

    return Promise.resolve(async () => {
      try {
        await client.conversations.archive({ channel: channelId });
      } catch (err) {
        throw safeSlackError(err);
      }
    });
  }

  private rollbackArchiveChannel(client: WebClient, result: ActionResult): Promise<UndoFunction> {
    const channel = result.rollbackData?.channel as string;

    return Promise.resolve(async () => {
      try {
        await client.conversations.unarchive({ channel });
      } catch (err) {
        throw safeSlackError(err);
      }
    });
  }

  private rollbackInviteToChannel(
    client: WebClient,
    _params: Record<string, unknown>,
    result: ActionResult,
  ): Promise<UndoFunction> {
    const channel = result.rollbackData?.channel as string;
    const users = result.rollbackData?.users as string[];

    return Promise.resolve(async () => {
      try {
        for (const user of users) {
          await client.conversations.kick({ channel, user });
        }
      } catch (err) {
        throw safeSlackError(err);
      }
    });
  }

  private rollbackSetTopic(client: WebClient, result: ActionResult): Promise<UndoFunction> {
    const channel = result.rollbackData?.channel as string;
    const previousTopic = result.rollbackData?.previousTopic as string;

    return Promise.resolve(async () => {
      try {
        await client.conversations.setTopic({ channel, topic: previousTopic });
      } catch (err) {
        throw safeSlackError(err);
      }
    });
  }

  private rollbackPinMessage(
    client: WebClient,
    params: Record<string, unknown>,
  ): Promise<UndoFunction> {
    const channel = params.channel as string;
    const timestamp = params.timestamp as string;

    return Promise.resolve(async () => {
      try {
        await client.pins.remove({ channel, timestamp });
      } catch (err) {
        throw safeSlackError(err);
      }
    });
  }

  private rollbackScheduleMessage(
    client: WebClient,
    result: ActionResult,
  ): Promise<UndoFunction> {
    const channel = result.rollbackData?.channel as string;
    const scheduledMessageId = result.rollbackData?.scheduledMessageId as string;

    return Promise.resolve(async () => {
      try {
        await client.chat.deleteScheduledMessage({
          channel,
          scheduled_message_id: scheduledMessageId,
        });
      } catch (err) {
        throw safeSlackError(err);
      }
    });
  }

  private rollbackSendDm(client: WebClient, result: ActionResult): Promise<UndoFunction> {
    const channel = result.rollbackData?.channel as string;
    const ts = result.rollbackData?.ts as string;

    return Promise.resolve(async () => {
      try {
        await client.chat.delete({ channel, ts });
      } catch (err) {
        throw safeSlackError(err);
      }
    });
  }
}
