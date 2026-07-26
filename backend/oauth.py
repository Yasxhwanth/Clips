"""
oauth.py — YouTube & Instagram OAuth 2.0 flows
Mount this router in main.py:  app.include_router(oauth_router)

Required .env vars (leave empty to use setup-guide mode):
  YOUTUBE_CLIENT_ID
  YOUTUBE_CLIENT_SECRET
  YOUTUBE_REDIRECT_URI      (default: http://localhost:8000/api/oauth/youtube/callback)
  INSTAGRAM_APP_ID
  INSTAGRAM_APP_SECRET
  INSTAGRAM_REDIRECT_URI    (default: http://localhost:8000/api/oauth/instagram/callback)
  OAUTH_STATE_SECRET        (random secret for CSRF state verification)
  FRONTEND_URL              (default: http://localhost:5173)
"""

import os
import json
import secrets
import time
from datetime import datetime, timezone, timedelta
from typing import Optional
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import HTMLResponse, RedirectResponse

# ── Config ──────────────────────────────────────────────────────────────────

YOUTUBE_CLIENT_ID      = os.getenv("YOUTUBE_CLIENT_ID", "")
YOUTUBE_CLIENT_SECRET  = os.getenv("YOUTUBE_CLIENT_SECRET", "")
YOUTUBE_REDIRECT_URI   = os.getenv("YOUTUBE_REDIRECT_URI",
                                    "http://localhost:8000/api/oauth/youtube/callback")

INSTAGRAM_APP_ID       = os.getenv("INSTAGRAM_APP_ID", "")
INSTAGRAM_APP_SECRET   = os.getenv("INSTAGRAM_APP_SECRET", "")
INSTAGRAM_REDIRECT_URI = os.getenv("INSTAGRAM_REDIRECT_URI",
                                    "http://localhost:8000/api/oauth/instagram/callback")

OAUTH_STATE_SECRET     = os.getenv("OAUTH_STATE_SECRET", secrets.token_hex(32))
FRONTEND_URL           = os.getenv("FRONTEND_URL", "http://localhost:5173")

GOOGLE_AUTH_URL        = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL       = "https://oauth2.googleapis.com/token"
GOOGLE_CHANNELS_URL    = "https://www.googleapis.com/youtube/v3/channels"

INSTAGRAM_AUTH_URL     = "https://api.instagram.com/oauth/authorize"
INSTAGRAM_TOKEN_URL    = "https://api.instagram.com/oauth/access_token"
INSTAGRAM_LONG_TOKEN   = "https://graph.instagram.com/access_token"
INSTAGRAM_ME_URL       = "https://graph.instagram.com/me"

YOUTUBE_SCOPES = [
    "https://www.googleapis.com/auth/youtube.upload",
    "https://www.googleapis.com/auth/youtube.readonly",
    "openid",
    "email",
    "profile",
]

INSTAGRAM_SCOPES = ["user_profile", "user_media"]

# Shared OntologyStore — injected by main.py after import
_store = None

def set_store(store) -> None:
    global _store
    _store = store

def _require_store():
    if _store is None:
        raise HTTPException(500, "OAuth store not initialized")
    return _store

# ── CSRF State cache ─────────────────────────────────────────────────────────

_state_cache: dict[str, dict] = {}

def _generate_state(user_id: str, platform: str) -> str:
    token = secrets.token_urlsafe(32)
    _state_cache[token] = {
        "user_id": user_id,
        "platform": platform,
        "expires": time.time() + 600,
    }
    return token

def _verify_state(state: str) -> dict:
    entry = _state_cache.pop(state, None)
    if not entry or time.time() > entry["expires"]:
        raise HTTPException(400, "Invalid or expired OAuth state parameter")
    return entry

# ── Popup HTML helpers ────────────────────────────────────────────────────────

def _popup_success_html(platform: str, account_name: str, handle: str) -> HTMLResponse:
    msg = json.dumps({
        "type": "oauth_success",
        "platform": platform,
        "account_name": account_name,
        "handle": handle,
    })
    html = f"""<!DOCTYPE html>
<html>
<head><title>Connected!</title>
<style>
  body{{font-family:system-ui,sans-serif;display:flex;align-items:center;
       justify-content:center;height:100vh;margin:0;background:#f0fdf4;}}
  .box{{background:#fff;border:3px solid #000;box-shadow:6px 6px 0 #000;
        padding:40px 48px;text-align:center;max-width:340px;}}
  h2{{margin:0 0 8px;font-size:22px;}} p{{margin:0;color:#555;font-size:13px;}}
  .icon{{font-size:48px;margin-bottom:16px;}}
</style>
</head>
<body>
<div class="box">
  <div class="icon">&#x2705;</div>
  <h2>{platform.capitalize()} Connected!</h2>
  <p>Account: <strong>{account_name}</strong></p>
  <p style="margin-top:8px;color:#aaa;font-size:11px;">Closing window...</p>
</div>
<script>
  try{{if(window.opener)window.opener.postMessage({msg},'{FRONTEND_URL}');}}catch(e){{}}
  setTimeout(()=>window.close(),1800);
</script>
</body></html>"""
    return HTMLResponse(content=html)


def _popup_error_html(message: str) -> HTMLResponse:
    msg = json.dumps({"type": "oauth_error", "message": message})
    html = f"""<!DOCTYPE html>
<html>
<head><title>Connection Failed</title>
<style>
  body{{font-family:system-ui,sans-serif;display:flex;align-items:center;
       justify-content:center;height:100vh;margin:0;background:#fef2f2;}}
  .box{{background:#fff;border:3px solid #000;box-shadow:6px 6px 0 #000;
        padding:40px 48px;text-align:center;max-width:380px;}}
  h2{{margin:0 0 8px;font-size:20px;color:#7f1d1d;}}
  p{{margin:4px 0;color:#555;font-size:13px;}}
  .icon{{font-size:48px;margin-bottom:16px;}}
</style>
</head>
<body>
<div class="box">
  <div class="icon">&#x26a0;&#xfe0f;</div>
  <h2>Connection Failed</h2>
  <p>{message}</p>
  <p style="margin-top:12px;color:#aaa;font-size:11px;">You can close this window.</p>
</div>
<script>
  try{{if(window.opener)window.opener.postMessage({msg},'{FRONTEND_URL}');}}catch(e){{}}
</script>
</body></html>"""
    return HTMLResponse(content=html, status_code=200)


def _not_configured_html(platform: str) -> HTMLResponse:
    cfg = {
        "youtube":   ("https://console.cloud.google.com/apis/credentials",
                      "YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET"),
        "instagram": ("https://developers.facebook.com/apps",
                      "INSTAGRAM_APP_ID and INSTAGRAM_APP_SECRET"),
    }
    url, vars_ = cfg.get(platform, ("https://developers.facebook.com", "API credentials"))
    msg = json.dumps({"type": "oauth_setup_required", "platform": platform})
    html = f"""<!DOCTYPE html>
<html>
<head><title>Setup Required</title>
<style>
  body{{font-family:system-ui,sans-serif;display:flex;align-items:center;
       justify-content:center;height:100vh;margin:0;background:#fffbeb;}}
  .box{{background:#fff;border:3px solid #000;box-shadow:6px 6px 0 #FFE600;
        padding:36px 44px;text-align:center;max-width:440px;}}
  h2{{margin:0 0 8px;font-size:20px;color:#78350f;}}
  p{{margin:4px 0;color:#555;font-size:13px;line-height:1.5;}}
  code{{background:#f4f4f0;border:1px solid #ddd;padding:2px 8px;font-size:12px;
        border-radius:3px;display:block;margin:8px 0;text-align:left;word-break:break-all;}}
  a{{color:#000;font-weight:700;}}
  .step{{margin-top:12px;text-align:left;}}
  .icon{{font-size:44px;margin-bottom:14px;}}
</style>
</head>
<body>
<div class="box">
  <div class="icon">&#x2699;&#xfe0f;</div>
  <h2>{platform.capitalize()} — Setup Required</h2>
  <div class="step">
    <p><strong>Step 1:</strong> Get credentials at:</p>
    <p><a href="{url}" target="_blank">{url}</a></p>
    <p><strong>Step 2:</strong> Add to <code>backend/.env</code>:</p>
    <code>{vars_}</code>
    <p><strong>Step 3:</strong> Restart backend &amp; try again.</p>
  </div>
  <p style="margin-top:14px;color:#aaa;font-size:11px;">Close this window.</p>
</div>
<script>
  try{{if(window.opener)window.opener.postMessage({msg},'{FRONTEND_URL}');}}catch(e){{}}
</script>
</body></html>"""
    return HTMLResponse(content=html)


# ── Router ────────────────────────────────────────────────────────────────────

oauth_router = APIRouter(prefix="/api/oauth", tags=["OAuth"])


# ── OAuth Status ──────────────────────────────────────────────────────────────

@oauth_router.get("/status")
async def oauth_status(user_id: str = Query(default="anonymous")):
    """Return all connected OAuth accounts for a user (tokens never exposed)."""
    store = _require_store()
    rows = store.list_oauth_tokens(user_id)
    accounts: dict = {}
    for row in rows:
        accounts[row["platform"]] = {
            "connected": True,
            "account_name": row.get("channel_name") or f"{row['platform'].capitalize()} Account",
            "handle": row.get("handle") or "",
            "channel_id": row.get("channel_id") or "",
            "connected_at": row.get("connected_at") or "",
        }
    return {"accounts": accounts}


# ══════════════════════════════════════════════════════════════════════════════
#  YOUTUBE
# ══════════════════════════════════════════════════════════════════════════════

@oauth_router.get("/youtube/start")
async def youtube_start(user_id: str = Query(default="anonymous")):
    """Initiate YouTube OAuth. Opens in a popup from the frontend."""
    if not YOUTUBE_CLIENT_ID or not YOUTUBE_CLIENT_SECRET:
        return _not_configured_html("youtube")
    state = _generate_state(user_id, "youtube")
    params = {
        "client_id": YOUTUBE_CLIENT_ID,
        "redirect_uri": YOUTUBE_REDIRECT_URI,
        "response_type": "code",
        "scope": " ".join(YOUTUBE_SCOPES),
        "access_type": "offline",
        "prompt": "consent",
        "state": state,
    }
    return RedirectResponse(f"{GOOGLE_AUTH_URL}?{urlencode(params)}")


@oauth_router.get("/youtube/callback")
async def youtube_callback(
    code: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    error: Optional[str] = Query(default=None),
):
    """Handle Google OAuth callback, exchange code for tokens, store."""
    if error:
        return _popup_error_html(f"Google denied access: {error}")
    if not code or not state:
        return _popup_error_html("Missing authorization code or state.")
    try:
        payload = _verify_state(state)
    except HTTPException as e:
        return _popup_error_html(str(e.detail))

    user_id = payload["user_id"]

    # Exchange code → tokens
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            tok = await client.post(GOOGLE_TOKEN_URL, data={
                "code": code,
                "client_id": YOUTUBE_CLIENT_ID,
                "client_secret": YOUTUBE_CLIENT_SECRET,
                "redirect_uri": YOUTUBE_REDIRECT_URI,
                "grant_type": "authorization_code",
            })
            tok.raise_for_status()
            td = tok.json()
    except Exception as exc:
        return _popup_error_html(f"Token exchange failed: {exc}")

    access_token  = td.get("access_token", "")
    refresh_token = td.get("refresh_token")
    expires_in    = td.get("expires_in", 3600)
    token_expiry  = (datetime.now(timezone.utc) + timedelta(seconds=expires_in)).isoformat()

    # Fetch channel info
    channel_id = "unknown"; channel_name = "YouTube Channel"; handle = ""
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            ch = await client.get(
                GOOGLE_CHANNELS_URL,
                params={"part": "snippet", "mine": "true"},
                headers={"Authorization": f"Bearer {access_token}"},
            )
            if ch.status_code == 200:
                items = ch.json().get("items", [])
                if items:
                    snip       = items[0]["snippet"]
                    channel_id = items[0].get("id", channel_id)
                    channel_name = snip.get("title", channel_name)
                    custom_url   = snip.get("customUrl", "")
                    handle = f"@{custom_url}" if custom_url else f"@{channel_id}"
    except Exception:
        pass

    _require_store().save_oauth_token(
        user_id=user_id, platform="youtube",
        access_token=access_token, refresh_token=refresh_token,
        token_expiry=token_expiry, channel_id=channel_id,
        channel_name=channel_name, handle=handle,
    )
    return _popup_success_html("youtube", channel_name, handle)


@oauth_router.delete("/youtube/disconnect")
async def youtube_disconnect(user_id: str = Query(default="anonymous")):
    _require_store().delete_oauth_token(user_id, "youtube")
    return {"disconnected": True, "platform": "youtube"}


# ══════════════════════════════════════════════════════════════════════════════
#  INSTAGRAM
# ══════════════════════════════════════════════════════════════════════════════

@oauth_router.get("/instagram/start")
async def instagram_start(user_id: str = Query(default="anonymous")):
    """Initiate Instagram OAuth. Opens in a popup."""
    if not INSTAGRAM_APP_ID or not INSTAGRAM_APP_SECRET:
        return _not_configured_html("instagram")
    state = _generate_state(user_id, "instagram")
    params = {
        "client_id": INSTAGRAM_APP_ID,
        "redirect_uri": INSTAGRAM_REDIRECT_URI,
        "scope": ",".join(INSTAGRAM_SCOPES),
        "response_type": "code",
        "state": state,
    }
    return RedirectResponse(f"{INSTAGRAM_AUTH_URL}?{urlencode(params)}")


@oauth_router.get("/instagram/callback")
async def instagram_callback(
    code: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    error: Optional[str] = Query(default=None),
    error_reason: Optional[str] = Query(default=None),
):
    """Handle Instagram callback, exchange for long-lived token, store."""
    if error:
        return _popup_error_html(f"Instagram denied: {error_reason or error}")
    if not code or not state:
        return _popup_error_html("Missing code or state.")
    code = code.rstrip("#_").strip()
    try:
        payload = _verify_state(state)
    except HTTPException as e:
        return _popup_error_html(str(e.detail))

    user_id = payload["user_id"]

    # Short-lived token
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            tok = await client.post(INSTAGRAM_TOKEN_URL, data={
                "client_id": INSTAGRAM_APP_ID,
                "client_secret": INSTAGRAM_APP_SECRET,
                "grant_type": "authorization_code",
                "redirect_uri": INSTAGRAM_REDIRECT_URI,
                "code": code,
            })
            tok.raise_for_status()
            td = tok.json()
    except Exception as exc:
        return _popup_error_html(f"Token exchange failed: {exc}")

    short_token = td.get("access_token", "")
    ig_user_id  = str(td.get("user_id", ""))

    # Long-lived token exchange (60 days)
    access_token = short_token
    token_expiry = (datetime.now(timezone.utc) + timedelta(days=60)).isoformat()
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            ll = await client.get(INSTAGRAM_LONG_TOKEN, params={
                "grant_type": "ig_exchange_token",
                "client_secret": INSTAGRAM_APP_SECRET,
                "access_token": short_token,
            })
            if ll.status_code == 200:
                lld = ll.json()
                access_token = lld.get("access_token", short_token)
                exp = lld.get("expires_in", 5183944)
                token_expiry = (datetime.now(timezone.utc) + timedelta(seconds=exp)).isoformat()
    except Exception:
        pass

    # Fetch username
    username = ""
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            me = await client.get(
                INSTAGRAM_ME_URL,
                params={"fields": "id,username", "access_token": access_token},
            )
            if me.status_code == 200:
                med = me.json()
                username   = med.get("username", "")
                ig_user_id = str(med.get("id", ig_user_id))
    except Exception:
        pass

    handle       = f"@{username}" if username else f"@{ig_user_id}"
    channel_name = f"{username}'s Instagram" if username else "Instagram Account"

    _require_store().save_oauth_token(
        user_id=user_id, platform="instagram",
        access_token=access_token, refresh_token=None,
        token_expiry=token_expiry, channel_id=ig_user_id,
        channel_name=channel_name, handle=handle,
    )
    return _popup_success_html("instagram", channel_name, handle)


@oauth_router.delete("/instagram/disconnect")
async def instagram_disconnect(user_id: str = Query(default="anonymous")):
    _require_store().delete_oauth_token(user_id, "instagram")
    return {"disconnected": True, "platform": "instagram"}


# ══════════════════════════════════════════════════════════════════════════════
#  PUBLISH HELPERS — called by /api/publish in main.py
# ══════════════════════════════════════════════════════════════════════════════

async def upload_to_youtube(
    user_id: str,
    video_url: str,
    title: str,
    description: str,
    privacy: str = "private",
) -> dict:
    """Upload video to YouTube. Requires publicly accessible video_url."""
    store = _require_store()
    row = store.get_oauth_token(user_id, "youtube")
    if not row:
        return {"success": False, "error": "YouTube not connected. Link account first."}

    access_token = row["access_token"]
    try:
        upload_meta = {
            "snippet": {
                "title": title[:100],
                "description": description[:5000],
                "tags": ["VidDB", "AI Video"],
                "categoryId": "22",
            },
            "status": {"privacyStatus": privacy},
        }
        async with httpx.AsyncClient(timeout=60.0) as client:
            init = await client.post(
                "https://www.googleapis.com/upload/youtube/v3/videos"
                "?uploadType=resumable&part=snippet,status",
                json=upload_meta,
                headers={
                    "Authorization": f"Bearer {access_token}",
                    "Content-Type": "application/json",
                    "X-Upload-Content-Type": "video/*",
                },
            )
            if init.status_code not in (200, 201):
                detail = init.json().get("error", {}).get("message", init.text[:200])
                return {"success": False, "error": f"YouTube API: {detail}"}

            upload_url = init.headers.get("Location", "")
            if not upload_url:
                return {"success": False, "error": "YouTube did not return an upload URL."}

            async with client.stream("GET", video_url, timeout=120.0) as stream:
                stream.raise_for_status()
                video_bytes = await stream.aread()

            up = await client.put(
                upload_url, content=video_bytes,
                headers={"Content-Type": "video/mp4"},
            )
            if up.status_code in (200, 201):
                vid_id = up.json().get("id", "")
                return {
                    "success": True,
                    "video_id": vid_id,
                    "url": f"https://youtube.com/watch?v={vid_id}",
                    "error": None,
                }
            return {"success": False, "error": f"Upload HTTP {up.status_code}: {up.text[:200]}"}
    except Exception as exc:
        return {"success": False, "error": f"YouTube upload error: {exc}"}


async def publish_to_instagram(
    user_id: str,
    video_url: str,
    caption: str,
) -> dict:
    """Publish video reel to Instagram. Requires Business/Creator account."""
    store = _require_store()
    row = store.get_oauth_token(user_id, "instagram")
    if not row:
        return {"success": False, "error": "Instagram not connected. Link account first."}

    access_token = row["access_token"]
    ig_id = row.get("channel_id", "")
    if not ig_id:
        return {
            "success": False,
            "error": "Instagram Business account ID not found. "
                     "Publishing requires a Professional account.",
        }

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            cr = await client.post(
                f"https://graph.instagram.com/{ig_id}/media",
                params={
                    "video_url": video_url,
                    "caption": caption[:2200],
                    "media_type": "REELS",
                    "access_token": access_token,
                },
            )
            cdata = cr.json()
            if "error" in cdata:
                return {"success": False, "error": cdata["error"].get("message", "Unknown error")}

            container_id = cdata.get("id", "")
            if not container_id:
                return {"success": False, "error": "No container ID returned."}

            pub = await client.post(
                f"https://graph.instagram.com/{ig_id}/media_publish",
                params={"creation_id": container_id, "access_token": access_token},
            )
            pdata = pub.json()
            if "error" in pdata:
                return {"success": False, "error": pdata["error"].get("message", "Unknown error")}

            post_id = pdata.get("id", "")
            handle  = row.get("handle", "").lstrip("@")
            return {
                "success": True,
                "post_id": post_id,
                "url": f"https://www.instagram.com/{handle}/" if handle else "https://www.instagram.com/",
                "error": None,
            }
    except Exception as exc:
        return {"success": False, "error": f"Instagram publish error: {exc}"}

