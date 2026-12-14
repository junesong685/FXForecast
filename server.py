#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
FXForecast 本地 Web 服务 + 后台自动更新与策略迭代调度器
- 托管 Apple Liquid Glass 前端页面 (public/)
- 后台守护线程 AutoScheduler：
  1) 每日 09:05 & 21:35 (北京时间) 自动同步新浪外汇日K + 东方财富宏观利率/PMI/CPI
  2) 央行议息高敏感窗口（决议前后）每 4 小时自动触发一次检查与重算
  3) 每次同步均自动运行样本外回测并自适应微调各货币对权重，写入 iteration_log.json
"""

import json
import logging
import mimetypes
import os
import threading
import time
from datetime import timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

import forecast_engine as fe

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PUBLIC_DIR = os.path.join(BASE_DIR, "public")
PORT = int(os.environ.get("PORT", "8789"))

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("fxforecast.server")


class AutoScheduler:
    """后台自动数据同步与央行议息事件触发器"""

    def __init__(self):
        self.running = False
        self.last_run_at = ""
        self.last_trigger = ""
        self.last_error = ""
        self._last_slot = ""
        self._last_event_ts = self._init_last_sync_ts()
        self._thread = None

    def _init_last_sync_ts(self):
        """从已有快照读取上次同步时间戳，防止服务重启后在 4 小时内重复触发议息窗口抓取"""
        try:
            if os.path.exists(fe.FORECAST_CACHE_FILE):
                return os.path.getmtime(fe.FORECAST_CACHE_FILE)
        except Exception:
            pass
        return 0.0

    def next_scheduled_run(self):
        now = fe.now_cn()
        slots = [
            now.replace(hour=9, minute=5, second=0, microsecond=0),
            now.replace(hour=21, minute=35, second=0, microsecond=0),
        ]
        for s in slots:
            if s > now:
                return s.strftime("%Y-%m-%d %H:%M")
        nxt = (now + timedelta(days=1)).replace(hour=9, minute=5, second=0, microsecond=0)
        return nxt.strftime("%Y-%m-%d %H:%M")

    def status_dict(self):
        return {
            "enabled": self.running,
            "dailySlots": ["09:05", "21:35"],
            "eventWindowIntervalHours": 4,
            "lastAutoRunAt": self.last_run_at or "等待首次定时触发",
            "lastTrigger": self.last_trigger or "--",
            "nextScheduledRun": self.next_scheduled_run(),
            "lastError": self.last_error,
        }

    def start(self):
        if self.running:
            return
        self.running = True
        self._thread = threading.Thread(target=self._loop, daemon=True, name="fxforecast-scheduler")
        self._thread.start()
        logger.info("后台自动更新调度器已启动（每日 09:05/21:35 + 央行议息窗口每4小时）")

    def _run_job(self, trigger):
        try:
            logger.info("自动调度触发全量同步: trigger=%s", trigger)
            fe.run_full_forecast(force_refresh=True, sync_macro=True, trigger=trigger)
            self.last_run_at = fe.now_cn().strftime("%Y-%m-%d %H:%M:%S")
            self.last_trigger = trigger
            self.last_error = ""
        except Exception as e:
            self.last_error = str(e)
            logger.warning("自动调度同步失败: %s", e)

    def _loop(self):
        # 启动后 10 秒检查一次，避免阻塞启动
        time.sleep(10)
        while self.running:
            try:
                now = fe.now_cn()
                hm = now.strftime("%H:%M")
                day_slot = f"{now.strftime('%Y-%m-%d')}_{hm}"

                # 1. 每日固定双窗口自动同步（09:05 / 21:35，容差 5 分钟）
                if hm in ("09:05", "09:06", "09:07", "21:35", "21:36", "21:37"):
                    slot_key = f"{now.strftime('%Y-%m-%d')}_{hm[:2]}"
                    if self._last_slot != slot_key:
                        self._last_slot = slot_key
                        self._run_job("scheduler_daily")

                # 2. 央行议息高敏感窗口（前后自动每 4 小时重算一次）
                macro = fe.load_macro_factors(force_live_sync=False)
                active_events = (macro.get("centralBankCalendar") or {}).get("activeEventWindow") or []
                if active_events and (time.time() - self._last_event_ts) >= 4 * 3600:
                    self._last_event_ts = time.time()
                    self._run_job("event_window")
            except Exception as e:
                logger.warning("调度循环异常: %s", e)
            time.sleep(60)


scheduler = AutoScheduler()


class ForecastHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        logger.info("%s - %s", self.address_string(), fmt % args)

    def _send_json(self, obj, status=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_json_body(self):
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        try:
            return json.loads(raw.decode("utf-8"))
        except Exception:
            return {}

    def _serve_static(self, rel_path):
        if rel_path in ("", "/"):
            rel_path = "/index.html"
        safe_path = os.path.normpath(rel_path.lstrip("/"))
        if safe_path.startswith(".."):
            self.send_error(403, "Forbidden")
            return
        full_path = os.path.join(PUBLIC_DIR, safe_path)
        if not os.path.isfile(full_path):
            full_path = os.path.join(PUBLIC_DIR, "index.html")
        if not os.path.isfile(full_path):
            self.send_error(404, "Not Found")
            return
        ctype, _ = mimetypes.guess_type(full_path)
        if not ctype:
            ctype = "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
            ctype += "; charset=utf-8"
        with open(full_path, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/health":
            self._send_json({
                "ok": True,
                "service": "FXForecast",
                "time": fe.now_cn().strftime("%Y-%m-%d %H:%M:%S"),
                "scheduler": scheduler.status_dict(),
            })
            return

        if path == "/api/forecast":
            try:
                if os.path.exists(fe.FORECAST_CACHE_FILE):
                    with open(fe.FORECAST_CACHE_FILE, "r", encoding="utf-8") as f:
                        snap = json.load(f)
                    if snap.get("vixStress") and snap.get("dataHub") and snap.get("pairs", {}).get("usdcny", {}).get("backtests"):
                        snap["scheduler"] = scheduler.status_dict()
                        self._send_json({"ok": True, "data": snap})
                        return
                snap = fe.run_full_forecast(force_refresh=False, sync_macro=False, trigger="view")
                snap["scheduler"] = scheduler.status_dict()
                self._send_json({"ok": True, "data": snap})
            except Exception as e:
                logger.exception("生成预测失败")
                self._send_json({"ok": False, "error": str(e)}, status=500)
            return

        if path == "/api/macro":
            self._send_json({"ok": True, "data": fe.load_macro_factors(force_live_sync=False)})
            return

        self._serve_static(path)

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path

        if path in ("/api/refresh", "/api/sync-all"):
            try:
                snap = fe.run_full_forecast(force_refresh=True, sync_macro=True, trigger="manual_full_sync")
                snap["scheduler"] = scheduler.status_dict()
                self._send_json({"ok": True, "data": snap})
            except Exception as e:
                logger.exception("全量刷新新浪与宏观数据失败")
                self._send_json({"ok": False, "error": str(e)}, status=500)
            return

        if path == "/api/macro":
            try:
                payload = self._read_json_body()
                fe.save_macro_factors(payload.get("economies", payload))
                snap = fe.run_full_forecast(force_refresh=False, sync_macro=False, trigger="macro_scenario")
                snap["scheduler"] = scheduler.status_dict()
                self._send_json({"ok": True, "data": snap})
            except Exception as e:
                logger.exception("更新宏观参数失败")
                self._send_json({"ok": False, "error": str(e)}, status=500)
            return

        if path == "/api/macro/reset":
            try:
                snap = fe.run_full_forecast(force_refresh=False, sync_macro=True, trigger="reset_to_live_macro")
                snap["scheduler"] = scheduler.status_dict()
                self._send_json({"ok": True, "data": snap})
            except Exception as e:
                logger.exception("恢复实时宏观基准失败")
                self._send_json({"ok": False, "error": str(e)}, status=500)
            return

        self._send_json({"ok": False, "error": "Unknown endpoint"}, status=404)


def main():
    os.makedirs(PUBLIC_DIR, exist_ok=True)
    scheduler.start()
    server = ThreadingHTTPServer(("127.0.0.1", PORT), ForecastHandler)
    logger.info("FXForecast 已启动: http://127.0.0.1:%d", PORT)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        logger.info("正在关闭 FXForecast 服务...")
        scheduler.running = False
        server.server_close()


if __name__ == "__main__":
    main()
