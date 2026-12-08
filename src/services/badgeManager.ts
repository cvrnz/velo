import { getCurrentWindow } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { getUnreadInboxCount } from "./db/threads";
import { useUIStore } from "@/stores/uiStore";

let lastCount = -1;

export async function updateBadgeCount(): Promise<void> {
  try {
    const count = await getUnreadInboxCount();
    const showBadge = useUIStore.getState().showBadge;
    // -2 stands for "badge hidden", so turning it back on redraws the count
    const key = showBadge ? count : -2;
    if (key === lastCount) return;
    lastCount = key;

    try {
      await getCurrentWindow().setBadgeCount(showBadge && count > 0 ? count : undefined);
    } catch {
      // badge count may not be supported on all platforms
    }

    const tooltip = count > 0 ? `Velo - ${count} unread` : "Velo";
    try {
      await invoke("set_tray_tooltip", { tooltip });
    } catch {
      // tray tooltip update is best-effort
    }
  } catch (err) {
    console.error("Failed to update badge count:", err);
  }
}
