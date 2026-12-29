/**
 * Save and Discard for the builder. Opening the builder takes a snapshot of the character; what the player changes
 * shows at once (the sheet, the simulator), but is kept for good only when they press Save. Discard puts the character
 * back as it was when the builder was opened. Leaving the builder with unsaved changes asks which.
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import i18n from "@/i18n";
import { useBlocker } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiClient } from "@/lib/api-client";
import { useBuilderSession, useBuilderSessionActions } from "@/lib/api/builder";
import { unlockTokenHeader } from "@/lib/player";

const time = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" }) : "");

export function SaveBar({ characterId, name }: { characterId: string; name: string }) {
  const { t } = useTranslation();
  const session = useBuilderSession(characterId);
  const since = time(session.data?.since);
  const { start, save, discard } = useBuilderSessionActions(characterId);
  const [confirming, setConfirming] = useState(false);
  const changed = session.data?.changed ?? false;
  const busy = save.isPending || discard.isPending;
  const startSession = start.mutate;

  // the snapshot is taken when the builder opens (one already waiting to be saved or discarded is kept); the message
  // comes from i18n itself, so a language change does not start the session again
  useEffect(() => {
    startSession(undefined, { onError: (e) => toast.error(i18n.t("builder.save.startFailed"), { description: e.message }) });
  }, [characterId, startSession]);

  // leaving the builder: the server drops the snapshot when nothing changed (so that later changes from elsewhere, an
  // item the DM gives, are never taken for unsaved builder changes) and keeps it when something did
  useEffect(() => {
    const close = (beacon: boolean) => {
      if (!beacon) {
        apiClient.post(`/api/characters/${characterId}/builder/session/close`, {}).catch(() => {});
        return;
      }
      const tokens = unlockTokenHeader();
      fetch(`${import.meta.env.VITE_API_BASE ?? ""}/api/characters/${characterId}/builder/session/close`, {
        method: "POST",
        keepalive: true,
        headers: { "Content-Type": "application/json", ...(tokens ? { "X-Player-Token": tokens } : {}) },
        body: "{}",
      }).catch(() => {});
    };
    const onHide = () => close(true);
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      close(false);
    };
  }, [characterId]);

  // leaving with unsaved changes: within the app this asks; closing the tab gets the browser's own question
  const blocker = useBlocker(({ currentLocation, nextLocation }) => changed && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!changed) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);

  const doSave = (then?: () => void) =>
    save.mutate(undefined, {
      onSuccess: () => {
        toast.success(t("builder.save.saved", { name: name || t("builder.save.theCharacter") }));
        if (then) then();
        // still editing: a new snapshot from here
        else startSession();
      },
      onError: (e) => toast.error(t("builder.save.saveFailed"), { description: e.message }),
    });
  const doDiscard = (then?: () => void) =>
    discard.mutate(undefined, {
      onSuccess: () => {
        toast.success(t("builder.save.discarded"), { description: t("builder.save.backAt", { time: since }) });
        setConfirming(false);
        if (then) then();
        // still editing: a new snapshot from here
        else startSession();
      },
      onError: (e) => toast.error(t("builder.save.discardFailed"), { description: e.message }),
    });

  return (
    <>
      <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(0,0,0,0.15)] backdrop-blur">
        <div className="container mx-auto flex flex-wrap items-center justify-end gap-2 px-4 py-2.5">
          {/* nothing to say when nothing changed: the line stays for screen readers only. On a phone the warning takes
              its own line, so the buttons never squeeze it */}
          <p className={changed ? "w-full min-w-0 text-sm sm:w-auto sm:flex-1" : "sr-only"}>
            {changed ? (
              <>
                <span className="font-medium text-[var(--warning)]">{t("builder.save.unsaved")}</span>
                <span className="text-muted-foreground">{t("builder.save.unsavedSince", { time: since })}</span>
              </>
            ) : (
              t("builder.save.noUnsaved")
            )}
          </p>
          <Button variant="outline" size="sm" disabled={!changed || busy} onClick={() => setConfirming(true)}>
            {t("builder.save.discardChanges")}
          </Button>
          <Button size="sm" disabled={!changed || busy} onClick={() => doSave()}>
            {t("builder.save.save")}
          </Button>
        </div>
      </div>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("builder.save.discardTitle")}</DialogTitle>
            <DialogDescription>{t("builder.save.discardText", { name: name || t("builder.save.theCharacter"), time: since })}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)}>
              {t("builder.save.keepEditing")}
            </Button>
            <Button variant="destructive" disabled={busy} onClick={() => doDiscard()}>
              {t("builder.save.discardChanges")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={blocker.state === "blocked"} onOpenChange={(open) => !open && blocker.state === "blocked" && blocker.reset()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("builder.save.leaveTitle", { name: name || t("builder.save.thisCharacter") })}</DialogTitle>
            <DialogDescription>{t("builder.save.leaveText", { time: since })}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => blocker.state === "blocked" && blocker.reset()}>
              {t("builder.save.keepEditing")}
            </Button>
            <Button variant="destructive" disabled={busy} onClick={() => doDiscard(() => blocker.state === "blocked" && blocker.proceed())}>
              {t("builder.save.discard")}
            </Button>
            <Button disabled={busy} onClick={() => doSave(() => blocker.state === "blocked" && blocker.proceed())}>
              {t("builder.save.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
