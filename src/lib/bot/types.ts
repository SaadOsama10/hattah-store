/** What the owner says about a whole category. It wins over the prices in the product data. */
export interface SectionInfo {
  name: string;
  words: string; // what customers call it, comma separated
  info: string;
}

export interface BotSettings {
  enabled: boolean;
  test_mode: boolean;
  test_usernames: string[];
  delivery_info: string;
  payment_info: string;
  extra_info: string;
  section_info: SectionInfo[];
  whatsapp: string;
  offer_enabled: boolean;
  offer_name: string;
  offer_price: number;
  offer_details: string;
  offer_product_ids: string[];
  auto_reply_texts: string[];
  daily_reply_limit: number;
  manual_pause_hours: number; // quiet time after the owner's last manual reply
  daily_budget_usd: number;
  budget_hit_on: string | null;
  last_error: string | null;
  last_error_at: string | null;
}

export type BotStatus = "active" | "stopped";
export type BotSource = "customer" | "bot" | "auto" | "manual";

export interface BotConversation {
  igsid: string;
  username: string | null;
  status: BotStatus;
  handoff_reason: string | null;
  handoff_at: string | null; // last time the customer was sent to WhatsApp; does not silence the bot
  complaint_at: string | null; // open alert, until the owner clears it
  complaint_reason: string | null;
  paused_until: string | null;
  greeted: boolean;
  address: "m" | "f" | null; // how the customer spoke about themself; null = stay neutral
  unknown_streak: number;
  failure_notified_at: string | null;
  last_inbound_at: string | null;
  updated_at: string;
}

export interface BotMessage {
  id: number;
  igsid: string;
  mid: string | null;
  source: BotSource;
  kind: "text" | "postback" | "attachment";
  text: string | null;
  context: string | null;
  media_key: string | null; // set when the message points at a story, post, ad or earlier message
  product_ids: string[] | null;
  handled: boolean;
  sent_at: string;
}

/** Something the bot could not answer. With an answer it is a fact the bot uses from then on. */
export interface BotQuestion {
  id: number;
  product_id: string | null; // null = about the store
  question: string;
  times: number;
  igsid: string | null; // the last conversation that asked, while it exists
  answer: string | null;
  for_store: boolean;
  status: "open" | "done";
  last_asked_at: string;
}

export interface BotUsage {
  day: string;
  cost_usd: number;
  calls: number;
  replies: number;
}

/** One line of the conversation as the model sees it. */
export type BotTurn = Pick<BotMessage, "source" | "kind" | "text" | "context"> & Partial<Pick<BotMessage, "media_key" | "product_ids">>;

export const istanbulDay = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(d);
