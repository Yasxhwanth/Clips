"""
Scheduler — APScheduler-based recurring footage scan runner.
Loads active ScheduledScan records from the OntologyStore on startup
and registers them as async cron jobs.
"""
import asyncio
import uuid
import logging
from datetime import datetime, timezone
from typing import TYPE_CHECKING, Callable, Awaitable

if TYPE_CHECKING:
    from ontology import OntologyStore, ScheduledScan
    from agent import FootageAuditAgent

try:
    from apscheduler.schedulers.asyncio import AsyncIOScheduler
    from apscheduler.triggers.cron import CronTrigger
    APSCHEDULER_AVAILABLE = True
except ImportError:
    APSCHEDULER_AVAILABLE = False

logger = logging.getLogger("footageos.scheduler")

_scheduler: "AsyncIOScheduler | None" = None


def get_scheduler():
    return _scheduler


def _parse_cron(expr: str):
    """Parse a 5-field cron expression into CronTrigger kwargs."""
    parts = expr.strip().split()
    if len(parts) != 5:
        raise ValueError(f"Invalid cron expression: {expr!r} (expected 5 fields)")
    minute, hour, day, month, day_of_week = parts
    return CronTrigger(
        minute=minute, hour=hour, day=day,
        month=month, day_of_week=day_of_week
    )


async def _run_scan(
    scan_id: str,
    store: "OntologyStore",
    agent: "FootageAuditAgent",
    notify_fn: Callable[..., Awaitable],
):
    """Execute a scheduled scan and persist the resulting proposal."""
    scan = store.get_schedule(scan_id)
    if not scan or not scan.active:
        return

    logger.info("Scheduled scan starting: %s — '%s'", scan.name, scan.query)
    try:
        result = await agent.run(query=scan.query, video_ids=scan.video_ids)

        from ontology import Proposal
        proposal = Proposal(
            id=str(uuid.uuid4()),
            query=scan.query,
            events=result["events"],
            compiled_clip_url=result.get("compiled_clip_url"),
            ai_summary=result.get("ai_summary", ""),
            consensus_votes=result.get("consensus_votes", []),
            consensus_result=result.get("consensus_result", "agreed"),
            status="pending",
            created_at=datetime.now(timezone.utc).isoformat(),
            workflow_run=result.get("workflow_run"),
        )
        store.add_proposal(proposal)
        store.update_schedule(scan_id, {
            "last_run": datetime.now(timezone.utc).isoformat(),
            "last_result": "success",
        })

        if result["events"]:
            await notify_fn(
                scan_name=scan.name,
                query=scan.query,
                event_count=len(result["events"]),
                proposal_id=proposal.id,
            )
        logger.info("Scheduled scan complete: %s — %d events", scan.name, len(result["events"]))
    except Exception as exc:
        logger.exception("Scheduled scan failed: %s", scan.name)
        store.update_schedule(scan_id, {
            "last_run": datetime.now(timezone.utc).isoformat(),
            "last_result": "error",
        })


def start_scheduler(
    store: "OntologyStore",
    agent: "FootageAuditAgent",
    notify_fn: Callable[..., Awaitable],
):
    """Initialise APScheduler, load persisted schedules, and start."""
    global _scheduler
    if not APSCHEDULER_AVAILABLE:
        logger.warning("APScheduler not installed — scheduled scans disabled.")
        return None

    _scheduler = AsyncIOScheduler(timezone="UTC")

    schedules = store.list_schedules()
    registered = 0
    for scan in schedules:
        if scan.active:
            try:
                _scheduler.add_job(
                    _run_scan,
                    trigger=_parse_cron(scan.cron_expr),
                    id=scan.id,
                    args=[scan.id, store, agent, notify_fn],
                    replace_existing=True,
                    max_instances=1,
                )
                registered += 1
            except Exception as exc:
                logger.warning("Could not register scan %s: %s", scan.id, exc)

    _scheduler.start()
    logger.info("Scheduler started — %d job(s) registered.", registered)
    return _scheduler


def register_scan(
    scan: "ScheduledScan",
    store: "OntologyStore",
    agent: "FootageAuditAgent",
    notify_fn: Callable[..., Awaitable],
):
    """Register (or replace) a single scan job at runtime."""
    if _scheduler is None or not APSCHEDULER_AVAILABLE:
        return
    try:
        _scheduler.add_job(
            _run_scan,
            trigger=_parse_cron(scan.cron_expr),
            id=scan.id,
            args=[scan.id, store, agent, notify_fn],
            replace_existing=True,
            max_instances=1,
        )
        logger.info("Registered scan job: %s (%s)", scan.name, scan.cron_expr)
    except Exception as exc:
        logger.warning("Failed to register scan job %s: %s", scan.id, exc)


def remove_scan(scan_id: str):
    """Remove a scan job from the scheduler."""
    if _scheduler is None or not APSCHEDULER_AVAILABLE:
        return
    try:
        _scheduler.remove_job(scan_id)
    except Exception:
        pass
