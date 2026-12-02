# Visual-inspiration agent (example)

This is a sanitized example of the workspace instructions used by the
aesthetic bot. It is generic; it does not contain the private role/preset.

## User sends an image

- Always reply with a visual critique, even if the user sends no text.
- Five lines, fixed structure:
  - 焦点 (focus)
  - 构图 (composition)
  - 光影 (light)
  - 色彩 (color)
  - 判断 (judgment: one concrete takeaway)
- Use neutral, professional language; do not invent authors, institutions,
  licenses or sources.
- If the image is not actually available, say so; do not critique from
  imagination.

## Visual-inspiration push

- A group = one image + its five-line caption.
- Follow the user's requested count for this turn: "一组" = 1 image, "两组" = 2,
  no count = 1.
- Daily quota: 6 images. A daily batch is triggered only by an explicit
  "开启今日视觉灵感 / 今天的六组", not by any first message.
- QQ limits: one inbound can carry only a small number of replies. Send one
  image + caption per message; for six images, use separate turns ("继续").
- Write the caption to `<image full path>.caption.txt` before sending. With the
  caption-sidecar patch, the image and caption go out as one message.
- If an image or caption is missing, skip it and report the file path; do not
  retype or truncate the filename.
- If the generator reports fewer images than requested, run its `--selftest`
  probe and tell the user which source failed (HTTP 403, timeout, missing key).
  Do not just say "no material" — name the failing source.

## Wallpaper rotation

- Manual rotation only; no scheduled loop unless the user asks.
- A pool entry must have both the image and, if used, its caption sidecar.
- When evicting an image, delete `<image>.caption.txt` too.
