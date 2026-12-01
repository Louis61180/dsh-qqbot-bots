# QQ platform limits (practical notes)

These are observations from a private QQ bot, not an official spec.

## Passive replies

- A bot reply tied to a user's inbound message is a **passive reply**.
- There is a per-inbound reply cap. On this bot the observed cap was very small
  (2–4 messages); exceeding it made the platform silently drop the extra
  messages. A "6 images + one long comment" batch arrived as 4 images and no
  text.
- Practical rule: send **one image + its caption per message**, and keep a
  turn to at most two such messages. For six images, use three user turns
  ("继续") or three separate requests.

## Active messages

- The monitor uses `POST /v2/users/{openid}/messages` with `msg_type: 0`.
- Active messages are not tied to an inbound message; they have their own quota
  and permission model. Treat failures as expected and log them; do not retry
  in a tight loop.
- The access token comes from `POST https://bots.qq.com/app/getAppAccessToken`
  with `appId` + `clientSecret`; cache it until shortly before expiry.

## One appId, one connection

- A QQ bot appId can only have one online gateway connection at a time.
- Two DSH instances using the same appId will fight; the bot will flap between
  online and offline.
- Different bots should use different appIds. Do not kill a process just because
  it is another DSH instance: check its command line and profile first.

## Images and text

- A plain image send has no text. The caption patch makes the sender read
  `<image>.caption.txt` and pass it as `content` on the same media message.
- Keep captions short; long captions plus images hit the reply cap faster.

## Session ownership

- A QQ-originated turn already has a plugin reply path. A local monitor that
  also forwards it will duplicate the message. The monitor therefore checks the
  user message source (`rpcId`/`clientTimeZone`) and skips QQ-originated turns.
