"""生成 MyTODO 应用图标：靛蓝渐变圆角方块 + 白色对勾。

用法：python scripts/make_icon.py
输出：assets/icon.png（512px 预览）、assets/icon.ico（多尺寸 Windows 图标）
"""
import os
import numpy as np
from PIL import Image, ImageDraw

SIZE = 1024
MARGIN = 48
RADIUS = 224
C1 = (79, 70, 229)    # #4F46E5 靛蓝
C2 = (139, 92, 246)   # #8B5CF6 紫罗兰

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "assets")
os.makedirs(OUT_DIR, exist_ok=True)


def gradient(size: int) -> Image.Image:
    """沿左上→右下方向的线性渐变。"""
    ys, xs = np.mgrid[0:size, 0:size].astype(np.float32)
    t = (xs + ys) / (2.0 * (size - 1))
    t = t[..., None]
    arr = np.array(C1, dtype=np.float32) * (1 - t) + np.array(C2, dtype=np.float32) * t
    return Image.fromarray(arr.astype(np.uint8), mode="RGB")


def rounded_mask(size: int, margin: int, radius: int) -> Image.Image:
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle(
        [margin, margin, size - 1 - margin, size - 1 - margin],
        radius=radius,
        fill=255,
    )
    return mask


def main() -> None:
    # 1. 渐变 + 圆角遮罩
    base = gradient(SIZE).convert("RGBA")
    mask = rounded_mask(SIZE, MARGIN, RADIUS)
    icon = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    icon.paste(base, (0, 0), mask)

    # 2. 顶部轻微高光，让平面渐变更有质感
    sheen = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    sheen_draw = ImageDraw.Draw(sheen)
    for i in range(180):
        alpha = int(16 * (1 - i / 180))
        if alpha <= 0:
            continue
        sheen_draw.rounded_rectangle(
            [MARGIN + i, MARGIN + i, SIZE - 1 - MARGIN - i, SIZE - 1 - MARGIN - i],
            radius=max(RADIUS - i, 8),
            outline=(255, 255, 255, alpha),
            width=1,
        )
    icon = Image.alpha_composite(icon, sheen)

    # 3. 白色对勾（圆头 + 圆角转折）
    check = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    draw = ImageDraw.Draw(check)
    stroke = 116
    points = [(298, 512), (462, 676), (742, 352)]
    draw.line(points, fill=(255, 255, 255, 255), width=stroke, joint="curve")
    for x, y in points:
        r = stroke // 2
        draw.ellipse([x - r, y - r, x + r, y + r], fill=(255, 255, 255, 255))
    icon = Image.alpha_composite(icon, check)

    # 4. 输出
    png_path = os.path.join(OUT_DIR, "icon.png")
    ico_path = os.path.join(OUT_DIR, "icon.ico")
    icon.save(png_path, format="PNG")
    icon.save(
        ico_path,
        format="ICO",
        sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (24, 24), (16, 16)],
    )

    # 5. 自检：不透明区域应落在画布内且居中，且存在足量纯白像素（对勾）
    alpha = np.array(icon)[:, :, 3]
    opaque = alpha > 8
    ys, xs = np.where(opaque)
    white = np.array(icon)[:, :, :3][(alpha > 250)]
    white_pixels = int((white > 240).all(axis=1).sum())

    print(f"PNG  {png_path}  {os.path.getsize(png_path) / 1024:.1f} KB")
    print(f"ICO  {ico_path}  {os.path.getsize(ico_path) / 1024:.1f} KB")
    print(f"不透明区域  x:{xs.min()}–{xs.max()}  y:{ys.min()}–{ys.max()}  （画布 {SIZE}）")
    print(f"接近纯白的像素 {white_pixels}（对勾面积）")
    print(f"中心点颜色 {tuple(np.array(icon)[SIZE // 2, SIZE // 2][:3])}")


if __name__ == "__main__":
    main()
