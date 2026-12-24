"""仅供本机 Nginx 调用的宠物肖像生成服务。"""
import asyncio
import base64
import io
import json
import os
import time
from collections import deque
from datetime import datetime, timezone
from pathlib import Path

import httpx
from fastapi import FastAPI, HTTPException, Request
from PIL import Image

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
STYLES = json.loads(Path("styles.json").read_text(encoding="utf-8"))
KEY = os.environ["ARK_API_KEY"].strip()
if not KEY or KEY == "YOUR_ARK_API_KEY_HERE":
    raise RuntimeError("缺少接口密钥")

ENDPOINT = "https://ark.cn-beijing.volces.com/api/v3/images/generations"
LIMIT = int(os.getenv("DAILY_LIMIT", "100"))
COUNTER = Path(os.environ["STATE_DIRECTORY"]) / "usage"
slots = asyncio.Semaphore(2)
recent = deque()


def reserve(ip: str):
    # 单进程、无 await 的临界区。请求发出后即计入成本上限，避免异常重试造成超支。
    now = time.monotonic()
    while recent and recent[0][0] < now - 60:
        recent.popleft()
    if sum(addr == ip for _, addr in recent) >= 4:
        raise HTTPException(429)
    today = datetime.now(timezone.utc).date().isoformat()
    count = 0
    if COUNTER.exists():
        day, value = COUNTER.read_text().split()
        if day == today:
            count = int(value)
    if count >= LIMIT:
        raise HTTPException(429)
    tmp = COUNTER.with_suffix(".tmp")
    tmp.write_text(f"{today} {count + 1}")
    tmp.replace(COUNTER)
    recent.append((now, ip))


def validate(payload):
    if not isinstance(payload, dict) or set(payload) != {"styleId", "strength", "imageBase64"}:
        raise ValueError()
    style = STYLES[payload["styleId"]]
    strength = payload["strength"]
    if type(strength) not in (int, float) or not 0.1 <= strength <= 0.9:
        raise ValueError()
    raw = base64.b64decode(payload["imageBase64"], validate=True)
    with Image.open(io.BytesIO(raw), formats=["JPEG"]) as image:
        if min(image.size) < 32 or max(image.size) > 1024:
            raise ValueError()
        image.load()
    return {
        "model": os.getenv("ARK_MODEL", "doubao-seedream-5-0-flash-260915"),
        "prompt": f"Create a single pet portrait. Preserve the pet's face, coloring and markings. {style}. Apply the artistic style at {strength:.0%} intensity. No text.",
        "image": ["data:image/jpeg;base64," + payload["imageBase64"]],
        "size": "2k", "response_format": "b64_json", "watermark": False,
        "sequential_image_generation": "disabled",
    }


@app.post("/pet-portrait/v1/generate")
async def generate(request: Request):
    if request.headers.get("content-type", "").split(";")[0] != "application/json":
        raise HTTPException(415)
    if slots.locked():
        raise HTTPException(503)
    async with slots:
        body = bytearray()
        async for chunk in request.stream():
            if len(body) + len(chunk) > 3 * 1024 * 1024:
                raise HTTPException(413)
            body.extend(chunk)
        try:
            params = validate(json.loads(body))
        except (ValueError, KeyError, TypeError, OSError, SyntaxError, RecursionError, Image.DecompressionBombError):
            raise HTTPException(400) from None
        if await request.is_disconnected():
            raise HTTPException(400)
        reserve(request.headers.get("x-real-ip", request.client.host))
        try:
            async with asyncio.timeout(108), httpx.AsyncClient(timeout=105, trust_env=False) as client:
                response = await client.post(ENDPOINT, headers={"Authorization": f"Bearer {KEY}"}, json=params)
            if response.status_code != 200:
                code = response.json().get("error", {}).get("code", "")
                if isinstance(code, str) and code.replace(".", "").isalnum():
                    print("Ark HTTP", response.status_code, code[:80], flush=True)
                raise HTTPException(400 if code in ("ImageSensitiveContentDetected", "InputImageSensitiveContentDetected") else 502)
            result = response.json()["data"][0]["b64_json"]
            if not isinstance(result, str) or not result:
                raise ValueError()
            return {"data": [{"b64_json": result}]}
        except (httpx.HTTPError, TimeoutError, ValueError, TypeError, IndexError, KeyError):
            raise HTTPException(502) from None
