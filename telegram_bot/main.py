import logging
import os
import re
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import quote, urlparse

import httpx
from telegram import InlineKeyboardButton, InlineKeyboardMarkup, Update
from telegram.error import BadRequest, NetworkError, TelegramError, TimedOut
from telegram.ext import (
    ApplicationBuilder,
    CommandHandler,
    ContextTypes,
    MessageHandler,
    filters,
)

logging.basicConfig(
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
    level=logging.INFO,
)
logger = logging.getLogger(__name__)

# Telegram Bot API limit when fetching a video directly from an HTTP URL is ~20 MB
TELEGRAM_URL_MAX_BYTES = 20 * 1024 * 1024

VIDEO_EXT_RE = re.compile(r"\.(mp4|mkv|webm|mov|m4v)(\?|#|$)", re.IGNORECASE)
SUBTITLE_EXT_RE = re.compile(r"\.(srt|vtt)$", re.IGNORECASE)
WEBPAGE_ONLY_HOSTS_RE = re.compile(
    r"(^|\.)(youtube\.com|youtu\.be|tiktok\.com|facebook\.com|fb\.watch|instagram\.com|dailymotion\.com|vimeo\.com)$",
    re.IGNORECASE,
)


def get_wasana_player_url(video_url: str = "") -> str:
    """Build the optional Wasana AI Free Sinhala Sub Movie Player deep link."""
    base = os.environ.get("WASANA_APP_URL", "").strip().rstrip("/")
    if not base:
        return ""
    if not video_url:
        return f"{base}/?openMoviePlayer=1"
    return f"{base}/?openMoviePlayer=1&movieUrl={quote(video_url, safe='')}"


def build_video_buttons(video_url: str) -> InlineKeyboardMarkup:
    rows: list[list[InlineKeyboardButton]] = [
        [InlineKeyboardButton("සෘජුවම වීඩියෝව විවෘත කරන්න", url=video_url)]
    ]
    wasana_link = get_wasana_player_url(video_url)
    if wasana_link:
        rows.append(
            [InlineKeyboardButton("සිංහල සබ් සමඟ Wasana AI හි බලන්න", url=wasana_link)]
        )
    return InlineKeyboardMarkup(rows)


def validate_video_url(raw_text: str) -> tuple[bool, str | None, str | None]:
    """Validate direct HTTP/HTTPS video URL without downloading the file."""
    text = (raw_text or "").strip()
    if not text:
        return False, None, "කරුණාකර වලංගු වීඩියෝ ලින්ක් එකක් එවන්න."

    try:
        parsed = urlparse(text)
    except ValueError:
        return False, None, "වැරදි ලින්ක් එකක්. https:// සමඟ සම්පූර්ණ ලින්ක් එකක් එවන්න."

    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return False, None, "කරුණාකර http:// හෝ https:// වලින් ආරම්භ වන වලංගු ලින්ක් එකක් එවන්න."

    if WEBPAGE_ONLY_HOSTS_RE.search(parsed.hostname or ""):
        return (
            False,
            None,
            "මෙය සාමාන්‍ය වෙබ් පිටුවක ලින්ක් එකක්. කරුණාකර .mp4 හෝ .mkv වලින් අවසන් වන සෘජු (Direct) වීඩියෝ ලින්ක් එකක් එවන්න.",
        )

    return True, text, None


async def probe_url_headers(url: str) -> tuple[bool, int | None, str, str | None]:
    """Lightweight HEAD/Range-header check so we never download the whole video onto Render."""
    timeout = httpx.Timeout(8.0, connect=5.0)
    headers = {"User-Agent": "Mozilla/5.0 (compatible; WasanaStreamBot/1.0)"}

    try:
        async with httpx.AsyncClient(follow_redirects=True, timeout=timeout) as client:
            resp = await client.head(url, headers=headers)
            if resp.status_code in (403, 405, 501):
                async with client.stream(
                    "GET", url, headers={**headers, "Range": "bytes=0-1"}
                ) as r:
                    status = r.status_code
                    ctype = (r.headers.get("content-type") or "").lower()
                    clen_raw = r.headers.get("content-length")
            else:
                status = resp.status_code
                ctype = (resp.headers.get("content-type") or "").lower()
                clen_raw = resp.headers.get("content-length")

        if status >= 400:
            return False, None, ctype, f"මෙම ලින්ක් එක මේ මොහොතේ ක්‍රියාත්මක නැහැ (HTTP {status})."

        size = int(clen_raw) if clen_raw and clen_raw.isdigit() else None
        if "text/html" in ctype:
            return (
                False,
                size,
                ctype,
                "මෙම ලින්ක් එකෙන් වීඩියෝවක් නොව වෙබ් පිටුවක් ලැබෙනවා. කරුණාකර ඩිරෙක්ට් MP4/MKV ලින්ක් එකක් එවන්න.",
            )

        return True, size, ctype, None
    except httpx.TimeoutException:
        return False, None, "", "ලින්ක් එක සම්බන්ධ වීමට වැඩි වේලාවක් ගත වුණා. නැවත උත්සාහ කරන්න."
    except httpx.HTTPError:
        return False, None, "", "මෙම ලින්ක් එකට සම්බන්ධ වීමට නොහැකි වුණා. ලින්ක් එක නිවැරදිදැයි පරීක්ෂා කරන්න."


async def start_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.message:
        return
    welcome_text = (
        "ආයුබෝවන්! මම ඔබේ Wasana Direct Video Streaming Bot.\n\n"
        "භාවිත කරන ආකාරය:\n"
        "1. සෘජු වීඩියෝ ලින්ක් එකක් (.mp4 / .mkv / .webm) මට එවන්න.\n"
        "2. වීඩියෝව Render සර්වර් එකට ඩೌන්ලෝඩ් නොකර, Telegram හරහා කෙලින්ම stream වන ලෙස මම එවන්නම්.\n"
        "3. 20 MB වඩා විශාල චිත්‍රපටයක් නම්, Wasana AI සිංහල උපසිරැසි ප්ලේයරයේ විවෘත කිරීමට බොත්තමක් ලබාදෙමි.\n\n"
        "විධාන:\n"
        "/start - ආරම්භක උපදෙස්\n"
        "/help - භාවිත උපදෙස්\n"
        "/player - සිංහල උපසිරැසි චිත්‍රපට ප්ලේයරය විවෘත කරන්න"
    )
    wasana_link = get_wasana_player_url()
    markup = (
        InlineKeyboardMarkup(
            [[InlineKeyboardButton("Wasana සිංහල සබ් ප්ලේයරය", url=wasana_link)]]
        )
        if wasana_link
        else None
    )
    await update.message.reply_text(welcome_text, reply_markup=markup)


async def help_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.message:
        return
    await update.message.reply_text(
        "උපදෙස්:\n"
        "• .mp4 / .mkv / .webm වැනි සෘජු (Direct) HTTP/HTTPS ලින්ක් එකක් පමණක් එවන්න.\n"
        "• YouTube, Facebook, TikTok වැනි වෙබ් පිටු ලින්ක් කෙලින්ම stream කළ නොහැක.\n"
        "• විශාල චිත්‍රපට (>20 MB) සඳහා 'සිංහල සබ් සමඟ Wasana AI හි බලන්න' බොත්තම භාවිත කර .srt/.vtt සිංහල උපසිරැසි සමඟ 360p හෝ Full Screen නරඹන්න."
    )


async def player_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.message:
        return
    wasana_link = get_wasana_player_url()
    if not wasana_link:
        await update.message.reply_text(
            "Wasana AI ප්ලේයර් ලින්ක් එක සකසා නැත. Render Environment Variables හි WASANA_APP_URL එක් කරන්න."
        )
        return
    await update.message.reply_text(
        "පහත බොත්තම ඔබා 100% නොමිලේ සිංහල උපසිරැසි චිත්‍රපට ප්ලේයරය විවෘත කරන්න:",
        reply_markup=InlineKeyboardMarkup(
            [[InlineKeyboardButton("සිංහල සබ් ප්ලේයරය විවෘත කරන්න", url=wasana_link)]]
        ),
    )


async def handle_subtitle_document(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.message or not update.message.document:
        return
    doc_name = update.message.document.file_name or ""
    if not SUBTITLE_EXT_RE.search(doc_name):
        await update.message.reply_text(
            "කරුණාකර .mp4/.mkv ඩිරෙක්ට් වීඩියෝ ලින්ක් එකක් හෝ .srt/.vtt උපසිරැසි ගොනුවක් එවන්න."
        )
        return

    wasana_link = get_wasana_player_url()
    markup = (
        InlineKeyboardMarkup(
            [[InlineKeyboardButton("සිංහල සබ් ප්ලේයරය විවෘත කරන්න", url=wasana_link)]]
        )
        if wasana_link
        else None
    )
    await update.message.reply_text(
        f"'{doc_name}' උපසිරැසි ගොනුව හඳුනාගත්තා!\n"
        "Wasana AI සිංහල උපසිරැසි චිත්‍රපට ප්ලේයරය විවෘත කර මෙම .srt/.vtt ගොනුව අප්ලෝඩ් කර "
        "360p හෝ Full Screen සමඟ නරඹන්න.",
        reply_markup=markup,
    )


async def handle_video_link(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.message or not update.message.text:
        return

    ok, url, err_msg = validate_video_url(update.message.text)
    if not ok or not url:
        await update.message.reply_text(err_msg or "වැරදි ලින්ක් එකක්.")
        return

    status_msg = await update.message.reply_text("ලින්ක් එක පරීක්ෂා කරමින් පවතී...")

    reachable, content_length, content_type, probe_err = await probe_url_headers(url)
    if not reachable:
        await status_msg.edit_text(probe_err or "මෙම ලින්ක් එක ක්‍රියාත්මක නැත.")
        return

    if not VIDEO_EXT_RE.search(url) and content_type and not content_type.startswith("video/"):
        await status_msg.edit_text(
            "මෙය සෘජු වීඩියෝ ගොනුවක් (.mp4/.mkv/.webm) බව තහවුරු කළ නොහැකි වුණා. "
            "වෙනත් ඩිරෙක්ට් වීඩියෝ ලින්ක් එකක් උත්සාහ කරන්න."
        )
        return

    buttons = build_video_buttons(url)

    # Larger than Telegram direct URL fetch limit (~20 MB) -> never download onto Render disk
    if content_length is not None and content_length > TELEGRAM_URL_MAX_BYTES:
        mb = content_length / (1024 * 1024)
        await status_msg.edit_text(
            f"මෙම වීඩියෝව {mb:.1f} MB විශාලයි. Telegram සෘජු URL streaming සීමාව ~20 MB බැවින්, "
            "පහත බොත්තමෙන් කෙලින්ම හෝ Wasana සිංහල සබ් ප්ලේයරයෙන් නරඹන්න.",
            reply_markup=buttons,
        )
        return

    try:
        # Telegram fetches and streams the video directly from the URL (zero disk usage on Render)
        await context.bot.send_video(
            chat_id=update.effective_chat.id,
            video=url,
            supports_streaming=True,
            caption="ඔන්න ඔබේ වීඩියෝව සෘජුවම stream වේ!",
            reply_markup=buttons,
            read_timeout=60,
            write_timeout=60,
            connect_timeout=15,
        )
        await status_msg.delete()
    except BadRequest as exc:
        logger.warning("Telegram BadRequest for URL %s: %s", url, exc)
        await status_msg.edit_text(
            "Telegram හරහා මෙම ලින්ක් එක කෙලින්ම stream කිරීමට නොහැකි වුණා "
            "(විශාලත්වය >20 MB, MKV codec නොගැළපීම, හෝ server අවහිරයක් විය හැක). "
            "පහත බොත්තමෙන් කෙලින්ම නරඹන්න.",
            reply_markup=buttons,
        )
    except (TimedOut, NetworkError) as exc:
        logger.warning("Telegram network error for URL %s: %s", url, exc)
        await status_msg.edit_text(
            "Telegram සම්බන්ධතාවය ප්‍රමාද වුණා. කරුණාකර සුළු මොහොතකින් නැවත උත්සාහ කරන්න.",
            reply_markup=buttons,
        )
    except TelegramError as exc:
        logger.error("Unexpected Telegram error: %s", exc)
        await status_msg.edit_text(
            "වීඩියෝව යැවීමේදී දෝෂයක් ඇති වුණා. වෙනත් ඩිරෙක්ට් MP4 ලින්ක් එකක් උත්සාහ කරන්න.",
            reply_markup=buttons,
        )


class _HealthHandler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:  # noqa: N802
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.end_headers()
        self.wfile.write(b"Wasana Telegram Video Streaming Bot is running.")

    def log_message(self, format: str, *args: object) -> None:
        return


def maybe_start_health_server() -> None:
    """Allow deploying smoothly as either a Render Background Worker or free Web Service."""
    port_raw = os.environ.get("PORT", "").strip()
    if not port_raw or not port_raw.isdigit():
        return
    port = int(port_raw)
    server = HTTPServer(("0.0.0.0", port), _HealthHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    logger.info("Healthcheck HTTP server listening on port %d", port)


def main() -> None:
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    if not token:
        raise RuntimeError(
            "TELEGRAM_BOT_TOKEN environment variable එක සකසා නැත! "
            "Render.com Environment Variables යටතේ එය එක් කරන්න."
        )

    maybe_start_health_server()

    app = ApplicationBuilder().token(token).build()
    app.add_handler(CommandHandler("start", start_command))
    app.add_handler(CommandHandler("help", help_command))
    app.add_handler(CommandHandler("player", player_command))
    app.add_handler(MessageHandler(filters.Document.ALL, handle_subtitle_document))
    app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, handle_video_link))

    logger.info("Telegram Video Streaming Bot started...")
    app.run_polling(drop_pending_updates=True)


if __name__ == "__main__":
    main()
