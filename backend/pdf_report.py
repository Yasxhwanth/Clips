"""
PDF Report — Generate formatted incident reports using reportlab.
"""
import io
from datetime import datetime, timezone
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from ontology import Proposal

try:
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.lib import colors
    from reportlab.platypus import (
        SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
        HRFlowable, KeepTogether
    )
    from reportlab.lib.enums import TA_CENTER, TA_LEFT
    REPORTLAB_AVAILABLE = True
except ImportError:
    REPORTLAB_AVAILABLE = False


def _severity_color(severity: str) -> tuple:
    return {
        "critical": (0.9, 0.1, 0.2),
        "high":     (1.0, 0.6, 0.0),
        "medium":   (0.0, 0.6, 0.9),
        "low":      (0.4, 0.4, 0.4),
    }.get(severity, (0.4, 0.4, 0.4))


def generate_incident_pdf(proposal: "Proposal") -> bytes:
    """Generate an A4 PDF incident report for an approved proposal."""
    if not REPORTLAB_AVAILABLE:
        # Fallback: plain text PDF-like bytes
        text = _plain_text_report(proposal)
        return text.encode("utf-8")

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=20 * mm,
        rightMargin=20 * mm,
        topMargin=20 * mm,
        bottomMargin=20 * mm,
        title=f"FootageOS Incident Report — {proposal.id[:8].upper()}",
        author="FootageOS",
    )

    styles = getSampleStyleSheet()
    BLACK = colors.HexColor("#000000")
    YELLOW = colors.HexColor("#FFE500")
    DARK = colors.HexColor("#08090D")
    SURFACE = colors.HexColor("#10121A")
    WHITE = colors.white

    title_style = ParagraphStyle(
        "Title", fontName="Helvetica-Bold", fontSize=20, textColor=BLACK,
        spaceAfter=4, alignment=TA_LEFT
    )
    sub_style = ParagraphStyle(
        "Sub", fontName="Helvetica", fontSize=10, textColor=colors.HexColor("#636D8D"),
        spaceAfter=2
    )
    section_style = ParagraphStyle(
        "Section", fontName="Helvetica-Bold", fontSize=12, textColor=BLACK,
        spaceBefore=12, spaceAfter=6
    )
    body_style = ParagraphStyle(
        "Body", fontName="Helvetica", fontSize=10, textColor=colors.HexColor("#2E3654"),
        leading=14, spaceAfter=4
    )

    incident = proposal.incident_report or {}
    incident_id = incident.get("id", f"INC-{proposal.id[:8].upper()}")
    created = proposal.created_at[:10] if proposal.created_at else "—"

    story = []

    # ── Header ──────────────────────────────────────────────────────────────
    header_data = [
        [Paragraph("FootageOS", ParagraphStyle("H", fontName="Helvetica-Bold", fontSize=22, textColor=BLACK)),
         Paragraph(f"INCIDENT REPORT<br/>{incident_id}", ParagraphStyle("HR", fontName="Helvetica-Bold", fontSize=12, textColor=BLACK, alignment=TA_CENTER))],
    ]
    header_table = Table(header_data, colWidths=[100 * mm, 70 * mm])
    header_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), YELLOW),
        ("BOX", (0, 0), (-1, -1), 2, BLACK),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("PADDING", (0, 0), (-1, -1), 10),
    ]))
    story.append(header_table)
    story.append(Spacer(1, 8))

    # ── Meta row ────────────────────────────────────────────────────────────
    meta_data = [
        ["Date", created, "Status", proposal.status.upper()],
        ["Proposal", proposal.id[:16] + "...", "Approved By", proposal.approved_by or "—"],
        ["Severity", (incident.get("highest_severity") or "—").upper(), "Events", str(len(proposal.events))],
    ]
    meta_table = Table(meta_data, colWidths=[30 * mm, 60 * mm, 30 * mm, 50 * mm])
    meta_table.setStyle(TableStyle([
        ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
        ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#F2F2F2")),
        ("BACKGROUND", (2, 0), (2, -1), colors.HexColor("#F2F2F2")),
        ("GRID", (0, 0), (-1, -1), 1, colors.HexColor("#CCCCCC")),
        ("PADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(meta_table)
    story.append(Spacer(1, 10))

    # ── Query ───────────────────────────────────────────────────────────────
    story.append(Paragraph("Intelligence Query", section_style))
    story.append(HRFlowable(width="100%", thickness=2, color=BLACK))
    story.append(Spacer(1, 4))
    story.append(Paragraph(f'"{proposal.query}"', ParagraphStyle(
        "Q", fontName="Helvetica-Oblique", fontSize=12, textColor=colors.HexColor("#333333"),
        leftIndent=10, spaceAfter=8
    )))

    # ── AI Summary ──────────────────────────────────────────────────────────
    story.append(Paragraph("AI Analysis Summary", section_style))
    story.append(HRFlowable(width="100%", thickness=2, color=BLACK))
    story.append(Spacer(1, 4))
    story.append(Paragraph(proposal.ai_summary, body_style))
    story.append(Spacer(1, 8))

    # ── Events table ────────────────────────────────────────────────────────
    story.append(Paragraph(f"Flagged Events ({len(proposal.events)})", section_style))
    story.append(HRFlowable(width="100%", thickness=2, color=BLACK))
    story.append(Spacer(1, 4))

    if proposal.events:
        ev_headers = ["#", "Severity", "Timestamp", "Description", "Video"]
        ev_data = [ev_headers] + [
            [
                str(i + 1),
                e.severity.upper(),
                f"{int(e.timestamp_start // 60)}:{int(e.timestamp_start % 60):02d}–"
                f"{int(e.timestamp_end // 60)}:{int(e.timestamp_end % 60):02d}",
                e.scene_description[:80] + ("…" if len(e.scene_description) > 80 else ""),
                e.source_video_name[:25],
            ]
            for i, e in enumerate(proposal.events)
        ]
        ev_table = Table(ev_data, colWidths=[8 * mm, 22 * mm, 22 * mm, 85 * mm, 33 * mm])
        ev_style = [
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("BACKGROUND", (0, 0), (-1, 0), BLACK),
            ("TEXTCOLOR", (0, 0), (-1, 0), WHITE),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CCCCCC")),
            ("PADDING", (0, 0), (-1, -1), 5),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F9F9F9")]),
        ]
        for i, e in enumerate(proposal.events, start=1):
            r, g, b = _severity_color(e.severity)
            ev_style.append(("TEXTCOLOR", (1, i), (1, i), colors.Color(r, g, b)))
            ev_style.append(("FONTNAME", (1, i), (1, i), "Helvetica-Bold"))
        ev_table.setStyle(TableStyle(ev_style))
        story.append(ev_table)
    story.append(Spacer(1, 10))

    # ── Consensus ───────────────────────────────────────────────────────────
    story.append(Paragraph("k-LLM Consensus Gate", section_style))
    story.append(HRFlowable(width="100%", thickness=2, color=BLACK))
    story.append(Spacer(1, 4))
    if proposal.consensus_votes:
        cv_data = [["Model", "Decision", "Reasoning"]] + [
            [v.get("model", "—"),
             "✓ Agreed" if v.get("agreed") else "✗ Disagreed",
             v.get("reasoning", "—")[:80]]
            for v in proposal.consensus_votes
        ]
        cv_table = Table(cv_data, colWidths=[40 * mm, 25 * mm, 105 * mm])
        cv_table.setStyle(TableStyle([
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("BACKGROUND", (0, 0), (-1, 0), BLACK),
            ("TEXTCOLOR", (0, 0), (-1, 0), WHITE),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CCCCCC")),
            ("PADDING", (0, 0), (-1, -1), 5),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F9F9F9")]),
        ]))
        story.append(cv_table)

    # ── Footer ──────────────────────────────────────────────────────────────
    story.append(Spacer(1, 20))
    story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor("#CCCCCC")))
    story.append(Spacer(1, 4))
    story.append(Paragraph(
        f"Generated by FootageOS — AIP Video Intelligence Platform | {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}",
        ParagraphStyle("Footer", fontName="Helvetica", fontSize=8,
                       textColor=colors.HexColor("#999999"), alignment=TA_CENTER)
    ))

    doc.build(story)
    return buffer.getvalue()


def _plain_text_report(proposal: "Proposal") -> str:
    lines = [
        "FOOTAGEOS INCIDENT REPORT",
        "=" * 60,
        f"Proposal ID : {proposal.id}",
        f"Query       : {proposal.query}",
        f"Status      : {proposal.status.upper()}",
        f"Events      : {len(proposal.events)}",
        f"Summary     : {proposal.ai_summary}",
        "",
        "EVENTS",
        "-" * 60,
    ]
    for i, e in enumerate(proposal.events, 1):
        lines.append(
            f"{i}. [{e.severity.upper()}] {int(e.timestamp_start)}s – {e.scene_description[:60]}"
        )
    return "\n".join(lines)
