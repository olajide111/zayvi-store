import { previewStockStatusOverdueMs, type PreviewStockScheduleStatus } from "@/lib/merchant-preview-stock-status";
import styles from "../workspace.module.css";

const time = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZoneName: "short",
});

export default function StockScheduleStatus({ status }: { status: PreviewStockScheduleStatus | null }) {
  const lastRun = status?.lastRun;
  const activity = status?.lastActivity;
  const overdue = lastRun && Date.now() - lastRun.completedAt > previewStockStatusOverdueMs;
  const attention = Boolean(overdue || lastRun?.errors || lastRun?.unresolved);
  const label = !status ? "Status unavailable" : !lastRun ? "Awaiting first check" : overdue ? "Check overdue"
    : attention ? "Needs attention" : "Up to date";

  return (
    <section className={`${styles.previewStockTotals} ${styles.catalogueStockSchedule}`} aria-labelledby="stock-schedule-heading">
      <div className={styles.previewStockHeading}>
        <h2 id="stock-schedule-heading">Scheduled test stock checks</h2>
        <span className={styles.statusBadge} data-status={!status || !lastRun || attention ? "attention" : "ready"}>{label}</span>
      </div>
      {status && <>
        <p>{lastRun ? <>Last check recorded <time dateTime={new Date(lastRun.completedAt).toISOString()}>
          {time.format(lastRun.completedAt)}</time>.</> : "The first scheduled check is still due."}</p>
        <dl className={styles.catalogueStockMetrics}>
          <div><dt>Expired holds still reserved</dt><dd>{status.expiredHolds}</dd></div>
          {activity && <>
            <div><dt>Holds released on latest run with activity</dt><dd>{activity.released}</dd></div>
            <div><dt>Paid orders recovered on that run</dt><dd>{activity.recorded}</dd></div>
          </>}
        </dl>
        {lastRun && (lastRun.errors > 0 || lastRun.unresolved > 0) && <p>
          {lastRun.errors > 0 && `${lastRun.errors} check${lastRun.errors === 1 ? "" : "s"} encountered an error. `}
          {lastRun.unresolved > 0 && `${lastRun.unresolved} check${lastRun.unresolved === 1 ? "" : "s"} could not confirm an outcome.`}
        </p>}
      </>}
    </section>
  );
}
