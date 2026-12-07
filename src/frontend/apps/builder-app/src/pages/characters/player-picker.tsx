import { LockIcon, UserIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { usePlayers, useUnlockPlayer } from "@/lib/api/builder";
import { isAdmin, usePlayer } from "@/lib/player";

/**
 * Shows the "who's playing?" picker until this browser has a player name, then the page.
 */
export function PlayerGate({ children }: { children: ReactNode }) {
  const { player } = usePlayer();
  return player ? <>{children}</> : <PlayerPicker />;
}

export function PlayerPicker() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <Card>
        <CardHeader>
          <CardTitle className="font-heading text-2xl tracking-wide">{t("player.whosPlaying")}</CardTitle>
          <CardDescription>{t("player.pickerDescription")}</CardDescription>
        </CardHeader>
        <CardContent>
          <PlayerChooser />
        </CardContent>
      </Card>
    </div>
  );
}

/**
 * The players to pick from (a locked one asks for its password, unless the admin key is on) and a box for a new
 * name. Used on the characters page and in the top bar's player menu; `onChosen` runs once a player is picked.
 */
export function PlayerChooser({ onChosen }: { onChosen?: () => void }) {
  const { t } = useTranslation();
  const { player, setPlayer } = usePlayer();
  const { data } = usePlayers();
  const unlock = useUnlockPlayer();
  const [name, setName] = useState("");
  const [unlocking, setUnlocking] = useState<string | null>(null);
  const [password, setPassword] = useState("");

  const players = data?.players ?? [];
  const taken = players.some((p) => p.name.toLowerCase() === name.trim().toLowerCase() && p.locked);
  const pick = (playerName: string) => {
    setPlayer(playerName);
    onChosen?.();
  };

  function choose(playerName: string, locked: boolean) {
    // the master admin password opens every player
    if (!locked || isAdmin()) {
      pick(playerName);
      return;
    }
    setUnlocking(playerName);
    setPassword("");
    unlock.reset();
  }

  return (
    <div className="space-y-6">
      {players.length > 0 && (
        <div className="grid max-h-[50dvh] gap-2 overflow-y-auto">
          {players.map((p) => (
            <div key={p.name} className="space-y-2">
              <Button variant={p.name === player ? "secondary" : "outline"} className="h-auto w-full justify-between py-3" onClick={() => choose(p.name, p.locked)}>
                <span className="flex items-center gap-2">
                  {p.locked ? <LockIcon className="size-4" /> : <UserIcon className="size-4" />}
                  {p.name}
                  {p.name === player && <span className="text-xs text-muted-foreground">{t("player.playingNow")}</span>}
                </span>
                <span className="text-xs text-muted-foreground">
                  {p.locked ? t("player.locked") : t("player.characters", { count: p.characters })}
                </span>
              </Button>
              {unlocking === p.name && (
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    unlock.mutate({ name: p.name, password }, { onSuccess: () => pick(p.name) });
                  }}
                >
                  <Input
                    type="password"
                    autoFocus
                    autoComplete="current-password"
                    placeholder={t("player.passwordFor", { player: p.name })}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <Button type="submit" disabled={!password || unlock.isPending}>
                    {t("player.unlock")}
                  </Button>
                </form>
              )}
              {unlocking === p.name && unlock.isError && <p className="text-sm text-destructive">{t("player.wrongPassword")}</p>}
            </div>
          ))}
        </div>
      )}
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim() && !taken) pick(name.trim());
        }}
      >
        <label htmlFor="new-player" className="text-sm font-medium">
          {players.length > 0 ? t("player.addPlayer") : t("player.yourName")}
        </label>
        <div className="flex gap-2">
          <Input id="new-player" value={name} maxLength={64} placeholder={t("player.yourName")} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" disabled={!name.trim() || taken}>
            {t("player.continue")}
          </Button>
        </div>
        {taken && <p className="text-sm text-muted-foreground">{t("player.nameLocked")}</p>}
      </form>
    </div>
  );
}
