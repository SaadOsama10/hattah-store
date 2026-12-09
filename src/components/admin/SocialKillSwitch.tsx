"use client";

import { useState, useTransition } from "react";
import { AlertTriangle, Power } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { setSocialEnabled } from "@/actions/social";
import { cn } from "@/lib/cn";

/** The system-wide kill switch, always on top of /admin/social, plus the red warning shown
 * when the publisher shut itself down after repeated failures. */
export function SocialKillSwitch({
  enabled,
  autoApprove,
  autoDisabledAt,
  lastError,
  failures,
  late = [],
  lastTickAt = null,
  lastTickNote = null,
  lastDispatchAt = null,
}: {
  enabled: boolean;
  autoApprove: boolean;
  autoDisabledAt: string | null;
  lastError: string | null;
  failures: number;
  late?: { id: string; minutes: number; name: string }[];
  lastTickAt?: string | null;
  lastTickNote?: string | null;
  lastDispatchAt?: string | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function toggle() {
    if (enabled && !confirm("إيقاف النشر والتوليد التلقائي بالكامل؟")) return;
    if (!enabled && !confirm(autoApprove ? "تشغيل النظام؟ المنشورات ستُنشر تلقائيًا في مواعيدها بدون مراجعة." : "تشغيل النظام؟ ستُنشر المنشورات المعتمدة فقط.")) return;
    setError(null);
    start(async () => {
      try {
        await setSocialEnabled(!enabled);
        router.refresh();
      } catch (e) {
        setError((e as Error).message);
      }
    });
  }

  // The real reason, when known: the trigger (pg_cron → /api/social/cron) leaves a heartbeat on every tick.
  const minutesAgo = (iso: string | null) => (iso ? Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000)) : null);
  const tickAge = minutesAgo(lastTickAt);
  const dispatchAge = minutesAgo(lastDispatchAt);
  const lateReason =
    tickAge === null
      ? "لا توجد نبضة مسجّلة من المشغّل بعد (pg_cron → /api/social/cron)."
      : tickAge > 15
        ? `المشغّل متوقف: آخر نبضة قبل ${tickAge} دقيقة. تحقّق من pg_cron في Supabase ومن CRON_SECRET في Vercel.`
        : `آخر نبضة للمشغّل قبل ${tickAge} دقيقة${lastTickNote ? ` — ${lastTickNote}` : ""}${dispatchAge !== null ? `. آخر إطلاق لتشغيل النشر قبل ${dispatchAge} دقيقة` : ""}. إن لم يُنشر خلال دقائق راجع GitHub Actions أو استخدم «انشر الآن».`;

  return (
    <div dir="rtl" className="space-y-3">
      {late.length > 0 && (
        <div className="flex items-start gap-3 rounded-2xl border-2 border-amber-500 bg-amber-500/10 p-4">
          <AlertTriangle className="mt-0.5 shrink-0 text-amber-500" size={22} />
          <div className="space-y-1 font-inter text-sm text-cream">
            <p className="font-bold text-amber-600">
              {late.length} {late.length === 1 ? "منشور متأخر" : "منشورات متأخرة"} أكثر من 20 دقيقة عن موعدها ولم تُنشر بعد
            </p>
            <ul className="text-cream-secondary">
              {late.slice(0, 5).map((p) => (
                <li key={p.id}>
                  {p.name || "—"} — متأخر {p.minutes} دقيقة
                </li>
              ))}
            </ul>
            <p className="text-cream-secondary">{lateReason}</p>
          </div>
        </div>
      )}
      {autoDisabledAt && !enabled && (
        <div className="flex items-start gap-3 rounded-2xl border-2 border-terracotta-deep bg-terracotta-deep/10 p-4">
          <AlertTriangle className="mt-0.5 shrink-0 text-terracotta-deep" size={22} />
          <div className="space-y-1 font-inter text-sm text-cream">
            <p className="font-bold text-terracotta-deep">تم إيقاف النشر التلقائي بسبب فشل متتالٍ ({failures} مرات)</p>
            {lastError && <p className="break-words text-cream-secondary">آخر خطأ: {lastError}</p>}
            <p className="text-cream-secondary">أصلِح السبب (مثلًا توكن Meta منتهٍ) ثم أعد التشغيل من المفتاح أدناه.</p>
          </div>
        </div>
      )}
      <button
        type="button"
        onClick={toggle}
        disabled={pending}
        className={cn(
          "flex w-full items-center justify-between gap-4 rounded-2xl border-2 px-6 py-5 text-start transition-colors disabled:opacity-60",
          enabled ? "border-forest bg-forest/10" : "border-terracotta-deep bg-terracotta-deep/10"
        )}
      >
        <span className="flex items-center gap-4">
          <Power size={32} className={enabled ? "text-forest" : "text-terracotta-deep"} />
          <span>
            <span className="block font-inter text-xl font-bold text-cream">
              {enabled ? "النظام يعمل" : "النظام متوقف"}
            </span>
            <span className="block font-inter text-sm text-cream-secondary/80">
              {enabled
                ? autoApprove
                  ? "التوليد والنشر تلقائيان بدون مراجعة — اضغط للإيقاف"
                  : "ينشر المنشورات المعتمدة فقط — اضغط للإيقاف"
                : "لا توليد ولا نشر — اضغط للتشغيل"}
            </span>
          </span>
        </span>
        <span className={cn("relative h-9 w-16 shrink-0 rounded-full", enabled ? "bg-forest" : "bg-cream/20")}>
          <span className={cn("absolute top-1 h-7 w-7 rounded-full bg-bg-primary shadow transition-all", enabled ? "start-8" : "start-1")} />
        </span>
      </button>
      {error && <p className="font-inter text-sm text-terracotta-deep">{error}</p>}
    </div>
  );
}
