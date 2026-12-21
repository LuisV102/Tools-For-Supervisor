"""
[HƯỚNG 2 - Desktop]
Dùng PyWebView bọc giao diện từ 03_UI_Frontend/ thành cửa sổ ứng dụng Desktop,
kết nối trực tiếp tới 01_Core_System/ & 02_Modules/.

Chờ người dùng cung cấp mã nguồn để hoàn thiện tích hợp.
"""

from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
UI_DIR = BASE_DIR / "03_UI_Frontend"
CORE_DIR = BASE_DIR / "01_Core_System"
MODULES_DIR = BASE_DIR / "02_Modules"


def main() -> None:
    raise NotImplementedError(
        "Chờ cập nhật mã PyWebView cho chế độ Desktop App."
    )


if __name__ == "__main__":
    main()
