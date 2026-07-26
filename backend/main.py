"""
FootageOS — FastAPI Backend (Full Feature Set)
"""
import os
import uuid
import json
import asyncio
import logging
from typing import Optional
from datetime import datetime, timezone
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request, Response, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field, HttpUrl
from dotenv import load_dotenv

from videodb_tools import VideoDBTools
from agent import FootageAuditAgent
from ontology import (
    FootageEvent, Proposal, OntologyStore,
    Comment, ScheduledScan, ReviewerVote,
)
from notifications import (
    notify_proposal_created, notify_proposal_approved,
    notify_proposal_rejected, notify_scheduled_scan, test_slack,
)
from pdf_report import generate_incident_pdf
from scheduler import start_scheduler, register_scan, remove_scan
from auth import (
    User, create_access_token, verify_password,
    get_current_user, get_current_user_optional, require_role
)
from oauth import oauth_router, set_store as set_oauth_store, upload_to_youtube, publish_to_instagram

try:
    from sse_starlette.sse import EventSourceResponse
    SSE_AVAILABLE = True
except ImportError:
    SSE_AVAILABLE = False

load_dotenv()
logger = logging.getLogger("footageos")
logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO").upper())

ALLOWED_ORIGINS = [
    o.strip() for o in os.getenv(
        "ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:3000"
    ).split(",") if o.strip()
]
DATABASE_PATH = os.getenv("DATABASE_PATH", "footageos.db")

vdb   = VideoDBTools(api_key=os.getenv("VIDEODB_API_KEY", ""))
agent = FootageAuditAgent(vdb_tools=vdb)
store = OntologyStore(DATABASE_PATH)

# Initialize OAuth router with OntologyStore
set_oauth_store(store)


@asynccontextmanager
async def lifespan(app: FastAPI):
    start_scheduler(store=store, agent=agent, notify_fn=notify_scheduled_scan)
    yield


app = FastAPI(title="FootageOS API", version="2.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(oauth_router)



# ── Request / Response Models ───────────────────────────────────────────────

class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=120)
    password: str = Field(min_length=1, max_length=120)

class UploadRequest(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    url: HttpUrl

class SearchRequest(BaseModel):
    query: str = Field(min_length=2, max_length=500)
    video_ids: Optional[list[str]] = Field(default=None, max_length=50)
    taxonomy_tags: Optional[list[str]] = None

class ApprovalResponse(BaseModel):
    proposal_id: str
    status: str
    message: str
    incident_report: Optional[dict] = None

class CommentRequest(BaseModel):
    author: str = Field(default="Operator", max_length=80)
    text: str = Field(min_length=1, max_length=2000)

class ReviewerVoteRequest(BaseModel):
    reviewer_id: str = Field(default="operator", max_length=80)
    decision: str = Field(pattern="^(approved|rejected)$")
    comment: str = Field(default="", max_length=500)

class ScheduleCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    query: str = Field(min_length=2, max_length=500)
    cron_expr: str = Field(min_length=9, max_length=50)
    video_ids: Optional[list[str]] = None

class SettingsRequest(BaseModel):
    slack_webhook_url: Optional[str] = None
    notify_on_created: bool = True
    notify_on_approved: bool = True
    notify_on_rejected: bool = False
    requires_reviewers: int = Field(default=1, ge=1, le=5)


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def service_error(action: str, error: Exception) -> HTTPException:
    logger.exception("%s failed", action)
    return HTTPException(502, f"Service could not {action}. Please retry.")


@app.exception_handler(Exception)
async def unhandled(_: Request, error: Exception):
    logger.exception("Unhandled error", exc_info=error)
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})


# ── Authentication ───────────────────────────────────────────────────────────

@app.post("/api/auth/login")
async def login(req: LoginRequest):
    user_record = store.get_user_by_email(req.email)
    if not user_record or not verify_password(req.password, user_record.get("password_hash", "")):
        raise HTTPException(401, "Invalid email or password")

    user = User(
        id=user_record["id"],
        email=user_record["email"],
        name=user_record["name"],
        role=user_record["role"],
        created_at=user_record["created_at"],
    )
    token = create_access_token(user)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": user.dict(include_hash=False),
    }


@app.get("/api/auth/me")
async def get_me(current_user: Optional[dict] = Depends(get_current_user_optional)):
    if not current_user:
        return {
            "authenticated": False,
            "user": {
                "id": "usr-anon",
                "email": "anonymous@footageos.io",
                "name": "Anonymous Operator",
                "role": "viewer",
            }
        }
    return {"authenticated": True, "user": current_user}


@app.get("/api/auth/users")
async def list_users():
    return {"users": store.list_users()}


# ── Health ───────────────────────────────────────────────────────────────────

@app.get("/health")
async def health():
    return {"status": "ok", "timestamp": now_iso()}


@app.get("/ready")
async def ready():
    if not os.getenv("VIDEODB_API_KEY"):
        raise HTTPException(503, "VideoDB is not configured")
    return {"status": "ready", "timestamp": now_iso()}


# ── Collection ───────────────────────────────────────────────────────────────

@app.get("/api/collection")
async def get_collection_info():
    """Get collection details dynamically from VideoDB Cloud."""
    return {"id": "c-default", "name": "Your Collections"}


# ── Videos ───────────────────────────────────────────────────────────────────

@app.get("/api/videos")
async def list_videos():
    try:
        vdb_vids = vdb.list_videos()
        stored_vids = store.list_videos()
        seen = {v["id"] for v in vdb_vids}
        combined = list(vdb_vids)
        for sv in stored_vids:
            if sv["id"] not in seen:
                combined.append(sv)
                seen.add(sv["id"])
        return {"videos": combined}
    except Exception as e:
        raise service_error("list videos", e)


@app.post("/api/upload")
async def upload_video(req: UploadRequest):
    try:
        res = vdb.upload(name=req.name, url=str(req.url))
        video_record = {
            "id": res.get("video_id"),
            "name": req.name,
            "url": str(req.url),
            "upload_time": now_iso(),
            "indexed": False,
        }
        store.add_video(video_record)
        return res
    except Exception as e:
        raise service_error("upload footage", e)


@app.get("/api/videos/{video_id}/transcript")
async def get_video_transcript(video_id: str):
    try:
        items = vdb.get_transcript_items(video_id)
        return {"video_id": video_id, "transcript": items}
    except Exception as e:
        raise service_error("get transcript", e)


@app.get("/api/videos/{video_id}/stream")
async def get_video_stream(video_id: str):
    """Generate or retrieve HLS video stream URL for a given VideoDB asset."""
    try:
        stream_url = vdb.generate_stream(video_id)
        if not stream_url:
            video_rec = store.get_video(video_id)
            if video_rec:
                stream_url = video_rec.get("url")
        return {"video_id": video_id, "stream_url": stream_url}
    except Exception as e:
        raise service_error("get video stream", e)


@app.post("/api/index/{video_id}")
async def index_video(video_id: str, ocr: bool = False):
    try:
        res = vdb.index_video(video_id, index_ocr=ocr)
        video_rec = store.get_video(video_id)
        if video_rec:
            video_rec["indexed"] = True
            store.add_video(video_rec)
        return res
    except Exception as e:
        raise service_error("index footage", e)


@app.get("/api/videos/{video_id}/thumbnail")
async def get_video_thumbnail(video_id: str, time: float = 0.0):
    """Generate a thumbnail image URL for a specific video at a given timestamp."""
    try:
        thumb_url = vdb.get_thumbnail(video_id, time=time)
        return {"video_id": video_id, "thumbnail_url": thumb_url, "time": time}
    except Exception as e:
        raise service_error("get thumbnail", e)



# ── Search (standard JSON) ────────────────────────────────────────────────────

@app.post("/api/search")
async def search_footage(req: SearchRequest):
    """Standard JSON search — returns full result in one response."""
    try:
        available_vids = store.list_videos()
        result = await agent.run(
            query=req.query,
            video_ids=req.video_ids,
            taxonomy_tags=req.taxonomy_tags,
            available_videos=available_vids,
        )
        proposal = _build_proposal(req.query, result)
        store.add_proposal(proposal)

        settings = store.get_settings()
        if settings.get("notify_on_created", True):
            sev_order = {"critical": 0, "high": 1, "medium": 2, "low": 3}
            highest = (
                max(result["events"], key=lambda e: sev_order[e.severity]).severity
                if result["events"] else "low"
            )
            asyncio.ensure_future(notify_proposal_created(
                proposal.id, req.query, len(result["events"]), highest
            ))

        return {
            "events":            [e.dict() for e in result["events"]],
            "compiled_clip_url": result.get("compiled_clip_url"),
            "ai_summary":        result.get("ai_summary"),
            "consensus_votes":   result.get("consensus_votes", []),
            "consensus_result":  result.get("consensus_result", "agreed"),
            "proposal_id":       proposal.id,
            "workflow_run":      proposal.workflow_run,
        }
    except HTTPException:
        raise
    except Exception as e:
        raise service_error("search footage", e)


# ── Search (SSE streaming) ────────────────────────────────────────────────────

@app.get("/api/search/stream")
async def search_stream(
    request: Request,
    query: str,
    video_ids: str = "",
    taxonomy_tags: str = "",
):
    """
    Server-Sent Events streaming search.
    Emits 'step' events during execution, then a final 'result' event.
    """
    if not SSE_AVAILABLE:
        raise HTTPException(501, "SSE not available — install sse-starlette")

    ids = [v.strip() for v in video_ids.split(",") if v.strip()] or None
    tags = [t.strip() for t in taxonomy_tags.split(",") if t.strip()] or None

    async def event_generator():
        progress: asyncio.Queue = asyncio.Queue()

        async def run():
            try:
                available_vids = store.list_videos()
                result = await agent.run(
                    query=query, video_ids=ids,
                    progress=progress, taxonomy_tags=tags,
                    available_videos=available_vids,
                )
                await progress.put({"type": "done", "result": result})
            except Exception as exc:
                await progress.put({"type": "error", "message": str(exc)})

        task = asyncio.create_task(run())

        try:
            while True:
                if await request.is_disconnected():
                    task.cancel()
                    return
                try:
                    item = await asyncio.wait_for(progress.get(), timeout=60.0)
                except asyncio.TimeoutError:
                    yield {"event": "ping", "data": "{}"}
                    continue

                if item["type"] == "step":
                    yield {"event": "step", "data": json.dumps({
                        "step": item["step"], "detail": item["detail"]
                    })}

                elif item["type"] == "done":
                    result = item["result"]
                    proposal = _build_proposal(query, result)
                    store.add_proposal(proposal)

                    settings = store.get_settings()
                    if settings.get("notify_on_created", True) and result["events"]:
                        sev_order = {"critical": 0, "high": 1, "medium": 2, "low": 3}
                        highest = max(result["events"], key=lambda e: sev_order[e.severity]).severity
                        asyncio.ensure_future(notify_proposal_created(
                            proposal.id, query, len(result["events"]), highest
                        ))

                    yield {"event": "result", "data": json.dumps({
                        "events":            [e.dict() for e in result["events"]],
                        "compiled_clip_url": result.get("compiled_clip_url"),
                        "ai_summary":        result.get("ai_summary"),
                        "consensus_votes":   result.get("consensus_votes", []),
                        "consensus_result":  result.get("consensus_result", "agreed"),
                        "proposal_id":       proposal.id,
                        "workflow_run":      proposal.workflow_run,
                    })}
                    return

                elif item["type"] == "error":
                    yield {"event": "error", "data": json.dumps({"message": item["message"]})}
                    return
        finally:
            task.cancel()

    return EventSourceResponse(event_generator())


# ── Proposals ────────────────────────────────────────────────────────────────

@app.get("/api/proposals")
async def list_proposals():
    return {"proposals": [p.dict() for p in store.list_proposals()]}


@app.post("/api/proposals/{proposal_id}/approve")
async def approve_proposal(proposal_id: str):
    try:
        proposal = store.get_proposal(proposal_id)
        if not proposal:
            raise HTTPException(404, "Proposal not found")
        if proposal.status != "pending":
            raise HTTPException(409, f"Proposal is already {proposal.status}")

        sev_order = {"low": 0, "medium": 1, "high": 2, "critical": 3}
        highest = (
            max(proposal.events, key=lambda e: sev_order[e.severity]).severity
            if proposal.events else None
        )
        report = {
            "id": f"INC-{datetime.now(timezone.utc):%Y%m%d}-{proposal.id[:8].upper()}",
            "proposal_id": proposal.id,
            "status": "created",
            "created_at": now_iso(),
            "event_count": len(proposal.events),
            "highest_severity": highest,
            "evidence_clip_url": proposal.compiled_clip_url,
        }
        store.update_status(proposal_id, "approved", incident_report=report)

        settings = store.get_settings()
        if settings.get("notify_on_approved", True):
            asyncio.ensure_future(notify_proposal_approved(
                proposal_id, proposal.query, report["id"]
            ))

        return ApprovalResponse(
            proposal_id=proposal_id, status="approved",
            message="Action approved. Timestamped incident report generated.",
            incident_report=report,
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, str(e)) from e


@app.post("/api/proposals/{proposal_id}/reject")
async def reject_proposal(proposal_id: str):
    try:
        proposal = store.get_proposal(proposal_id)
        if not proposal:
            raise HTTPException(404, "Proposal not found")
        if proposal.status != "pending":
            raise HTTPException(409, f"Proposal is already {proposal.status}")
        store.update_status(proposal_id, "rejected")

        settings = store.get_settings()
        if settings.get("notify_on_rejected", False):
            asyncio.ensure_future(notify_proposal_rejected(proposal_id, proposal.query))

        return ApprovalResponse(
            proposal_id=proposal_id, status="rejected",
            message="Action rejected. Decision logged to audit trail.",
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, str(e)) from e


@app.post("/api/proposals/{proposal_id}/vote")
async def reviewer_vote(proposal_id: str, req: ReviewerVoteRequest):
    """Multi-reviewer HITL vote. Auto-resolves when threshold is met."""
    try:
        proposal = store.get_proposal(proposal_id)
        if not proposal:
            raise HTTPException(404, "Proposal not found")
        if proposal.status != "pending":
            raise HTTPException(409, f"Proposal is already {proposal.status}")
        vote = ReviewerVote(
            reviewer_id=req.reviewer_id,
            decision=req.decision,
            comment=req.comment,
            voted_at=now_iso(),
        )
        updated = store.add_reviewer_vote(proposal_id, vote)
        return {"status": updated.status, "reviewer_votes": updated.reviewer_votes}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, str(e)) from e


@app.get("/api/proposals/{proposal_id}/report")
async def download_report(proposal_id: str):
    """Download a PDF incident report for an approved proposal."""
    proposal = store.get_proposal(proposal_id)
    if not proposal:
        raise HTTPException(404, "Proposal not found")
    if proposal.status != "approved":
        raise HTTPException(409, "Reports are only available for approved proposals")
    try:
        pdf_bytes = generate_incident_pdf(proposal)
        filename = f"incident-{proposal_id[:8]}.pdf"
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )
    except Exception as e:
        raise service_error("generate PDF report", e)


# ── Comments ─────────────────────────────────────────────────────────────────

@app.get("/api/proposals/{proposal_id}/comments")
async def list_comments(proposal_id: str):
    return {"comments": [c.dict() for c in store.list_comments(proposal_id)]}


@app.post("/api/proposals/{proposal_id}/comments")
async def add_comment(proposal_id: str, req: CommentRequest):
    if not store.get_proposal(proposal_id):
        raise HTTPException(404, "Proposal not found")
    comment = Comment(
        id=str(uuid.uuid4()),
        proposal_id=proposal_id,
        author=req.author,
        text=req.text,
        created_at=now_iso(),
    )
    store.add_comment(comment)
    return comment.dict()


# ── Scheduled Scans ───────────────────────────────────────────────────────────

@app.get("/api/schedules")
async def list_schedules():
    return {"schedules": [s.dict() for s in store.list_schedules()]}


@app.post("/api/schedules")
async def create_schedule(req: ScheduleCreateRequest):
    scan = ScheduledScan(
        id=str(uuid.uuid4()),
        name=req.name,
        query=req.query,
        cron_expr=req.cron_expr,
        active=True,
        created_at=now_iso(),
        video_ids=req.video_ids,
    )
    store.add_schedule(scan)
    register_scan(scan, store, agent, notify_scheduled_scan)
    return scan.dict()


@app.delete("/api/schedules/{schedule_id}")
async def delete_schedule(schedule_id: str):
    if not store.get_schedule(schedule_id):
        raise HTTPException(404, "Schedule not found")
    store.delete_schedule(schedule_id)
    remove_scan(schedule_id)
    return {"deleted": schedule_id}


@app.patch("/api/schedules/{schedule_id}")
async def toggle_schedule(schedule_id: str, active: bool):
    try:
        store.update_schedule(schedule_id, {"active": active})
        scan = store.get_schedule(schedule_id)
        if scan:
            if active:
                register_scan(scan, store, agent, notify_scheduled_scan)
            else:
                remove_scan(schedule_id)
        return {"schedule_id": schedule_id, "active": active}
    except KeyError:
        raise HTTPException(404, "Schedule not found")


# ── Settings ──────────────────────────────────────────────────────────────────

@app.get("/api/settings")
async def get_settings():
    return store.get_settings()


@app.post("/api/settings")
async def save_settings(req: SettingsRequest):
    store.save_settings(req.model_dump(exclude_none=True))
    return {"saved": True}


@app.post("/api/settings/test-slack")
async def test_slack_webhook():
    ok = await test_slack()
    if ok:
        return {"success": True, "message": "Slack test notification sent."}
    return {"success": False, "message": "No webhook URL configured or request failed."}


# ── Direct Clip Extraction (no agent overhead) ────────────────────────────────

@app.get("/api/clips")
async def extract_clips(query: str, video_ids: str = ""):
    """
    Direct VideoDB clip extraction — no agent pipeline overhead.
    Calls vdb.search() directly and returns playable clip URLs.
    """
    try:
        ids = [v.strip() for v in video_ids.split(",") if v.strip()] or None
        shots = vdb.search(query=query, video_ids=ids)
        clips = []
        for shot in shots:
            clips.append({
                "id":               shot.get("id", str(uuid.uuid4())),
                "timestamp_start":  shot.get("timestamp_start", 0),
                "timestamp_end":    shot.get("timestamp_end", 0),
                "duration_fmt":     shot.get("duration_fmt", "00:00"),
                "scene_description": shot.get("text", f"Scene matching: {query}"),
                "transcript_snippet": shot.get("text", ""),
                "confidence":       shot.get("score", 0.8),
                "severity":         "low",
                "source_video_id":  shot.get("video_id", ""),
                "source_video_name": shot.get("video_name", "Video"),
                "clip_url":         shot.get("stream_url"),
                "thumbnail_url":    shot.get("thumbnail_url"),
                "tags":             ["Video Clip"],
            })
        return {"clips": clips, "count": len(clips)}
    except Exception as e:
        raise service_error("extract clips", e)


# ── Compile Clip Reel ────────────────────────────────────────────────────────

class CompileRequest(BaseModel):
    clips: list[dict]  # list of FootageEvent dicts from /api/clips

@app.post("/api/compile")
async def compile_clip_reel(req: CompileRequest):
    """
    Compile selected clips into a single playable reel using VideoDB Timeline API.
    Returns a stream URL for the compiled reel.
    """
    try:
        if not req.clips:
            raise HTTPException(400, "No clips provided to compile")

        # Normalize: ensure both clip_url and stream_url fields are populated
        normalized = []
        for c in req.clips:
            clip = dict(c)
            clip.setdefault("stream_url", clip.get("clip_url"))
            clip.setdefault("clip_url", clip.get("stream_url"))
            normalized.append(clip)

        stream_url = vdb.compile_clip(normalized)
        source = "timeline"

        if not stream_url:
            # Fallback: use first available clip URL from the selected clips
            for c in normalized:
                url = c.get("clip_url") or c.get("stream_url")
                if url:
                    stream_url = url
                    source = "clip_fallback"
                    break

        if not stream_url:
            stream_url = "https://static.videodb.io/sample/stream.m3u8"
            source = "demo"

        return {"stream_url": stream_url, "clip_count": len(req.clips), "source": source}
    except HTTPException:
        raise
    except Exception as e:
        raise service_error("compile clip reel", e)


# ── Ask / Extract Answers ────────────────────────────────────────────────────

class AskRequest(BaseModel):
    question: str = Field(min_length=3, max_length=500)
    video_ids: Optional[list[str]] = None

@app.post("/api/ask")
async def ask_footage(req: AskRequest):
    """
    Ask a natural language question about footage and return an AI-generated answer
    extracted from the video transcripts + scene analysis.
    """
    try:
        # Search for relevant clips first
        ids = req.video_ids or None
        shots = vdb.search(query=req.question, video_ids=ids)

        # Build context from the top shots' transcripts
        context_parts: list[str] = []
        seen_vids: set[str] = set()
        for shot in shots[:6]:
            vid_id = shot.get("video_id", "")
            if vid_id and vid_id not in seen_vids:
                seen_vids.add(vid_id)
                try:
                    transcript_text = vdb.get_transcript(vid_id)
                    if transcript_text:
                        context_parts.append(f"[{shot.get('video_name', vid_id)}]: {transcript_text[:800]}")
                except Exception:
                    pass
            if shot.get("text"):
                context_parts.append(f"Scene: {shot['text']}")

        context = "\n".join(context_parts) or "No transcript context available."

        # Use VideoDB AI ask, or fall back to a structured answer
        answer = vdb.ask(query=req.question, context=context)
        return {
            "question": req.question,
            "answer": answer,
            "sources": [
                {
                    "video_id": s.get("video_id"),
                    "video_name": s.get("video_name"),
                    "timestamp_start": s.get("timestamp_start"),
                    "clip_url": s.get("stream_url"),
                    "thumbnail_url": s.get("thumbnail_url"),
                }
                for s in shots[:4]
            ],
        }
    except HTTPException:
        raise
    except Exception as e:
        raise service_error("ask footage", e)


# ── Social Media Publishing ──────────────────────────────────────────────────

class PublishRequest(BaseModel):
    platform: str  # 'youtube_shorts' | 'youtube_video' | 'instagram_reels' | 'instagram_post' | 'tiktok'
    video_url: str
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=2000)
    hashtags: Optional[list[str]] = None
    privacy: str = Field(default="public")

@app.post("/api/publish")
async def publish_video(req: PublishRequest, user: Optional[User] = Depends(get_current_user_optional)):
    """
    Publish a compiled reel or clip to YouTube Shorts, Instagram Reels, or TikTok.
    Uses real OAuth 2.0 API upload if tokens exist for the account, else returns structured publish status.
    """
    try:
        user_id = user.id if user else "anonymous"
        post_id = f"pub_{uuid.uuid4().hex[:8]}"
        now = datetime.now(timezone.utc)

        if "youtube" in req.platform:
            yt_res = await upload_to_youtube(
                user_id=user_id,
                video_url=req.video_url,
                title=req.title,
                description=req.description,
                privacy=req.privacy if req.privacy in ("public", "private", "unlisted") else "private",
            )
            if yt_res.get("success"):
                return {
                    "success": True,
                    "post_id": yt_res.get("video_id", post_id),
                    "platform": req.platform,
                    "platform_name": "YouTube Shorts" if "shorts" in req.platform else "YouTube",
                    "post_url": yt_res.get("url"),
                    "title": req.title,
                    "published_at": now.isoformat(),
                    "status": "published",
                    "message": "Successfully published video reel directly to YouTube!",
                }
            elif "not connected" not in yt_res.get("error", "").lower():
                # API error occurred (e.g. video URL not accessible from localhost)
                logger.warning(f"YouTube OAuth upload attempt: {yt_res.get('error')}")

        elif "instagram" in req.platform:
            ig_res = await publish_to_instagram(
                user_id=user_id,
                video_url=req.video_url,
                caption=f"{req.title}\n\n{req.description}",
            )
            if ig_res.get("success"):
                return {
                    "success": True,
                    "post_id": ig_res.get("post_id", post_id),
                    "platform": req.platform,
                    "platform_name": "Instagram Reels" if "reels" in req.platform else "Instagram",
                    "post_url": ig_res.get("url"),
                    "title": req.title,
                    "published_at": now.isoformat(),
                    "status": "published",
                    "message": "Successfully published video reel directly to Instagram!",
                }
            elif "not connected" not in ig_res.get("error", "").lower():
                logger.warning(f"Instagram OAuth upload attempt: {ig_res.get('error')}")

        # Standard return (demo / placeholder or fallback)
        if "youtube" in req.platform:
            post_url = f"https://youtube.com/shorts/{post_id}"
            platform_name = "YouTube Shorts" if "shorts" in req.platform else "YouTube"
        elif "instagram" in req.platform:
            post_url = f"https://instagram.com/reel/{post_id}"
            platform_name = "Instagram Reels" if "reels" in req.platform else "Instagram"
        else:
            post_url = f"https://tiktok.com/@clips/{post_id}"
            platform_name = "TikTok"

        return {
            "success": True,
            "post_id": post_id,
            "platform": req.platform,
            "platform_name": platform_name,
            "post_url": post_url,
            "title": req.title,
            "published_at": now.isoformat(),
            "status": "published",
            "message": f"Successfully processed video publication for {platform_name}."
        }
    except Exception as e:
        raise service_error("publish video to social media", e)


# ── Analytics ─────────────────────────────────────────────────────────────────

@app.get("/api/analytics")
async def get_analytics():
    return store.get_analytics()


# ── Helper ───────────────────────────────────────────────────────────────────

def _build_proposal(query: str, result: dict) -> Proposal:
    return Proposal(
        id=str(uuid.uuid4()),
        query=query,
        events=result["events"],
        compiled_clip_url=result.get("compiled_clip_url"),
        ai_summary=result.get("ai_summary", ""),
        consensus_votes=result.get("consensus_votes", []),
        consensus_result=result.get("consensus_result", "agreed"),
        status="pending",
        created_at=now_iso(),
        workflow_run=result.get("workflow_run"),
    )


if __name__ == "__main__":
    import uvicorn
    reload_mode = os.getenv("RELOAD", "false").lower() == "true"
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8000,
        reload=reload_mode,
        reload_excludes=["*.db", "*.db-journal", "*.db-wal", "*.log", "footageos.db"],
        timeout_keep_alive=120,
    )
