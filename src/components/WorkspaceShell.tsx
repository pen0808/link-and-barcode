"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BarChart3, Barcode, Check, Link2, Menu, QrCode, X } from "lucide-react";
import Logo from "@/components/logo";
import PageViewTracker from "@/components/PageViewTracker";

export type WorkspaceSection = "links" | "qr" | "analytics" | "barcode";

interface WorkspaceShellProps {
  activeSection: WorkspaceSection;
  breadcrumb: string;
  title: string;
  statusLabel: string;
  statusTone: "ok" | "warn";
  sidebarCard?: React.ReactNode;
  headerAction?: React.ReactNode;
  notice?: string;
  onSelectDashboardTab?: (tab: "links" | "analytics") => void;
  onJumpToQr?: () => void;
  children: React.ReactNode;
}

export default function WorkspaceShell({
  activeSection,
  breadcrumb,
  title,
  statusLabel,
  statusTone,
  sidebarCard,
  headerAction,
  notice,
  onSelectDashboardTab,
  onJumpToQr,
  children,
}: WorkspaceShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [year, setYear] = useState(2026);

  useEffect(() => {
    setYear(new Date().getFullYear());
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [drawerOpen]);

  const navClass = (active: boolean) =>
    `flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
      active
        ? "bg-neutral-100 text-neutral-950 shadow-[inset_0_0_0_1px_rgba(17,17,17,0.06)]"
        : "text-neutral-500 hover:bg-neutral-50 hover:text-neutral-900"
    }`;

  const pillClass = (active: boolean) =>
    `inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
      active
        ? "bg-ink text-white shadow-sm"
        : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200/70 hover:text-neutral-900"
    }`;

  const renderLinksNav = (compact: boolean) => {
    const linksActive = activeSection === "links";
    const qrActive = activeSection === "qr";
    const analyticsActive = activeSection === "analytics";
    const barcodeActive = activeSection === "barcode";

    if (compact) {
      return (
        <>
          {onSelectDashboardTab ? (
            <button
              type="button"
              onClick={() => {
                onSelectDashboardTab("links");
                setDrawerOpen(false);
              }}
              className={pillClass(linksActive)}
            >
              <Link2 size={13} /> My links
            </button>
          ) : (
            <Link href="/" onClick={() => setDrawerOpen(false)} className={pillClass(linksActive)}>
              <Link2 size={13} /> My links
            </Link>
          )}

          {onJumpToQr ? (
            <button
              type="button"
              onClick={() => {
                onJumpToQr();
                setDrawerOpen(false);
              }}
              className={pillClass(qrActive)}
            >
              <QrCode size={13} /> QR studio
            </button>
          ) : (
            <Link href="/#qr-studio" onClick={() => setDrawerOpen(false)} className={pillClass(qrActive)}>
              <QrCode size={13} /> QR studio
            </Link>
          )}

          {onSelectDashboardTab ? (
            <button
              type="button"
              onClick={() => {
                onSelectDashboardTab("analytics");
                setDrawerOpen(false);
              }}
              className={pillClass(analyticsActive)}
            >
              <BarChart3 size={13} /> Analytics
            </button>
          ) : (
            <Link href="/?tab=analytics" onClick={() => setDrawerOpen(false)} className={pillClass(analyticsActive)}>
              <BarChart3 size={13} /> Analytics
            </Link>
          )}

          <Link href="/barcode" onClick={() => setDrawerOpen(false)} className={pillClass(barcodeActive)}>
            <Barcode size={13} /> Barcodes
          </Link>
        </>
      );
    }

    return (
      <nav className="space-y-1" aria-label="Workspace navigation">
        {onSelectDashboardTab ? (
          <button
            type="button"
            onClick={() => {
              onSelectDashboardTab("links");
              setDrawerOpen(false);
            }}
            className={navClass(linksActive)}
          >
            <Link2 size={17} /> My links
          </button>
        ) : (
          <Link href="/" onClick={() => setDrawerOpen(false)} className={navClass(linksActive)}>
            <Link2 size={17} /> My links
          </Link>
        )}

        {onJumpToQr ? (
          <button
            type="button"
            onClick={() => {
              onJumpToQr();
              setDrawerOpen(false);
            }}
            className={navClass(qrActive)}
          >
            <QrCode size={17} /> QR codes
          </button>
        ) : (
          <Link href="/#qr-studio" onClick={() => setDrawerOpen(false)} className={navClass(qrActive)}>
            <QrCode size={17} /> QR codes
          </Link>
        )}

        {onSelectDashboardTab ? (
          <button
            type="button"
            onClick={() => {
              onSelectDashboardTab("analytics");
              setDrawerOpen(false);
            }}
            className={navClass(analyticsActive)}
          >
            <BarChart3 size={17} /> Analytics
          </button>
        ) : (
          <Link href="/?tab=analytics" onClick={() => setDrawerOpen(false)} className={navClass(analyticsActive)}>
            <BarChart3 size={17} /> Analytics
          </Link>
        )}

        <Link
          href="/barcode"
          aria-current={barcodeActive ? "page" : undefined}
          onClick={() => setDrawerOpen(false)}
          className={navClass(barcodeActive)}
        >
          <Barcode size={17} /> Barcode generator
        </Link>
      </nav>
    );
  };

  return (
    <main className="min-h-screen bg-[#fafafa]">
      <PageViewTracker />
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-[248px] border-r border-line bg-white px-5 py-6 lg:flex lg:flex-col">
        <Link href="/" aria-label="pencoder home" className="mb-10 flex items-center text-xl font-bold tracking-tight">
          <Logo />
        </Link>
        <p className="mb-3 px-3 text-[10px] font-semibold uppercase tracking-[.16em] text-neutral-400">Workspace</p>
        {renderLinksNav(false)}
        {sidebarCard && <div className="mt-auto">{sidebarCard}</div>}
        <div className="mt-5 flex items-center gap-3 border-t border-line pt-5">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-neutral-200 text-xs font-bold text-neutral-800">PC</div>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-neutral-900">pencoder workspace</p>
            <p className="truncate text-[11px] text-neutral-400">Private to this browser</p>
          </div>
        </div>
      </aside>

      {/* Mobile / tablet slide-over drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-black/35 backdrop-blur-[2px] transition-opacity"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-[min(300px,85vw)] flex-col bg-white px-5 py-5 shadow-2xl">
            <div className="mb-7 flex items-center justify-between gap-3">
              <Link href="/" onClick={() => setDrawerOpen(false)} className="flex items-center text-xl font-bold tracking-tight">
                <Logo />
              </Link>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="grid h-10 w-10 place-items-center rounded-xl border border-line text-neutral-600 hover:bg-neutral-50"
              >
                <X size={18} />
              </button>
            </div>
            <p className="mb-2.5 px-3 text-[10px] font-semibold uppercase tracking-[.16em] text-neutral-400">Workspace</p>
            {renderLinksNav(false)}

            <div className="mt-5 rounded-xl border border-line bg-neutral-50 px-3.5 py-2.5">
              <span className="flex items-center gap-2 text-xs font-medium text-neutral-600">
                <span className={`h-2 w-2 rounded-full ${statusTone === "ok" ? "bg-emerald-500" : "bg-amber-500"}`} />
                {statusLabel}
              </span>
            </div>

            {sidebarCard && <div className="mt-auto pt-4">{sidebarCard}</div>}
          </aside>
        </div>
      )}

      <section className="lg:pl-[248px]">
        <header className="sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur">
          <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:h-[72px] sm:px-6 md:px-9">
            <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open navigation menu"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line text-neutral-700 hover:bg-neutral-50 lg:hidden"
              >
                <Menu size={18} />
              </button>
              <Link href="/" className="flex shrink-0 items-center text-base font-bold tracking-tight lg:hidden" aria-label="pencoder home">
                <Logo className="gap-2 [&>svg]:h-8 [&>svg]:w-8" />
              </Link>
              <div className="hidden min-w-0 lg:block">
                <p className="text-xs text-neutral-400">
                  Workspace / <span className="text-neutral-700">{breadcrumb}</span>
                </p>
                <h1 className="mt-0.5 truncate text-lg font-semibold tracking-tight text-neutral-950">{title}</h1>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <span
                title={statusLabel}
                className="hidden items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-xs text-neutral-600 md:inline-flex"
              >
                <span className={`h-1.5 w-1.5 rounded-full ${statusTone === "ok" ? "bg-emerald-500" : "bg-amber-500"}`} />
                {statusLabel}
              </span>
              {headerAction}
            </div>
          </div>

          {/* Mobile & tablet quick navigation strip */}
          <div className="border-t border-line/80 bg-white/95 lg:hidden">
            <div className="no-scrollbar mx-auto flex max-w-[1440px] items-center gap-2 overflow-x-auto px-4 py-2.5 sm:px-6 md:px-9">
              {renderLinksNav(true)}
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-[1440px] space-y-5 p-4 sm:space-y-7 sm:p-6 md:p-9">
          {/* Mobile page title */}
          <div className="flex items-center justify-between gap-2 lg:hidden">
            <div className="min-w-0">
              <p className="text-[11px] text-neutral-400">
                Workspace / <span className="text-neutral-600">{breadcrumb}</span>
              </p>
              <h1 className="truncate text-lg font-semibold tracking-tight text-neutral-950">{title}</h1>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-white px-2.5 py-1 text-[11px] text-neutral-600 md:hidden">
              <span className={`h-1.5 w-1.5 rounded-full ${statusTone === "ok" ? "bg-emerald-500" : "bg-amber-500"}`} />
              <span className="max-w-[130px] truncate">{statusLabel}</span>
            </span>
          </div>

          {children}

          <footer className="flex flex-col justify-between gap-2 border-t border-line/80 pt-5 pb-4 text-[11px] text-neutral-400 sm:flex-row sm:items-center">
            <span>&copy; {year} pencoder. Make every link count.</span>
            <span>Short links &middot; Dynamic QR codes &middot; Barcodes &middot; Analytics</span>
          </footer>
        </div>
      </section>

      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-4 right-4 z-50 flex items-center justify-center gap-2 rounded-xl bg-ink px-4 py-3 text-sm font-medium text-white shadow-xl sm:bottom-6 sm:left-auto sm:right-6 sm:w-auto sm:justify-start"
        >
          <Check size={16} className="shrink-0 text-emerald-400" />
          <span>{notice}</span>
        </div>
      )}
    </main>
  );
}
