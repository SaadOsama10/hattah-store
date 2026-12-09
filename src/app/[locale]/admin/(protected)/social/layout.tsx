import { SocialKillSwitch } from "@/components/admin/SocialKillSwitch";
import { getLatePosts, getSocialSettings } from "@/actions/social";

export const dynamic = "force-dynamic";

export default async function SocialLayout({ children }: { children: React.ReactNode }) {
  const [settings, late] = await Promise.all([getSocialSettings(), getLatePosts()]);
  return (
    <div className="space-y-8">
      <SocialKillSwitch
        enabled={settings.enabled}
        autoApprove={settings.auto_approve}
        autoDisabledAt={settings.auto_disabled_at}
        lastError={settings.last_error}
        failures={settings.consecutive_failures}
        late={late}
        lastTickAt={settings.last_tick_at ?? null}
        lastTickNote={settings.last_tick_note ?? null}
        lastDispatchAt={settings.last_dispatch_at ?? null}
      />
      {children}
    </div>
  );
}
