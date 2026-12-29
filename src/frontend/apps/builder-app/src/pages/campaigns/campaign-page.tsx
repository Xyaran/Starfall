import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftIcon, ChevronDownIcon, CoinsIcon, CopyIcon, CrownIcon, DownloadIcon, EyeOffIcon, LockIcon, PencilIcon, PlusIcon, ScrollTextIcon, SearchIcon, SettingsIcon, SwordsIcon, Trash2Icon, UsersIcon } from "lucide-react";
import { lazy, Suspense, useId, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiClient } from "@/lib/api-client";
import { CampaignLockedError, downloadCampaignExport, unlockCampaignDm, useCampaign, useCampaignActions, type CampaignEntry, type CampaignView, type EntryKind, type PartyMember, type ItemHolder } from "@/lib/api/campaigns";
import { shrinkImage } from "@/lib/image";
import type { CompendiumLink } from "@/lib/lore/campaign-links";
import { gpValue, ledgerRows, partyFund, totalsByRecipient, type LedgerLine } from "@/lib/rules/ledger";
import { normalizeText } from "@/lib/rules/picker";
import { cn } from "@/lib/utils";
import { ItemPicker } from "@/components/item-picker";
import { DmNotes, EntryDialog, GiveDialog, Prose, ShareOutDialog, UnlockCampaign } from "./campaign-dialogs";
import { useCoinFormat, useRarityName } from "@/i18n/game-terms";
import { useContentNames } from "@/i18n/content-names";
import { CODEX_KINDS, textareaClass, useCampaignRestricted, useKindName, useWhereabouts } from "./campaign-shared";
import { PartySummary } from "./party-summary";
import { CampaignNotes } from "./campaign-notes";
import { campaignSessions, matchingSessions, useSessionLabel } from "./session-navigation";
import i18n from "@/i18n";

type Editing = { kind: EntryKind; entry?: CampaignEntry | null } | null;

/**
 * A campaign: its party and, in tabs, the sessions, the codex (people, places, factions, items, handouts), quests
 * and the ledger. The DM (master password) adds and edits everything and can look at it as a player sees it, which
 * asks the server as a player would; players see what the DM revealed and never the DM's notes.
 */
export function CampaignPage() {
  const { t } = useTranslation();
  const { id = "" } = useParams();
  const [asPlayer, setAsPlayer] = useState(false);
  const own = useCampaign(id, false);
  const player = useCampaign(id, true);
  const query = asPlayer ? player : own;
  const [editing, setEditing] = useState<Editing>(null);
  const [settings, setSettings] = useState(false);
  const [tab, setTab] = useState("sessions");
  const [unlocking, setUnlocking] = useState(false);

  if (query.error instanceof CampaignLockedError) {
    return (
      <div className="py-10">
        <UnlockCampaign campaignId={id} onUnlocked={() => void own.refetch()} />
      </div>
    );
  }
  if (query.error) return <p className="py-10 text-center text-sm text-destructive">{query.error.message}</p>;
  if (!query.data) return <Spinner className="mx-auto my-10 size-5" />;

  const view = query.data;
  const dm = own.data?.dm === true;
  const canEdit = dm && !asPlayer;
  const edit = (kind: EntryKind, entry?: CampaignEntry | null) => setEditing({ kind, entry });
  const nextSession = Math.max(0, ...view.entries.filter((e) => e.kind === "session").map((e) => e.number ?? 0)) + 1;

  return (
    <div className="container mx-auto max-w-5xl space-y-6 px-4 py-6 pb-24 3xl:max-w-7xl">
      <Link to="/campaigns" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" /> {t("campaign.list.title")}
      </Link>

      <header className="relative space-y-4">
        {!view.campaign.coverUrl && <span aria-hidden className="ornament-sprig" />}
        {view.campaign.coverUrl && <img src={view.campaign.coverUrl} alt="" className="max-h-56 w-full rounded-lg border object-cover" />}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <div className="min-w-0 flex-1">
            <h1 className="flex items-center gap-2 font-heading text-3xl tracking-wide">
              {view.campaign.name}
              {view.campaign.locked && <LockIcon className="size-5 text-muted-foreground" aria-label={t("campaign.list.hasPassword")} />}
            </h1>
            {view.campaign.dmName && <p className="text-sm text-muted-foreground">{t("campaign.list.dm", { name: view.campaign.dmName })}</p>}
            <Description text={view.campaign.description} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Player | DM: the DM side asks for the DM password (or the site's admin password) the first time */}
            <div role="tablist" aria-label={t("campaign.page.whoseView")} className="inline-flex rounded-md border p-0.5">
              <button
                type="button"
                role="tab"
                aria-selected={!dm || asPlayer}
                onClick={() => setAsPlayer(true)}
                className={cn("rounded px-3 py-1 text-sm", !dm || asPlayer ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}
              >
                <UsersIcon className="mr-1 inline size-3.5" /> {t("campaign.page.player")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={dm && !asPlayer}
                onClick={() => (dm ? setAsPlayer(false) : setUnlocking(true))}
                className={cn("rounded px-3 py-1 text-sm", dm && !asPlayer ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}
              >
                {dm ? <CrownIcon className="mr-1 inline size-3.5" /> : <LockIcon className="mr-1 inline size-3.5" />} {t("campaign.page.dm")}
              </button>
            </div>
            {dm && !asPlayer && (
              <Button variant="outline" size="sm" onClick={() => setSettings(true)}>
                <SettingsIcon /> {t("campaign.settings.title")}
              </Button>
            )}
          </div>
          <BecomeDm
            campaignId={id}
            open={unlocking}
            onOpenChange={setUnlocking}
            onDone={() => {
              setAsPlayer(false);
              void own.refetch();
            }}
          />
        </div>
        <Party party={view.party} />
      </header>

      <Tabs value={!canEdit && tab === "party" ? "sessions" : tab} onValueChange={setTab}>
        <TabsList className="max-w-full justify-start overflow-x-auto">
          {canEdit && <TabsTrigger value="party">{t("campaign.tabs.party")}</TabsTrigger>}
          <TabsTrigger value="sessions">{t("campaign.tabs.sessions")}</TabsTrigger>
          <TabsTrigger value="npcs">{t("campaign.tabs.npcs")}</TabsTrigger>
          <TabsTrigger value="encounters">{t("campaign.tabs.encounters")}</TabsTrigger>
          <TabsTrigger value="codex">{t("campaign.tabs.codex")}</TabsTrigger>
          <TabsTrigger value="quests">{t("campaign.tabs.quests")}</TabsTrigger>
          <TabsTrigger value="maps">{t("campaign.tabs.maps")}</TabsTrigger>
          <TabsTrigger value="items">{t("campaign.tabs.items")}</TabsTrigger>
          <TabsTrigger value="gold">{t("campaign.tabs.gold")}</TabsTrigger>
          <TabsTrigger value="notes">{t("campaign.tabs.notes")}</TabsTrigger>
        </TabsList>
        {canEdit && (
          <TabsContent value="party" className="mt-4">
            <h2 className="sr-only">{i18n.t("campaign.headings.party")}</h2>
            <PartySummary party={view.party} />
          </TabsContent>
        )}
        <TabsContent value="sessions" className="mt-4">
          <h2 className="sr-only">{i18n.t("campaign.headings.sessions")}</h2>
          <Sessions key={`${id}:${canEdit ? "dm" : "player"}`} view={view} canEdit={canEdit} onEdit={edit} />
        </TabsContent>
        <TabsContent value="npcs" className="mt-4">
          <h2 className="sr-only">{i18n.t("campaign.headings.npcs")}</h2>
          <Codex view={view} canEdit={canEdit} onEdit={edit} kinds={["npc"]} />
        </TabsContent>
        <TabsContent value="encounters" className="mt-4">
          <h2 className="sr-only">{i18n.t("campaign.headings.encounters")}</h2>
          <Encounters view={view} canEdit={canEdit} onEdit={edit} />
        </TabsContent>
        <TabsContent value="codex" className="mt-4">
          <h2 className="sr-only">{i18n.t("campaign.headings.codex")}</h2>
          <Codex view={view} canEdit={canEdit} onEdit={edit} kinds={CODEX_KINDS} />
        </TabsContent>
        <TabsContent value="quests" className="mt-4">
          <h2 className="sr-only">{i18n.t("campaign.headings.quests")}</h2>
          <Quests view={view} canEdit={canEdit} onEdit={edit} />
        </TabsContent>
        <TabsContent value="maps" className="mt-4">
          <h2 className="sr-only">{i18n.t("campaign.headings.maps")}</h2>
          <Maps view={view} canEdit={canEdit} onEdit={edit} />
        </TabsContent>
        <TabsContent value="items" className="mt-4">
          <h2 className="sr-only">{i18n.t("campaign.headings.items")}</h2>
          <MagicItems view={view} canEdit={canEdit} onEdit={edit} />
        </TabsContent>
        <TabsContent value="gold" className="mt-4">
          <h2 className="sr-only">{i18n.t("campaign.headings.ledger")}</h2>
          <Ledger view={view} canEdit={canEdit} onEdit={edit} />
        </TabsContent>
        <TabsContent value="notes" className="mt-4">
          <h2 className="sr-only">{i18n.t("campaign.headings.notes")}</h2>
          <CampaignNotes view={view} dmSide={canEdit} />
        </TabsContent>
      </Tabs>

      {editing && (
        <EntryDialog
          key={editing.entry?.id ?? editing.kind}
          campaignId={id}
          open
          onOpenChange={(o) => !o && setEditing(null)}
          kind={editing.kind}
          entry={editing.entry}
          party={view.party}
          nextNumber={nextSession}
          sort={view.entries.length}
          useHomebrew={view.campaign.useHomebrew}
        />
      )}
      {settings && <CampaignSettings view={view} onClose={() => setSettings(false)} />}
    </div>
  );
}

function Party({ party }: { party: PartyMember[] }) {
  const { t } = useTranslation();
  const names = useContentNames();
  if (party.length === 0) return <p className="text-sm text-muted-foreground">{t("campaign.page.noParty")}</p>;
  return (
    <div className="flex flex-wrap gap-2">
      {party.map((m) => {
        const card = (
          <span className={cn("flex items-center gap-2 rounded-lg border px-2 py-1.5", m.missing && "opacity-60")}>
            {m.portraitUrl ? (
              <img src={m.portraitUrl} alt="" className="size-9 rounded-md object-cover" />
            ) : (
              <span className="flex size-9 items-center justify-center rounded-md bg-muted">
                {m.locked ? <LockIcon className="size-4 text-muted-foreground" /> : <UsersIcon className="size-4 text-muted-foreground" />}
              </span>
            )}
            <span className="text-sm leading-tight">
              <span className="block font-medium">{m.name}</span>
              <span className="block text-xs text-muted-foreground">
                {m.missing ? t("campaign.page.removed") : [m.build && `${names.inText(m.build)}${m.level ? ` ${m.level}` : ""}`, m.playerName].filter(Boolean).join(" · ")}
              </span>
            </span>
          </span>
        );
        return m.missing || m.locked ? (
          <span key={m.characterId}>{card}</span>
        ) : (
          <Link key={m.characterId} to={`/characters/${m.characterId}/sheet`} className="hover:opacity-80">
            {card}
          </Link>
        );
      })}
    </div>
  );
}

interface TabProps {
  view: CampaignView;
  canEdit: boolean;
  onEdit: (kind: EntryKind, entry?: CampaignEntry | null) => void;
}

const CompendiumLinks = lazy(() => import("@/components/lore/compendium-picker").then((m) => ({ default: m.CompendiumLinks })));

/** An entry's links into the Compendium of Lore, with previews (players see them once the entry is revealed). */
function EntryLinks({ entry }: { entry: CampaignEntry }) {
  const links = entry.data.links as CompendiumLink[] | undefined;
  if (!links?.length) return null;
  return (
    <Suspense fallback={null}>
      <CompendiumLinks links={links} className="mt-2" />
    </Suspense>
  );
}

function HiddenBadge({ entry, canEdit }: { entry: CampaignEntry; canEdit: boolean }) {
  const { t } = useTranslation();
  if (!canEdit || entry.visible) return null;
  return (
    <Badge variant="outline" className="gap-1 border-amber-500/60 text-[var(--warning)]">
      <EyeOffIcon className="size-3" /> {t("campaign.page.hidden")}
    </Badge>
  );
}

function EditButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <Button size="icon-sm" variant="ghost" onClick={onClick} aria-label={label} className="ms-auto shrink-0">
      <PencilIcon />
    </Button>
  );
}

/** Copies an encounter to run again (hidden, planned, its fight as it was set up). */
function DuplicateEncounterButton({ campaignId, entry }: { campaignId: string; entry: CampaignEntry }) {
  const { duplicateEncounter } = useCampaignActions(campaignId);
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      disabled={duplicateEncounter.isPending}
      onClick={() =>
        duplicateEncounter.mutate(entry.id, {
          onSuccess: (copy) => toast.success(i18n.t("campaign.page.duplicated", { title: copy.title })),
          onError: (e) => toast.error(e.message),
        })
      }
      aria-label={i18n.t("campaign.page.duplicate", { name: entry.title })}
      title={i18n.t("campaign.page.duplicateHint")}
      className="shrink-0"
    >
      <CopyIcon />
    </Button>
  );
}

function Sessions({ view, canEdit, onEdit }: TabProps) {
  // Search only the current server-provided view. Never index the separately cached DM response.
  const { t } = useTranslation();
  const sessionLabel = useSessionLabel();
  const dmSide = canEdit && view.dm;
  const sessions = useMemo(() => campaignSessions(view.entries, dmSide), [view.entries, dmSide]);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(sessions.slice(0, 1).map((s) => s.id)));
  const shown = useMemo(() => matchingSessions(sessions, query, dmSide), [sessions, query, dmSide]);
  const prefix = useId();
  const search = useRef<HTMLInputElement>(null);
  const headings = useRef(new Map<string, HTMLButtonElement>());
  const toggle = (id: string) =>
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const jump = (id: string) => {
    if (!id) return;
    setExpanded((previous) => new Set(previous).add(id));
    requestAnimationFrame(() => {
      const heading = headings.current.get(id);
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView({ block: "start" });
    });
  };
  const backToNavigation = () => {
    search.current?.focus({ preventScroll: true });
    search.current?.scrollIntoView({ block: "center" });
  };
  return (
    <div className="space-y-3">
      <div className="space-y-3 rounded-lg border bg-card p-3 sm:p-4" aria-label={t("campaign.sessions.navigation")} role="search">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground" role="status">
            {query.trim() ? t("campaign.sessions.shownOf", { shown: shown.length, count: sessions.length }) : t("campaign.sessions.count", { count: sessions.length })}
          </p>
          {canEdit && (
            <Button size="sm" onClick={() => onEdit("session")}>
              <PlusIcon /> {t("campaign.sessions.add")}
            </Button>
          )}
        </div>
        {sessions.length > 0 && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="min-w-0 space-y-1 text-sm font-medium" htmlFor={`${prefix}-search`}>
                <span>{t("campaign.sessions.search")}</span>
                <Input
                  ref={search}
                  id={`${prefix}-search`}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={dmSide ? t("campaign.sessions.searchDm") : t("campaign.sessions.searchPlayer")}
                  aria-describedby={`${prefix}-hint`}
                />
              </label>
              <label className="min-w-0 space-y-1 text-sm font-medium" htmlFor={`${prefix}-jump`}>
                <span>{t("campaign.sessions.jump")}</span>
                <select
                  id={`${prefix}-jump`}
                  value=""
                  onChange={(e) => jump(e.target.value)}
                  disabled={shown.length === 0}
                  className="h-9 w-full min-w-0 truncate rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50 max-sm:min-h-11"
                >
                  <option value="">{t("campaign.sessions.choose")}</option>
                  {shown.map((s) => (
                    <option key={s.id} value={s.id}>
                      {sessionLabel(s)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p id={`${prefix}-hint`} className="text-xs text-muted-foreground">
              {dmSide ? t("campaign.sessions.hintDm") : t("campaign.sessions.hint")}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={shown.length === 0 || shown.every((s) => expanded.has(s.id))}
                onClick={() => setExpanded((previous) => new Set([...previous, ...shown.map((s) => s.id)]))}
              >
                {t("campaign.sessions.expand")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!shown.some((s) => expanded.has(s.id))}
                onClick={() =>
                  setExpanded((previous) => {
                    const next = new Set(previous);
                    for (const session of shown) next.delete(session.id);
                    return next;
                  })
                }
              >
                {t("campaign.sessions.collapse")}
              </Button>
              {query && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setQuery("");
                    search.current?.focus();
                  }}
                >
                  {t("campaign.sessions.clear")}
                </Button>
              )}
            </div>
          </>
        )}
      </div>
      {sessions.length === 0 && <p className="text-sm text-muted-foreground">{t("campaign.sessions.none")}</p>}
      {sessions.length > 0 && shown.length === 0 && (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{t("campaign.sessions.noMatch")}</p>
      )}
      {shown.map((s) => (
        <article key={s.id} data-ornament="corner" className="min-w-0 rounded-lg border border-[var(--ornament-faint)] bg-card p-3 sm:p-4" aria-labelledby={`${prefix}-${s.id}-heading`}>
          <div className="flex items-start gap-2">
            <h3 className="min-w-0 flex-1 font-heading text-lg">
              <button
                type="button"
                id={`${prefix}-${s.id}-heading`}
                ref={(node) => {
                  if (node) headings.current.set(s.id, node);
                  else headings.current.delete(s.id);
                }}
                aria-expanded={expanded.has(s.id)}
                aria-controls={`${prefix}-${s.id}-body`}
                onClick={() => toggle(s.id)}
                className="flex min-h-11 w-full scroll-mt-24 items-start gap-2 rounded-md py-1.5 text-left outline-none hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <ChevronDownIcon aria-hidden="true" className={cn("mt-1 size-4 shrink-0", !expanded.has(s.id) && "-rotate-90")} />
                <span className="min-w-0 break-words">
                  {s.number != null && <span className="text-muted-foreground">{t("campaign.sessions.number", { n: s.number })}</span>}
                  {s.title}
                </span>
              </button>
            </h3>
            {canEdit && <EditButton onClick={() => onEdit("session", s)} label={t("campaign.page.edit", { name: s.title })} />}
          </div>
          {(s.occurredOn || !s.visible) && (
            <div className="flex flex-wrap items-center gap-2 pl-6">
              {s.occurredOn && <span className="text-xs text-muted-foreground">{s.occurredOn}</span>}
              <HiddenBadge entry={s} canEdit={canEdit} />
            </div>
          )}
          <div id={`${prefix}-${s.id}-body`} hidden={!expanded.has(s.id)} className="min-w-0 break-words">
            {expanded.has(s.id) && (
              <>
                {s.imageUrl && <img src={s.imageUrl} alt="" className="mt-3 max-h-64 max-w-full rounded-md border object-cover" />}
                <Prose text={s.body} className="mt-2" />
                <EntryLinks entry={s} />
                {dmSide && <DmNotes text={s.dmNotes} />}
                <Button size="sm" variant="ghost" className="mt-3" onClick={backToNavigation}>
                  {t("campaign.sessions.back")}
                </Button>
              </>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}

/** A searchable grid of entries with pictures: the NPCs, or the codex's places, factions, items and handouts. */
function Codex({ view, canEdit, onEdit, kinds }: TabProps & { kinds: EntryKind[] }) {
  const { t } = useTranslation();
  const kindName = useKindName();
  const [kind, setKind] = useState<EntryKind | "all">("all");
  const CODEX_KINDS = kinds;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<CampaignEntry | null>(null);
  const q = normalizeText(query);
  const entries = view.entries
    .filter((e) => CODEX_KINDS.includes(e.kind) && (kind === "all" || e.kind === kind))
    .filter((e) => !q || normalizeText(`${e.title} ${e.body} ${e.data.status ?? ""}`).includes(q))
    .sort((a, b) => a.title.localeCompare(b.title));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {CODEX_KINDS.length > 1 && (["all", ...CODEX_KINDS] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
            className={cn("rounded-full border px-3 py-1 text-sm", kind === k ? "border-primary bg-primary/10" : "text-muted-foreground hover:text-foreground")}
          >
            {k === "all" ? t("campaign.codex.all") : t(`campaign.kindsPlural.${k}`)}
          </button>
        ))}
        <div className="relative min-w-40 flex-1">
          <SearchIcon className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("campaign.codex.search")} className="h-8 pl-8" aria-label={t("campaign.codex.searchLabel")} />
        </div>
        {canEdit && (
          <Button size="sm" onClick={() => onEdit(kind === "all" ? CODEX_KINDS[0] : kind)}>
            <PlusIcon /> {CODEX_KINDS.length === 1 ? t(`campaign.codex.addOne.${CODEX_KINDS[0]}`) : t("campaign.ui.add")}
          </Button>
        )}
      </div>
      {entries.length === 0 && <p className="text-sm text-muted-foreground">{t("campaign.codex.empty")}</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {entries.map((e) => (
          <button key={e.id} type="button" onClick={() => setOpen(e)} className="flex min-w-0 gap-3 rounded-lg border p-3 text-left hover:bg-muted/50">
            {e.imageUrl ? (
              <img src={e.imageUrl} alt="" className="size-16 shrink-0 rounded-md object-cover" />
            ) : (
              <span className="flex size-16 shrink-0 items-center justify-center rounded-md bg-muted">
                <ScrollTextIcon className="size-5 text-muted-foreground" />
              </span>
            )}
            <span className="min-w-0 flex-1 space-y-1">
              <span className="block break-words font-medium">{e.title}</span>
              {typeof e.data.role === "string" && e.data.role && <span className="block text-xs text-muted-foreground">{e.data.role}</span>}
              <span className="flex flex-wrap gap-1">
                {CODEX_KINDS.length > 1 && <Badge variant="secondary">{kindName(e.kind)}</Badge>}
                {typeof e.data.status === "string" && e.data.status && (
                  <Badge variant="outline" className="max-w-full truncate" title={e.data.status}>
                    {e.data.status}
                  </Badge>
                )}
                <HiddenBadge entry={e} canEdit={canEdit} />
              </span>
              <span className="line-clamp-2 block text-xs text-muted-foreground">{e.body}</span>
            </span>
          </button>
        ))}
      </div>
      {open && (
        <Dialog open onOpenChange={(o) => !o && setOpen(null)}>
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
            <DialogHeader>
              <DialogTitle>{open.title}</DialogTitle>
              <DialogDescription>
                {[kindName(open.kind), open.data.role, open.data.status].filter((x) => typeof x === "string" && x).join(" · ")}
              </DialogDescription>
            </DialogHeader>
            {open.imageUrl && <img src={open.imageUrl} alt="" className="max-h-80 w-full rounded-md border object-contain" />}
            <Prose text={open.body} />
            <EntryLinks entry={open} />
            <DmNotes text={open.dmNotes} />
            {canEdit && (
              <Button
                variant="outline"
                onClick={() => {
                  onEdit(open.kind, open);
                  setOpen(null);
                }}
              >
                <PencilIcon /> {t("campaign.codex.edit")}
              </Button>
            )}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

const ENCOUNTER_STATES = ["planned", "done", "skipped"] as const;

/** Encounters: what the players see, the creatures and where; the DM's tactics apart. */
function Encounters({ view, canEdit, onEdit }: TabProps) {
  const { t } = useTranslation();
  const encounters = view.entries.filter((e) => e.kind === "encounter");
  return (
    <div className="space-y-4">
      {canEdit && (
        <Button size="sm" onClick={() => onEdit("encounter")}>
          <PlusIcon /> {t("campaign.encounters.add")}
        </Button>
      )}
      {encounters.length === 0 && <p className="text-sm text-muted-foreground">{t("campaign.encounters.none")}</p>}
      {ENCOUNTER_STATES.map((state) => {
        const title = t(`campaign.dialog.encounterStatus.${state}`);
        const list = encounters.filter((e) => (e.data.status ?? "planned") === state).sort((a, b) => a.sort - b.sort || a.title.localeCompare(b.title));
        if (list.length === 0) return null;
        return (
          <section key={state} className="space-y-2">
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</h3>
            {list.map((e) => (
              <article key={e.id} className={cn("flex gap-3 rounded-lg border p-3", state !== "planned" && "bg-muted/40")}>
                {e.imageUrl && <img src={e.imageUrl} alt="" className="size-24 shrink-0 rounded-md border object-cover" />}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-medium">{e.title}</h4>
                    {typeof e.data.location === "string" && e.data.location && <span className="text-xs text-muted-foreground">{e.data.location}</span>}
                    <HiddenBadge entry={e} canEdit={canEdit} />
                    {canEdit && <EditButton onClick={() => onEdit("encounter", e)} label={t("campaign.page.edit", { name: e.title })} />}
                    {canEdit && <DuplicateEncounterButton campaignId={view.campaign.id} entry={e} />}
                    <Button asChild size="sm" variant={canEdit ? "default" : "outline"} className="h-7">
                      <Link to={`/campaigns/${view.campaign.id}/fight/${e.id}`}>
                        <SwordsIcon /> {canEdit ? t("campaign.encounters.run") : t("campaign.encounters.follow")}
                      </Link>
                    </Button>
                  </div>
                  {typeof e.data.creatures === "string" && e.data.creatures.trim() && (
                    <p className="mt-1 text-sm">
                      <span className="text-muted-foreground">{t("campaign.encounters.creatures")}</span>
                      {e.data.creatures.split("\n").map((c) => c.trim()).filter(Boolean).join(", ")}
                    </p>
                  )}
                  <Prose text={e.body} className="mt-1" />
                  <EntryLinks entry={e} />
                  <DmNotes text={e.dmNotes} />
                </div>
              </article>
            ))}
          </section>
        );
      })}
    </div>
  );
}

const QUEST_STATES = ["open", "done", "failed"] as const;

function Quests({ view, canEdit, onEdit }: TabProps) {
  const { t } = useTranslation();
  const quests = view.entries.filter((e) => e.kind === "quest");
  return (
    <div className="space-y-4">
      {canEdit && (
        <Button size="sm" onClick={() => onEdit("quest")}>
          <PlusIcon /> {t("campaign.quests.add")}
        </Button>
      )}
      {quests.length === 0 && <p className="text-sm text-muted-foreground">{t("campaign.quests.none")}</p>}
      {QUEST_STATES.map((state) => {
        const title = t(`campaign.dialog.questStatus.${state}`);
        const list = quests.filter((q) => (q.data.status ?? "open") === state);
        if (list.length === 0) return null;
        return (
          <section key={state} className="space-y-2">
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</h3>
            {list.map((q) => (
              <article key={q.id} className={cn("rounded-lg border p-3", state !== "open" && "bg-muted/40")}>
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className={cn("font-medium", state === "done" && "line-through decoration-muted-foreground/60")}>{q.title}</h4>
                  <HiddenBadge entry={q} canEdit={canEdit} />
                  {canEdit && <EditButton onClick={() => onEdit("quest", q)} label={t("campaign.page.edit", { name: q.title })} />}
                </div>
                <Prose text={q.body} className="mt-1" />
                <EntryLinks entry={q} />
                <DmNotes text={q.dmNotes} />
              </article>
            ))}
          </section>
        );
      })}
    </div>
  );
}

function toLine(e: CampaignEntry): LedgerLine {
  return {
    id: e.id,
    title: e.title,
    occurredOn: e.occurredOn,
    sort: e.sort,
    coins: (e.data.coins ?? {}) as LedgerLine["coins"],
    to: typeof e.data.to === "string" ? e.data.to : "party",
    items: Array.isArray(e.data.items) ? (e.data.items as string[]) : [],
  };
}

function Ledger({ view, canEdit, onEdit }: TabProps) {
  const { t } = useTranslation();
  const { format: formatCoins } = useCoinFormat();
  const lang = useTranslation().i18n.language;
  const entries = useMemo(() => view.entries.filter((e) => e.kind === "ledger"), [view.entries]);
  const lines = useMemo(() => entries.map(toLine), [entries]);
  const rows = ledgerRows(lines);
  const fund = partyFund(lines);
  const totals = totalsByRecipient(lines);
  const [sharing, setSharing] = useState(false);
  const [givingCoins, setGivingCoins] = useState(false);
  const nameOf = (to: string) => (to === "party" ? t("campaign.ledger.fund") : to === "other" ? t("campaign.dialog.someoneElse") : (view.party.find((p) => p.characterId === to)?.name ?? t("campaign.ledger.gone")));
  const byId = new Map(entries.map((e) => [e.id, e]));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-stretch gap-3">
        <div className="rounded-lg border px-4 py-3">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <CoinsIcon className="size-3.5" /> {t("campaign.ledger.fund")}
          </p>
          <p className="text-xl font-semibold tabular-nums">{formatCoins(fund)}</p>
          <p className="text-xs text-muted-foreground tabular-nums">{t("campaign.ledger.worth", { gp: gpValue(fund).toLocaleString(lang) })}</p>
        </div>
        {view.party
          .filter((p) => totals.has(p.characterId))
          .map((p) => {
            const total = totals.get(p.characterId)!;
            return (
              <div key={p.characterId} className="rounded-lg border px-4 py-3">
                <p className="text-xs text-muted-foreground">{t("campaign.ledger.hasHad", { name: p.name })}</p>
                <p className="font-medium tabular-nums">{formatCoins(total.coins)}</p>
                {total.items.length > 0 && <p className="max-w-56 truncate text-xs text-muted-foreground">{total.items.join(", ")}</p>}
              </div>
            );
          })}
        {canEdit && (
          <div className="ms-auto flex flex-wrap items-start gap-2">
            <Button size="sm" onClick={() => onEdit("ledger")}>
              <PlusIcon /> {t("campaign.ledger.addLine")}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setSharing(true)} disabled={view.party.length === 0 || gpValue(fund) <= 0}>
              {t("campaign.ledger.shareOut")}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setGivingCoins(true)} disabled={view.party.length === 0}>
              {t("campaign.give.coinsTitle")}
            </Button>
          </div>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("campaign.ledger.none")}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">{t("campaign.ledger.date")}</th>
                <th className="px-3 py-2 font-medium">{t("campaign.ledger.what")}</th>
                <th className="px-3 py-2 font-medium">{t("campaign.dialog.for")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("campaign.ui.coins")}</th>
                <th className="px-3 py-2 font-medium">{t("campaign.dialog.items")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("campaign.ledger.fundAfter")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("campaign.ledger.approxGp")}</th>
                {canEdit && (
                  <th>
                    <span className="sr-only">{t("campaign.ledger.editColumn")}</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map(({ line, balance, balanceGp }) => {
                const entry = byId.get(line.id)!;
                const gp = gpValue(line.coins);
                return (
                  <tr key={line.id} className="align-top">
                    <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{line.occurredOn}</td>
                    <td className="px-3 py-2">
                      {line.title}
                      {entry.body && <span className="block text-xs text-muted-foreground">{entry.body}</span>}
                      {entry.dmNotes && <span className="block text-xs text-[var(--warning)]">{t("campaign.list.dm", { name: entry.dmNotes })}</span>}
                    </td>
                    <td className="px-3 py-2">{nameOf(line.to)}</td>
                    <td className={cn("whitespace-nowrap px-3 py-2 text-right tabular-nums", gp < 0 ? "text-destructive" : gp > 0 ? "text-[var(--success)]" : "")}>
                      {formatCoins(line.coins, true)}
                    </td>
                    <td className="px-3 py-2 text-xs">{line.items.join(", ")}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{line.to === "party" ? formatCoins(balance) : ""}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-muted-foreground">{line.to === "party" ? balanceGp.toLocaleString(lang) : ""}</td>
                    {canEdit && (
                      <td className="px-1 py-1">
                        <EditButton onClick={() => onEdit("ledger", entry)} label={t("campaign.page.edit", { name: line.title })} />
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {sharing && <ShareOutDialog campaignId={view.campaign.id} open onOpenChange={setSharing} fund={fund} party={view.party} />}
      {givingCoins && <GiveDialog campaignId={view.campaign.id} open onOpenChange={setGivingCoins} party={view.party} coinsOnly />}
    </div>
  );
}

/** Maps of the campaign, each shown to the players once the DM reveals it. */
function Maps({ view, canEdit, onEdit }: TabProps) {
  const { t } = useTranslation();
  const maps = view.entries.filter((e) => e.kind === "map").sort((a, b) => a.sort - b.sort || a.title.localeCompare(b.title));
  const [open, setOpen] = useState<CampaignEntry | null>(null);
  return (
    <div className="space-y-3">
      {canEdit && (
        <Button size="sm" onClick={() => onEdit("map")}>
          <PlusIcon /> {t("campaign.maps.add")}
        </Button>
      )}
      {maps.length === 0 && <p className="text-sm text-muted-foreground">{t("campaign.maps.none")}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {maps.map((m) => (
          <figure key={m.id} className="overflow-hidden rounded-lg border">
            <button type="button" onClick={() => setOpen(m)} className="block w-full" aria-label={t("campaign.maps.open", { name: m.title })}>
              {m.imageUrl ? <img src={m.imageUrl} alt={m.title} className="aspect-video w-full object-cover" /> : <span className="flex aspect-video items-center justify-center bg-muted text-sm text-muted-foreground">{t("campaign.maps.noPicture")}</span>}
            </button>
            <figcaption className="flex flex-wrap items-center gap-2 p-3">
              <span className="font-medium">{m.title}</span>
              <HiddenBadge entry={m} canEdit={canEdit} />
              {canEdit && <EditButton onClick={() => onEdit("map", m)} label={t("campaign.page.edit", { name: m.title })} />}
              <Prose text={m.body} className="w-full text-muted-foreground" />
              <EntryLinks entry={m} />
              <div className="w-full">
                <DmNotes text={m.dmNotes} />
              </div>
            </figcaption>
          </figure>
        ))}
      </div>
      {open && (
        <Dialog open onOpenChange={(o) => !o && setOpen(null)}>
          <DialogContent className="max-h-[95dvh] w-[min(96vw,1400px)] max-w-none overflow-auto sm:max-w-none">
            <DialogHeader>
              <DialogTitle>{open.title}</DialogTitle>
              <DialogDescription>
                {open.imageUrl && (
                  <a href={open.imageUrl} target="_blank" rel="noreferrer" className="underline">
                    {t("campaign.maps.fullSize")}
                  </a>
                )}
              </DialogDescription>
            </DialogHeader>
            {open.imageUrl && <img src={open.imageUrl} alt={open.title} className="w-full rounded-md" />}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

/**
 * The campaign's own magic items (the DM's homebrew, with pictures), which never show up when players build
 * characters; the DM gives them (or items of the books) to party members, straight into their equipment.
 */
function MagicItems({ view, canEdit, onEdit }: TabProps) {
  const { t } = useTranslation();
  const rarityName = useRarityName();
  const [show, setShow] = useState("all");
  const holdersOf = (e: CampaignEntry) => (view.carried ?? []).filter((h) => h.entryId === e.id);
  const items = view.entries
    .filter((e) => e.kind === "magicitem")
    .filter((e) => {
      const holders = holdersOf(e);
      if (show === "all") return true;
      if (show === "carried") return holders.length > 0;
      if (show.startsWith("char:")) return holders.some((h) => h.characterId === show.slice(5));
      return holders.length === 0 && (typeof e.data.whereabouts === "string" ? e.data.whereabouts : "") === show.slice(6);
    })
    .sort((a, b) => a.title.localeCompare(b.title));
  const [giving, setGiving] = useState<CampaignEntry | null>(null);
  const [picking, setPicking] = useState(false);
  const [book, setBook] = useState<{ elementId: string; baseElementId?: string | null; name: string } | null>(null);
  const [open, setOpen] = useState<CampaignEntry | null>(null);
  const restricted = useCampaignRestricted(view.campaign.useHomebrew);
  return (
    <div className="space-y-3">
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => onEdit("magicitem")}>
            <PlusIcon /> {t("campaign.items.new")}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setPicking(true)} disabled={view.party.length === 0}>
            {t("campaign.items.giveBook")}
          </Button>
        </div>
      )}
      <label className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">{t("campaign.items.show")}</span>
        <select value={show} onChange={(e) => setShow(e.target.value)} className="h-8 rounded-md border bg-background px-2 text-sm">
          <option value="all">{t("campaign.items.every")}</option>
          <option value="carried">{t("campaign.items.carriedParty")}</option>
          {view.party
            .filter((p) => !p.missing)
            .map((p) => (
              <option key={p.characterId} value={`char:${p.characterId}`}>
                {t("campaign.items.carriedBy", { names: p.name })}
              </option>
            ))}
          <option value="where:stash">{t("campaign.whereabouts.stash")}</option>
          {canEdit && <option value="where:">{t("campaign.whereabouts.notFound")}</option>}
        </select>
      </label>
      {items.length === 0 && <p className="text-sm text-muted-foreground">{canEdit ? t("campaign.items.emptyDm") : t("campaign.items.empty")}</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((it) => (
          <article key={it.id} className="flex flex-col rounded-lg border">
            <button type="button" onClick={() => setOpen(it)} className="flex gap-3 p-3 text-left">
              {it.imageUrl ? (
                <img src={it.imageUrl} alt="" className="size-20 shrink-0 rounded-md object-cover" />
              ) : (
                <span className="flex size-20 shrink-0 items-center justify-center rounded-md bg-muted">
                  <ScrollTextIcon className="size-5 text-muted-foreground" />
                </span>
              )}
              <span className="min-w-0 space-y-1">
                <span className="block font-medium">{it.title}</span>
                <span className="block text-xs italic text-muted-foreground">
                  {[it.data.category, typeof it.data.rarity === "string" ? rarityName(it.data.rarity) : null, it.data.attunement ? `${t("builder.equipment.requiresAttunement")}${/^yes$/i.test(String(it.data.attunement)) ? "" : ` ${it.data.attunement}`}` : null]
                    .filter(Boolean)
                    .join(", ")}
                </span>
                <Whereabouts entry={it} holders={holdersOf(it)} canEdit={canEdit} />
                {canEdit && typeof it.data.bookName === "string" && <span className="block text-xs text-muted-foreground">{t("campaign.items.givenAs", { name: it.data.bookName })}</span>}
                <HiddenBadge entry={it} canEdit={canEdit} />
                <span className="line-clamp-2 block text-xs text-muted-foreground">{it.body}</span>
              </span>
            </button>
            {canEdit && (
              <div className="mt-auto flex gap-2 border-t p-2">
                <Button size="sm" variant="outline" onClick={() => setGiving(it)} disabled={view.party.length === 0}>
                  {t("campaign.items.giveTo")}
                </Button>
                <EditButton onClick={() => onEdit("magicitem", it)} label={t("campaign.page.edit", { name: it.title })} />
              </div>
            )}
          </article>
        ))}
      </div>
      {open && (
        <Dialog open onOpenChange={(o) => !o && setOpen(null)}>
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
            <DialogHeader>
              <DialogTitle>{open.title}</DialogTitle>
              <DialogDescription>{[open.data.category, typeof open.data.rarity === "string" ? rarityName(open.data.rarity) : null].filter(Boolean).join(", ")}</DialogDescription>
            </DialogHeader>
            {open.imageUrl && <img src={open.imageUrl} alt="" className="max-h-80 w-full rounded-md border object-contain" />}
            <Whereabouts entry={open} holders={holdersOf(open)} canEdit={canEdit} />
            <Prose text={open.body} />
            <EntryLinks entry={open} />
            <DmNotes text={open.dmNotes} />
          </DialogContent>
        </Dialog>
      )}
      {giving && <GiveDialog campaignId={view.campaign.id} open onOpenChange={(o) => !o && setGiving(null)} party={view.party} item={giving} />}
      {book && <GiveDialog campaignId={view.campaign.id} open onOpenChange={(o) => !o && setBook(null)} party={view.party} book={book} />}
      <ItemPicker
        open={picking}
        onOpenChange={setPicking}
        restrictedSources={restricted}
        onAdd={(add) => {
          if (!add.item) {
            toast.info(t("campaign.items.ownHint"));
            return;
          }
          setPicking(false);
          setBook({ elementId: add.item.id, baseElementId: add.baseElementId ?? null, name: add.item.name });
        }}
      />
    </div>
  );
}

/** Who carries a magic item (from the party's equipment), or where the DM says it is. */
function Whereabouts({ entry, holders, canEdit }: { entry: CampaignEntry; holders: ItemHolder[]; canEdit: boolean }) {
  const { t } = useTranslation();
  const { labelOf } = useWhereabouts();
  if (holders.length > 0) {
    return (
      <span className="flex items-center gap-1 text-xs font-medium text-[var(--success)]">
        <UsersIcon className="size-3.5 shrink-0" />
        {t("campaign.items.carriedBy", { names: holders.map((h) => (h.quantity > 1 ? `${h.name} (×${h.quantity})` : h.name)).join(", ") })}
      </span>
    );
  }
  const where = typeof entry.data.whereabouts === "string" ? entry.data.whereabouts : "";
  if (!where && !canEdit) return null;
  return <span className="block text-xs text-muted-foreground">{labelOf(where)}</span>;
}

/** The campaign's description: on a phone its first lines and "Read more", so the tabs are not a long scroll away. */
function Description({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const { t } = useTranslation();
  const long = text.length > 400;
  return (
    <div className="mt-1">
      <div className={cn("relative", long && !open && "max-h-40 overflow-hidden sm:max-h-none sm:overflow-visible")}>
        <Prose text={text} level={2} className="text-muted-foreground" />
        {long && !open && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-background to-transparent sm:hidden" />}
      </div>
      {long && (
        <button type="button" className="mt-1 text-sm underline sm:hidden" onClick={() => setOpen((o) => !o)}>
          {open ? t("campaign.page.showLess") : t("campaign.page.readMore")}
        </button>
      )}
    </div>
  );
}

/** The DM side, locked: the campaign's DM password (or the site's admin password) opens it on this device. */
function BecomeDm({ campaignId, open, onOpenChange, onDone }: { campaignId: string; open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  const [password, setPassword] = useState("");
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true);
    try {
      await unlockCampaignDm(campaignId, password);
      toast.success(t("campaign.becomeDm.opened"));
      setPassword("");
      onOpenChange(false);
      onDone();
    } catch {
      toast.error(t("campaign.becomeDm.wrong"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("campaign.becomeDm.title")}</DialogTitle>
          <DialogDescription>{t("campaign.becomeDm.description")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} aria-label={t("campaign.list.dmPassword")} />
          <Button type="submit" className="w-full" disabled={!password || busy}>
            {t("campaign.becomeDm.open")}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Name, description, cover, party, homebrew, password; deleting the campaign. */
function CampaignSettings({ view, onClose }: { view: CampaignView; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const actions = useCampaignActions(view.campaign.id);
  const [name, setName] = useState(view.campaign.name);
  const [description, setDescription] = useState(view.campaign.description);
  const [coverUrl, setCoverUrl] = useState(view.campaign.coverUrl ?? null);
  const [party, setParty] = useState<string[]>(view.campaign.party);
  const [useHomebrew, setUseHomebrew] = useState(view.campaign.useHomebrew ?? false);
  const [password, setPassword] = useState("");
  const [dmName, setDmName] = useState(view.campaign.dmName ?? "");
  const [dmPassword, setDmPassword] = useState("");
  const [exporting, setExporting] = useState(false);
  const characters = useQuery({
    queryKey: ["campaign-settings-characters"],
    queryFn: () => apiClient.get<{ characters: { characterId: string; name: string; playerName: string }[] }>("/api/characters"),
  });
  const failed = (e: Error) => toast.error(t("campaign.ui.saveFailed"), { description: e.message });

  async function cover(file: File | undefined) {
    if (!file) return;
    try {
      setCoverUrl((await actions.uploadImage(await shrinkImage(file, 1600))).url);
    } catch (e) {
      failed(e as Error);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("campaign.settings.title")}</DialogTitle>
          <DialogDescription>{t("campaign.settings.description")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <label className="block space-y-1 text-sm font-medium">
            {t("campaign.settings.name")}
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
          </label>
          <label className="block space-y-1 text-sm font-medium">
            {t("campaign.settings.descriptionField")}
            <textarea rows={4} className={textareaClass} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <div className="flex items-center gap-2 text-sm">
            {coverUrl && <img src={coverUrl} alt="" className="h-12 w-20 rounded border object-cover" />}
            <label className="relative cursor-pointer rounded-md border px-3 py-1.5 hover:bg-muted focus-within:ring-2 focus-within:ring-ring">
              {coverUrl ? t("campaign.settings.changeCover") : t("campaign.settings.addCover")}
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => cover(e.target.files?.[0])} />
            </label>
            {coverUrl && (
              <Button size="sm" variant="ghost" onClick={() => setCoverUrl(null)}>
                {t("campaign.settings.remove")}
              </Button>
            )}
          </div>
          <div className="space-y-1">
            <p className="text-sm font-medium">{t("campaign.tabs.party")}</p>
            <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-2">
              {(characters.data?.characters ?? []).map((c) => (
                <label key={c.characterId} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={party.includes(c.characterId)}
                    onChange={(e) => setParty(e.target.checked ? [...party, c.characterId] : party.filter((x) => x !== c.characterId))}
                  />
                  {c.name} <span className="text-xs text-muted-foreground">{c.playerName}</span>
                </label>
              ))}
            </div>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={useHomebrew} onChange={(e) => setUseHomebrew(e.target.checked)} />
            <span>
              <span className="font-medium">{t("campaign.settings.homebrew")}</span>
              <span className="block text-xs text-muted-foreground">
                {t("campaign.settings.homebrewHint")}
              </span>
            </span>
          </label>
          <Button
            className="w-full"
            disabled={!name.trim() || actions.update.isPending}
            onClick={() =>
              actions.update.mutate(
                { name, description, coverUrl, party, useHomebrew },
                {
                  onSuccess: () => {
                    toast.success(t("campaign.saved"));
                    onClose();
                  },
                  onError: failed,
                },
              )
            }
          >
            {t("campaign.ui.save")}
          </Button>

          <div className="space-y-2 rounded-md border p-3">
            <p className="flex items-center gap-1.5 text-sm font-medium">
              <LockIcon className="size-4" /> {view.campaign.locked ? t("campaign.settings.passwordSet") : t("campaign.settings.passwordNone")}
            </p>
            <p className="text-xs text-muted-foreground">{t("campaign.settings.passwordHint")}</p>
            <div className="flex gap-2">
              <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t("campaign.settings.newPassword")} aria-label={t("campaign.unlock.password")} />
              <Button
                variant="outline"
                disabled={password.length < 6}
                onClick={() => actions.setPassword.mutate(password, { onSuccess: () => (toast.success(t("campaign.settings.passwordDone")), setPassword("")), onError: failed })}
              >
                {t("campaign.settings.set")}
              </Button>
            </div>
            {view.campaign.locked && (
              <Button size="sm" variant="ghost" onClick={() => actions.setPassword.mutate("", { onSuccess: () => toast.success(t("campaign.settings.passwordRemoved")), onError: failed })}>
                {t("campaign.settings.removePassword")}
              </Button>
            )}
          </div>

          <div className="space-y-2 rounded-md border p-3">
            <p className="flex items-center gap-1.5 text-sm font-medium">
              <CrownIcon className="size-4" /> {t("campaign.settings.theDm")}
            </p>
            <p className="text-xs text-muted-foreground">
              {t("campaign.settings.dmHint")}
              {view.campaign.hasDmPassword ? "" : ` ${t("campaign.settings.dmNone")}`}
            </p>
            <Input value={dmName} onChange={(e) => setDmName(e.target.value)} maxLength={100} placeholder={t("campaign.list.dmName")} aria-label={t("campaign.settings.dmNameLabel")} />
            <Input type="password" autoComplete="new-password" value={dmPassword} onChange={(e) => setDmPassword(e.target.value)} placeholder={t("campaign.settings.newDmPassword")} aria-label={t("campaign.settings.newDmPasswordLabel")} />
            <Button
              variant="outline"
              size="sm"
              disabled={(dmPassword.length > 0 && dmPassword.length < 6) || actions.setDm.isPending}
              onClick={() => actions.setDm.mutate({ name: dmName, password: dmPassword }, { onSuccess: () => (toast.success(t("campaign.saved")), setDmPassword("")), onError: failed })}
            >
              {t("campaign.settings.saveDm")}
            </Button>
          </div>

          <div className="space-y-2 rounded-md border p-3">
            <p className="flex items-center gap-1.5 text-sm font-medium">
              <DownloadIcon className="size-4" /> {t("campaign.settings.exportTitle")}
            </p>
            <p className="text-xs text-muted-foreground">
              {t("campaign.settings.exportHint")}
            </p>
            <Button
              size="sm"
              variant="outline"
              disabled={exporting}
              onClick={() => {
                setExporting(true);
                downloadCampaignExport(view.campaign.id)
                  .catch((e: Error) => toast.error(t("campaign.settings.exportFailed"), { description: e.message }))
                  .finally(() => setExporting(false));
              }}
            >
              {exporting ? <Spinner /> : <DownloadIcon />} {t("campaign.settings.export")}
            </Button>
          </div>

          <Button
            variant="ghost"
            className="w-full text-destructive"
            onClick={() => {
              if (!window.confirm(t("campaign.settings.deleteConfirm", { name: view.campaign.name }))) return;
              actions.remove.mutate(undefined, { onSuccess: () => navigate("/campaigns"), onError: failed });
            }}
          >
            <Trash2Icon /> {t("campaign.settings.delete")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
