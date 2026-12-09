export type SocialPostStatus =
  | "composing"
  | "draft"
  | "approved"
  | "publishing"
  | "published"
  | "failed"
  | "skipped";

export interface SocialSlot {
  type: "feed" | "story" | "reel" | "carousel";
  time: string; // "HH:MM" Istanbul
}

export interface SocialSettingsRow {
  id: number;
  enabled: boolean;
  auto_approve: boolean;
  daily_slots: SocialSlot[];
  caption_languages: string[];
  hashtags_base: string[];
  excluded_product_ids: string[];
  jitter_minutes: number;
  /** undefined until migration 016 is applied */
  store_url?: string;
  /** undefined until migration 018 is applied; false = Instagram only (Instagram auto-shares to the Page) */
  publish_to_facebook?: boolean;
  /** Instagram location tag (Facebook Place id of Istanbul) */
  location_id?: string | null;
  consecutive_failures: number;
  last_error: string | null;
  auto_disabled_at: string | null;
  /** Heartbeat of /api/social/cron (migration 040); undefined/null until the first tick after it is applied */
  last_tick_at?: string | null;
  last_tick_note?: string | null;
  last_dispatch_at?: string | null;
}

export interface SocialPostWithProduct {
  id: string;
  product_id: string | null;
  post_type: "feed" | "story" | "reel" | "carousel";
  angle: "showcase" | "heritage" | "quote" | "offer";
  image_url: string | null;
  /** Reels only: the rendered MP4 until it is published (then removed from storage). */
  video_url?: string | null;
  /** Carousel slides (image URLs) */
  slides?: string[] | null;
  caption_full: string | null;
  design: { headline?: string; subline?: string } | null;
  scheduled_at: string;
  status: SocialPostStatus;
  ig_media_id: string | null;
  ig_permalink: string | null;
  fb_post_id: string | null;
  error: string | null;
  attempts: number;
  published_at: string | null;
  music_track?: string | null;
  /** Created in /admin/social/new */
  is_manual?: boolean;
  manual_params?: ManualParams | null;
  render_state?: "queued" | "running" | "ready" | "failed" | null;
  render_error?: string | null;
  render_updated_at?: string | null;
  products: { name_ar: string } | null;
}

export interface ManualParams {
  images: string[];
  text_mode: "ai" | "manual";
  music: string | null;
  op: "full" | "render";
  publish_now?: boolean;
}

export const STATUS_LABELS: Record<SocialPostStatus, string> = {
  composing: "قيد الإعداد",
  draft: "مسودة",
  approved: "معتمد",
  publishing: "قيد النشر",
  published: "منشور",
  failed: "فشل",
  skipped: "متجاهَل",
};

export const ANGLE_LABELS: Record<SocialPostWithProduct["angle"], string> = {
  showcase: "عرض المنتج",
  heritage: "حكاية التراث",
  quote: "اقتباس",
  offer: "السعر/العرض",
};
