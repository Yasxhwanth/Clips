"""
Notifications — Slack / webhook delivery for FootageOS events.
"""
import os
import logging
import httpx

logger = logging.getLogger("footageos.notifications")


async def _post_slack(text: str) -> bool:
    webhook_url = os.getenv("SLACK_WEBHOOK_URL", "").strip()
    if not webhook_url:
        return False
    try:
        async with httpx.AsyncClient(timeout=5) as client:
            resp = await client.post(webhook_url, json={"text": text})
            resp.raise_for_status()
        return True
    except Exception as exc:
        logger.warning("Slack notification failed: %s", exc)
        return False


async def notify_proposal_created(
    proposal_id: str, query: str, event_count: int, highest_severity: str
) -> bool:
    icon = {"critical": "🔴", "high": "🟠", "medium": "🟡", "low": "🟢"}.get(
        highest_severity, "⚪"
    )
    msg = (
        f"{icon} *FootageOS — New Proposal*\n"
        f"*Query:* _{query}_\n"
        f"*Events found:* {event_count}  |  *Severity:* `{highest_severity.upper()}`\n"
        f"*Proposal ID:* `{proposal_id}`\n"
        f"Review at: http://localhost:5173 → Proposals tab"
    )
    return await _post_slack(msg)


async def notify_proposal_approved(
    proposal_id: str, query: str, incident_id: str
) -> bool:
    msg = (
        f"✅ *FootageOS — Proposal Approved*\n"
        f"*Query:* _{query}_\n"
        f"*Incident report:* `{incident_id}`\n"
        f"*Proposal ID:* `{proposal_id}`"
    )
    return await _post_slack(msg)


async def notify_proposal_rejected(proposal_id: str, query: str) -> bool:
    msg = (
        f"❌ *FootageOS — Proposal Rejected*\n"
        f"*Query:* _{query}_\n"
        f"*Proposal ID:* `{proposal_id}`"
    )
    return await _post_slack(msg)


async def notify_scheduled_scan(
    scan_name: str, query: str, event_count: int, proposal_id: str
) -> bool:
    msg = (
        f"⏰ *FootageOS — Scheduled Scan Complete*\n"
        f"*Scan:* _{scan_name}_\n"
        f"*Query:* _{query}_\n"
        f"*Events found:* {event_count}  |  *Proposal:* `{proposal_id}`"
    )
    return await _post_slack(msg)


async def test_slack() -> bool:
    return await _post_slack("🔔 *FootageOS* — Slack notifications are working correctly.")
