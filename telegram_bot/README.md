# Wasana Telegram Direct Video Streaming Bot

Direct MP4/MKV/WebM Telegram streaming bot built with `python-telegram-bot` and ready for **Render.com**.

## 1. ආරක්ෂාව (මුලින්ම කරන්න)
1. Telegram හි **@BotFather** වෙත ගොස් `/revoke` යවා අලුත් Token එකක් ලබාගන්න.
2. එම Token එක කිසිවිටෙකත් GitHub හෝ `main.py` තුළ සුරකින්න එපා.

## 2. Render.com වෙත Deploy කරන ආකාරය
1. මෙම `telegram_bot` ෆෝල්ඩරයේ ඇති ගොනු අලුත් GitHub repository එකකට upload කරන්න.
2. Render.com → **New → Blueprint** (හෝ **Background Worker** / **Web Service**) තෝරා එම repo එක සම්බන්ධ කරන්න.
3. **Environment Variables** යටතේ පහත අගයන් එක් කරන්න:
   - `TELEGRAM_BOT_TOKEN` = *(BotFather වෙතින් අලුතින් ලබාගත් Token එක)*
   - `WASANA_APP_URL` = `https://ais-pre-khadtdotjuc2sy2qzpnjxd-757036737251.asia-east1.run.app`
4. **Deploy** කරන්න.
   - `PORT` environment variable එක තිබේ නම් (Free Web Service) healthcheck server එකක් ස්වයංක්‍රීයව ක්‍රියාත්මක වේ.
   - `Background Worker` ලෙස deploy කරන්නේ නම් `Procfile` හි `worker: python main.py` ක්‍රියාත්මක වේ.

## 3. බෝට් විධාන
- `/start` — සුභ පැතුම් සහ භාවිත උපදෙස්
- `/help` — වීඩියෝ ලින්ක් සහ සිංහල උපසිරැසි උපදෙස්
- `/player` — Wasana AI සිංහල උපසිරැසි චිත්‍රපට ප්ලේයරය කෙලින්ම විවෘත කරන්න
- ඕනෑම `.mp4` / `.mkv` / `.webm` ඩිරෙක්ට් ලින්ක් එකක් එවූ විට Telegram හරහා කෙලින්ම stream වේ (20 MB වඩා විශාල චිත්‍රපට සඳහා Wasana AI ප්ලේයරයේ කෙලින්ම විවෘත වන බොත්තමක් ලැබේ).
