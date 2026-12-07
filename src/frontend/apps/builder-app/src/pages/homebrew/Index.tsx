import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FlaskConicalIcon, Trash2Icon, UploadIcon } from "lucide-react";
import { useRef, useState } from "react";
import { HomebrewItems, HomebrewMonsters } from "./homebrew-tabs";
import { HomebrewClasses, HomebrewSpells, HomebrewSubclasses } from "./workshop-tabs";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ImportDiagnostics } from "@/components/import-diagnostics";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { apiClient } from "@/lib/api-client";
import { withNewBooksOff } from "@/lib/api/homebrew";
import type { DeleteHomebrewResponse, ImportDiagnostic, ImportEntryCounts, UploadHomebrewResponse } from "@/lib/contracts/import-diagnostics";
import { homebrewUploadError } from "@/lib/homebrew-upload-error";
import { addEntries, arrangeDiagnostics } from "@/lib/import-diagnostics";
import { isAdmin } from "@/lib/player";

interface HomebrewFile {
  file: string;
  appendTargets?: string[] | null;
  elements: { name: string; type: string; source: string | null }[];
}

/**
 * The group's own content: Aurora element files (.xml). Everyone can see what is there; adding or removing files
 * needs the master admin password (key button in the header).
 */
function FilesTab() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [diagnostics, setDiagnostics] = useState<ImportDiagnostic[]>([]);
  const [entries, setEntries] = useState<ImportEntryCounts | null>(null);
  const admin = isAdmin();
  const { data, isLoading } = useQuery({ queryKey: ["homebrew"], queryFn: () => apiClient.get<{ files: HomebrewFile[] }>("/api/elements/homebrew") });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["homebrew"] }).catch(() => {});
    qc.invalidateQueries({ queryKey: ["compendium"] }).catch(() => {});
    qc.invalidateQueries({ queryKey: ["sources"] }).catch(() => {});
    for (const key of ["item-catalog", "items", "builder", "sheet"]) qc.invalidateQueries({ queryKey: [key] }).catch(() => {});
  };

  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      setWarnings([]);
      setDiagnostics([]);
      setEntries(null);
      setUploadError(null);
      await withNewBooksOff(async () => {
        for (const file of files) {
          try {
            const result = await apiClient.post<{ fileName: string; content: string }, Partial<UploadHomebrewResponse>>("/api/elements/homebrew", { fileName: file.name, content: await file.text() });
            if (result.warnings?.length) setWarnings((current) => [...new Set([...current, ...result.warnings!])]);
            // each upload reports what its import ran into: an element already imported is not looked at again, so
            // the batch's results are kept together (the same diagnostic twice is listed once)
            if (result.diagnostics?.length) setDiagnostics((current) => arrangeDiagnostics([...current, ...result.diagnostics!]));
            if (result.entries) setEntries((current) => addEntries(current, result.entries));
          } catch (error) { throw new Error(`${file.name}: ${homebrewUploadError(error as Error)}`, { cause: error }); }
        }
      });
    },
    onSuccess: (_, files) => toast.success(t("hb.files.added", { count: files.length })),
    onError: (e) => { setUploadError(e.message); toast.error(t("hb.files.addFailed"), { description: e.message }); },
    onSettled: refresh,
  });

  const remove = useMutation({
    mutationFn: (file: string) => apiClient.delete<Partial<DeleteHomebrewResponse>>(`/api/elements/homebrew/${encodeURIComponent(file)}`),
    onSuccess: (result) => {
      setWarnings(result.warnings ?? []);
      setDiagnostics(result.diagnostics ?? []);
      setEntries(result.entries ?? null);
    },
    onError: (e) => toast.error(t("hb.files.removeFailed"), { description: e.message }),
    onSettled: refresh,
  });

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <p className="max-w-2xl text-sm text-muted-foreground">
          {t("hb.files.intro")}
        </p>
        {admin ? (
          <>
            <Button onClick={() => input.current?.click()} disabled={upload.isPending}>
              {upload.isPending ? <Spinner /> : <UploadIcon />} {t("hb.files.add")}
            </Button>
            <input
              ref={input}
              type="file"
              accept=".xml,text/xml"
              multiple
              hidden
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                if (files.length) upload.mutate(files);
              }}
            />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{t("hb.files.unlock")}</p>
        )}
      </header>

      <p className="text-sm text-muted-foreground">{t("hb.files.patchHint")}</p>
      {uploadError && <p role="alert" className="rounded-md border border-destructive/40 p-3 text-sm text-destructive">{uploadError}</p>}
      {diagnostics.length > 0 && (
        <ImportDiagnostics
          diagnostics={diagnostics}
          entries={entries}
          title={diagnostics.some((d) => d.severity !== "info") ? t("hb.files.savedAttention") : t("campaign.saved")}
        />
      )}
      {diagnostics.length === 0 && warnings.length > 0 && <div role="status" className="space-y-2 rounded-md border border-amber-500/50 bg-amber-500/5 p-3 text-sm">
        <p className="font-medium">{t("hb.files.patchesAttention")}</p>
        <ul className="list-inside list-disc break-words">{warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
      </div>}
      {isLoading && <Spinner className="mx-auto my-8 size-6" />}
      {data?.files.length === 0 && <p className="celestial-empty text-muted-foreground">{t("hb.files.none")}</p>}

      <div className="grid gap-4 md:grid-cols-2">
        {data?.files.map((f) => (
          <section key={f.file} className="rounded-lg border bg-background/60 p-4">
            <div className="flex items-start gap-2">
              <FlaskConicalIcon className="mt-0.5 size-4 text-muted-foreground" />
              <h2 className="min-w-0 flex-1 truncate font-medium">{f.file}</h2>
              {admin && (
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t("campaign.fight.remove", { name: f.file })}
                  disabled={remove.isPending}
                  onClick={() => {
                    if (confirm(t("hb.files.removeConfirm", { name: f.file, count: f.elements.length }))) remove.mutate(f.file);
                  }}
                >
                  <Trash2Icon />
                </Button>
              )}
            </div>
            <ul className="mt-2 space-y-1 text-sm">
              {f.elements
                .filter((e) => e.source !== "Internal")
                .map((e) => (
                  <li key={e.type + e.name} className="flex items-center gap-2">
                    <Link to={`/compendium?q=${encodeURIComponent(e.name)}`} className="truncate hover:underline">
                      {e.name}
                    </Link>
                    <Badge variant="outline" className="ms-auto shrink-0">
                      {e.type}
                    </Badge>
                  </li>
                ))}
            </ul>
            {!!f.appendTargets?.length && <div className="mt-3 space-y-1 text-sm">
              <p className="font-medium">{t("hb.files.patches", { count: f.appendTargets.length })}</p>
              <ul className="space-y-1 break-all text-xs text-muted-foreground">{f.appendTargets.map((id) => <li key={id}>{id}</li>)}</ul>
            </div>}
          </section>
        ))}
      </div>
    </div>
  );
}

/**
 * The group's homebrew: magic items and monsters made here, and uploaded Aurora files for anything else. Homebrew is
 * off unless switched on: a character ticks Homebrew in its Sources; a campaign switches on "Use homebrew".
 */
const TABS = ["items", "monsters", "spells", "classes", "subclasses", "files"] as const;

export function HomebrewPage() {
  // ?tab=spells opens a tab, &new=1 its "new" form (links from elsewhere can open a form directly)
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const tab = (TABS as readonly string[]).includes(params.get("tab") ?? "") ? params.get("tab")! : "items";
  const startNew = params.get("new") === "1";
  const open = (v: string) => setParams(v === "items" ? {} : { tab: v }, { replace: true });
  return (
    <div className="space-y-6 pb-16">
      <header className="space-y-1">
        <h1 className="font-heading text-3xl tracking-wide">{t("terms.homebrew")}</h1>
        <p className="max-w-3xl text-muted-foreground">
          {t("hb.intro")}
        </p>
      </header>
      <Tabs value={tab} onValueChange={open}>
        <div className="max-w-full overflow-x-auto">
          <TabsList>
            <TabsTrigger value="items">{t("terms.magicItems")}</TabsTrigger>
            <TabsTrigger value="monsters">{t("hb.tabs.monsters")}</TabsTrigger>
            <TabsTrigger value="spells">{t("terms.spells")}</TabsTrigger>
            <TabsTrigger value="classes">{t("hb.tabs.classes")}</TabsTrigger>
            <TabsTrigger value="subclasses">{t("hb.tabs.subclasses")}</TabsTrigger>
            <TabsTrigger value="files">{t("hb.tabs.files")}</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="items" className="mt-4">
          <HomebrewItems startNew={startNew && tab === "items"} />
        </TabsContent>
        <TabsContent value="monsters" className="mt-4">
          <HomebrewMonsters startNew={startNew && tab === "monsters"} />
        </TabsContent>
        <TabsContent value="spells" className="mt-4">
          <HomebrewSpells startNew={startNew && tab === "spells"} />
        </TabsContent>
        <TabsContent value="classes" className="mt-4">
          <HomebrewClasses startNew={startNew && tab === "classes"} />
        </TabsContent>
        <TabsContent value="subclasses" className="mt-4">
          <HomebrewSubclasses startNew={startNew && tab === "subclasses"} />
        </TabsContent>
        <TabsContent value="files" className="mt-4">
          <FilesTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
