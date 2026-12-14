import { useEffect, useMemo, useState } from "react";
import { api, type Entry, type Kind } from "../api";
import { formatAgo, formatBytes, shortPath } from "../format";
import { formatCount, t } from "../i18n";
import { Icon } from "../icons";
import { setSelected, tickRow, useStore, type SelItem } from "../store";
import { Checkbox, Empty, FileIcon, Header, Skeleton, SizeBar } from "../ui";

type Filter = "all" | "video" | "image" | "audio" | "archive" | "diskimage" | "document" | "other";

const FILTERS: Filter[] = ["all", "video", "image", "audio", "archive", "diskimage", "document", "other"];

function bucket(kind: Kind): Filter {
  switch (kind) {
    case "video":
    case "image":
    case "audio":
    case "archive":
    case "document":
      return kind;
    case "diskimage":
    case "installer":
      return "diskimage";
    default:
      return "other";
  }
}

export function entryToSel(e: Entry): SelItem {
  return { path: e.path, name: e.name, size: e.size, kind: e.kind, mode: "trash", cleanup: false, icon: e.path };
}

const PAGE = 150;

export function FilesView() {
  const version = useStore((s) => s.version);
  const diskRoot = useStore((s) => s.diskRoot);
  const scanned = useStore((s) => s.overview !== null);
  const selection = useStore((s) => s.selection);
  const pending = useStore((s) => s.pending);
  const platform = useStore((s) => s.meta?.platform);
  const [files, setFiles] = useState<Entry[] | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [appData, setAppData] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!scanned) return;
    let alive = true;
    setFiles(null);
    setFailed(false);
    api
      .largeFiles(diskRoot, 0, 3000)
      .then((list) => alive && setFiles(list))
      // A failed call must not leave the skeleton up for ever.
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [version, scanned, diskRoot, attempt]);

  // What is on its way out is gone from the list at once.
  const base = useMemo(() => (files ?? []).filter((f) => (appData || !f.appData) && !pending.has(f.path)), [files, appData, pending]);
  const present = useMemo(() => new Set(base.map((f) => bucket(f.kind))), [base]);
  const shown = useMemo(() => base.filter((f) => filter === "all" || bucket(f.kind) === filter), [base, filter]);
  const total = shown.reduce((s, f) => s + f.size, 0);
  const max = shown[0]?.size ?? 0;
  const hasAppData = (files ?? []).some((f) => f.appData);
  const rows = useMemo(() => shown.map(entryToSel), [shown]);
  const allTicked = rows.length > 0 && rows.every((r) => selection.has(r.path));

  return (
    <>
      <Header
        title={t("nav.files")}
        subtitle={files ? t("files.subtitle", { count: formatCount(shown.length), size: formatBytes(total) }) : undefined}
      >
        {hasAppData && (
          <label className="switch" title={t("files.appDataHint")}>
            <input type="checkbox" checked={appData} onChange={(e) => setAppData(e.target.checked)} />
            <i />
            {t("files.appData")}
          </label>
        )}
        {/* Only for a kind that was picked on purpose: "all" would take the photo library along. */}
        {rows.length > 0 && filter !== "all" && (
          <button type="button" className="btn" data-select-all onClick={() => setSelected(rows, !allTicked)}>
            {t(allTicked ? "sel.clear" : "sel.all")}
          </button>
        )}
      </Header>

      <div className="chips">
        {FILTERS.filter((f) => f === "all" || present.has(f)).map((f) => (
          <button
            key={f}
            type="button"
            className={`chip${filter === f ? " on" : ""}`}
            onClick={() => {
              setFilter(f);
              setLimit(PAGE);
            }}
          >
            {t(`files.kind.${f}`)}
          </button>
        ))}
      </div>

      <div className="content">
        {!scanned ? (
          <>
            <p className="waiting">{t("scan.waiting")}</p>
            <Skeleton />
          </>
        ) : failed ? (
          <div className="failed">
            <Empty icon="file" title={t("files.failed")} />
            <button type="button" className="btn" onClick={() => setAttempt((a) => a + 1)}>
              {t("files.retry")}
            </button>
          </div>
        ) : !files ? (
          <Skeleton />
        ) : shown.length === 0 ? (
          <Empty icon="file" title={t("files.empty")} />
        ) : (
          <div className="list">
            {shown.slice(0, limit).map((file, index) => {
              const selected = selection.has(file.path);
              return (
                <div key={file.path} className={`row tall clickable${selected ? " selected" : ""}`} onClick={(e) => tickRow("files", rows.slice(0, limit), index, e.shiftKey)}>
                  <Checkbox checked={selected} onChange={(shift) => tickRow("files", rows.slice(0, limit), index, shift)} />
                  <FileIcon path={file.path} kind={file.kind} size={34} />
                  <span className="row-main">
                    <span className="row-title">{file.name}</span>
                    <span className="row-sub">
                      {shortPath(file.parent)}
                      {file.modified > 0 && `  ·  ${formatAgo(file.modified)}`}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="icon-btn row-action"
                    title={t(platform === "windows" ? "action.reveal.win" : "action.reveal.mac")}
                    onClick={(e) => {
                      e.stopPropagation();
                      void api.reveal(file.path);
                    }}
                  >
                    <Icon name="reveal" size={14} />
                  </button>
                  <SizeBar value={file.size} max={max} />
                  <span className="row-size">{formatBytes(file.size)}</span>
                </div>
              );
            })}
            {shown.length > limit && (
              <button type="button" className="more" onClick={() => setLimit(limit + PAGE * 2)}>
                {t("files.more")}
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
