// The panel <-> worker contract, declared once: src/panel.tsx and src/worker.ts both read it.
import type { Language } from './config'

/** The repository the panel's footer asks to star. */
export const REPO = 'felix-lj-ct/orca-agent-inbox'

/** Messages each tab of the panel shows at first, and how many more each Show more adds. */
export const MESSAGE_PAGE = 20

/** An Orca bot item waiting under Needs you: opens the bot's chat instead of a workspace terminal. */
export interface BotTarget {
  name: string
  chatId: string
  itemUid: string
}

/** A workspace in the waiting column: `agent-inbox ask` (or the person) put it there, or an Orca bot Needs you item. */
export interface WaitingItem {
  path: string
  /** The key the ask named, else the workspace name. */
  key: string
  repo: string
  /** What the agent needs, null when nothing says. */
  reason: string | null
  /** When it asked, null when the log has no open ask for the workspace. */
  since: number | null
  url: string | null
  /** Terminal handle of the agent that asked, else of any terminal in the workspace. */
  terminal: string | null
  /** Kept until marked handled though the agent resolved it: it got its answer and went on. */
  resumed: boolean
  /** Present when this item comes from Orca bot Needs you rather than a workspace ask. */
  bot?: BotTarget
}

/** An `agent-inbox notify` line: something happened, nothing waits. */
export interface InboxMessage {
  id: string
  at: number
  key: string
  text: string
  url: string | null
  /** The recorded point that sent it (`notify --point <id>`); null when its call named none. */
  point: string | null
  read: boolean
}

/** A point of the person's workflow that sends here, as `agent-inbox point add` recorded it. */
export interface WiredPoint {
  id: string
  /** ask: it shows under Waiting on you; notify: under Messages. */
  kind: 'ask' | 'notify'
  /** The key it sends, or a placeholder such as <ticket> when the key varies. */
  key: string
  when: string
  /** The file, script or automation that sends. */
  wiredIn: string
}

/** Where agents and people find the CLI and the guide; Wired points' prompts name the guide. */
export interface Setup {
  cli: string
  guide: string
  log: string
}

export interface Inbox {
  /** The waiting column; with asks kept until handled, also every ask the person has not marked handled. */
  waiting: WaitingItem[]
  /** The newest unread messages, then the newest read ones, as many of each as inbox.list asked for. */
  messages: InboxMessage[]
  /** Every unread and every read message inside the retention window, shown or not. */
  unreadCount: number
  readCount: number
  points: WiredPoint[]
  retentionDays: number
  /** Opening a message's link leaves it unread. */
  keepMessagesUntilRead: boolean
  /** The panel shows Recommended points, after Wired points. */
  showRecommendations: boolean
  /** The panel shows the point search above Messages and above Wired points. */
  showPointSearch: boolean
  language: Language
  setup: Setup
  /** First start without a log: the setup task waits on the person until they mark it handled. */
  setupPending: boolean
  /** Reading the board or installing the CLI failed; messages still come from the log. */
  error: string | null
}

export interface ActionResult {
  ok: boolean
  error?: string
}

declare module 'orca' {
  interface PluginRequests {
    /**
     * How many messages of each tab to send. A request answer stops at 1 MiB, so the worker sends at most that
     * many, cuts long texts and stops early when they would not fit.
     */
    /**
     * How many messages of each tab to send, and the point search the person typed: messages whose point id
     * contains it, in any case; absent or empty is every message. Ignored while the settings hide the search.
     */
    'inbox.list': { input: { unread: number; read: number; point?: string }; output: Inbox }
    /** Switches Orca to the terminal of the agent that asked, or opens the bot chat for a bot Needs you item. */
    'inbox.open': { input: { path: string; terminal: string | null; bot?: { name: string; chatId: string } }; output: ActionResult }
    /** `agent-inbox resolve`: back to the resolved column, comment cleared; a kept ask is handled. */
    'inbox.resolve': { input: { path: string; key: string }; output: ActionResult }
    /** Marks messages read; they move to the read history until the retention window drops them. */
    'inbox.read': { input: { ids: string[] }; output: ActionResult }
    /**
     * Marks every unread message up to `through`, the newest the panel showed, read: shown or not.
     * `point` narrows it to the Messages search, as `inbox.list` takes it, while the settings show the search.
     */
    'inbox.readAll': { input: { through: number; point?: string }; output: ActionResult }
    /** The setup task is handled; it does not come back. */
    'inbox.setupDone': { output: ActionResult }
    /**
     * Starts Orca's default agent with the prompt in the workspace selected in Orca and shows it, for Wired
     * points' Add a point, Align and Remove. Fails with `no-workspace` when none is selected.
     */
    'inbox.launch': { input: { prompt: string }; output: ActionResult }
    /** Records a recommended point (src/recommended.ts), which then works: no agent, no workflow file changes. */
    'inbox.addRecommended': { input: { id: string }; output: ActionResult }
    /** Removes the record of a recommended point, which stops it; it shows under Recommended points again. */
    'inbox.removeRecommended': { input: { id: string }; output: ActionResult }
    /** Stars REPO with the person's GitHub account through their gh CLI; fails when gh is missing or signed out. */
    'inbox.star': { output: ActionResult }
  }
  interface PluginPanelEvents {
    /** The log or the settings changed. */
    'inbox.changed': { at: number }
  }
}
