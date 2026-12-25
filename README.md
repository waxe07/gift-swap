# Gift swap: a gift for a gift, and nobody goes first

Two people swap gifts right inside the chat. Each puts one gift on the table, both move them at the same time, and the gifts change
places only when both have arrived.

[![A message with a gift opens into a table for two, the gifts merge and change places](Media/preview.jpg)](Media/demo.mp4)

* [Media/demo.mp4](Media/demo.mp4): the concept (1080×1080, 60 fps, loops)
* [Media/calm.mp4](Media/calm.mp4): the same story with an almost still camera
* [Media/interface.mp4](Media/interface.mp4): a plain screen recording, without the 3D phone

## Why

Today a gift can be sent, sold or offered a price for, but not swapped for another gift. So people agree in a chat, one of them sends first
and hopes. Or they look for a middleman, who can disappear with both gifts.

* **Swap** is a button in the message with a gift link. The message itself opens into a table, his gift is already there.
* **Choose yours** from the strip: drag it to the free place or just tap it.
* **Move your gift to the other side.** His gift comes to you at the same time. It never gets ahead of yours, and yours cannot arrive without his.
* **Let go half way**, and both gifts go back. Nothing has happened.
* Name, model and number of both gifts are on the table all the time, so it is clear what you give and what you get.

## Try it

Download [prototype.html](prototype.html) and open it in a browser, on a computer or on a phone. One file, works offline.

Build it yourself (Node 18+):

```sh
npm install
node build.mjs      # dist/swap.html
```

## Status

This is a **working standalone prototype** in TypeScript: every gesture and animation in the videos runs from this code.
Leo is played by the prototype: he takes his gift as soon as you take yours. No gifts really move. After a swap the message goes back to its
first state, so it can be tried again; in the app the Swap button would disappear, because the gift is already yours.

A real swap needs one thing from the server: a method that moves both gifts in one step or none of them.
Today `payments.transferStarGift` moves one gift one way.

## How it could plug into Telegram iOS

The prototype follows the metrics and behaviour of the official sources (`4334a025cfdf`, 30 Nov 2026).

| Step | What is already there |
|---|---|
| The message with a gift | `ChatMessageWebpageBubbleContentNode`, type `telegram_nft`: the preview and the "View collectible" button. Swap becomes the second button |
| My gifts in the strip | `ProfileGiftsContext` |
| Which gifts can be given | `canTransferDate` and `transferStars` are known for every gift. The ones that are still locked stay out of the strip, a fee is shown before the swap |
| The other person moves live | The chat already carries live actions: when two people tap the same animated emoji, `PeerInputActivity.interactingWithEmoji` sends every tap |
| The other person is offline | Price offers wait in the chat and expire (`payments.sendStarGiftOffer`). A swap could wait the same way, with a gift instead of a price |

**Against tricks.** If somebody changes the gift at the last moment, both have to let go and look again. Leo never does this in the prototype, and in the app the rule has to live on the server.

## Repository

| Path | What |
|---|---|
| `src/table.ts` | The table: how it opens, both gifts, the rule of the swap |
| `src/drops.ts` | Two gifts as two drops of liquid: one fragment shader |
| `src/gifts.ts` | The gifts, their cards and animations |
| `src/main.ts` | Gestures |
| `src/feed.ts`, `src/screen.ts` | Chat history, title bar, input field |
| `src/liquid.ts`, `src/glass.ts` | Glass of the buttons |
| `src/motion.ts` | Exact springs, finger velocity, scrolling with inertia |

## Good to know

* The drops are WebGL 1, so they do not depend on one browser. The glass of the buttons refracts in Chromium, elsewhere it is only blurred.
* The colours of two gifts meet in OKLab, so there is no grey between them.
* The gifts play their own Telegram animations when they come to a new owner ([lottie-web](https://github.com/airbnb/lottie-web), MIT). The render loop sleeps when nothing moves.
* The models, backdrops and symbols exist, who owns them is made up. Leo is made up too. Picture sources are in [PHOTOS.md](PHOTOS.md).
* The bubble shape is ported from Telegram iOS, the icons of the input field and the chat pattern come from its resources, so the code is under
  [GPL-2.0](LICENSE).

Concept and design: [@waxe07](https://t.me/waxe07)
