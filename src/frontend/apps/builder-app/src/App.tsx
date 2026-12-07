import { Link, Outlet } from "react-router-dom";
import { Trans, useTranslation } from "react-i18next";
import { Header, LandingBackground3 } from "./pages/layouts/default-layout";
import { StarfallShell } from "@/components/ornaments";

function App() {
  return (
    <StarfallShell>
      <Header />
      <div className="px-4 md:px-6 xl:px-10">
        <LandingBackground3 />
        <main className="pt-6 lg:pt-8">
          <Outlet />
        </main>
      </div>
      <Credits />
    </StarfallShell>
  );
}

function AppWide() {
  return (
    <StarfallShell width="wide">
      <Header />
      <main>
        <LandingBackground3 />
        <Outlet />
      </main>
      <Credits />
    </StarfallShell>
  );
}
/** The thanks at the foot of every page: what this site is built on (the About page has the rest). */
function Credits() {
  const { t } = useTranslation();
  const link = "underline-offset-2 hover:underline";
  return (
    <footer className="relative border-t border-[var(--ornament-faint)] px-4 pt-4 pb-24 md:pb-12 text-center text-xs text-muted-foreground">
      <Trans
        i18nKey="footer.credits"
        components={{
          starlights: <a href="https://github.com/swdriessen/starlights" target="_blank" rel="noreferrer" className={link} />,
          aurora: <a href="https://www.aurorabuilder.com" target="_blank" rel="noreferrer" className={link} />,
          legacy: <a href="https://github.com/AuroraLegacy/elements" target="_blank" rel="noreferrer" className={link} />,
          fivetools: <a href="https://github.com/5etools-mirror-3/5etools-src" target="_blank" rel="noreferrer" className={link} />,
        }}
      />{" "}
      ·{" "}
      <Link to="/about" className="underline underline-offset-2">
        {t("footer.about")}
      </Link>
    </footer>
  );
}

export { AppWide };
export default App;
