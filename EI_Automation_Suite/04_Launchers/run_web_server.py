"""
[HƯỚNG 1 - HTML/Intranet]
Khởi chạy web server nội bộ (FastAPI/Flask) phục vụ giao diện dùng chung
từ 03_UI_Frontend/ và kết nối tới 01_Core_System/ & 02_Modules/.

Chờ người dùng cung cấp mã nguồn để hoàn thiện tích hợp.
"""

from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
UI_DIR = BASE_DIR / "03_UI_Frontend"
CORE_DIR = BASE_DIR / "01_Core_System"
MODULES_DIR = BASE_DIR / "02_Modules"


def main() -> None:
    raise NotImplementedError(
        "Chờ cập nhật mã server FastAPI/Flask cho chế độ HTML/Intranet."
    )


if __name__ == "__main__":
    main()
