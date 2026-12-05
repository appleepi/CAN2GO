# Brand files

The app belongs to **BBC Cafe** (BBC Cafeteria – CSU Main, Caraga State University, Butuan City; est. 2025; "Brew. Bite. Connect."). Customers see the cafe's brand; **CAN2GO** is the ordering system's name and appears in small type ("Order ahead with CAN2GO", the footer, the staff side). Decisions D-108 to D-110; plan §11.

## BBC Cafe (`bbc/`)

**The logo is the cafe's own and is never redrawn.** `bbc/bbc-logo.jpg` is the original (960 × 960, cream `#EEE3C7` background, black "BBC" overlapping a red "Cafe", the "BREW. BITE. CONNECT. | EST. 2025 CSU MAIN" box). Everything else in `bbc/` and `public/brand/bbc-*` is made from it by:

```
python3 scripts/brand/make-bbc-assets.py   # needs Pillow and NumPy
python3 scripts/brand/make-favicon.py      # app/favicon.ico from bbc-icon-16/32/48
```

The script reads each pixel as a mix of the logo's three inks (cream, black, red), which gives a clean transparent background, and re-inks it for dark backgrounds (black becomes cream, red stays red, the tagline box inverts as a print would).

| File | Use |
|---|---|
| `bbc/bbc-logo.jpg` | the original, as supplied |
| `bbc/bbc-wordmark.png`, `bbc-wordmark-on-ink.png` (+ `public/brand/*.webp`, 420 px) | "BBCafe" without the box: the headers and the footer. The box's words are unreadable below about 300 px of logo height |
| `bbc/bbc-lockup.png`, `bbc-lockup-on-ink.png` (+ `.webp`, 720 px) | the whole logo with the box: large sizes only (documents, slides) |
| `bbc/bbc-icon-{16,32,48,64,180,192,512}.png` | "BBC" alone on the cream, as on the cafe's wall: favicon, Apple touch icon (180), app icons (192, 512); `app/icon.png`, `app/apple-icon.png` |
| `public/brand/slat-wall.svg` | the cafe's wood slat wall, stained dark: the texture behind the menu and sign-in titles and the footer |

**Colours** (full table with contrast ratios: plan §11 and `lib/design/tokens.ts`):

| Name | Hex | Use |
|---|---|---|
| canvas (the logo's cream) | `#EEE3C7` | the page |
| ink (the logo's black) | `#1F1F1F` | text, the header and menu board |
| red (the logo's red) | `#FD3333` | the logo, large lettering and marks on ink; never small text on a light surface (2.89:1 on the cream) |
| red-deep | `#BF1D24` | buttons (white text 6.15:1), links (4.81:1 on the cream) |
| stub (the lounge's yellow) | `#FFCA3A` | the ticket; never text on a light surface |
| slat (the wood wall) | `#C47A2C` | the slat wall, stained dark; decoration only |
| leaf (banana leaf) | `#2E6A1F` | Ready, success |

**Use:** keep the logo's own colours (cream background, or the on-ink version on `#1F1F1F`); don't stretch, recolour, outline or put it on photos. Leave clear space of at least the height of the "BBC" counters around it. No purple: it appears only on the cafe's AI-made Facebook cover, not in its logo.

## CAN2GO (`logo/`, `png/`)

The ordering system's original mark (26 Nov 2026, D-02): a claim-stub ticket holding a steaming bowl, and "CAN2GO" in Big Shoulders 800 converted to outlines. The app now writes "CAN2GO" as text; these files stay for documents and slides about the system (`logo/can2go-mark*.svg`, `can2go-wordmark*.svg`, `can2go-lockup*.svg`, `png/can2go-*.png`, and copies in `public/brand/`). Their leaf green and yellow are the system's original palette, not the cafe's.
