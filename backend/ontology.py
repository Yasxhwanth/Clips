"""
Ontology — FootageEvent, Proposal, Comment, ScheduledScan, ReviewerVote domain models
Maps to the AIP Ontology layer
"""
from dataclasses import dataclass, field, asdict
from typing import Optional
from collections import Counter
from datetime import datetime, timezone, timedelta
import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path


@dataclass
class FootageEvent:
    """AIP Ontology Object: FootageEvent"""
    id: str
    timestamp_start: float
    timestamp_end: float
    scene_description: str
    transcript_snippet: str
    confidence: float
    severity: str           # low | medium | high | critical
    source_video_id: str
    source_video_name: str
    clip_url: Optional[str]
    thumbnail_url: Optional[str]
    tags: list[str] = field(default_factory=list)

    def dict(self):
        return asdict(self)


@dataclass
class ConsensusVote:
    model: str
    agreed: bool
    reasoning: str

    def dict(self):
        return asdict(self)


@dataclass
class ReviewerVote:
    """Human reviewer vote on a proposal."""
    reviewer_id: str
    decision: str       # 'approved' | 'rejected'
    comment: str
    voted_at: str

    def dict(self):
        return asdict(self)


@dataclass
class Proposal:
    """AIP Action Proposal — awaits HITL approval"""
    id: str
    query: str
    events: list[FootageEvent]
    compiled_clip_url: Optional[str]
    ai_summary: str
    consensus_votes: list[dict]
    consensus_result: str       # agreed | locked
    status: str                 # pending | approved | rejected
    created_at: str
    approved_by: Optional[str] = None
    incident_report: Optional[dict] = None
    workflow_run: Optional[dict] = None
    reviewer_votes: list[dict] = field(default_factory=list)
    requires_reviewers: int = 1

    def dict(self):
        return {
            "id": self.id,
            "query": self.query,
            "events": [e.dict() if hasattr(e, "dict") else e for e in self.events],
            "compiled_clip_url": self.compiled_clip_url,
            "ai_summary": self.ai_summary,
            "consensus_votes": self.consensus_votes,
            "consensus_result": self.consensus_result,
            "status": self.status,
            "created_at": self.created_at,
            "approved_by": self.approved_by,
            "incident_report": self.incident_report,
            "workflow_run": self.workflow_run,
            "reviewer_votes": self.reviewer_votes,
            "requires_reviewers": self.requires_reviewers,
        }


@dataclass
class Comment:
    """User comment attached to a proposal."""
    id: str
    proposal_id: str
    author: str
    text: str
    created_at: str

    def dict(self):
        return asdict(self)


@dataclass
class ScheduledScan:
    """Recurring automated footage scan."""
    id: str
    name: str
    query: str
    cron_expr: str              # standard 5-field cron: "*/30 * * * *"
    active: bool
    created_at: str
    last_run: Optional[str] = None
    video_ids: Optional[list[str]] = None
    last_result: Optional[str] = None   # 'success' | 'error' | None

    def dict(self):
        return asdict(self)


class OntologyStore:
    """Durable local store: proposals, comments, schedules, settings.

    SQLite for single-container simplicity. The same interface works with
    Postgres for multi-instance deployments — swap the _connect() method.
    """

    def __init__(self, database_path: str = "footageos.db"):
        self.database_path = str(Path(database_path))
        self._initialize()

    def _connect(self):
        connection = sqlite3.connect(self.database_path, timeout=5)
        connection.row_factory = sqlite3.Row
        return connection

    @contextmanager
    def _connection(self):
        connection = self._connect()
        try:
            yield connection
            connection.commit()
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()

    def _initialize(self):
        with self._connection() as conn:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS proposals (
                    id TEXT PRIMARY KEY,
                    status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected')),
                    created_at TEXT NOT NULL,
                    payload TEXT NOT NULL
                )
            """)
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_proposals_created_at ON proposals(created_at DESC)"
            )
            conn.execute("""
                CREATE TABLE IF NOT EXISTS comments (
                    id TEXT PRIMARY KEY,
                    proposal_id TEXT NOT NULL,
                    author TEXT NOT NULL,
                    text TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
            """)
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_comments_pid ON comments(proposal_id)"
            )
            conn.execute("""
                CREATE TABLE IF NOT EXISTS schedules (
                    id TEXT PRIMARY KEY,
                    active INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL,
                    payload TEXT NOT NULL
                )
            """)
            conn.execute("""
                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                )
            """)
            conn.execute("""
                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    email TEXT UNIQUE NOT NULL,
                    name TEXT NOT NULL,
                    role TEXT NOT NULL CHECK(role IN ('admin','reviewer','viewer')),
                    password_hash TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
            """)
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)"
            )
            conn.execute("""
                CREATE TABLE IF NOT EXISTS videos (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    url TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    payload TEXT NOT NULL
                )
            """)
            conn.execute("""
                CREATE TABLE IF NOT EXISTS oauth_tokens (
                    user_id   TEXT NOT NULL,
                    platform  TEXT NOT NULL CHECK(platform IN ('youtube','instagram','tiktok')),
                    access_token  TEXT NOT NULL,
                    refresh_token TEXT,
                    token_expiry  TEXT,
                    channel_id    TEXT,
                    channel_name  TEXT,
                    handle        TEXT,
                    connected_at  TEXT NOT NULL,
                    PRIMARY KEY (user_id, platform)
                )
            """)
            # Seed demo accounts if table is empty
            count = conn.execute("SELECT COUNT(*) as c FROM users").fetchone()["c"]
            if count == 0:
                from auth import hash_password
                now = datetime.now(timezone.utc).isoformat()
                demos = [
                    ("usr-admin-01", "admin@footageos.io", "System Admin", "admin", hash_password("admin123")),
                    ("usr-rev-01",   "reviewer@footageos.io", "Lead Reviewer", "reviewer", hash_password("reviewer123")),
                    ("usr-view-01",  "viewer@footageos.io", "Field Auditor", "viewer", hash_password("viewer123")),
                ]
                for uid, email, name, role, p_hash in demos:
                    conn.execute(
                        "INSERT INTO users (id, email, name, role, password_hash, created_at) VALUES (?,?,?,?,?,?)",
                        (uid, email, name, role, p_hash, now),
                    )

    # ── User helpers ────────────────────────────────────────────────────────

    def get_user_by_email(self, email: str) -> Optional[dict]:
        with self._connection() as conn:
            row = conn.execute(
                "SELECT id, email, name, role, password_hash, created_at FROM users WHERE LOWER(email) = LOWER(?)",
                (email.strip(),),
            ).fetchone()
        return dict(row) if row else None

    def get_user(self, user_id: str) -> Optional[dict]:
        with self._connection() as conn:
            row = conn.execute(
                "SELECT id, email, name, role, password_hash, created_at FROM users WHERE id = ?",
                (user_id,),
            ).fetchone()
        return dict(row) if row else None

    def list_users(self) -> list[dict]:
        with self._connection() as conn:
            rows = conn.execute(
                "SELECT id, email, name, role, created_at FROM users ORDER BY created_at ASC"
            ).fetchall()
        return [dict(r) for r in rows]

    # ── Proposal helpers ────────────────────────────────────────────────────

    @staticmethod
    def _from_dict(payload: dict) -> Proposal:
        events = [FootageEvent(**e) for e in payload.pop("events", [])]
        payload.setdefault("reviewer_votes", [])
        payload.setdefault("requires_reviewers", 1)
        return Proposal(events=events, **payload)

    def add_proposal(self, proposal: Proposal):
        with self._connection() as conn:
            conn.execute(
                "INSERT INTO proposals (id, status, created_at, payload) VALUES (?,?,?,?)",
                (proposal.id, proposal.status, proposal.created_at, json.dumps(proposal.dict())),
            )

    def get_proposal(self, proposal_id: str) -> Optional[Proposal]:
        with self._connection() as conn:
            row = conn.execute(
                "SELECT payload FROM proposals WHERE id = ?", (proposal_id,)
            ).fetchone()
        return self._from_dict(json.loads(row["payload"])) if row else None

    def update_status(
        self,
        proposal_id: str,
        status: str,
        approved_by: str = "operator",
        incident_report: Optional[dict] = None,
    ) -> Proposal:
        with self._connection() as conn:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute(
                "SELECT payload FROM proposals WHERE id = ?", (proposal_id,)
            ).fetchone()
            if not row:
                raise KeyError(f"Proposal {proposal_id} not found")
            proposal = self._from_dict(json.loads(row["payload"]))
            if proposal.status != "pending":
                raise ValueError(f"Proposal is already {proposal.status}")
            proposal.status = status
            if status == "approved":
                proposal.approved_by = approved_by
                proposal.incident_report = incident_report
            conn.execute(
                "UPDATE proposals SET status=?, payload=? WHERE id=?",
                (proposal.status, json.dumps(proposal.dict()), proposal_id),
            )
        return proposal

    def add_reviewer_vote(self, proposal_id: str, vote: ReviewerVote) -> Proposal:
        """Add a human reviewer vote; auto-resolves when threshold is met."""
        with self._connection() as conn:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute(
                "SELECT payload FROM proposals WHERE id = ?", (proposal_id,)
            ).fetchone()
            if not row:
                raise KeyError(f"Proposal {proposal_id} not found")
            proposal = self._from_dict(json.loads(row["payload"]))
            if proposal.status != "pending":
                raise ValueError(f"Proposal is already {proposal.status}")
            # Replace existing vote from same reviewer
            proposal.reviewer_votes = [
                v for v in proposal.reviewer_votes if v.get("reviewer_id") != vote.reviewer_id
            ]
            proposal.reviewer_votes.append(vote.dict())
            # Auto-resolve when threshold reached
            approved = sum(1 for v in proposal.reviewer_votes if v["decision"] == "approved")
            rejected = sum(1 for v in proposal.reviewer_votes if v["decision"] == "rejected")
            if approved >= proposal.requires_reviewers:
                proposal.status = "approved"
                proposal.approved_by = vote.reviewer_id
            elif rejected >= proposal.requires_reviewers:
                proposal.status = "rejected"
            conn.execute(
                "UPDATE proposals SET status=?, payload=? WHERE id=?",
                (proposal.status, json.dumps(proposal.dict()), proposal_id),
            )
        return proposal

    def list_proposals(self) -> list[Proposal]:
        with self._connection() as conn:
            rows = conn.execute(
                "SELECT payload FROM proposals ORDER BY created_at DESC"
            ).fetchall()
        return [self._from_dict(json.loads(r["payload"])) for r in rows]

    def list_events(self) -> list[FootageEvent]:
        return [e for p in self.list_proposals() for e in p.events]

    # ── Comments ────────────────────────────────────────────────────────────

    def add_comment(self, comment: Comment):
        with self._connection() as conn:
            conn.execute(
                "INSERT INTO comments (id, proposal_id, author, text, created_at) VALUES (?,?,?,?,?)",
                (comment.id, comment.proposal_id, comment.author, comment.text, comment.created_at),
            )

    def list_comments(self, proposal_id: str) -> list[Comment]:
        with self._connection() as conn:
            rows = conn.execute(
                "SELECT * FROM comments WHERE proposal_id=? ORDER BY created_at ASC",
                (proposal_id,),
            ).fetchall()
        return [
            Comment(id=r["id"], proposal_id=r["proposal_id"], author=r["author"],
                    text=r["text"], created_at=r["created_at"])
            for r in rows
        ]

    # ── Schedules ───────────────────────────────────────────────────────────

    def add_schedule(self, scan: ScheduledScan):
        with self._connection() as conn:
            conn.execute(
                "INSERT INTO schedules (id, active, created_at, payload) VALUES (?,?,?,?)",
                (scan.id, 1 if scan.active else 0, scan.created_at, json.dumps(scan.dict())),
            )

    def get_schedule(self, schedule_id: str) -> Optional[ScheduledScan]:
        with self._connection() as conn:
            row = conn.execute(
                "SELECT payload FROM schedules WHERE id=?", (schedule_id,)
            ).fetchone()
        return ScheduledScan(**json.loads(row["payload"])) if row else None

    def list_schedules(self) -> list[ScheduledScan]:
        with self._connection() as conn:
            rows = conn.execute(
                "SELECT payload FROM schedules ORDER BY created_at DESC"
            ).fetchall()
        return [ScheduledScan(**json.loads(r["payload"])) for r in rows]

    def update_schedule(self, schedule_id: str, patch: dict):
        with self._connection() as conn:
            row = conn.execute(
                "SELECT payload FROM schedules WHERE id=?", (schedule_id,)
            ).fetchone()
            if not row:
                raise KeyError(f"Schedule {schedule_id} not found")
            d = {**json.loads(row["payload"]), **patch}
            conn.execute(
                "UPDATE schedules SET active=?, payload=? WHERE id=?",
                (1 if d.get("active", True) else 0, json.dumps(d), schedule_id),
            )

    def delete_schedule(self, schedule_id: str):
        with self._connection() as conn:
            conn.execute("DELETE FROM schedules WHERE id=?", (schedule_id,))

    # ── Settings ────────────────────────────────────────────────────────────

    def get_settings(self) -> dict:
        with self._connection() as conn:
            rows = conn.execute("SELECT key, value FROM settings").fetchall()
        return {r["key"]: json.loads(r["value"]) for r in rows}

    def save_settings(self, settings: dict):
        with self._connection() as conn:
            for key, value in settings.items():
                conn.execute(
                    "INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)",
                    (key, json.dumps(value)),
                )

    # ── Video helpers ────────────────────────────────────────────────────────

    def add_video(self, video: dict):
        with self._connection() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO videos (id, name, url, created_at, payload) VALUES (?,?,?,?,?)",
                (
                    video["id"],
                    video.get("name", "Untitled Video"),
                    video.get("url", ""),
                    video.get("upload_time", datetime.now(timezone.utc).isoformat()),
                    json.dumps(video),
                ),
            )

    def list_videos(self) -> list[dict]:
        with self._connection() as conn:
            rows = conn.execute(
                "SELECT payload FROM videos ORDER BY created_at DESC"
            ).fetchall()
        return [json.loads(r["payload"]) for r in rows]

    def get_video(self, video_id: str) -> Optional[dict]:
        with self._connection() as conn:
            row = conn.execute(
                "SELECT payload FROM videos WHERE id = ?", (video_id,)
            ).fetchone()
        return json.loads(row["payload"]) if row else None

    # ── Analytics ───────────────────────────────────────────────────────────

    def get_analytics(self) -> dict:
        proposals = self.list_proposals()
        all_events = [e for p in proposals for e in p.events]

        severity_counts = {"low": 0, "medium": 0, "high": 0, "critical": 0}
        for e in all_events:
            severity_counts[e.severity] = severity_counts.get(e.severity, 0) + 1

        status_counts = {"pending": 0, "approved": 0, "rejected": 0}
        for p in proposals:
            status_counts[p.status] = status_counts.get(p.status, 0) + 1

        resolved = status_counts["approved"] + status_counts["rejected"]
        approval_rate = (status_counts["approved"] / resolved * 100) if resolved > 0 else 0

        tag_counter = Counter(tag for e in all_events for tag in e.tags)
        top_tags = [{"tag": t, "count": c} for t, c in tag_counter.most_common(10)]

        video_counter = Counter(e.source_video_id for e in all_events)
        video_names = {e.source_video_id: e.source_video_name for e in all_events}
        top_videos = [
            {"video_id": vid, "name": video_names.get(vid, vid), "count": cnt}
            for vid, cnt in video_counter.most_common(5)
        ]

        # Events per day — last 30 days
        now = datetime.now(timezone.utc)
        day_counts: dict[str, int] = {}
        for p in proposals:
            try:
                dt = datetime.fromisoformat(p.created_at.replace("Z", "+00:00"))
                if (now - dt).days <= 29:
                    key = dt.strftime("%Y-%m-%d")
                    day_counts[key] = day_counts.get(key, 0) + len(p.events)
            except Exception:
                pass
        timeline = [
            {"date": (now - timedelta(days=i)).strftime("%Y-%m-%d"),
             "count": day_counts.get((now - timedelta(days=i)).strftime("%Y-%m-%d"), 0)}
            for i in range(29, -1, -1)
        ]

        avg_confidence = (
            sum(e.confidence for e in all_events) / len(all_events) if all_events else 0
        )

        return {
            "total_proposals": len(proposals),
            "total_events": len(all_events),
            "avg_confidence": round(avg_confidence, 3),
            "approval_rate": round(approval_rate, 1),
            "severity_breakdown": severity_counts,
            "status_breakdown": status_counts,
            "top_tags": top_tags,
            "top_videos": top_videos,
            "timeline": timeline,
            "recent_proposals": [
                {
                    "id": p.id,
                    "query": p.query,
                    "status": p.status,
                    "events": len(p.events),
                    "created_at": p.created_at,
                }
                for p in proposals[:10]
            ],
        }

    # ── OAuth Token Helpers ───────────────────────────────────────────────

    def save_oauth_token(
        self,
        user_id: str,
        platform: str,
        access_token: str,
        refresh_token: Optional[str],
        token_expiry: Optional[str],
        channel_id: Optional[str],
        channel_name: Optional[str],
        handle: Optional[str],
    ) -> None:
        """Upsert an OAuth token record for a user+platform pair."""
        now = datetime.now(timezone.utc).isoformat()
        with self._connection() as conn:
            conn.execute("""
                INSERT INTO oauth_tokens
                    (user_id, platform, access_token, refresh_token, token_expiry,
                     channel_id, channel_name, handle, connected_at)
                VALUES (?,?,?,?,?,?,?,?,?)
                ON CONFLICT(user_id, platform) DO UPDATE SET
                    access_token  = excluded.access_token,
                    refresh_token = excluded.refresh_token,
                    token_expiry  = excluded.token_expiry,
                    channel_id    = excluded.channel_id,
                    channel_name  = excluded.channel_name,
                    handle        = excluded.handle,
                    connected_at  = excluded.connected_at
            """, (user_id, platform, access_token, refresh_token,
                  token_expiry, channel_id, channel_name, handle, now))

    def get_oauth_token(self, user_id: str, platform: str) -> Optional[dict]:
        """Return the OAuth token row for a given user and platform, or None."""
        with self._connection() as conn:
            row = conn.execute(
                "SELECT * FROM oauth_tokens WHERE user_id=? AND platform=?",
                (user_id, platform)
            ).fetchone()
        return dict(row) if row else None

    def delete_oauth_token(self, user_id: str, platform: str) -> None:
        """Remove the OAuth connection for a user+platform."""
        with self._connection() as conn:
            conn.execute(
                "DELETE FROM oauth_tokens WHERE user_id=? AND platform=?",
                (user_id, platform)
            )

    def list_oauth_tokens(self, user_id: str) -> list[dict]:
        """List all connected OAuth platforms for a user (access_token redacted)."""
        with self._connection() as conn:
            rows = conn.execute(
                """SELECT platform, channel_id, channel_name, handle, connected_at
                   FROM oauth_tokens WHERE user_id=?""",
                (user_id,)
            ).fetchall()
        return [dict(r) for r in rows]
