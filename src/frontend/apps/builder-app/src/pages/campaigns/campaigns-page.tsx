import { useTranslation } from "react-i18next";
import { OrnamentalCorner } from "@/components/ornaments";
import { LockIcon, PlusIcon, ScrollTextIcon, UsersIcon } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useCampaignActions, useCampaigns } from "@/lib/api/campaigns";
import { usePlayer } from "@/lib/player";
import { textareaClass } from "./campaign-shared";

/** The campaigns: everyone sees that they exist; one with a password shows only its name until it is given. */
export function CampaignsPage() {
  const { t } = useTranslation();
  const { data, isLoading } = useCampaigns();
  const [creating, setCreating] = useState(false);
  return (
    <div className="container mx-auto max-w-5xl space-y-6 px-4 py-6 pb-24 3xl:max-w-7xl">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-heading text-3xl tracking-wide">{t("campaign.list.title")}</h1>
        {data && (
          <Button className="ms-auto" onClick={() => setCreating(true)}>
            <PlusIcon /> {t("campaign.list.new")}
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        {t("campaign.list.intro")}
      </p>
      {isLoading && <Spinner className="mx-auto size-5" />}
      {data && data.campaigns.length === 0 && (
        <p className="celestial-empty justify-center rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          {t("campaign.list.none")}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2 3xl:grid-cols-3">
        {data?.campaigns.map((c) => (
          <div key={c.id} className="relative [--ornament-corner-size:2.75rem]">
            <Link to={`/campaigns/${c.id}`} className="ornament-hover block h-full overflow-hidden rounded-[0.7rem] border border-[var(--ornament-line)] bg-card hover:bg-muted/40">
              {c.coverUrl ? (
                <img src={c.coverUrl} alt="" className="h-36 w-full object-cover" />
              ) : (
                <div className="flex h-36 items-center justify-center bg-muted">
                  <ScrollTextIcon className="size-8 text-muted-foreground" />
                </div>
              )}
              <div className="space-y-1 p-4">
                <p className="flex items-center gap-2 font-heading text-lg">
                  {c.name}
                  {c.locked && <LockIcon className="size-4 text-muted-foreground" aria-label={t("campaign.list.hasPassword")} />}
                  {c.dm && <span className="ms-auto rounded-full bg-primary/15 px-2 py-0.5 font-sans text-xs text-primary-text">{t("campaign.list.youRun")}</span>}
                </p>
                {c.dmName && <p className="text-xs text-muted-foreground">{t("campaign.list.dm", { name: c.dmName })}</p>}
                {c.canOpen ? (
                  <>
                    <p className="line-clamp-2 text-sm text-muted-foreground">{c.description}</p>
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                      <UsersIcon className="size-3.5" /> {t("campaign.list.inParty", { count: c.party.length })}
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">{t("campaign.list.locked")}</p>
                )}
              </div>
            </Link>
            <OrnamentalCorner corner="tl" />
          </div>
        ))}
      </div>
      {creating && <NewCampaign admin={data?.dm === true} onClose={() => setCreating(false)} />}
    </div>
  );
}

function NewCampaign({ onClose, admin }: { onClose: () => void; admin: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { create } = useCampaignActions();
  const { player } = usePlayer();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [dmName, setDmName] = useState(player ?? "");
  const [dmPassword, setDmPassword] = useState("");
  const passwordOk = dmPassword.length >= 6 || (admin && dmPassword.length === 0);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("campaign.list.new")}</DialogTitle>
          <DialogDescription>{t("campaign.list.newHint")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block space-y-1 text-sm font-medium">
            {t("favorites.name")}
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} autoFocus placeholder={t("campaign.list.namePlaceholder")} />
          </label>
          <label className="block space-y-1 text-sm font-medium">
            {t("campaign.list.description")}
            <textarea rows={4} className={textareaClass} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <label className="block space-y-1 text-sm font-medium">
            {t("campaign.list.dmName")}
            <Input value={dmName} onChange={(e) => setDmName(e.target.value)} maxLength={100} />
          </label>
          <label className="block space-y-1 text-sm font-medium">
            {t("campaign.list.dmPassword")}
            <span className="block text-xs font-normal text-muted-foreground">
              {t("campaign.list.dmPasswordHint")}
              {admin ? ` ${t("campaign.list.adminEmpty")}` : ""}
            </span>
            <Input type="password" autoComplete="new-password" value={dmPassword} onChange={(e) => setDmPassword(e.target.value)} />
          </label>
          <Button
            className="w-full"
            disabled={!name.trim() || !passwordOk || create.isPending}
            onClick={() =>
              create.mutate(
                { name, description, party: [], dmName, dmPassword },
                { onSuccess: (c) => navigate(`/campaigns/${c.id}`), onError: (e) => toast.error(t("campaign.list.createFailed"), { description: e.message }) },
              )
            }
          >
            {t("campaign.list.create")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
